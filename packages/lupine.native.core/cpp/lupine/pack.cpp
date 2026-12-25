// pack.*: entries of packs (pack.h), read on the device: an entry when a page needs it (the index once), every entry
// checked and the SHA-256 of the file after a download.
#include "pack.h"

#include <cstring>
#include <filesystem>
#include <fstream>
#include <memory>
#include <mutex>
#include <stdexcept>

#include "miniz.h"

namespace lupine::pack {

uint32_t seedOf(const std::string& text) {
  uint32_t h = 0x811c9dc5u;
  for (unsigned char b : text) h = (h ^ b) * 0x01000193u;
  return h;
}

// murmur3's finalizer of seed + n·golden: the 4 bytes of the stream at block n
static uint32_t block(uint32_t seed, uint32_t n) {
  uint32_t x = seed + n * 0x9e3779b9u;
  x ^= x >> 16;
  x *= 0x85ebca6bu;
  x ^= x >> 13;
  x *= 0xc2b2ae35u;
  x ^= x >> 16;
  return x;
}

void xorStream(uint8_t* data, size_t n, uint32_t seed, uint64_t at) {
  uint64_t last = ~0ull;
  uint32_t word = 0;
  for (size_t i = 0; i < n; i++) {
    const uint64_t pos = at + i;
    const uint64_t b = pos >> 2;
    if (b != last) {
      last = b;
      word = block(seed, static_cast<uint32_t>(b));
    }
    data[i] ^= static_cast<uint8_t>(word >> ((pos & 3) * 8));
  }
}

static uint32_t u32(const uint8_t* p) { return p[0] | p[1] << 8 | p[2] << 16 | static_cast<uint32_t>(p[3]) << 24; }

// ---- ChaCha20 (RFC 8439)
static uint32_t rotl(uint32_t x, int n) { return x << n | x >> (32 - n); }
static void chachaBlock(const uint32_t key[8], uint32_t counter, const uint32_t nonce[3], uint8_t out[64]) {
  uint32_t s[16] = {0x61707865, 0x3320646e, 0x79622d32, 0x6b206574};
  for (int i = 0; i < 8; i++) s[4 + i] = key[i];
  s[12] = counter;
  for (int i = 0; i < 3; i++) s[13 + i] = nonce[i];
  uint32_t x[16];
  std::memcpy(x, s, sizeof s);
  auto qr = [&x](int a, int b, int c, int d) {
    x[a] += x[b];
    x[d] = rotl(x[d] ^ x[a], 16);
    x[c] += x[d];
    x[b] = rotl(x[b] ^ x[c], 12);
    x[a] += x[b];
    x[d] = rotl(x[d] ^ x[a], 8);
    x[c] += x[d];
    x[b] = rotl(x[b] ^ x[c], 7);
  };
  for (int i = 0; i < 10; i++) {
    qr(0, 4, 8, 12);
    qr(1, 5, 9, 13);
    qr(2, 6, 10, 14);
    qr(3, 7, 11, 15);
    qr(0, 5, 10, 15);
    qr(1, 6, 11, 12);
    qr(2, 7, 8, 13);
    qr(3, 4, 9, 14);
  }
  for (int i = 0; i < 16; i++) {
    const uint32_t v = x[i] + s[i];
    out[i * 4] = static_cast<uint8_t>(v);
    out[i * 4 + 1] = static_cast<uint8_t>(v >> 8);
    out[i * 4 + 2] = static_cast<uint8_t>(v >> 16);
    out[i * 4 + 3] = static_cast<uint8_t>(v >> 24);
  }
}

void chacha20(uint8_t* data, size_t n, const uint8_t* key, const uint8_t* nonce, uint64_t at) {
  uint32_t k[8], nn[3];
  for (int i = 0; i < 8; i++) k[i] = u32(key + i * 4);
  for (int i = 0; i < 3; i++) nn[i] = u32(nonce + i * 4);
  uint8_t block[64];
  uint64_t have = UINT64_MAX;
  for (size_t i = 0; i < n; i++) {
    const uint64_t pos = at + i;
    if (pos / 64 != have) {
      have = pos / 64;
      chachaBlock(k, static_cast<uint32_t>(have), nn, block);
    }
    data[i] ^= block[pos & 63];
  }
}

/** the bytes after the header as they were: XOR the stream of the pack */
static void decode(const Index& index, uint8_t* data, size_t n, uint64_t at) {
  if (index.keyed) chacha20(data, n, index.key, index.nonce, at);
  else xorStream(data, n, index.seed, at);
}

// one entry of a pack, unpacked (a page, a picture, a library of an app)
static constexpr uint64_t kMaxEntry = 128ull * 1024 * 1024;

Index readIndex(const ReadAt& read, uint64_t fileSize, const std::string& key) {
  std::vector<uint8_t> head;
  if (fileSize < 10 || !read(0, 5, head) || std::memcmp(head.data(), "LCP", 3) != 0 || (head[3] != '1' && head[3] != '2')) throw std::runtime_error("not a pack");
  const size_t n = head[4];
  std::vector<uint8_t> name;
  if (!n || !read(5, n, name)) throw std::runtime_error("not a pack");
  Index index;
  index.name.assign(name.begin(), name.end());
  index.seed = seedOf("lupine.pack:" + index.name);
  index.fileSize = fileSize;
  uint64_t at = 5 + n;
  if (head[3] == '2') {
    if (key.empty()) throw std::runtime_error("the pack needs its key (CMS_PACK_KEY)");
    std::vector<uint8_t> nonce;
    if (!read(at, sizeof index.nonce, nonce)) throw std::runtime_error("broken pack");
    std::memcpy(index.nonce, nonce.data(), sizeof index.nonce);
    at += sizeof index.nonce;
    Sha256 sha;
    const std::string text = "lupine.pack:" + index.name + "\n" + key;
    sha.add(reinterpret_cast<const uint8_t*>(text.data()), text.size());
    sha.digest(index.key);
    index.keyed = true;
  } else if (!key.empty()) {
    // an app with a key takes only packs made with it (one made before the key was set: build it again)
    throw std::runtime_error("the pack has no key (build it again with CMS_PACK_KEY)");
  }
  std::vector<uint8_t> sizeBytes;
  if (!read(at, 4, sizeBytes)) throw std::runtime_error("broken pack");
  decode(index, sizeBytes.data(), 4, at);
  const uint32_t size = u32(sizeBytes.data());
  std::vector<uint8_t> list;
  if (size < 4 || at + 4 + size > fileSize || !read(at + 4, size, list)) throw std::runtime_error(index.keyed ? "broken pack (or another key)" : "broken pack");
  decode(index, list.data(), list.size(), at + 4);
  const uint8_t* p = list.data();
  const uint8_t* end = p + list.size();
  const uint32_t count = u32(p);
  p += 4;
  for (uint32_t i = 0; i < count; i++) {
    if (end - p < 2) throw std::runtime_error("broken pack");
    const size_t length = p[0] | p[1] << 8;
    p += 2;
    if (static_cast<size_t>(end - p) < length + 16) throw std::runtime_error("broken pack");
    std::string key(reinterpret_cast<const char*>(p), length);
    p += length;
    Entry e{u32(p), u32(p + 4), u32(p + 8), u32(p + 12)};
    p += 16;
    if (static_cast<uint64_t>(e.at) + e.size > fileSize) throw std::runtime_error("broken pack");
    // its length is memory of the app: no more than deflate can make of its bytes, and never a few GB (an app that is
    // ended by the system reads the same pack again at its next start)
    if (e.length > kMaxEntry || e.length > static_cast<uint64_t>(e.size) * 1032 + 64) throw std::runtime_error("broken pack");
    index.entries[key] = e;
  }
  return index;
}

std::vector<uint8_t> readEntry(const Index& index, const Entry& entry, const ReadAt& read) {
  std::vector<uint8_t> packed;
  if (!read(entry.at, entry.size, packed)) throw std::runtime_error("broken pack");
  decode(index, packed.data(), packed.size(), entry.at);
  std::vector<uint8_t> out(entry.length);
  if (entry.length) {
    const size_t got = tinfl_decompress_mem_to_mem(out.data(), out.size(), packed.data(), packed.size(), 0);
    if (got != entry.length) throw std::runtime_error("broken pack");
  }
  if (static_cast<uint32_t>(mz_crc32(MZ_CRC32_INIT, out.data(), out.size())) != entry.crc) throw std::runtime_error("broken pack");
  return out;
}

// ---- SHA-256 (FIPS 180-4)
static const uint32_t K[64] = {
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be,
    0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa,
    0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85,
    0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3,
    0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f,
    0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2};

static uint32_t rotr(uint32_t x, int n) { return x >> n | x << (32 - n); }

Sha256::Sha256() {
  const uint32_t start[8] = {0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19};
  std::memcpy(h_, start, sizeof h_);
}

void Sha256::block(const uint8_t* p) {
  uint32_t w[64];
  for (int i = 0; i < 16; i++) w[i] = static_cast<uint32_t>(p[i * 4]) << 24 | p[i * 4 + 1] << 16 | p[i * 4 + 2] << 8 | p[i * 4 + 3];
  for (int i = 16; i < 64; i++) {
    const uint32_t s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >> 3);
    const uint32_t s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >> 10);
    w[i] = w[i - 16] + s0 + w[i - 7] + s1;
  }
  uint32_t a = h_[0], b = h_[1], c = h_[2], d = h_[3], e = h_[4], f = h_[5], g = h_[6], h = h_[7];
  for (int i = 0; i < 64; i++) {
    const uint32_t t1 = h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i];
    const uint32_t t2 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c));
    h = g;
    g = f;
    f = e;
    e = d + t1;
    d = c;
    c = b;
    b = a;
    a = t1 + t2;
  }
  h_[0] += a;
  h_[1] += b;
  h_[2] += c;
  h_[3] += d;
  h_[4] += e;
  h_[5] += f;
  h_[6] += g;
  h_[7] += h;
}

