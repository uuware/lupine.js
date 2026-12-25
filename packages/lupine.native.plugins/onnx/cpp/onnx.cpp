// ONNX Runtime through its C API: linked on iOS, a dynamic library on macOS, Windows (NuGet), Android (Maven) and HarmonyOS
// (ohpm @ohos/onnxruntime: liblibrary.so, ONNX Runtime 1.23.2 built for OpenHarmony). The texts are those of src/index.ts. Everything runs on the thread of the area "onnx".
#include <lupine/modules.h>

#include <algorithm>
#include <cstring>
#include <map>
#include <mutex>
#include <stdexcept>
#include <thread>

#include "onnxruntime_c_api.h"

#ifdef _WIN32
#include <windows.h>
#else
#include <dlfcn.h>
#endif
#ifdef __APPLE__
#include <TargetConditionals.h>
#include <mach-o/dyld.h>
#endif

using namespace lupine;

namespace {

const OrtApi* api = nullptr;
#if defined(__ANDROID__) || defined(__OHOS__)
void* library = nullptr;
#endif

void check(OrtStatus* status) {
  if (!status) return;
  const std::string message = api->GetErrorMessage(status);
  api->ReleaseStatus(status);
  throw std::runtime_error("onnx: " + message);
}

void load() {
  if (api) return;
  const OrtApiBase* base = nullptr;
#ifdef _WIN32
  if (HMODULE dll = LoadLibraryW(L"onnxruntime.dll")) base = reinterpret_cast<const OrtApiBase*(ORT_API_CALL*)()>(reinterpret_cast<void*>(GetProcAddress(dll, "OrtGetApiBase")))();
#elif defined(__ANDROID__)
  library = dlopen("libonnxruntime.so", RTLD_NOW);
  if (library) base = reinterpret_cast<const OrtApiBase* (*)()>(dlsym(library, "OrtGetApiBase"))();
#elif defined(__OHOS__)
  library = dlopen("liblibrary.so", RTLD_NOW);
  if (library) base = reinterpret_cast<const OrtApiBase* (*)()>(dlsym(library, "OrtGetApiBase"))();
#elif TARGET_OS_OSX
  char program[4096];
  uint32_t size = sizeof program;
  if (!_NSGetExecutablePath(program, &size)) {
    std::string path = program;
    path = path.substr(0, path.rfind('/')) + "/../Resources/libonnxruntime.dylib";
    if (void* library = dlopen(path.c_str(), RTLD_NOW)) base = reinterpret_cast<const OrtApiBase* (*)()>(dlsym(library, "OrtGetApiBase"))();
  }
#else
  base = OrtGetApiBase();
#endif
  if (!base) throw std::runtime_error("onnx: the library of ONNX Runtime is missing");
  api = base->GetApi(ORT_API_VERSION);
  if (!api) throw std::runtime_error("onnx: the library of ONNX Runtime is too old");
}

OrtEnv* environment() {
  static OrtEnv* env = nullptr;
  if (!env) check(api->CreateEnv(ORT_LOGGING_LEVEL_ERROR, "lupine", &env));
  return env;
}

// something of the API that is released at the end
template <class T>
struct Held {
  using Release = void(ORT_API_CALL*)(T*);
  Release release;
  T* p = nullptr;
  explicit Held(Release release) : release(release) {}
  ~Held() {
    if (p) release(p);
  }
  Held(const Held&) = delete;
  Held(Held&& o) noexcept : release(o.release), p(o.p) { o.p = nullptr; }
  operator T*() const { return p; }
};

struct Kind {
  const char* name;
  ONNXTensorElementDataType type;
  size_t size;
};
const Kind kinds[] = {
    {"float32", ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT, 4}, {"float16", ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT16, 2}, {"int64", ONNX_TENSOR_ELEMENT_DATA_TYPE_INT64, 8},
    {"int32", ONNX_TENSOR_ELEMENT_DATA_TYPE_INT32, 4},   {"uint8", ONNX_TENSOR_ELEMENT_DATA_TYPE_UINT8, 1},     {"int8", ONNX_TENSOR_ELEMENT_DATA_TYPE_INT8, 1},
    {"bool", ONNX_TENSOR_ELEMENT_DATA_TYPE_BOOL, 1},
};
const Kind& kindOf(ONNXTensorElementDataType type) {
  for (auto& k : kinds)
    if (k.type == type) return k;
  throw std::runtime_error("onnx: a type of values that isn't supported");
}
const Kind& kindOf(const std::string& name) {
  for (auto& k : kinds)
    if (name == k.name) return k;
  throw std::runtime_error("onnx: unknown type " + name);
}

std::string line(const std::string& name, const OrtTensorTypeAndShapeInfo* info) {
  ONNXTensorElementDataType type;
  size_t n = 0;
  check(api->GetTensorElementType(info, &type));
  check(api->GetDimensionsCount(info, &n));
  std::vector<int64_t> dims(n);
  check(api->GetDimensions(info, dims.data(), n));
  std::string text = name + '\t' + kindOf(type).name + '\t';
  for (size_t i = 0; i < n; i++) text += (i ? "," : "") + std::to_string(dims[i]);
  return text + '\n';
}

std::vector<std::string> split(const std::string& text, char by) {
  std::vector<std::string> list;
  for (size_t at = 0; at <= text.size();) {
    const size_t end = std::min(text.find(by, at), text.size());
    list.push_back(text.substr(at, end - at));
    at = end + 1;
  }
  return list;
}

// run() of a session that shall end early: cancel comes from another thread than the runs
struct Stops {
  std::mutex mutex;
  std::map<int, double> cancelled; // session: its runs up to this number
  int session = 0;                 // what runs now, with its number
  double serial = 0;
  OrtRunOptions* options = nullptr;
};
struct Cancelled : std::runtime_error {
  Cancelled() : std::runtime_error("onnx: cancelled") {}
};
class Running {
 public:
  Running(Stops& stops, int session, double serial) : stops_(stops), options_(api->ReleaseRunOptions) {
    check(api->CreateRunOptions(&options_.p));
    std::lock_guard<std::mutex> lock(stops_.mutex);
    if (serial > 0 && serial <= stops_.cancelled[session]) throw Cancelled();
    stops_.session = session;
    stops_.serial = serial;
    stops_.options = options_.p;
  }
  ~Running() {
    std::lock_guard<std::mutex> lock(stops_.mutex);
    stops_.options = nullptr;
  }
  const OrtRunOptions* options() const { return options_.p; }
  bool cancelled() const {
    std::lock_guard<std::mutex> lock(stops_.mutex);
    return stops_.serial > 0 && stops_.serial <= stops_.cancelled[stops_.session];
  }

