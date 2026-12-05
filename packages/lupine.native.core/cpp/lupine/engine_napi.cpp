// Hermes through Node-API: Windows. The official Windows build has a C ABI only, so any compiler can be used.
#include <hermes/hermes_api.h>
#include <cstring>

#include "engine.h"

namespace lupine {
namespace {

Value fromJs(napi_env env, napi_value v) {
  napi_valuetype type = napi_undefined;
  napi_typeof(env, v, &type);
  if (type == napi_boolean) {
    bool b = false;
    napi_get_value_bool(env, v, &b);
    return b;
  }
  if (type == napi_number) {
    double n = 0;
    napi_get_value_double(env, v, &n);
    return n;
  }
  if (type == napi_string) {
    size_t size = 0;
    napi_get_value_string_utf8(env, v, nullptr, 0, &size);
    std::string s(size, '\0');
    napi_get_value_string_utf8(env, v, s.data(), size + 1, &size);
    return s;
  }
  if (type == napi_object) {
    bool isBuffer = false;
    napi_is_arraybuffer(env, v, &isBuffer);
    if (isBuffer) {
      void* data = nullptr;
      size_t size = 0;
      napi_get_arraybuffer_info(env, v, &data, &size);
      auto* p = static_cast<uint8_t*>(data);
      return makeBytes(std::vector<uint8_t>(p, p + size));
    }
  }
  return {};
}

napi_value toJs(napi_env env, const Value& v) {
  napi_value result = nullptr;
  if (auto* b = std::get_if<bool>(&v)) napi_get_boolean(env, *b, &result);
  else if (auto* n = std::get_if<double>(&v)) napi_create_double(env, *n, &result);
  else if (auto* s = std::get_if<std::string>(&v)) napi_create_string_utf8(env, s->data(), s->size(), &result);
  else if (auto* b = std::get_if<Bytes>(&v)) {
    if (!*b) return napi_get_null(env, &result), result;
    void* data = nullptr;
    napi_create_arraybuffer(env, (*b)->size(), &data, &result);
    if (data) memcpy(data, (*b)->data(), (*b)->size());
  } else napi_get_undefined(env, &result);
  return result;
}

napi_value NAPI_CDECL callHost(napi_env env, napi_callback_info info) {
  size_t count = 16;
  napi_value args[16];
  void* data = nullptr;
  napi_get_cb_info(env, info, &count, args, nullptr, &data);
  std::vector<Value> list;
  for (size_t i = 0; i < count && i < 16; i++) list.push_back(fromJs(env, args[i]));
  try {
    return toJs(env, (*static_cast<JsEngine::Function*>(data))(list));
  } catch (const std::exception& e) {
    napi_throw_error(env, nullptr, e.what());
    return nullptr;
  }
}

JsEngine::Arg toArg(napi_env env, napi_value v) {
  JsEngine::Arg arg = {};
  bool flag = false;
  // asking for the wrong type takes very long
  napi_valuetype type = napi_undefined;
  napi_typeof(env, v, &type);
  if (type == napi_number) napi_get_value_double(env, v, &arg.number);
  else if (type == napi_boolean) arg.number = napi_get_value_bool(env, v, &flag) == napi_ok && flag;
  else if (type == napi_object && napi_is_arraybuffer(env, v, &flag) == napi_ok && flag) {
    void* data = nullptr;
    napi_get_arraybuffer_info(env, v, &data, &arg.size);
    arg.data = static_cast<uint8_t*>(data);
  }
  return arg;
}

struct FastCall {
  JsEngine::Fast fast;
  std::shared_ptr<void> self;
};

napi_value NAPI_CDECL callFast(napi_env env, napi_callback_info info) {
  size_t count = JsEngine::Fast::kMax;
  napi_value args[JsEngine::Fast::kMax];
  void* data = nullptr;
  napi_get_cb_info(env, info, &count, args, nullptr, &data);
  auto* f = static_cast<FastCall*>(data);
  JsEngine::Arg list[JsEngine::Fast::kMax];
  for (size_t i = 0; i < static_cast<size_t>(f->fast.arity); i++) list[i] = i < count ? toArg(env, args[i]) : JsEngine::Arg{};
  napi_value result = nullptr;
  napi_create_double(env, f->fast.call(f->self.get(), list), &result);
  return result;
}

class NapiEngine : public JsEngine {
 public:
  explicit NapiEngine(ErrorHandler onError) : onError_(std::move(onError)) {
    jsr_config config = nullptr;
    jsr_create_config(&config);
    jsr_config_set_explicit_microtasks(config, true);
    jsr_create_runtime(config, &runtime_);
    jsr_delete_config(config);
    jsr_runtime_get_node_api_env(runtime_, &env_);
  }

  ~NapiEngine() override { jsr_delete_runtime(runtime_); }

  void setObject(
      const std::string& object,
      std::vector<std::pair<std::string, Function>> functions,
      std::vector<std::pair<std::string, Value>> values) override {
    Scope scope(env_);
    napi_value o, global;
    napi_create_object(env_, &o);
    for (auto& [name, fn] : functions) {
      functions_.push_back(std::make_unique<Function>(std::move(fn)));
      napi_value f;
      napi_create_function(env_, name.c_str(), name.size(), callHost, functions_.back().get(), &f);
      napi_set_named_property(env_, o, name.c_str(), f);
    }
    for (auto& [name, value] : values) napi_set_named_property(env_, o, name.c_str(), toJs(env_, value));
    napi_get_global(env_, &global);
    napi_set_named_property(env_, global, object.c_str(), o);
  }

