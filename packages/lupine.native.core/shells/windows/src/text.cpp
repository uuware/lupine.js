#include "text.h"

#include <d2d1.h>

#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <map>
#include <stdexcept>
#include <tuple>

#include <lupine/host.h>

namespace lupine {

std::wstring toWide(const std::string& s) {
  const int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), nullptr, 0);
  std::wstring w(n, L'\0');
  MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), w.data(), n);
  return w;
}

std::string toUtf8(const std::wstring& w) {
  const int n = WideCharToMultiByte(CP_UTF8, 0, w.data(), static_cast<int>(w.size()), nullptr, 0, nullptr, nullptr);
  std::string s(n, '\0');
  WideCharToMultiByte(CP_UTF8, 0, w.data(), static_cast<int>(w.size()), s.data(), n, nullptr, nullptr);
  return s;
}

int parseWeight(const std::string& w) {
  if (w == "bold") return 700;
  const int n = std::atoi(w.c_str());
  return n ? n : 400;
}

bool toColor(const std::string& css, uint32_t& argb) { return parseColor(css, argb); }

IDWriteFactory* dwrite() {
  static ComPtr<IDWriteFactory> factory;
  if (!factory) DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED, __uuidof(IDWriteFactory), reinterpret_cast<IUnknown**>(factory.GetAddressOf()));
  return factory.Get();
}

namespace {

// The colors of a span.
class Color : public IUnknown {
 public:
  Color(bool own, uint32_t argb, uint32_t background) : own(own), argb(argb), background(background) {}
  const bool own; // otherwise it has that of the text
  const uint32_t argb, background;
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID, void**) override { return E_NOINTERFACE; }
  ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&count_); }
  ULONG STDMETHODCALLTYPE Release() override {
    const LONG n = InterlockedDecrement(&count_);
    if (!n) delete this;
    return n;
  }

 private:
  virtual ~Color() = default;
  LONG count_ = 0;
};

const wchar_t* locale() {
  static wchar_t name[LOCALE_NAME_MAX_LENGTH] = L"";
  if (!name[0] && !GetUserDefaultLocaleName(name, LOCALE_NAME_MAX_LENGTH)) wcscpy(name, L"en-US");
  return name;
}

struct OwnFont {
  ComPtr<IDWriteFontCollection1> collection;
  std::wstring name; // in the file
};
std::map<std::wstring, OwnFont> ownFonts;

std::map<std::tuple<std::wstring, float, int, bool>, ComPtr<IDWriteTextFormat>> formats;
// canvases draw the same words again and again
std::map<std::tuple<std::wstring, std::wstring, float, int, bool>, ComPtr<IDWriteTextLayout>> lines;

std::wstring familyOf(const std::wstring& family) {
  if (auto own = ownFonts.find(family); own != ownFonts.end()) return own->second.name;
  if (family.empty() || family == L"sans-serif" || family == L"system-ui") return L"Segoe UI";
  if (family == L"monospace") return L"Consolas";
  if (family == L"serif") return L"Times New Roman";
  return family;
}

ComPtr<IDWriteTextFormat> makeFormat(const std::wstring& family, float size, int weight, bool italic) {
  auto& format = formats[{family, size, weight, italic}];
  if (!format)
    dwrite()->CreateTextFormat(familyOf(family).c_str(), ownFonts.count(family) ? ownFonts[family].collection.Get() : nullptr, static_cast<DWRITE_FONT_WEIGHT>(weight), italic ? DWRITE_FONT_STYLE_ITALIC : DWRITE_FONT_STYLE_NORMAL,
                               DWRITE_FONT_STRETCH_NORMAL, std::max(size, 0.1f), locale(), &format);
  return format;
}

std::vector<std::wstring> split(const std::wstring& s, wchar_t by) {
  std::vector<std::wstring> out;
  size_t from = 0;
  for (size_t at; (at = s.find(by, from)) != std::wstring::npos; from = at + 1) out.push_back(s.substr(from, at - from));
  out.push_back(s.substr(from));
  return out;
}

