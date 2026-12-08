#include <functional>

#include "gpu.h"

#include <algorithm>
#include <cmath>

namespace lupine {

namespace {

D2D1_COLOR_F colorOf(uint32_t argb) { return D2D1::ColorF(argb & 0xffffff, static_cast<float>(argb >> 24) / 255); }
D2D1_MATRIX_3X2_F matrixOf(const Matrix& m) { return D2D1::Matrix3x2F(m.a, m.b, m.c, m.d, m.e, m.f); }
D2D1_RECT_F rectOf(const Box& b) { return D2D1::RectF(static_cast<float>(b.left), static_cast<float>(b.top), static_cast<float>(b.right), static_cast<float>(b.bottom)); }

// as rectPath makes it
bool isRect(const float* p, size_t n, D2D1_RECT_F& r) {
  if (n != 13 || p[0] != 0 || p[3] != 1 || p[6] != 1 || p[9] != 1 || p[12] != 3) return false;
  if (p[2] != p[5] || p[4] != p[7] || p[8] != p[11] || p[1] != p[10]) return false;
  r = D2D1::RectF(p[1], p[2], p[4], p[8]);
  return true;
}

void boundsOf(const float* p, size_t n, float& x, float& y, float& w, float& h) {
  float left = INFINITY, top = INFINITY, right = -INFINITY, bottom = -INFINITY;
  for (size_t i = 0; i < n;) {
    const int code = static_cast<int>(p[i++]);
    const size_t count = code == 2 ? 6 : code == 3 ? 0 : 2;
    for (size_t k = 0; k < count && i + k + 1 < n; k += 2) {
      left = std::min(left, p[i + k]);
      right = std::max(right, p[i + k]);
      top = std::min(top, p[i + k + 1]);
      bottom = std::max(bottom, p[i + k + 1]);
    }
    i += count;
  }
  x = left;
  y = top;
  w = right - left;
  h = bottom - top;
}

constexpr D2D1_PIXEL_FORMAT kFormat = {DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_PREMULTIPLIED};

} // namespace

// ---- device

std::unique_ptr<Gpu> Gpu::open(HWND window) {
  wchar_t wanted[16] = L"";
  GetEnvironmentVariableW(L"LUPINE_RENDERER", wanted, 16);
  if (!wcscmp(wanted, L"software") || GetProcAddress(GetModuleHandleW(L"ntdll.dll"), "wine_get_version")) return nullptr;
  std::unique_ptr<Gpu> gpu(new Gpu());
  return gpu->init(window) ? std::move(gpu) : nullptr;
}

bool Gpu::init(HWND window) {
  // WARP: without a graphics card, on all cores of the processor
  for (D3D_DRIVER_TYPE type : {D3D_DRIVER_TYPE_HARDWARE, D3D_DRIVER_TYPE_WARP})
    if (SUCCEEDED(D3D11CreateDevice(nullptr, type, nullptr, D3D11_CREATE_DEVICE_BGRA_SUPPORT, nullptr, 0, D3D11_SDK_VERSION, &d3d_, nullptr, nullptr))) break;
  ComPtr<IDXGIDevice> dxgi;
  ComPtr<IDXGIAdapter> adapter;
  ComPtr<IDXGIFactory2> factory;
  if (!d3d_ || FAILED(d3d_.As(&dxgi)) || FAILED(dxgi->GetAdapter(&adapter)) || FAILED(adapter->GetParent(IID_PPV_ARGS(&factory)))) return false;
  D2D1_FACTORY_OPTIONS options = {};
  if (FAILED(D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, __uuidof(ID2D1Factory1), &options, reinterpret_cast<void**>(factory_.GetAddressOf())))) return false;
  if (FAILED(factory_->CreateDevice(dxgi.Get(), &device_)) || FAILED(device_->CreateDeviceContext(D2D1_DEVICE_CONTEXT_OPTIONS_NONE, &dc_))) return false;
  dc_->SetDpi(96, 96);
  dc_->SetTextAntialiasMode(D2D1_TEXT_ANTIALIAS_MODE_GRAYSCALE);
  if (FAILED(dc_->CreateSolidColorBrush(D2D1::ColorF(0), &solid_))) return false;
  DXGI_SWAP_CHAIN_DESC1 desc = {};
  desc.Width = desc.Height = 1;
  desc.Format = DXGI_FORMAT_B8G8R8A8_UNORM;
  desc.SampleDesc.Count = 1;
  desc.BufferUsage = DXGI_USAGE_RENDER_TARGET_OUTPUT;
  desc.BufferCount = 2;
  desc.Scaling = DXGI_SCALING_NONE;
  desc.SwapEffect = DXGI_SWAP_EFFECT_FLIP_SEQUENTIAL;
  desc.AlphaMode = DXGI_ALPHA_MODE_IGNORE;
  if (FAILED(factory->CreateSwapChainForHwnd(d3d_.Get(), window, &desc, nullptr, nullptr, &chain_))) return false;
  factory->MakeWindowAssociation(window, DXGI_MWA_NO_ALT_ENTER | DXGI_MWA_NO_WINDOW_CHANGES);
  ComPtr<IDXGIDevice1> latency;
  if (SUCCEEDED(d3d_.As(&latency))) latency->SetMaximumFrameLatency(1);
  return true;
}

