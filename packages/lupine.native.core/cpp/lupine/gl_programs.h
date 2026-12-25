// Linked OpenGL programs as the driver keeps them (glGetProgramBinary). To compile and link the shaders of a game takes
// 200 to 400 ms on a phone, each time a page with a GL is opened; to load the result a few. They are kept in the memory
// and in a folder of the cache directory of the app. UI thread.
#pragma once
#include <cstdint>
#include <memory>
#include <string>
#include <vector>

#include "gl_api.h"
#include "modules.h"

namespace lupine::gl {

struct ProgramBinary {
  GLenum format = 0;
  std::vector<uint8_t> bytes;
};

class ProgramCache {
 public:
  static void open(Modules& modules);
  // of everything that decides what the driver makes: the driver, the sources, the places of the attributes
  static std::string keyOf(const std::vector<std::string>& parts);
  // null: not known
  static std::shared_ptr<const ProgramBinary> find(const std::string& key);
  static void put(const std::string& key, ProgramBinary binary);
  // the driver doesn't take it any more
  static void forget(const std::string& key);
};

} // namespace lupine::gl