struct Span {
  UINT32 from, length;
  std::vector<std::wstring> look; // text color size weight decoration background id style family
};

std::vector<Span> parseSpans(const std::string& spans, std::wstring& text) {
  std::vector<Span> out;
  text.clear();
  for (const std::wstring& part : split(toWide(spans), 0x1e)) {
    auto look = split(part, 0x1f);
    if (look.size() < 6) continue;
    out.push_back({static_cast<UINT32>(text.size()), static_cast<UINT32>(look[0].size()), look});
    text += look[0];
  }
  return out;
}

// (Windows gives nothing if there is no room for all lines)
DWRITE_LINE_METRICS firstLine(IDWriteTextLayout* layout) {
  UINT32 count = 0;
  layout->GetLineMetrics(nullptr, 0, &count);
  std::vector<DWRITE_LINE_METRICS> all(std::max(count, 1u));
  if (FAILED(layout->GetLineMetrics(all.data(), count, &count))) return {};
  return all[0];
}

ComPtr<IDWriteTextLayout> layoutOf(const TextSpec& spec, const std::wstring& text, const std::vector<Span>& spans, float width) {
  ComPtr<IDWriteTextLayout> layout;
  const UINT32 length = static_cast<UINT32>(text.size());
  dwrite()->CreateTextLayout(text.c_str(), length, makeFormat(spec.family, spec.size, spec.weight, spec.italic).Get(), std::max(0.f, width), 1e6f, &layout);
  if (!layout) return layout;
  const DWRITE_TEXT_RANGE all = {0, length};
  layout->SetTextAlignment(spec.align == 1 ? DWRITE_TEXT_ALIGNMENT_CENTER : spec.align == 2 ? DWRITE_TEXT_ALIGNMENT_TRAILING : DWRITE_TEXT_ALIGNMENT_LEADING);
  if (!spec.wrap) layout->SetWordWrapping(DWRITE_WORD_WRAPPING_NO_WRAP);
  if (spec.underline) layout->SetUnderline(TRUE, all);
  if (spec.strike) layout->SetStrikethrough(TRUE, all);
  if (spec.letterSpacing != 0) {
    ComPtr<IDWriteTextLayout1> more;
    if (SUCCEEDED(layout.As(&more))) more->SetCharacterSpacing(0, spec.letterSpacing, 0, all);
  }
  for (const Span& s : spans) {
    if (s.from >= length) break;
    const DWRITE_TEXT_RANGE r = {s.from, std::min(s.length, length - s.from)};
    uint32_t argb = 0, background = 0;
    const bool own = !s.look[1].empty() && toColor(toUtf8(s.look[1]), argb);
    if (!s.look[5].empty()) toColor(toUtf8(s.look[5]), background);
    if (own || background) {
      ComPtr<Color> color = new Color(own, argb, background);
      layout->SetDrawingEffect(color.Get(), r);
    }
    if (!s.look[2].empty()) layout->SetFontSize(std::max(0.1f, std::wcstof(s.look[2].c_str(), nullptr)), r);
    if (!s.look[3].empty()) layout->SetFontWeight(static_cast<DWRITE_FONT_WEIGHT>(parseWeight(toUtf8(s.look[3]))), r);
    if (s.look.size() > 8 && !s.look[7].empty()) layout->SetFontStyle(s.look[7] == L"italic" ? DWRITE_FONT_STYLE_ITALIC : DWRITE_FONT_STYLE_NORMAL, r);
    if (s.look.size() > 8 && !s.look[8].empty()) {
      layout->SetFontCollection(ownFonts.count(s.look[8]) ? ownFonts[s.look[8]].collection.Get() : nullptr, r);
      layout->SetFontFamilyName(familyOf(s.look[8]).c_str(), r);
    }
    if (s.look[4] == L"underline") layout->SetUnderline(TRUE, r);
    if (s.look[4] == L"line-through") layout->SetStrikethrough(TRUE, r);
  }
  if (spec.lineHeight > 0) {
    // the text in the middle of its line
    const DWRITE_LINE_METRICS line = firstLine(layout.Get());
    layout->SetLineSpacing(DWRITE_LINE_SPACING_METHOD_UNIFORM, spec.lineHeight, line.baseline + (spec.lineHeight - (line.height > 0 ? line.height : spec.size)) / 2);
  }
  return layout;
}

