#include "painter.h"

#include <algorithm>
#include <cstring>
#include <functional>

namespace lupine {

using std::max;
using std::min;

Matrix Matrix::inverse() const {
  const float det = a * d - b * c;
  if (det == 0) return {0, 0, 0, 0, 0, 0};
  return {d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det};
}

Box Box::intersect(const Box& o) const { return {max(left, o.left), max(top, o.top), min(right, o.right), min(bottom, o.bottom)}; }

Path rectPath(float x, float y, float w, float h) { return {0, x, y, 1, x + w, y, 1, x + w, y + h, 1, x, y + h, 3}; }

Path roundPath(float x, float y, float w, float h, const float radii[4]) {
  float r[4];
  const float limit = max(0.f, min(w, h) / 2);
  for (int i = 0; i < 4; i++) r[i] = min(max(radii[i], 0.f), limit);
  const float k = 0.5523f, right = x + w, bottom = y + h;
  const float a = r[0], b = r[1], c = r[2], d = r[3];
  return {0, x + a, y, 1, right - b, y, 2, right - b + b * k, y, right, y + b - b * k, right, y + b,
          1, right, bottom - c, 2, right, bottom - c + c * k, right - c + c * k, bottom, right - c, bottom,
          1, x + d, bottom, 2, x + d - d * k, bottom, x, bottom - d + d * k, x, bottom - d,
          1, x, y + a, 2, x, y + a - a * k, x + a - a * k, y, x + a, y, 3};
}

Path roundPath(float x, float y, float w, float h, float radius) {
  const float r[4] = {radius, radius, radius, radius};
  return roundPath(x, y, w, h, r);
}

// ---- pixels: premultiplied, 0xAARRGGBB

namespace {

inline uint32_t mul(uint32_t p, uint32_t a) {
  uint32_t rb = (p & 0xff00ff) * a + 0x800080;
  rb = ((rb + ((rb >> 8) & 0xff00ff)) >> 8) & 0xff00ff;
  uint32_t ag = ((p >> 8) & 0xff00ff) * a + 0x800080;
  ag = (ag + ((ag >> 8) & 0xff00ff)) & 0xff00ff00;
  return rb | ag;
}

inline uint32_t premultiply(uint32_t argb, float alpha = 1) {
  const uint32_t a = static_cast<uint32_t>((argb >> 24) * alpha + 0.5f);
  return mul((argb & 0xffffff) | 0xff000000, a);
}

inline uint32_t mix(uint32_t from, uint32_t to, uint32_t part) { return mul(from, 255 - part) + mul(to, part); }

uint32_t blendPixel(int mode, uint32_t s, uint32_t d) {
  const uint32_t sa = s >> 24, da = d >> 24;
  auto each = [&](auto fn) {
    uint32_t out = 0;
    for (int shift = 0; shift < 32; shift += 8) out |= min(255u, fn((s >> shift) & 255, (d >> shift) & 255)) << shift;
    return out;
  };
  switch (mode) {
    case 1: return mul(d, 255 - sa);                            // destination-out
    case 2: return each([](uint32_t a, uint32_t b) { return a + b; }); // lighter
    case 3: return each([&](uint32_t a, uint32_t b) { return (a * b + a * (255 - da) + b * (255 - sa) + 127) / 255; }); // multiply
    case 4: return each([](uint32_t a, uint32_t b) { return a + b - (a * b + 127) / 255; }); // screen
    case 5: return d + mul(s, 255 - da);                        // destination-over
    case 6: return mul(s, da);                                  // source-in
    case 7: return mul(s, da) + mul(d, 255 - sa);               // source-atop
    case 8: return mul(s, 255 - da) + mul(d, 255 - sa);         // xor
    case 9: return s;                                           // copy
  }
  return s + mul(d, 255 - sa);
}

struct Point {
  float x, y;
};
struct Line {
  std::vector<Point> points;
  bool closed = false;
};

// Curves become lines; scale: pixels per unit.
std::vector<Line> flatten(const float* p, size_t n, float scale) {
  std::vector<Line> lines;
  const float* end = p + n;
  Point last = {0, 0}, start = {0, 0};
  auto current = [&]() -> Line& {
    if (lines.empty() || lines.back().closed) lines.push_back({{start}});
    return lines.back();
  };
  while (p < end) {
    switch (static_cast<int>(*p++)) {
      case 0:
        last = start = {p[0], p[1]};
        lines.push_back({{start}});
        p += 2;
        break;
      case 1:
        last = {p[0], p[1]};
        current().points.push_back(last);
        p += 2;
        break;
      case 2: {
        const Point a = last, b = {p[0], p[1]}, c = {p[2], p[3]}, d = {p[4], p[5]};
        const float bend = max(std::hypot(a.x - 2 * b.x + c.x, a.y - 2 * b.y + c.y), std::hypot(b.x - 2 * c.x + d.x, b.y - 2 * c.y + d.y)) * scale;
        const int steps = std::clamp(static_cast<int>(std::ceil(std::sqrt(bend * 5))), 1, 100);
        Line& line = current();
        for (int i = 1; i <= steps; i++) {
          const float t = static_cast<float>(i) / steps, u = 1 - t;
          const float wa = u * u * u, wb = 3 * u * u * t, wc = 3 * u * t * t, wd = t * t * t;
          line.points.push_back({wa * a.x + wb * b.x + wc * c.x + wd * d.x, wa * a.y + wb * b.y + wc * c.y + wd * d.y});
        }
        last = d;
        p += 6;
        break;
      }
      default:
        if (!lines.empty()) lines.back().closed = true;
        last = start;
    }
  }
  return lines;
}

} // namespace

struct SoftPainter::Edge {
  float x, top, bottom, slope;
  int direction;
};

namespace {

template <typename E>
void addEdge(std::vector<E>& out, Point p, Point q) {
  if (p.y == q.y) return;
  const bool down = p.y < q.y;
  if (!down) std::swap(p, q);
  out.push_back({p.x, p.y, q.y, (q.x - p.x) / (q.y - p.y), down ? 1 : -1});
}

// Calls row(y, x, n, coverage) for what is inside of the edges. Exact in x, a number of samples in y.
template <typename E, typename F>
void rasterize(std::vector<E>& edges, bool evenOdd, const Box& clip, F&& row) {
  if (edges.empty()) return;
  float top = INFINITY, bottom = -INFINITY, left = INFINITY, right = -INFINITY;
  for (const E& e : edges) {
    const float x = e.x + (e.bottom - e.top) * e.slope;
    top = min(top, e.top);
    bottom = max(bottom, e.bottom);
    left = min(left, min(e.x, x));
    right = max(right, max(e.x, x));
  }
  const float far = 1e6f;
  const Box box = clip.intersect({static_cast<int>(std::floor(max(left, -far))), static_cast<int>(std::floor(max(top, -far))), static_cast<int>(std::ceil(min(right, far))), static_cast<int>(std::ceil(min(bottom, far)))});
  if (box.empty()) return;
  std::sort(edges.begin(), edges.end(), [](const E& a, const E& b) { return a.top < b.top; });
  const int width = box.right - box.left;
  constexpr int kSamples = 8;
  std::vector<float> change(width + 2);
  std::vector<uint8_t> coverage(width);
  std::vector<const E*> active;
  struct Crossing {
    float x;
    int direction;
  };
  std::vector<Crossing> crossings;
  size_t next = 0;
  for (int y = box.top; y < box.bottom; y++) {
    while (next < edges.size() && edges[next].top < y + 1) active.push_back(&edges[next++]);
    active.erase(std::remove_if(active.begin(), active.end(), [&](const E* e) { return e->bottom <= y; }), active.end());
    if (active.empty()) {
      if (next == edges.size()) return;
      continue;
    }
    std::fill(change.begin(), change.end(), 0.f);
    auto step = [&](float x, float weight) {
      const int i = static_cast<int>(x);
      const float part = x - i;
      change[i] += weight * (1 - part);
      change[i + 1] += weight * part;
    };
    for (int s = 0; s < kSamples; s++) {
      const float at = y + (s + 0.5f) / kSamples;
      crossings.clear();
      for (const E* e : active)
        if (e->top <= at && at < e->bottom) {
          Crossing c = {std::clamp(e->x + (at - e->top) * e->slope - box.left, 0.f, static_cast<float>(width)), e->direction};
          crossings.push_back(c);
          for (size_t i = crossings.size() - 1; i > 0 && crossings[i - 1].x > c.x; i--) std::swap(crossings[i - 1], crossings[i]);
        }
      int winding = 0;
      for (size_t i = 0; i + 1 < crossings.size(); i++) {
        winding += crossings[i].direction;
        if (evenOdd ? winding & 1 : winding != 0) {
          step(crossings[i].x, 1.f / kSamples);
          step(crossings[i + 1].x, -1.f / kSamples);
        }
      }
    }
    float sum = 0;
    int first = width, last = -1;
    for (int x = 0; x < width; x++) {
      sum += change[x];
      coverage[x] = static_cast<uint8_t>(std::clamp(sum, 0.f, 1.f) * 255 + 0.5f);
      if (coverage[x]) {
        if (first == width) first = x;
        last = x;
      }
    }
    if (last >= 0) row(y, box.left + first, last - first + 1, coverage.data() + first);
  }
}

// What a pen leaves behind, as convex pieces that all turn the same way.
class Stroker {
 public:
  using Emit = std::function<void(std::vector<Point>&)>;
  Stroker(const Stroke& stroke, float scale, Emit emit) : s_(stroke), half_(stroke.width / 2), emit_(std::move(emit)) {
    const float r = max(0.5f, half_ * scale);
    angle_ = 2 * std::acos(max(0.f, 1 - 0.15f / r));
    angle_ = std::clamp(angle_, 0.1f, 1.f);
  }

