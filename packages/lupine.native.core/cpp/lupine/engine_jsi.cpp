// Hermes through JSI: Android, iOS, macOS.
#include <hermes/hermes.h>
#include <jsi/jsi.h>

#include "engine.h"
#if LUPINE_TESTING
#include <algorithm>
#include <chrono>
#include <cstdio>
#include <map>
#include <set>
#endif

#ifdef LUPINE_AOT
// lupine-native --aot: the app as machine code (shermes -exported-unit=lupine_app)
extern "C" SHUnit* sh_export_lupine_app();
#endif

namespace lupine {
namespace {

namespace jsi = facebook::jsi;

class SharedBytes : public jsi::MutableBuffer {
 public:
  explicit SharedBytes(Bytes bytes) : bytes_(std::move(bytes)) {}
  size_t size() const override { return bytes_->size(); }
  uint8_t* data() override { return bytes_->data(); }

 private:
  Bytes bytes_;
};

Value fromJs(jsi::Runtime& rt, const jsi::Value& v) {
  if (v.isObject()) {
    jsi::Object o = v.getObject(rt);
    if (!o.isArrayBuffer(rt)) return {};
    jsi::ArrayBuffer buffer = o.getArrayBuffer(rt);
    return makeBytes(std::vector<uint8_t>(buffer.data(rt), buffer.data(rt) + buffer.size(rt)));
  }
  if (v.isBool()) return v.getBool();
  if (v.isNumber()) return v.getNumber();
  if (v.isString()) return v.getString(rt).utf8(rt);
  return {};
}

jsi::Value toJs(jsi::Runtime& rt, const Value& v) {
  if (auto* b = std::get_if<bool>(&v)) return jsi::Value(*b);
  if (auto* n = std::get_if<double>(&v)) return jsi::Value(*n);
  if (auto* s = std::get_if<std::string>(&v)) return jsi::String::createFromUtf8(rt, *s);
  if (auto* b = std::get_if<Bytes>(&v)) {
    if (!*b) return jsi::Value::null();
    jsi::ArrayBuffer buffer(rt, std::make_shared<SharedBytes>(*b));
    buffer.setExternalMemoryPressure(rt, (*b)->size()); // else the collector takes it for small
    return buffer;
  }
  return jsi::Value::undefined();
}

JsEngine::Arg toArg(jsi::Runtime& rt, const jsi::Value& v) {
  if (v.isNumber()) return {v.getNumber(), nullptr, 0};
  if (v.isBool()) return {v.getBool() ? 1.0 : 0.0, nullptr, 0};
  if (!v.isObject()) return {};
  jsi::Object o = v.getObject(rt);
  if (!o.isArrayBuffer(rt)) return {};
  jsi::ArrayBuffer buffer = std::move(o).getArrayBuffer(rt);
  return {0, buffer.data(rt), buffer.size(rt)};
}

class JsiEngine : public JsEngine {
 public:
  explicit JsiEngine(ErrorHandler onError) : onError_(std::move(onError)) {
    runtime_ = facebook::hermes::makeHermesRuntime(::hermes::vm::RuntimeConfig::Builder()
                                             .withMicrotaskQueue(true)
                                             // off by default: `let` in a loop would be shared by its closures
                                             .withES6BlockScoping(true)
                                             .build());
  }

  void setObject(
      const std::string& object,
      std::vector<std::pair<std::string, Function>> functions,
      std::vector<std::pair<std::string, Value>> values) override {
    jsi::Runtime& rt = *runtime_;
    jsi::Object o(rt);
    for (auto& [name, fn] : functions) {
      auto host = [fn = std::move(fn)](
                      jsi::Runtime& rt, const jsi::Value&, const jsi::Value* args, size_t count) -> jsi::Value {
        std::vector<Value> list;
        list.reserve(count);
        for (size_t i = 0; i < count; i++) list.push_back(fromJs(rt, args[i]));
        try {
          return toJs(rt, fn(list));
        } catch (const jsi::JSIException&) {
          throw;
        } catch (const std::exception& e) {
          throw jsi::JSError(rt, e.what());
        }
      };
      o.setProperty(
          rt, name.c_str(),
          jsi::Function::createFromHostFunction(rt, jsi::PropNameID::forUtf8(rt, name), 0, std::move(host)));
    }
    for (auto& [name, value] : values) o.setProperty(rt, name.c_str(), toJs(rt, value));
    rt.global().setProperty(rt, object.c_str(), o);
  }

  void setFast(const std::string& object, const std::vector<Fast>& functions, std::shared_ptr<void> self) override {
    jsi::Runtime& rt = *runtime_;
    jsi::Object o(rt);
    for (auto& f : functions) {
      auto host = [call = f.call, arity = static_cast<size_t>(f.arity), self](
                      jsi::Runtime& rt, const jsi::Value&, const jsi::Value* args, size_t count) -> jsi::Value {
        Arg list[Fast::kMax];
        for (size_t i = 0; i < arity; i++) list[i] = i < count ? toArg(rt, args[i]) : Arg{};
        return jsi::Value(call(self.get(), list));
      };
      o.setProperty(rt, f.name, jsi::Function::createFromHostFunction(rt, jsi::PropNameID::forAscii(rt, f.name), static_cast<unsigned>(f.arity), std::move(host)));
    }
    rt.global().setProperty(rt, object.c_str(), o);
  }