bool Gpu::resize(int width, int height) {
  width = std::max(1, width);
  height = std::max(1, height);
  if (width == width_ && height == height_) return true;
  dc_->SetTarget(nullptr);
  shown_.Reset();
  back_.Reset();
  if (FAILED(chain_->ResizeBuffers(0, static_cast<UINT>(width), static_cast<UINT>(height), DXGI_FORMAT_UNKNOWN, 0))) return false;
  ComPtr<IDXGISurface> surface;
  const auto target = D2D1::BitmapProperties1(D2D1_BITMAP_OPTIONS_TARGET | D2D1_BITMAP_OPTIONS_CANNOT_DRAW, D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_IGNORE), 96, 96);
  const auto back = D2D1::BitmapProperties1(D2D1_BITMAP_OPTIONS_TARGET, D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_IGNORE), 96, 96);
  if (FAILED(chain_->GetBuffer(0, IID_PPV_ARGS(&surface))) || FAILED(dc_->CreateBitmapFromDxgiSurface(surface.Get(), &target, &shown_))) return false;
  if (FAILED(dc_->CreateBitmap(D2D1::SizeU(static_cast<UINT32>(width), static_cast<UINT32>(height)), nullptr, 0, &back, &back_))) return false;
  width_ = width;
  height_ = height;
  return true;
}

bool Gpu::frame(const RECT& dirty, const std::function<void(Painter&)>& draw) {
  if (!back_) return false;
  const Box box = Box{static_cast<int>(dirty.left), static_cast<int>(dirty.top), static_cast<int>(dirty.right), static_cast<int>(dirty.bottom)}.intersect({0, 0, width_, height_});
  if (!box.empty()) {
    dc_->SetTarget(back_.Get());
    dc_->BeginDraw();
    dc_->SetTransform(D2D1::Matrix3x2F::Identity());
    dc_->PushAxisAlignedClip(rectOf(box), D2D1_ANTIALIAS_MODE_ALIASED);
    {
      GpuPainter painter(*this, box);
      draw(painter);
    }
    dc_->PopAxisAlignedClip();
    const HRESULT result = dc_->EndDraw();
    dc_->SetTarget(nullptr);
    if (FAILED(result)) return false;
  }
  if (FAILED(shown_->CopyFromBitmap(nullptr, back_.Get(), nullptr))) return false;
  const DXGI_PRESENT_PARAMETERS all = {};
  if (FAILED(chain_->Present1(0, 0, &all))) return false;
  if (++frames_ % 64 == 0)
    for (auto it = uploads_.begin(); it != uploads_.end();) it = it->second.source.expired() ? uploads_.erase(it) : std::next(it);
  return true;
}

