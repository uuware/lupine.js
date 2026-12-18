#include "host.h"

#include <commctrl.h>
#include <windowsx.h>

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <utility>

// Pointers, the keyboard and the text field.
namespace lupine {

namespace {

constexpr UINT kTaskMessage = WM_APP + 1;
constexpr UINT_PTR kTickTimer = 0x7fffffff, kHoldTimer = 0x7ffffffe, kPullTimer = 0x7ffffffd;
constexpr int kMouse = -1;

std::wstring windowText(HWND hwnd) {
  const int length = GetWindowTextLengthW(hwnd);
  std::wstring text(length + 1, L'\0');
  text.resize(GetWindowTextW(hwnd, text.data(), length + 1));
  return text;
}

std::wstring withReturns(const std::wstring& s) {
  std::wstring out;
  for (wchar_t c : s) {
    if (c == L'\n') out += L'\r';
    out += c;
  }
  return out;
}

std::string number(float v) {
  char text[32];
  std::snprintf(text, sizeof text, "%.2f", v);
  return text;
}

} // namespace

// ---- pointers

View* WinHost::hit(View& v, float x, float y) {
  if (v.hidden || v.through || v.opacity.now < 0.01f || x < 0 || y < 0 || x >= v.frame.width || y >= v.frame.height) return nullptr;
  const float sx = v.type == "scroll" ? v.scrollX.now : 0, sy = v.type == "scroll" ? v.scrollY.now : 0;
  for (size_t i = v.children.size(); i-- > 0;) {
    float cx, cy;
    const Matrix m = v.children[i]->matrix();
    if (std::fabs(m.a * m.d - m.b * m.c) < 1e-6f) continue; // edge on
    m.inverse().map(x + sx, y + sy, cx, cy);
    if (View* found = hit(*v.children[i], cx, cy)) return found;
  }
  return v.boxNone ? nullptr : &v;
}

void WinHost::setPressed(int node, bool on) {
  View* v = find(node);
  if (!v || v->pressed == on) return;
  v->pressed = on;
  if (v->feedback) redraw(*v);
}

void WinHost::sendTouch(int node, const char* type, const Pointer& about) {
  View* v = find(node);
  if (!v) return;
  const Matrix inverse = toWindow(*v).inverse();
  std::string list;
  int index = 0, n = 0;
  for (const Pointer& p : pointers_) {
    if (std::find(p.touching.begin(), p.touching.end(), node) == p.touching.end()) continue;
    if (p.id == about.id) index = n;
    float x, y;
    inverse.map(p.x * scale_, p.y * scale_, x, y);
    list += (n++ ? ";" : "") + std::to_string(p.id) + "," + number(x) + "," + number(y) + "," + number(p.x) + "," + number(p.y);
  }
  if (n) emit(node, "touch", std::string(type) + "," + std::to_string(static_cast<long long>(nowMs())) + "," + std::to_string(index) + "|" + list);
}

// Something else has taken over: the first views of the chain lose the finger.
void WinHost::cancelTouches(Pointer& p, size_t below) {
  const int id = p.id;
  for (size_t i = 0; i < below && i < p.chain.size(); i++) {
    const int node = p.chain[i];
    auto it = std::find(p.touching.begin(), p.touching.end(), node);
    if (it == p.touching.end()) continue;
    sendTouch(node, "cancel", p);
    if (std::none_of(pointers_.begin(), pointers_.end(), [&](const Pointer& q) { return q.id == id; })) return;
    p.touching.erase(std::find(p.touching.begin(), p.touching.end(), node));
  }
}

void WinHost::pointerDown(int id, float x, float y, bool mouse) {
  View* top = hitAt(x, y);
  if (!top) return;
  flings_.clear();
  Pointer p;
  p.id = id;
  p.mouse = mouse;
  p.x = p.startX = x;
  p.y = p.startY = y;
  p.samples.push_back({x, y, nowMs()});
  bool pressable = true, dragged = false;
  int input = 0;
  for (View* v = top; v; v = v->parent) {
    p.chain.push_back(v->id);
    if (v->on("touch")) p.touching.push_back(v->id);
    if (v->isInput() && v->editable) input = v->id;
    if (v->type == "slider" && !v->disabled) p.slider = v->id;
    if (pressable && !p.press && v->on("spanPress") && (p.span = spanOf(*v, x, y)) >= 0) p.press = v->id;
    if (pressable && !p.press && (v->on("press") || v->on("longPress") || v->type == "button" || v->type == "switch")) p.press = v->id;
    if (v->catchTouches) pressable = false;
    if (mouse && v->type == "scroll" && !v->horizontal && v->indicator && v->maxY() > 0 && !dragged) {
      dragged = true;
      float lx, ly;
      toWindow(*v).inverse().map(x * scale_, y * scale_, lx, ly);
      if (lx > v->frame.width - 10) {
        p.thumb = v->id;
        p.scrollY = v->scrollY.now;
      }
    }
  }
  if (p.thumb) p.press = p.slider = input = 0;
  if (mouse) clearSelection();
  if (mouse && top->selectable && p.span < 0 && !p.thumb) p.selecting = top->id;
  if (View* v = find(p.press); v && v->disabled) p.press = 0;
  const int press = p.press, slider = p.slider, span = p.span, p_selecting = p.selecting;
  pointers_.push_back(std::move(p));
  if (mouse) SetCapture(root_);
  if (input) focusInput(view(input));
  else if (View* v = find(press ? press : slider); v && v->isControl()) setFocus(v->id, false);
  if (p_selecting) startSelection(view(p_selecting), x, y);
  if (press) {
    if (span < 0) setPressed(press, true);
    if (span < 0 && view(press).on("longPress")) SetTimer(root_, kHoldTimer, 500, nullptr);
  }
  if (slider) dragSlider(view(slider), pointers_.back());
  const std::vector<int> touching = pointers_.back().touching;
  for (int node : touching) {
    for (Pointer& q : pointers_)
      if (q.id == id) {
        sendTouch(node, "start", Pointer(q));
        break;
      }
  }
}

void WinHost::pointerMove(int id, float x, float y) {
  auto it = std::find_if(pointers_.begin(), pointers_.end(), [&](const Pointer& p) { return p.id == id; });
  if (it == pointers_.end() || (it->x == x && it->y == y)) return;
  Pointer& p = *it;
  p.x = x;
  p.y = y;
  p.samples.push_back({x, y, nowMs()});
  if (p.samples.size() > 8) p.samples.erase(p.samples.begin());
  if (!p.moved && std::hypot(x - p.startX, y - p.startY) > 8) {
    p.moved = true;
    KillTimer(root_, kHoldTimer);
    if (p.selecting) {
      setPressed(p.press, false);
      p.press = 0;
    } else if (!p.slider && !p.thumb) {
      startScroll(p);
    }
  }
  if (p.selecting && p.moved) return selectTo(p.x, p.y);
  if (p.thumb) {
    if (View* v = find(p.thumb)) {
      const float h = v->frame.height, size = std::max(24.f, h * h / v->content.height);
      scrollTo(*v, 0, p.scrollY + (p.y - p.startY) * v->maxY() / std::max(1.f, h - size), 0);
    }
    return;
  }
  if (p.scroll) return dragScroll(p);
  if (View* v = find(p.slider)) return dragSlider(*v, p);
  const Pointer copy = p; // a handler may change everything
  for (int node : copy.touching) sendTouch(node, "move", copy);
}

void WinHost::pointerUp(int id, bool cancelled) {
  auto it = std::find_if(pointers_.begin(), pointers_.end(), [&](const Pointer& p) { return p.id == id; });
  if (it == pointers_.end()) return;
  KillTimer(root_, kHoldTimer);
  const Pointer p = *it;
  for (int node : p.touching) sendTouch(node, cancelled ? "cancel" : "end", p);
  it = std::find_if(pointers_.begin(), pointers_.end(), [&](const Pointer& q) { return q.id == id; });
  if (it != pointers_.end()) pointers_.erase(it);
  if (p.mouse && GetCapture() == root_) ReleaseCapture();
  if (p.scroll) {
    Pointer q = p;
    return endScroll(q);
  }
  if (!p.press) return;
  setPressed(p.press, false);
  if (cancelled) return;
  // released where it was pressed
  for (View* v = hitAt(p.x, p.y); v; v = v->parent)
    if (v->id == p.press) {
      if (p.span < 0) activate(*v);
      else if (spanOf(*v, p.x, p.y) == p.span) emit(v->id, "spanPress", static_cast<double>(p.span));
      return;
    }
}

// What happens if a view is clicked; a view without an own reaction leaves it to what it is in.
bool WinHost::activate(View& v) {
  if (v.disabled) return false;
  const int id = v.id;
  if (v.type == "switch") {
    v.number = v.number == 0;
    const bool on = v.number != 0;
    redraw(v);
    if (v.on("valueChange")) emit(id, "valueChange", on);
    return true;
  }
  for (View* p = &v; p; p = p->parent) {
    if (p->on("press")) {
      emit(p->id, "press", {});
      return true;
    }
    if (p->catchTouches) break;
  }
  return v.type == "button";
}

// ---- scrolling

void WinHost::startScroll(Pointer& p) {
  const bool sideways = std::fabs(p.x - p.startX) > std::fabs(p.y - p.startY);
  for (size_t i = 0; i < p.chain.size(); i++) {
    View* v = find(p.chain[i]);
    if (!v) continue;
    if (v->grab == 1 || v->grab == (sideways ? 'x' : 'y')) return;
    if (v->type != "scroll" || v->locked || v->horizontal != sideways || ((sideways ? v->maxX() : v->maxY()) <= 0 && (sideways || !v->on("overscroll")))) continue;
    // a mouse has a wheel
    if (p.mouse && !v->paging) continue;
    p.scroll = v->id;
    p.startX = p.x;
    p.startY = p.y;
    p.scrollX = v->scrollX.now;
    p.scrollY = v->scrollY.now;
    setPressed(p.press, false);
    p.press = 0;
    cancelTouches(p, i);
    return;
  }
}

void WinHost::dragScroll(Pointer& p) {
  View* v = find(p.scroll);
  if (v && !v->horizontal && v->on("overscroll")) pull(*v, (p.y - p.startY - p.scrollY) / 2);
  v = find(p.scroll);
  if (v) scrollTo(*v, v->horizontal ? p.scrollX + p.startX - p.x : v->scrollX.now, v->horizontal ? v->scrollY.now : p.scrollY + p.startY - p.y, 0);
}

void WinHost::endScroll(Pointer& p) {
  letGo();
  View* v = find(p.scroll);
  if (!v) return;
  const auto &first = p.samples.front(), &last = p.samples.back();
  const double time = nowMs() - last.time < 80 ? (last.time - first.time) / 1000 : 0;
  const float vx = time > 0.005 && v->horizontal ? -static_cast<float>((last.x - first.x) / time) : 0;
  const float vy = time > 0.005 && !v->horizontal ? -static_cast<float>((last.y - first.y) / time) : 0;
  if (v->paging && v->frame.width > 0) {
    const int pages = std::max(1, static_cast<int>(std::lround(v->content.width / v->frame.width)));
    const int to = std::fabs(vx) > 200 ? (vx > 0 ? static_cast<int>(std::floor(v->scrollX.now / v->frame.width)) + 1 : static_cast<int>(std::ceil(v->scrollX.now / v->frame.width)) - 1) : static_cast<int>(std::lround(v->scrollX.now / v->frame.width));
    return userPage(*v, std::clamp(to, 0, pages - 1));
  }
  if (v->snap > 0) return snapTo(*v, v->horizontal ? vx : vy);
  if (std::hypot(vx, vy) < 50) return;
  flings_.push_back({v->id, vx, vy, nowMs()});
  startTicking();
}

// To the stop next to where it would end by itself; speed: px per second.
void WinHost::snapTo(View& v, float speed) {
  Animated& s = v.horizontal ? v.scrollX : v.scrollY;
  const float max = v.horizontal ? v.maxX() : v.maxY(), to = std::min(std::round(std::clamp(s.now + speed / 2.5f, 0.f, max) / v.snap) * v.snap, max);
  s.go(to, speed == 0 ? 200 : std::clamp(3000.0 * std::fabs(to - s.now) / std::fabs(speed), 150.0, 2500.0)); // it starts as fast as it was
  startTicking();
}

void WinHost::rest(View& v) {
  const float at = v.horizontal ? v.scrollX.now : v.scrollY.now, max = v.horizontal ? v.maxX() : v.maxY(), index = std::round(at / v.snap);
  if (std::fabs(at - std::min(index * v.snap, max)) > 0.5f) snapTo(v, 0);
  else if (v.on("snap")) emit(v.id, "snap", static_cast<double>(index));
}

void WinHost::scrollTo(View& v, float x, float y, double ms) {
  x = std::clamp(x, 0.f, v.maxX());
  y = std::clamp(y, 0.f, v.maxY());
  if (v.scrollX.to == x && v.scrollY.to == y && v.scrollX.now == x && v.scrollY.now == y) return;
  v.scrollX.go(x, ms);
  v.scrollY.go(y, ms);
  if (ms > 0) return startTicking();
  redraw(v);
  scrolled(v);
}

void WinHost::scrolled(View& v) {
  if (!v.on("scroll")) return;
  emit(v.id, "scroll", number(v.scrollX.now) + "," + number(v.scrollY.now) + "," + number(v.content.width) + "," + number(v.content.height) + "," + number(v.frame.width) + "," + number(v.frame.height));
}

void WinHost::showPage(View& v, int page) {
  v.page = page;
  v.scrollX.go(page * v.frame.width, v.frame.width > 0 ? 250 : 0);
  startTicking();
}

void WinHost::userPage(View& v, int page) {
  const bool changed = page != v.page;
  const int id = v.id;
  showPage(v, page);
  if (changed && v.on("page")) emit(id, "page", static_cast<double>(page));
}

// a touch without a finger (a zoom, a right click) for the views at a point that follow touches
bool WinHost::touchAt(float x, float y, const std::string& head) {
  bool heard = false;
  for (View* v = hitAt(x, y); v; v = v->parent) {
    if (!v->on("touch")) continue;
    float lx, ly;
    toWindow(*v).inverse().map(x * scale_, y * scale_, lx, ly);
    emit(v->id, "touch", head + "|0," + number(lx) + "," + number(ly) + "," + number(x) + "," + number(y));
    heard = true;
  }
  return heard;
}

bool WinHost::zoom(float x, float y, float scale) {
  char factor[32];
  std::snprintf(factor, sizeof factor, "%.4f", scale);
  return touchAt(x, y, "zoom," + std::to_string(static_cast<long long>(nowMs())) + ",0," + factor);
}

void WinHost::wheel(float x, float y, float dx, float dy) {
  flings_.clear();
  for (View* v = hitAt(x, y); v; v = v->parent) {
    // a view that asks for the wheel (onWheel) has it, not the scroll views around it
    if (v->on("wheel")) {
      float lx, ly;
      toWindow(*v).inverse().map(x * scale_, y * scale_, lx, ly);
      emit(v->id, "wheel", number(dx) + "," + number(dy) + "," + number(lx) + "," + number(ly));
      return;
    }
    if (v->type != "scroll" || v->locked) continue;
    if (!v->horizontal && v->on("overscroll") && v->scrollY.to <= 0 && (dy < 0 || v->pulled > 0)) {
      // a wheel doesn't tell when it is let go
      SetTimer(root_, kPullTimer, 200, nullptr);
      return pull(*v, v->pulled - dy / 2);
    }
    if (v->horizontal ? dx == 0 || v->maxX() <= 0 : dy == 0 || v->maxY() <= 0) continue;
    if (!v->paging) return scrollTo(*v, v->horizontal ? v->scrollX.to + dx : 0, v->horizontal ? 0 : v->scrollY.to + dy, 120);
    // one page at a time
    if (v->scrollX.ms > 0 || v->frame.width <= 0) return;
    const int last = std::max(0, static_cast<int>(std::lround(v->content.width / v->frame.width)) - 1);
    return userPage(*v, std::clamp(v->page + (dx > 0 ? 1 : -1), 0, last));
  }
}

// The mouse is over this view and what is around it; null: it is gone.
void WinHost::hover(View* top) {
  std::vector<int> now;
  for (View* v = top; v; v = v->parent)
    if (v->on("hover")) now.push_back(v->id);
  const std::vector<int> before = std::exchange(hovered_, now);
  const auto has = [](const std::vector<int>& list, int id) { return std::find(list.begin(), list.end(), id) != list.end(); };
  for (int id : before)
    if (!has(now, id)) emit(id, "hover", false);
  for (int id : now)
    if (!has(before, id)) emit(id, "hover", true);
}

// ---- pull to refresh, see src/refresh.ts

void WinHost::pull(View& v, float distance) {
  distance = std::max(0.f, distance);
  if (distance == v.pulled) return;
  v.pulled = distance;
  pulling_ = distance > 0 ? v.id : 0;
  emit(v.id, "overscroll", static_cast<double>(distance));
}

void WinHost::letGo() {
  KillTimer(root_, kPullTimer);
  if (View* v = find(pulling_)) pull(*v, 0);
}

int WinHost::spanOf(View& v, float x, float y) {
  float lx, ly;
  toWindow(v).inverse().map(x * scale_, y * scale_, lx, ly);
  IDWriteTextLayout* layout = v.layoutFor(v.frame.width - v.padding.left - v.padding.right);
  return layout ? spanAt(v.spec, layout, lx - v.padding.left, ly - v.padding.top) : -1;
}

// ---- slider

void WinHost::setSlider(View& v, double value) {
  value = std::clamp(value, std::min(v.min, v.max), std::max(v.min, v.max));
  if (v.step > 0) value = std::min(v.max, v.min + std::round((value - v.min) / v.step) * v.step);
  if (value == v.number) return;
  v.number = value;
  redraw(v);
  if (v.on("valueChange")) emit(v.id, "valueChange", value);
}

void WinHost::dragSlider(View& v, const Pointer& p) {
  float x, y;
  toWindow(v).inverse().map(p.x * scale_, p.y * scale_, x, y);
  setSlider(v, v.min + (v.max - v.min) * std::clamp((x - 10) / std::max(1.f, v.frame.width - 20), 0.f, 1.f));
}

// ---- keyboard

bool WinHost::focusable(View& v) { return !v.disabled && (v.isControl() || (v.isInput() && v.editable) || v.on("press")); }

void WinHost::collectFocusable(View& v, std::vector<View*>& list) {
  if (v.hidden || v.through || v.opacity.now < 0.01f) return;
  if (focusable(v)) list.push_back(&v);
  for (View* c : v.children) collectFocusable(*c, list);
}

bool WinHost::focusNext(bool back) {
  std::vector<View*> list;
  collectFocusable(view(Runtime::kRoot), list);
  // only what can be clicked, too
  list.erase(std::remove_if(list.begin(), list.end(), [&](View* v) {
    RECT r;
    if (!visibleRect(*v, r)) return true;
    for (View* p = hitAt((r.left + r.right) / 2.f / scale_, (r.top + r.bottom) / 2.f / scale_); p; p = p->parent)
      if (p == v) return false;
    return true;
  }), list.end());
  if (list.empty()) return false;
  const int n = static_cast<int>(list.size()), now = static_cast<int>(std::find_if(list.begin(), list.end(), [&](View* v) { return v->id == (editing_ ? editing_ : focus_); }) - list.begin());
  View& to = *list[now == n ? (back ? n - 1 : 0) : (now + (back ? n - 1 : 1)) % n];
  if (to.isInput()) focusInput(to);
  else setFocus(to.id, true);
  return true;
}

void WinHost::setFocus(int node, bool visible) {
  if (GetFocus() != root_) SetFocus(root_);
  focus_ = node;
  focusVisible_ = visible;
  redraw();
}

void WinHost::keyPressed(const MSG& msg) {
  const auto down = [](int key) { return GetKeyState(key) < 0; };
  const bool control = down(VK_CONTROL), meta = down(VK_LWIN) || down(VK_RWIN), alt = down(VK_MENU), shift = down(VK_SHIFT);
  // what is typed into a field or a page belongs to it (AltGr is control and alt); keys that move or leave (arrows up
  // and down, Enter, Tab, Escape, pages) are told also, marked f: a list under a search field, Shift+Enter in a chat
  if (msg.wParam == VK_PROCESSKEY) return;
  const bool field = GetFocus() != root_ && GetFocus() != window_ && ((!control && !meta) || alt);
  static const WPARAM told[] = {VK_UP, VK_DOWN, VK_RETURN, VK_TAB, VK_ESCAPE, VK_PRIOR, VK_NEXT};
  if (field && std::find(std::begin(told), std::end(told), msg.wParam) == std::end(told)) return;
  static const std::pair<WPARAM, const char*> names[] = {{VK_UP, "ArrowUp"}, {VK_DOWN, "ArrowDown"}, {VK_LEFT, "ArrowLeft"}, {VK_RIGHT, "ArrowRight"}, {VK_HOME, "Home"}, {VK_END, "End"}, {VK_PRIOR, "PageUp"}, {VK_NEXT, "PageDown"}, {VK_DELETE, "Delete"}, {VK_INSERT, "Insert"}, {VK_RETURN, "Enter"}, {VK_TAB, "Tab"}, {VK_ESCAPE, "Escape"}, {VK_BACK, "Backspace"}};
  std::string name;
  for (const auto& n : names)
    if (n.first == msg.wParam) name = n.second;
  if (msg.wParam >= VK_F1 && msg.wParam <= VK_F12) name = "F" + std::to_string(msg.wParam - VK_F1 + 1);
  if (name.empty()) {
    BYTE state[256] = {};
    wchar_t text[8] = L"";
    GetKeyboardState(state);
    for (int key : {VK_CONTROL, VK_LCONTROL, VK_RCONTROL, VK_MENU, VK_LMENU, VK_RMENU}) state[key] = 0;
    const int n = ToUnicode(static_cast<UINT>(msg.wParam), (msg.lParam >> 16) & 0xff, state, text, 8, 4); // 4: dead keys stay
    if (n > 0 && text[0] >= 32) name = toUtf8(std::wstring(text, n));
  }
  if (!name.empty()) emit(0, "key", name + "," + (control ? "c" : "") + (meta ? "m" : "") + (alt ? "a" : "") + (shift ? "s" : "") + (field ? "f" : ""));
}

void WinHost::key(WPARAM key) {
  if (selectionKey(key)) return;
  View* v = find(focus_);
  if (!v) return;
  if (key == VK_SPACE || key == VK_RETURN) activate(*v);
  else if (v->type == "slider" && (key == VK_LEFT || key == VK_RIGHT)) setSlider(*v, v->number + (key == VK_RIGHT ? 1 : -1) * (v->step > 0 ? v->step : (v->max - v->min) / 20));
}

void WinHost::onActivate() {
  View* v = find(editing_);
  SetFocus(v && v->edit ? v->edit : root_);
}

// ---- text field

View* WinHost::viewOfEdit(HWND edit) {
  for (auto& entry : views_)
    if (entry.second->edit == edit) return entry.second.get();
  return nullptr;
}

std::wstring WinHost::editText(View& v) {
  std::wstring text = windowText(v.edit);
  text.erase(std::remove(text.begin(), text.end(), L'\r'), text.end());
  return text;
}

// Creates it, or gives it the current font and options.
void WinHost::openEdit(View& v) {
  if (!v.edit) {
    const DWORD style = v.type == "textarea" ? ES_MULTILINE | ES_AUTOVSCROLL | ES_WANTRETURN : ES_AUTOHSCROLL | (v.numeric ? ES_NUMBER : 0);
    const DWORD align = v.spec.align == 1 ? ES_CENTER : v.spec.align == 2 ? ES_RIGHT : ES_LEFT;
    writing_ = true;
    v.edit = CreateWindowExW(0, L"EDIT", withReturns(v.value).c_str(), WS_CHILD | WS_CLIPSIBLINGS | style | align, 0, 0, 0, 0, root_, nullptr, instance_, nullptr);
    writing_ = false;
    v.editRect = v.editVisible = {};
    SetWindowSubclass(v.edit, editProc, 1, reinterpret_cast<DWORD_PTR>(this));
    SendMessageW(v.edit, EM_SETSEL, v.value.size(), v.value.size());
  }
  if (v.editFont) DeleteObject(v.editFont);
  const std::wstring family = fontName(v.spec.family);
  v.editFont = CreateFontW(-static_cast<int>(std::lround(v.spec.size * scale_)), 0, 0, 0, v.spec.weight, v.spec.italic, FALSE, FALSE, DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, DEFAULT_PITCH, family.c_str());
  SendMessageW(v.edit, WM_SETFONT, reinterpret_cast<WPARAM>(v.editFont), TRUE);
  SendMessageW(v.edit, EM_SETMARGINS, EC_LEFTMARGIN | EC_RIGHTMARGIN, 0);
  SendMessageW(v.edit, EM_SETPASSWORDCHAR, v.password ? 0x25cf : 0, 0);
  SendMessageW(v.edit, EM_SETLIMITTEXT, v.maxLength > 0 ? v.maxLength : 0, 0);
}

void WinHost::focusInput(View& v) {
  if (!v.isInput() || !v.editable || v.disabled) return;
  if (!v.edit) openEdit(v);
  if (editing_ != v.id || GetFocus() != v.edit) {
    const int id = v.id;
    focus_ = 0;
    editing_ = id;
    placeWindows();
    SetFocus(v.edit);
    if (v.on("focus")) post([this, id] { emit(id, "focus", {}); });
  }
  redraw(v);
}

void WinHost::closeEdit(View& v) {
  v.value = editText(v);
  ShowWindow(v.edit, SW_HIDE);
  const int id = v.id;
  if (editing_ == id) editing_ = 0;
  redraw(v);
  if (v.on("blur")) post([this, id] { emit(id, "blur", {}); });
}

// Same text: nothing is written. Composing: the text waits. The caret keeps its distance from the end.
void WinHost::writeInput(View& v, const std::wstring& text) {
  if (v.composing) {
    v.pending = text;
    v.hasPending = true;
    return;
  }
  v.hasPending = false;
  v.value = text;
  contentSizeLater(v);
  if (!v.edit) return;
  const std::wstring current = editText(v);
  if (current == text) return;
  DWORD start = 0, end = 0;
  SendMessageW(v.edit, EM_GETSEL, reinterpret_cast<WPARAM>(&start), reinterpret_cast<LPARAM>(&end));
  const std::wstring now = withReturns(text);
  writing_ = true;
  SetWindowTextW(v.edit, now.c_str());
  writing_ = false;
  const int caret = std::max(0, static_cast<int>(now.size()) - (static_cast<int>(withReturns(current).size()) - static_cast<int>(end)));
  SendMessageW(v.edit, EM_SETSEL, caret, caret);
}

void WinHost::onEditChange(View& v) {
  if (writing_ || v.composing) return;
  const std::wstring text = editText(v);
  // an emoji arrives in two halves
  for (size_t i = 0; i < text.size(); i++) {
    if (IS_HIGH_SURROGATE(text[i]) && i + 1 < text.size() && IS_LOW_SURROGATE(text[i + 1])) i++;
    else if (IS_HIGH_SURROGATE(text[i]) || IS_LOW_SURROGATE(text[i])) return;
  }
  v.value = text;
  if (v.on("changeText")) emit(v.id, "changeText", toUtf8(text));
  contentSizeLater(v);
}

// The size its text needs with the frame and padding around it: for a text area the height that shows all its lines.
void WinHost::contentSizeLater(View& v) {
  if (!v.isInput() || !v.on("contentSize")) return;
  post([this, id = v.id] {
    View* me = find(id);
    if (!me || me->frame.width <= 0) return;
    View& v = *me;
    const Rect box = inputBox(v);
    TextSpec spec = v.spec;
    spec.text = v.edit && !v.composing ? editText(v) : v.value;
    if (spec.text.empty()) spec.text = L"X";
    if (spec.text.back() == L'\n') spec.text += L"X";
    spec.wrap = v.type == "textarea";
    spec.spans.clear();
    spec.lines = 0;
    auto layout = makeLayout(spec, spec.wrap ? std::max(1.f, box.width) : 1e5f);
    if (!layout) return;
    const TextSize s = sizeOf(layout.Get());
    const float up = 1 / scale_;
    const float across = v.padding.left + v.padding.right + (v.bare ? 0 : 16), down = v.padding.top + v.padding.bottom + (v.bare ? (spec.wrap ? 0 : 2) : 12);
    const float width = std::max(v.frame.width, std::ceil((s.width + across) * scale_) * up);
    const float height = std::ceil((s.height + down) * scale_) * up;
    if (std::fabs(width - v.contentWidth) < 0.01f && std::fabs(height - v.contentHeight) < 0.01f) return;
    v.contentWidth = width;
    v.contentHeight = height;
    char text[64];
    std::snprintf(text, sizeof text, "%g,%g", width, height);
    emit(id, "contentSize", std::string(text));
  });
}

LRESULT CALLBACK WinHost::editProc(HWND hwnd, UINT message, WPARAM w, LPARAM l, UINT_PTR, DWORD_PTR data) {
  auto* host = reinterpret_cast<WinHost*>(data);
  View* v = host->viewOfEdit(hwnd);
  if (!v) return DefSubclassProc(hwnd, message, w, l);
  const int id = v->id;
  switch (message) {
    case WM_CHAR:
      if (w == VK_RETURN && v->type == "input") {
        if (v->on("submit")) host->emit(id, "submit", toUtf8(host->editText(*v)));
        return 0;
      }
      break;
    case WM_KILLFOCUS: {
      const LRESULT result = DefSubclassProc(hwnd, message, w, l);
      // another program in front isn't the end of it
      if (DWORD process = 0; w && (GetWindowThreadProcessId(reinterpret_cast<HWND>(w), &process), process == GetCurrentProcessId()))
        if (View* me = host->find(id); me && me->edit) host->closeEdit(*me);
      return result;
    }
    case WM_MOUSEWHEEL:
      if (v->type == "input") return SendMessageW(GetParent(hwnd), message, w, l);
      break;
    case WM_IME_STARTCOMPOSITION:
      v->composing = true;
      break;
    case WM_IME_ENDCOMPOSITION: {
      const LRESULT result = DefSubclassProc(hwnd, message, w, l);
      v = host->find(id);
      if (!v || !v->edit) return result;
      v->composing = false;
      if (v->hasPending) host->writeInput(*v, std::wstring(v->pending));
      host->onEditChange(*v);
      return result;
    }
  }
  return DefSubclassProc(hwnd, message, w, l);
}

// ---- window

LRESULT CALLBACK WinHost::rootProc(HWND hwnd, UINT message, WPARAM w, LPARAM l) {
  if (message == WM_NCCREATE) SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(reinterpret_cast<CREATESTRUCTW*>(l)->lpCreateParams));
  auto* host = reinterpret_cast<WinHost*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
  // root_ is set after its first messages
  return host && host->root_ == hwnd ? host->onMessage(message, w, l) : DefWindowProcW(hwnd, message, w, l);
}

