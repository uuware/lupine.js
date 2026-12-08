#include "host.h"

#include <algorithm>

namespace lupine {

namespace {

constexpr float kPi = 3.14159265f;
constexpr UINT_PTR kTickTimer = 0x7fffffff;

uint32_t faded(uint32_t argb, float alpha) { return (argb & 0xffffff) | static_cast<uint32_t>((argb >> 24) * alpha) << 24; }

Path arc(float cx, float cy, float r, float from, float sweep) {
  Path p;
  const int n = std::max(2, static_cast<int>(std::fabs(sweep) / 0.2f));
  for (int i = 0; i <= n; i++) {
    const float a = from + sweep * i / n;
    p.insert(p.end(), {i ? 1.f : 0.f, cx + std::cos(a) * r, cy + std::sin(a) * r});
  }
  return p;
}

void unite(Rect& a, const Rect& b) {
  const float right = std::max(a.x + a.width, b.x + b.width), bottom = std::max(a.y + a.height, b.y + b.height);
  a.x = std::min(a.x, b.x);
  a.y = std::min(a.y, b.y);
  a.width = right - a.x;
  a.height = bottom - a.y;
}

Rect mapped(const Matrix& m, const Rect& r) {
  Rect out;
  for (int i = 0; i < 4; i++) {
    float x, y;
    m.map(r.x + (i & 1 ? r.width : 0), r.y + (i & 2 ? r.height : 0), x, y);
    if (i == 0) out = {x, y, 0, 0};
    else unite(out, {x, y, 0, 0});
  }
  return out;
}

// as in CSS: the corners of the box get the first and the last color
Paint linear(float angle, float x0, float y0, float w, float h, const std::vector<Paint::Stop>& stops) {
  Paint paint;
  paint.kind = Paint::Linear;
  const float a = angle * kPi / 180;
  const float length = (std::fabs(w * std::sin(a)) + std::fabs(h * std::cos(a))) / 2, x = std::sin(a) * length, y = -std::cos(a) * length;
  const float g[4] = {x0 + w / 2 - x, y0 + h / 2 - y, x0 + w / 2 + x, y0 + h / 2 + y};
  std::copy(g, g + 4, paint.geometry);
  paint.stops = stops;
  return paint;
}

} // namespace

Path View::shape(float inset) const {
  const float w = frame.width - inset * 2, h = frame.height - inset * 2;
  if (!rounded()) return rectPath(inset, inset, w, h);
  float r[4];
  for (int i = 0; i < 4; i++) r[i] = std::max(0.f, (corners[i] >= 0 ? corners[i] : radius) - inset);
  return roundPath(inset, inset, w, h, r);
}

IDWriteTextLayout* View::layoutFor(float width) {
  if (!layout || std::fabs(width - layoutWidth) > 0.01f) {
    layout = makeLayout(spec, width);
    layoutWidth = width;
  }
  return layout.Get();
}

Matrix View::matrix() const {
  Matrix m = Matrix::translate(frame.x + tx.now, frame.y + ty.now);
  if (scale.now == 1 && scaleX.now == 1 && scaleY.now == 1 && rotate == 0 && rotateX == 0 && rotateY == 0) return m;
  // as in CSS: rotate, rotateX, rotateY, scale; turned around X or Y it is only flatter (cos < 0: from behind, mirrored)
  const float x = frame.width / 2, y = frame.height / 2, a = rotate * kPi / 180;
  const float kx = scale.now * scaleX.now * std::cos(rotateY * kPi / 180), ky = scale.now * scaleY.now * std::cos(rotateX * kPi / 180);
  return m * Matrix::translate(x, y) * Matrix{std::cos(a), std::sin(a), -std::sin(a), std::cos(a), 0, 0} * Matrix{kx, 0, 0, ky, 0, 0} * Matrix::translate(-x, -y);
}

Matrix WinHost::toWindow(View& v) {
  Matrix m = v.parent ? toWindow(*v.parent) : Matrix{scale_, 0, 0, scale_, 0, 0};
  if (!v.parent) return m;
  if (v.parent->type == "scroll") m = m * Matrix::translate(-v.parent->scrollX.now, -v.parent->scrollY.now);
  return m * v.matrix();
}

// false: nothing to see
bool WinHost::bounds(View& v, Rect& out) {
  if (v.hidden) return false;
  out = {0, 0, v.frame.width, v.frame.height};
  if (v.hasShadow) {
    const float m = v.shadowBlur * 1.5f + 1;
    unite(out, {v.shadowX - m, v.shadowY - m, v.frame.width + m * 2, v.frame.height + m * 2});
  }
  if (!v.clip && v.type != "scroll")
    for (View* c : v.children) {
      Rect r;
      if (bounds(*c, r)) unite(out, r);
    }
  out = mapped(v.matrix(), out);
  return true;
}

void WinHost::redraw(View& v) {
  Rect r;
  if (!bounds(v, r)) return;
  Matrix m{scale_, 0, 0, scale_, 0, 0};
  if (v.parent) {
    m = toWindow(*v.parent);
    if (v.parent->type == "scroll") m = m * Matrix::translate(-v.parent->scrollX.now, -v.parent->scrollY.now);
  }
  r = mapped(m, r);
  const RECT dirty = {static_cast<LONG>(std::floor(r.x)) - 1, static_cast<LONG>(std::floor(r.y)) - 1, static_cast<LONG>(std::ceil(r.x + r.width)) + 1, static_cast<LONG>(std::ceil(r.y + r.height)) + 1};
  InvalidateRect(root_, &dirty, FALSE);
}

void WinHost::startTicking() {
  if (ticking_) return;
  ticking_ = true;
  SetTimer(root_, kTickTimer, 10, nullptr);
}

void WinHost::tick() {
  const double now = nowMs();
  bool moving = false;
  std::vector<int> rolled;
  for (auto& entry : views_) {
    View& v = *entry.second;
    bool changed = v.opacity.step(now);
    changed |= v.tx.step(now);
    changed |= v.ty.step(now);
    changed |= v.scale.step(now);
    changed |= v.scaleX.step(now);
    changed |= v.scaleY.step(now);
    bool scrolled = v.scrollX.step(now);
    scrolled |= v.scrollY.step(now);
    if (scrolled) rolled.push_back(v.id);
    moving |= changed || scrolled;
  }
  for (auto it = flings_.begin(); it != flings_.end();) {
    View* v = find(it->node);
    const float t = static_cast<float>(now - it->time) / 1000, keep = std::exp(-t * 2.5f);
    if (v) scrollTo(*v, v->scrollX.now + it->vx * t, v->scrollY.now + it->vy * t, 0);
    it->vx *= keep;
    it->vy *= keep;
    it->time = now;
    const bool over = !v || std::hypot(it->vx, it->vy) < 15 || (it->vy && (v->scrollY.now <= 0 || v->scrollY.now >= v->maxY())) || (it->vx && (v->scrollX.now <= 0 || v->scrollX.now >= v->maxX()));
    it = over ? flings_.erase(it) : it + 1;
    moving = true;
  }
  for (int id : rolled) {
    if (View* v = find(id)) scrolled(*v);
    if (View* v = find(id); v && v->snap > 0 && v->scrollX.ms <= 0 && v->scrollY.ms <= 0) rest(*v);
  }
  if (moving) redraw();
  const bool spinning = !spinners_.empty();
  for (int id : spinners_)
    if (View* v = find(id)) redraw(*v);
  spinners_.clear();
  const bool frame = frameRequested_;
  frameRequested_ = false;
  if (frame && runtime_) runtime_->frame(now);
  if (moving || spinning || frameRequested_) return;
  ticking_ = false;
  KillTimer(root_, kTickTimer);
}

// What of the view isn't cut off by scroll views, in pixels.
bool WinHost::visibleRect(View& v, RECT& r) {
  const auto rectOf = [&](View& view) {
    const Rect m = mapped(toWindow(view), {0, 0, view.frame.width, view.frame.height});
    return RECT{std::lround(m.x), std::lround(m.y), std::lround(m.x + m.width), std::lround(m.y + m.height)};
  };
  r = rectOf(v);
  for (View* p = &v; p; p = p->parent) {
    if (p->hidden || p->opacity.now < 0.01f) return false;
    if (!p->parent && p->id != Runtime::kRoot) return false;
    if (p != &v && !p->clip && p->type != "scroll") continue;
    const RECT q = rectOf(*p);
    if (!IntersectRect(&r, &r, &q)) return false;
  }
  return true;
}

// The text of an input, in the view.
Rect WinHost::inputBox(View& v) {
  const float frame = v.bare ? 0.f : 8.f, x = v.padding.left + frame, w = std::max(0.f, v.frame.width - x - v.padding.right - frame);
  if (v.type == "textarea") {
    const float y = v.padding.top + (v.bare ? 0 : 6), h = v.frame.height - y - v.padding.bottom - (v.bare ? 0 : 6);
    return {x, y, w, std::max(0.f, h)};
  }
  const float line = std::ceil(v.spec.size * 1.45f), space = v.frame.height - v.padding.top - v.padding.bottom, h = std::min(line, std::max(0.f, space));
  return {x, v.padding.top + (space - h) / 2, w, h};
}

// The windows follow the views they belong to, and hide if something is in front of them.
void WinHost::placeWindows() {
  for (auto& entry : views_) {
    View& v = *entry.second;
    if (!v.embedded && !(v.edit && editing_ == v.id)) continue;
    RECT visible = {};
    bool shown = visibleRect(v, visible);
    const Matrix m = toWindow(v);
    if (shown) {
      View* top = hitAt((visible.left + visible.right) / 2.f / scale_, (visible.top + visible.bottom) / 2.f / scale_);
      // a view that draws nothing (a layer that only takes presses, over a video) doesn't hide it
      const bool clear = top && top->type == "view" && top->children.empty() && (!top->hasBackground || (top->background >> 24) == 0) && top->gradient.empty() && top->borderWidth == 0 && !top->hasShadow;
      for (View* p = top; p && p != &v && !clear; p = p->parent)
        if (!p->parent) top = nullptr;
      if (!top) shown = false;
      if (!top && v.edit) {
        const int id = v.id;
        post([this, id] {
          if (editing_ == id) SetFocus(root_);
        });
      }
    }
    if (v.embedded) {
      const Rect r = mapped(m, {0, 0, v.frame.width, v.frame.height});
      v.embedded->place({std::lround(r.x), std::lround(r.y), std::lround(r.x + r.width), std::lround(r.y + r.height)}, shown);
      continue;
    }
    const Rect r = mapped(m, inputBox(v));
    const RECT box = {std::lround(r.x), std::lround(r.y), std::lround(r.x + r.width), std::lround(r.y + r.height)};
    RECT inside = {};
    if (shown) IntersectRect(&inside, &box, &visible);
    if (!EqualRect(&box, &v.editRect)) SetWindowPos(v.edit, nullptr, box.left, box.top, box.right - box.left, box.bottom - box.top, SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOCOPYBITS);
    if (IsRectEmpty(&v.editRect) && !IsRectEmpty(&box)) {
      // it has scrolled to its end when it had no size
      const LRESULT selection = SendMessageW(v.edit, EM_GETSEL, 0, 0);
      SendMessageW(v.edit, EM_SETSEL, 0, 0);
      SendMessageW(v.edit, EM_SCROLLCARET, 0, 0);
      SendMessageW(v.edit, EM_SETSEL, LOWORD(selection), HIWORD(selection));
      SendMessageW(v.edit, EM_SCROLLCARET, 0, 0);
    }
    if (!EqualRect(&box, &v.editRect) || !EqualRect(&inside, &v.editVisible)) {
      const bool whole = EqualRect(&inside, &box);
      SetWindowRgn(v.edit, whole ? nullptr : CreateRectRgn(inside.left - box.left, inside.top - box.top, inside.right - box.left, inside.bottom - box.top), TRUE);
      v.editRect = box;
      v.editVisible = inside;
    }
    if (!IsWindowVisible(v.edit)) ShowWindow(v.edit, SW_SHOWNA);
  }
}

void WinHost::paint() {
  placeWindows();
  PAINTSTRUCT ps;
  HDC dc = BeginPaint(root_, &ps);
#if LUPINE_TESTING
  const double begin = nowMs();
#endif
  if (gpu_) {
    drawStale();
    if (!gpu_->frame(ps.rcPaint, [this](Painter& p) { paintScene(p); })) deviceLost();
  } else if (pixels_) {
    GdiFlush();
    SoftPainter p(pixels_, width_, height_, scale_);
    p.state.clip = p.state.clip.intersect({static_cast<int>(ps.rcPaint.left), static_cast<int>(ps.rcPaint.top), static_cast<int>(ps.rcPaint.right), static_cast<int>(ps.rcPaint.bottom)});
    paintScene(p);
    BitBlt(dc, ps.rcPaint.left, ps.rcPaint.top, ps.rcPaint.right - ps.rcPaint.left, ps.rcPaint.bottom - ps.rcPaint.top, buffer_, ps.rcPaint.left, ps.rcPaint.top, SRCCOPY);
  }
#if LUPINE_TESTING
  const double took = nowMs() - begin;
  paints_++;
  paintMs_ += took;
  paintLongest_ = std::max(paintLongest_, took);
#endif
  EndPaint(root_, &ps);
  View* v = editing_ ? find(editing_) : nullptr;
  if (!v || !v->edit) return;
  // the text field has the colors of what is drawn behind it
  const int x = std::clamp(static_cast<int>(v->editRect.left) - 1, 0, std::max(0, width_ - 1)), y = std::clamp(static_cast<int>(v->editRect.top + v->editRect.bottom) / 2, 0, std::max(0, height_ - 1));
  uint32_t p = 0;
  SoftPainter one(&p, 1, 1, scale_);
  one.concat(Matrix::translate(static_cast<float>(-x), static_cast<float>(-y)));
  paintScene(one);
  const uint32_t c = textColor(*v);
  const COLORREF back = RGB((p >> 16) & 255, (p >> 8) & 255, p & 255), color = RGB((c >> 16) & 255, (c >> 8) & 255, c & 255);
  if (back == editBack_ && color == editColor_ && editBrush_) return;
  editBack_ = back;
  editColor_ = color;
  if (editBrush_) DeleteObject(editBrush_);
  editBrush_ = CreateSolidBrush(back);
  InvalidateRect(v->edit, nullptr, TRUE);
}

void WinHost::paintScene(Painter& p) {
  if (p.state.clip.empty()) return;
  p.concat({scale_, 0, 0, scale_, 0, 0});
  paintView(p, view(Runtime::kRoot));
}

void WinHost::paintView(Painter& p, View& v) {
  if (v.hidden || v.opacity.now < 0.004f) return;
  const float w = v.frame.width, h = v.frame.height;
  const Matrix placed = v.matrix();
  if (std::fabs(placed.a * placed.d - placed.b * placed.c) < 1e-6f) return; // edge on
  p.save();
  p.concat(placed);
  const bool clips = v.clip || v.type == "scroll";
  const float margin = v.hasShadow ? v.shadowBlur * 1.5f + std::max(std::fabs(v.shadowX), std::fabs(v.shadowY)) + 1 : 2;
  if ((clips || v.children.empty()) && !p.visible(-margin, -margin, w + margin * 2, h + margin * 2)) return p.restore();

  const float alpha = v.opacity.now * (v.pressed && v.feedback ? 0.6f : 1);
  const bool layer = alpha < 0.996f;
  if (layer) {
    Rect r;
    bounds(v, r);
    r = mapped(v.matrix().inverse(), r);
    p.limit(r.x - 1, r.y - 1, r.width + 2, r.height + 2);
    p.pushLayer(alpha);
  }
  if (v.hasShadow) {
    if (!v.shadow) {
      View px;
      px.frame = {0, 0, w * scale_, h * scale_};
      px.radius = v.radius * scale_;
      for (int i = 0; i < 4; i++) px.corners[i] = v.corners[i] >= 0 ? v.corners[i] * scale_ : -1;
      v.shadow = shadowPicture(px.shape(), px.frame.width, px.frame.height, v.shadowX * scale_, v.shadowY * scale_, v.shadowBlur * scale_, v.shadowColor, v.shadowLeft, v.shadowTop);
    }
    const float k = 1 / scale_;
    p.picture(v.shadow, 0, 0, static_cast<float>(v.shadow->width), static_cast<float>(v.shadow->height), v.shadowLeft * k, v.shadowTop * k, v.shadow->width * k, v.shadow->height * k, 1, true);
  }
  const bool own = v.isControl() || v.isInput(); // they draw their own shape
  if (v.hasBackground && !own) {
    const bool corners = v.corners[0] >= 0 || v.corners[1] >= 0 || v.corners[2] >= 0 || v.corners[3] >= 0;
    if (corners && v.rounded()) p.fill(v.shape(), Paint(v.background));
    else if (v.radius > 0) p.fillRound(0, 0, w, h, v.radius, Paint(v.background));
    else p.fillRect(0, 0, w, h, Paint(v.background));
  }
  if (!v.gradient.empty()) p.fill(v.shape(), linear(v.gradientAngle, 0, 0, w, h, v.gradient));
  if (clips) p.clip(v.shape());
  paintContent(p, v);
  if (v.type == "scroll") {
    p.save();
    p.concat(Matrix::translate(-v.scrollX.now, -v.scrollY.now));
  }
  for (View* c : v.children) paintView(p, *c);
  if (v.type == "scroll") {
    p.restore();
    if (v.indicator && !v.horizontal && v.maxY() > 0.5f) {
      const float size = std::max(24.f, h * h / v.content.height), top = (h - size) * v.scrollY.now / v.maxY();
      p.fillRound(w - 5, top + 2, 3, size - 4, 1.5f, Paint(0x66808080));
    }
  }
  if (v.borderWidth > 0 && (v.border >> 24) && !own) {
    Path ring = v.shape();
    const Path inner = v.shape(v.borderWidth);
    ring.insert(ring.end(), inner.begin(), inner.end());
    p.fill(ring.data(), ring.size(), true, Paint(v.border));
  }
  if (focusVisible_ && focus_ == v.id && !v.isInput()) {
    Stroke s;
    s.width = 2;
    p.stroke(roundPath(1, 1, w - 2, h - 2, std::max(4.f, v.radius)), s, Paint(dark_ ? 0xffffffff : 0xff1a1a1a));
  }
  if (layer) p.popLayer();
  p.restore();
}

void WinHost::paintContent(Painter& p, View& v) {
  const float w = v.frame.width, h = v.frame.height, faint = v.disabled ? 0.4f : 1;
  if (v.type == "text") {
    if (IDWriteTextLayout* layout = v.layoutFor(w - v.padding.left - v.padding.right)) {
      if (selected_ == v.id) paintSelection(p, v, layout);
      // textGradient: over the box of the text
      const Paint gradient = v.textGradient.empty() ? Paint() : linear(v.textAngle, v.padding.left, v.padding.top, w - v.padding.left - v.padding.right, h - v.padding.top - v.padding.bottom, v.textGradient);
      if (!v.textGradient.empty()) p.textPaint = &gradient;
      drawLayout(p, layout, v.padding.left, v.padding.top, textColor(v));
      p.textPaint = nullptr;
    }
  } else if (v.isInput()) {
    paintInput(p, v);
  } else if (v.type == "canvas" || v.module) {
    const BitmapRef picture = v.module ? v.module->picture : v.picture;
    if (!picture && !v.surface) return;
    p.save();
    if (v.rounded()) p.clip(v.shape());
    if (v.surface) p.surface(v.surface.Get(), w, h);
    else p.picture(picture, 0, 0, static_cast<float>(picture->width), static_cast<float>(picture->height), 0, 0, w, h, 1, true);
    p.restore();
  } else if (v.type == "image") {
    if (!v.picture) return;
    const float iw = static_cast<float>(v.picture->width), ih = static_cast<float>(v.picture->height);
    float dw = w, dh = h;
    if (v.mode == "center") {
      dw = iw;
      dh = ih;
    } else if (v.mode != "stretch") {
      const float k = v.mode == "contain" ? std::min(w / iw, h / ih) : std::max(w / iw, h / ih);
      dw = iw * k;
      dh = ih * k;
    }
    const float x = (w - dw) / 2, y = (h - dh) / 2;
    Paint paint(v.tint);
    paint.kind = Paint::Picture;
    paint.picture = v.picture;
    paint.place = {dw / iw, 0, 0, dh / ih, x, y};
    paint.source = {0, 0, v.picture->width, v.picture->height};
    paint.tinted = v.tinted;
    p.save();
    p.clip(rectPath(std::max(x, 0.f), std::max(y, 0.f), std::min(dw, w), std::min(dh, h)));
    p.fill(v.shape(), paint);
    p.restore();
  } else if (v.type == "icon") {
    const float k = std::min(w, h) / 24;
    p.save();
    p.concat({k, 0, 0, k, 0, 0});
    Stroke s;
    s.width = v.strokeWidth;
    s.cap = s.join = 1;
    if (v.filled) p.fill(v.path, Paint(textColor(v)));
    else p.stroke(v.path, s, Paint(textColor(v)));
    p.restore();
  } else if (v.type == "spinner") {
    Stroke s;
    s.width = v.number ? 3.5f : 2;
    s.cap = 1;
    p.stroke(arc(w / 2, h / 2, std::min(w, h) / 2 - s.width, static_cast<float>(std::fmod(nowMs() / 800, 1.0)) * 2 * kPi, 1.5f * kPi), s, Paint(v.hasColor ? v.color : accent()));
    spinners_.push_back(v.id);
    startTicking();
  } else if (v.type == "button") {
    const float radius = v.radius > 0 ? v.radius : 4;
    p.fillRound(0, 0, w, h, radius, Paint(dark_ ? 0xff454545 : 0xffd1d1d1));
    p.fillRound(1, 1, w - 2, h - 2, radius - 1, Paint(v.hasBackground ? v.background : dark_ ? 0xff2d2d2d : 0xfffbfbfb));
    if (IDWriteTextLayout* layout = v.layoutFor(1e5f)) {
      const TextSize s = sizeOf(layout);
      drawLayout(p, layout, (w - s.width) / 2, (h - s.height) / 2, faded(textColor(v), faint));
    }
  } else if (v.type == "switch") {
    const bool on = v.number != 0;
    const float y = (h - 20) / 2, x = w - 40;
    if (on) {
      p.fillRound(x, y, 40, 20, 10, Paint(faded(accent(), faint)));
    } else {
      Stroke s;
      p.stroke(roundPath(x + 0.5f, y + 0.5f, 39, 19, 9.5f), s, Paint(faded(dark_ ? 0xff9a9a9a : 0xff8a8a8a, faint)));
    }
    p.fillRound(x + (on ? 24 : 4), y + 4, 12, 12, 6, Paint(faded(on ? (dark_ ? 0xff000000 : 0xffffffff) : dark_ ? 0xffcfcfcf : 0xff5d5d5d, faint)));
  } else if (v.type == "slider") {
    const float y = h / 2, at = 10 + (w - 20) * static_cast<float>(v.max > v.min ? std::clamp((v.number - v.min) / (v.max - v.min), 0.0, 1.0) : 0);
    p.fillRound(10, y - 2, w - 20, 4, 2, Paint(faded(dark_ ? 0xff9a9a9a : 0xff8a8a8a, faint)));
    p.fillRound(10, y - 2, at - 10, 4, 2, Paint(faded(accent(), faint)));
    p.fillRound(at - 10, y - 10, 20, 20, 10, Paint(dark_ ? 0xff5a5a5a : 0xffd1d1d1));
    p.fillRound(at - 9, y - 9, 18, 18, 9, Paint(dark_ ? 0xff454545 : 0xffffffff));
    p.fillRound(at - 6, y - 6, 12, 12, 6, Paint(faded(accent(), faint)));
  }
}

void WinHost::paintInput(Painter& p, View& v) {
  const float w = v.frame.width, h = v.frame.height;
  const bool editing = editing_ == v.id;
  if (v.bare) {
    if (v.hasBackground) p.fill(v.shape(), Paint(v.background));
  } else {
    const uint32_t border = v.border >> 24 ? v.border : dark_ ? 0xff454545 : 0xffd1d1d1;
    const float radius = v.radius > 0 ? v.radius : 4;
    p.fillRound(0, 0, w, h, radius, Paint(border));
    p.fillRound(1, 1, w - 2, h - 2, radius - 1, Paint(v.hasBackground ? v.background : dark_ ? 0xff2d2d2d : 0xffffffff));
    p.save();
    p.clip(rectPath(0, h - (editing ? 2 : 1), w, editing ? 2 : 1));
    p.fillRound(0, 0, w, h, radius, Paint(editing ? accent() : dark_ ? 0xff9a9a9a : 0xff868686));
    p.restore();
  }
  // while it is being edited, a real text field is in front
  if (editing) return;
  const Rect box = inputBox(v);
  TextSpec spec = v.spec;
  const bool empty = v.value.empty();
  spec.text = empty ? v.placeholder : v.password ? std::wstring(v.value.size(), L'\x25cf') : v.value;
  spec.wrap = v.type == "textarea";
  spec.spans.clear();
  auto layout = makeLayout(spec, box.width);
  if (!layout) return;
  const float y = spec.wrap ? box.y : box.y + (box.height - sizeOf(layout.Get()).height) / 2;
  p.save();
  p.clip(rectPath(box.x, box.y - 2, box.width, box.height + 4));
  drawLayout(p, layout.Get(), box.x, y, !empty ? textColor(v) : v.hasPlaceholderColor ? v.placeholderColor : dark_ ? 0xff9a9a9a : 0xff767676);
  p.restore();
}

} // namespace lupine
