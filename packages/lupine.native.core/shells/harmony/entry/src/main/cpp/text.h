#pragma once
// Text with OH_Drawing: one paragraph per text view. The Text node of ArkUI shows the paragraph that was measured
// (NODE_TEXT_CONTENT_WITH_STYLED_STRING), so what Yoga gets and what the screen shows are the same.
#include <arkui/native_node.h>
#include <arkui/styled_string.h>
#include <native_drawing/drawing_brush.h>
#include <native_drawing/drawing_canvas.h>
#include <native_drawing/drawing_text_typography.h>

#include <cstdint>
#include <string>
#include <vector>

namespace lupine {

int parseWeight(const std::string& weight); // 100 ... 900

struct TextSpec {
  std::string text;
  std::string spans; // parts separated by U+001E, their fields by U+001F, see toSpans in src/components.ts
  std::string family;
  float size = 14, lineHeight = 0, letterSpacing = 0; // vp
  int weight = 400, align = 0, lines = 0;             // align: left center right; lines 0: any number
  bool italic = false, underline = false, strike = false;
  uint32_t color = 0xff1c1c1e;
  // textGradient: the letters filled with it (angle as in CSS, colors 0xARGB, stops 0...1); no colors: none
  float gradientAngle = 90;
  std::vector<uint32_t> gradientColors;
  std::vector<float> gradientStops;
};

// A paragraph laid out for a width. Sizes are in vp; the paragraph itself works in pixels.
class Paragraph {
 public:
  Paragraph(const TextSpec& spec, float density);
  ~Paragraph();
  Paragraph(const Paragraph&) = delete;
  Paragraph& operator=(const Paragraph&) = delete;

  // lays it out for this width (INFINITY: one line per line of the text)
  void layout(float width);
  float width() const;  // of the longest line
  float height() const; // of all lines
  float laidOutFor() const { return laidOutFor_; }
  ArkUI_StyledString* styled() const { return styled_; }
  // the id of the part of the text (spanPress) at this point of the laid out paragraph, in vp; -1: none
  int spanAt(float x, float y) const;

 private:
  OH_Drawing_TextStyle* style(const TextSpec& spec, const std::string& color, const std::string& size, const std::string& weight,
                              const std::string& decoration, const std::string& background, const std::string& italic, const std::string& family);
  float density_;
  OH_Drawing_TypographyStyle* paragraph_ = nullptr;
  ArkUI_StyledString* styled_ = nullptr;
  OH_Drawing_Typography* typography_ = nullptr;
  std::vector<OH_Drawing_TextStyle*> styles_;
  std::vector<OH_Drawing_Brush*> brushes_;
  OH_Drawing_Brush* gradient_ = nullptr; // textGradient, for all parts
  float laidOutFor_ = -1;
  struct Part {
    size_t from, length; // UTF-16 code units, as the paragraph counts
    int id;
  };
  std::vector<Part> parts_;
};

// the width of one line, for measureText
float lineWidth(const std::string& text, float size, int weight, bool italic, const std::string& family, float density);

// one line on a canvas in vp, as fillText (strokeWidth 0) or strokeText do. align: left center right;
// baseline: alphabetic top middle bottom
void drawLine(OH_Drawing_Canvas* canvas, const std::string& text, float size, int weight, bool italic, const std::string& family, float x, float y,
              int align, int baseline, float strokeWidth, uint32_t argb, float density);

} // namespace lupine
