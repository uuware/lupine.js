#pragma once
#include <cstddef>
#include <cstdint>
#include <string>

namespace lupine {

struct Packed {
  const uint8_t* data = nullptr; // in the program itself, as long as it runs
  size_t size = 0;
};

/** A file that the program contains (lupine-native --one-file): "app.js", "assets/x.png" ... */
bool packed(const std::string& name, Packed& file);

} // namespace lupine