LRESULT WinHost::onMessage(UINT message, WPARAM w, LPARAM l) {
  const auto pointerAt = [&](bool screen) {
    POINT p = {GET_X_LPARAM(l), GET_Y_LPARAM(l)};
    if (screen) ScreenToClient(root_, &p);
    return p;
  };
  switch (message) {
    case kTaskMessage: {
      std::vector<std::function<void()>> list;
      {
        std::lock_guard<std::mutex> lock(mutex_);
        list.swap(tasks_);
      }
      for (auto& task : list) task();
      return 0;
    }
    case WM_TIMER:
      if (w == kTickTimer) tick();
      else if (w == kPullTimer) letGo();
      else {
        KillTimer(root_, w);
        if (w != kHoldTimer) {
          if (runtime_) runtime_->fireTimer(static_cast<int>(w));
        } else if (!pointers_.empty() && pointers_.front().press) {
          const int id = pointers_.front().press;
          pointers_.front().press = 0;
          setPressed(id, false);
          emit(id, "longPress", {});
        }
      }
      return 0;
    case WM_ERASEBKGND:
      return 1;
    case WM_PAINT:
      paint();
      return 0;
    case WM_CTLCOLOREDIT:
    case WM_CTLCOLORSTATIC:
      if (!editBrush_) break;
      SetBkColor(reinterpret_cast<HDC>(w), editBack_);
      SetTextColor(reinterpret_cast<HDC>(w), editColor_);
      return reinterpret_cast<LRESULT>(editBrush_);
    case WM_COMMAND:
      if (HIWORD(w) == EN_CHANGE)
        if (View* v = viewOfEdit(reinterpret_cast<HWND>(l))) onEditChange(*v);
      return 0;
    case WM_KEYDOWN:
      key(w);
      return 0;
    case WM_LBUTTONDOWN:
    case WM_LBUTTONDBLCLK: {
      const POINT p = pointerAt(false);
      pointerDown(kMouse, p.x / scale_, p.y / scale_, true);
      if (View* v = message == WM_LBUTTONDBLCLK ? hitAt(p.x / scale_, p.y / scale_) : nullptr; v && v->selectable) selectWord(*v, p.x / scale_, p.y / scale_);
      return 0;
    }
    case WM_MOUSEMOVE: {
      const POINT p = pointerAt(false);
      TRACKMOUSEEVENT leave = {sizeof leave, TME_LEAVE, root_, 0};
      TrackMouseEvent(&leave);
      hover(hitAt(p.x / scale_, p.y / scale_));
      pointerMove(kMouse, p.x / scale_, p.y / scale_);
      return 0;
    }
    case WM_MOUSELEAVE:
      hover(nullptr);
      return 0;
    case WM_LBUTTONUP:
      pointerUp(kMouse, false);
      return 0;
    case WM_RBUTTONUP: {
      // a right click is a long press (a context menu): the nearest view that has one; without one, the views that
      // follow touches hear of it, where it is (secondary: the long press of gestures.ts)
      const POINT p = pointerAt(false);
      for (View* v = hitAt(p.x / scale_, p.y / scale_); v; v = v->parent) {
        if (v->on("longPress") && !v->disabled) {
          emit(v->id, "longPress", {});
          return 0;
        }
        if (v->catchTouches) break;
      }
      touchAt(p.x / scale_, p.y / scale_, "secondary," + std::to_string(static_cast<long long>(nowMs())) + ",0");
      return 0;
    }
    case WM_CAPTURECHANGED:
      pointerUp(kMouse, true);
      return 0;
    case WM_POINTERDOWN:
    case WM_POINTERUPDATE:
    case WM_POINTERUP: {
      POINTER_INPUT_TYPE type = PT_POINTER;
      const int id = GET_POINTERID_WPARAM(w);
      if (!GetPointerType(id, &type) || (type != PT_TOUCH && type != PT_PEN)) break;
      const POINT p = pointerAt(true);
      if (message == WM_POINTERDOWN) pointerDown(id, p.x / scale_, p.y / scale_, false);
      else {
        pointerMove(id, p.x / scale_, p.y / scale_);
        if (message == WM_POINTERUP) pointerUp(id, false);
      }
      return 0;
    }
    case WM_POINTERCAPTURECHANGED:
      pointerUp(GET_POINTERID_WPARAM(w), true);
      return 0;
    case WM_MOUSEWHEEL:
    case WM_MOUSEHWHEEL: {
      const POINT p = pointerAt(true);
      const float d = GET_WHEEL_DELTA_WPARAM(w) * 60.f / WHEEL_DELTA;
      // ctrl: a pinch of a touchpad comes as this too
      if (message == WM_MOUSEWHEEL && (GET_KEYSTATE_WPARAM(w) & MK_CONTROL) && zoom(p.x / scale_, p.y / scale_, std::exp(GET_WHEEL_DELTA_WPARAM(w) / 1200.f))) return 0;
      const bool sideways = message == WM_MOUSEHWHEEL || (GET_KEYSTATE_WPARAM(w) & MK_SHIFT);
      wheel(p.x / scale_, p.y / scale_, sideways ? (message == WM_MOUSEHWHEEL ? d : -d) : 0, sideways ? 0 : -d);
      return 0;
    }
    case WM_SETCURSOR:
      if (LOWORD(l) == HTCLIENT && reinterpret_cast<HWND>(w) == root_) {
        POINT p;
        GetCursorPos(&p);
        ScreenToClient(root_, &p);
        View* v = hitAt(p.x / scale_, p.y / scale_);
        SetCursor(LoadCursor(nullptr, v && (v->isInput() || v->selectable) ? IDC_IBEAM : IDC_ARROW));
        return TRUE;
      }
      break;
  }
  return DefWindowProcW(root_, message, w, l);
}

} // namespace lupine
