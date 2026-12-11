#include "images.h"

#include <multimedia/image_framework/image/image_packer_native.h>
#include <multimedia/image_framework/image/image_source_native.h>
#include <multimedia/image_framework/image/pixelmap_native.h>

#include <algorithm>
#include <cstdlib>
#include <cstring>

namespace lupine {

namespace {

// the EXIF orientation as degrees to turn it (mirrored ones only turned): "Right-top" or "6"
float turnOf(OH_ImageSourceNative* source) {
  std::string name = "Orientation";
  Image_String key = {name.data(), name.size()};
  Image_String value = {nullptr, 0};
  if (OH_ImageSourceNative_GetImageProperty(source, &key, &value) != IMAGE_SUCCESS || !value.data) return 0;
  const std::string text(value.data, value.size);
  free(value.data);
  if (text == "Right-top" || text == "Left-top" || text == "6" || text == "5") return 90;
  if (text == "Bottom-right" || text == "Bottom-left" || text == "3" || text == "4") return 180;
  if (text == "Left-bottom" || text == "Right-bottom" || text == "8" || text == "7") return 270;
  return 0;
}

} // namespace

bool decodeImage(const std::vector<uint8_t>& data, std::vector<uint8_t>& rgba, int& width, int& height, std::string& error) {
  return decodePicture(data, 0, false, rgba, width, height, error);
}

bool decodePicture(const std::vector<uint8_t>& data, int max, bool turned, std::vector<uint8_t>& rgba, int& width, int& height, std::string& error) {
  if (data.empty()) return error = "no data", false;
  std::vector<uint8_t> copy = data; // the API takes it as not const
  OH_ImageSourceNative* source = nullptr;
  if (OH_ImageSourceNative_CreateFromData(copy.data(), copy.size(), &source) != IMAGE_SUCCESS || !source) return error = "not a picture", false;
  OH_DecodingOptions* options = nullptr;
  OH_DecodingOptions_Create(&options);
  OH_DecodingOptions_SetPixelFormat(options, PIXEL_FORMAT_RGBA_8888);
  // not larger than max on its longer side: decoded that small (less memory)
  if (max > 0) {
    OH_ImageSource_Info* info = nullptr;
    OH_ImageSourceInfo_Create(&info);
    uint32_t w = 0, h = 0;
    if (OH_ImageSourceNative_GetImageInfo(source, 0, info) == IMAGE_SUCCESS) {
      OH_ImageSourceInfo_GetWidth(info, &w);
      OH_ImageSourceInfo_GetHeight(info, &h);
    }
    OH_ImageSourceInfo_Release(info);
    if (w && h && std::max(w, h) > static_cast<uint32_t>(max)) {
      const double scale = static_cast<double>(max) / std::max(w, h);
      Image_Size size = {std::max<uint32_t>(1, static_cast<uint32_t>(w * scale + 0.5)), std::max<uint32_t>(1, static_cast<uint32_t>(h * scale + 0.5))};
      OH_DecodingOptions_SetDesiredSize(options, &size);
    }
  }
  // as the camera was held: turned below (OH_DecodingOptions_SetRotate didn't turn it, OSTA O1 Pro, 2026-12)
  const float turn = turned ? turnOf(source) : 0;
  OH_PixelmapNative* pixelmap = nullptr;
  const Image_ErrorCode made = OH_ImageSourceNative_CreatePixelmap(source, options, &pixelmap);
  OH_DecodingOptions_Release(options);
  OH_ImageSourceNative_Release(source);
  if (made != IMAGE_SUCCESS || !pixelmap) return error = "not a picture (" + std::to_string(made) + ")", false;
  OH_Pixelmap_ImageInfo* info = nullptr;
  OH_PixelmapImageInfo_Create(&info);
  OH_PixelmapNative_GetImageInfo(pixelmap, info);
  uint32_t w = 0, h = 0;
  int32_t alpha = 0;
  OH_PixelmapImageInfo_GetWidth(info, &w);
  OH_PixelmapImageInfo_GetHeight(info, &h);
  OH_PixelmapImageInfo_GetAlphaType(info, &alpha);
  OH_PixelmapImageInfo_Release(info);
  width = static_cast<int>(w);
  height = static_cast<int>(h);
  rgba.assign(static_cast<size_t>(w) * h * 4, 0);
  size_t size = rgba.size();
  const Image_ErrorCode read = OH_PixelmapNative_ReadPixels(pixelmap, rgba.data(), &size);
  OH_PixelmapNative_Release(pixelmap);
  if (read != IMAGE_SUCCESS) return error = "can't read the pixels (" + std::to_string(read) + ")", false;
  if (turn != 0) {
    // clockwise
    std::vector<uint8_t> out(rgba.size());
    const int w = width, h = height;
    const bool side = turn == 90 || turn == 270;
    const int ow = side ? h : w;
    for (int y = 0; y < h; y++)
      for (int x = 0; x < w; x++) {
        int nx = x, ny = y;
        if (turn == 90) nx = h - 1 - y, ny = x;
        else if (turn == 180) nx = w - 1 - x, ny = h - 1 - y;
        else if (turn == 270) nx = y, ny = w - 1 - x;
        std::memcpy(&out[(static_cast<size_t>(ny) * ow + nx) * 4], &rgba[(static_cast<size_t>(y) * w + x) * 4], 4);
      }
    rgba.swap(out);
    if (side) std::swap(width, height);
  }
  if (alpha == PIXELMAP_ALPHA_TYPE_PREMULTIPLIED)
    for (size_t i = 0; i < rgba.size(); i += 4) {
      const uint32_t a = rgba[i + 3];
      if (a == 0 || a == 255) continue;
      for (int c = 0; c < 3; c++) rgba[i + c] = static_cast<uint8_t>(std::min<uint32_t>(255, (rgba[i + c] * 255 + a / 2) / a));
    }
  return true;
}

std::vector<uint8_t> encodePng(const std::vector<uint8_t>& rgba, int width, int height) { return encodeRgba(rgba, width, height, "image/png", 100); }

std::vector<uint8_t> encodeRgba(const std::vector<uint8_t>& rgba, int width, int height, const char* mime, int quality) {
  std::vector<uint8_t> pixels = rgba;
  pixels.resize(static_cast<size_t>(width) * height * 4);
  OH_Pixelmap_InitializationOptions* options = nullptr;
  OH_PixelmapInitializationOptions_Create(&options);
  OH_PixelmapInitializationOptions_SetWidth(options, static_cast<uint32_t>(width));
  OH_PixelmapInitializationOptions_SetHeight(options, static_cast<uint32_t>(height));
  OH_PixelmapInitializationOptions_SetSrcPixelFormat(options, PIXEL_FORMAT_RGBA_8888);
  OH_PixelmapInitializationOptions_SetPixelFormat(options, PIXEL_FORMAT_RGBA_8888);
  OH_PixelmapInitializationOptions_SetAlphaType(options, PIXELMAP_ALPHA_TYPE_UNPREMULTIPLIED);
  OH_PixelmapNative* pixelmap = nullptr;
  OH_PixelmapNative_CreatePixelmap(pixels.data(), pixels.size(), options, &pixelmap);
  OH_PixelmapInitializationOptions_Release(options);
  if (!pixelmap) return {};
  std::vector<uint8_t> out = encodePixelmap(pixelmap, mime, quality);
  OH_PixelmapNative_Release(pixelmap);
  return out;
}

std::vector<uint8_t> encodePixelmap(OH_PixelmapNative* pixelmap, const char* mime, int quality) {
  OH_Pixelmap_ImageInfo* info = nullptr;
  OH_PixelmapImageInfo_Create(&info);
  OH_PixelmapNative_GetImageInfo(pixelmap, info);
  uint32_t w = 0, h = 0;
  OH_PixelmapImageInfo_GetWidth(info, &w);
  OH_PixelmapImageInfo_GetHeight(info, &h);
  OH_PixelmapImageInfo_Release(info);
  OH_ImagePackerNative* packer = nullptr;
  OH_ImagePackerNative_Create(&packer);
  OH_PackingOptions* packing = nullptr;
  OH_PackingOptions_Create(&packing);
  std::string name = mime;
  Image_MimeType type = {name.data(), name.size()};
  OH_PackingOptions_SetMimeType(packing, &type);
  OH_PackingOptions_SetQuality(packing, static_cast<uint32_t>(quality));
  std::vector<uint8_t> out(static_cast<size_t>(w) * h * 4 + 4096);
  size_t size = out.size();
  const Image_ErrorCode packed = OH_ImagePackerNative_PackToDataFromPixelmap(packer, packing, pixelmap, out.data(), &size);
  OH_PackingOptions_Release(packing);
  OH_ImagePackerNative_Release(packer);
  if (packed != IMAGE_SUCCESS) return {};
  out.resize(size);
  return out;
}

} // namespace lupine
