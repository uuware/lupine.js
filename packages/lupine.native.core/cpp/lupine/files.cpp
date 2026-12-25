// fs.*: files, the same on every platform. Paths are absolute, or asset:/name for files bundled with the app.
// random.bytes: the random numbers of the system (crypto.getRandomValues).
#include <algorithm>
#include <filesystem>
#include <fstream>
#include <stdexcept>
#ifdef _WIN32
#include <windows.h>
#include <bcrypt.h>
#elif defined(__OHOS__)
#include <unistd.h>
#else
#include <cstdlib>
#endif

#include "modules.h"

namespace lupine {
namespace {

namespace fs = std::filesystem;

// paths are UTF-8, also on Windows
fs::path toPath(const Value& v) {
  const std::string& s = toString(v);
  if (s.empty()) throw std::runtime_error("empty path");
  return fs::path(std::u8string(s.begin(), s.end()));
}

std::string fromPath(const fs::path& p) {
  const std::u8string s = p.generic_u8string();
  return std::string(s.begin(), s.end());
}

std::vector<uint8_t> read(Host& host, const Value& v) {
  const std::string& name = toString(v);
  std::vector<uint8_t> data;
  if (name.rfind("asset:/", 0) == 0) {
    if (!host.readAsset(name.substr(7), data)) throw std::runtime_error("no such asset: " + name);
    return data;
  }
  std::ifstream in(toPath(v), std::ios::binary);
  if (!in) throw std::runtime_error("cannot read " + name);
  in.seekg(0, std::ios::end);
  data.resize(static_cast<size_t>(in.tellg()));
  in.seekg(0);
  in.read(reinterpret_cast<char*>(data.data()), static_cast<std::streamsize>(data.size()));
  return data;
}

void write(const Args& a, std::ios::openmode mode) {
  const fs::path path = toPath(arg(a, 0));
  std::error_code ignored;
  fs::create_directories(path.parent_path(), ignored);
  std::ofstream out(path, std::ios::binary | mode);
  if (!out) throw std::runtime_error("cannot write " + toString(arg(a, 0)));
  if (auto* text = std::get_if<std::string>(&arg(a, 1))) {
    out.write(text->data(), static_cast<std::streamsize>(text->size()));
  } else {
    const auto& bytes = toBytes(arg(a, 1));
    out.write(reinterpret_cast<const char*>(bytes.data()), static_cast<std::streamsize>(bytes.size()));
  }
  if (!out) throw std::runtime_error("cannot write " + toString(arg(a, 0)));
}

const char kDigits[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

std::string toBase64(const std::vector<uint8_t>& in) {
  std::string out;
  out.reserve((in.size() + 2) / 3 * 4);
  for (size_t i = 0; i < in.size(); i += 3) {
    const uint32_t v = in[i] << 16 | (i + 1 < in.size() ? in[i + 1] << 8 : 0) | (i + 2 < in.size() ? in[i + 2] : 0);
    out += {kDigits[v >> 18], kDigits[v >> 12 & 63], i + 1 < in.size() ? kDigits[v >> 6 & 63] : '=', i + 2 < in.size() ? kDigits[v & 63] : '='};
  }
  return out;
}

std::vector<uint8_t> fromBase64(const std::string& in) {
  int8_t value[256];
  std::fill(value, value + 256, -1);
  for (int i = 0; i < 64; i++) value[static_cast<uint8_t>(kDigits[i])] = static_cast<int8_t>(i);
  std::vector<uint8_t> out;
  out.reserve(in.size() / 4 * 3);
  uint32_t bits = 0;
  int count = 0;
  for (unsigned char c : in) {
    if (value[c] < 0) continue;
    bits = bits << 6 | static_cast<uint32_t>(value[c]);
    if ((count += 6) < 8) continue;
    count -= 8;
    out.push_back(static_cast<uint8_t>(bits >> count));
  }
  return out;
}

// throws rather than giving what could be guessed
std::vector<uint8_t> randomBytes(size_t size) {
  std::vector<uint8_t> data(size);
  if (!size) return data;
#ifdef _WIN32
  if (BCryptGenRandom(nullptr, data.data(), static_cast<ULONG>(size), BCRYPT_USE_SYSTEM_PREFERRED_RNG) != 0) throw std::runtime_error("no random numbers");
#elif defined(__OHOS__)
  for (size_t at = 0; at < size; at += 256) // (at most 256 at once)
    if (getentropy(data.data() + at, std::min<size_t>(256, size - at)) != 0) throw std::runtime_error("no random numbers");
#else
  arc4random_buf(data.data(), size);
#endif
  return data;
}

} // namespace

void registerFiles(Modules& m) {
  Host& host = m.host;
  // (how many, 65536 at most)
  m.add("random.bytes", [](const Args& a) { return makeBytes(randomBytes(static_cast<size_t>(std::clamp(toNumber(arg(a, 0)), 0.0, 65536.0)))); });
  m.add("fs.read", [&host](const Args& a) { return makeBytes(read(host, arg(a, 0))); });
  m.add("fs.readText", [&host](const Args& a) -> Value {
    const auto data = read(host, arg(a, 0));
    return std::string(data.begin(), data.end());
  });
  m.add("fs.readBase64", [&host](const Args& a) -> Value { return toBase64(read(host, arg(a, 0))); });
  m.add("fs.writeBase64", [](const Args& a) -> Value { return write({arg(a, 0), makeBytes(fromBase64(toString(arg(a, 1))))}, std::ios::trunc), Value(); });
  m.add("fs.write", [](const Args& a) -> Value { return write(a, std::ios::trunc), Value(); });
  m.add("fs.append", [](const Args& a) -> Value { return write(a, std::ios::app), Value(); });
  m.add("fs.remove", [](const Args& a) -> Value {
    std::error_code ignored;
    return static_cast<double>(fs::remove_all(toPath(arg(a, 0)), ignored));
  });
  m.add("fs.mkdir", [](const Args& a) -> Value { return fs::create_directories(toPath(arg(a, 0))); });
  m.add("fs.move", [](const Args& a) -> Value { return fs::rename(toPath(arg(a, 0)), toPath(arg(a, 1))), Value(); });
  m.add("fs.copy", [&host](const Args& a) -> Value {
    if (toString(arg(a, 0)).rfind("asset:/", 0) == 0) return write({arg(a, 1), makeBytes(read(host, arg(a, 0)))}, std::ios::trunc), Value();
    fs::copy(toPath(arg(a, 0)), toPath(arg(a, 1)), fs::copy_options::overwrite_existing | fs::copy_options::recursive);
    return {};
  });
  // "name\nname"
  m.add("fs.list", [](const Args& a) -> Value {
    std::string names;
    std::error_code error;
    for (auto& entry : fs::directory_iterator(toPath(arg(a, 0)), error)) names += (names.empty() ? "" : "\n") + fromPath(entry.path().filename());
    return names;
  });
  // "size,modified (ms),isDirectory", null if there is no such file
  m.add("fs.stat", [](const Args& a) -> Value {
    const fs::path path = toPath(arg(a, 0));
    std::error_code error;
    const auto status = fs::status(path, error);
    if (error || !fs::exists(status)) return {};
    const bool dir = fs::is_directory(status);
    const auto age = fs::file_time_type::clock::now() - fs::last_write_time(path, error);
    const auto time = std::chrono::system_clock::now() - std::chrono::duration_cast<std::chrono::milliseconds>(age);
    const auto ms = std::chrono::duration_cast<std::chrono::milliseconds>(time.time_since_epoch()).count();
    return std::to_string(dir ? 0 : fs::file_size(path, error)) + "," + std::to_string(ms) + "," + (dir ? "1" : "0");
  });
}

} // namespace lupine