  void setHandles(const std::string& object, const std::string& name, std::function<void(int)> release) override {
    struct Handle : jsi::NativeState {
      Handle(int id, std::function<void(int)> release) : id(id), release(std::move(release)) {}
      ~Handle() override { release(id); }
      int id;
      std::function<void(int)> release;
    };
    jsi::Runtime& rt = *runtime_;
    auto create = [release = std::move(release)](jsi::Runtime& rt, const jsi::Value&, const jsi::Value* args, size_t count) -> jsi::Value {
      jsi::Object o(rt);
      if (count > 0 && args[0].isNumber()) o.setNativeState(rt, std::make_shared<Handle>(static_cast<int>(args[0].getNumber()), release));
      if (count > 1 && args[1].isNumber()) o.setExternalMemoryPressure(rt, static_cast<size_t>(args[1].getNumber()));
      return o;
    };
    rt.global().getPropertyAsObject(rt, object.c_str()).setProperty(
        rt, name.c_str(), jsi::Function::createFromHostFunction(rt, jsi::PropNameID::forUtf8(rt, name), 1, std::move(create)));
  }

  bool evaluate(std::string code, const std::string& url) override {
#ifdef LUPINE_AOT
    // the app is part of the program; what the shell has read (app.hbc) says only that
    (void)code;
    (void)url;
    return guard([&] { static_cast<facebook::hermes::HermesRuntime&>(*runtime_).evaluateSHUnit(sh_export_lupine_app); });
#else
    return guard([&] { runtime_->evaluateJavaScript(std::make_shared<jsi::StringBuffer>(std::move(code)), url); });
#endif
  }

  void call(const std::string& name, const std::vector<Value>& args) override {
    guard([&] {
      jsi::Runtime& rt = *runtime_;
      jsi::Value fn = rt.global().getProperty(rt, name.c_str());
      if (!fn.isObject()) return; // the app failed to start
      std::vector<jsi::Value> list;
      list.reserve(args.size());
      for (auto& a : args) list.push_back(toJs(rt, a));
      fn.getObject(rt).getFunction(rt).call(rt, static_cast<const jsi::Value*>(list.data()), list.size());
    });
  }

  void drainMicrotasks() override {
    // each error ends a drain, so go on until there is nothing left
    for (int i = 0; i < 100; i++) {
      if (guard([&] { runtime_->drainMicrotasks(); })) return;
    }
  }

#if LUPINE_TESTING
  std::string profile(double what) override {
    namespace sp = facebook::hermes::sampling_profiler;
    auto* api = jsi::castInterface<facebook::hermes::IHermesRootAPI>(facebook::hermes::makeHermesRootAPI());
    auto* hermes = jsi::castInterface<facebook::hermes::IHermes>(runtime_.get());
    if (!api || !hermes) return "";
    if (what > 0) {
      hermes->registerForProfiling();
      api->enableSamplingProfiler(hz_ = what);
      return "on";
    }
    if (what == 0) {
      api->disableSamplingProfiler();
      hermes->unregisterForProfiling();
      return "off";
    }
    // "12,34 name:line" of each function: how often it was at the top of the stack, and how often anywhere in it
    const sp::Profile found = hermes->dumpSampledTraceToProfile();
    uint64_t last = 0;
    for (const auto& sample : found.getSamplesRange()) last = std::max(last, sample.getTimestamp());
    std::map<std::string, std::pair<int, int>> names;
    int count = 0;
    for (const auto& sample : found.getSamplesRange()) {
      if (static_cast<double>(last - sample.getTimestamp()) > -what * 1000) continue;
      std::set<std::string> seen;
      bool top = true;
      for (const auto& frame : sample.getCallStackFramesRange()) {
        std::string name;
        if (auto* f = std::get_if<sp::ProfileSampleCallStackJSFunctionFrame>(&frame)) {
          name = std::string(f->getFunctionName());
          if (name.empty()) name = "?";
          if (f->hasFunctionLineNumber()) name += ":" + std::to_string(f->getFunctionLineNumber());
        } else if (auto* n = std::get_if<sp::ProfileSampleCallStackNativeFunctionFrame>(&frame)) name = "[" + std::string(n->getFunctionName()) + "]";
        else if (auto* h = std::get_if<sp::ProfileSampleCallStackHostFunctionFrame>(&frame)) name = "<" + std::string(h->getFunctionName()) + ">";
        else name = "(garbage collection)";
        if (top) names[name].first++;
        if (seen.insert(name).second) names[name].second++;
        top = false;
      }
      if (!top) count++; // nothing on the stack: it waited
    }
    std::vector<std::pair<std::string, std::pair<int, int>>> list(names.begin(), names.end());
    std::sort(list.begin(), list.end(), [](const auto& a, const auto& b) { return a.second.second > b.second.second; });
    std::string out = std::to_string(count) + "," + std::to_string(static_cast<int>(hz_));
    for (const auto& [name, n] : list) out += "\n" + std::to_string(n.first) + "," + std::to_string(n.second) + " " + name;
    return out;
  }
#endif

 private:
#if LUPINE_TESTING
  double hz_ = 0;
#endif
  template <typename F>
  bool guard(F&& fn) {
    try {
      fn();
      return true;
    } catch (const jsi::JSError& e) {
      onError_(e.getMessage() + "\n" + e.getStack());
    } catch (const std::exception& e) {
      onError_(e.what());
    }
    return false;
  }

  ErrorHandler onError_;
  std::unique_ptr<jsi::Runtime> runtime_;
};

} // namespace

std::unique_ptr<JsEngine> JsEngine::create(ErrorHandler onError) {
  return std::make_unique<JsiEngine>(std::move(onError));
}

} // namespace lupine