  void add(const Line& line) {
    float total = 0;
    for (float d : s_.dash) total += d;
    if (total <= 0) return outline(line);
    std::vector<Point> points = line.points;
    if (line.closed && !points.empty()) points.push_back(points[0]);
    size_t index = 0;
    float left = s_.dash[0];
    bool on = true;
    Line piece;
    if (!points.empty()) piece.points.push_back(points[0]);
    for (size_t i = 1; i < points.size(); i++) {
      Point p = points[i - 1];
      const Point q = points[i];
      float length = std::hypot(q.x - p.x, q.y - p.y);
      while (length > left) {
        const float t = left / length;
        p = {p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t};
        length -= left;
        piece.points.push_back(p);
        if (on) outline(piece);
        piece.points = {p};
        on = !on;
        index = (index + 1) % s_.dash.size();
        left = max(s_.dash[index], 1e-3f);
      }
      left -= length;
      piece.points.push_back(q);
    }
    if (on) outline(piece);
  }

 private:
  void piece(std::vector<Point> p) {
    float area = 0;
    for (size_t i = 0; i < p.size(); i++) {
      const Point &a = p[i], &b = p[(i + 1) % p.size()];
      area += a.x * b.y - b.x * a.y;
    }
    if (area < 0) std::reverse(p.begin(), p.end());
    emit_(p);
  }

