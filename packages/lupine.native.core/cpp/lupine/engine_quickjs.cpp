// QuickJS (quickjs-ng), linked into the program: every platform, -DLUPINE_ENGINE=quickjs.
#ifdef _WIN32
#undef _WIN32_WINNT
#define _WIN32_WINNT 0x0A00
#define NOMINMAX
#include <windows.h>
#else
#include <pthread.h>
#endif
#include <slices.h>
#include <algorithm>
#include <chrono>

#include "engine.h"

namespace lupine {
namespace {

JSClassID handleClass = 0;

class QuickJsEngine;
QuickJsEngine* engineOf(JSRuntime* rt) { return static_cast<QuickJsEngine*>(JS_GetRuntimeOpaque(rt)); }

// Half surrogates can't be written as UTF-8; QuickJS writes them anyway.
void replaceSurrogates(std::string& s) {
  for (size_t i = 0; (i = s.find('\xED', i)) != std::string::npos; i++)
    if (i + 2 < s.size() && static_cast<uint8_t>(s[i + 1]) >= 0xA0) s.replace(i, 3, "\xEF\xBF\xBD");
}

std::string toText(JSContext* ctx, JSValueConst v) {
  size_t size = 0;
  const char* text = JS_ToCStringLen(ctx, &size, v);
  if (!text) {
    JS_FreeValue(ctx, JS_GetException(ctx));
    return {};
  }
  std::string s(text, size);
  JS_FreeCString(ctx, text);
  replaceSurrogates(s);
  return s;
}

Value fromJs(JSContext* ctx, JSValueConst v) {
  if (JS_IsBool(v)) return JS_ToBool(ctx, v) != 0;
  if (JS_IsNumber(v)) {
    double n = 0;
    JS_ToFloat64(ctx, &n, v);
    return n;
  }
  if (JS_IsString(v)) return toText(ctx, v);
  if (JS_IsArrayBuffer(v)) {
    size_t size = 0;
    uint8_t* p = JS_GetArrayBuffer(ctx, &size, v);
    return makeBytes(p ? std::vector<uint8_t>(p, p + size) : std::vector<uint8_t>());
  }
  return {};
}

JSValue toJs(JSContext* ctx, const Value& v);

JsEngine::Arg toArg(JSContext* ctx, JSValueConst v) {
  JsEngine::Arg arg = {};
  if (JS_IsNumber(v)) JS_ToFloat64(ctx, &arg.number, v);
  else if (JS_IsBool(v)) arg.number = JS_ToBool(ctx, v) != 0;
  else if (JS_IsArrayBuffer(v)) arg.data = JS_GetArrayBuffer(ctx, &arg.size, v);
  return arg;
}

JSValue callHost(JSContext* ctx, JSValueConst, int argc, JSValueConst* argv, int, void* opaque) {
  std::vector<Value> list;
  list.reserve(argc);
  for (int i = 0; i < argc; i++) list.push_back(fromJs(ctx, argv[i]));
  try {
    return toJs(ctx, (*static_cast<JsEngine::Function*>(opaque))(list));
  } catch (const std::exception& e) {
    return JS_ThrowPlainError(ctx, "%s", e.what());
  }
}

struct FastCall {
  JsEngine::Fast fast;
  std::shared_ptr<void> self;
};

JSValue callFast(JSContext* ctx, JSValueConst, int argc, JSValueConst* argv, int, void* opaque) {
  auto* f = static_cast<FastCall*>(opaque);
  JsEngine::Arg list[JsEngine::Fast::kMax];
  for (int i = 0; i < f->fast.arity; i++) list[i] = i < argc ? toArg(ctx, argv[i]) : JsEngine::Arg{};
  return JS_NewNumber(ctx, f->fast.call(f->self.get(), list));
}

template <typename T>
void destroy(void* p) {
  delete static_cast<T*>(p);
}

// Functions that JS calls within JS within a native function use the same stack.
size_t stackSize() {
#ifdef _WIN32
  ULONG_PTR low = 0, high = 0;
  GetCurrentThreadStackLimits(&low, &high);
  return high - low;
#elif defined(__APPLE__)
  return pthread_get_stacksize_np(pthread_self());
#else
  pthread_attr_t attr;
  size_t size = 1 << 20;
  if (pthread_getattr_np(pthread_self(), &attr) == 0) {
    pthread_attr_getstacksize(&attr, &size);
    pthread_attr_destroy(&attr);
  }
  return std::min<size_t>(size, 8 << 20);
#endif
}

struct Handle {
  int id;
  int64_t size;
};

class QuickJsEngine : public JsEngine {
 public:
  explicit QuickJsEngine(ErrorHandler onError) : onError_(std::move(onError)) {
    rt_ = JS_NewRuntime();
    JS_SetRuntimeOpaque(rt_, this);
    JS_SetMaxStackSize(rt_, stackSize() / 4 * 3);
    JS_SetMemoryLimit(rt_, size_t(2) << 30);
    // Only cycles wait for a collector; ours runs between two pieces of JS. QuickJS's own (all at once) is for what
    // doesn't come to an end.
    JS_SetGCThreshold(rt_, kAllAtOnce);
    ctx_ = JS_NewContext(rt_);
    JS_NewClassID(rt_, &handleClass);
    JSClassDef handle = {};
    handle.class_name = "Handle";
    handle.finalizer = [](JSRuntime* rt, JSValueConst v) {
      auto* h = static_cast<Handle*>(JS_GetOpaque(v, handleClass));
      if (!h) return;
      engineOf(rt)->external(-h->size);
      engineOf(rt)->release_(h->id);
      delete h;
    };
    JS_NewClass(rt_, handleClass, &handle);
  }

