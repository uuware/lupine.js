#include "drawing.h"

#include <objbase.h>
#include <wincodec.h>
#if LUPINE_WEBP
#include <webp/decode.h>
#endif

#include <algorithm>
#include <stdexcept>
#include <thread>

namespace lupine {
namespace {

ComPtr<IWICImagingFactory> wic() {
  ComPtr<IWICImagingFactory> factory;
  CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&factory));
  return factory;
}

// the orientation that a camera has noted in the file
WICBitmapTransformOptions orientation(IWICBitmapFrameDecode* frame) {
  ComPtr<IWICMetadataQueryReader> reader;
  if (FAILED(frame->GetMetadataQueryReader(&reader))) return WICBitmapTransformRotate0;
  PROPVARIANT v;
  PropVariantInit(&v);
  int n = 1;
  for (const wchar_t* name : {L"/app1/ifd/{ushort=274}", L"/ifd/{ushort=274}"})
    if (SUCCEEDED(reader->GetMetadataByName(name, &v)) && v.vt == VT_UI2) {
      n = v.uiVal;
      break;
    }
  PropVariantClear(&v);
  static const int options[] = {0, 0, WICBitmapTransformFlipHorizontal, WICBitmapTransformRotate180, WICBitmapTransformFlipVertical, WICBitmapTransformRotate90 | WICBitmapTransformFlipHorizontal, WICBitmapTransformRotate90,
                                WICBitmapTransformRotate270 | WICBitmapTransformFlipHorizontal, WICBitmapTransformRotate270};
  return static_cast<WICBitmapTransformOptions>(n >= 1 && n <= 8 ? options[n] : 0);
}

// WebP; null: it isn't
ComPtr<IWICBitmapSource> decodeWebp([[maybe_unused]] IWICImagingFactory* factory, [[maybe_unused]] const std::vector<uint8_t>& data) {
  ComPtr<IWICBitmap> bitmap;
#if LUPINE_WEBP
  int w = 0, h = 0;
  if (!WebPGetInfo(data.data(), data.size(), &w, &h)) return nullptr;
  if (FAILED(factory->CreateBitmap(w, h, GUID_WICPixelFormat32bppPBGRA, WICBitmapCacheOnLoad, &bitmap))) return nullptr;
  const WICRect all = {0, 0, w, h};
  ComPtr<IWICBitmapLock> lock;
  UINT stride = 0, size = 0;
  BYTE* pixels = nullptr;
  WebPDecoderConfig config;
  if (FAILED(bitmap->Lock(&all, WICBitmapLockWrite, &lock)) || FAILED(lock->GetStride(&stride)) || FAILED(lock->GetDataPointer(&size, &pixels)) || !WebPInitDecoderConfig(&config)) return nullptr;
  config.output.colorspace = MODE_bgrA; // premultiplied
  config.output.is_external_memory = 1;
  config.output.u.RGBA = {pixels, static_cast<int>(stride), size};
  config.options.use_threads = 1;
  if (WebPDecode(data.data(), data.size(), &config) != VP8_STATUS_OK) return nullptr;
#endif
  return bitmap;
}

} // namespace