  void fan(Point c, float from, float sweep) {
    const int steps = max(1, static_cast<int>(std::ceil(std::fabs(sweep) / angle_)));
    std::vector<Point> p = {c};
    for (int i = 0; i <= steps; i++) {
      const float a = from + sweep * i / steps;
      p.push_back({c.x + std::cos(a) * half_, c.y + std::sin(a) * half_});
    }
    piece(std::move(p));
  }

  void join(Point c, Point u, Point v) {
    const float cross = u.x * v.y - u.y * v.x, dot = u.x * v.x + u.y * v.y;
    if (std::fabs(cross) < 1e-4f && dot > 0) return;
    const float side = cross > 0 ? -1.f : 1.f; // the outer one
    const Point a = {c.x - u.y * half_ * side, c.y + u.x * half_ * side}, b = {c.x - v.y * half_ * side, c.y + v.x * half_ * side};
    if (s_.join == 1) {
      const float from = std::atan2(a.y - c.y, a.x - c.x);
      float sweep = std::atan2(b.y - c.y, b.x - c.x) - from;
      const float pi = 3.14159265f;
      if (sweep > pi) sweep -= 2 * pi;
      if (sweep < -pi) sweep += 2 * pi;
      return fan(c, from, sweep);
    }
    // miter length / width = 1 / sin(angle / 2)
    const float k = (1 + dot) / 2;
    if (s_.join == 0 && k * s_.miter * s_.miter >= 1) {
      const Point m = {(a.x + b.x) / 2 - c.x, (a.y + b.y) / 2 - c.y};
      const float f = half_ * half_ / max(1e-6f, m.x * m.x + m.y * m.y);
      return piece({c, a, {c.x + m.x * f, c.y + m.y * f}, b});
    }
    piece({c, a, b});
  }

  void cap(Point p, Point u) { // u points away from the line
    if (s_.cap == 1) return fan(p, std::atan2(u.y, u.x) - 1.5707963f, 3.14159265f);
    if (s_.cap != 2) return;
    const float x = u.x * half_, y = u.y * half_;
    piece({{p.x - y, p.y + x}, {p.x - y + x, p.y + x + y}, {p.x + y + x, p.y - x + y}, {p.x + y, p.y - x}});
  }

  void outline(const Line& line) {
    std::vector<Point> p;
    for (const Point& q : line.points)
      if (p.empty() || std::hypot(q.x - p.back().x, q.y - p.back().y) > 1e-4f) p.push_back(q);
    if (line.closed && p.size() > 1 && std::hypot(p[0].x - p.back().x, p[0].y - p.back().y) <= 1e-4f) p.pop_back();
    if (p.size() < 2) {
      if (p.empty() || s_.cap == 0 || (line.points.size() < 2 && !line.closed)) return;
      cap(p[0], {1, 0});
      return cap(p[0], {-1, 0});
    }
    const size_t n = p.size(), segments = line.closed && n > 2 ? n : n - 1;
    std::vector<Point> u(segments);
    for (size_t i = 0; i < segments; i++) {
      const Point a = p[i], b = p[(i + 1) % n];
      const float length = std::hypot(b.x - a.x, b.y - a.y);
      u[i] = {(b.x - a.x) / length, (b.y - a.y) / length};
      const float x = -u[i].y * half_, y = u[i].x * half_;
      piece({{a.x + x, a.y + y}, {b.x + x, b.y + y}, {b.x - x, b.y - y}, {a.x - x, a.y - y}});
      if (i) join(a, u[i - 1], u[i]);
    }
    if (segments == n) return join(p[0], u[segments - 1], u[0]);
    cap(p[0], {-u[0].x, -u[0].y});
    cap(p[n - 1], u[segments - 1]);
  }