UINT32 linesOf(IDWriteTextLayout* layout) {
  DWRITE_TEXT_METRICS m = {};
  layout->GetMetrics(&m);
  return m.lineCount;
}

} // namespace

std::wstring fontName(const std::wstring& family) { return familyOf(family); }

void addFont(const std::wstring& family, const std::wstring& file, const uint8_t* data, size_t size) {
  if (!data && GetFileAttributesW(file.c_str()) == INVALID_FILE_ATTRIBUTES) throw std::runtime_error("no such file: " + toUtf8(file));
  ComPtr<IDWriteFactory5> factory; // Windows 10 1703
  ComPtr<IDWriteFontSetBuilder1> builder;
  ComPtr<IDWriteFontFile> source;
  ComPtr<IDWriteFontSet> set;
  ComPtr<IDWriteFontFamily> found;
  ComPtr<IDWriteLocalizedStrings> names;
  const auto fromMemory = [&] {
    static ComPtr<IDWriteInMemoryFontFileLoader> loader;
    if (!loader && (FAILED(factory->CreateInMemoryFontFileLoader(&loader)) || FAILED(factory->RegisterFontFileLoader(loader.Get())))) throw std::runtime_error("no fonts from memory");
    return loader.Get();
  };
  OwnFont font;
  wchar_t name[256] = L"";
  if (FAILED(dwrite()->QueryInterface(IID_PPV_ARGS(&factory))) || FAILED(factory->CreateFontSetBuilder(&builder)) ||
      FAILED(data ? fromMemory()->CreateInMemoryFontFileReference(factory.Get(), data, static_cast<UINT32>(size), nullptr, &source) : factory->CreateFontFileReference(file.c_str(), nullptr, &source)) ||
      FAILED(builder->AddFontFile(source.Get())) || FAILED(builder->CreateFontSet(&set)) || FAILED(factory->CreateFontCollectionFromFontSet(set.Get(), &font.collection)) ||
      !font.collection->GetFontFamilyCount() || FAILED(static_cast<IDWriteFontCollection*>(font.collection.Get())->GetFontFamily(0, &found)) || FAILED(found->GetFamilyNames(&names)) || FAILED(names->GetString(0, name, 256)))
    throw std::runtime_error("not a font file: " + toUtf8(file));
  font.name = name;
  // for the text field, which is drawn by GDI
  DWORD count = 0;
  if (data) AddFontMemResourceEx(const_cast<uint8_t*>(data), static_cast<DWORD>(size), nullptr, &count);
  else AddFontResourceExW(file.c_str(), FR_PRIVATE, nullptr);
  ownFonts[family] = font;
  formats.clear();
  lines.clear();
}

std::wstring plainText(const TextSpec& spec) {
  std::wstring text = spec.text;
  if (!spec.spans.empty()) parseSpans(spec.spans, text);
  return text;
}

int spanAt(const TextSpec& spec, IDWriteTextLayout* layout, float x, float y) {
  CharBox box;
  bool inside = false;
  if (!hitText(layout, x, y, box, inside) || !inside) return -1;
  std::wstring text;
  for (const Span& s : parseSpans(spec.spans, text))
    if (box.at >= s.from && box.at < s.from + s.length) return s.look.size() > 6 && !s.look[6].empty() ? std::wcstol(s.look[6].c_str(), nullptr, 10) : -1;
  return -1;
}

