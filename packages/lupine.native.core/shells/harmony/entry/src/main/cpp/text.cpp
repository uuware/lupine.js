#include "text.h"

#include <lupine/host.h>
#include <native_drawing/drawing_font_collection.h>
#include <native_drawing/drawing_pen.h>
#include <native_drawing/drawing_point.h>
#include <native_drawing/drawing_shader_effect.h>

#include <algorithm>
#include <cmath>
#include <cstdlib>

namespace lupine {

int parseWeight(const std::string& weight) {
  if (weight.empty() || weight == "normal") return 400;
  if (weight == "bold") return 700;
  const int n = std::atoi(weight.c_str());
  return n >= 100 && n <= 900 ? n : 400;
}

namespace {

int weightEnum(int weight) { return std::clamp((weight + 50) / 100, 1, 9) - 1; } // FONT_WEIGHT_100 is 0

std::vector<std::string> split(const std::string& text, char by) {
  std::vector<std::string> out(1);
  for (char c : text) {
    if (c == by) out.emplace_back();
    else out.back() += c;
  }
  return out;
}

// the font families of the system for the generic names of CSS
const char* familyOf(const std::string& family) {
  if (family == "monospace") return "HarmonyOS Sans Mono";
  if (family == "serif") return "Noto Serif";
  if (family.empty() || family == "sans-serif" || family == "system-ui") return "HarmonyOS Sans";
  return family.c_str();
}

} // namespace

OH_Drawing_TextStyle* Paragraph::style(const TextSpec& spec, const std::string& color, const std::string& size, const std::string& weight,
                                       const std::string& decoration, const std::string& background, const std::string& italic,
                                       const std::string& family) {
  OH_Drawing_TextStyle* s = OH_Drawing_CreateTextStyle();
  uint32_t argb = spec.color;
  if (!color.empty()) parseColor(color, argb);
  OH_Drawing_SetTextStyleColor(s, argb);
  if (gradient_) OH_Drawing_SetTextStyleForegroundBrush(s, gradient_);
  const float px = (size.empty() ? spec.size : std::strtof(size.c_str(), nullptr)) * density_;
  OH_Drawing_SetTextStyleFontSize(s, px);
  OH_Drawing_SetTextStyleFontWeight(s, weightEnum(weight.empty() ? spec.weight : parseWeight(weight)));
  OH_Drawing_SetTextStyleFontStyle(s, (italic.empty() ? spec.italic : italic == "italic") ? FONT_STYLE_ITALIC : FONT_STYLE_NORMAL);
  const char* families[] = {familyOf(family.empty() ? spec.family : family)};
  OH_Drawing_SetTextStyleFontFamilies(s, 1, families);
  if (spec.letterSpacing) OH_Drawing_SetTextStyleLetterSpacing(s, spec.letterSpacing * density_);
  const bool underline = decoration.empty() ? spec.underline : decoration == "underline";
  const bool strike = decoration.empty() ? spec.strike : decoration == "line-through";
  if (underline || strike) {
    OH_Drawing_SetTextStyleDecoration(s, underline ? TEXT_DECORATION_UNDERLINE : TEXT_DECORATION_LINE_THROUGH);
    OH_Drawing_SetTextStyleDecorationColor(s, argb);
  }
  uint32_t back;
  if (!background.empty() && parseColor(background, back)) {
    OH_Drawing_Brush* brush = OH_Drawing_BrushCreate();
    OH_Drawing_BrushSetColor(brush, back);
    OH_Drawing_SetTextStyleBackgroundBrush(s, brush);
    brushes_.push_back(brush);
  }
  styles_.push_back(s);
  return s;
}

Paragraph::Paragraph(const TextSpec& spec, float density) : density_(density) {
  paragraph_ = OH_Drawing_CreateTypographyStyle();
  OH_Drawing_SetTypographyTextAlign(paragraph_, spec.align == 1 ? TEXT_ALIGN_CENTER : spec.align == 2 ? TEXT_ALIGN_RIGHT : TEXT_ALIGN_LEFT);
  if (spec.lines > 0) {
    OH_Drawing_SetTypographyTextMaxLines(paragraph_, spec.lines);
    OH_Drawing_SetTypographyTextEllipsis(paragraph_, "…");
    OH_Drawing_SetTypographyTextEllipsisModal(paragraph_, ELLIPSIS_MODAL_TAIL);
  }
  if (spec.lineHeight > 0) {
    // every line exactly this high, the text in its middle
    OH_Drawing_SetTypographyTextUseLineStyle(paragraph_, true);
    OH_Drawing_SetTypographyTextLineStyleOnly(paragraph_, true);
    OH_Drawing_SetTypographyTextLineStyleFontSize(paragraph_, spec.size * density);
    OH_Drawing_SetTypographyTextLineStyleFontHeight(paragraph_, spec.lineHeight / spec.size);
    OH_Drawing_SetTypographyTextLineStyleHalfLeading(paragraph_, true);
  }
  if (spec.gradientColors.size() >= 2) {
    // over the box of the text as one line per line of it (the paragraph is laid out later): the gradient line of CSS
    std::string plain = spec.text;
    if (!spec.spans.empty()) {
      plain.clear();
      for (const std::string& part : split(spec.spans, '\x1e')) plain += part.substr(0, part.find('\x1f'));
    }
    float w = 0;
    int lines = 0;
    for (const std::string& line : split(plain, '\n')) {
      w = std::max(w, lineWidth(line, spec.size, spec.weight, spec.italic, spec.family, density));
      lines++;
    }
    const float h = std::max(1, lines) * (spec.lineHeight > 0 ? spec.lineHeight : spec.size * 1.25f);
    const float turn = spec.gradientAngle * 3.14159265f / 180, dx = std::sin(turn), dy = -std::cos(turn);
    const float half = (std::fabs(w * dx) + std::fabs(h * dy)) / 2;
    OH_Drawing_Point* from = OH_Drawing_PointCreate((w / 2 - dx * half) * density, (h / 2 - dy * half) * density);
    OH_Drawing_Point* to = OH_Drawing_PointCreate((w / 2 + dx * half) * density, (h / 2 + dy * half) * density);
    std::vector<float> stops = spec.gradientStops;
    stops.resize(spec.gradientColors.size(), -1);
    for (size_t i = 0; i < stops.size(); i++)
      if (stops[i] < 0) stops[i] = stops.size() > 1 ? static_cast<float>(i) / (stops.size() - 1) : 0;
    OH_Drawing_ShaderEffect* shader = OH_Drawing_ShaderEffectCreateLinearGradient(from, to, spec.gradientColors.data(), stops.data(),
                                                                                 static_cast<uint32_t>(stops.size()), CLAMP);
    OH_Drawing_PointDestroy(from);
    OH_Drawing_PointDestroy(to);
    gradient_ = OH_Drawing_BrushCreate();
    OH_Drawing_BrushSetShaderEffect(gradient_, shader);
    OH_Drawing_ShaderEffectDestroy(shader);
  }
  styled_ = OH_ArkUI_StyledString_Create(paragraph_, OH_Drawing_GetFontCollectionGlobalInstance());
  OH_ArkUI_StyledString_PushTextStyle(styled_, style(spec, "", "", "", "", "", "", ""));
  if (spec.spans.empty()) {
    OH_ArkUI_StyledString_AddText(styled_, spec.text.c_str());
  } else {
    // text, color, size, weight, decoration, background, id, style, family
    size_t at = 0;
    for (const std::string& part : split(spec.spans, '\x1e')) {
      std::vector<std::string> f = split(part, '\x1f');
      if (f.size() < 6) continue;
      f.resize(9);
      size_t length = 0;
      for (unsigned char c : f[0]) length += (c & 0xc0) == 0x80 ? 0 : c >= 0xf0 ? 2 : 1;
      if (!f[6].empty()) parts_.push_back({at, length, std::atoi(f[6].c_str())});
      at += length;
      OH_ArkUI_StyledString_PushTextStyle(styled_, style(spec, f[1], f[2], f[3], f[4], f[5], f[7], f[8]));
      OH_ArkUI_StyledString_AddText(styled_, f[0].c_str());
      OH_ArkUI_StyledString_PopTextStyle(styled_);
    }
  }
  OH_ArkUI_StyledString_PopTextStyle(styled_);
  typography_ = OH_ArkUI_StyledString_CreateTypography(styled_);
}

Paragraph::~Paragraph() {
  if (typography_) OH_Drawing_DestroyTypography(typography_);
  if (styled_) OH_ArkUI_StyledString_Destroy(styled_);
  for (auto* s : styles_) OH_Drawing_DestroyTextStyle(s);
  for (auto* b : brushes_) OH_Drawing_BrushDestroy(b);
  if (gradient_) OH_Drawing_BrushDestroy(gradient_);
  if (paragraph_) OH_Drawing_DestroyTypographyStyle(paragraph_);
}

void Paragraph::layout(float width) {
  if (width == laidOutFor_) return;
  laidOutFor_ = width;
  OH_Drawing_TypographyLayout(typography_, std::isinf(width) ? 1e7 : width * density_);
}

float Paragraph::width() const {
  // whole pixels: a frame that Yoga rounds must not be narrower than the lines
  return std::ceil(OH_Drawing_TypographyGetLongestLine(typography_) - 0.01) / density_;
}

int Paragraph::spanAt(float x, float y) const {
  if (parts_.empty() || laidOutFor_ < 0) return -1;
  const float px = x * density_, py = y * density_;
  OH_Drawing_PositionAndAffinity* hit = OH_Drawing_TypographyGetGlyphPositionAtCoordinateWithCluster(typography_, px, py);
  if (!hit) return -1;
  const size_t position = OH_Drawing_GetPositionFromPositionAndAffinity(hit);
  OH_Drawing_DestroyPositionAndAffinity(hit);
  // the nearest place between two characters: the one on either side that is under the point (not beside the text)
  for (size_t c : {position, position - 1}) {
    if (c == static_cast<size_t>(-1)) continue;
    OH_Drawing_TextBox* box = OH_Drawing_TypographyGetRectsForRange(typography_, c, c + 1, RECT_HEIGHT_STYLE_MAX, RECT_WIDTH_STYLE_TIGHT);
    bool inside = false;
    for (size_t i = 0, n = box ? OH_Drawing_GetSizeOfTextBox(box) : 0; i < n && !inside; i++)
      inside = px >= OH_Drawing_GetLeftFromTextBox(box, i) && px <= OH_Drawing_GetRightFromTextBox(box, i) && py >= OH_Drawing_GetTopFromTextBox(box, i) &&
               py <= OH_Drawing_GetBottomFromTextBox(box, i);
    if (box) OH_Drawing_TypographyDestroyTextBox(box);
    if (!inside) continue;
    for (const Part& p : parts_)
      if (c >= p.from && c < p.from + p.length) return p.id;
    return -1;
  }
  return -1;
}

float Paragraph::height() const { return std::ceil(OH_Drawing_TypographyGetHeight(typography_) - 0.01) / density_; }

float lineWidth(const std::string& text, float size, int weight, bool italic, const std::string& family, float density) {
  OH_Drawing_TypographyStyle* paragraph = OH_Drawing_CreateTypographyStyle();
  OH_Drawing_TypographyCreate* handler = OH_Drawing_CreateTypographyHandler(paragraph, OH_Drawing_GetFontCollectionGlobalInstance());
  OH_Drawing_TextStyle* style = OH_Drawing_CreateTextStyle();
  OH_Drawing_SetTextStyleFontSize(style, size * density);
  OH_Drawing_SetTextStyleFontWeight(style, weightEnum(weight));
  OH_Drawing_SetTextStyleFontStyle(style, italic ? FONT_STYLE_ITALIC : FONT_STYLE_NORMAL);
  const char* families[] = {familyOf(family)};
  OH_Drawing_SetTextStyleFontFamilies(style, 1, families);
  OH_Drawing_TypographyHandlerPushTextStyle(handler, style);
  OH_Drawing_TypographyHandlerAddText(handler, text.c_str());
  OH_Drawing_Typography* typography = OH_Drawing_CreateTypography(handler);
  OH_Drawing_TypographyLayout(typography, 1e7);
  const float width = static_cast<float>(OH_Drawing_TypographyGetMaxIntrinsicWidth(typography)) / density;
  OH_Drawing_DestroyTypography(typography);
  OH_Drawing_DestroyTextStyle(style);
  OH_Drawing_DestroyTypographyHandler(handler);
  OH_Drawing_DestroyTypographyStyle(paragraph);
  return width;
}

void drawLine(OH_Drawing_Canvas* canvas, const std::string& text, float size, int weight, bool italic, const std::string& family, float x, float y,
              int align, int baseline, float strokeWidth, uint32_t argb, float density) {
  if (text.empty()) return;
  OH_Drawing_TypographyStyle* paragraph = OH_Drawing_CreateTypographyStyle();
  OH_Drawing_TypographyCreate* handler = OH_Drawing_CreateTypographyHandler(paragraph, OH_Drawing_GetFontCollectionGlobalInstance());
  OH_Drawing_TextStyle* style = OH_Drawing_CreateTextStyle();
  // in pixels: the canvas goes back to them for the text, which then looks as sharp as elsewhere
  OH_Drawing_SetTextStyleFontSize(style, size * density);
  OH_Drawing_SetTextStyleFontWeight(style, weightEnum(weight));
  OH_Drawing_SetTextStyleFontStyle(style, italic ? FONT_STYLE_ITALIC : FONT_STYLE_NORMAL);
  const char* families[] = {familyOf(family)};
  OH_Drawing_SetTextStyleFontFamilies(style, 1, families);
  OH_Drawing_Pen* pen = nullptr;
  if (strokeWidth > 0) {
    pen = OH_Drawing_PenCreate();
    OH_Drawing_PenSetAntiAlias(pen, true);
    OH_Drawing_PenSetColor(pen, argb);
    OH_Drawing_PenSetWidth(pen, strokeWidth * density);
    OH_Drawing_SetTextStyleForegroundPen(style, pen);
  } else {
    OH_Drawing_SetTextStyleColor(style, argb);
  }
  OH_Drawing_TypographyHandlerPushTextStyle(handler, style);
  OH_Drawing_TypographyHandlerAddText(handler, text.c_str());
  OH_Drawing_Typography* typography = OH_Drawing_CreateTypography(handler);
  OH_Drawing_TypographyLayout(typography, 1e7);
  const double width = OH_Drawing_TypographyGetMaxIntrinsicWidth(typography), height = OH_Drawing_TypographyGetHeight(typography);
  const double left = x * density - (align == 1 ? width / 2 : align == 2 ? width : 0);
  const double top = y * density - (baseline == 1 ? 0 : baseline == 2 ? height / 2 : baseline == 3 ? height : OH_Drawing_TypographyGetAlphabeticBaseline(typography));
  OH_Drawing_CanvasSave(canvas);
  OH_Drawing_CanvasScale(canvas, 1 / density, 1 / density);
  OH_Drawing_TypographyPaint(typography, canvas, left, top);
  OH_Drawing_CanvasRestore(canvas);
  OH_Drawing_DestroyTypography(typography);
  OH_Drawing_DestroyTextStyle(style);
  if (pen) OH_Drawing_PenDestroy(pen);
  OH_Drawing_DestroyTypographyHandler(handler);
  OH_Drawing_DestroyTypographyStyle(paragraph);
}

} // namespace lupine
