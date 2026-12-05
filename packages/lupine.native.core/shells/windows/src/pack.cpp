#include "pack.h"

#include <cstring>
#include <map>
#include <windows.h>

namespace lupine {

namespace {

struct Pack {
  std::map<std::string, Packed> files;

  // "LPK1", u32 count, then for each file: u32 length of the name, u32 size, u64 offset, name
  Pack() {
    HRSRC found = FindResourceW(nullptr, L"LUPINE_PACK", MAKEINTRESOURCEW(10)); // RT_RCDATA
    HGLOBAL loaded = found ? LoadResource(nullptr, found) : nullptr;
    const auto* base = loaded ? static_cast<const uint8_t*>(LockResource(loaded)) : nullptr;
    if (!base || std::memcmp(base, "LPK1", 4) != 0) return;
    uint32_t count;
    std::memcpy(&count, base + 4, 4);
    const uint8_t* p = base + 8;
    for (uint32_t i = 0; i < count; i++) {
      uint32_t head[2];
      uint64_t offset;
      std::memcpy(head, p, 8);
      std::memcpy(&offset, p + 8, 8);
      files[std::string(reinterpret_cast<const char*>(p + 16), head[0])] = {base + offset, head[1]};
      p += 16 + head[0];
    }
  }
};

const Pack& pack() {
  static const Pack p;
  return p;
}

} // namespace

bool packed(const std::string& name, Packed& file) {
  const auto it = pack().files.find(name);
  if (it == pack().files.end()) return false;
  file = it->second;
  return true;
}

} // namespace lupine
