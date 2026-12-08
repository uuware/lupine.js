#pragma once
// What everything is drawn with: SoftPainter (painter.cpp) rasterizes into a 32 bit bitmap (premultiplied BGRA) without a
// graphics card, GpuPainter (gpu.cpp) uses Direct2D. Glyphs come from DirectWrite.
#include <cmath>
#include <cstdint>
#include <memory>
#include <vector>

struct DWRITE_GLYPH_RUN;
struct IUnknown;

namespace lupine {

struct Matrix {
  float a = 1, b = 0, c = 0, d = 1, e = 0, f = 0;
  // o comes first
  Matrix operator*(const Matrix& o) const {
    return {a * o.a + c * o.b, b * o.a + d * o.b, a * o.c + c * o.d, b * o.c + d * o.d, a * o.e + c * o.f + e, b * o.e + d * o.f + f};
  }
  void map(float x, float y, float& outX, float& outY) const {
    outX = a * x + c * y + e;
    outY = b * x + d * y + f;
  }
  Matrix inverse() const;
  float scale() const { return std::sqrt(std::fabs(a * d - b * c)); }
  bool upright() const { return b == 0 && c == 0 && a > 0 && d > 0; }
  static Matrix translate(float x, float y) { return {1, 0, 0, 1, x, y}; }
};

struct Box {
  int left = 0, top = 0, right = 0, bottom = 0;
  bool empty() const { return left >= right || top >= bottom; }
  Box intersect(const Box& o) const;
};

struct Bitmap {
  Bitmap(int width, int height) : width(width), height(height), pixels(static_cast<size_t>(width) * height) {}
  int width, height;
  std::vector<uint32_t> pixels;
  // for drawing it smaller
  std::shared_ptr<Bitmap> half;
  // counts the changes of its pixels
  uint32_t version = 0;
};
using BitmapRef = std::shared_ptr<Bitmap>;

// segments as in src/canvas.ts: 0 move x y, 1 line x y, 2 curve (6 numbers), 3 close
using Path = std::vector<float>;
Path rectPath(float x, float y, float w, float h);
// top left, top right, bottom right, bottom left
Path roundPath(float x, float y, float w, float h, const float radii[4]);
Path roundPath(float x, float y, float w, float h, float radius);

struct Paint {
  Paint(uint32_t argb = 0xff000000) : color(argb) {}
  enum Kind { Solid, Linear, Radial, Picture } kind = Solid;
  uint32_t color; // ARGB
  // gradients: x0 y0 x1 y1 r0 r1
  float geometry[6] = {};
  struct Stop {
    float offset;
    uint32_t color;
  };
  std::vector<Stop> stops;
  // pictures: from their pixels to the user space; only pixels inside of source are used
  BitmapRef picture;
  Matrix place;
  Box source;
  float alpha = 1;
  bool smooth = true;
  bool tinted = false; // color, in the shape of the picture
};

struct Stroke {
  float width = 1;
  int cap = 0, join = 0; // butt round square, miter round bevel
  float miter = 10;
  std::vector<float> dash;
};

struct Mask {
  Box box;
  std::vector<uint8_t> data;
  const uint8_t* row(int y) const { return data.data() + static_cast<size_t>(y - box.top) * (box.right - box.left); }
};

class Painter {
 public:
  virtual ~Painter() = default;

  struct State {
    Matrix matrix;
    Box clip;
    std::shared_ptr<Mask> mask;
    float shadowBlur = 0, shadowX = 0, shadowY = 0;
    uint32_t shadowColor = 0;
    int blend = 0; // see blends in src/canvas.ts
  };
  State state;
  // glyphs in this instead of their color (textGradient); the paint's geometry is in the user space
  const Paint* textPaint = nullptr;

  virtual void save() { stack_.push_back(state); }
  virtual void restore();
  size_t depth() const { return stack_.size(); }
  void concat(const Matrix& m) { state.matrix = state.matrix * m; }
  virtual void clip(const float* path, size_t n, bool evenOdd) = 0;
  void clip(const Path& p) { clip(p.data(), p.size(), false); }
  // false: nothing of this rectangle can be seen
  bool visible(float x, float y, float w, float h) const;
  // nothing outside of it will be drawn (and it doesn't have to be cut off exactly)
  void limit(float x, float y, float w, float h);