  const Stroke& s_;
  float half_, angle_;
  Emit emit_;
};

void blurMask(Mask& mask, float sigma) {
  const int box = static_cast<int>(sigma * 1.88f + 0.5f);
  if (box < 2) return;
  const int w = mask.box.right - mask.box.left, h = mask.box.bottom - mask.box.top;
  std::vector<uint8_t> line(max(w, h)), out(max(w, h));
  auto pass = [&](uint8_t* p, int n, int stride) {
    for (int i = 0; i < n; i++) line[i] = p[static_cast<size_t>(i) * stride];
    for (int round = 0; round < 3; round++) {
      // an even box is off by half a pixel: to one side, then to the other
      const int before = round == 1 ? (box - 1) / 2 : box / 2, after = box - 1 - before;
      int sum = 0;
      for (int i = 0; i <= after && i < n; i++) sum += line[i];
      for (int i = 0; i < n; i++) {
        out[i] = static_cast<uint8_t>(sum / box);
        if (i + after + 1 < n) sum += line[i + after + 1];
        if (i - before >= 0) sum -= line[i - before];
      }
      std::swap(line, out);
    }
    for (int i = 0; i < n; i++) p[static_cast<size_t>(i) * stride] = line[i];
  };
  for (int y = 0; y < h; y++) pass(mask.data.data() + static_cast<size_t>(y) * w, w, 1);
  for (int x = 0; x < w; x++) pass(mask.data.data() + x, h, w);
}

template <typename E>
Mask maskOf(std::vector<E>& edges, bool evenOdd, const Box& clip) {
  Mask mask;
  mask.box = {1 << 30, 1 << 30, -(1 << 30), -(1 << 30)};
  for (const E& e : edges) {
    const float x = e.x + (e.bottom - e.top) * e.slope;
    mask.box.left = min(mask.box.left, static_cast<int>(std::floor(min(e.x, x))));
    mask.box.right = max(mask.box.right, static_cast<int>(std::ceil(max(e.x, x))));
    mask.box.top = min(mask.box.top, static_cast<int>(std::floor(e.top)));
    mask.box.bottom = max(mask.box.bottom, static_cast<int>(std::ceil(e.bottom)));
  }
  mask.box = mask.box.intersect(clip);
  if (mask.box.empty()) {
    mask.box = {};
    return mask;
  }
  const int w = mask.box.right - mask.box.left;
  mask.data.resize(static_cast<size_t>(w) * (mask.box.bottom - mask.box.top));
  rasterize(edges, evenOdd, mask.box, [&](int y, int x, int n, const uint8_t* coverage) {
    std::memcpy(mask.data.data() + static_cast<size_t>(y - mask.box.top) * w + (x - mask.box.left), coverage, n);
  });
  return mask;
}

Mask grow(const Mask& mask, int by) {
  Mask out;
  out.box = {mask.box.left - by, mask.box.top - by, mask.box.right + by, mask.box.bottom + by};
  const int w = out.box.right - out.box.left, from = mask.box.right - mask.box.left;
  out.data.resize(static_cast<size_t>(w) * (out.box.bottom - out.box.top));
  for (int y = mask.box.top; y < mask.box.bottom; y++) std::memcpy(out.data.data() + static_cast<size_t>(y - out.box.top) * w + by, mask.row(y), from);
  return out;
}

BitmapRef halfOf(const BitmapRef& b) {
  if (b->half) return b->half;
  auto half = std::make_shared<Bitmap>(max(1, b->width / 2), max(1, b->height / 2));
  for (int y = 0; y < half->height; y++) {
    const uint32_t* a = &b->pixels[static_cast<size_t>(min(y * 2, b->height - 1)) * b->width];
    const uint32_t* c = &b->pixels[static_cast<size_t>(min(y * 2 + 1, b->height - 1)) * b->width];
    for (int x = 0; x < half->width; x++) {
      const int l = min(x * 2, b->width - 1), r = min(x * 2 + 1, b->width - 1);
      const uint32_t p[4] = {a[l], a[r], c[l], c[r]};
      uint32_t rb = 0x20002, ag = 0x20002;
      for (uint32_t v : p) {
        rb += v & 0xff00ff;
        ag += (v >> 8) & 0xff00ff;
      }
      half->pixels[static_cast<size_t>(y) * half->width + x] = ((rb >> 2) & 0xff00ff) | (((ag >> 2) & 0xff00ff) << 8);
    }
  }
  return b->half = half;
}

} // namespace

// The color of each pixel of a row.
class SoftPainter::Shader {
 public:
  Shader(const Paint& paint, const Matrix& matrix) : paint_(paint), solid(paint.kind == Paint::Solid) {
    color = premultiply(paint.color, paint.kind == Paint::Picture ? paint.alpha : 1);
    if (solid) return;
    if (paint.kind == Paint::Picture) {
      picture_ = paint.picture;
      Matrix place = matrix * paint.place;
      source_ = paint.source;
      while (paint.smooth && place.scale() < 0.6f && picture_->width > 1 && picture_->height > 1) {
        const float kx = static_cast<float>(picture_->width) / max(1, picture_->width / 2), ky = static_cast<float>(picture_->height) / max(1, picture_->height / 2);
        picture_ = halfOf(picture_);
        place = place * Matrix{kx, 0, 0, ky, 0, 0};
        source_ = {static_cast<int>(source_.left / kx), static_cast<int>(source_.top / ky), static_cast<int>(std::ceil(source_.right / kx)), static_cast<int>(std::ceil(source_.bottom / ky))};
      }
      source_ = source_.intersect({0, 0, picture_->width, picture_->height});
      inverse_ = place.inverse();
      alpha_ = static_cast<uint32_t>(std::clamp(paint.alpha, 0.f, 1.f) * 255 + 0.5f);
      // pixel on pixel
      const auto whole = [](float v) { return std::fabs(v - std::round(v)) < 0.01f; };
      exact_ = std::fabs(inverse_.a - 1) < 1e-5f && std::fabs(inverse_.d - 1) < 1e-5f && inverse_.b == 0 && inverse_.c == 0 && whole(inverse_.e) && whole(inverse_.f);
      return;
    }
    inverse_ = matrix.inverse();
    size_t k = 0;
    for (int i = 0; i < 256; i++) {
      const float t = i / 255.f;
      while (k < paint.stops.size() && paint.stops[k].offset <= t) k++;
      if (paint.stops.empty()) table_[i] = 0;
      else if (k == 0) table_[i] = premultiply(paint.stops[0].color);
      else if (k == paint.stops.size()) table_[i] = premultiply(paint.stops[k - 1].color);
      else {
        const auto &p = paint.stops[k - 1], &q = paint.stops[k];
        table_[i] = mix(premultiply(p.color), premultiply(q.color), static_cast<uint32_t>((t - p.offset) / (q.offset - p.offset) * 255));
      }
    }
  }