BitmapRef decodeImage(const std::vector<uint8_t>& data, int limit) {
  auto factory = wic();
  ComPtr<IWICStream> stream;
  ComPtr<IWICBitmapDecoder> decoder;
  ComPtr<IWICBitmapFrameDecode> frame;
  if (!factory || data.empty()) return nullptr;
  ComPtr<IWICBitmapSource> source = decodeWebp(factory.Get(), data);
  if (!source) {
    if (FAILED(factory->CreateStream(&stream)) || FAILED(stream->InitializeFromMemory(const_cast<BYTE*>(data.data()), static_cast<DWORD>(data.size()))) ||
        FAILED(factory->CreateDecoderFromStream(stream.Get(), nullptr, WICDecodeMetadataCacheOnDemand, &decoder)) || FAILED(decoder->GetFrame(0, &frame)))
      return nullptr;
    source = frame;
  }
  UINT w = 0, h = 0;
  source->GetSize(&w, &h);
  if (const UINT largest = std::max(w, h), most = static_cast<UINT>(limit); most && largest > most) {
    ComPtr<IWICBitmapScaler> scaler;
    factory->CreateBitmapScaler(&scaler);
    if (SUCCEEDED(scaler->Initialize(source.Get(), std::max(1u, static_cast<UINT>(w * 1ull * most / largest)), std::max(1u, static_cast<UINT>(h * 1ull * most / largest)), WICBitmapInterpolationModeFant))) source = scaler;
  }
  ComPtr<IWICFormatConverter> converter;
  factory->CreateFormatConverter(&converter);
  if (FAILED(converter->Initialize(source.Get(), GUID_WICPixelFormat32bppPBGRA, WICBitmapDitherTypeNone, nullptr, 0, WICBitmapPaletteTypeCustom))) return nullptr;
  source = converter;
  if (const auto turn = frame ? orientation(frame.Get()) : WICBitmapTransformRotate0) {
    // a rotation reads its source in odd ways: give it the pixels
    ComPtr<IWICBitmap> cached;
    ComPtr<IWICBitmapFlipRotator> rotator;
    factory->CreateBitmapFromSource(source.Get(), WICBitmapCacheOnLoad, &cached);
    factory->CreateBitmapFlipRotator(&rotator);
    if (cached && SUCCEEDED(rotator->Initialize(cached.Get(), turn))) source = rotator;
  }
  if (FAILED(source->GetSize(&w, &h)) || !w || !h) return nullptr;
  auto bitmap = std::make_shared<Bitmap>(static_cast<int>(w), static_cast<int>(h));
  if (FAILED(source->CopyPixels(nullptr, w * 4, w * h * 4, reinterpret_cast<BYTE*>(bitmap->pixels.data())))) return nullptr;
  return bitmap;
}

std::vector<uint8_t> encodePng(const Bitmap& bitmap) {
  std::vector<uint8_t> out;
  auto factory = wic();
  ComPtr<IStream> stream;
  if (!factory || FAILED(CreateStreamOnHGlobal(nullptr, TRUE, &stream))) return out;
  // PNG isn't premultiplied
  std::vector<uint32_t> pixels = bitmap.pixels;
  for (uint32_t& p : pixels) {
    const uint32_t a = p >> 24;
    if (a == 0 || a == 255) continue;
    const auto up = [&](int shift) { return std::min(255u, (((p >> shift) & 255) * 255 + a / 2) / a) << shift; };
    p = a << 24 | up(16) | up(8) | up(0);
  }
  ComPtr<IWICBitmap> source;
  ComPtr<IWICBitmapEncoder> encoder;
  ComPtr<IWICBitmapFrameEncode> frame;
  ComPtr<IPropertyBag2> options;
  if (FAILED(factory->CreateBitmapFromMemory(bitmap.width, bitmap.height, GUID_WICPixelFormat32bppBGRA, bitmap.width * 4, static_cast<UINT>(pixels.size() * 4), reinterpret_cast<BYTE*>(pixels.data()), &source)) ||
      FAILED(factory->CreateEncoder(GUID_ContainerFormatPng, nullptr, &encoder)) || FAILED(encoder->Initialize(stream.Get(), WICBitmapEncoderNoCache)) || FAILED(encoder->CreateNewFrame(&frame, &options)) ||
      FAILED(frame->Initialize(options.Get())) || FAILED(frame->WriteSource(source.Get(), nullptr)) || FAILED(frame->Commit()) || FAILED(encoder->Commit()))
    return out;
  HGLOBAL memory;
  STATSTG stat = {};
  if (SUCCEEDED(GetHGlobalFromStream(stream.Get(), &memory)) && SUCCEEDED(stream->Stat(&stat, STATFLAG_NONAME))) {
    const auto* p = static_cast<const uint8_t*>(GlobalLock(memory));
    out.assign(p, p + stat.cbSize.QuadPart);
    GlobalUnlock(memory);
  }
  return out;
}