 private:
  Stops& stops_;
  Held<OrtRunOptions> options_;
};

struct Session {
  std::string source;
  int threads = 0;
  std::string accelerator = "cpu";
  OrtSession* session = nullptr;
  std::shared_ptr<const uint8_t> bytes; // of the model, while it is loaded
  std::vector<std::string> inputs, outputs;

  ~Session() {
    if (session) api->ReleaseSession(session);
  }

  void open(Host& host, const std::string& wanted) {
    Held<OrtSessionOptions> options(api->ReleaseSessionOptions);
    check(api->CreateSessionOptions(&options.p));
    check(api->SetSessionGraphOptimizationLevel(options, ORT_ENABLE_ALL));
    check(api->SetIntraOpNumThreads(options, threads > 0 ? threads : std::clamp(static_cast<int>(std::thread::hardware_concurrency()) / 2, 2, 4)));
    // the memory goes back to the system after every run
    check(api->DisableCpuMemArena(options));
    accelerator = "cpu";
#if defined(__APPLE__)
    if (wanted == "auto") {
      const char* keys[] = {"ModelFormat", "MLComputeUnits"};
      const char* values[] = {"MLProgram", "ALL"};
      if (OrtStatus* status = api->SessionOptionsAppendExecutionProvider(options, "CoreML", keys, values, 2)) api->ReleaseStatus(status);
      else accelerator = "coreml";
    }
#elif defined(__ANDROID__)
    if (wanted == "auto") {
      using Append = OrtStatus* (*)(OrtSessionOptions*, uint32_t);
      auto append = reinterpret_cast<Append>(dlsym(library, "OrtSessionOptionsAppendExecutionProvider_Nnapi"));
      OrtStatus* status = append ? append(options, 0) : nullptr;
      if (status) api->ReleaseStatus(status);
      else if (append) accelerator = "nnapi";
    }
#endif
    if (session) api->ReleaseSession(session);
    session = nullptr;
    if (source.rfind("asset:/", 0) == 0) {
      size_t size = 0;
      bytes = host.mapAsset(source.substr(7), size);
      if (!bytes) throw std::runtime_error("no such asset: " + source);
      OrtStatus* status = api->CreateSessionFromArray(environment(), bytes.get(), size, options, &session);
      bytes = nullptr;
      check(status);
    } else {
#ifdef _WIN32
      std::wstring path(MultiByteToWideChar(CP_UTF8, 0, source.c_str(), -1, nullptr, 0), 0);
      MultiByteToWideChar(CP_UTF8, 0, source.c_str(), -1, path.data(), static_cast<int>(path.size()));
      check(api->CreateSession(environment(), path.c_str(), options, &session));
#else
      check(api->CreateSession(environment(), source.c_str(), options, &session));
#endif
    }
  }

