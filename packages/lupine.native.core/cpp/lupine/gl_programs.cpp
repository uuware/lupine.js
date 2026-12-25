#include "gl_programs.h"

#include <algorithm>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <unordered_map>

namespace fs = std::filesystem;

namespace lupine::gl {

namespace {

constexpr size_t kMostMemory = 8u << 20, kMostFiles = 24u << 20, kMostBinary = 4u << 20;

struct Head {
  char magic[4] = {'L', 'G', 'P', '1'};
  uint32_t format = 0, size = 0, reserved = 0;
  uint64_t sum = 0;
};

fs::path folder;
Modules* modules = nullptr;
std::unordered_map<std::string, std::shared_ptr<const ProgramBinary>> known;
size_t memory = 0;
bool tidied = false;

uint64_t hashOf(const void* data, size_t size, uint64_t h) {
  const auto* p = static_cast<const uint8_t*>(data);
  for (size_t i = 0; i < size; i++) h = (h ^ p[i]) * 0x100000001b3ull;
  return h;
}

void remember(const std::string& key, std::shared_ptr<const ProgramBinary> binary) {
  if (memory + binary->bytes.size() > kMostMemory) known.clear(), memory = 0;
  memory += binary->bytes.size();
  known[key] = std::move(binary);
}

// an app that gets new shaders with each version would fill the folder: the oldest go
void tidy(const fs::path& in) {
  std::error_code e;
  struct File { fs::path path; fs::file_time_type time; size_t size; };
  std::vector<File> files;
  size_t all = 0;
  for (auto it = fs::directory_iterator(in, e); !e && it != fs::directory_iterator(); it.increment(e)) {
    std::error_code ignored;
    File f{it->path(), it->last_write_time(ignored), static_cast<size_t>(it->file_size(ignored))};
    all += f.size;
    files.push_back(std::move(f));
  }
  if (all <= kMostFiles) return;
  std::sort(files.begin(), files.end(), [](const File& a, const File& b) { return a.time < b.time; });
  for (auto& f : files) {
    if (all <= kMostFiles / 2) break;
    fs::remove(f.path, e);
    all -= f.size;
  }
}

} // namespace

void ProgramCache::open(Modules& m) { modules = &m; }

std::string ProgramCache::keyOf(const std::vector<std::string>& parts) {
  uint64_t a = 0xcbf29ce484222325ull, b = 0x9ae16a3b2f90404full;
  for (auto& s : parts) {
    const uint64_t size = s.size();
    a = hashOf(s.data(), s.size(), hashOf(&size, sizeof size, a));
    b = hashOf(s.data(), s.size(), hashOf(&size, sizeof size, b) + 0x2545f4914f6cdd1dull);
  }
  char text[33];
  std::snprintf(text, sizeof text, "%016llx%016llx", static_cast<unsigned long long>(a), static_cast<unsigned long long>(b));
  return text;
}

std::shared_ptr<const ProgramBinary> ProgramCache::find(const std::string& key) {
  auto it = known.find(key);
  if (it != known.end()) return it->second;
  if (!modules) return nullptr;
  if (folder.empty()) {
    const std::string cache = modules->host.directory("cache");
    folder = fs::path(std::u8string(cache.begin(), cache.end())) / "gl-programs";
  }
  std::ifstream in(folder / key, std::ios::binary);
  Head head;
  if (!in || !in.read(reinterpret_cast<char*>(&head), sizeof head) || std::memcmp(head.magic, Head().magic, 4) || !head.size || head.size > kMostBinary) return nullptr;
  auto binary = std::make_shared<ProgramBinary>();
  binary->format = head.format;
  binary->bytes.resize(head.size);
  // a driver may not survive half a file
  if (!in.read(reinterpret_cast<char*>(binary->bytes.data()), head.size) || hashOf(binary->bytes.data(), head.size, head.format) != head.sum) return nullptr;
  remember(key, binary);
  return binary;
}

void ProgramCache::put(const std::string& key, ProgramBinary b) {
  if (!modules || folder.empty() || b.bytes.empty() || b.bytes.size() > kMostBinary) return;
  if (known.count(key)) return;
  auto binary = std::make_shared<const ProgramBinary>(std::move(b));
  remember(key, binary);
  const bool first = !tidied;
  tidied = true;
  modules->queue("glPrograms").add([binary, first, in = folder, key] {
    std::error_code e;
    fs::create_directories(in, e);
    if (first) tidy(in);
    Head head;
    head.format = binary->format;
    head.size = static_cast<uint32_t>(binary->bytes.size());
    head.sum = hashOf(binary->bytes.data(), binary->bytes.size(), head.format);
    // complete or not there: the app may end at any time
    const fs::path half = in / (key + ".new");
    std::ofstream out(half, std::ios::binary | std::ios::trunc);
    out.write(reinterpret_cast<const char*>(&head), sizeof head);
    out.write(reinterpret_cast<const char*>(binary->bytes.data()), static_cast<std::streamsize>(binary->bytes.size()));
    out.close();
    if (out) fs::rename(half, in / key, e);
    if (!out || e) fs::remove(half, e);
  });
}

void ProgramCache::forget(const std::string& key) {
  auto it = known.find(key);
  if (it == known.end()) return;
  memory -= it->second->bytes.size();
  known.erase(it);
}

} // namespace lupine::gl
