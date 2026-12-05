#pragma once
// Text with DirectWrite: layouts for the views, single lines for the canvas.
#ifndef UNICODE
#define UNICODE
#define _UNICODE
#endif
#include <windows.h>
#include <dwrite_3.h>
#include <wrl/client.h>

#include <string>
#include "painter.h"

namespace lupine {

using Microsoft::WRL::ComPtr;

std::wstring toWide(const std::string& s);
std::string toUtf8(const std::wstring& s);
int parseWeight(const std::string& weight);
bool toColor(const std::string& css, uint32_t& argb);

IDWriteFactory* dwrite();

// a font file of the app under a name; throws std::runtime_error
void addFont(const std::wstring& family, const std::wstring& file, const uint8_t* data = nullptr, size_t size = 0);
// the installed name of a font
std::wstring fontName(const std::wstring& family);

struct TextSpec {
  std::wstring text;
  std::string spans; // see toSpans in src/components.ts
  std::wstring family;
  float size = 14, lineHeight = 0, letterSpacing = 0;
  int weight = 400, align = 0, lines = 0; // left center right; 0: any number
  bool italic = false, underline = false, strike = false, wrap = true;
};

// A paragraph of at most this width. What doesn't fit into its lines ends with an ellipsis.
ComPtr<IDWriteTextLayout> makeLayout(const TextSpec& spec, float width);
// without the looks of its parts
std::wstring plainText(const TextSpec& spec);
// the id of the part at a point of a layout, -1: none
int spanAt(const TextSpec& spec, IDWriteTextLayout* layout, float x, float y);
// where the characters are
struct CharBox {
  UINT32 at, length;
  float x, y, width, height;
};
std::vector<CharBox> charBoxes(IDWriteTextLayout* layout);
// the character at a point or the nearest one in its line; false: there is no text. inside: it is on it
bool hitText(IDWriteTextLayout* layout, float x, float y, CharBox& box, bool& inside);
struct TextSize {
  float width, height, ascent; // ascent: of the first line
};
TextSize sizeOf(IDWriteTextLayout* layout);
void drawLayout(Painter& painter, IDWriteTextLayout* layout, float x, float y, uint32_t argb);

// one line, for the canvas; strokeWidth 0: filled
struct LineSpec {
  std::wstring text, family;
  float size = 10;
  int weight = 400;
  bool italic = false;
};
float lineWidth(const LineSpec& spec);
// align: left center right; baseline: alphabetic top middle bottom
void drawLine(Painter& painter, const LineSpec& spec, float x, float y, int align, int baseline, float strokeWidth, uint32_t argb);

} // namespace lupine