  std::string describe(bool input, std::vector<std::string>& names) {
    size_t n = 0;
    check(input ? api->SessionGetInputCount(session, &n) : api->SessionGetOutputCount(session, &n));
    OrtAllocator* allocator = nullptr;
    check(api->GetAllocatorWithDefaultOptions(&allocator));
    names.clear();
    std::string text;
    for (size_t i = 0; i < n; i++) {
      char* name = nullptr;
      check(input ? api->SessionGetInputName(session, i, allocator, &name) : api->SessionGetOutputName(session, i, allocator, &name));
      names.emplace_back(name);
      check(api->AllocatorFree(allocator, name));
      Held<OrtTypeInfo> type(api->ReleaseTypeInfo);
      check(input ? api->SessionGetInputTypeInfo(session, i, &type.p) : api->SessionGetOutputTypeInfo(session, i, &type.p));
      const OrtTensorTypeAndShapeInfo* info = nullptr;
      check(api->CastTypeInfoToTensorInfo(type, &info));
      if (!info) throw std::runtime_error("onnx: only tensors are supported");
      text += line(names.back(), info);
    }
    return text;
  }

  Value run(const Args& args, Stops& stops) {
    const auto lines = split(toString(arg(args, 1)), '\n');
    std::vector<std::string> names;
    std::vector<Held<OrtValue>> values;
    Held<OrtMemoryInfo> memory(api->ReleaseMemoryInfo);
    check(api->CreateCpuMemoryInfo(OrtArenaAllocator, OrtMemTypeDefault, &memory.p));
    for (size_t i = 0; i < lines.size(); i++) {
      const auto parts = split(lines[i], '\t');
      if (parts.size() < 3) throw std::runtime_error("onnx.run: bad input");
      const Kind& kind = kindOf(parts[1]);
      std::vector<int64_t> dims;
      size_t count = 1;
      if (!parts[2].empty())
        for (auto& d : split(parts[2], ',')) {
          dims.push_back(std::stoll(d));
          count *= static_cast<size_t>(std::max<int64_t>(dims.back(), 0));
        }
      const auto& data = toBytes(arg(args, i + 2));
      if (data.size() != count * kind.size) throw std::runtime_error("onnx.run: " + parts[0] + " has " + std::to_string(data.size()) + " bytes instead of " + std::to_string(count * kind.size));
      names.push_back(parts[0]);
      values.emplace_back(api->ReleaseValue);
      check(api->CreateTensorWithDataAsOrtValue(memory, const_cast<uint8_t*>(data.data()), data.size(), dims.data(), dims.size(), kind.type, &values.back().p));
    }
    std::vector<const char*> in, out;
    std::vector<const OrtValue*> given;
    for (auto& n : names) in.push_back(n.c_str());
    for (auto& v : values) given.push_back(v.p);
    for (auto& n : outputs) out.push_back(n.c_str());
    std::vector<OrtValue*> raw(out.size(), nullptr);
    const Running running(stops, toInt(arg(args, 0)), toNumber(arg(args, lines.size() + 2)));
    OrtStatus* status = api->Run(session, running.options(), in.data(), given.data(), in.size(), out.data(), out.size(), raw.data());
    std::vector<Held<OrtValue>> results;
    for (auto* v : raw) {
      results.emplace_back(api->ReleaseValue);
      results.back().p = v;
    }
    if (status && running.cancelled()) {
      api->ReleaseStatus(status);
      throw Cancelled();
    }
    check(status);

    std::string head = accelerator + '\f';
    std::vector<std::pair<const void*, size_t>> parts;
    for (size_t i = 0; i < raw.size(); i++) {
      Held<OrtTensorTypeAndShapeInfo> info(api->ReleaseTensorTypeAndShapeInfo);
      check(api->GetTensorTypeAndShape(raw[i], &info.p));
      head += line(outputs[i], info);
      size_t count = 0;
      ONNXTensorElementDataType type;
      check(api->GetTensorShapeElementCount(info, &count));
      check(api->GetTensorElementType(info, &type));
      void* data = nullptr;
      check(api->GetTensorMutableData(raw[i], &data));
      parts.emplace_back(data, count * kindOf(type).size);
    }
    const auto up = [](size_t n) { return (n + 7) & ~size_t(7); };
    size_t size = up(4 + head.size());
    for (auto& p : parts) size += up(p.second);
    std::vector<uint8_t> bytes(size);
    const uint32_t length = static_cast<uint32_t>(head.size());
    std::memcpy(bytes.data(), &length, 4);
    std::memcpy(bytes.data() + 4, head.data(), head.size());
    size_t at = up(4 + head.size());
    for (auto& p : parts) {
      if (p.second) std::memcpy(bytes.data() + at, p.first, p.second);
      at += up(p.second);
    }
    return makeBytes(std::move(bytes));
  }
};

} // namespace

