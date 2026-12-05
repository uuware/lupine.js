#pragma once
#include <cstdint>
#include <memory>
#include <string>
#include <variant>
#include <vector>

namespace lupine {

// Everything that crosses between JS and native is one of these.
using Bytes = std::shared_ptr<std::vector<uint8_t>>; // an ArrayBuffer
using Value = std::variant<std::monostate, bool, double, std::string, Bytes>;

inline bool isNull(const Value& v) { return std::holds_alternative<std::monostate>(v); }
inline double toNumber(const Value& v, double fallback = 0) {
  auto* n = std::get_if<double>(&v);
  return n ? *n : fallback;
}
inline int toInt(const Value& v) { return static_cast<int>(toNumber(v)); }
inline bool toBool(const Value& v) {
  auto* b = std::get_if<bool>(&v);
  return b && *b;
}
inline const std::string& toString(const Value& v) {
  static const std::string empty;
  auto* s = std::get_if<std::string>(&v);
  return s ? *s : empty;
}

inline const std::vector<uint8_t>& toBytes(const Value& v) {
  static const std::vector<uint8_t> empty;
  auto* b = std::get_if<Bytes>(&v);
  return b && *b ? **b : empty;
}
inline Value makeBytes(std::vector<uint8_t> data) { return std::make_shared<std::vector<uint8_t>>(std::move(data)); }

using Args = std::vector<Value>;
inline const Value& arg(const Args& a, size_t i) {
  static const Value none;
  return i < a.size() ? a[i] : none;
}

} // namespace lupine