ComPtr<IDWriteTextLayout> makeLayout(const TextSpec& spec, float width) {
  std::wstring text = spec.text;
  std::vector<Span> spans;
  if (!spec.spans.empty()) spans = parseSpans(spec.spans, text);
  auto layout = layoutOf(spec, text, spans, width);
  if (!layout || spec.lines <= 0 || linesOf(layout.Get()) <= static_cast<UINT32>(spec.lines)) return layout;
  // the longest start of the text that fits with an ellipsis
  size_t low = 0, high = text.size();
  auto cut = [&](size_t n) {
    if (n && n < text.size() && IS_HIGH_SURROGATE(text[n - 1])) n--;
    while (n && (text[n - 1] == L' ' || text[n - 1] == L'\n')) n--;
    return layoutOf(spec, text.substr(0, n) + L"\x2026", spans, width);
  };
  while (low + 1 < high) {
    const size_t middle = (low + high) / 2;
    auto attempt = cut(middle);
    if (attempt && linesOf(attempt.Get()) <= static_cast<UINT32>(spec.lines)) low = middle;
    else high = middle;
  }
  return cut(low);
}

TextSize sizeOf(IDWriteTextLayout* layout) {
  DWRITE_TEXT_METRICS m = {};
  layout->GetMetrics(&m);
  return {m.widthIncludingTrailingWhitespace, m.height, firstLine(layout).baseline};
}

namespace {

// Lives on the stack.
class Sink : public IDWriteTextRenderer {
 public:
  HRESULT STDMETHODCALLTYPE DrawUnderline(void*, FLOAT, FLOAT, const DWRITE_UNDERLINE*, IUnknown*) override { return S_OK; }
  HRESULT STDMETHODCALLTYPE DrawStrikethrough(void*, FLOAT, FLOAT, const DWRITE_STRIKETHROUGH*, IUnknown*) override { return S_OK; }
  HRESULT STDMETHODCALLTYPE DrawInlineObject(void*, FLOAT, FLOAT, IDWriteInlineObject*, BOOL, BOOL, IUnknown*) override { return S_OK; }
  HRESULT STDMETHODCALLTYPE IsPixelSnappingDisabled(void*, BOOL* disabled) override {
    *disabled = TRUE;
    return S_OK;
  }
  HRESULT STDMETHODCALLTYPE GetCurrentTransform(void*, DWRITE_MATRIX* m) override {
    *m = {1, 0, 0, 1, 0, 0};
    return S_OK;
  }
  HRESULT STDMETHODCALLTYPE GetPixelsPerDip(void*, FLOAT* n) override {
    *n = 1;
    return S_OK;
  }
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID, void**) override { return E_NOINTERFACE; }
  ULONG STDMETHODCALLTYPE AddRef() override { return 1; }
  ULONG STDMETHODCALLTYPE Release() override { return 1; }
};

class Boxes : public Sink {
 public:
  std::vector<CharBox> boxes; // y: the baseline

  HRESULT STDMETHODCALLTYPE DrawGlyphRun(void*, FLOAT x, FLOAT y, DWRITE_MEASURING_MODE, const DWRITE_GLYPH_RUN* run, const DWRITE_GLYPH_RUN_DESCRIPTION* text, IUnknown*) override {
    const bool backwards = run->bidiLevel & 1;
    // characters that share glyphs are one box
    for (UINT32 i = 0; i < text->stringLength;) {
      UINT32 next = i + 1;
      while (next < text->stringLength && text->clusterMap[next] == text->clusterMap[i]) next++;
      const UINT32 end = next < text->stringLength ? text->clusterMap[next] : run->glyphCount;
      float width = 0;
      for (UINT32 g = text->clusterMap[i]; g < end; g++) width += run->glyphAdvances[g];
      if (backwards) x -= width;
      boxes.push_back({text->textPosition + i, next - i, x, y, width, 0});
      if (!backwards) x += width;
      i = next;
    }
    return S_OK;
  }
};