  void setFast(const std::string& object, const std::vector<Fast>& functions, std::shared_ptr<void> self) override {
    Scope scope(env_);
    napi_value o, global;
    napi_create_object(env_, &o);
    for (auto& fast : functions) {
      auto* call = new FastCall{fast, self};
      napi_value f;
      napi_create_function(env_, fast.name, NAPI_AUTO_LENGTH, callFast, call, &f);
      napi_add_finalizer(env_, f, call, [](napi_env, void* data, void*) { delete static_cast<FastCall*>(data); }, nullptr, nullptr);
      napi_set_named_property(env_, o, fast.name, f);
    }
    napi_get_global(env_, &global);
    napi_set_named_property(env_, global, object.c_str(), o);
  }

  void setHandles(const std::string& object, const std::string& name, std::function<void(int)> release) override {
    Scope scope(env_);
    release_ = std::move(release);
    napi_value global, o, f;
    napi_get_global(env_, &global);
    napi_get_named_property(env_, global, object.c_str(), &o);
    napi_create_function(env_, name.c_str(), name.size(), createHandle, this, &f);
    napi_set_named_property(env_, o, name.c_str(), f);
  }

  bool evaluate(std::string code, const std::string& url) override {
    Scope scope(env_);
    auto* owned = new std::string(std::move(code));
    napi_value result;
    const napi_status status = jsr_run_script_buffer(
        env_, reinterpret_cast<const uint8_t*>(owned->data()), owned->size(),
        [](void*, void* hint) { delete static_cast<std::string*>(hint); }, owned, url.c_str(), &result);
    return check(status);
  }

  void call(const std::string& name, const std::vector<Value>& args) override {
    Scope scope(env_);
    napi_value global, fn, result;
    napi_get_global(env_, &global);
    napi_get_named_property(env_, global, name.c_str(), &fn);
    napi_valuetype type = napi_undefined;
    napi_typeof(env_, fn, &type);
    if (type != napi_function) return; // the app failed to start
    std::vector<napi_value> list;
    for (auto& a : args) list.push_back(toJs(env_, a));
    check(napi_call_function(env_, global, fn, list.size(), list.data(), &result));
  }

  void drainMicrotasks() override {
    Scope scope(env_);
    // each error ends a drain, so go on until there is nothing left
    for (int i = 0; i < 100; i++) {
      bool done = false;
      if (check(jsr_drain_microtasks(env_, -1, &done)) && done) return;
    }
  }

 private:
  static napi_value NAPI_CDECL createHandle(napi_env env, napi_callback_info info) {
    size_t count = 2;
    napi_value args[2], object;
    void* self = nullptr;
    napi_get_cb_info(env, info, &count, args, nullptr, &self);
    napi_create_object(env, &object);
    struct Handle {
      NapiEngine* engine;
      int id;
      int64_t size;
    };
    auto* handle = new Handle{static_cast<NapiEngine*>(self), toInt(fromJs(env, args[0])), count > 1 ? toInt(fromJs(env, args[1])) : 0};
    int64_t total = 0;
    if (handle->size) napi_adjust_external_memory(env, handle->size, &total);
    napi_wrap(
        env, object, handle,
        [](napi_env env, void* data, void*) {
          auto* h = static_cast<Handle*>(data);
          int64_t total = 0;
          if (h->size) napi_adjust_external_memory(env, -h->size, &total);
          h->engine->release_(h->id);
          delete h;
        },
        nullptr, nullptr);
    return object;
  }

  struct Scope {
    explicit Scope(napi_env env) : env(env) {
      jsr_open_napi_env_scope(env, &scope);
      napi_open_handle_scope(env, &handles);
    }
    ~Scope() {
      napi_close_handle_scope(env, handles);
      jsr_close_napi_env_scope(env, scope);
    }
    napi_env env;
    jsr_napi_env_scope scope = nullptr;
    napi_handle_scope handles = nullptr;
  };

  bool check(napi_status status) {
    bool pending = false;
    napi_is_exception_pending(env_, &pending);
    if (!pending) {
      if (status != napi_ok) onError_("Node-API status " + std::to_string(status));
      return status == napi_ok;
    }
    napi_value error, stack, text;
    napi_get_and_clear_last_exception(env_, &error);
    std::string message;
    if (napi_coerce_to_string(env_, error, &text) == napi_ok) message = toString(fromJs(env_, text));
    napi_valuetype type = napi_undefined;
    napi_typeof(env_, error, &type);
    if (type == napi_object && napi_get_named_property(env_, error, "stack", &stack) == napi_ok)
      message += "\n" + toString(fromJs(env_, stack));
    onError_(message);
    return false;
  }

  ErrorHandler onError_;
  std::function<void(int)> release_;
  jsr_runtime runtime_ = nullptr;
  napi_env env_ = nullptr;
  std::vector<std::unique_ptr<Function>> functions_;
};

} // namespace

std::unique_ptr<JsEngine> JsEngine::create(ErrorHandler onError) {
  return std::make_unique<NapiEngine>(std::move(onError));
}

} // namespace lupine
