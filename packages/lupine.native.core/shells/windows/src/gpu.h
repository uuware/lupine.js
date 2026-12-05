#pragma once
// The graphics card: Direct2D on Direct3D 11. Not there in Wine; then SoftPainter draws everything.
#include <d2d1_1.h>
#include <d3d11.h>
#include <dxgi1_2.h>

#include <functional>
#include <unordered_map>

#include "text.h"

namespace lupine {

class Gpu {
 public:
  // null: it has to go without
  static std::unique_ptr<Gpu> open(HWND window);

  bool resize(int width, int height);
  // Draws what has changed, and shows it. false: the device is lost, all has to be made again
  bool frame(const RECT& dirty, const std::function<void(Painter&)>& draw);
  // Draws into a picture of its own (a canvas)
  bool surface(ComPtr<IUnknown>& bitmap, int width, int height, const std::function<void(Painter&)>& draw);

 private:
  friend class GpuPainter;
  bool init(HWND window);
  ID2D1Bitmap1* upload(const BitmapRef& bitmap);

  struct Upload {
    std::weak_ptr<Bitmap> source;
    uint32_t version;
    ComPtr<ID2D1Bitmap1> bitmap;
  };
  ComPtr<ID3D11Device> d3d_;
  ComPtr<ID2D1Factory1> factory_;
  ComPtr<ID2D1Device> device_;
  ComPtr<ID2D1DeviceContext> dc_;
  ComPtr<IDXGISwapChain1> chain_;
  // what is on the screen, and the buffer of the swap chain
  ComPtr<ID2D1Bitmap1> back_, shown_;
  ComPtr<ID2D1SolidColorBrush> solid_;
  std::unordered_map<Bitmap*, Upload> uploads_;
  int frames_ = 0, width_ = 0, height_ = 0;
};

class GpuPainter : public Painter {
 public:
  GpuPainter(Gpu& gpu, const Box& clip) : gpu_(gpu), dc_(gpu.dc_.Get()) { state.clip = clip; }
  ~GpuPainter() override { popTo(0); }
  using Painter::clip;
  using Painter::fill;
  using Painter::stroke;

  void save() override;
  void restore() override;
  void clip(const float* path, size_t n, bool evenOdd) override;
  void fill(const float* path, size_t n, bool evenOdd, const Paint& paint) override;
  void fillRect(float x, float y, float w, float h, const Paint& paint) override;
  void fillRound(float x, float y, float w, float h, float radius, const Paint& paint) override;
  void stroke(const float* path, size_t n, const Stroke& stroke, const Paint& paint) override;
  void clear(float x, float y, float w, float h) override;
  void picture(const BitmapRef& bitmap, float sx, float sy, float sw, float sh, float dx, float dy, float dw, float dh, float alpha, bool smooth) override;
  void glyphs(const DWRITE_GLYPH_RUN& run, float x, float y, uint32_t argb) override;
  void strokeGlyphs(const DWRITE_GLYPH_RUN& run, float x, float y, float width, uint32_t argb) override;
  void pushLayer(float alpha) override;
  void popLayer() override;
  void surface(IUnknown* bitmap, float w, float h) override;

  // what it can draw as the other one does
  static bool can(const float* commands, size_t n);

 private:
  void popTo(size_t n);
  void popOne();
  void transform();
  ComPtr<ID2D1PathGeometry> geometry(const float* path, size_t n, bool evenOdd, bool filled);
  ComPtr<ID2D1Brush> brush(const Paint& paint);
  ID2D1Brush* solid(uint32_t argb);

  Gpu& gpu_;
  ID2D1DeviceContext* dc_;
  std::vector<char> clips_; // rectangle, shape, opacity
  std::vector<size_t> depths_;
};

} // namespace lupine