class Renderer : public Sink {
 public:
  Renderer(Painter& painter, uint32_t argb, float strokeWidth = 0) : painter_(painter), argb_(argb), stroke_(strokeWidth) {}

  HRESULT STDMETHODCALLTYPE DrawGlyphRun(void*, FLOAT x, FLOAT y, DWRITE_MEASURING_MODE mode, const DWRITE_GLYPH_RUN* run, const DWRITE_GLYPH_RUN_DESCRIPTION* text, IUnknown* effect) override {
    const auto* look = static_cast<Color*>(effect);
    const uint32_t argb = colorOf(effect);
    if (look && look->background) {
      DWRITE_FONT_METRICS m;
      run->fontFace->GetMetrics(&m);
      float width = 0;
      for (UINT32 i = 0; i < run->glyphCount; i++) width += run->glyphAdvances[i];
      const float k = run->fontEmSize / m.designUnitsPerEm;
      painter_.fillRect(x, y - m.ascent * k, width, (m.ascent + m.descent) * k, Paint(look->background));
    }
    if (stroke_ > 0) {
      painter_.strokeGlyphs(*run, x, y, stroke_, argb);
      return S_OK;
    }
    // emoji have layers in their own colors
    static ComPtr<IDWriteFactory2> colors = [] {
      ComPtr<IDWriteFactory2> f;
      dwrite()->QueryInterface(IID_PPV_ARGS(&f));
      return f;
    }();
    ComPtr<IDWriteColorGlyphRunEnumerator> layers;
    if (colors && SUCCEEDED(colors->TranslateColorGlyphRun(x, y, run, text, mode, nullptr, 0, &layers)) && layers) {
      for (BOOL more = FALSE; SUCCEEDED(layers->MoveNext(&more)) && more;) {
        const DWRITE_COLOR_GLYPH_RUN* layer;
        if (FAILED(layers->GetCurrentRun(&layer))) break;
        const auto& c = layer->runColor;
        const auto byte = [](float v) { return static_cast<uint32_t>(std::clamp(v, 0.f, 1.f) * 255 + 0.5f); };
        painter_.glyphs(layer->glyphRun, layer->baselineOriginX, layer->baselineOriginY,
                        layer->paletteIndex == 0xffff ? argb : byte(c.a * (argb >> 24) / 255.f) << 24 | byte(c.r) << 16 | byte(c.g) << 8 | byte(c.b));
      }
      return S_OK;
    }
    painter_.glyphs(*run, x, y, argb);
    return S_OK;
  }
  HRESULT STDMETHODCALLTYPE DrawUnderline(void*, FLOAT x, FLOAT y, const DWRITE_UNDERLINE* u, IUnknown* effect) override { return line(x, y + u->offset, u->width, u->thickness, effect); }
  HRESULT STDMETHODCALLTYPE DrawStrikethrough(void*, FLOAT x, FLOAT y, const DWRITE_STRIKETHROUGH* s, IUnknown* effect) override { return line(x, y + s->offset, s->width, s->thickness, effect); }

 private:
  HRESULT line(float x, float y, float w, float h, IUnknown* effect) {
    painter_.fillRect(x, y, w, std::max(h, 1.f), Paint(colorOf(effect)));
    return S_OK;
  }
  uint32_t colorOf(IUnknown* effect) const { return effect && static_cast<Color*>(effect)->own ? static_cast<Color*>(effect)->argb : argb_; }
  Painter& painter_;
  uint32_t argb_;
  float stroke_;
};

} // namespace

std::vector<CharBox> charBoxes(IDWriteTextLayout* layout) {
  Boxes sink;
  layout->Draw(nullptr, &sink, 0, 0);
  UINT32 count = 0;
  layout->GetLineMetrics(nullptr, 0, &count);
  std::vector<DWRITE_LINE_METRICS> lines(count);
  layout->GetLineMetrics(lines.data(), count, &count);
  for (CharBox& box : sink.boxes) {
    float top = 0;
    size_t i = 0;
    while (i + 1 < lines.size() && box.y >= top + lines[i].height) top += lines[i++].height;
    box.y = top;
    box.height = lines.empty() ? 0 : lines[i].height;
  }
  return std::move(sink.boxes);
}