void Sha256::add(const uint8_t* data, size_t n) {
  total_ += n;
  while (n) {
    const size_t take = std::min(n, sizeof buf_ - used_);
    std::memcpy(buf_ + used_, data, take);
    used_ += take;
    data += take;
    n -= take;
    if (used_ == sizeof buf_) {
      block(buf_);
      used_ = 0;
    }
  }
}

void Sha256::digest(uint8_t out[32]) {
  if (!done_) {
    done_ = true;
    const uint64_t bits = total_ * 8;
    const uint8_t one = 0x80, zero = 0;
    add(&one, 1);
    while (used_ != 56) add(&zero, 1);
    uint8_t length[8];
    for (int i = 0; i < 8; i++) length[i] = static_cast<uint8_t>(bits >> (56 - i * 8));
    add(length, 8);
  }
  for (int i = 0; i < 8; i++)
    for (int j = 0; j < 4; j++) out[i * 4 + j] = static_cast<uint8_t>(h_[i] >> (24 - j * 8));
}

std::string Sha256::hex() {
  uint8_t bytes[32];
  digest(bytes);
  static const char digits[] = "0123456789abcdef";
  std::string out;
  for (uint8_t v : bytes) {
    out += digits[v >> 4];
    out += digits[v & 15];
  }
  return out;
}

} // namespace lupine::pack

