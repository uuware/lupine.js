#pragma once
// Packs: named entries in one file (the pages of lupine.cms in an app, .lcp), each deflated. Little endian:
//
//   'LCP1'  u8 n  name (n bytes, UTF-8)                          as they are
//   u32 size of the index, the index, the entries              XOR the stream of seedOf("lupine.pack:" + name)
//   index: u32 count, then each: u16 n, its name, u32 at (from the start of the file), u32 size (deflated),
//          u32 length, u32 crc32 (of the bytes as they were)
//
//   'LCP2'  u8 n  name  12 bytes (a nonce)                       as they are
//   the rest as in LCP1                                         XOR ChaCha20 (RFC 8439) of the key
//                                                              SHA-256("lupine.pack:" + name + "\n" + key) and the nonce
//
// The streams go by the place in the file (LCP1: 4 bytes from their number; LCP2: block place / 64), so an entry is
// read alone. LCP1 (a site without a key) is not encrypted, only not plain at a glance (anybody with this code reads
// it); LCP2 is read only with the key of the site (lupine.cms CMS_PACK_KEY, given by packs.key). With a key only LCP2
// is read. The JS of lupine.cms (static/pack.mjs) makes the same.
#include <cstdint>
#include <functional>
#include <map>
#include <string>
#include <vector>

namespace lupine::pack {

uint32_t seedOf(const std::string& text);
/** bytes XOR the stream of seed, the first of them at place at of the file */
void xorStream(uint8_t* data, size_t n, uint32_t seed, uint64_t at);
/** bytes XOR ChaCha20 of key (32 bytes) and nonce (12 bytes), the first of them at place at (block at / 64) */
void chacha20(uint8_t* data, size_t n, const uint8_t* key, const uint8_t* nonce, uint64_t at);

struct Entry {
  uint32_t at = 0, size = 0, length = 0, crc = 0;
};
struct Index {
  std::string name;
  uint32_t seed = 0;
  // LCP2: the key of ChaCha20 and the nonce of the file
  bool keyed = false;
  uint8_t key[32] = {};
  uint8_t nonce[12] = {};
  uint64_t fileSize = 0;
  std::map<std::string, Entry> entries;
};
/** n bytes at a place of the file into out; false: the file is shorter */
using ReadAt = std::function<bool(uint64_t at, size_t n, std::vector<uint8_t>& out)>;

/** the index of a pack (key: of the site, for an LCP2); throws when it is not one or is broken, or needs another key */
Index readIndex(const ReadAt& read, uint64_t fileSize, const std::string& key = "");
/** an entry as it was; throws when it is broken */
std::vector<uint8_t> readEntry(const Index& index, const Entry& entry, const ReadAt& read);

/** SHA-256, given its bytes bit by bit */
class Sha256 {
 public:
  Sha256();
  void add(const uint8_t* data, size_t n);
  std::string hex();
  /** the 32 bytes (after hex() or instead of it) */
  void digest(uint8_t out[32]);

 private:
  void block(const uint8_t* p);
  uint32_t h_[8];
  uint8_t buf_[64];
  size_t used_ = 0;
  uint64_t total_ = 0;
  bool done_ = false;
};

} // namespace lupine::pack