void lupineRegisterOnnx(Modules& modules) {
  struct State {
    std::map<int, std::unique_ptr<Session>> sessions;
    Stops stops;
    int next = 1;
    Session& find(const Value& id) {
      auto it = sessions.find(toInt(id));
      if (it == sessions.end()) throw std::runtime_error("onnx: the session is closed");
      return *it->second;
    }
  };
  auto state = std::make_shared<State>();
  Host& host = modules.host;

  modules.add("onnx.create", [state, &host](const Args& a) -> Value {
    load();
    auto s = std::make_unique<Session>();
    s->source = toString(arg(a, 0));
    s->threads = toInt(arg(a, 2));
    const std::string wanted = toString(arg(a, 1));
    try {
      s->open(host, wanted);
    } catch (const std::exception&) {
      if (wanted == "cpu") throw;
      s->open(host, "cpu");
    }
    const std::string inputs = s->describe(true, s->inputs), outputs = s->describe(false, s->outputs);
    const int id = state->next++;
    const std::string text = std::to_string(id) + '\t' + s->accelerator + '\f' + inputs + '\f' + outputs;
    state->sessions[id] = std::move(s);
    return text;
  });
  modules.add("onnx.run", [state, &host](const Args& a) -> Value {
    Session& s = state->find(arg(a, 0));
    try {
      return s.run(a, state->stops);
    } catch (const Cancelled&) {
      throw;
    } catch (const std::exception&) {
      if (s.accelerator == "cpu") throw;
      s.open(host, "cpu");
      return s.run(a, state->stops);
    }
  });
  // called on the UI thread (callSync), while a run is busy on the thread of the area
  modules.add("onnx.cancel", [state](const Args& a) -> Value {
    Stops& stops = state->stops;
    const int id = toInt(arg(a, 0));
    const double serial = toNumber(arg(a, 1));
    std::lock_guard<std::mutex> lock(stops.mutex);
    double& last = stops.cancelled[id];
    last = std::max(last, serial);
    if (stops.options && stops.session == id && stops.serial > 0 && stops.serial <= last) check(api->RunOptionsSetTerminate(stops.options));
    return {};
  });
  modules.add("onnx.close", [state](const Args& a) -> Value {
    state->sessions.erase(toInt(arg(a, 0)));
    return {};
  });
}