void Images::load(const std::string& src, const std::string& headers, std::function<void(BitmapRef, const std::string&)> done) {
  std::string key = headers.empty() ? src : src + "\n" + headers;
  // a file may have another content later
  WIN32_FILE_ATTRIBUTE_DATA file;
  if (src.compare(0, 4, "http") && src.compare(0, 5, "data:") && src.compare(0, 6, "asset:") && GetFileAttributesExW(toWide(src).c_str(), GetFileExInfoStandard, &file))
    key = src + "\n" + std::to_string(file.ftLastWriteTime.dwHighDateTime) + " " + std::to_string(file.ftLastWriteTime.dwLowDateTime) + " " + std::to_string(file.nFileSizeLow);
  if (auto it = cache_.find(key); it != cache_.end()) return done(it->second, "");
  std::thread([this, src, headers, key, done] {
    CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    std::vector<uint8_t> data;
    std::string error = "not an image";
    BitmapRef bitmap = read_(src, headers, data, error) ? decodeImage(data) : nullptr;
    CoUninitialize();
    post_([this, key, done, bitmap, error] {
      if (bitmap) {
        cached_ += bitmap->pixels.size();
        if (cached_ > 32 << 20) {
          cache_.clear();
          cached_ = bitmap->pixels.size();
        }
        cache_[key] = bitmap;
      }
      done(bitmap, error);
    });
  }).detach();
}

std::vector<uint8_t> toRgba(const Bitmap& bitmap) {
  std::vector<uint8_t> out(bitmap.pixels.size() * 4);
  for (size_t i = 0; i < bitmap.pixels.size(); i++) {
    const uint32_t p = bitmap.pixels[i], alpha = p >> 24;
    if (alpha == 255) {
      const uint32_t rgba = p << 16 | (p & 0xff00ff00) | (p >> 16 & 255);
      std::memcpy(&out[i * 4], &rgba, 4);
      continue;
    }
    const auto channel = [&](uint32_t v) { return static_cast<uint8_t>(alpha ? std::min(255u, ((v & 255) * 255 + alpha / 2) / alpha) : 0); };
    out[i * 4] = channel(p >> 16);
    out[i * 4 + 1] = channel(p >> 8);
    out[i * 4 + 2] = channel(p);
    out[i * 4 + 3] = static_cast<uint8_t>(alpha);
  }
  return out;
}

BitmapRef fromRgba(const std::vector<uint8_t>& pixels, int width, int height, bool opaque) {
  if (width < 1 || height < 1 || pixels.size() / 4 / width < static_cast<size_t>(height)) throw std::runtime_error("image.create: not enough pixels");
  auto bitmap = std::make_shared<Bitmap>(width, height);
  for (size_t i = 0; i < bitmap->pixels.size(); i++) {
    const uint8_t* p = &pixels[i * 4];
    const uint32_t alpha = opaque ? 255 : p[3];
    const auto channel = [&](uint32_t v) { return alpha == 255 ? v : (v * alpha + 127) / 255; };
    bitmap->pixels[i] = alpha << 24 | channel(p[0]) << 16 | channel(p[1]) << 8 | channel(p[2]);
  }
  return bitmap;
}