  ~QuickJsEngine() override {
    JS_FreeContext(ctx_);
    JS_FreeRuntime(rt_);
  }

  void setObject(
      const std::string& object,
      std::vector<std::pair<std::string, Function>> functions,
      std::vector<std::pair<std::string, Value>> values) override {
    JSValue o = JS_NewObject(ctx_);
    for (auto& [name, fn] : functions)
      set(o, name.c_str(), JS_NewCClosure(ctx_, callHost, name.c_str(), destroy<Function>, 0, 0, new Function(std::move(fn))));
    for (auto& [name, value] : values) set(o, name.c_str(), toJs(ctx_, value));
    setGlobal(object, o);
  }

  void setFast(const std::string& object, const std::vector<Fast>& functions, std::shared_ptr<void> self) override {
    JSValue o = JS_NewObject(ctx_);
    for (auto& f : functions) set(o, f.name, JS_NewCClosure(ctx_, callFast, f.name, destroy<FastCall>, f.arity, 0, new FastCall{f, self}));
    setGlobal(object, o);
  }

  void setHandles(const std::string& object, const std::string& name, std::function<void(int)> release) override {
    release_ = std::move(release);
    JSValue global = JS_GetGlobalObject(ctx_);
    JSValue o = JS_GetPropertyStr(ctx_, global, object.c_str());
    set(o, name.c_str(), JS_NewCFunction(ctx_, createHandle, name.c_str(), 2));
    JS_FreeValue(ctx_, o);
    JS_FreeValue(ctx_, global);
  }

  bool evaluate(std::string code, const std::string& url) override {
    JSValue result;
    if (url.size() > 4 && url.compare(url.size() - 4, 4, ".qbc") == 0) {
      result = JS_ReadObject(ctx_, reinterpret_cast<const uint8_t*>(code.data()), code.size(), JS_READ_OBJ_BYTECODE);
      std::string().swap(code); // it has been copied
      if (!JS_IsException(result)) result = JS_EvalFunction(ctx_, result);
    } else result = JS_Eval(ctx_, code.c_str(), code.size(), url.c_str(), JS_EVAL_TYPE_GLOBAL);
    return check(result);
  }

  void call(const std::string& name, const std::vector<Value>& args) override {
    JSValue global = JS_GetGlobalObject(ctx_);
    JSValue fn = JS_GetPropertyStr(ctx_, global, name.c_str());
    if (JS_IsFunction(ctx_, fn)) { // else the app failed to start
      std::vector<JSValue> list;
      list.reserve(args.size());
      for (auto& a : args) list.push_back(toJs(ctx_, a));
      check(JS_Call(ctx_, fn, global, static_cast<int>(list.size()), list.data()));
      for (JSValue v : list) JS_FreeValue(ctx_, v);
    }
    JS_FreeValue(ctx_, fn);
    JS_FreeValue(ctx_, global);
  }

  void drainMicrotasks() override {
    JSContext* ctx = nullptr;
    while (const int result = JS_ExecutePendingJob(rt_, &ctx))
      if (result < 0) report();
    collect();
  }

  // Memory that only JS objects keep alive and that QuickJS doesn't count
  void external(int64_t change) { external_ += change; }

 private:
  static constexpr size_t kAllAtOnce = size_t(256) << 20;
  static constexpr size_t kGrowth = 1 << 20;

  size_t used() const { return JS_GetMallocSize(rt_) + std::max<int64_t>(external_, 0); }