  const uint32_t* row(int x, int y, int n) {
    if (static_cast<int>(buffer_.size()) < n) buffer_.resize(n);
    float ux, uy;
    inverse_.map(x + 0.5f, y + 0.5f, ux, uy);
    if (exact_ && alpha_ == 255 && !paint_.tinted) {
      const int left = static_cast<int>(std::floor(ux)), top = static_cast<int>(std::floor(uy));
      if (left >= source_.left && left + n <= source_.right && top >= source_.top && top < source_.bottom) return &picture_->pixels[static_cast<size_t>(top) * picture_->width + left];
    }
    for (int i = 0; i < n; i++, ux += inverse_.a, uy += inverse_.b) buffer_[i] = paint_.kind == Paint::Picture ? sample(ux, uy) : gradient(ux, uy);
    return buffer_.data();
  }

  const bool solid;
  uint32_t color;

 private:
  uint32_t gradient(float x, float y) const {
    const float* g = paint_.geometry;
    const float px = x - g[0], py = y - g[1], dx = g[2] - g[0], dy = g[3] - g[1];
    float t;
    if (paint_.kind == Paint::Linear) {
      const float length = dx * dx + dy * dy;
      t = length > 0 ? (px * dx + py * dy) / length : 1;
    } else {
      // the largest t whose circle goes through the point
      const float dr = g[5] - g[4], a = dx * dx + dy * dy - dr * dr, b = px * dx + py * dy + g[4] * dr, c = px * px + py * py - g[4] * g[4];
      if (std::fabs(a) < 1e-6f) t = b != 0 ? c / (2 * b) : 1;
      else {
        const float root = b * b - a * c;
        if (root < 0) return 0;
        const float q = std::sqrt(root), t1 = (b + q) / a, t2 = (b - q) / a, high = max(t1, t2), low = min(t1, t2);
        t = g[4] + high * dr >= 0 ? high : low;
      }
    }
    return table_[static_cast<int>(std::clamp(t, 0.f, 1.f) * 255 + 0.5f)];
  }

  uint32_t pixel(int x, int y) const {
    x = std::clamp(x, source_.left, source_.right - 1);
    y = std::clamp(y, source_.top, source_.bottom - 1);
    return picture_->pixels[static_cast<size_t>(y) * picture_->width + x];
  }

  uint32_t sample(float x, float y) const {
    if (source_.empty()) return 0;
    uint32_t p;
    if (exact_ || !paint_.smooth) p = pixel(static_cast<int>(std::floor(x)), static_cast<int>(std::floor(y)));
    else {
      x -= 0.5f;
      y -= 0.5f;
      const int ix = static_cast<int>(std::floor(x)), iy = static_cast<int>(std::floor(y));
      const uint32_t fx = static_cast<uint32_t>((x - ix) * 255), fy = static_cast<uint32_t>((y - iy) * 255);
      p = mix(mix(pixel(ix, iy), pixel(ix + 1, iy), fx), mix(pixel(ix, iy + 1), pixel(ix + 1, iy + 1), fx), fy);
    }
    if (paint_.tinted) return mul(color, p >> 24);
    return alpha_ == 255 ? p : mul(p, alpha_);
  }

