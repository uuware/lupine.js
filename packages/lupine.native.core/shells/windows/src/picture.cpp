// picture.decode, picture.encode (lupine.native.core/src/picture.ts), with WIC
#include <wincodec.h>
#include <wrl/client.h>

#include <algorithm>
#include <cstring>
#include <stdexcept>

#include "device.h"
#include "drawing.h"

using Microsoft::WRL::ComPtr;

namespace lupine {

namespace {

struct ComThread {
  ComThread() { CoInitializeEx(nullptr, COINIT_MULTITHREADED); }
  ~ComThread() { CoUninitialize(); }
};

std::vector<uint8_t> encodeJpeg(const std::vector<uint8_t>& rgba, UINT w, UINT h, float quality) {
  std::vector<uint8_t> bgr(static_cast<size_t>(w) * h * 3), out;
  for (size_t i = 0, n = static_cast<size_t>(w) * h; i < n; i++) bgr[i * 3] = rgba[i * 4 + 2], bgr[i * 3 + 1] = rgba[i * 4 + 1], bgr[i * 3 + 2] = rgba[i * 4];
  ComPtr<IWICImagingFactory> factory;
  ComPtr<IStream> stream;
  ComPtr<IWICBitmapEncoder> encoder;
  ComPtr<IWICBitmapFrameEncode> frame;
  ComPtr<IPropertyBag2> options;
  WICPixelFormatGUID format = GUID_WICPixelFormat24bppBGR;
  if (FAILED(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&factory))) || FAILED(CreateStreamOnHGlobal(nullptr, TRUE, &stream)) ||
      FAILED(factory->CreateEncoder(GUID_ContainerFormatJpeg, nullptr, &encoder)) || FAILED(encoder->Initialize(stream.Get(), WICBitmapEncoderNoCache)) || FAILED(encoder->CreateNewFrame(&frame, &options)))
    return out;
  wchar_t name[] = L"ImageQuality";
  PROPBAG2 property = {};
  property.pstrName = name;
  VARIANT value;
  VariantInit(&value);
  value.vt = VT_R4;
  value.fltVal = std::clamp(quality, 0.f, 1.f);
  options->Write(1, &property, &value);
  if (FAILED(frame->Initialize(options.Get())) || FAILED(frame->SetSize(w, h)) || FAILED(frame->SetPixelFormat(&format)) || FAILED(frame->WritePixels(h, w * 3, static_cast<UINT>(bgr.size()), bgr.data())) ||
      FAILED(frame->Commit()) || FAILED(encoder->Commit()))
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

} // namespace

void registerPictures(Modules& m) {
  m.add("picture.decode", [](const Args& a) -> Value {
    ComThread com;
    const auto bitmap = decodeImage(toBytes(arg(a, 0)), std::max(0, toInt(arg(a, 1))));
    if (!bitmap) throw std::runtime_error("not an image");
    const auto pixels = toRgba(*bitmap);
    std::vector<uint8_t> out(8 + pixels.size());
    const uint32_t size[2] = {static_cast<uint32_t>(bitmap->width), static_cast<uint32_t>(bitmap->height)};
    std::memcpy(out.data(), size, 8);
    std::memcpy(out.data() + 8, pixels.data(), pixels.size());
    return makeBytes(std::move(out));
  });
  m.add("picture.encode", [](const Args& a) -> Value {
    ComThread com;
    const auto& pixels = toBytes(arg(a, 0));
    const int w = toInt(arg(a, 1)), h = toInt(arg(a, 2));
    const std::string& type = toString(arg(a, 3));
    if (w < 1 || h < 1 || pixels.size() / 4 / w < static_cast<size_t>(h)) throw std::runtime_error("the pixels don't fit the size");
    if (type != "image/png" && type != "image/jpeg") throw std::runtime_error("can't write " + type);
    auto out = type == "image/png" ? encodePng(*fromRgba(pixels, w, h)) : encodeJpeg(pixels, w, h, static_cast<float>(toNumber(arg(a, 4))));
    if (out.empty()) throw std::runtime_error("can't write " + type);
    return makeBytes(std::move(out));
  });
}

} // namespace lupine
