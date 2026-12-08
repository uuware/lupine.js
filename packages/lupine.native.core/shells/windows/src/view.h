#pragma once
#include <lupine/host.h>

#include <memory>
#include <string>
#include <unordered_set>
#include <vector>

#include "embedded.h"
#include "module_view.h"
#include "text.h"

namespace lupine {

inline double nowMs() {
  static const double frequency = [] {
    LARGE_INTEGER f;
    QueryPerformanceFrequency(&f);
    return f.QuadPart / 1000.0;
  }();
  LARGE_INTEGER t;
  QueryPerformanceCounter(&t);
  return t.QuadPart / frequency;
}

// A number that may be on its way.
struct Animated {
  Animated(float v = 0) : now(v), to(v) {}
  float now, to, from = 0;
  double start = 0, ms = 0;
  void set(float v) {
    now = to = v;
    ms = 0;
  }
  void go(float v, double duration) {
    if (duration <= 0) return set(v);
    from = now;
    to = v;
    start = nowMs();
    ms = duration;
  }
  // false: it stands still
  bool step(double time) {
    if (ms <= 0) return false;
    const float t = static_cast<float>(std::min(1.0, (time - start) / ms)), u = 1 - t;
    now = from + (to - from) * (1 - u * u * u);
    if (t >= 1) set(to);
    return true;
  }
};

struct View {
  int id = 0;
  std::string type;
  View* parent = nullptr;
  std::vector<View*> children;
  std::unordered_set<std::string> events;
  bool on(const char* event) const { return events.count(event) > 0; }

  Rect frame; // in the parent
  Insets padding;
  Animated opacity = 1, tx, ty, scale = 1, scaleX = 1, scaleY = 1;
  float rotate = 0, rotateX = 0, rotateY = 0; // degrees; X and Y: drawn flatter, without perspective
  double transition = 0;
  char grab = 0; // a touch that moves: 1 anyhow, 'x' or 'y' that way
  bool translated = false, hidden = false, through = false, boxNone = false, catchTouches = false, feedback = true, pressed = false, disabled = false;

  // look
  bool hasBackground = false, hasColor = false, hasShadow = false, clip = false;
  uint32_t background = 0, color = 0, border = 0, shadowColor = 0;
  float borderWidth = 0, radius = 0, corners[4] = {-1, -1, -1, -1};
  float gradientAngle = 0;
  std::vector<Paint::Stop> gradient;
  float shadowX = 0, shadowY = 0, shadowBlur = 0;
  BitmapRef shadow; // pixels
  float shadowLeft = 0, shadowTop = 0;
  bool rounded() const { return radius > 0 || corners[0] > 0 || corners[1] > 0 || corners[2] > 0 || corners[3] > 0; }
  Path shape(float inset = 0) const;

  // text, title of a button, value of an input
  TextSpec spec;
  float textAngle = 0; // textGradient
  std::vector<Paint::Stop> textGradient;
  ComPtr<IDWriteTextLayout> layout;
  float layoutWidth = -1;
  IDWriteTextLayout* layoutFor(float width);

  // marked text
  bool selectable = false;
  UINT32 selectFrom = 0, selectTo = 0;

  // input
  std::wstring value, placeholder, pending;
  bool hasPlaceholderColor = false, password = false, bare = false, numeric = false, editable = true, composing = false, hasPending = false;
  uint32_t placeholderColor = 0;
  int maxLength = 0;
  HWND edit = nullptr;
  HFONT editFont = nullptr;
  RECT editRect = {}, editVisible = {};

  // switch, slider; a spinner is large if it is 1
  double number = 0, min = 0, max = 1, step = 0;

  // icon
  Path path;
  bool filled = false;
  float strokeWidth = 2;

  // image, canvas
  std::string src, headers, mode = "cover";
  std::wstring temporary; // file of a video that was loaded with headers
  float contentWidth = -1, contentHeight = -1; // onContentSize: what was sent last
  BitmapRef picture;
  // a canvas on the graphics card: what it draws, and its picture
  Bytes commands;
  std::string commandTexts;
  ComPtr<IUnknown> surface;
  bool stale = false;
  bool tinted = false;
  uint32_t tint = 0;

  // scroll
  Size content;
  Animated scrollX, scrollY;
  float pulled = 0; // beyond the top
  float snap = 0; // stops at multiples of it
  bool horizontal = false, paging = false, locked = false, indicator = true;
  int page = 0;
  float maxX() const { return std::max(0.f, content.width - frame.width); }
  float maxY() const { return std::max(0.f, content.height - frame.height); }

  // webview, video: a window of its own
  std::unique_ptr<Embedded> embedded;

  // a view of a module
  std::unique_ptr<ModuleView> module;

  Matrix matrix() const; // to the parent
  bool isInput() const { return type == "input" || type == "textarea"; }
  bool isControl() const { return type == "button" || type == "switch" || type == "slider"; }
};

} // namespace lupine