  const Paint& paint_;
  Matrix inverse_;
  uint32_t table_[256];
  BitmapRef picture_;
  Box source_;
  uint32_t alpha_ = 255;
  bool exact_ = false;
  std::vector<uint32_t> buffer_;
};

// ---- painter

SoftPainter::SoftPainter(uint32_t* pixels, int width, int height, float scale) : target_{pixels, {0, 0, width, height}}, scale_(scale) {
  state.clip = target_.box;
}

void Painter::restore() {
  if (stack_.empty()) return;
  state = std::move(stack_.back());
  stack_.pop_back();
}

Box Painter::outline(float x, float y, float w, float h) const {
  const float xs[4] = {x, x + w, x + w, x}, ys[4] = {y, y, y + h, y + h};
  float left = INFINITY, top = INFINITY, right = -INFINITY, bottom = -INFINITY;
  for (int i = 0; i < 4; i++) {
    float px, py;
    state.matrix.map(xs[i], ys[i], px, py);
    left = min(left, px);
    right = max(right, px);
    top = min(top, py);
    bottom = max(bottom, py);
  }
  const auto whole = [](float v) { return static_cast<int>(std::clamp(v, -1e6f, 1e6f)); };
  return {whole(std::floor(left)), whole(std::floor(top)), whole(std::ceil(right)), whole(std::ceil(bottom))};
}

bool Painter::visible(float x, float y, float w, float h) const { return !outline(x, y, w, h).intersect(state.clip).empty(); }

void Painter::limit(float x, float y, float w, float h) { state.clip = state.clip.intersect(outline(x, y, w, h)); }

std::vector<SoftPainter::Edge> SoftPainter::edges(const float* path, size_t n) const {
  std::vector<Edge> out;
  for (const Line& line : flatten(path, n, state.matrix.scale())) {
    Point first, last;
    for (size_t i = 0; i < line.points.size(); i++) {
      Point p;
      state.matrix.map(line.points[i].x, line.points[i].y, p.x, p.y);
      if (i) addEdge(out, last, p);
      else first = p;
      last = p;
    }
    if (line.points.size() > 1) addEdge(out, last, first);
  }
  return out;
}

std::vector<SoftPainter::Edge> SoftPainter::strokeEdges(const float* path, size_t n, const Stroke& stroke) const {
  std::vector<Edge> out;
  const float scale = state.matrix.scale();
  Stroke pen = stroke;
  // thinner lines would be dotted
  pen.width = max(stroke.width, 0.3f / max(scale, 1e-3f));
  Stroker stroker(pen, scale, [&](std::vector<Point>& p) {
    for (Point& q : p) {
      const Point u = q;
      state.matrix.map(u.x, u.y, q.x, q.y);
    }
    for (size_t i = 0; i < p.size(); i++) addEdge(out, p[i], p[(i + 1) % p.size()]);
  });
  for (const Line& line : flatten(path, n, scale)) stroker.add(line);
  return out;
}

void SoftPainter::clip(const float* path, size_t n, bool evenOdd) {
  // a rectangle: 0 x y 1 x y 1 x y 1 x y 3
  const bool rect = n == 13 && path[3] == 1 && path[6] == 1 && path[9] == 1 && path[12] == 3 && path[2] == path[5] && path[4] == path[7] && path[8] == path[11] && path[10] == path[1];
  if (rect && state.matrix.upright()) {
    float l, t, r, b;
    state.matrix.map(path[1], path[2], l, t);
    state.matrix.map(path[4], path[8], r, b);
    const auto whole = [](float v) { return static_cast<int>(std::lround(std::clamp(v, -1e6f, 1e6f))); };
    state.clip = state.clip.intersect({whole(l), whole(t), whole(r), whole(b)});
    return;
  }
  auto list = edges(path, n);
  auto mask = std::make_shared<Mask>(maskOf(list, evenOdd, state.clip));
  if (state.mask)
    for (int y = mask->box.top; y < mask->box.bottom; y++) {
      const int w = mask->box.right - mask->box.left;
      uint8_t* to = mask->data.data() + static_cast<size_t>(y - mask->box.top) * w;
      const uint8_t* from = state.mask->row(y) + (mask->box.left - state.mask->box.left);
      for (int x = 0; x < w; x++) to[x] = static_cast<uint8_t>((to[x] * from[x] + 127) / 255);
    }
  state.clip = mask->box;
  state.mask = std::move(mask);
}

void SoftPainter::blend(int y, int x, int n, const uint8_t* coverage, Shader& shader) {
  if (state.mask) {
    const uint8_t* m = state.mask->row(y) + (x - state.mask->box.left);
    clipped_.resize(n);
    for (int i = 0; i < n; i++) clipped_[i] = static_cast<uint8_t>((coverage[i] * m[i] + 127) / 255);
    coverage = clipped_.data();
  }
  uint32_t* d = target_.pixels + static_cast<size_t>(y - target_.box.top) * (target_.box.right - target_.box.left) + (x - target_.box.left);
  const uint32_t* colors = shader.solid ? nullptr : shader.row(x, y, n);
  for (int i = 0; i < n; i++) {
    const uint32_t c = coverage[i];
    if (!c) continue;
    uint32_t s = colors ? colors[i] : shader.color;
    if (state.blend == 0) {
      if (!s) continue;
      if (c != 255) s = mul(s, c);
      d[i] = (s >> 24) == 255 ? s : s + mul(d[i], 255 - (s >> 24));
    } else {
      d[i] = mix(d[i], blendPixel(state.blend, s, d[i]), c);
    }
  }
}

void SoftPainter::cover(const Mask& mask, const Paint& paint) {
  const Box box = mask.box.intersect(state.clip);
  if (box.empty()) return;
  Shader shader(paint, state.matrix);
  for (int y = box.top; y < box.bottom; y++) blend(y, box.left, box.right - box.left, mask.row(y) + (box.left - mask.box.left), shader);
}

void SoftPainter::castShadow(Mask mask) {
  if (mask.box.empty()) return;
  const float sigma = state.shadowBlur * scale_ / 2;
  if (sigma > 0) {
    mask = grow(mask, static_cast<int>(sigma * 3) + 1);
    blurMask(mask, sigma);
  }
  const int dx = static_cast<int>(std::lround(state.shadowX * scale_)), dy = static_cast<int>(std::lround(state.shadowY * scale_));
  mask.box = {mask.box.left + dx, mask.box.top + dy, mask.box.right + dx, mask.box.bottom + dy};
  cover(mask, Paint(state.shadowColor));
}

void SoftPainter::cover(std::vector<Edge> list, bool evenOdd, const Paint& paint) {
  if (state.shadowColor >> 24) {
    const int far = static_cast<int>((state.shadowBlur * 1.5f + std::fabs(state.shadowX) + std::fabs(state.shadowY)) * scale_) + 2;
    const Box& c = state.clip;
    castShadow(maskOf(list, evenOdd, {c.left - far, c.top - far, c.right + far, c.bottom + far}));
  }
  Shader shader(paint, state.matrix);
  rasterize(list, evenOdd, state.clip, [&](int y, int x, int n, const uint8_t* coverage) { blend(y, x, n, coverage, shader); });
}

void SoftPainter::fill(const float* path, size_t n, bool evenOdd, const Paint& paint) {
  if (!state.clip.empty()) cover(edges(path, n), evenOdd, paint);
}

void SoftPainter::fillRect(float x, float y, float w, float h, const Paint& paint) {
  float l, t, r, b;
  state.matrix.map(x, y, l, t);
  state.matrix.map(x + w, y + h, r, b);
  const bool whole = std::fabs(l - std::round(l)) < 0.02f && std::fabs(t - std::round(t)) < 0.02f && std::fabs(r - std::round(r)) < 0.02f && std::fabs(b - std::round(b)) < 0.02f;
  if (!whole || !state.matrix.upright() || state.shadowColor >> 24) return fill(rectPath(x, y, w, h), paint);
  const Box box = state.clip.intersect({static_cast<int>(std::lround(l)), static_cast<int>(std::lround(t)), static_cast<int>(std::lround(r)), static_cast<int>(std::lround(b))});
  if (box.empty()) return;
  const int n = box.right - box.left;
  Shader shader(paint, state.matrix);
  if (shader.solid && !state.mask && state.blend == 0 && (shader.color >> 24) == 255) {
    const int stride = target_.box.right - target_.box.left;
    for (int row = box.top; row < box.bottom; row++) std::fill_n(target_.pixels + static_cast<size_t>(row - target_.box.top) * stride + (box.left - target_.box.left), n, shader.color);
    return;
  }
  if (!shader.solid && !state.mask && state.blend == 0) { // pictures: short, for the compiler to vectorize
    const int stride = target_.box.right - target_.box.left;
    for (int row = box.top; row < box.bottom; row++) {
      uint32_t* __restrict d = target_.pixels + static_cast<size_t>(row - target_.box.top) * stride + (box.left - target_.box.left);
      const uint32_t* s = shader.row(box.left, row, n);
      for (int i = 0; i < n; i++) d[i] = s[i] + mul(d[i], 255 - (s[i] >> 24));
    }
    return;
  }
  const std::vector<uint8_t> all(n, 255);
  for (int row = box.top; row < box.bottom; row++) blend(row, box.left, n, all.data(), shader);
}

void SoftPainter::stroke(const float* path, size_t n, const Stroke& s, const Paint& paint) {
  if (!state.clip.empty() && s.width > 0) cover(strokeEdges(path, n, s), false, paint);
}

void SoftPainter::clear(float x, float y, float w, float h) {
  const int mode = state.blend;
  const uint32_t shadow = state.shadowColor;
  state.blend = 9;
  state.shadowColor = 0;
  fillRect(x, y, w, h, Paint(0));
  state.blend = mode;
  state.shadowColor = shadow;
}

void SoftPainter::picture(const BitmapRef& bitmap, float sx, float sy, float sw, float sh, float dx, float dy, float dw, float dh, float alpha, bool smooth) {
  if (!bitmap || sw <= 0 || sh <= 0) return;
  Paint paint;
  paint.kind = Paint::Picture;
  paint.picture = bitmap;
  paint.place = Matrix{dw / sw, 0, 0, dh / sh, dx - sx * dw / sw, dy - sy * dh / sh};
  paint.source = {static_cast<int>(std::floor(sx)), static_cast<int>(std::floor(sy)), static_cast<int>(std::ceil(sx + sw)), static_cast<int>(std::ceil(sy + sh))};
  paint.alpha = alpha;
  paint.smooth = smooth;
  fillRect(dx, dy, dw, dh, paint);
}

void SoftPainter::pushLayer(float alpha) {
  auto layer = std::make_unique<Layer>();
  layer->under = target_;
  layer->alpha = alpha;
  const Box box = state.clip.empty() ? Box{state.clip.left, state.clip.top, state.clip.left, state.clip.top} : state.clip;
  layer->pixels.resize(static_cast<size_t>(box.right - box.left) * (box.bottom - box.top));
  target_ = {layer->pixels.data(), box};
  layers_.push_back(std::move(layer));
}

void SoftPainter::popLayer() {
  auto layer = std::move(layers_.back());
  layers_.pop_back();
  const Target from = target_;
  target_ = layer->under;
  const uint32_t alpha = static_cast<uint32_t>(std::clamp(layer->alpha, 0.f, 1.f) * 255 + 0.5f);
  const int n = from.box.right - from.box.left, stride = target_.box.right - target_.box.left;
  for (int y = from.box.top; y < from.box.bottom; y++) {
    const uint32_t* s = from.pixels + static_cast<size_t>(y - from.box.top) * n;
    uint32_t* d = target_.pixels + static_cast<size_t>(y - target_.box.top) * stride + (from.box.left - target_.box.left);
    for (int i = 0; i < n; i++) {
      if (!s[i]) continue;
      const uint32_t p = mul(s[i], alpha);
      d[i] = p + mul(d[i], 255 - (p >> 24));
    }
  }
}

void SoftPainter::glyphs(const DWRITE_GLYPH_RUN& run, float x, float y, uint32_t argb) {
  const Paint paint = textPaint ? *textPaint : Paint(argb);
  if (textPaint && !textPaint->stops.empty()) argb = textPaint->stops[0].color; // (for the weight)
  if (!state.matrix.upright()) return fill(glyphPath(run, x, y), paint);
  Mask mask;
  if (!glyphMask(run, x, y, mask)) return;
  // as DirectWrite does it: dark text on light needs more weight than light text on dark
  const float light = (((argb >> 16) & 255) * 0.3f + ((argb >> 8) & 255) * 0.59f + (argb & 255) * 0.11f) / 255;
  const float k = 0.5f * (1 - light);
  if (k > 0.05f) {
    uint8_t table[256];
    for (int i = 0; i < 256; i++) table[i] = static_cast<uint8_t>(i * (k + 1) / (i / 255.f * k + 1) + 0.5f);
    for (uint8_t& v : mask.data) v = table[v];
  }
  if (state.shadowColor >> 24) castShadow(mask);
  cover(mask, paint);
}

BitmapRef shadowPicture(const Path& shape, float width, float height, float x, float y, float blur, uint32_t argb, float& left, float& top) {
  const int margin = static_cast<int>(std::ceil(blur * 1.5f + max(std::fabs(x), std::fabs(y)))) + 2;
  const int w = static_cast<int>(std::ceil(width)) + margin * 2, h = static_cast<int>(std::ceil(height)) + margin * 2;
  auto bitmap = std::make_shared<Bitmap>(w, h);
  SoftPainter p(bitmap->pixels.data(), w, h, 1);
  p.concat(Matrix::translate(static_cast<float>(margin), static_cast<float>(margin)));
  p.save();
  p.state.shadowBlur = blur;
  p.state.shadowX = x;
  p.state.shadowY = y;
  p.state.shadowColor = argb;
  p.fill(shape, Paint(0xff000000));
  p.restore();
  // take the shape itself away again
  p.state.blend = 1;
  p.fill(shape, Paint(0xff000000));
  left = top = static_cast<float>(-margin);
  return bitmap;
}

} // namespace lupine