#ifndef LUPINE_PACK_ALONE
#include "modules.h"

namespace lupine {
namespace {

namespace fs = std::filesystem;

// a pack being read: its index, and how its bytes are read (an asset of the app: all of them, kept)
struct Opened {
  pack::Index index;
  pack::ReadAt read;
  uint64_t size = 0;
};

std::mutex openedMutex;
std::map<std::string, std::shared_ptr<Opened>> opened;
// the key of the packs (LCP2; packs.key): that of the site of the app
std::string packKey;

fs::path toPath(const std::string& s) { return fs::path(std::u8string(s.begin(), s.end())); }

/** how the bytes of a file are read, and its size (an asset of the app: all of them, kept) */
pack::ReadAt readerOf(Host& host, const std::string& name, uint64_t& size) {
  if (name.empty()) throw std::runtime_error("empty path");
  if (name.rfind("asset:/", 0) == 0) {
    auto data = std::make_shared<std::vector<uint8_t>>();
    if (!host.readAsset(name.substr(7), *data)) throw std::runtime_error("no such file: " + name);
    size = data->size();
    return [data](uint64_t at, size_t n, std::vector<uint8_t>& out) {
      if (at + n > data->size()) return false;
      out.assign(data->begin() + static_cast<std::ptrdiff_t>(at), data->begin() + static_cast<std::ptrdiff_t>(at + n));
      return true;
    };
  }
  const fs::path path = toPath(name);
  std::error_code error;
  size = fs::file_size(path, error);
  if (error) throw std::runtime_error("no such file: " + name);
  return [path](uint64_t at, size_t n, std::vector<uint8_t>& out) {
    std::ifstream in(path, std::ios::binary);
    if (!in) return false;
    in.seekg(static_cast<std::streamoff>(at));
    out.resize(n);
    in.read(reinterpret_cast<char*>(out.data()), static_cast<std::streamsize>(n));
    return static_cast<size_t>(in.gcount()) == n;
  };
}

std::shared_ptr<Opened> open(Host& host, const std::string& name) {
  const bool asset = name.rfind("asset:/", 0) == 0;
  uint64_t size = 0;
  if (!asset) {
    std::error_code error;
    size = fs::file_size(toPath(name), error);
    if (error) throw std::runtime_error("no such pack: " + name);
  }
  {
    std::lock_guard<std::mutex> lock(openedMutex);
    auto it = opened.find(name);
    // a file written again (another pack at the same place): read again
    if (it != opened.end() && (asset || it->second->size == size)) return it->second;
  }
  auto o = std::make_shared<Opened>();
  o->read = readerOf(host, name, o->size);
  std::string key;
  {
    std::lock_guard<std::mutex> lock(openedMutex);
    key = packKey;
  }
  o->index = pack::readIndex(o->read, o->size, key);
  std::lock_guard<std::mutex> lock(openedMutex);
  opened[name] = o;
  return o;
}

} // namespace

void registerPack(Modules& m) {
  Host& host = m.host;
  // (key): the key of the packs from now on (an LCP2 is read with it); what was read of packs is read again
  m.add("pack.key", [](const Args& a) -> Value {
    std::lock_guard<std::mutex> lock(openedMutex);
    const std::string key = toString(arg(a, 0));
    if (key != packKey) opened.clear();
    packKey = key;
    return {};
  });
  // (pack, name): the text of an entry, null when the pack has none of that name
  m.add("pack.read", [&host](const Args& a) -> Value {
    auto o = open(host, toString(arg(a, 0)));
    auto it = o->index.entries.find(toString(arg(a, 1)));
    if (it == o->index.entries.end()) return {};
    const auto bytes = pack::readEntry(o->index, it->second, o->read);
    return std::string(bytes.begin(), bytes.end());
  });
  // every entry read and checked (a pack just downloaded): "name\ncount"; throws when one is broken
  m.add("pack.check", [&host](const Args& a) -> Value {
    auto o = open(host, toString(arg(a, 0)));
    for (auto& [key, entry] : o->index.entries) pack::readEntry(o->index, entry, o->read);
    return o->index.name + "\n" + std::to_string(o->index.entries.size());
  });
  // the SHA-256 of a whole file (hex), any file (a download before it is checked)
  m.add("pack.sha256", [&host](const Args& a) -> Value {
    if (std::holds_alternative<Bytes>(arg(a, 0))) { // bytes instead of a file
      const auto& data = toBytes(arg(a, 0));
      pack::Sha256 sha;
      sha.add(data.data(), data.size());
      return sha.hex();
    }
    uint64_t size = 0;
    const auto read = readerOf(host, toString(arg(a, 0)), size);
    pack::Sha256 sha;
    std::vector<uint8_t> chunk;
    for (uint64_t at = 0; at < size; at += 65536) {
      const size_t n = static_cast<size_t>(std::min<uint64_t>(65536, size - at));
      if (!read(at, n, chunk)) throw std::runtime_error("cannot read " + toString(arg(a, 0)));
      sha.add(chunk.data(), n);
    }
    return sha.hex();
  });
  // (pack, prefix, dir): the entries whose names start with prefix as files of dir (the rest of the name: their path
  // there); one that is there with its size stays. How many there are.
  m.add("pack.extract", [&host](const Args& a) -> Value {
    auto o = open(host, toString(arg(a, 0)));
    const std::string prefix = toString(arg(a, 1));
    const fs::path dir = toPath(toString(arg(a, 2)));
    double count = 0;
    for (auto it = o->index.entries.lower_bound(prefix); it != o->index.entries.end() && it->first.rfind(prefix, 0) == 0; ++it) {
      const std::string rest = it->first.substr(prefix.size());
      const fs::path relative = toPath(rest);
      bool safe = !rest.empty() && relative.is_relative() && !relative.has_root_name() && rest.find_first_of("\\:") == std::string::npos;
      for (const auto& part : relative) safe = safe && part != ".." && part != ".";
      if (!safe) throw std::runtime_error("an entry outside its folder: " + it->first);
      const fs::path target = dir / relative;
      std::error_code error;
      if (fs::file_size(target, error) == it->second.length && !error) {
        count++;
        continue;
      }
      fs::create_directories(target.parent_path(), error);
      const auto bytes = pack::readEntry(o->index, it->second, o->read);
      fs::path part = target;
      part += ".part";
      {
        std::ofstream out(part, std::ios::binary | std::ios::trunc);
        out.write(reinterpret_cast<const char*>(bytes.data()), static_cast<std::streamsize>(bytes.size()));
        if (!out) throw std::runtime_error("cannot write " + toString(arg(a, 2)));
      }
      fs::rename(part, target, error);
      if (error) throw std::runtime_error("cannot write " + toString(arg(a, 2)));
      count++;
    }
    return count;
  });
  // what is kept of a pack (before it is deleted or replaced)
  m.add("pack.forget", [](const Args& a) -> Value {
    std::lock_guard<std::mutex> lock(openedMutex);
    opened.erase(toString(arg(a, 0)));
    return {};
  });
}

} // namespace lupine
#endif