bool Gpu::surface(ComPtr<IUnknown>& bitmap, int width, int height, const std::function<void(Painter&)>& draw) {
  ComPtr<ID2D1Bitmap1> target;
  if (bitmap) bitmap.As(&target);
  const D2D1_SIZE_U size = D2D1::SizeU(static_cast<UINT32>(width), static_cast<UINT32>(height));
  if (!target || target->GetPixelSize().width != size.width || target->GetPixelSize().height != size.height) {
    target.Reset();
    const auto properties = D2D1::BitmapProperties1(D2D1_BITMAP_OPTIONS_TARGET, kFormat, 96, 96);
    if (FAILED(dc_->CreateBitmap(size, nullptr, 0, &properties, &target))) return false;
    bitmap = target;
  }
  dc_->SetTarget(target.Get());
  dc_->BeginDraw();
  dc_->SetTransform(D2D1::Matrix3x2F::Identity());
  dc_->Clear(D2D1::ColorF(0, 0));
  {
    GpuPainter painter(*this, {0, 0, width, height});
    draw(painter);
  }
  const HRESULT result = dc_->EndDraw();
  dc_->SetTarget(nullptr);
  return SUCCEEDED(result);
}

ID2D1Bitmap1* Gpu::upload(const BitmapRef& bitmap) {
  Upload& u = uploads_[bitmap.get()];
  const auto source = u.source.lock();
  const UINT32 pitch = static_cast<UINT32>(bitmap->width) * 4;
  if (source == bitmap && u.bitmap) {
    if (u.version != bitmap->version) u.bitmap->CopyFromMemory(nullptr, bitmap->pixels.data(), pitch);
  } else {
    u.source = bitmap;
    u.bitmap.Reset();
    const auto properties = D2D1::BitmapProperties1(D2D1_BITMAP_OPTIONS_NONE, kFormat, 96, 96);
    dc_->CreateBitmap(D2D1::SizeU(static_cast<UINT32>(bitmap->width), static_cast<UINT32>(bitmap->height)), bitmap->pixels.data(), pitch, &properties, &u.bitmap);
  }
  u.version = bitmap->version;
  return u.bitmap.Get();
}

// ---- painter

void GpuPainter::save() {
  Painter::save();
  depths_.push_back(clips_.size());
}

void GpuPainter::restore() {
  if (stack_.empty()) return;
  popTo(depths_.back());
  depths_.pop_back();
  Painter::restore();
}

void GpuPainter::popOne() {
  if (clips_.back() == 'r') dc_->PopAxisAlignedClip();
  else dc_->PopLayer();
  clips_.pop_back();
}

void GpuPainter::popTo(size_t n) {
  while (clips_.size() > n) popOne();
}

void GpuPainter::transform() { dc_->SetTransform(matrixOf(state.matrix)); }

ID2D1Brush* GpuPainter::solid(uint32_t argb) {
  gpu_.solid_->SetColor(colorOf(argb));
  return gpu_.solid_.Get();
}

ComPtr<ID2D1PathGeometry> GpuPainter::geometry(const float* p, size_t n, bool evenOdd, bool filled) {
  ComPtr<ID2D1PathGeometry> path;
  ComPtr<ID2D1GeometrySink> sink;
  if (FAILED(gpu_.factory_->CreatePathGeometry(&path)) || FAILED(path->Open(&sink))) return nullptr;
  sink->SetFillMode(evenOdd ? D2D1_FILL_MODE_ALTERNATE : D2D1_FILL_MODE_WINDING);
  bool open = false;
  D2D1_POINT_2F first = {};
  const auto begin = [&](D2D1_POINT_2F at) {
    sink->BeginFigure(at, filled ? D2D1_FIGURE_BEGIN_FILLED : D2D1_FIGURE_BEGIN_HOLLOW);
    open = true;
    first = at;
  };
  for (size_t i = 0; i < n;) {
    const int code = static_cast<int>(p[i++]);
    if (code == 0) {
      if (open) sink->EndFigure(D2D1_FIGURE_END_OPEN);
      begin(D2D1::Point2F(p[i], p[i + 1]));
      i += 2;
    } else if (code == 1) {
      const auto at = D2D1::Point2F(p[i], p[i + 1]);
      if (open) sink->AddLine(at);
      else begin(at);
      i += 2;
    } else if (code == 2) {
      if (!open) begin(D2D1::Point2F(p[i], p[i + 1]));
      sink->AddBezier(D2D1::BezierSegment(D2D1::Point2F(p[i], p[i + 1]), D2D1::Point2F(p[i + 2], p[i + 3]), D2D1::Point2F(p[i + 4], p[i + 5])));
      i += 6;
    } else {
      const auto at = first;
      if (open) sink->EndFigure(D2D1_FIGURE_END_CLOSED);
      open = false;
      // what follows without a move goes on from there
      if (i < n && p[i] != 0 && p[i] != 3) begin(at);
    }
  }
  if (open) sink->EndFigure(D2D1_FIGURE_END_OPEN);
  return SUCCEEDED(sink->Close()) ? path : nullptr;
}

