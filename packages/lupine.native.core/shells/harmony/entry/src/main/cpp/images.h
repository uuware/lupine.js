#pragma once
// Pictures with the image framework of HarmonyOS: files to pixels and pixels to PNG. Any thread.
#include <cstdint>
#include <string>
#include <vector>

struct OH_PixelmapNative;

namespace lupine {

// red, green, blue, alpha, not premultiplied; false with the reason in error
bool decodeImage(const std::vector<uint8_t>& data, std::vector<uint8_t>& rgba, int& width, int& height, std::string& error);
// the same, at most max pixels on its longer side (0: as it is), turned as the camera was held (EXIF orientation)
bool decodePicture(const std::vector<uint8_t>& data, int max, bool turned, std::vector<uint8_t>& rgba, int& width, int& height, std::string& error);
// pixels as a file: "image/jpeg", "image/png", "image/webp" (quality 0-100); empty if it fails
std::vector<uint8_t> encodeRgba(const std::vector<uint8_t>& rgba, int width, int height, const char* mime, int quality);
// a picture of the system as a file: "image/jpeg" (quality 0-100) or "image/png"; empty if it fails
std::vector<uint8_t> encodePixelmap(OH_PixelmapNative* pixelmap, const char* mime, int quality);
// the same pixels as a PNG file; empty if it fails
std::vector<uint8_t> encodePng(const std::vector<uint8_t>& rgba, int width, int height);

} // namespace lupine
