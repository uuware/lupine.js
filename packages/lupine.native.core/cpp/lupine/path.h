#pragma once
#include <cstdlib>
#include <string>

namespace lupine {

// Calls the visitor for each command of an icon path (absolute M L C Z, see src/svg.ts).
template <typename Move, typename Line, typename Curve, typename Close>
void eachPathCommand(const std::string& path, Move move, Line line, Curve curve, Close close) {
  const char* p = path.c_str();
  auto next = [&p] {
    char* end;
    const float v = std::strtof(p, &end);
    p = end;
    while (*p == ' ' || *p == ',') p++;
    return v;
  };
  while (*p) {
    const char command = *p++;
    if (command == 'M' || command == 'L') {
      const float x = next(), y = next();
      if (command == 'M') move(x, y);
      else line(x, y);
    } else if (command == 'C') {
      const float a = next(), b = next(), c = next(), d = next(), x = next(), y = next();
      curve(a, b, c, d, x, y);
    } else if (command == 'Z') {
      close();
    }
  }
}

} // namespace lupine
