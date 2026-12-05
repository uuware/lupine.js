#include "host.h"

#include <algorithm>
#include <cmath>

#include "services.h"

// Selectable texts: the mouse marks a part, Ctrl+C copies it.
namespace lupine {

bool WinHost::textPosition(View& v, float x, float y, UINT32& position) {
  IDWriteTextLayout* layout = v.layoutFor(v.frame.width - v.padding.left - v.padding.right);
  if (!layout) return false;
  float lx, ly;
  toWindow(v).inverse().map(x * scale_, y * scale_, lx, ly);
  CharBox box;
  bool inside = false;
  if (!hitText(layout, lx - v.padding.left, ly - v.padding.top, box, inside)) return false;
  position = box.at + (lx - v.padding.left > box.x + box.width / 2 ? box.length : 0);
  return true;
}

void WinHost::startSelection(View& v, float x, float y) {
  UINT32 at = 0;
  if (!textPosition(v, x, y, at)) return;
  if (GetFocus() != root_) SetFocus(root_);
  selected_ = v.id;
  v.selectFrom = v.selectTo = at;
  redraw(v);
}

void WinHost::clearSelection() {
  View* v = find(selected_);
  selected_ = 0;
  if (!v) return;
  v->selectFrom = v->selectTo = 0;
  redraw(*v);
}

void WinHost::selectTo(float x, float y) {
  View* v = find(selected_);
  UINT32 at = 0;
  if (!v || !textPosition(*v, x, y, at) || at == v->selectTo) return;
  v->selectTo = at;
  redraw(*v);
}

void WinHost::selectWord(View& v, float x, float y) {
  startSelection(v, x, y);
  if (selected_ != v.id) return;
  const std::wstring text = plainText(v.spec);
  const auto inWord = [&](UINT32 i) { return i < text.size() && (IsCharAlphaNumericW(text[i]) || text[i] == L'_'); };
  UINT32 from = v.selectFrom, to = v.selectFrom;
  while (from > 0 && inWord(from - 1)) from--;
  while (inWord(to)) to++;
  v.selectFrom = from;
  v.selectTo = to;
  redraw(v);
}

// true if the key was for the marked text
bool WinHost::selectionKey(WPARAM key) {
  View* v = find(selected_);
  if (!v || GetKeyState(VK_CONTROL) >= 0) return false;
  const std::wstring text = plainText(v->spec);
  if (key == 'A') {
    v->selectFrom = 0;
    v->selectTo = static_cast<UINT32>(text.size());
    redraw(*v);
    return true;
  }
  return key == 'C' && copySelection();
}

bool WinHost::copySelection() {
  View* v = find(selected_);
  if (!v) return false;
  const std::wstring text = plainText(v->spec);
  const UINT32 from = std::min(v->selectFrom, v->selectTo), to = std::min(std::max(v->selectFrom, v->selectTo), static_cast<UINT32>(text.size()));
  if (from >= to) return false;
  setClipboard(window_, toUtf8(text.substr(from, to - from)));
  return true;
}

void WinHost::paintSelection(Painter& p, View& v, IDWriteTextLayout* layout) {
  const UINT32 from = std::min(v.selectFrom, v.selectTo), to = std::max(v.selectFrom, v.selectTo);
  if (from == to) return;
  // one piece where they touch, otherwise the edges would show
  std::vector<CharBox> parts;
  for (const CharBox& b : charBoxes(layout)) {
    if (b.at < from || b.at >= to) continue;
    CharBox* last = parts.empty() ? nullptr : &parts.back();
    if (last && last->y == b.y && std::fabs(last->x + last->width - b.x) < 0.5f) last->width = b.x + b.width - last->x;
    else parts.push_back(b);
  }
  for (const CharBox& b : parts) p.fillRect(v.padding.left + b.x, v.padding.top + b.y, b.width, b.height, Paint(dark_ ? 0x8060cdff : 0x66005fb8));
}

} // namespace lupine