ComPtr<ID2D1Brush> GpuPainter::brush(const Paint& paint) {
  if (paint.kind == Paint::Solid) return solid(paint.color);
  if (paint.kind == Paint::Picture) {
    ComPtr<ID2D1BitmapBrush1> brush;
    ID2D1Bitmap1* bitmap = paint.picture ? gpu_.upload(paint.picture) : nullptr;
    if (bitmap)
      dc_->CreateBitmapBrush(bitmap, D2D1::BitmapBrushProperties1(D2D1_EXTEND_MODE_CLAMP, D2D1_EXTEND_MODE_CLAMP, !paint.smooth ? D2D1_INTERPOLATION_MODE_NEAREST_NEIGHBOR : (state.matrix * paint.place).scale() < 0.6f ? D2D1_INTERPOLATION_MODE_HIGH_QUALITY_CUBIC : D2D1_INTERPOLATION_MODE_LINEAR),
                             D2D1::BrushProperties(paint.alpha, matrixOf(paint.place)), &brush);
    return brush;
  }
  const float* g = paint.geometry;
  const bool radial = paint.kind == Paint::Radial;
  // the circles have one center (see can): the stops begin at the inner one
  const float inner = radial && g[5] > 0 ? g[4] / g[5] : 0;
  std::vector<D2D1_GRADIENT_STOP> stops;
  for (const auto& s : paint.stops) stops.push_back({std::clamp(inner + s.offset * (1 - inner), 0.f, 1.f), colorOf(s.color)});
  ComPtr<ID2D1GradientStopCollection1> collection;
  if (stops.empty() || FAILED(dc_->CreateGradientStopCollection(stops.data(), static_cast<UINT32>(stops.size()), D2D1_COLOR_SPACE_SRGB, D2D1_COLOR_SPACE_SRGB, D2D1_BUFFER_PRECISION_8BPC_UNORM, D2D1_EXTEND_MODE_CLAMP, D2D1_COLOR_INTERPOLATION_MODE_PREMULTIPLIED, &collection)))
    return solid(0);
  if (radial) {
    ComPtr<ID2D1RadialGradientBrush> brush;
    dc_->CreateRadialGradientBrush(D2D1::RadialGradientBrushProperties(D2D1::Point2F(g[2], g[3]), D2D1::Point2F(0, 0), g[5], g[5]), collection.Get(), &brush);
    return brush;
  }
  ComPtr<ID2D1LinearGradientBrush> brush;
  dc_->CreateLinearGradientBrush(D2D1::LinearGradientBrushProperties(D2D1::Point2F(g[0], g[1]), D2D1::Point2F(g[2], g[3])), collection.Get(), &brush);
  return brush;
}

void GpuPainter::clip(const float* path, size_t n, bool evenOdd) {
  float x, y, w, h;
  boundsOf(path, n, x, y, w, h);
  if (!(w >= 0 && h >= 0)) x = y = w = h = 0;
  state.clip = state.clip.intersect(outline(x, y, w, h));
  D2D1_RECT_F r;
  if (isRect(path, n, r) && state.matrix.b == 0 && state.matrix.c == 0) {
    transform();
    dc_->PushAxisAlignedClip(r, D2D1_ANTIALIAS_MODE_PER_PRIMITIVE);
    clips_.push_back('r');
    return;
  }
  auto shape = geometry(path, n, evenOdd, true);
  dc_->SetTransform(D2D1::Matrix3x2F::Identity());
  dc_->PushLayer(D2D1::LayerParameters1(rectOf(state.clip), shape.Get(), D2D1_ANTIALIAS_MODE_PER_PRIMITIVE, matrixOf(state.matrix)), nullptr);
  clips_.push_back('s');
}