  // All at once where that takes a few ms only, when there is half more than the last time. Else a slice (1 - 2 ms) whenever
  // there is 1 MB more, the newest objects first; and when there is half more, a round through all objects, a slice at a
  // time. The more there is, the longer the slices. (bench/engines/gc has the same.)
  void collect() {
    const size_t used = this->used(), all = JS_GetMallocCount(rt_); // more than there are objects
    size_ = std::min(size_, used);
    if (all <= slice_ * 6) {
      if (used <= base_ + std::max(base_ / 2, 2 * kGrowth)) return;
      slice(all);
      base_ = size_;
      round_ = 0;
      return;
    }
    if (used < size_ + kGrowth && !round_) return;
    if (!round_ && used > base_ + std::max(base_ / 2, 8 * kGrowth)) round_ = all;
    const size_t n = slice(base_ && used >= base_ * 3 ? slice_ * 10 / 3 : base_ && used >= base_ * 2 ? slice_ * 2 : slice_);
    if (!round_) return;
    round_ -= std::min(round_, std::max<size_t>(n, 1));
    if (round_) return;
    // one more round if that has not helped
    if (base_ && size_ >= base_ * 2 && ++again_ < 2) return;
    base_ = size_;
    again_ = 0;
    JS_SetGCThreshold(rt_, std::max(kAllAtOnce, size_ * 3));
  }

  size_t slice(size_t max) {
    const auto start = std::chrono::steady_clock::now();
    const size_t n = JS_RunGCSlice(rt_, max);
    const double ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
    // slice_: as many as take 1.5 ms here
    if (n >= 1000) slice_ = std::clamp<size_t>(static_cast<size_t>(slice_ * 0.8 + n * 1.5 / std::max(ms, 0.01) * 0.2), 2000, 50000);
    size_ = used();
    return n;
  }

  static JSValue createHandle(JSContext* ctx, JSValueConst, int argc, JSValueConst* argv) {
    JSValue o = JS_NewObjectClass(ctx, handleClass);
    if (JS_IsException(o)) return o;
    auto* handle = new Handle{argc > 0 ? toInt(fromJs(ctx, argv[0])) : 0, argc > 1 ? static_cast<int64_t>(toNumber(fromJs(ctx, argv[1]))) : 0};
    JS_SetOpaque(o, handle);
    engineOf(JS_GetRuntime(ctx))->external(handle->size);
    return o;
  }

  void set(JSValueConst o, const char* name, JSValue v) { JS_SetPropertyStr(ctx_, o, name, v); }

  void setGlobal(const std::string& name, JSValue v) {
    JSValue global = JS_GetGlobalObject(ctx_);
    set(global, name.c_str(), v);
    JS_FreeValue(ctx_, global);
  }

  bool check(JSValue result) {
    const bool ok = !JS_IsException(result);
    if (!ok) report();
    JS_FreeValue(ctx_, result);
    return ok;
  }

  void report() {
    JSValue error = JS_GetException(ctx_);
    std::string message = toText(ctx_, error);
    if (JS_IsError(error)) {
      JSValue stack = JS_GetPropertyStr(ctx_, error, "stack");
      if (JS_IsString(stack)) message += "\n" + toText(ctx_, stack);
      JS_FreeValue(ctx_, stack);
    }
    JS_FreeValue(ctx_, error);
    onError_(message);
  }

  ErrorHandler onError_;
  std::function<void(int)> release_;
  JSRuntime* rt_ = nullptr;
  JSContext* ctx_ = nullptr;
  int64_t external_ = 0;
  size_t size_ = 0, base_ = 0, slice_ = 8000, round_ = 0, again_ = 0;
};

JSValue toJs(JSContext* ctx, const Value& v) {
  if (auto* b = std::get_if<bool>(&v)) return JS_NewBool(ctx, *b);
  if (auto* n = std::get_if<double>(&v)) return JS_NewNumber(ctx, *n);
  if (auto* s = std::get_if<std::string>(&v)) return JS_NewStringLen(ctx, s->data(), s->size());
  if (auto* b = std::get_if<Bytes>(&v)) {
    if (!*b) return JS_NULL;
    if ((*b)->empty()) return JS_NewArrayBufferCopy(ctx, nullptr, 0);
    // shared, not copied
    const auto free = [](JSRuntime* rt, void* opaque, void*, size_t size) -> void* {
      if (size) return nullptr; // another size: not possible
      auto* bytes = static_cast<Bytes*>(opaque);
      engineOf(rt)->external(-static_cast<int64_t>((*bytes)->size()));
      delete bytes;
      return nullptr;
    };
    engineOf(JS_GetRuntime(ctx))->external(static_cast<int64_t>((*b)->size()));
    return JS_NewArrayBuffer(ctx, (*b)->data(), (*b)->size(), 0, free, new Bytes(*b), false);
  }
  return JS_UNDEFINED;
}

} // namespace

std::unique_ptr<JsEngine> JsEngine::create(ErrorHandler onError) {
  return std::make_unique<QuickJsEngine>(std::move(onError));
}

} // namespace lupine
