#pragma once
#ifndef UNICODE
#define UNICODE
#define _UNICODE
#endif
#include <windows.h>

#include <lupine/value.h>

#include <functional>
#include <memory>
#include <string>

namespace lupine {

// A control that only exists as a window: it is above everything that is drawn.
class Embedded {
 public:
  using Emit = std::function<void(const char* event, Value payload)>;
  virtual ~Embedded() = default;
  virtual void place(const RECT& r, bool visible) = 0;
  virtual void setProp(const std::string& name, const Value& value) = 0;
  virtual void command(const std::string& name, const Value& value) = 0;
};

std::unique_ptr<Embedded> makeVideo(HWND parent, Embedded::Emit emit);
std::unique_ptr<Embedded> makeWeb(HWND parent, Embedded::Emit emit);

} // namespace lupine