void GpuPainter::fill(const float* path, size_t n, bool evenOdd, const Paint& paint) {
  transform();
  D2D1_RECT_F r;
  const bool rect = isRect(path, n, r);
  if (paint.kind == Paint::Picture && paint.tinted) {
    ID2D1Bitmap1* bitmap = paint.picture ? gpu_.upload(paint.picture) : nullptr;
    if (!bitmap) return;
    save();
    clip(path, n, evenOdd);
    transform();
    const D2D1_SIZE_F size = bitmap->GetSize();
    const auto to = D2D1::RectF(paint.place.e, paint.place.f, paint.place.e + size.width * paint.place.a, paint.place.f + size.height * paint.place.d);
    dc_->SetAntialiasMode(D2D1_ANTIALIAS_MODE_ALIASED);
    dc_->FillOpacityMask(bitmap, solid(paint.color), &to, nullptr);
    dc_->SetAntialiasMode(D2D1_ANTIALIAS_MODE_PER_PRIMITIVE);
    restore();
    return;
  }
  auto b = brush(paint);
  if (!b) return;
  if (rect) return dc_->FillRectangle(r, b.Get());
  if (auto shape = geometry(path, n, evenOdd, true)) dc_->FillGeometry(shape.Get(), b.Get());
}

void GpuPainter::fillRect(float x, float y, float w, float h, const Paint& paint) {
  transform();
  if (auto b = brush(paint)) dc_->FillRectangle(D2D1::RectF(x, y, x + w, y + h), b.Get());
}

void GpuPainter::fillRound(float x, float y, float w, float h, float radius, const Paint& paint) {
  transform();
  radius = std::min({radius, w / 2, h / 2});
  if (auto b = brush(paint)) dc_->FillRoundedRectangle(D2D1::RoundedRect(D2D1::RectF(x, y, x + w, y + h), radius, radius), b.Get());
}

void GpuPainter::stroke(const float* path, size_t n, const Stroke& s, const Paint& paint) {
  if (s.width <= 0) return;
  auto shape = geometry(path, n, false, false);
  auto b = brush(paint);
  if (!shape || !b) return;
  const auto cap = s.cap == 1 ? D2D1_CAP_STYLE_ROUND : s.cap == 2 ? D2D1_CAP_STYLE_SQUARE : D2D1_CAP_STYLE_FLAT;
  const auto join = s.join == 1 ? D2D1_LINE_JOIN_ROUND : s.join == 2 ? D2D1_LINE_JOIN_BEVEL : D2D1_LINE_JOIN_MITER_OR_BEVEL;
  std::vector<float> dash;
  for (float d : s.dash) dash.push_back(d / s.width); // in widths
  if (dash.size() % 2) dash.insert(dash.end(), dash.begin(), dash.end());
  ComPtr<ID2D1StrokeStyle> style;
  gpu_.factory_->CreateStrokeStyle(D2D1::StrokeStyleProperties(cap, cap, cap, join, std::max(1.f, s.miter), dash.empty() ? D2D1_DASH_STYLE_SOLID : D2D1_DASH_STYLE_CUSTOM, 0), dash.data(), static_cast<UINT32>(dash.size()), &style);
  transform();
  dc_->DrawGeometry(shape.Get(), b.Get(), s.width, style.Get());
}

void GpuPainter::clear(float x, float y, float w, float h) {
  transform();
  dc_->PushAxisAlignedClip(D2D1::RectF(x, y, x + w, y + h), D2D1_ANTIALIAS_MODE_PER_PRIMITIVE);
  dc_->Clear(D2D1::ColorF(0, 0));
  dc_->PopAxisAlignedClip();
}

