#include "drawing.h"

#include <native_drawing/drawing_brush.h>
#include <native_drawing/drawing_matrix.h>
#include <native_drawing/drawing_path.h>
#include <native_drawing/drawing_path_effect.h>
#include <native_drawing/drawing_pen.h>
#include <native_drawing/drawing_point.h>
#include <native_drawing/drawing_rect.h>
#include <native_drawing/drawing_sampling_options.h>
#include <native_drawing/drawing_shader_effect.h>

#include <algorithm>
#include <cmath>
#include <cstdlib>

#include "blur.h"
#include "text.h"

namespace lupine {

namespace {

// the order of blends in src/canvas.ts
const OH_Drawing_BlendMode blends[] = {BLEND_MODE_SRC_OVER, BLEND_MODE_DST_OUT, BLEND_MODE_PLUS, BLEND_MODE_MULTIPLY, BLEND_MODE_SCREEN,
                                       BLEND_MODE_DST_OVER, BLEND_MODE_SRC_IN, BLEND_MODE_SRC_ATOP, BLEND_MODE_XOR, BLEND_MODE_SRC};
const OH_Drawing_PenLineCapStyle caps[] = {LINE_FLAT_CAP, LINE_ROUND_CAP, LINE_SQUARE_CAP};
const OH_Drawing_PenLineJoinStyle joins[] = {LINE_MITER_JOIN, LINE_ROUND_JOIN, LINE_BEVEL_JOIN};

uint32_t color(float rgb, float alpha) {
  return (static_cast<uint32_t>(rgb) & 0xffffff) | static_cast<uint32_t>(std::clamp(alpha, 0.f, 1.f) * 255 + 0.5f) << 24;
}

// shadow and blend: canvas.save keeps them too
struct Look {
  float blur = 0, dx = 0, dy = 0;
  uint32_t color = 0;
  int blend = 0;
  bool shadow() const { return blur > 0 || dx != 0 || dy != 0; }
};

// n numbers of path segments from p
void readPath(OH_Drawing_Path* path, const float* p, size_t n, bool evenOdd) {
  OH_Drawing_PathReset(path);
  OH_Drawing_PathSetFillType(path, evenOdd ? PATH_FILL_TYPE_EVEN_ODD : PATH_FILL_TYPE_WINDING);
  const float* end = p + n;
  while (p < end) {
    switch (static_cast<int>(*p++)) {
    case 0:
      OH_Drawing_PathMoveTo(path, p[0], p[1]);
      p += 2;
      break;
    case 1:
      OH_Drawing_PathLineTo(path, p[0], p[1]);
      p += 2;
      break;
    case 2:
      OH_Drawing_PathCubicTo(path, p[0], p[1], p[2], p[3], p[4], p[5]);
      p += 6;
      break;
    default:
      OH_Drawing_PathClose(path);
    }
  }
}

// kind (0 linear, 1 radial), x0 y0 x1 y1 r0 r1, the number of stops, then offset rgb alpha for each
OH_Drawing_ShaderEffect* gradient(const float*& p) {
  const bool radial = p[0] != 0;
  const float* g = p + 1;
  const size_t stops = static_cast<size_t>(p[7]);
  p += 8;
  std::vector<uint32_t> colors;
  std::vector<float> offsets;
  for (size_t i = 0; i < stops; i++, p += 3) {
    offsets.push_back(std::clamp(p[0], 0.f, 1.f));
    colors.push_back(color(p[1], p[2]));
  }
  if (stops == 0) return nullptr;
  if (stops == 1) {
    // one color all over
    colors.push_back(colors[0]);
    offsets = {0, 1};
  }
  if (radial) {
    OH_Drawing_Point2D a = {g[0], g[1]}, b = {g[2], g[3]};
    return OH_Drawing_ShaderEffectCreateTwoPointConicalGradient(&a, std::max(0.f, g[4]), &b, std::max(0.01f, g[5]), colors.data(), offsets.data(),
                                                                 static_cast<uint32_t>(colors.size()), CLAMP, nullptr);
  }
  OH_Drawing_Point* a = OH_Drawing_PointCreate(g[0], g[1]);
  OH_Drawing_Point* b = OH_Drawing_PointCreate(g[2], g[3]);
  OH_Drawing_ShaderEffect* s = OH_Drawing_ShaderEffectCreateLinearGradient(a, b, colors.data(), offsets.data(), static_cast<uint32_t>(colors.size()), CLAMP);
  OH_Drawing_PointDestroy(a);
  OH_Drawing_PointDestroy(b);
  return s;
}

// whether clearing or blending happens: then everything goes into a layer of its own, so that it doesn't reach
// what is behind the canvas
bool needsLayer(const float* p, const float* end) {
  while (p < end) {
    switch (static_cast<int>(*p++)) {
    case 1:
    case 2:
      break;
    case 3:
      p += 6;
      break;
    case 4:
      p += 2 + static_cast<size_t>(p[1]);
      break;
    case 10:
      p += 4 + static_cast<size_t>(p[3]);
      break;
    case 11:
      p += 7 + static_cast<size_t>(p[6]);
      p += 1 + static_cast<size_t>(p[0]);
      break;
    case 12:
      p += 8 + static_cast<size_t>(p[7]) * 3;
      p += 2 + static_cast<size_t>(p[1]);
      break;
    case 13:
      p += 8 + static_cast<size_t>(p[7]) * 3;
      p += 5 + static_cast<size_t>(p[4]);
      p += 1 + static_cast<size_t>(p[0]);
      break;
    case 20:
    case 21:
      p += 12;
      break;
    case 30:
      p += 11;
      break;
    case 41:
      p += 5;
      break;
    case 42:
      if (p[0] != 0) return true;
      p += 1;
      break;
    case 50:
      return true;
    default:
      return false;
    }
  }
  return false;
}

} // namespace

void drawCommands(OH_Drawing_Canvas* canvas, const float* p, size_t n, const std::string& texts, float density,
                  const std::function<OH_Drawing_Bitmap*(int)>& image) {
  std::vector<std::string> words(1);
  for (char c : texts) {
    if (c == '\x1f') words.emplace_back();
    else words.back() += c;
  }
  const auto word = [&](float i) { return static_cast<size_t>(i) < words.size() ? words[static_cast<size_t>(i)] : std::string(); };
  const float* end = p + n;
  const uint32_t saved = OH_Drawing_CanvasGetSaveCount(canvas);
  if (needsLayer(p, end)) OH_Drawing_CanvasSaveLayer(canvas, nullptr, nullptr);
  else OH_Drawing_CanvasSave(canvas);
  OH_Drawing_Path* path = OH_Drawing_PathCreate();
  OH_Drawing_Brush* brush = OH_Drawing_BrushCreate();
  OH_Drawing_Pen* pen = OH_Drawing_PenCreate();
  Look look;
  std::vector<Look> looks;

  // the blend of now, for what is painted next
  const auto effects = [&](OH_Drawing_Brush* b, OH_Drawing_Pen* q) {
    const OH_Drawing_BlendMode mode = blends[std::clamp(look.blend, 0, 9)];
    if (b) OH_Drawing_BrushSetBlendMode(b, mode);
    if (q) OH_Drawing_PenSetBlendMode(q, mode);
  };
  // The shadow of the path, before it: the same shape in the color of the shadow, blurred, moved (a ShadowLayer of
  // OH_Drawing only works for text). configure sets up the brush or the pen; shadow: in the color of the shadow
  const auto withShadow = [&](const std::function<void(bool shadow)>& configure, const std::function<void(OH_Drawing_Filter*)>& filter,
                              const std::function<void()>& draw) {
    if (look.shadow() && (look.color >> 24)) {
      configure(true);
      // shadowBlur is twice the sigma of the blur (as in browsers)
      OH_Drawing_Filter* f = look.blur > 0 ? createBlur(look.blur / 2) : nullptr;
      if (f) filter(f);
      OH_Drawing_CanvasSave(canvas);
      OH_Drawing_CanvasTranslate(canvas, look.dx, look.dy);
      draw();
      OH_Drawing_CanvasRestore(canvas);
      if (f) destroyBlur(f);
    }
    configure(false);
    draw();
  };
  const auto fillPath = [&](OH_Drawing_ShaderEffect* shader, uint32_t argb) {
    withShadow(
        [&](bool shadow) {
          OH_Drawing_BrushReset(brush);
          OH_Drawing_BrushSetAntiAlias(brush, true);
          OH_Drawing_BrushSetColor(brush, shadow ? look.color : shader ? 0xff000000 : argb);
          if (shader && !shadow) OH_Drawing_BrushSetShaderEffect(brush, shader);
          effects(brush, nullptr);
        },
        [&](OH_Drawing_Filter* f) { OH_Drawing_BrushSetFilter(brush, f); },
        [&] {
          OH_Drawing_CanvasAttachBrush(canvas, brush);
          OH_Drawing_CanvasDrawPath(canvas, path);
          OH_Drawing_CanvasDetachBrush(canvas);
        });
  };
  // width cap join miter, the dashes, then the path; p is after it
  const auto strokePath = [&](const float*& q, OH_Drawing_ShaderEffect* shader, uint32_t argb) {
    const size_t dashes = static_cast<size_t>(q[4]);
    OH_Drawing_PathEffect* dash = nullptr;
    if (dashes >= 2) {
      std::vector<float> list(q + 5, q + 5 + dashes);
      dash = OH_Drawing_CreateDashPathEffect(list.data(), static_cast<int>(list.size()), 0);
    }
    const float width = q[0], miter = q[3];
    const int cap = std::clamp(static_cast<int>(q[1]), 0, 2), join = std::clamp(static_cast<int>(q[2]), 0, 2);
    const size_t size = static_cast<size_t>(q[5 + dashes]);
    readPath(path, q + 6 + dashes, size, false);
    q += 6 + dashes + size;
    withShadow(
        [&](bool shadow) {
          OH_Drawing_PenReset(pen);
          OH_Drawing_PenSetAntiAlias(pen, true);
          OH_Drawing_PenSetColor(pen, shadow ? look.color : shader ? 0xff000000 : argb);
          OH_Drawing_PenSetWidth(pen, width);
          OH_Drawing_PenSetCap(pen, caps[cap]);
          OH_Drawing_PenSetJoin(pen, joins[join]);
          OH_Drawing_PenSetMiterLimit(pen, miter);
          if (dash) OH_Drawing_PenSetPathEffect(pen, dash);
          if (shader && !shadow) OH_Drawing_PenSetShaderEffect(pen, shader);
          effects(nullptr, pen);
        },
        [&](OH_Drawing_Filter* f) { OH_Drawing_PenSetFilter(pen, f); },
        [&] {
          OH_Drawing_CanvasAttachPen(canvas, pen);
          OH_Drawing_CanvasDrawPath(canvas, path);
          OH_Drawing_CanvasDetachPen(canvas);
        });
    if (dash) OH_Drawing_PathEffectDestroy(dash);
  };

  while (p < end) {
    const int code = static_cast<int>(*p++);
    bool stop = false;
    switch (code) {
    case 1:
      OH_Drawing_CanvasSave(canvas);
      looks.push_back(look);
      break;
    case 2:
      if (!looks.empty()) {
        OH_Drawing_CanvasRestore(canvas);
        look = looks.back();
        looks.pop_back();
      }
      break;
    case 3: {
      OH_Drawing_Matrix* m = OH_Drawing_MatrixCreate();
      OH_Drawing_MatrixSetMatrix(m, p[0], p[2], p[4], p[1], p[3], p[5], 0, 0, 1);
      OH_Drawing_CanvasConcatMatrix(canvas, m);
      OH_Drawing_MatrixDestroy(m);
      p += 6;
      break;
    }
    case 4: {
      const size_t size = static_cast<size_t>(p[1]);
      readPath(path, p + 2, size, p[0] != 0);
      OH_Drawing_CanvasClipPath(canvas, path, INTERSECT, true);
      p += 2 + size;
      break;
    }
    case 10: {
      const size_t size = static_cast<size_t>(p[3]);
      readPath(path, p + 4, size, p[2] != 0);
      fillPath(nullptr, color(p[0], p[1]));
      p += 4 + size;
      break;
    }
    case 11: {
      const uint32_t argb = color(p[0], p[1]);
      p += 2;
      strokePath(p, nullptr, argb);
      break;
    }
    case 12: {
      OH_Drawing_ShaderEffect* shader = gradient(p);
      const size_t size = static_cast<size_t>(p[1]);
      readPath(path, p + 2, size, p[0] != 0);
      if (shader) fillPath(shader, 0);
      p += 2 + size;
      if (shader) OH_Drawing_ShaderEffectDestroy(shader);
      break;
    }
    case 13: {
      OH_Drawing_ShaderEffect* shader = gradient(p);
      strokePath(p, shader, 0);
      if (shader) OH_Drawing_ShaderEffectDestroy(shader);
      break;
    }
    case 20:
    case 21:
      drawLine(canvas, word(p[10]), p[5], static_cast<int>(p[6]), p[7] != 0, word(p[11]), p[3], p[4], static_cast<int>(p[8]), static_cast<int>(p[9]),
               code == 21 ? std::max(0.1f, p[2]) : 0, color(p[0], p[1]), density);
      p += 12;
      break;
    case 30: {
      OH_Drawing_Bitmap* bitmap = image ? image(static_cast<int>(p[0])) : nullptr;
      if (bitmap) {
        OH_Drawing_Rect* from = OH_Drawing_RectCreate(p[1], p[2], p[1] + p[3], p[2] + p[4]);
        OH_Drawing_Rect* to = OH_Drawing_RectCreate(p[5], p[6], p[5] + p[7], p[6] + p[8]);
        OH_Drawing_SamplingOptions* sampling = OH_Drawing_SamplingOptionsCreate(p[10] != 0 ? FILTER_MODE_LINEAR : FILTER_MODE_NEAREST, MIPMAP_MODE_NONE);
        OH_Drawing_BrushReset(brush);
        OH_Drawing_BrushSetAntiAlias(brush, true);
        OH_Drawing_BrushSetAlpha(brush, static_cast<uint8_t>(std::clamp(p[9], 0.f, 1.f) * 255 + 0.5f));
        effects(brush, nullptr);
        OH_Drawing_CanvasAttachBrush(canvas, brush);
        OH_Drawing_CanvasDrawBitmapRect(canvas, bitmap, from, to, sampling);
        OH_Drawing_CanvasDetachBrush(canvas);
        OH_Drawing_SamplingOptionsDestroy(sampling);
        OH_Drawing_RectDestroy(from);
        OH_Drawing_RectDestroy(to);
      }
      p += 11;
      break;
    }
    case 41:
      look.blur = p[0];
      look.dx = p[1];
      look.dy = p[2];
      look.color = look.shadow() ? color(p[3], p[4]) : 0;
      p += 5;
      break;
    case 42:
      look.blend = static_cast<int>(p[0]);
      p += 1;
      break;
    case 50: {
      OH_Drawing_Rect* r = OH_Drawing_RectCreate(p[0], p[1], p[0] + p[2], p[1] + p[3]);
      OH_Drawing_BrushReset(brush);
      OH_Drawing_BrushSetBlendMode(brush, BLEND_MODE_CLEAR);
      OH_Drawing_CanvasAttachBrush(canvas, brush);
      OH_Drawing_CanvasDrawRect(canvas, r);
      OH_Drawing_CanvasDetachBrush(canvas);
      OH_Drawing_RectDestroy(r);
      p += 4;
      break;
    }
    default:
      stop = true; // not ours
    }
    if (stop) break;
  }
  OH_Drawing_CanvasRestoreToCount(canvas, saved);
  OH_Drawing_PenDestroy(pen);
  OH_Drawing_BrushDestroy(brush);
  OH_Drawing_PathDestroy(path);
}

std::vector<float> parseIconPath(const std::string& text) {
  std::vector<float> out;
  const char* p = text.c_str();
  while (*p) {
    const char command = *p++;
    float v[6] = {};
    int count = 0;
    for (; count < 6; count++) {
      while (*p == ' ' || *p == ',') p++;
      char* next;
      const float f = std::strtof(p, &next);
      if (next == p) break;
      v[count] = f;
      p = next;
    }
    while (*p && !std::strchr("MLCZ", *p)) p++;
    if (command == 'M' && count >= 2) out.insert(out.end(), {0, v[0], v[1]});
    else if (command == 'L' && count >= 2) out.insert(out.end(), {1, v[0], v[1]});
    else if (command == 'C' && count >= 6) out.insert(out.end(), {2, v[0], v[1], v[2], v[3], v[4], v[5]});
    else if (command == 'Z') out.push_back(3);
  }
  return out;
}

void drawIcon(OH_Drawing_Canvas* canvas, const std::vector<float>& segments, float width, float height, bool fill, float strokeWidth, uint32_t argb) {
  if (segments.empty()) return;
  OH_Drawing_Path* path = OH_Drawing_PathCreate();
  readPath(path, segments.data(), segments.size(), false);
  const float scale = std::min(width, height) / 24;
  OH_Drawing_CanvasSave(canvas);
  OH_Drawing_CanvasScale(canvas, scale, scale);
  if (fill) {
    OH_Drawing_Brush* brush = OH_Drawing_BrushCreate();
    OH_Drawing_BrushSetAntiAlias(brush, true);
    OH_Drawing_BrushSetColor(brush, argb);
    OH_Drawing_CanvasAttachBrush(canvas, brush);
    OH_Drawing_CanvasDrawPath(canvas, path);
    OH_Drawing_CanvasDetachBrush(canvas);
    OH_Drawing_BrushDestroy(brush);
  } else {
    OH_Drawing_Pen* pen = OH_Drawing_PenCreate();
    OH_Drawing_PenSetAntiAlias(pen, true);
    OH_Drawing_PenSetColor(pen, argb);
    OH_Drawing_PenSetWidth(pen, strokeWidth);
    OH_Drawing_PenSetCap(pen, LINE_ROUND_CAP);
    OH_Drawing_PenSetJoin(pen, LINE_ROUND_JOIN);
    OH_Drawing_CanvasAttachPen(canvas, pen);
    OH_Drawing_CanvasDrawPath(canvas, path);
    OH_Drawing_CanvasDetachPen(canvas);
    OH_Drawing_PenDestroy(pen);
  }
  OH_Drawing_CanvasRestore(canvas);
  OH_Drawing_PathDestroy(path);
}

} // namespace lupine
