#include "host.h"

#include <shellapi.h>

#include <algorithm>
#include <cstdio>
#include <cstring>
#include <stdexcept>
#include <thread>

#include <lupine/path.h>
#include "device.h"
#include "pack.h"
#include "services.h"
#include "websocket.h"

namespace lupine {

namespace {

constexpr UINT kTaskMessage = WM_APP + 1;
const wchar_t kViewClass[] = L"LupineView";

std::unordered_map<std::string, ModuleView::Make>& moduleViews() {
  static std::unordered_map<std::string, ModuleView::Make> list = {{"gl.view", makeGLView}};
  return list;
}

// folders and stored values: the name of the app, not the title of the window, which setTitle changes
std::wstring appName(HWND) { return L"" LUPINE_APP_TITLE; }

} // namespace

void addModuleView(const std::string& type, ModuleView::Make make) { moduleViews()[type] = std::move(make); }

WinHost::WinHost(HINSTANCE instance, HWND window, float scale)
    : instance_(instance), window_(window), scale_(scale),
      images_([this](std::function<void()> task) { post(std::move(task)); }, [this](const std::string& src, const std::string& headers, std::vector<uint8_t>& data, std::string& error) { return readSource(src, headers, data, error); }) {
  CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
  WNDCLASSW cls = {};
  cls.style = CS_DBLCLKS;
  cls.lpfnWndProc = rootProc;
  cls.hInstance = instance;
  cls.hCursor = LoadCursor(nullptr, IDC_ARROW);
  cls.lpszClassName = kViewClass;
  RegisterClassW(&cls);
  root_ = CreateWindowExW(0, kViewClass, L"", WS_CHILD | WS_VISIBLE | WS_CLIPCHILDREN, 0, 0, 0, 0, window, nullptr, instance, this);
  gpu_ = Gpu::open(root_);
  auto v = std::make_unique<View>();
  v->id = Runtime::kRoot;
  v->type = "view";
  v->hasBackground = true;
  v->background = 0xffffffff;
  views_[Runtime::kRoot] = std::move(v);
}

void WinHost::resize(int width, int height) {
  SetWindowPos(root_, nullptr, 0, 0, width, height, SWP_NOZORDER | SWP_NOACTIVATE);
  if (width == width_ && height == height_) return;
  width_ = width;
  height_ = height;
  view(Runtime::kRoot).frame = {0, 0, width / scale_, height / scale_};
  if (gpu_) {
    if (!gpu_->resize(width, height)) deviceLost();
    return redraw();
  }
  if (!buffer_) buffer_ = CreateCompatibleDC(nullptr);
  BITMAPINFOHEADER info = {sizeof info, std::max(1, width), -std::max(1, height), 1, 32, BI_RGB};
  void* bits = nullptr;
  HBITMAP bitmap = CreateDIBSection(buffer_, reinterpret_cast<BITMAPINFO*>(&info), DIB_RGB_COLORS, &bits, nullptr, 0);
  SelectObject(buffer_, bitmap);
  if (bitmap_) DeleteObject(bitmap_);
  bitmap_ = bitmap;
  pixels_ = static_cast<uint32_t*>(bits);
  redraw();
}

View* WinHost::find(int id) {
  auto it = views_.find(id);
  return it == views_.end() ? nullptr : it->second.get();
}

void WinHost::createView(int node, const std::string& type) {
  auto v = std::make_unique<View>();
  v->id = node;
  v->type = type;
  const auto send = [this, node](const char* event, Value payload) {
    if (View* me = find(node); me && me->on(event)) emit(node, event, payload);
  };
  if (type == "video") v->embedded = makeVideo(root_, send);
  else if (type == "webview") v->embedded = makeWeb(root_, send);
  else if (type.find('.') != std::string::npos) {
    auto make = moduleViews().find(type);
    if (make == moduleViews().end()) throw std::runtime_error("no view " + type + " on windows");
    v->module = make->second({send,
                              [this, node] {
                                if (View* me = find(node)) redraw(*me);
                              },
                              [this, node](std::function<void()> task) {
                                post([this, node, task] {
                                  if (find(node)) task();
                                });
                              },
                              scale_});
  }
  views_[node] = std::move(v);
}

void WinHost::destroyView(int node) {
  View* v = find(node);
  if (!v) return;
  if (v->edit) {
    HWND edit = v->edit;
    v->edit = nullptr;
    if (GetFocus() == edit) SetFocus(root_);
    DestroyWindow(edit);
  }
  if (editing_ == node) editing_ = 0;
  if (focus_ == node) focus_ = 0;
  if (selected_ == node) selected_ = 0;
  const std::wstring temporary = v->temporary;
  views_.erase(node);
  if (!temporary.empty()) DeleteFileW(temporary.c_str());
}

void WinHost::insertView(int parent, int child, int index) {
  View &p = view(parent), &c = view(child);
  if (c.parent) c.parent->children.erase(std::find(c.parent->children.begin(), c.parent->children.end(), &c));
  c.parent = &p;
  p.children.insert(p.children.begin() + index, &c);
  redraw();
}

void WinHost::detachView(int parent, int child) {
  View &p = view(parent), &c = view(child);
  p.children.erase(std::find(p.children.begin(), p.children.end(), &c));
  c.parent = nullptr;
  redraw();
}

namespace {

// "linear-gradient(135deg, #fff 0%, #000)"
std::vector<Paint::Stop> parseGradient(const std::string& css, float& angle) {
  std::vector<Paint::Stop> stops;
  if (css.compare(0, 16, "linear-gradient(") != 0) return stops;
  std::vector<std::string> parts;
  int depth = 0;
  std::string part;
  for (char c : css.substr(16, css.size() - 17) + ",") {
    if (c == '(') depth++;
    if (c == ')') depth--;
    if (c == ',' && depth == 0) {
      const size_t from = part.find_first_not_of(' '), to = part.find_last_not_of(' ');
      parts.push_back(from == std::string::npos ? "" : part.substr(from, to - from + 1));
      part.clear();
    } else {
      part += c;
    }
  }
  static const std::pair<const char*, float> sides[] = {{"to top", 0.f}, {"to right", 90.f}, {"to bottom", 180.f}, {"to left", 270.f}, {"to bottom right", 135.f}, {"to top right", 45.f}, {"to bottom left", 225.f}, {"to top left", 315.f}};
  angle = 180;
  bool direction = parts[0].size() > 3 && parts[0].compare(parts[0].size() - 3, 3, "deg") == 0;
  if (direction) angle = std::strtof(parts[0].c_str(), nullptr);
  for (auto& s : sides)
    if (parts[0] == s.first) {
      angle = s.second;
      direction = true;
    }
  if (direction) parts.erase(parts.begin());
  for (size_t i = 0; i < parts.size(); i++) {
    const size_t space = parts[i].rfind(' ');
    const bool percent = space != std::string::npos && parts[i].back() == '%';
    Paint::Stop stop = {percent ? std::strtof(parts[i].c_str() + space, nullptr) / 100 : parts.size() > 1 ? static_cast<float>(i) / (parts.size() - 1) : 0, 0};
    toColor(percent ? parts[i].substr(0, space) : parts[i], stop.color);
    stops.push_back(stop);
  }
  if (stops.size() < 2) stops.clear();
  return stops;
}

// "0 4px 12px rgba(0,0,0,0.2)"
bool parseShadow(const std::string& css, float v[3], uint32_t& color) {
  const char* p = css.c_str();
  int n = 0;
  v[0] = v[1] = v[2] = 0;
  for (; n < 4; n++) {
    char* end;
    const float d = std::strtof(p, &end);
    if (end == p) break;
    if (n < 3) v[n] = d;
    p = end;
    while (*p == 'p' || *p == 'x' || *p == ' ') p++;
  }
  if (!toColor(p, color)) color = 0x4d000000;
  return n >= 2;
}

} // namespace

// How a view looks; true if the property is one of these.
bool WinHost::setLook(View& v, const std::string& name, const Value& value) {
  static const char* const corners[] = {"borderTopLeftRadius", "borderTopRightRadius", "borderBottomRightRadius", "borderBottomLeftRadius"};
  if (name == "backgroundColor") {
    v.hasBackground = toColor(toString(value), v.background) && (v.background >> 24);
    if (v.id == Runtime::kRoot && !v.hasBackground) {
      v.hasBackground = true;
      v.background = 0xffffffff;
    }
  } else if (name == "backgroundImage") v.gradient = parseGradient(toString(value), v.gradientAngle);
  else if (name == "boxShadow") {
    float s[3];
    v.hasShadow = parseShadow(toString(value), s, v.shadowColor);
    v.shadowX = s[0];
    v.shadowY = s[1];
    v.shadowBlur = s[2];
    v.shadow = nullptr;
  } else if (name == "borderColor") {
    if (!toColor(toString(value), v.border)) v.border = 0;
  } else if (name == "borderWidth") v.borderWidth = static_cast<float>(toNumber(value));
  else if (name == "borderRadius") {
    v.radius = static_cast<float>(toNumber(value));
    v.shadow = nullptr;
  } else if (auto it = std::find(std::begin(corners), std::end(corners), name); it != std::end(corners)) {
    v.corners[it - corners] = static_cast<float>(toNumber(value, -1));
    v.shadow = nullptr;
  } else if (name == "overflow") v.clip = toString(value) == "hidden";
  else if (name == "opacity") v.opacity.go(static_cast<float>(toNumber(value, 1)), v.parent ? v.transition : 0);
  else if (name == "scale") v.scale.go(static_cast<float>(toNumber(value, 1)), v.parent ? v.transition : 0);
  else if (name == "scaleX") v.scaleX.go(static_cast<float>(toNumber(value, 1)), v.parent ? v.transition : 0);
  else if (name == "scaleY") v.scaleY.go(static_cast<float>(toNumber(value, 1)), v.parent ? v.transition : 0);
  else if (name == "rotate") v.rotate = static_cast<float>(toNumber(value));
  else if (name == "rotateX") v.rotateX = static_cast<float>(toNumber(value));
  else if (name == "rotateY") v.rotateY = static_cast<float>(toNumber(value));
  else if (name == "transition") v.transition = toNumber(value);
  else if (name == "hidden") v.hidden = toBool(value);
  else return false;
  if (v.opacity.ms > 0 || v.scale.ms > 0 || v.scaleX.ms > 0 || v.scaleY.ms > 0) startTicking();
  return true;
}

bool WinHost::setTextProp(View& v, const std::string& name, const Value& value) {
  TextSpec& s = v.spec;
  if (v.id == selected_ && (name == "text" || name == "spans")) clearSelection();
  if (name == "text" || name == "title") {
    s.text = toWide(toString(value));
    s.spans.clear();
  } else if (name == "spans") s.spans = toString(value);
  else if (name == "fontSize") s.size = static_cast<float>(toNumber(value, 14));
  else if (name == "fontWeight") s.weight = parseWeight(toString(value));
  else if (name == "fontStyle") s.italic = toString(value) == "italic";
  else if (name == "fontFamily") s.family = toWide(toString(value));
  else if (name == "lineHeight") s.lineHeight = static_cast<float>(toNumber(value));
  else if (name == "letterSpacing") s.letterSpacing = static_cast<float>(toNumber(value));
  else if (name == "textDecorationLine") {
    s.underline = toString(value) == "underline";
    s.strike = toString(value) == "line-through";
  } else if (name == "textAlign") s.align = toString(value) == "center" ? 1 : toString(value) == "right" ? 2 : 0;
  else if (name == "numberOfLines") s.lines = toInt(value);
  else if (name == "color") v.hasColor = toColor(toString(value), v.color);
  else if (name == "textGradient") v.textGradient = parseGradient(toString(value), v.textAngle);
  else return false;
  v.layout = nullptr;
  if (v.edit) openEdit(v); // the font
  contentSizeLater(v);
  return true;
}

void WinHost::setProp(int node, const std::string& name, const Value& value) {
  View& v = view(node);
  if (v.module && !isCommonProp(name)) return v.module->setProp(name, value);
  if (name == "value") {
    if (v.isInput()) writeInput(v, toWide(toString(value)));
    else v.number = v.type == "switch" ? toBool(value) : toNumber(value);
  } else if (name == "headers") {
    v.headers = toString(value);
    if (!v.src.empty() && v.embedded) loadVideo(v);
    else if (!v.src.empty()) setSource(v, std::string(v.src));
  } else if (v.type == "video" && name == "src") {
    v.src = toString(value);
    loadVideo(v);
  } else if (v.embedded && (name == "src" || name == "html" || name == "paused" || name == "muted" || name == "loop" || name == "resizeMode")) {
    v.embedded->setProp(name, value);
  } else if (name == "min") v.min = toNumber(value);
  else if (name == "max") v.max = toNumber(value, 1);
  else if (name == "step") v.step = toNumber(value);
  else if (name == "path") {
    v.path.clear();
    eachPathCommand(
        toString(value), [&](float x, float y) { v.path.insert(v.path.end(), {0, x, y}); }, [&](float x, float y) { v.path.insert(v.path.end(), {1, x, y}); },
        [&](float a, float b, float c, float d, float x, float y) { v.path.insert(v.path.end(), {2, a, b, c, d, x, y}); }, [&] { v.path.push_back(3); });
  } else if (name == "fill") v.filled = toBool(value);
  else if (name == "strokeWidth") v.strokeWidth = static_cast<float>(toNumber(value, 2));
  else if (name == "src") setSource(v, toString(value));
  else if (name == "resizeMode") v.mode = toString(value);
  else if (name == "tintColor") v.tinted = toColor(toString(value), v.tint);
  else if (name == "size") v.number = toString(value) == "large";
  else if (name == "bare") v.bare = toBool(value);
  else if (name == "keyboardType") v.numeric = toString(value) == "number";
  else if (name == "placeholder") v.placeholder = toWide(toString(value));
  else if (name == "placeholderColor") v.hasPlaceholderColor = toColor(toString(value), v.placeholderColor);
  else if (name == "secureTextEntry") {
    v.password = toBool(value);
    if (v.edit) openEdit(v);
  } else if (name == "maxLength") v.maxLength = toInt(value);
  else if (name == "editable") v.editable = isNull(value) || toBool(value);
  else if (name == "autoFocus") {
    if (toBool(value))
      post([this, node] {
        if (View* me = find(node)) focusInput(*me);
      });
  } else if (name == "horizontal") v.horizontal = toBool(value);
  else if (name == "paging") v.paging = toBool(value);
  else if (name == "page") showPage(v, toInt(value));
  else if (name == "scrollEnabled") v.locked = !(isNull(value) || toBool(value));
  else if (name == "showsIndicator") v.indicator = toBool(value);
  else if (name == "feedback") v.feedback = toBool(value);
  else if (name == "catchTouches") v.catchTouches = toBool(value);
  else if (name == "grabTouches") v.grab = toBool(value) ? 1 : toString(value).empty() ? 0 : toString(value)[0];
  else if (name == "pointerEvents") {
    v.through = toString(value) == "none";
    v.boxNone = toString(value) == "box-none";
  } else if (name == "snapInterval") v.snap = static_cast<float>(toNumber(value));
  else if (name == "disabled") v.disabled = toBool(value);
  else if (name == "selectable") v.selectable = toBool(value);
  else if (name == "appearance") {
    dark_ = toString(value) == "dark";
    // the title bar, Windows 10 20H1+
    const BOOL dark = dark_;
    using SetAttribute = HRESULT(WINAPI*)(HWND, DWORD, LPCVOID, DWORD);
    if (HMODULE dwm = LoadLibraryW(L"dwmapi.dll"))
      if (auto fn = reinterpret_cast<SetAttribute>(reinterpret_cast<void*>(GetProcAddress(dwm, "DwmSetWindowAttribute")))) fn(window_, 20, &dark, sizeof dark);
  } else if (name == "exit") {
    PostMessageW(window_, WM_CLOSE, 0, 0);
  } else if (!setLook(v, name, value) && !setTextProp(v, name, value)) {
    return;
  }
  if (name == "text" || name == "spans" || name == "color" || name == "textGradient" || name == "value" || name == "title" || name == "backgroundColor") redraw(v);
  else redraw();
}

// The player can't send headers: it gets a file.
void WinHost::loadVideo(View& v) {
  if (v.headers.empty() || v.src.compare(0, 4, "http") != 0) return v.embedded->setProp("src", v.src);
  v.embedded->setProp("src", std::string());
  std::thread([this, node = v.id, src = v.src, headers = v.headers] {
    std::vector<uint8_t> data;
    std::string error = "cannot load";
    wchar_t folder[MAX_PATH] = L"", file[MAX_PATH] = L"";
    bool ok = readSource(src, headers, data, error) && GetTempPathW(MAX_PATH, folder) && GetTempFileNameW(folder, L"lup", 0, file);
    if (ok) {
      FILE* f = _wfopen(file, L"wb");
      ok = f && fwrite(data.data(), 1, data.size(), f) == data.size();
      if (f) fclose(f);
    }
    post([this, node, src, headers, ok, error, path = std::wstring(file)] {
      View* me = find(node);
      const bool wanted = me && me->src == src && me->headers == headers;
      if (!ok || !wanted) {
        if (!path.empty()) DeleteFileW(path.c_str());
        if (wanted) emit(node, "error", error);
        return;
      }
      const std::wstring old = me->temporary;
      me->temporary = path;
      me->embedded->setProp("src", toUtf8(path));
      if (!old.empty()) DeleteFileW(old.c_str());
    });
  }).detach();
}

void WinHost::setSource(View& v, const std::string& src) {
  v.src = src;
  if (src.empty()) {
    v.picture = nullptr;
    return;
  }
  const int node = v.id;
  images_.load(src, v.headers, [this, node, src, headers = v.headers](BitmapRef bitmap, const std::string& error) {
    View* me = find(node);
    if (!me || me->src != src || me->headers != headers) return;
    me->picture = bitmap;
    redraw(*me);
    if (bitmap) emit(node, "load", std::to_string(bitmap->width) + "," + std::to_string(bitmap->height));
    else emit(node, "error", error);
  });
}

void WinHost::listen(int node, const std::string& event) {
  View& v = view(node);
  v.events.insert(event);
  if (v.module) v.module->listen(event);
  if (event == "contentSize") contentSizeLater(v);
}

void WinHost::setPadding(int node, const Insets& padding) {
  View& v = view(node);
  v.padding = padding;
  v.layout = nullptr;
  contentSizeLater(v);
  redraw(v);
}

void WinHost::setFrame(int node, const Rect& r) {
  View& v = view(node);
  v.frame = r;
  v.shadow = nullptr;
  if (v.module) v.module->resize(static_cast<int>(std::lround(r.width * scale_)), static_cast<int>(std::lround(r.height * scale_)));
  if (v.paging) v.scrollX.set(v.page * r.width);
  contentSizeLater(v);
  redraw();
}

void WinHost::setTranslate(int node, float x, float y) {
  View& v = view(node);
  const double ms = v.translated ? v.transition : 0;
  v.translated = true;
  if (v.tx.to != x) v.tx.go(x, ms);
  if (v.ty.to != y) v.ty.go(y, ms);
  startTicking();
  redraw();
}

void WinHost::setContentSize(int node, const Size& size) {
  View& v = view(node);
  v.content = size;
  if (!v.paging) scrollTo(v, v.scrollX.to, v.scrollY.to, 0);
  redraw();
}

Size WinHost::measure(int node, float maxWidth, float maxHeight) {
  View& v = view(node);
  const auto up = [&](float n) { return std::ceil(n * scale_) / scale_; };
  const float full = std::isfinite(maxWidth) ? maxWidth : 200;
  if (v.type == "text") {
    IDWriteTextLayout* layout = v.layoutFor(std::isfinite(maxWidth) ? maxWidth : 1e5f);
    if (!layout) return {};
    const TextSize s = sizeOf(layout);
    return {s.width > 0 ? up(s.width) + 1 / scale_ : 0, up(s.height)};
  }
  if (v.type == "button") {
    IDWriteTextLayout* layout = v.layoutFor(1e5f);
    const TextSize s = layout ? sizeOf(layout) : TextSize{};
    return {std::max(72.f, up(s.width) + 24), std::max(32.f, up(s.height) + 12)};
  }
  if (v.isInput()) {
    TextSpec spec = v.spec;
    spec.text = v.edit ? editText(v) : v.value;
    if (spec.text.empty() || v.type == "input") spec.text = L"Xg";
    if (spec.text.back() == L'\n') spec.text += L"X";
    const float frame = v.bare ? 0.f : 8.f;
    auto layout = makeLayout(spec, v.type == "input" ? 1e5f : std::max(1.f, full - frame * 2));
    const float height = layout ? up(sizeOf(layout.Get()).height) + (v.bare ? 2 : 12) : 32;
    return {full, v.type == "input" ? height : std::max(40.f, height)};
  }
  if (v.type == "slider") return {full, 32};
  if (v.type == "spinner") return v.number ? Size{36, 36} : Size{20, 20};
  return {40, 20};
}

void WinHost::setTimer(int timer, double ms) {
  if (ms >= 1) SetTimer(root_, static_cast<UINT_PTR>(timer), static_cast<UINT>(ms), nullptr);
  else post([this, timer] {
    if (runtime_) runtime_->fireTimer(timer);
  });
}

void WinHost::log(int level, const std::string& message) {
  const std::string line = "[lupine] " + message + "\n";
  OutputDebugStringW(toWide(line).c_str());
  fputs(line.c_str(), stdout);
  fflush(stdout);
}

void WinHost::post(std::function<void()> task) {
  {
    std::lock_guard<std::mutex> lock(mutex_);
    tasks_.push_back(std::move(task));
  }
  PostMessageW(root_, kTaskMessage, 0, 0);
}

void WinHost::command(int node, const std::string& name, const Value& value) {
  View& v = view(node);
  if (v.module) v.module->command(name, value);
  else if (v.embedded) v.embedded->command(name, value);
  else if (name == "focus") post([this, node] {
    if (View* me = find(node)) focusInput(*me);
  });
  else if (name == "blur") {
    if (editing_ == node) post([this] { SetFocus(root_); });
  } else if (name == "scrollTo") {
    float x = 0, y = 0;
    int animated = 1;
    std::sscanf(toString(value).c_str(), "%f,%f,%d", &x, &y, &animated);
    // what was just added has no place yet
    post([this, node, x, y, animated] {
      if (View* me = find(node)) scrollTo(*me, x, y, animated ? 250 : 0);
      if (View* me = find(node); me && me->snap > 0 && !animated) rest(*me);
    });
  }
}

void WinHost::draw(int node, Bytes commands, const std::string& texts) {
  View& v = view(node);
  const int w = static_cast<int>(std::lround(v.frame.width * scale_)), h = static_cast<int>(std::lround(v.frame.height * scale_));
  if (w <= 0 || h <= 0 || !commands) return;
  if (gpu_ && GpuPainter::can(reinterpret_cast<const float*>(commands->data()), commands->size() / sizeof(float))) {
    v.commands = std::move(commands);
    v.commandTexts = texts;
    v.picture = nullptr;
    if (!v.stale) stale_.push_back(node);
    v.stale = true;
    return redraw(v);
  }
  v.surface.Reset();
  v.commands = nullptr;
  if (v.picture && v.picture->width == w && v.picture->height == h) {
    std::fill(v.picture->pixels.begin(), v.picture->pixels.end(), 0);
    v.picture->half = nullptr;
    v.picture->version++;
  } else {
    v.picture = std::make_shared<Bitmap>(w, h);
  }
  SoftPainter painter(v.picture->pixels.data(), w, h, scale_);
  painter.concat({scale_, 0, 0, scale_, 0, 0});
  drawCommands(painter, reinterpret_cast<const float*>(commands->data()), commands->size() / sizeof(float), texts, images_);
  redraw(v);
}

// The canvases that have changed, before the window is drawn.
void WinHost::drawStale() {
  std::vector<int> list;
  list.swap(stale_);
  for (int id : list) {
    View* v = find(id);
    if (!v) continue;
    v->stale = false;
    const int w = static_cast<int>(std::lround(v->frame.width * scale_)), h = static_cast<int>(std::lround(v->frame.height * scale_));
    if (!v->commands || w <= 0 || h <= 0) continue;
    gpu_->surface(v->surface, w, h, [&](Painter& p) {
      p.concat({scale_, 0, 0, scale_, 0, 0});
      drawCommands(p, reinterpret_cast<const float*>(v->commands->data()), v->commands->size() / sizeof(float), v->commandTexts, images_);
    });
  }
}

// The graphics card is gone (a new driver, another screen): everything is made again.
void WinHost::deviceLost() {
  gpu_ = Gpu::open(root_);
  if (gpu_ && !gpu_->resize(width_, height_)) gpu_ = nullptr;
  for (auto& entry : views_) {
    View& v = *entry.second;
    v.surface.Reset();
    if (!v.commands) continue;
    v.stale = true;
    stale_.push_back(v.id);
  }
  redraw();
}

void WinHost::setScale(float scale) {
  scale_ = scale;
  width_ = height_ = 0;
  for (auto& entry : views_) {
    entry.second->shadow = nullptr;
    if (entry.second->edit) openEdit(*entry.second);
  }
}

void WinHost::fontsChanged() {
  for (auto& entry : views_) {
    entry.second->layout = nullptr;
    if (entry.second->edit) openEdit(*entry.second);
  }
  redraw();
}

void WinHost::requestFrame() {
  frameRequested_ = true;
  startTicking();
}

std::string WinHost::language() {
  wchar_t name[LOCALE_NAME_MAX_LENGTH];
  return GetUserDefaultLocaleName(name, LOCALE_NAME_MAX_LENGTH) ? toUtf8(name) : "en";
}

std::string WinHost::directory(const std::string& kind) {
  wchar_t base[MAX_PATH] = L"";
  if (kind == "cache") {
    GetTempPathW(MAX_PATH, base);
  } else {
    GetEnvironmentVariableW(L"LOCALAPPDATA", base, MAX_PATH);
  }
  std::wstring path = base;
  if (!path.empty() && path.back() == L'\\') path.pop_back();
  // libraries that know only narrow paths (Verovio) look for files in the cache: no title in Chinese there
  path += L"\\" + (kind == "cache" ? toWide(LUPINE_APP_ID) : appName(window_));
  CreateDirectoryW(path.c_str(), nullptr);
  std::string out = toUtf8(path);
  std::replace(out.begin(), out.end(), '\\', '/');
  return out;
}

void WinHost::registerModules(Modules& modules) {
  registerDevice(modules, window_, scale_);
  registerDesktop(modules, window_);
  registerNotifications(modules, window_);
  registerGeolocation(modules);
  registerPictures(modules);
  registerWebSockets(modules);
  addCameraView(directory("cache"));
}

bool WinHost::decodeSound(const std::string& file, Sound& sound) { return lupine::decodeSound(toWide(file), sound); }

bool WinHost::readAsset(const std::string& name, std::vector<uint8_t>& data) {
  if (Packed file; packed(name, file)) return data.assign(file.data, file.data + file.size), true;
  return readFile(programFolder() + toWide(name), data);
}

bool WinHost::readSource(const std::string& src, const std::string& headers, std::vector<uint8_t>& data, std::string& error) {
  try {
    if (src.compare(0, 4, "http") == 0) {
      const auto answer = httpFetch("GET", src, headers, {});
      uint32_t head;
      std::memcpy(&head, answer.data(), 4);
      const int status = std::atoi(reinterpret_cast<const char*>(answer.data()) + 4);
      data.assign(answer.begin() + 4 + head, answer.end());
      if (status >= 400) error = "status " + std::to_string(status);
      return status < 400;
    }
    if (src.compare(0, 5, "data:") == 0) {
      const size_t comma = src.find(',');
      int bits = 0, n = 0;
      for (size_t i = comma == std::string::npos ? src.size() : comma + 1; i < src.size(); i++) {
        const char c = src[i];
        const int v = c >= 'A' && c <= 'Z' ? c - 'A' : c >= 'a' && c <= 'z' ? c - 'a' + 26 : c >= '0' && c <= '9' ? c - '0' + 52 : c == '+' ? 62 : c == '/' ? 63 : -1;
        if (v < 0) continue;
        bits = (bits << 6 | v) & 0xffffff;
        if ((n += 6) >= 8) data.push_back(static_cast<uint8_t>(bits >> (n -= 8)));
      }
      return true;
    }
    error = "no such file";
    if (src.compare(0, 7, "asset:/") == 0) return readAsset(src.substr(7), data);
    return readFile(toWide(src.compare(0, 8, "file:///") == 0 ? src.substr(8) : src), data);
  } catch (const std::exception& e) {
    error = e.what();
    return false;
  }
}

// commands, texts, width, height, scale
static BitmapRef paintCanvas(const Args& a, const Images& images) {
  const float scale = static_cast<float>(toNumber(arg(a, 4), 1));
  auto bitmap = std::make_shared<Bitmap>(std::max(1, static_cast<int>(std::lround(toNumber(arg(a, 2)) * scale))), std::max(1, static_cast<int>(std::lround(toNumber(arg(a, 3)) * scale))));
  const auto& data = toBytes(arg(a, 0));
  SoftPainter painter(bitmap->pixels.data(), bitmap->width, bitmap->height, scale);
  painter.concat({scale, 0, 0, scale, 0, 0});
  drawCommands(painter, reinterpret_cast<const float*>(data.data()), data.size() / sizeof(float), toString(arg(a, 1)), images);
  return bitmap;
}

Value WinHost::callSync(const std::string& name, const Args& a) {
  if (name == "text.measure") {
    LineSpec line;
    line.text = toWide(toString(arg(a, 0)));
    line.size = static_cast<float>(toNumber(arg(a, 1), 10));
    line.weight = static_cast<int>(toNumber(arg(a, 2), 400));
    line.italic = toBool(arg(a, 3));
    line.family = toWide(toString(arg(a, 4)));
    return static_cast<double>(lineWidth(line));
  }
  if (name == "view.window") {
    const Matrix m = toWindow(view(toInt(arg(a, 0))));
    return std::to_string(m.e / scale_) + "," + std::to_string(m.f / scale_);
  }
  if (name == "image.free") {
    images_.remove(toInt(arg(a, 0)));
    return {};
  }
  if (name == "image.pixels") {
    const BitmapRef bitmap = images_.get(toInt(arg(a, 0)));
    if (!bitmap) throw std::runtime_error("no such image");
    return makeBytes(toRgba(*bitmap));
  }
  if (name == "image.create") return static_cast<double>(images_.add(fromRgba(toBytes(arg(a, 0)), toInt(arg(a, 1)), toInt(arg(a, 2)), toBool(arg(a, 3)))));
  if (name == "canvas.pixels") return makeBytes(toRgba(*paintCanvas(a, images_)));
  if (name == "launchArgs") {
    int count = 0;
    std::string out;
    LPWSTR* list = CommandLineToArgvW(GetCommandLineW(), &count);
    for (int i = 1; i < count; i++) out += (i > 1 ? "\n" : "") + toUtf8(list[i]);
    LocalFree(list);
    return out;
  }
  throw std::runtime_error("no such function: " + name);
}

void WinHost::work(int call, std::function<Value()> task) {
  std::thread([this, call, task] {
    CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    bool ok = true;
    Value value;
    try {
      value = task();
    } catch (const std::exception& e) {
      ok = false;
      value = std::string(e.what());
    }
    CoUninitialize();
    post([this, call, ok, value] {
      if (runtime_) runtime_->answer(call, ok, value);
    });
  }).detach();
}

void WinHost::call(int call, const std::string& name, const Args& a) {
  const auto text = [&](size_t i) { return toString(arg(a, i)); };
  const auto path = [&](size_t i) {
    std::wstring p = toWide(text(i));
    std::replace(p.begin(), p.end(), L'/', L'\\');
    return p;
  };
  if (name == "http.fetch") return work(call, [a] { return makeBytes(httpFetch(toString(arg(a, 0)), toString(arg(a, 1)), toString(arg(a, 2)), toBytes(arg(a, 3)), false, toNumber(arg(a, 4)), toString(arg(a, 5)))); });
  if (name == "image.load") {
    return images_.load(text(0), text(1), [this, call](BitmapRef bitmap, const std::string& error) {
      if (!runtime_) return;
      if (!bitmap) return runtime_->answer(call, false, error);
      const std::string size = std::to_string(bitmap->width) + "," + std::to_string(bitmap->height);
      runtime_->answer(call, true, std::to_string(images_.add(bitmap)) + "," + size);
    });
  }
  if (name == "canvas.pixels") {
    auto bitmap = paintCanvas(a, images_);
    return work(call, [bitmap] { return makeBytes(toRgba(*bitmap)); });
  }
  if (name == "canvas.png") {
    auto bitmap = paintCanvas(a, images_);
    return work(call, [bitmap] { return makeBytes(encodePng(*bitmap)); });
  }
  // not inside of the JS call: a dialog has a message loop of its own
  std::function<Value()> task;
  if (name == "clipboard.set") task = [this, t = text(0)]() -> Value { return setClipboard(window_, t), Value(); };
  else if (name == "clipboard.get") task = [this]() -> Value { return getClipboard(window_); };
  else if (name == "link.open") task = [t = toWide(text(0))]() -> Value { return openLink(t), Value(); };
  else if (name == "link.canOpen") {
    task = [scheme = toWide(text(0).substr(0, text(0).find(':')))]() -> Value {
      HKEY key;
      const bool found = RegOpenKeyExW(HKEY_CLASSES_ROOT, scheme.c_str(), 0, KEY_QUERY_VALUE, &key) == ERROR_SUCCESS;
      if (found) RegCloseKey(key);
      return found;
    };
  } else if (name == "share") {
    // the share dialog of Windows needs an app package: the text is copied, the file is shown
    task = [this, words = text(0), url = text(1), file = path(2)]() -> Value {
      if (!file.empty()) {
        const std::wstring select = L"/select,\"" + file + L"\"";
        ShellExecuteW(nullptr, L"open", L"explorer.exe", select.c_str(), nullptr, SW_SHOWNORMAL);
      } else {
        setClipboard(window_, words + (words.empty() || url.empty() ? "" : "\n") + url);
      }
      return Value();
    };
  } else if (name == "font.load") {
    task = [family = toWide(text(0)), src = text(1), file = path(1)]() -> Value {
      Packed inside;
      if (src.compare(0, 7, "asset:/") != 0) addFont(family, file);
      else if (packed(src.substr(7), inside)) addFont(family, file, inside.data, inside.size);
      else addFont(family, programFolder() + file.substr(7));
      return Value();
    };
  } else if (name == "haptics" || name == "orientation") task = [] { return Value(); };
  else if (name == "keepAwake") {
    task = [on = toBool(arg(a, 0))]() -> Value {
      SetThreadExecutionState(ES_CONTINUOUS | (on ? ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED : 0));
      return Value();
    };
  } else if (name == "permission") task = [] { return Value(std::string("granted")); };
  else if (name == "pick.image" || name == "pick.file") task = [this, types = name == "pick.image" ? std::string("image/*") : toString(arg(a, 0)), multiple = toBool(arg(a, 1))]() -> Value { return pickFiles(window_, types, multiple); };
  else if (name == "save.image") task = [file = path(0)]() -> Value { return saveToPictures(file); };
  else if (name == "print") task = [file = path(0)]() -> Value { return openLink(file, L"print"), Value(); };
  else task = [name]() -> Value { throw std::runtime_error(name + " is not available on windows"); };
  post([this, call, task] {
    bool ok = true;
    Value value;
    try {
      value = task();
    } catch (const std::exception& e) {
      ok = false;
      value = std::string(e.what());
    }
    if (runtime_) runtime_->answer(call, ok, value);
  });
}

Value WinHost::getItem(const std::string& key) {
  DWORD size = 0;
  const std::wstring path = L"Software\\Lupine\\" + appName(window_), name = toWide(key);
  if (RegGetValueW(HKEY_CURRENT_USER, path.c_str(), name.c_str(), RRF_RT_REG_SZ, nullptr, nullptr, &size) != ERROR_SUCCESS) return {};
  std::wstring value(size / sizeof(wchar_t), L'\0');
  RegGetValueW(HKEY_CURRENT_USER, path.c_str(), name.c_str(), RRF_RT_REG_SZ, nullptr, value.data(), &size);
  return toUtf8(value.substr(0, value.find(L'\0')));
}

void WinHost::setItem(const std::string& key, const Value& value) {
  const std::wstring path = L"Software\\Lupine\\" + appName(window_), name = toWide(key), text = toWide(toString(value));
  if (isNull(value)) RegDeleteKeyValueW(HKEY_CURRENT_USER, path.c_str(), name.c_str());
  else RegSetKeyValueW(HKEY_CURRENT_USER, path.c_str(), name.c_str(), REG_SZ, text.c_str(), static_cast<DWORD>((text.size() + 1) * sizeof(wchar_t)));
}

// ---- tests ----------------------------------------------------------------------------------------------------

#if LUPINE_TESTING
Value WinHost::test(int node, const std::string& action, const Value& arg) {
  View& v = view(node);
  if (action == "click" || action == "toggle") return activate(v);
  if (action == "longPress") {
    if (!v.on("longPress")) return false;
    emit(node, "longPress", {});
    return true;
  }
  if (action == "touch") {
    if (!v.on("touch")) return false;
    emit(node, "touch", arg);
    return true;
  }
  if (action == "tapText") { // "x,y"
    float x = 0, y = 0;
    std::sscanf(toString(arg).c_str(), "%f,%f", &x, &y);
    IDWriteTextLayout* layout = v.layoutFor(v.frame.width - v.padding.left - v.padding.right);
    const int id = layout ? spanAt(v.spec, layout, x - v.padding.left, y - v.padding.top) : -1;
    if (id >= 0) emit(node, "spanPress", static_cast<double>(id));
    return id >= 0;
  }
  if (action == "finger") { // "down | move | up,x,y" in the view
    char type[8] = {};
    float x = 0, y = 0;
    std::sscanf(toString(arg).c_str(), "%7[a-z],%f,%f", type, &x, &y);
    toWindow(v).map(x, y, x, y);
    if (type[0] == 'd') pointerDown(7, x / scale_, y / scale_, false);
    else if (type[0] == 'm') pointerMove(7, x / scale_, y / scale_);
    else pointerUp(7, false);
    return true;
  }
  if (action == "wheel" || action == "drag") { // up, in the middle of the view; drag: "dx,dy" of the mouse from there
    float x = 0, y = 0;
    toWindow(v).map(v.frame.width / 2, v.frame.height / 2, x, y);
    if (action == "wheel") return wheel(x / scale_, y / scale_, 0, -static_cast<float>(toNumber(arg))), true;
    float dx = 0, dy = 0;
    std::sscanf(toString(arg).c_str(), "%f,%f", &dx, &dy);
    pointerDown(-1, x / scale_, y / scale_, true);
    pointerMove(-1, x / scale_ + dx / 2, y / scale_ + dy / 2);
    pointerMove(-1, x / scale_ + dx, y / scale_ + dy);
    pointerUp(-1, false);
    return true;
  }
  if (action == "key") { // "virtual key,modifiers"; those stay down until the next one
    int key = 0;
    char mods[8] = "";
    std::sscanf(toString(arg).c_str(), "%d,%7s", &key, mods);
    const std::string m = mods;
    BYTE state[256] = {};
    const std::pair<char, int> all[] = {{'c', VK_CONTROL}, {'m', VK_LWIN}, {'a', VK_MENU}, {'s', VK_SHIFT}};
    for (const auto& k : all) state[k.second] = m.find(k.first) == std::string::npos ? 0 : 0x80;
    SetKeyboardState(state);
    PostMessageW(GetFocus() ? GetFocus() : root_, WM_KEYDOWN, key, 1);
    return true;
  }
  if (action == "hover") return hover(toBool(arg) ? &v : nullptr), Value(true);
  if (action == "minimize") return ShowWindow(window_, toBool(arg) ? SW_MINIMIZE : SW_RESTORE), Value(true);
  if (action == "deactivate") return PostMessageW(window_, WM_ACTIVATEAPP, FALSE, 0), Value(true);
  if (action == "dpi") { // as if the window was on a screen of this many
    static RECT r;
    GetWindowRect(window_, &r);
    post([this, dpi = toInt(arg)] { SendMessageW(window_, WM_DPICHANGED, MAKEWPARAM(dpi, dpi), reinterpret_cast<LPARAM>(&r)); }); // (it can't be posted)
    return true;
  }
  if (action == "copy") return copySelection();
  if (action == "marked") return static_cast<double>(std::max(v.selectFrom, v.selectTo) - std::min(v.selectFrom, v.selectTo));
  if (action == "focus") {
    SetForegroundWindow(window_);
    if (v.isInput()) focusInput(v);
    else setFocus(node, true);
    return v.isInput() ? GetFocus() == v.edit : focus_ == node;
  }
  if (action == "focused") return v.isInput() ? v.edit && GetFocus() == v.edit : focus_ == node;
  if (action == "caret") {
    if (!v.edit) return -1.0;
    DWORD start = 0, end = 0;
    if (!isNull(arg)) return SendMessageW(v.edit, EM_SETSEL, toInt(arg), toInt(arg)), true;
    SendMessageW(v.edit, EM_GETSEL, reinterpret_cast<WPARAM>(&start), reinterpret_cast<LPARAM>(&end));
    return static_cast<double>(end);
  }
  if (action == "type") {
    if (!v.edit) openEdit(v);
    for (wchar_t c : toWide(toString(arg))) SendMessageW(v.edit, WM_CHAR, c == L'\n' ? VK_RETURN : c, 1);
    return true;
  }
  if (action == "text") return toUtf8(v.isInput() ? v.edit ? editText(v) : v.value : plainText(v.spec));
  if (action == "fits") {
    IDWriteTextLayout* layout = v.layoutFor(v.frame.width - v.padding.left - v.padding.right);
    return layout && sizeOf(layout).height <= v.frame.height - v.padding.top - v.padding.bottom + 1;
  }
  if (action == "screenX") return static_cast<double>(toWindow(v).e / scale_);
  if (action == "screenY") return static_cast<double>(toWindow(v).f / scale_);
  if (action == "value" && v.type == "slider") return v.number;
  if (action == "value") return v.number != 0;
  if (action == "enabled") return !v.disabled;
  if (action == "loaded") return v.picture != nullptr;
  if (action == "x") return static_cast<double>(v.frame.x + v.tx.now);
  if (action == "y") return static_cast<double>(v.frame.y + v.ty.now);
  if (action == "width") return static_cast<double>(v.frame.width);
  if (action == "height") return static_cast<double>(v.frame.height);
  // what is on the screen in this part of the window (pixels), with the windows in it (a text field, a video)
  const auto grab = [&](int left, int top, int width, int height, uint32_t* out) {
    BITMAPINFOHEADER info = {sizeof info, width, -height, 1, 32, BI_RGB};
    void* bits = nullptr;
    HDC screen = GetDC(root_), dc = CreateCompatibleDC(screen);
    HBITMAP bitmap = CreateDIBSection(dc, reinterpret_cast<BITMAPINFO*>(&info), DIB_RGB_COLORS, &bits, nullptr, 0);
    HGDIOBJ old = SelectObject(dc, bitmap);
    if (gpu_) {
      // (what the graphics card shows can't be copied from the window)
      POINT at = {0, 0};
      RECT whole;
      GetWindowRect(window_, &whole);
      ClientToScreen(root_, &at);
      HDC all = CreateCompatibleDC(screen);
      HBITMAP picture = CreateCompatibleBitmap(screen, whole.right - whole.left, whole.bottom - whole.top);
      HGDIOBJ before = SelectObject(all, picture);
      PrintWindow(window_, all, 2); // PW_RENDERFULLCONTENT
      BitBlt(dc, 0, 0, width, height, all, at.x - whole.left + left, at.y - whole.top + top, SRCCOPY);
      SelectObject(all, before);
      DeleteObject(picture);
      DeleteDC(all);
    } else BitBlt(dc, 0, 0, width, height, screen, left, top, SRCCOPY);
    GdiFlush();
    for (int i = 0; i < width * height; i++) out[i] = static_cast<uint32_t*>(bits)[i] | 0xff000000;
    SelectObject(dc, old);
    DeleteObject(bitmap);
    DeleteDC(dc);
    ReleaseDC(root_, screen);
  };
  if (action == "pixel") { // "x,y" in the view -> "r,g,b,a": what the screen shows there
    float x = 0, y = 0;
    std::sscanf(toString(arg).c_str(), "%f,%f", &x, &y);
    // the box of its layout, not turned or scaled with it
    Matrix m = v.parent ? toWindow(*v.parent) : Matrix{scale_, 0, 0, scale_, 0, 0};
    if (v.parent && v.parent->type == "scroll") m = m * Matrix::translate(-v.parent->scrollX.now, -v.parent->scrollY.now);
    (m * Matrix::translate(v.frame.x + v.tx.now, v.frame.y + v.ty.now)).map(x, y, x, y);
    const int px = static_cast<int>(std::floor(x)), py = static_cast<int>(std::floor(y));
    if (px < 0 || py < 0 || px >= width_ || py >= height_) return std::string("0,0,0,0");
    UpdateWindow(root_); // what is waiting to be drawn
    uint32_t c = 0;
    grab(px, py, 1, 1, &c);
    return std::to_string((c >> 16) & 255) + "," + std::to_string((c >> 8) & 255) + "," + std::to_string(c & 255) + ",255";
  }
  if (action == "screenshot") {
    RedrawWindow(root_, nullptr, nullptr, RDW_INVALIDATE | RDW_UPDATENOW | RDW_ALLCHILDREN);
    Bitmap shot(width_, height_);
    grab(0, 0, width_, height_, shot.pixels.data());
    const auto png = encodePng(shot);
    FILE* f = _wfopen(toWide(toString(arg)).c_str(), L"wb");
    if (!f) return false;
    fwrite(png.data(), 1, png.size(), f);
    fclose(f);
    return !png.empty();
  }
  if (action == "renderer") return std::string(gpu_ ? "gpu" : "software");
  if (action == "paints") { // since the last time: how many, ms, the longest
    const std::string text = std::to_string(paints_) + "," + std::to_string(paintMs_) + "," + std::to_string(paintLongest_);
    paints_ = 0;
    paintMs_ = paintLongest_ = 0;
    return text;
  }
  if (action == "exit") ExitProcess(toInt(arg));
  return {};
}
#endif

} // namespace lupine