void GpuPainter::picture(const BitmapRef& bitmap, float sx, float sy, float sw, float sh, float dx, float dy, float dw, float dh, float alpha, bool smooth) {
  ID2D1Bitmap1* source = bitmap ? gpu_.upload(bitmap) : nullptr;
  if (!source || sw == 0 || sh == 0) return;
  transform();
  const float k = std::min(std::fabs(dw / sw), std::fabs(dh / sh)) * state.matrix.scale();
  const auto mode = !smooth ? D2D1_INTERPOLATION_MODE_NEAREST_NEIGHBOR : k < 0.6f ? D2D1_INTERPOLATION_MODE_HIGH_QUALITY_CUBIC : D2D1_INTERPOLATION_MODE_LINEAR;
  dc_->DrawBitmap(source, D2D1::RectF(dx, dy, dx + dw, dy + dh), alpha, mode, D2D1::RectF(sx, sy, sx + sw, sy + sh));
}

void GpuPainter::surface(IUnknown* bitmap, float w, float h) {
  ComPtr<ID2D1Bitmap1> source;
  if (!bitmap || FAILED(bitmap->QueryInterface(IID_PPV_ARGS(&source)))) return;
  transform();
  dc_->DrawBitmap(source.Get(), D2D1::RectF(0, 0, w, h), 1, D2D1_INTERPOLATION_MODE_LINEAR);
}

void GpuPainter::glyphs(const DWRITE_GLYPH_RUN& run, float x, float y, uint32_t argb) {
  transform();
  if (textPaint) {
    // a gradient over the text box
    if (ComPtr<ID2D1Brush> b = brush(*textPaint)) return dc_->DrawGlyphRun(D2D1::Point2F(x, y), &run, b.Get(), DWRITE_MEASURING_MODE_NATURAL);
  }
  dc_->DrawGlyphRun(D2D1::Point2F(x, y), &run, solid(argb), DWRITE_MEASURING_MODE_NATURAL);
}

void GpuPainter::strokeGlyphs(const DWRITE_GLYPH_RUN& run, float x, float y, float width, uint32_t argb) {
  Stroke s;
  s.width = width;
  stroke(glyphPath(run, x, y), s, Paint(argb));
}

void GpuPainter::pushLayer(float alpha) {
  dc_->SetTransform(D2D1::Matrix3x2F::Identity());
  dc_->PushLayer(D2D1::LayerParameters1(rectOf(state.clip), nullptr, D2D1_ANTIALIAS_MODE_PER_PRIMITIVE, D2D1::Matrix3x2F::Identity(), alpha), nullptr);
  clips_.push_back('o');
}

void GpuPainter::popLayer() {
  while (!clips_.empty()) {
    const bool found = clips_.back() == 'o';
    popOne();
    if (found) break;
  }
}

bool GpuPainter::can(const float* p, size_t n) {
  for (const float* end = p + n; p < end;) {
    switch (static_cast<int>(*p++)) {
      case 1:
      case 2: break;
      case 3: p += 6; break;
      case 4: p += 2 + static_cast<size_t>(p[1]); break;
      case 10: p += 4 + static_cast<size_t>(p[3]); break;
      case 11: {
        const size_t dashes = static_cast<size_t>(p[6]);
        p += 8 + dashes + static_cast<size_t>(p[7 + dashes]);
        break;
      }
      case 12: {
        if (p[0] != 0 && (p[1] != p[3] || p[2] != p[4])) return false; // two centers
        const size_t stops = static_cast<size_t>(p[7]);
        p += 8 + stops * 3;
        p += 2 + static_cast<size_t>(p[1]);
        break;
      }
      case 13: {
        if (p[0] != 0 && (p[1] != p[3] || p[2] != p[4])) return false; // two centers
        p += 8 + static_cast<size_t>(p[7]) * 3;
        const size_t dashes = static_cast<size_t>(p[4]);
        p += 6 + dashes + static_cast<size_t>(p[5 + dashes]);
        break;
      }
      case 20:
      case 21: p += 12; break;
      case 30: p += 11; break;
      case 41:
        if ((p[0] > 0 || p[1] != 0 || p[2] != 0) && p[4] > 0) return false; // shadows
        p += 5;
        break;
      case 42:
        if (p[0] != 0) return false; // blending
        p += 1;
        break;
      case 50: p += 4; break;
      default: return false;
    }
  }
  return true;
}

} // namespace lupine