bool hitText(IDWriteTextLayout* layout, float x, float y, CharBox& box, bool& inside) {
  const auto distance = [](float v, float from, float size) { return v < from ? from - v : v > from + size ? v - from - size : 0.f; };
  float best = INFINITY;
  for (const CharBox& b : charBoxes(layout)) {
    // the line counts more than the place in it
    const float d = distance(y, b.y, b.height) * 10000 + distance(x, b.x, b.width);
    if (d >= best) continue;
    best = d;
    box = b;
  }
  inside = best == 0;
  return best < INFINITY;
}

void drawLayout(Painter& painter, IDWriteTextLayout* layout, float x, float y, uint32_t argb) {
  Renderer renderer(painter, argb);
  layout->Draw(nullptr, &renderer, x, y);
}

namespace {

IDWriteTextLayout* lineLayout(const LineSpec& spec) {
  if (lines.size() > 1000) lines.clear();
  auto& layout = lines[{spec.text, spec.family, spec.size, spec.weight, spec.italic}];
  if (!layout) {
    TextSpec t;
    t.text = spec.text;
    t.family = spec.family;
    t.size = spec.size;
    t.weight = spec.weight;
    t.italic = spec.italic;
    t.wrap = false;
    layout = makeLayout(t, 1e6f);
  }
  return layout.Get();
}

} // namespace

float lineWidth(const LineSpec& spec) {
  IDWriteTextLayout* layout = lineLayout(spec);
  return layout ? sizeOf(layout).width : 0;
}

void drawLine(Painter& painter, const LineSpec& spec, float x, float y, int align, int baseline, float strokeWidth, uint32_t argb) {
  IDWriteTextLayout* layout = lineLayout(spec);
  if (!layout) return;
  const TextSize s = sizeOf(layout);
  x -= align == 1 ? s.width / 2 : align == 2 ? s.width : 0;
  y -= baseline == 1 ? 0 : baseline == 2 ? s.height / 2 : baseline == 3 ? s.height : s.ascent;
  Renderer renderer(painter, argb, strokeWidth);
  layout->Draw(nullptr, &renderer, x, y);
}

// ---- the part of Painter that needs DirectWrite

bool SoftPainter::glyphMask(const DWRITE_GLYPH_RUN& run, float x, float y, Mask& mask) const {
  const Matrix& m = state.matrix;
  ComPtr<IDWriteGlyphRunAnalysis> analysis;
  float px, py;
  m.map(x, y, px, py);
  // a baseline between two pixels looks blurred
  py = std::round(py);
  const DWRITE_MATRIX stretch = {m.a / m.d, 0, 0, 1, 0, 0};
  dwrite()->CreateGlyphRunAnalysis(&run, m.d, m.a == m.d ? nullptr : &stretch, DWRITE_RENDERING_MODE_CLEARTYPE_NATURAL_SYMMETRIC, DWRITE_MEASURING_MODE_NATURAL, px / m.a, py / m.d, &analysis);
  RECT r = {};
  if (!analysis || FAILED(analysis->GetAlphaTextureBounds(DWRITE_TEXTURE_CLEARTYPE_3x1, &r)) || r.left >= r.right || r.top >= r.bottom) return false;
  const size_t n = static_cast<size_t>(r.right - r.left) * (r.bottom - r.top);
  std::vector<uint8_t> rgb(n * 3);
  if (FAILED(analysis->CreateAlphaTexture(DWRITE_TEXTURE_CLEARTYPE_3x1, &r, rgb.data(), static_cast<UINT32>(rgb.size())))) return false;
  mask.box = {r.left, r.top, r.right, r.bottom};
  mask.data.resize(n);
  for (size_t i = 0; i < n; i++) mask.data[i] = static_cast<uint8_t>((rgb[i * 3] + rgb[i * 3 + 1] + rgb[i * 3 + 2] + 1) / 3);
  return true;
}