void drawCommands(Painter& painter, const float* p, size_t n, const std::string& texts, const Images& images) {
  std::vector<std::wstring> words;
  const std::wstring all = toWide(texts);
  size_t from = 0;
  for (size_t at; (at = all.find(L'\x1f', from)) != std::wstring::npos; from = at + 1) words.push_back(all.substr(from, at - from));
  words.push_back(all.substr(from));
  const auto word = [&](float i) { return static_cast<size_t>(i) < words.size() ? words[static_cast<size_t>(i)] : std::wstring(); };
  const auto color = [](float rgb, float alpha) { return static_cast<uint32_t>(rgb) | static_cast<uint32_t>(std::clamp(alpha, 0.f, 1.f) * 255 + 0.5f) << 24; };
  const float* end = p + n;
  const size_t depth = painter.depth();
  while (p < end) {
    const int code = static_cast<int>(*p++);
    switch (code) {
      case 1: painter.save(); break;
      case 2:
        if (painter.depth() > depth) painter.restore();
        break;
      case 3:
        painter.concat({p[0], p[1], p[2], p[3], p[4], p[5]});
        p += 6;
        break;
      case 4: {
        const size_t size = static_cast<size_t>(p[1]);
        painter.clip(p + 2, size, p[0] != 0);
        p += 2 + size;
        break;
      }
      case 10: {
        const size_t size = static_cast<size_t>(p[3]);
        painter.fill(p + 4, size, p[2] != 0, Paint(color(p[0], p[1])));
        p += 4 + size;
        break;
      }
      case 11: {
        Stroke s;
        s.width = p[2];
        s.cap = static_cast<int>(p[3]);
        s.join = static_cast<int>(p[4]);
        s.miter = p[5];
        const size_t dashes = static_cast<size_t>(p[6]);
        s.dash.assign(p + 7, p + 7 + dashes);
        const size_t size = static_cast<size_t>(p[7 + dashes]);
        painter.stroke(p + 8 + dashes, size, s, Paint(color(p[0], p[1])));
        p += 8 + dashes + size;
        break;
      }
      case 12: {
        Paint paint;
        paint.kind = p[0] != 0 ? Paint::Radial : Paint::Linear;
        std::copy(p + 1, p + 7, paint.geometry);
        const size_t stops = static_cast<size_t>(p[7]);
        p += 8;
        for (size_t i = 0; i < stops; i++, p += 3) paint.stops.push_back({p[0], color(p[1], p[2])});
        const size_t size = static_cast<size_t>(p[1]);
        painter.fill(p + 2, size, p[0] != 0, paint);
        p += 2 + size;
        break;
      }
      case 13: {
        // the gradient as in 12, along the line of 11
        Paint paint;
        paint.kind = p[0] != 0 ? Paint::Radial : Paint::Linear;
        std::copy(p + 1, p + 7, paint.geometry);
        const size_t stops = static_cast<size_t>(p[7]);
        p += 8;
        for (size_t i = 0; i < stops; i++, p += 3) paint.stops.push_back({p[0], color(p[1], p[2])});
        Stroke s;
        s.width = p[0];
        s.cap = static_cast<int>(p[1]);
        s.join = static_cast<int>(p[2]);
        s.miter = p[3];
        const size_t dashes = static_cast<size_t>(p[4]);
        s.dash.assign(p + 5, p + 5 + dashes);
        const size_t size = static_cast<size_t>(p[5 + dashes]);
        if (stops) painter.stroke(p + 6 + dashes, size, s, paint);
        p += 6 + dashes + size;
        break;
      }
      case 20:
      case 21: {
        LineSpec line;
        line.text = word(p[10]);
        line.family = word(p[11]);
        line.size = p[5];
        line.weight = static_cast<int>(p[6]);
        line.italic = p[7] != 0;
        drawLine(painter, line, p[3], p[4], static_cast<int>(p[8]), static_cast<int>(p[9]), code == 21 ? p[2] : 0, color(p[0], p[1]));
        p += 12;
        break;
      }
      case 30:
        painter.picture(images.get(static_cast<int>(p[0])), p[1], p[2], p[3], p[4], p[5], p[6], p[7], p[8], p[9], p[10] != 0);
        p += 11;
        break;
      case 41:
        painter.state.shadowBlur = p[0];
        painter.state.shadowX = p[1];
        painter.state.shadowY = p[2];
        painter.state.shadowColor = p[0] > 0 || p[1] != 0 || p[2] != 0 ? color(p[3], p[4]) : 0;
        p += 5;
        break;
      case 42:
        painter.state.blend = static_cast<int>(p[0]);
        p += 1;
        break;
      case 50:
        painter.clear(p[0], p[1], p[2], p[3]);
        p += 4;
        break;
      default: return; // not ours
    }
  }
  while (painter.depth() > depth) painter.restore();
}

} // namespace lupine
