#pragma once
// Canvases and icons with OH_Drawing, on the canvas that a custom node gets when it draws (ARKUI_NODE_CUSTOM).
#include <native_drawing/drawing_bitmap.h>
#include <native_drawing/drawing_canvas.h>

#include <cstddef>
#include <functional>
#include <string>
#include <vector>

namespace lupine {

// the commands of src/canvas.ts; the canvas is in vp (scaled by the density). image: a picture of image.create, or null
void drawCommands(OH_Drawing_Canvas* canvas, const float* data, size_t n, const std::string& texts, float density,
                  const std::function<OH_Drawing_Bitmap*(int)>& image);

// an icon: "M x y L x y C ... Z" in 24 x 24, as path segments (0 move x y, 1 line x y, 2 curve x1 y1 x2 y2 x y, 3 close)
std::vector<float> parseIconPath(const std::string& text);
void drawIcon(OH_Drawing_Canvas* canvas, const std::vector<float>& path, float width, float height, bool fill, float strokeWidth, uint32_t argb);

} // namespace lupine