namespace {

class Outline : public ID2D1SimplifiedGeometrySink {
 public:
  Path path;
  void STDMETHODCALLTYPE BeginFigure(D2D1_POINT_2F p, D2D1_FIGURE_BEGIN) noexcept override { path.insert(path.end(), {0, p.x, p.y}); }
  void STDMETHODCALLTYPE AddLines(const D2D1_POINT_2F* p, UINT32 n) noexcept override {
    for (UINT32 i = 0; i < n; i++) path.insert(path.end(), {1, p[i].x, p[i].y});
  }
  void STDMETHODCALLTYPE AddBeziers(const D2D1_BEZIER_SEGMENT* b, UINT32 n) noexcept override {
    for (UINT32 i = 0; i < n; i++)
      path.insert(path.end(), {2, b[i].point1.x, b[i].point1.y, b[i].point2.x, b[i].point2.y, b[i].point3.x, b[i].point3.y});
  }
  void STDMETHODCALLTYPE EndFigure(D2D1_FIGURE_END) noexcept override { path.push_back(3); }
  void STDMETHODCALLTYPE SetFillMode(D2D1_FILL_MODE) noexcept override {}
  void STDMETHODCALLTYPE SetSegmentFlags(D2D1_PATH_SEGMENT) noexcept override {}
  HRESULT STDMETHODCALLTYPE Close() noexcept override { return S_OK; }
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID, void**) override { return E_NOINTERFACE; }
  ULONG STDMETHODCALLTYPE AddRef() override { return 1; }
  ULONG STDMETHODCALLTYPE Release() override { return 1; }
};

// They take long to get.
const Path& glyphOutline(IDWriteFontFace* face, float size, UINT16 glyph) {
  struct Cached {
    ComPtr<IDWriteFontFace> face;
    Path path;
  };
  static std::map<std::tuple<IDWriteFontFace*, float, UINT16>, Cached> cache;
  if (cache.size() > 2000) cache.clear();
  auto [it, added] = cache.try_emplace({face, size, glyph});
  if (added) {
    it->second.face = face;
    Outline outline;
    face->GetGlyphRunOutline(size, &glyph, nullptr, nullptr, 1, FALSE, FALSE, &outline);
    it->second.path = std::move(outline.path);
  }
  return it->second.path;
}

} // namespace

Path Painter::glyphPath(const DWRITE_GLYPH_RUN& run, float x, float y) {
  Path out;
  for (UINT32 i = 0; i < run.glyphCount; i++) {
    const bool backwards = run.bidiLevel & 1;
    if (backwards) x -= run.glyphAdvances[i];
    const DWRITE_GLYPH_OFFSET offset = run.glyphOffsets ? run.glyphOffsets[i] : DWRITE_GLYPH_OFFSET{0, 0};
    const float dx = x + offset.advanceOffset, dy = y - offset.ascenderOffset;
    const Path& p = glyphOutline(run.fontFace, run.fontEmSize, run.glyphIndices[i]);
    for (size_t k = 0; k < p.size();) {
      const int numbers = p[k] == 2 ? 6 : p[k] == 3 ? 0 : 2;
      out.push_back(p[k++]);
      for (int n = 0; n < numbers; n++, k++) out.push_back(p[k] + (n % 2 ? dy : dx));
    }
    if (!backwards) x += run.glyphAdvances[i];
  }
  return out;
}

void SoftPainter::strokeGlyphs(const DWRITE_GLYPH_RUN& run, float x, float y, float width, uint32_t argb) {
  Stroke s;
  s.width = width;
  s.join = 1;
  stroke(glyphPath(run, x, y), s, Paint(argb));
}

} // namespace lupine