  virtual void fill(const float* path, size_t n, bool evenOdd, const Paint& paint) = 0;
  void fill(const Path& p, const Paint& paint) { fill(p.data(), p.size(), false, paint); }
  virtual void fillRect(float x, float y, float w, float h, const Paint& paint) = 0;
  // the radius is the same for all corners
  virtual void fillRound(float x, float y, float w, float h, float radius, const Paint& paint) { fill(roundPath(x, y, w, h, radius), paint); }
  virtual void stroke(const float* path, size_t n, const Stroke& stroke, const Paint& paint) = 0;
  void stroke(const Path& p, const Stroke& s, const Paint& paint) { stroke(p.data(), p.size(), s, paint); }
  virtual void clear(float x, float y, float w, float h) = 0;
  // src in pixels of the picture
  virtual void picture(const BitmapRef& bitmap, float sx, float sy, float sw, float sh, float dx, float dy, float dw, float dh, float alpha, bool smooth) = 0;
  // a picture of the graphics card
  virtual void surface(IUnknown* bitmap, float w, float h) {}
  virtual void glyphs(const DWRITE_GLYPH_RUN& run, float x, float y, uint32_t argb) = 0;
  virtual void strokeGlyphs(const DWRITE_GLYPH_RUN& run, float x, float y, float width, uint32_t argb) = 0;

  // what is drawn until popLayer is put down at once, faded
  virtual void pushLayer(float alpha) = 0;
  virtual void popLayer() = 0;

  static Path glyphPath(const DWRITE_GLYPH_RUN& run, float x, float y);

 protected:
  // pixels
  Box outline(float x, float y, float w, float h) const;
  std::vector<State> stack_;
};

class SoftPainter : public Painter {
 public:
  // scale: pixels per unit, for what doesn't follow the matrix (shadows)
  SoftPainter(uint32_t* pixels, int width, int height, float scale);
  using Painter::clip;
  using Painter::fill;
  using Painter::stroke;

  void clip(const float* path, size_t n, bool evenOdd) override;
  void fill(const float* path, size_t n, bool evenOdd, const Paint& paint) override;
  void fillRect(float x, float y, float w, float h, const Paint& paint) override;
  void stroke(const float* path, size_t n, const Stroke& stroke, const Paint& paint) override;
  void clear(float x, float y, float w, float h) override;
  void picture(const BitmapRef& bitmap, float sx, float sy, float sw, float sh, float dx, float dy, float dw, float dh, float alpha, bool smooth) override;
  void glyphs(const DWRITE_GLYPH_RUN& run, float x, float y, uint32_t argb) override;
  void strokeGlyphs(const DWRITE_GLYPH_RUN& run, float x, float y, float width, uint32_t argb) override;
  void pushLayer(float alpha) override;
  void popLayer() override;

 private:
  struct Target {
    uint32_t* pixels;
    Box box;
  };
  struct Layer {
    Target under;
    std::vector<uint32_t> pixels;
    float alpha;
  };
  struct Edge;
  class Shader;
  std::vector<Edge> edges(const float* path, size_t n) const;
  std::vector<Edge> strokeEdges(const float* path, size_t n, const Stroke& stroke) const;
  void cover(std::vector<Edge> edges, bool evenOdd, const Paint& paint);
  void cover(const Mask& mask, const Paint& paint);
  void castShadow(Mask mask);
  void blend(int y, int x, int n, const uint8_t* coverage, Shader& shader);
  bool glyphMask(const DWRITE_GLYPH_RUN& run, float x, float y, Mask& mask) const;

  Target target_;
  float scale_;
  std::vector<std::unique_ptr<Layer>> layers_;
  std::vector<uint8_t> clipped_;
};

// the shadow that a shape throws around itself, without the part under it; offset: where its pixel 0, 0 is
BitmapRef shadowPicture(const Path& shape, float width, float height, float x, float y, float blur, uint32_t argb, float& left, float& top);

} // namespace lupine
