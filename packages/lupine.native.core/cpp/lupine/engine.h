#pragma once
#include <cstdint>
#include <functional>
#include <memory>
#include <string>
#include <vector>
#include "value.h"

namespace lupine {

// The thin layer over the JS engine. Two implementations, both Hermes:
//   engine_jsi.cpp   C++ JSI   (Android, iOS, macOS)
//   engine_napi.cpp  C Node-API (Windows: the official Windows build only has a C ABI)
class JsEngine {
 public:
  using Function = std::function<Value(const std::vector<Value>& args)>;
  using ErrorHandler = std::function<void(const std::string& message)>;

  virtual ~JsEngine() = default;
  // globalThis[object] = { name: fn, ... }, plus plain values
  virtual void setObject(
      const std::string& object,
      std::vector<std::pair<std::string, Function>> functions,
      std::vector<std::pair<std::string, Value>> values) = 0;
  // globalThis[object][name](id, bytes) returns an object; release(id) is called after it has been collected, on any thread
  virtual void setHandles(const std::string& object, const std::string& name, std::function<void(int)> release) = 0;
  // An argument of a fast function: a number (true: 1, null: 0) or an ArrayBuffer, as it is and only during the call.
  struct Arg {
    double number;
    uint8_t* data; // null: no buffer
    size_t size;
  };
  // Its arguments and its result cost nothing on the heap. args has arity entries.
  struct Fast {
    static constexpr int kMax = 16;
    const char* name;
    int arity;
    double (*call)(void* self, const Arg* args);
  };
  // globalThis[object] = { name: fn, ... }; self lives as long as one of the functions
  virtual void setFast(const std::string& object, const std::vector<Fast>& functions, std::shared_ptr<void> self) = 0;
  // JS source or Hermes bytecode
  virtual bool evaluate(std::string code, const std::string& url) = 0;
  // globalThis[name](...args)
  virtual void call(const std::string& name, const std::vector<Value>& args) = 0;
  virtual void drainMicrotasks() = 0;
#if LUPINE_TESTING
  // Where the time goes: hz > 0 begins to look at the stack so many times a second; -ms tells what was found in the last
  // ms (and forgets what was before); 0 ends it. "" if this engine can't. See "profile" in runtime.cpp.
  virtual std::string profile(double) { return ""; }
#endif

  static std::unique_ptr<JsEngine> create(ErrorHandler onError);
};

} // namespace lupine
