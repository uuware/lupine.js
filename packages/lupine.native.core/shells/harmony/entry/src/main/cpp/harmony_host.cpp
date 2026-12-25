// The HarmonyOS host: ArkUI nodes made from C++ (the C API of ArkUI), placed where Yoga says. ArkTS only starts it
// (pages/Index.ets: a ContentSlot) and passes the window, see EntryAbility.ets.
#include <arkui/native_animate.h>
#include <arkui/native_interface.h>
#include <arkui/native_gesture.h>
#include <arkui/native_node.h>
#include <arkui/native_node_napi.h>
#include <arkui/ui_input_event.h>
#include <deviceinfo.h>
#include <dlfcn.h>
#include <filemanagement/file_uri/oh_file_uri.h>
#include <multimedia/image_framework/image/pixelmap_native.h>
#include <hilog/log.h>
#include <lupine/runtime.h>
#include <napi/native_api.h>
#include <native_drawing/drawing_font_collection.h>
#include <native_drawing/drawing_register_font.h>
#include <native_vsync/native_vsync.h>
#include <rawfile/raw_file_manager.h>
#include <uv.h>
#include <zlib.h>

#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <deque>
#include <fstream>
#include <map>
#include <mutex>
#include <set>
#include <sstream>
#include <thread>
#include <unordered_map>

#include "clipboard.h"
#include "drawing.h"
#include "gl_view.h"
#include "http.h"
#include "images.h"
#include "sound.h"
#include "text.h"
#include "video.h"

using namespace lupine;

namespace {

ArkUI_NativeNodeAPI_1* api = nullptr;
ArkUI_NativeGestureAPI_1* gestures = nullptr;

// a JS string of ArkTS (below)
std::string text(napi_env env, napi_value v);

void print(LogLevel level, const std::string& text) { OH_LOG_Print(LOG_APP, level, 0x4c50, "lupine", "%{public}s", text.c_str()); }

// attributes
void setF(ArkUI_NodeHandle n, ArkUI_NodeAttributeType type, std::initializer_list<float> values) {
  ArkUI_NumberValue v[8] = {};
  int i = 0;
  for (float f : values) v[i++].f32 = f;
  ArkUI_AttributeItem item = {v, i};
  api->setAttribute(n, type, &item);
}
void setI(ArkUI_NodeHandle n, ArkUI_NodeAttributeType type, int32_t value) {
  ArkUI_NumberValue v[1];
  v[0].i32 = value;
  ArkUI_AttributeItem item = {v, 1};
  api->setAttribute(n, type, &item);
}
void setU(ArkUI_NodeHandle n, ArkUI_NodeAttributeType type, uint32_t value) {
  ArkUI_NumberValue v[1];
  v[0].u32 = value;
  ArkUI_AttributeItem item = {v, 1};
  api->setAttribute(n, type, &item);
}
void setS(ArkUI_NodeHandle n, ArkUI_NodeAttributeType type, const std::string& text) {
  ArkUI_AttributeItem item = {nullptr, 0, text.c_str()};
  api->setAttribute(n, type, &item);
}
float getF(ArkUI_NodeHandle n, ArkUI_NodeAttributeType type, int index = 0) {
  const ArkUI_AttributeItem* item = api->getAttribute(n, type);
  return item && item->size > index ? item->value[index].f32 : 0;
}
int getI(ArkUI_NodeHandle n, ArkUI_NodeAttributeType type) {
  const ArkUI_AttributeItem* item = api->getAttribute(n, type);
  return item && item->size > 0 ? item->value[0].i32 : 0;
}
std::string getS(ArkUI_NodeHandle n, ArkUI_NodeAttributeType type) {
  const ArkUI_AttributeItem* item = api->getAttribute(n, type);
  return item && item->string ? item->string : "";
}

std::vector<uint8_t> base64(const std::string& text);

std::string number(double v) {
  char text[32];
  std::snprintf(text, sizeof text, "%g", v);
  return text;
}

// the arguments of a call as text, separated by U+001F (for ArkTS)
std::string joined(const Args& a) {
  std::string out;
  for (size_t i = 0; i < a.size(); i++) {
    if (i) out += '\x1f';
    if (auto* n = std::get_if<double>(&a[i])) {
      // whole numbers (times in ms) exactly
      char text[32];
      if (std::floor(*n) == *n && std::fabs(*n) < 1e15) std::snprintf(text, sizeof text, "%.0f", *n);
      else std::snprintf(text, sizeof text, "%.17g", *n);
      out += text;
    }
    else if (auto* b = std::get_if<bool>(&a[i])) out += *b ? "1" : "0";
    else out += toString(a[i]);
  }
  return out;
}

// "linear-gradient(135deg, #fff 0%, #000)": the angle (CSS: 0 is up, clockwise, as in ArkUI) and the stops
bool parseGradient(const std::string& css, float& angle, std::vector<uint32_t>& colors, std::vector<float>& stops) {
  colors.clear();
  stops.clear();
  if (css.compare(0, 16, "linear-gradient(") != 0) return false;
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
    uint32_t color = 0;
    parseColor(percent ? parts[i].substr(0, space) : parts[i], color);
    colors.push_back(color);
    stops.push_back(percent ? std::strtof(parts[i].c_str() + space, nullptr) / 100 : parts.size() > 1 ? static_cast<float>(i) / (parts.size() - 1) : 0);
  }
  return colors.size() >= 2;
}

// "0 4px 12px rgba(0,0,0,0.2)": x y blur color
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
  if (!parseColor(p, color)) color = 0x4d000000;
  return n >= 2;
}

struct View {
  int id = 0;
  std::string type;
  ArkUI_NodeHandle node = nullptr;    // what is in the parent
  ArkUI_NodeHandle content = nullptr; // where the children go
  Rect frame;
  bool framed = false; // has had a frame
  Insets padding;
  std::set<std::string> events;
  std::vector<ArkUI_NodeEventType> registered; // taken off before the node is disposed
  ArkUI_GestureRecognizer* gesture = nullptr;  // tap and long press (press, longPress)
  std::chrono::steady_clock::time_point heldUntil; // a long press has just ended: its click is not a press
  // text
  TextSpec spec;
  std::unique_ptr<Paragraph> paragraph; // for measuring and showing
  bool onNode = false;                  // the node shows paragraph
  bool ownColor = false;
  float labelSize = 16;    // of a button (and of fields)
  std::string labelFamily; // of a button (and of fields)
  // look
  float radius = 0, corners[4] = {-1, -1, -1, -1}, borderWidth = 0;
  uint32_t borderColor = 0xff000000;
  float scale = 1, scaleX = 1, scaleY = 1, rotate = 0, rotateX = 0, rotateY = 0, opacity = 1, translateX = 0, translateY = 0;
  std::string repeat;     // as it came; empty: none
  bool repeating = false; // it runs
  bool turns = false, scales = false; // what of the style's is in the repeat instead of in the matrix
  bool catchTouches = false, disabled = false;
  std::string pointerEvents;
  // controls
  double value = 0, min = 0, max = 1, step = 0;
  std::string title, inputText;
  // a field: its colors when the app gives some, the keyboard, hidden text
  uint32_t fieldColor = 0, placeholderColor = 0;
  bool ownPlaceholder = false, secure = false;
  std::string keyboard;
  bool large = false, loaded = false;
  int page = 0; // a scroll view with paging
  float snap = 0;   // snapInterval (vp): where it comes to rest; 0: anywhere
  int snapped = -1; // the stop it rests at (snap)
  bool scrollEnabled = true;
  // touches: grabTouches (0, 1: any way, 'x' or 'y'), where the finger started, whether the scroll views around are held
  int grab = 0;
  float startX = 0, startY = 0;
  bool decided = false, holding = false;
  // image: src, request headers for it, which download is the last one
  std::string source, headers;
  bool sourceAsked = false, placed = false; // placed: the node has it
  int download = 0;
  // canvas: the commands of the last draw
  std::vector<float> commands;
  std::string texts;
  // icon
  std::vector<float> icon;
  bool fill = false, ownIconColor = false;
  float strokeWidth = 2;
  uint32_t iconColor = 0;
  // video
  std::unique_ptr<VideoPlayer> video;
  std::unique_ptr<GLView> glView; // gl.view
  // web view: the node of the Web of ArkTS (Index.ets has it)
  ArkUI_NodeHandle web = nullptr;
};

// a picture of image.create: red, green, blue, alpha, not premultiplied
// up to 120 pictures a second where the screen is able to; without a wish the system stays at 60 (HarmonyOS 6, API 20)
void fastFrames(OH_NativeVSync* vsync) {
  struct Range { int32_t min, max, expected; } range{30, 120, 120};
  static void* library = dlopen("libnative_vsync.so", RTLD_NOW);
  static const auto set = library ? reinterpret_cast<int (*)(OH_NativeVSync*, Range*)>(dlsym(library, "OH_NativeVSync_SetExpectedFrameRateRange")) : nullptr;
  if (set && vsync) set(vsync, &range);
}

struct Picture {
  std::vector<uint8_t> rgba;
  OH_Drawing_Bitmap* bitmap = nullptr;
  int width = 0, height = 0;
};

class HarmonyHost : public Host {
 public:
  HarmonyHost(napi_env env, ArkUI_NodeContentHandle slot, NativeResourceManager* resources, std::string documents, std::string cache,
              std::string language, float density, napi_ref bridge)
      : env_(env), slot_(slot), resources_(resources), documents_(std::move(documents)), cache_(std::move(cache)), language_(std::move(language)),
        density_(density), bridge_(bridge) {
    napi_get_uv_event_loop(env, &loop_);
    wake_.data = this;
    uv_async_init(loop_, &wake_, [](uv_async_t* a) { static_cast<HarmonyHost*>(a->data)->runTasks(); });
    vsync_ = OH_NativeVSync_Create("lupine", 6);
    fastFrames(vsync_);
    current_ = this;
    auto root = std::make_unique<View>();
    root->id = Runtime::kRoot;
    root->type = "view";
    root->node = root->content = api->createNode(ARKUI_NODE_STACK);
    setF(root->node, NODE_WIDTH_PERCENT, {1});
    setF(root->node, NODE_HEIGHT_PERCENT, {1});
    setI(root->node, NODE_STACK_ALIGN_CONTENT, ARKUI_ALIGNMENT_TOP_START);
    setU(root->node, NODE_BACKGROUND_COLOR, 0xffffffff);
    OH_ArkUI_NodeContent_AddNode(slot_, root->node);
    views_[Runtime::kRoot] = std::move(root);
    loadItems();
  }

  const char* platform() const override { return "harmony"; }

  void createView(int id, const std::string& type) override {
    auto v = std::make_unique<View>();
    v->id = id;
    v->type = type;
    ArkUI_NodeType kind = ARKUI_NODE_STACK;
    if (type == "text") kind = ARKUI_NODE_TEXT;
    else if (type == "button") kind = ARKUI_NODE_BUTTON;
    else if (type == "input") kind = ARKUI_NODE_TEXT_INPUT;
    else if (type == "textarea") kind = ARKUI_NODE_TEXT_AREA;
    else if (type == "switch") kind = ARKUI_NODE_TOGGLE;
    else if (type == "slider") kind = ARKUI_NODE_SLIDER;
    else if (type == "spinner") kind = ARKUI_NODE_LOADING_PROGRESS;
    else if (type == "image") kind = ARKUI_NODE_IMAGE;
    else if (type == "scroll") kind = ARKUI_NODE_SCROLL;
    else if (type == "canvas" || type == "icon") kind = ARKUI_NODE_CUSTOM;
    v->node = api->createNode(kind);
    // the events of each node to this host (not the receiver of the whole process: another library may set that one)
    api->addNodeEventReceiver(v->node, nodeEvent);
    if (kind == ARKUI_NODE_CUSTOM) {
      api->addNodeCustomEventReceiver(v->node, customEvent);
      api->registerNodeCustomEvent(v->node, ARKUI_NODE_CUSTOM_EVENT_ON_DRAW, id, nullptr);
    }
    if (type == "input" || type == "textarea") {
      setF(v->node, NODE_PADDING, {0}); // ArkUI has one of its own
      if (type == "input") setI(v->node, NODE_TEXT_INPUT_SHOW_PASSWORD_ICON, 0); // and an eye (PasswordField has one)
      fieldColors(*v);
    }
    if (type == "icon") {
      v->iconColor = plainText();
      setI(v->node, NODE_HIT_TEST_BEHAVIOR, ARKUI_HIT_TEST_MODE_TRANSPARENT);
    }
    if (type == "scroll") {
      v->content = api->createNode(ARKUI_NODE_STACK);
      setI(v->content, NODE_STACK_ALIGN_CONTENT, ARKUI_ALIGNMENT_TOP_START);
      setI(v->content, NODE_HIT_TEST_BEHAVIOR, ARKUI_HIT_TEST_MODE_TRANSPARENT);
      api->addChild(v->node, v->content);
      setI(v->node, NODE_ALIGNMENT, ARKUI_ALIGNMENT_TOP_START); // a page that is shorter than the view would be in its middle
      setI(v->node, NODE_SCROLL_EDGE_EFFECT, ARKUI_EDGE_EFFECT_SPRING);
      setI(v->node, NODE_SCROLL_BAR_DISPLAY_MODE, ARKUI_SCROLL_BAR_DISPLAY_MODE_OFF);
    } else if (kind == ARKUI_NODE_STACK) {
      v->content = v->node;
      setI(v->node, NODE_STACK_ALIGN_CONTENT, ARKUI_ALIGNMENT_TOP_START);
    }
    if (type == "text") {
      setI(v->node, NODE_ALIGNMENT, ARKUI_ALIGNMENT_TOP_START);
      v->spec.color = plainText();
    }
    if (type == "view") setI(v->node, NODE_HIT_TEST_BEHAVIOR, ARKUI_HIT_TEST_MODE_TRANSPARENT);
    // whether it has its picture (the test asks), and its size for onLoad
    if (type == "image") {
      api->registerNodeEvent(v->node, NODE_IMAGE_ON_COMPLETE, id, nullptr);
      api->registerNodeEvent(v->node, NODE_IMAGE_ON_ERROR, id, nullptr);
      v->registered = {NODE_IMAGE_ON_COMPLETE, NODE_IMAGE_ON_ERROR};
    }
    if (type == "slider") {
      setF(v->node, NODE_SLIDER_MIN_VALUE, {0});
      setF(v->node, NODE_SLIDER_MAX_VALUE, {1});
    }
    if (type == "webview") {
      // the Web component of ArkTS, in a BuilderNode
      napi_value made = callBridge("webCreate", {jsNumber(id)});
      if (made && OH_ArkUI_GetNodeHandleFromNapiValue(env_, made, &v->web) == ARKUI_ERROR_CODE_NO_ERROR && v->web) api->addChild(v->node, v->web);
      else print(LOG_ERROR, "no web view");
    }
    if (type == "video")
      v->video = std::make_unique<VideoPlayer>(api, v->node, resources_, [this](std::function<void()> task) { post(std::move(task)); },
                                               [this, id](const std::string& name, const std::string& payload) { emit(id, name, payload); });
    if (type == "gl.view") v->glView = std::make_unique<GLView>(api, v->node, density_, [this, id](const std::string& name, const std::string& payload) { emit(id, name, payload); });
    // its own place: a position in the parent, a size
    setF(v->node, NODE_POSITION, {0, 0});
    byNode_[v->node] = id;
    views_[id] = std::move(v);
  }

  void destroyView(int id) override {
    auto it = views_.find(id);
    if (it == views_.end()) return;
    View& v = *it->second;
    if (v.holding) holdScrolls(v, false);
    byNode_.erase(v.node);
    v.video.reset();
    v.glView.reset();
    if (v.web) {
      api->removeChild(v.node, v.web);
      callBridge("webDestroy", {jsNumber(id)});
    }
    for (ArkUI_NodeEventType type : v.registered) api->unregisterNodeEvent(v.node, type);
    if (v.type == "canvas" || v.type == "icon") api->unregisterNodeCustomEvent(v.node, ARKUI_NODE_CUSTOM_EVENT_ON_DRAW);
    if (ArkUI_NodeHandle parent = api->getParent(v.node)) api->removeChild(parent, v.node);
    // not now: JS may destroy it while ArkUI is still in an event of it (that crashes since 5.0.0.102), and the render
    // thread may still paint its text
    dying_.push_back(std::move(it->second));
    views_.erase(it);
    if (!buryTimer_) {
      buryTimer_ = new uv_timer_t;
      buryTimer_->data = this;
      uv_timer_init(loop_, buryTimer_);
      uv_timer_start(buryTimer_, [](uv_timer_t* t) {
        auto* self = static_cast<HarmonyHost*>(t->data);
        uv_timer_stop(t);
        uv_close(reinterpret_cast<uv_handle_t*>(t), [](uv_handle_t* h) { delete reinterpret_cast<uv_timer_t*>(h); });
        self->buryTimer_ = nullptr;
        self->bury();
      }, 50, 0);
    }
  }

  void bury() {
    std::vector<std::unique_ptr<View>> list;
    list.swap(dying_);
    for (auto& v : list) {
      dropGesture(*v);
      api->removeNodeEventReceiver(v->node, nodeEvent);
      if (v->type == "canvas" || v->type == "icon") api->removeNodeCustomEventReceiver(v->node, customEvent);
      if (v->content && v->content != v->node) api->disposeNode(v->content);
      if (v->type == "text") api->resetAttribute(v->node, NODE_TEXT_CONTENT_WITH_STYLED_STRING);
      api->disposeNode(v->node);
      if (v->paragraph) later(std::move(v->paragraph));
    }
  }

  void insertView(int parent, int child, int index) override {
    View *p = find(parent), *c = find(child);
    if (!p || !c || !p->content) return;
    if (api->getParent(c->node) == p->content) api->removeChild(p->content, c->node);
    const uint32_t count = api->getTotalChildCount(p->content);
    if (static_cast<uint32_t>(index) >= count) api->addChild(p->content, c->node);
    else api->insertChildAt(p->content, c->node, index);
  }

  void detachView(int parent, int child) override {
    View *p = find(parent), *c = find(child);
    if (p && c && p->content) api->removeChild(p->content, c->node);
  }

  void setPadding(int id, const Insets& p) override {
    View* v = find(id);
    if (!v) return;
    v->padding = p;
    if (v->type == "text") {
      setF(v->node, NODE_PADDING, {p.top, p.right, p.bottom, p.left});
      showText(*v);
    } else if (v->type == "input" || v->type == "textarea") setF(v->node, NODE_PADDING, {p.top, p.right, p.bottom, p.left});
  }

  void listen(int id, const std::string& event) override {
    View* v = find(id);
    if (!v) return;
    v->events.insert(event);
    auto on = [&](ArkUI_NodeEventType type) {
      api->registerNodeEvent(v->node, type, id, nullptr);
      v->registered.push_back(type);
    };
    // a finger or the mouse: gestures; NODE_ON_CLICK only for the keyboard and accessibility
    if (event == "longPress") gesture(*v);
    if (event == "press" || event == "spanPress") {
      if (std::find(v->registered.begin(), v->registered.end(), NODE_ON_CLICK) == v->registered.end()) on(NODE_ON_CLICK);
    }
    else if (event == "valueChange") on(v->type == "switch" ? NODE_TOGGLE_ON_CHANGE : NODE_SLIDER_EVENT_ON_CHANGE);
    else if (event == "changeText") on(v->type == "textarea" ? NODE_TEXT_AREA_ON_CHANGE : NODE_TEXT_INPUT_ON_CHANGE);
    else if (event == "submit") on(NODE_TEXT_INPUT_ON_SUBMIT);
    else if (event == "contentSize") on(v->type == "textarea" ? NODE_TEXT_AREA_ON_CONTENT_SIZE_CHANGE : NODE_TEXT_INPUT_ON_CONTENT_SIZE_CHANGE);
    else if (event == "focus") on(NODE_ON_FOCUS);
    else if (event == "blur") on(NODE_ON_BLUR);
    else if (event == "scroll") on(NODE_SCROLL_EVENT_ON_SCROLL);
    else if (event == "touch") on(NODE_TOUCH_EVENT);
    else if (event == "page" || event == "snap") {
      if (std::find(v->registered.begin(), v->registered.end(), NODE_SCROLL_EVENT_ON_SCROLL_STOP) == v->registered.end()) on(NODE_SCROLL_EVENT_ON_SCROLL_STOP);
    }
    // a GL view: its context once the app listens (after its props: antialias, alpha)
    if (event == "context" && v->glView) post([this, id] {
        View* g = find(id);
        if (g && g->glView) g->glView->open();
      });
    hitTest(*v);
  }

  void setFrame(int id, const Rect& r) override {
    View* v = find(id);
    if (!v) return;
    const Rect was = v->frame;
    const bool known = v->framed;
    v->frame = r;
    v->framed = true;
    if (!known || r.x != was.x || r.y != was.y) setF(v->node, NODE_POSITION, {r.x, r.y});
    if (!known || r.width != was.width) setF(v->node, NODE_WIDTH, {r.width});
    if (!known || r.height != was.height) setF(v->node, NODE_HEIGHT, {r.height});
    if (v->type == "text") showText(*v);
    if (v->type == "canvas" || v->type == "icon") api->markDirty(v->node, NODE_NEED_RENDER);
    if (v->type == "scroll" && v->page) showPage(*v, v->page, false);
    if (v->video) v->video->setSize(r.width, r.height);
  }

  void setTranslate(int id, float x, float y) override {
    View* v = find(id);
    if (!v || (v->translateX == x && v->translateY == y)) return;
    v->translateX = x;
    v->translateY = y;
    if (v->repeating && v->repeat.find("translate") != std::string::npos) startRepeat(*v);
    else setF(v->node, NODE_TRANSLATE, {x, y, 0});
  }

  void setContentSize(int id, const Size& s) override {
    View* v = find(id);
    if (!v || !v->content || v->content == v->node) return;
    setF(v->content, NODE_WIDTH, {s.width});
    setF(v->content, NODE_HEIGHT, {s.height});
  }

  Size measure(int id, float maxWidth, float maxHeight) override {
    View* v = find(id);
    if (!v) return {};
    if (v->type == "text") {
      Paragraph& p = paragraph(*v);
      p.layout(maxWidth);
      const Size size = {p.width(), p.height()};
      // the node shows this paragraph as it is laid out
      if (v->onNode) p.layout(textWidth(*v));
      return size;
    }
    if (v->type == "button") return {std::min(lineWidth(v->title, v->labelSize, 500, false, v->labelFamily, density_) + 32, maxWidth), 40};
    if (v->type == "switch") return {44, 28};
    if (v->type == "slider") return {std::isinf(maxWidth) ? 200 : maxWidth, 40};
    if (v->type == "spinner") return {v->large ? 36.f : 20.f, v->large ? 36.f : 20.f};
    if (v->type == "textarea") return {std::isinf(maxWidth) ? 200 : maxWidth, 80};
    return {std::isinf(maxWidth) ? 200 : maxWidth, 40}; // input
  }

  void setTimer(int timer, double ms) override {
    auto* t = new uv_timer_t;
    t->data = reinterpret_cast<void*>(static_cast<intptr_t>(timer));
    uv_timer_init(loop_, t);
    uv_timer_start(t, [](uv_timer_t* t) {
      const int timer = static_cast<int>(reinterpret_cast<intptr_t>(t->data));
      uv_timer_stop(t);
      uv_close(reinterpret_cast<uv_handle_t*>(t), [](uv_handle_t* h) { delete reinterpret_cast<uv_timer_t*>(h); });
      if (current_ && current_->runtime) {
        napi_handle_scope scope = nullptr;
        napi_open_handle_scope(current_->env_, &scope);
        current_->guard([&] { current_->runtime->fireTimer(timer); });
        if (scope) napi_close_handle_scope(current_->env_, scope);
      }
      // at least 1 ms: libuv runs all that is due in one go, by a clock that stands still meanwhile. A timer of 0 ms set by a
      // timer would be due in the same go, and a chain of them kept the system from its turn (it ends an app after 6 s)
    }, static_cast<uint64_t>(std::max(1.0, ms)), 0);
  }

  void log(int level, const std::string& message) override {
    // phones show only warnings and errors of apps that are not debug builds: the lines of tests are warnings
#if LUPINE_TESTING
    if (level >= 1 && level < 3) level = 2;
#endif
    static const LogLevel levels[] = {LOG_DEBUG, LOG_INFO, LOG_WARN, LOG_ERROR};
    // hilog cuts long lines
    for (size_t at = 0; at < message.size() || at == 0; at += 3000) print(levels[std::clamp(level, 0, 3)], message.substr(at, 3000));
  }

  void command(int id, const std::string& name, const Value& value) override {
    View* v = find(id);
    if (!v) return;
    if (v->type == "webview") {
      if (name == "eval") callBridge("webEval", {jsNumber(id), jsString(toString(value))});
      return;
    }
    if (v->video) {
      if (name == "play") v->video->setPaused(false);
      else if (name == "pause") v->video->setPaused(true);
      else if (name == "seek") v->video->seek(toNumber(value));
      return;
    }
    if (name == "focus") setI(v->node, NODE_FOCUS_STATUS, 1);
    else if (name == "blur") setI(v->node, NODE_FOCUS_STATUS, 0);
    else if (name == "scrollTo" && v->type == "scroll") {
      // "x,y,animated"
      float x = 0, y = 0;
      int animated = 0;
      std::sscanf(toString(value).c_str(), "%f,%f,%d", &x, &y, &animated);
      // with snapInterval: to the nearest stop, as a finger would
      const bool across = getI(v->node, NODE_SCROLL_SCROLL_DIRECTION) == ARKUI_SCROLL_DIRECTION_HORIZONTAL;
      if (v->snap > 0) {
        float& at = across ? x : y;
        const float most = std::max(0.f, across ? getF(v->content, NODE_WIDTH) - v->frame.width : getF(v->content, NODE_HEIGHT) - v->frame.height);
        at = std::min(std::round(std::max(0.f, at) / v->snap) * v->snap, most);
      }
      ArkUI_NumberValue n[3];
      n[0].f32 = x;
      n[1].f32 = y;
      n[2].i32 = animated ? 300 : 0;
      ArkUI_AttributeItem item = {n, 3};
      api->setAttribute(v->node, NODE_SCROLL_OFFSET, &item);
      // at once: no scroll stop event comes
      if (!animated) rested(*v, across ? x : y);
    }
  }

  void draw(int id, Bytes commands, const std::string& texts) override {
    View* v = find(id);
    if (!v || v->type != "canvas") return;
    const size_t n = commands ? commands->size() / sizeof(float) : 0;
    v->commands.resize(n);
    if (n) std::memcpy(v->commands.data(), commands->data(), n * sizeof(float));
    v->texts = texts;
    api->markDirty(v->node, NODE_NEED_RENDER);
  }

  Value callSync(const std::string& name, const Args& a) override {
    if (name == "text.measure") return static_cast<double>(lineWidth(toString(arg(a, 0)), static_cast<float>(toNumber(arg(a, 1), 14)), toInt(arg(a, 2)) ?: 400, toBool(arg(a, 3)), toString(arg(a, 4)), density_));
    if (name == "view.window") {
      View* v = find(toInt(arg(a, 0)));
      ArkUI_IntOffset at = {0, 0};
      if (v) OH_ArkUI_NodeUtils_GetLayoutPositionInWindow(v->node, &at);
      return number(at.x / density_) + "," + number(at.y / density_);
    }
    if (name == "launchArgs") return std::string();
    if (name == "speech.stop" || name == "speech.pause" || name == "speech.resume") return callBridge("deviceSync", {jsString(name), jsString(joined(a))}), Value();
    // what ArkTS knows: "os\nmodel\nmaker\nversion\nid\ntablet\nscale\ntimezone\nclock24\nfontScale\nstill"; the network now
    // (and the changes later as "network" events)
    if (name == "device.info" || name == "network.watch") {
      napi_value r = callBridge(name == "device.info" ? "deviceInfo" : "networkWatch");
      if (!r) throw std::runtime_error(name + " failed");
      return text(env_, r);
    }
    if (name == "image.free") {
      auto it = pictures_.find(toInt(arg(a, 0)));
      if (it != pictures_.end()) {
        OH_Drawing_BitmapDestroy(it->second.bitmap);
        pictures_.erase(it);
      }
      return {};
    }
    // pixels, width, height, opaque
    if (name == "image.create") return static_cast<double>(addPicture(toBytes(arg(a, 0)), toInt(arg(a, 1)), toInt(arg(a, 2)), toBool(arg(a, 3))));
    if (name == "image.pixels") {
      auto it = pictures_.find(toInt(arg(a, 0)));
      if (it == pictures_.end()) throw std::runtime_error("no such image");
      return std::make_shared<std::vector<uint8_t>>(it->second.rgba);
    }
    if (name == "canvas.pixels") {
      int w, h;
      return std::make_shared<std::vector<uint8_t>>(paintCanvas(a, w, h));
    }
    throw std::runtime_error("no such function on harmony: " + name);
  }

  void call(int call, const std::string& name, const Args& a) override {
    if (name == "http.fetch") {
      const std::string method = toString(arg(a, 0)), url = toString(arg(a, 1)), headers = toString(arg(a, 2));
      const std::vector<uint8_t> body = toBytes(arg(a, 3));
      const double max = toNumber(arg(a, 4));
      const std::string file = toString(arg(a, 5));
      return work(call, [method, url, headers, body, max, file] {
        HttpReply reply = httpFetch(method, url, headers, body, 60000, false);
        if (max > 0 && reply.body.size() > max) throw std::runtime_error("the answer is larger than " + std::to_string(static_cast<long long>(max)) + " bytes");
        // a good answer into a file: its size is the body then
        if (!file.empty() && reply.status >= 200 && reply.status < 300) {
          std::ofstream out(file, std::ios::binary | std::ios::trunc);
          out.write(reinterpret_cast<const char*>(reply.body.data()), static_cast<std::streamsize>(reply.body.size()));
          out.close();
          if (!out) throw std::runtime_error("can't write " + file);
          const std::string size = std::to_string(reply.body.size());
          reply.body.assign(size.begin(), size.end());
        }
        return Value(std::make_shared<std::vector<uint8_t>>(packReply(reply)));
      });
    }
    if (name == "canvas.pixels" || name == "canvas.png") {
      // painted here (the pictures are of this thread), packed on another one
      int w, h;
      auto pixels = std::make_shared<std::vector<uint8_t>>(paintCanvas(a, w, h));
      if (name == "canvas.pixels") return post([this, call, pixels] {
        if (runtime) runtime->answer(call, true, Value(pixels));
      });
      return work(call, [pixels, w, h] {
        auto png = std::make_shared<std::vector<uint8_t>>(encodePng(*pixels, w, h));
        if (png->empty()) throw std::runtime_error("can't make the PNG file");
        return Value(png);
      });
    }
    if (name == "image.load") return loadImage(call, toString(arg(a, 0)), toString(arg(a, 1)));
    if (name == "font.load") return loadFont(call, toString(arg(a, 0)), toString(arg(a, 1)));
    if (name == "clipboard.set") {
      const std::string text = toString(arg(a, 0));
      return work(call, [text] {
        setClipboard(text);
        return Value();
      });
    }
    // ArkTS asks the user, and answers with reply()
    if (name == "permission") return (void)callBridge("permission", {jsNumber(call), jsString(toString(arg(a, 0)))});
    // ArkTS answers with reply()
    if (name == "secure.get" || name == "secure.set" || name == "secure.remove")
      return (void)callBridge("secure", {jsNumber(call), jsString(name.substr(7)), jsString(toString(arg(a, 0))), jsString(toString(arg(a, 1)))});
    if (name == "biometrics.available") return (void)callBridge("biometrics", {jsNumber(call)});
    if (name == "geolocation.permission") return (void)callBridge("permission", {jsNumber(call), jsString("location")});
    // services/Device.ets: notifications, speech, what plays, motion, where it is; it answers with reply()
    if (name.compare(0, 14, "notifications.") == 0 || name.compare(0, 7, "speech.") == 0 || name.compare(0, 9, "playback.") == 0 || name.compare(0, 7, "motion.") == 0 || name.compare(0, 12, "geolocation.") == 0)
      return (void)callBridge("device", {jsNumber(call), jsString(name), jsString(joined(a))});
    if (name == "clipboard.get") return work(call, [] { return Value(getClipboard()); });
    // the pixels of a file: [width, height (u32), pixels]; at most max on the longer side, turned as the camera was held
    if (name == "picture.decode") {
      const std::vector<uint8_t> data = toBytes(arg(a, 0));
      const int max = toInt(arg(a, 1));
      return work(call, [data, max] {
        std::vector<uint8_t> rgba;
        int w = 0, h = 0;
        std::string error;
        if (!decodePicture(data, max, true, rgba, w, h, error)) throw std::runtime_error("decodeImage: " + error);
        auto out = std::make_shared<std::vector<uint8_t>>(8 + rgba.size());
        const uint32_t size[2] = {static_cast<uint32_t>(w), static_cast<uint32_t>(h)};
        std::memcpy(out->data(), size, 8);
        std::memcpy(out->data() + 8, rgba.data(), rgba.size());
        return Value(out);
      });
    }
    // pixels, width, height, type, quality (0 to 1) -> the file
    if (name == "picture.encode") {
      const std::vector<uint8_t> data = toBytes(arg(a, 0));
      const int w = toInt(arg(a, 1)), h = toInt(arg(a, 2));
      const std::string type = toString(arg(a, 3));
      const int quality = static_cast<int>(std::lround(std::clamp(toNumber(arg(a, 4)), 0.0, 1.0) * 100));
      return work(call, [data, w, h, type, quality] {
        if (type != "image/jpeg" && type != "image/png" && type != "image/webp") throw std::runtime_error("encodeImage: " + type + " is not available");
        if (w <= 0 || h <= 0 || data.size() < static_cast<size_t>(w) * h * 4) throw std::runtime_error("encodeImage: not as many pixels as width x height");
        auto file = std::make_shared<std::vector<uint8_t>>(encodeRgba(data, w, h, type.c_str(), type == "image/png" ? 100 : quality));
        if (file->empty()) throw std::runtime_error("encodeImage: can't make the " + type + " file");
        return Value(file);
      });
    }
    // services/Platform.ets and the plugins of the app (ArkTS): true when one of them has it; it answers with reply()
    if (name == "statusBar") statusBarSet_ = true;
    napi_value handled = callBridge("platform", {jsNumber(call), jsString(name), jsArray(a)});
    bool has = false;
    if (handled && napi_get_value_bool(env_, handled, &has) == napi_ok && has) return;
    post([this, call, name] {
      if (runtime) runtime->answer(call, false, name + " is not available on harmony yet");
    });
  }

  void fontsChanged() override {
    for (auto& [id, v] : views_)
      if (v->type == "text") {
        retire(*v);
        showText(*v);
      } else if (v->type == "canvas") api->markDirty(v->node, NODE_NEED_RENDER);
  }

  // font.load: the family for the texts of OH_Drawing (paragraphs, canvases) and for ArkUI (buttons, fields)
  void loadFont(int call, const std::string& family, const std::string& src) {
    std::string file = src, error;
    if (src.compare(0, 7, "asset:/") == 0) {
      // a raw file of the app: OH_Drawing and ArkUI take files
      std::vector<uint8_t> data;
      file = cache_ + "/font-" + std::to_string(std::hash<std::string>{}(src)) + ".ttf";
      std::ofstream out(file, std::ios::binary);
      if (!readAsset(src.substr(7), data)) error = "font: no " + src;
      else out.write(reinterpret_cast<const char*>(data.data()), static_cast<std::streamsize>(data.size()));
    }
    if (error.empty()) {
      const uint32_t r = OH_Drawing_RegisterFont(OH_Drawing_GetFontCollectionGlobalInstance(), family.c_str(), file.c_str());
      if (r != 0) error = "font: can't load " + src + " (" + std::to_string(r) + ")";
      else callBridge("registerFont", {jsString(family), jsString(file)});
    }
    post([this, call, error] {
      if (runtime) runtime->answer(call, error.empty(), error.empty() ? Value() : Value(error));
    });
  }

  void requestFrame() override {
    if (frameAsked_) return;
    frameAsked_ = true;
    OH_NativeVSync_RequestFrame(vsync_, [](long long nanos, void* self) {
      static_cast<HarmonyHost*>(self)->post([self, nanos] {
        auto* host = static_cast<HarmonyHost*>(self);
        host->frameAsked_ = false;
        if (host->runtime) host->guard([&] { host->runtime->frame(nanos / 1e6); });
      });
    }, this);
  }

  void post(std::function<void()> task) override {
    {
      std::lock_guard<std::mutex> lock(mutex_);
      tasks_.push_back(std::move(task));
    }
    uv_async_send(&wake_);
  }

  std::string directory(const std::string& kind) override { return kind == "cache" ? cache_ : documents_; }

  bool readAsset(const std::string& name, std::vector<uint8_t>& data) override {
    RawFile* file = OH_ResourceManager_OpenRawFile(resources_, name.c_str());
    if (!file) return false;
    data.resize(static_cast<size_t>(OH_ResourceManager_GetRawFileSize(file)));
    const int read = OH_ResourceManager_ReadRawFile(file, data.data(), data.size());
    OH_ResourceManager_CloseRawFile(file);
    return read == static_cast<int>(data.size());
  }

  std::string language() override { return language_; }

  bool decodeSound(const std::string& file, Sound& sound) override { return decodeSoundFile(file, sound); }

  Value getItem(const std::string& key) override {
    auto it = items_.find(key);
    return it == items_.end() ? Value() : Value(it->second);
  }
  void setItem(const std::string& key, const Value& value) override {
    if (isNull(value)) items_.erase(key);
    else items_[key] = toString(value);
    saveItems();
  }

  void setProp(int id, const std::string& name, const Value& value) override {
    View* v = find(id);
    if (!v) return;
    if (v->type == "text" && setText(*v, name, value)) return;
    if (v->type == "webview" && (name == "src" || name == "html")) return (void)callBridge("webLoad", {jsNumber(id), jsString(name), jsString(toString(value))});
    if (v->video) {
      if (name == "src" || name == "headers") return setSource(*v, name, toString(value));
      if (name == "paused") return v->video->setPaused(toBool(value));
      if (name == "muted") return v->video->setMuted(toBool(value));
      if (name == "loop") return v->video->setLoop(toBool(value));
      if (name == "resizeMode") return v->video->setCover(toString(value) != "contain");
    }
    if (v->glView) {
      if (name == "antialias") return (void)(v->glView->antialias = toBool(value));
      if (name == "alpha") return (void)(v->glView->alpha = toBool(value));
    }
    ArkUI_NodeHandle n = v->node;
    if (name == "backgroundColor") {
      uint32_t argb = 0;
      if (!parseColor(toString(value), argb) && id == Runtime::kRoot) argb = 0xffffffff;
      setU(n, NODE_BACKGROUND_COLOR, argb);
    } else if (name == "backgroundImage") {
      float angle;
      std::vector<uint32_t> colors;
      std::vector<float> stops;
      if (parseGradient(toString(value), angle, colors, stops)) {
        ArkUI_ColorStop list = {colors.data(), stops.data(), static_cast<int>(colors.size())};
        ArkUI_NumberValue nv[3];
        nv[0].f32 = angle;
        nv[1].i32 = ARKUI_LINEAR_GRADIENT_DIRECTION_CUSTOM;
        nv[2].i32 = 0;
        ArkUI_AttributeItem item = {nv, 3, nullptr, &list};
        api->setAttribute(n, NODE_LINEAR_GRADIENT, &item);
      } else {
        api->resetAttribute(n, NODE_LINEAR_GRADIENT);
      }
    } else if (name == "boxShadow") {
      float s[3];
      uint32_t color;
      if (parseShadow(toString(value), s, color)) {
        ArkUI_NumberValue nv[6];
        nv[0].f32 = s[2] * density_;
        nv[1].i32 = 0;
        nv[2].f32 = s[0] * density_;
        nv[3].f32 = s[1] * density_;
        nv[4].i32 = ARKUI_SHADOW_TYPE_COLOR;
        nv[5].u32 = color;
        ArkUI_AttributeItem item = {nv, 6};
        api->setAttribute(n, NODE_CUSTOM_SHADOW, &item);
      } else {
        api->resetAttribute(n, NODE_CUSTOM_SHADOW);
      }
    } else if (name == "opacity") {
      v->opacity = static_cast<float>(toNumber(value, 1));
      if (!v->repeating || v->repeat.find("opacity") == std::string::npos) setF(n, NODE_OPACITY, {v->opacity});
    } else if (name == "repeat") {
      v->repeat = toString(value);
      if (v->repeating) stopRepeat(*v);
      // once it is in its parent
      if (!v->repeat.empty())
        post([this, id] {
          View* w = find(id);
          if (w && !w->repeat.empty() && !w->repeating) startRepeat(*w);
        });
    }
    else if (name == "borderWidth") {
      v->borderWidth = static_cast<float>(toNumber(value));
      setF(n, NODE_BORDER_WIDTH, {v->borderWidth});
    } else if (name == "borderColor") {
      uint32_t argb = 0;
      parseColor(toString(value), argb);
      setU(n, NODE_BORDER_COLOR, argb);
    } else if (name == "borderRadius") {
      v->radius = static_cast<float>(toNumber(value));
      corners(*v);
    } else if (name == "borderTopLeftRadius" || name == "borderTopRightRadius" || name == "borderBottomRightRadius" || name == "borderBottomLeftRadius") {
      static const char* names[] = {"borderTopLeftRadius", "borderTopRightRadius", "borderBottomRightRadius", "borderBottomLeftRadius"};
      for (int i = 0; i < 4; i++)
        if (name == names[i]) v->corners[i] = static_cast<float>(toNumber(value, -1));
      corners(*v);
    } else if (name == "overflow") setI(n, NODE_CLIP, toString(value) == "hidden");
    else if (name == "scale" || name == "scaleX" || name == "scaleY" || name == "rotate" || name == "rotateX" || name == "rotateY") {
      const bool scale = name.compare(0, 5, "scale") == 0;
      (name == "scale" ? v->scale : name == "scaleX" ? v->scaleX : name == "scaleY" ? v->scaleY : name == "rotate" ? v->rotate : name == "rotateX" ? v->rotateX : v->rotateY) =
          static_cast<float>(toNumber(value, scale ? 1 : 0));
      if (scale ? v->scales : v->turns && name == "rotate") startRepeat(*v);
      else transform(*v);
    } else if (name == "hidden") setI(n, NODE_VISIBILITY, toBool(value) ? ARKUI_VISIBILITY_HIDDEN : ARKUI_VISIBILITY_VISIBLE);
    else if (name == "catchTouches") {
      v->catchTouches = toBool(value);
      hitTest(*v);
    } else if (name == "pointerEvents") {
      v->pointerEvents = toString(value);
      hitTest(*v);
    } else if (name == "testID") setS(n, NODE_ID, toString(value));
    else if (name == "disabled") {
      v->disabled = toBool(value);
      setI(n, NODE_ENABLED, !v->disabled);
    } else if (name == "appearance") {
      dark_ = toString(value) == "dark";
      // the clock over a dark page is white, unless the app has said it itself (statusBar)
      if (!statusBarSet_) callBridge("platform", {jsNumber(-1), jsString("statusBar"), jsArray({std::string(dark_ ? "light" : "dark")})});
      for (auto& [i, t] : views_)
        if (t->type == "text" && !t->ownColor) {
          t->spec.color = plainText();
          retire(*t);
          showText(*t);
        } else if (t->type == "icon" && !t->ownIconColor) {
          t->iconColor = plainText();
          api->markDirty(t->node, NODE_NEED_RENDER);
        } else if (t->type == "input" || t->type == "textarea") fieldColors(*t);
    } else if (name == "exit") callBridge("exit");
    else if (name == "title") {
      v->title = toString(value);
      if (v->type == "button") setS(n, NODE_BUTTON_LABEL, v->title);
    } else if (name == "value") {
      if (v->type == "switch") {
        v->value = toBool(value);
        setI(n, NODE_TOGGLE_VALUE, toBool(value));
      } else if (v->type == "slider") {
        v->value = toNumber(value);
        setF(n, NODE_SLIDER_VALUE, {static_cast<float>(v->value)});
      } else if (v->type == "input" || v->type == "textarea") {
        v->inputText = toString(value);
        setS(n, v->type == "input" ? NODE_TEXT_INPUT_TEXT : NODE_TEXT_AREA_TEXT, v->inputText);
      }
    } else if (name == "min" || name == "max") {
      (name == "min" ? v->min : v->max) = toNumber(value, name == "max" ? 1 : 0);
      setF(n, name == "min" ? NODE_SLIDER_MIN_VALUE : NODE_SLIDER_MAX_VALUE, {static_cast<float>(name == "min" ? v->min : v->max)});
    } else if (name == "step") {
      v->step = toNumber(value);
      if (v->step > 0) setF(n, NODE_SLIDER_STEP, {static_cast<float>(v->step)});
    } else if (name == "placeholder") setS(n, v->type == "textarea" ? NODE_TEXT_AREA_PLACEHOLDER : NODE_TEXT_INPUT_PLACEHOLDER, toString(value));
    else if (name == "placeholderColor") {
      v->ownPlaceholder = parseColor(toString(value), v->placeholderColor);
      fieldColors(*v);
    } else if (name == "secureTextEntry" || name == "keyboardType") {
      if (name == "keyboardType") v->keyboard = toString(value);
      else v->secure = toBool(value);
      const std::string& k = v->keyboard;
      if (v->type == "input")
        setI(n, NODE_TEXT_INPUT_TYPE, v->secure ? (k == "number" ? ARKUI_TEXTINPUT_TYPE_NUMBER_PASSWORD : ARKUI_TEXTINPUT_TYPE_PASSWORD) : k == "number" ? ARKUI_TEXTINPUT_TYPE_NUMBER : k == "decimal" ? ARKUI_TEXTINPUT_TYPE_NUMBER_DECIMAL : k == "email" ? ARKUI_TEXTINPUT_TYPE_EMAIL : k == "phone" ? ARKUI_TEXTINPUT_TYPE_PHONE_NUMBER : ARKUI_TEXTINPUT_TYPE_NORMAL);
    } else if (name == "maxLength") setI(n, v->type == "textarea" ? NODE_TEXT_AREA_MAX_LENGTH : NODE_TEXT_INPUT_MAX_LENGTH, toInt(value) > 0 ? toInt(value) : 1 << 30);
    else if (name == "color") {
      uint32_t argb = plainText();
      const bool own = parseColor(toString(value), argb);
      if (v->type == "icon") {
        v->iconColor = argb;
        v->ownIconColor = own;
        api->markDirty(n, NODE_NEED_RENDER);
      } else if (v->type == "spinner") setU(n, NODE_LOADING_PROGRESS_COLOR, argb);
      else if (v->type == "input" || v->type == "textarea") {
        v->ownColor = own;
        v->fieldColor = argb;
        fieldColors(*v);
      }
      else setU(n, NODE_FONT_COLOR, argb);
    } else if (name == "fontSize" && (v->type == "input" || v->type == "textarea" || v->type == "button")) {
      v->labelSize = static_cast<float>(toNumber(value, 16));
      setF(n, NODE_FONT_SIZE, {v->labelSize});
    } else if (name == "fontFamily" && (v->type == "input" || v->type == "textarea" || v->type == "button")) {
      // a family of font.load: ArkUI has it too (registerFont of Index.ets)
      v->labelFamily = toString(value);
      setS(n, NODE_FONT_FAMILY, v->labelFamily);
    }
    else if (name == "size") v->large = toString(value) == "large";
    else if (v->type == "icon" && (name == "path" || name == "fill" || name == "strokeWidth")) {
      if (name == "path") v->icon = parseIconPath(toString(value));
      else if (name == "fill") v->fill = toBool(value);
      else v->strokeWidth = static_cast<float>(toNumber(value, 2));
      api->markDirty(n, NODE_NEED_RENDER);
    }
    else if (name == "horizontal" && v->type == "scroll") setI(n, NODE_SCROLL_SCROLL_DIRECTION, toBool(value) ? ARKUI_SCROLL_DIRECTION_HORIZONTAL : ARKUI_SCROLL_DIRECTION_VERTICAL);
    else if (name == "scrollEnabled" && v->type == "scroll") {
      v->scrollEnabled = isNull(value) || toBool(value);
      setI(n, NODE_SCROLL_ENABLE_SCROLL_INTERACTION, v->scrollEnabled);
    } else if (name == "grabTouches") {
      const std::string& way = toString(value);
      v->grab = way == "x" || way == "y" ? way[0] : toBool(value) ? 1 : 0;
    }
    else if (name == "showsIndicator" && v->type == "scroll") setI(n, NODE_SCROLL_BAR_DISPLAY_MODE, toBool(value) ? ARKUI_SCROLL_BAR_DISPLAY_MODE_AUTO : ARKUI_SCROLL_BAR_DISPLAY_MODE_OFF);
    else if (name == "paging" && v->type == "scroll") setI(n, NODE_SCROLL_ENABLE_PAGING, toBool(value));
    else if (name == "snapInterval" && v->type == "scroll") {
      v->snap = static_cast<float>(toNumber(value));
      if (v->snap > 0) {
        ArkUI_NumberValue s[4];
        s[0].i32 = ARKUI_SCROLL_SNAP_ALIGN_START;
        s[1].i32 = 1;
        s[2].i32 = 1;
        s[3].f32 = v->snap;
        ArkUI_AttributeItem item = {s, 4};
        api->setAttribute(n, NODE_SCROLL_SNAP, &item);
      } else api->resetAttribute(n, NODE_SCROLL_SNAP);
    }
    else if (name == "page" && v->type == "scroll") showPage(*v, toInt(value), true);
    else if ((name == "src" || name == "headers") && v->type == "image") setSource(*v, name, toString(value));
    else if (name == "resizeMode" && v->type == "image") {
      const std::string& m = toString(value);
      setI(n, NODE_IMAGE_OBJECT_FIT, m == "contain" ? ARKUI_OBJECT_FIT_CONTAIN : m == "stretch" ? ARKUI_OBJECT_FIT_FILL : m == "center" ? ARKUI_OBJECT_FIT_NONE : ARKUI_OBJECT_FIT_COVER);
    }
  }

#if LUPINE_TESTING
  Value test(int id, const std::string& action, const Value& a) override {
    if (action == "screenshot") return screenshot(toString(a));
    if (action == "windowActive") return windowActive;
    View* v = find(id);
    if (!v) return std::string("<missing>");
    if (action == "width") return static_cast<double>(v->frame.width);
    if (action == "height") return static_cast<double>(v->frame.height);
    if (action == "x") return static_cast<double>(v->frame.x);
    if (action == "y") return static_cast<double>(v->frame.y);
    if (action == "screenX" || action == "screenY") {
      // where it is shown: with its translation (a page that follows a finger), as getLocationInWindow on Android
      ArkUI_IntOffset at = {0, 0};
      OH_ArkUI_NodeUtils_GetPositionWithTranslateInWindow(v->node, &at);
      return (action == "screenX" ? at.x : at.y) / static_cast<double>(density_);
    }
    if (action == "text") {
      if (v->type == "text") return v->spec.spans.empty() ? v->spec.text : plainOf(v->spec.spans);
      if (v->type == "button") return v->title;
      if (v->type == "input" || v->type == "textarea") return v->inputText;
      return std::string();
    }
    if (action == "value") return v->type == "switch" ? Value(v->value != 0) : Value(v->value);
    if (action == "enabled") return !v->disabled;
    if (action == "loaded") return v->loaded;
    if (action == "click") {
      if (v->disabled || !v->events.count("press")) return false;
      emit(id, "press", {});
      return true;
    }
    if (action == "longPress") {
      if (v->disabled || !v->events.count("longPress")) return false;
      emit(id, "longPress", {});
      return true;
    }
    if (action == "toggle" && v->type == "switch") {
      v->value = !v->value;
      setI(v->node, NODE_TOGGLE_VALUE, v->value != 0);
      if (v->events.count("valueChange")) emit(id, "valueChange", v->value != 0);
      return true;
    }
    if (action == "type" && (v->type == "input" || v->type == "textarea")) {
      v->inputText += toString(a);
      setS(v->node, v->type == "input" ? NODE_TEXT_INPUT_TEXT : NODE_TEXT_AREA_TEXT, v->inputText);
      if (v->events.count("changeText")) emit(id, "changeText", v->inputText);
      return true;
    }
    if (action == "touch") return emit(id, "touch", toString(a)), true;
    if (action == "tapText") { // "x,y" in the view
      float x = 0, y = 0;
      std::sscanf(toString(a).c_str(), "%f,%f", &x, &y);
      const int span = spanAt(*v, x, y);
      if (span >= 0) emit(id, "spanPress", static_cast<double>(span));
      return span >= 0;
    }
    if (action == "finger") { // "down | move | up,x,y" in the view (the root: in the page)
      // a real finger, through all of the system: the script of the cloud phone gives it (uitest) when it reads this
      char type[8] = {};
      float x = 0, y = 0;
      std::sscanf(toString(a).c_str(), "%7[a-z],%f,%f", type, &x, &y);
      ArkUI_IntOffset at = {0, 0};
      if (id != Runtime::kRoot) OH_ArkUI_NodeUtils_GetPositionWithTranslateInWindow(v->node, &at);
      print(LOG_WARN, std::string("lupine: FINGER ") + type + " " + std::to_string(std::lround(at.x + x * density_)) + " " + std::to_string(std::lround(at.y + y * density_)));
      return true;
    }
    if (action == "pixel") { // "x,y" in the view (its box before transforms): "r,g,b,a" of what the window shows there
      float x = 0, y = 0;
      std::sscanf(toString(a).c_str(), "%f,%f", &x, &y);
      ArkUI_IntOffset at = {0, 0};
      OH_ArkUI_NodeUtils_GetLayoutPositionInWindow(v->node, &at);
      return pixel(static_cast<int>(std::lround(at.x + x * density_)), static_cast<int>(std::lround(at.y + y * density_)));
    }
    if (action == "focus") return setI(v->node, NODE_FOCUS_STATUS, 1), true;
    if (action == "blur") return setI(v->node, NODE_FOCUS_STATUS, 0), true;
    if (action == "focused") return getI(v->node, NODE_FOCUS_STATUS) != 0;
    if (action == "caret" && v->type == "input") {
      if (isNull(a)) return static_cast<double>(getI(v->node, NODE_TEXT_INPUT_CARET_OFFSET));
      return setI(v->node, NODE_TEXT_INPUT_CARET_OFFSET, toInt(a)), true;
    }
    if (action == "fits") {
      if (v->type != "text") return true;
      Paragraph& p = paragraph(*v);
      return p.height() <= v->frame.height - v->padding.top - v->padding.bottom + 0.5f;
    }
    if (action == "exit") return callBridge("exit"), true;
    return std::string("<no action ") + action + ">";
  }
#endif

#if LUPINE_TESTING
  // A picture of the window for tests on cloud phones, whose video comes late: as JPEG in the log, in parts
  // ("SHOTDATA name part count base64"), a few per second (the log of an app has a limit)
  // the whole window (ArkTS: also what is outside the root, dialogs of the app), sent with picture(). Not
  // OH_ArkUI_GetNodeSnapshot: it waits for a frame, and a window under another one (the consent screen of the input
  // method) has none: the app hangs until the system ends it.
  Value screenshot(const std::string& file) {
    std::string name = file;
    if (name.size() > 4 && name.compare(name.size() - 4, 4, ".png") == 0) name.resize(name.size() - 4);
    napi_value asked = callBridge("windowShot", {jsString(name), jsNumber(1.5 / density_)});
    bool ok = false;
    if (asked && napi_get_value_bool(env_, asked, &ok) == napi_ok && ok) return true;
    return std::string("no window shot");
  }
  // the root as it is drawn, in pixels of the window (kept for a moment: tests ask for many points). Not while another
  // window is in front (the consent screen of the input method): the snapshot waits for a frame that does not come.
  Value pixel(int x, int y) {
    if (!windowActive) return std::string("the window is not in front");
    const auto now = std::chrono::steady_clock::now();
    if (shotPixels_.empty() || now - shotPixelsAt_ > std::chrono::milliseconds(150)) {
      shotPixels_.clear();
      OH_PixelmapNative* pixelmap = nullptr;
      if (OH_ArkUI_GetNodeSnapshot(find(Runtime::kRoot)->node, nullptr, &pixelmap) != ARKUI_ERROR_CODE_NO_ERROR || !pixelmap) return std::string("no snapshot");
      OH_Pixelmap_ImageInfo* info = nullptr;
      OH_PixelmapImageInfo_Create(&info);
      OH_PixelmapNative_GetImageInfo(pixelmap, info);
      uint32_t w = 0, h = 0, stride = 0;
      int32_t format = 0;
      OH_PixelmapImageInfo_GetWidth(info, &w);
      OH_PixelmapImageInfo_GetHeight(info, &h);
      OH_PixelmapImageInfo_GetRowStride(info, &stride);
      OH_PixelmapImageInfo_GetPixelFormat(info, &format);
      OH_PixelmapImageInfo_Release(info);
      std::vector<uint8_t> bytes(static_cast<size_t>(stride ? stride : w * 4) * h);
      size_t size = bytes.size();
      const bool read = OH_PixelmapNative_ReadPixels(pixelmap, bytes.data(), &size) == IMAGE_SUCCESS;
      OH_PixelmapNative_Release(pixelmap);
      if (!read) return std::string("no pixels");
      shotPixels_ = std::move(bytes);
      shotWidth_ = static_cast<int>(w);
      shotHeight_ = static_cast<int>(h);
      shotStride_ = static_cast<int>(stride ? stride : w * 4);
      shotBgra_ = format == PIXEL_FORMAT_BGRA_8888;
      shotPixelsAt_ = now;
    }
    if (x < 0 || y < 0 || x >= shotWidth_ || y >= shotHeight_) return std::string("outside");
    const uint8_t* p = &shotPixels_[static_cast<size_t>(y) * shotStride_ + static_cast<size_t>(x) * 4];
    const int r = shotBgra_ ? p[2] : p[0], b = shotBgra_ ? p[0] : p[2];
    return std::to_string(r) + "," + std::to_string(p[1]) + "," + std::to_string(b) + "," + std::to_string(p[3]);
  }
  std::vector<uint8_t> shotPixels_;
  std::chrono::steady_clock::time_point shotPixelsAt_;
  int shotWidth_ = 0, shotHeight_ = 0, shotStride_ = 0;
  bool shotBgra_ = false;

  // a picture in the log (the video of a cloud phone comes late): "SHOTDATA name part count base64"
  void sendPicture(const std::string& name, const std::vector<uint8_t>& jpeg) {
    static const char* digits = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    std::string text;
    for (size_t i = 0; i < jpeg.size(); i += 3) {
      const uint32_t n = jpeg[i] << 16 | (i + 1 < jpeg.size() ? jpeg[i + 1] << 8 : 0) | (i + 2 < jpeg.size() ? jpeg[i + 2] : 0);
      text += digits[n >> 18 & 63];
      text += digits[n >> 12 & 63];
      text += i + 1 < jpeg.size() ? digits[n >> 6 & 63] : '=';
      text += i + 2 < jpeg.size() ? digits[n & 63] : '=';
    }
    const size_t part = 2000, count = (text.size() + part - 1) / part;
    for (size_t i = 0; i < count; i++) shotLines_.push_back("SHOTDATA " + name + " " + std::to_string(i) + " " + std::to_string(count) + " " + text.substr(i * part, part));
    sendShotLines();
  }
  void sendShotLines() {
    if (shotTimer_ || shotLines_.empty()) return;
    shotTimer_ = new uv_timer_t;
    shotTimer_->data = this;
    uv_timer_init(loop_, shotTimer_);
    uv_timer_start(shotTimer_, [](uv_timer_t* t) {
      auto* self = static_cast<HarmonyHost*>(t->data);
      if (!self->shotLines_.empty()) {
        print(LOG_WARN, self->shotLines_.front());
        self->shotLines_.pop_front();
      }
      if (self->shotLines_.empty()) {
        uv_timer_stop(t);
        uv_close(reinterpret_cast<uv_handle_t*>(t), [](uv_handle_t* h) { delete reinterpret_cast<uv_timer_t*>(h); });
        self->shotTimer_ = nullptr;
      }
    }, 100, 100);
  }
#endif

  void setWindow(float width, float height, const Insets& insets, bool dark) {
    if (runtime) guard([&] { runtime->setWindow({width, height, insets, dark}); });
  }

  // the back key: true if the app has handled it
  bool back() {
    if (!runtime) return false;
    guard([&] { runtime->dispatchEvent(0, "back", {}); });
    return true;
  }

  // a JS error must not end the app; it is in the log
  template <typename F>
  void guard(F&& f) {
    try {
      f();
    } catch (const std::exception& e) {
      log(3, std::string("error: ") + e.what());
    }
  }

  std::unique_ptr<Runtime> runtime;
  float density() const { return density_; }
  // false while another window is in front of the app's (windowEvent of EntryAbility)
  bool windowActive = true;
  // the app in the background (appState); since when the window is in front again
  bool background_ = false;
  std::chrono::steady_clock::time_point frontSince_;
  void inFront(bool active, bool background) {
    if ((active && !background) && !(windowActive && !background_)) frontSince_ = std::chrono::steady_clock::now();
    windowActive = active;
    background_ = background;
  }

 private:
  View* find(int id) {
    auto it = views_.find(id);
    return it == views_.end() ? nullptr : it->second.get();
  }

  // the colors that a field has when the app gives none
  void fieldColors(View& v) {
    setU(v.node, NODE_FONT_COLOR, v.ownColor ? v.fieldColor : plainText());
    setU(v.node, v.type == "textarea" ? NODE_TEXT_AREA_PLACEHOLDER_COLOR : NODE_TEXT_INPUT_PLACEHOLDER_COLOR, v.ownPlaceholder ? v.placeholderColor : dark_ ? 0x99ebebf5 : 0x993c3c43);
  }

  uint32_t plainText() const { return dark_ ? 0xfff2f2f7 : 0xff1c1c1e; }

  static std::string plainOf(const std::string& spans) {
    std::string out;
    size_t at = 0;
    while (at <= spans.size()) {
      size_t end = spans.find('\x1e', at);
      if (end == std::string::npos) end = spans.size();
      out += spans.substr(at, std::min(spans.find('\x1f', at), end) - at);
      at = end + 1;
    }
    return out;
  }

  bool setText(View& v, const std::string& name, const Value& value) {
    TextSpec& s = v.spec;
    if (name == "text") {
      s.text = toString(value);
      s.spans.clear();
    } else if (name == "spans") s.spans = toString(value);
    else if (name == "fontSize") s.size = static_cast<float>(toNumber(value, 14));
    else if (name == "fontWeight") s.weight = parseWeight(toString(value));
    else if (name == "fontStyle") s.italic = toString(value) == "italic";
    else if (name == "fontFamily") s.family = toString(value);
    else if (name == "lineHeight") s.lineHeight = static_cast<float>(toNumber(value));
    else if (name == "letterSpacing") s.letterSpacing = static_cast<float>(toNumber(value));
    else if (name == "textDecorationLine") {
      s.underline = toString(value) == "underline";
      s.strike = toString(value) == "line-through";
    } else if (name == "textAlign") s.align = toString(value) == "center" ? 1 : toString(value) == "right" ? 2 : 0;
    else if (name == "numberOfLines") s.lines = toInt(value);
    else if (name == "color") {
      v.ownColor = parseColor(toString(value), s.color);
      if (!v.ownColor) s.color = plainText();
    } else if (name == "textGradient") {
      if (!parseGradient(toString(value), s.gradientAngle, s.gradientColors, s.gradientStops)) s.gradientColors.clear();
    } else return false;
    retire(v);
    showText(v);
    return true;
  }

  // the text has changed: a new paragraph. The one that the node has stays for a while: ArkUI keeps the paragraphs of
  // the last layout (ParagraphManager) until the next one, and a text may change several times before that (freed at
  // once, the next layout read freed memory: SIGSEGV in ParagraphManager::GetPlaceholderRects).
  void retire(View& v) {
    if (v.onNode && v.paragraph) later(std::move(v.paragraph));
    v.paragraph.reset();
    v.onNode = false;
  }

  // freed after a second, when no layout has it any more
  void later(std::unique_ptr<Paragraph> p) {
    retired_.push_back({std::chrono::steady_clock::now(), std::move(p)});
    if (retireTimer_) return;
    retireTimer_ = new uv_timer_t;
    retireTimer_->data = this;
    uv_timer_init(loop_, retireTimer_);
    uv_timer_start(retireTimer_, [](uv_timer_t* t) {
      auto* self = static_cast<HarmonyHost*>(t->data);
      // not while the window is hidden or covered: nothing is laid out then, and when it is in front again ArkUI draws
      // what it had (SIGSEGV in TextContentModifier::DrawText after the screen of the input method). A second after
      // it was retired and the window was in front again
      if (!self->windowActive || self->background_) return;
      const auto old = std::chrono::steady_clock::now() - std::chrono::seconds(1);
      auto& list = self->retired_;
      while (!list.empty() && std::max(list.front().first, self->frontSince_) < old) list.pop_front();
      if (list.empty()) {
        uv_timer_stop(t);
        uv_close(reinterpret_cast<uv_handle_t*>(t), [](uv_handle_t* h) { delete reinterpret_cast<uv_timer_t*>(h); });
        self->retireTimer_ = nullptr;
      }
    }, 500, 500);
  }

  Paragraph& paragraph(View& v) {
    if (!v.paragraph) v.paragraph = std::make_unique<Paragraph>(v.spec, density_);
    return *v.paragraph;
  }

  // the paragraph, laid out for the width of the frame, into the Text node
  void showText(View& v) {
    if (v.frame.width <= 0) return;
    Paragraph& p = paragraph(v);
    p.layout(textWidth(v));
    ArkUI_AttributeItem item = {nullptr, 0, nullptr, p.styled()};
    api->setAttribute(v.node, NODE_TEXT_CONTENT_WITH_STYLED_STRING, &item);
    v.onNode = true;
    api->markDirty(v.node, NODE_NEED_RENDER);
  }

  float textWidth(const View& v) const { return std::max(0.f, v.frame.width - v.padding.left - v.padding.right) + 0.5f / density_; }

  void corners(View& v) {
    float c[4];
    for (int i = 0; i < 4; i++) c[i] = v.corners[i] >= 0 ? v.corners[i] : v.radius;
    // ArkUI: top left, top right, bottom left, bottom right
    setF(v.node, NODE_BORDER_RADIUS, {c[0], c[1], c[3], c[2]});
  }

  // scale and the turns in one matrix, as on iOS: perspective(1000px) rotate(r) rotateX(x) rotateY(y) scale(s) scale(sx, sy),
  // the first applied last, around the middle (the default center). Rows of a row vector (v' = v M), which is the order of
  // NODE_TRANSFORM; the matrix is in px (1000 vp of perspective, as 1000 pt on iOS).
  void transform(View& v) {
    using M = std::array<float, 16>;
    auto mul = [](const M& a, const M& b) {
      M r{};
      for (int i = 0; i < 4; i++)
        for (int j = 0; j < 4; j++)
          for (int k = 0; k < 4; k++) r[i * 4 + j] += a[i * 4 + k] * b[k * 4 + j];
      return r;
    };
    auto turn = [](float degrees, int axis) {
      const float a = degrees * static_cast<float>(M_PI) / 180, c = std::cos(a), s = std::sin(a);
      if (axis == 2) return M{c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1};
      if (axis == 0) return M{1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1};
      return M{c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1};
    };
    M m{v.scales ? 1 : v.scale * v.scaleX, 0, 0, 0, 0, v.scales ? 1 : v.scale * v.scaleY, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1};
    if (v.rotateY) m = mul(m, turn(v.rotateY, 1));
    if (v.rotateX) m = mul(m, turn(v.rotateX, 0));
    if (v.rotate && !v.turns) m = mul(m, turn(v.rotate, 2));
    if (v.rotateX || v.rotateY) m = mul(m, M{1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, -1.f / (1000 * density_), 0, 0, 0, 1});
    ArkUI_NumberValue n[16];
    for (int i = 0; i < 16; i++) n[i].f32 = m[i];
    ArkUI_AttributeItem item = {n, 16};
    api->setAttribute(v.node, NODE_TRANSFORM, &item);
  }

  // repeat (repeatText of animation.ts): "prop,from,to,ms,alternate,easing,offset,rest; ...". The render service runs it:
  // no frames and no JS of the app. (One with a rest stays a frame loop in JS.) It has attributes of its own; what
  // the style says of the same kind goes into them, too, instead of into the matrix (whose turn would win).
  static ArkUI_NativeAnimateAPI_1* animate() {
    static ArkUI_NativeAnimateAPI_1* a = [] {
      ArkUI_NativeAnimateAPI_1* x = nullptr;
      OH_ArkUI_GetModuleInterface(ARKUI_NATIVE_ANIMATE, ArkUI_NativeAnimateAPI_1, x);
      return x;
    }();
    return a;
  }
  struct Moving { ArkUI_NodeHandle node; float opacity, tx, ty, sx, sy, angle; bool o, t, s, r; };
  static void show(const Moving& m) {
    if (m.o) setF(m.node, NODE_OPACITY, {m.opacity});
    if (m.t) setF(m.node, NODE_TRANSLATE, {m.tx, m.ty, 0});
    if (m.s) setF(m.node, NODE_SCALE, {m.sx, m.sy});
    if (m.r) setF(m.node, NODE_ROTATE, {0, 0, 1, m.angle, 0});
  }
  /** the values are there after ms; ms 0: at once, and what was running has ended */
  void moveTo(Moving& m, int ms, int delay, bool forever, bool alternate, const std::string& ease) {
    ArkUI_ContextHandle context = OH_ArkUI_GetContextByNode(m.node);
    if (!context || !animate()) return show(m);
    ArkUI_AnimateOption* o = OH_ArkUI_AnimateOption_Create();
    OH_ArkUI_AnimateOption_SetDuration(o, ms);
    OH_ArkUI_AnimateOption_SetDelay(o, delay);
    OH_ArkUI_AnimateOption_SetIterations(o, forever ? -1 : 1);
    OH_ArkUI_AnimateOption_SetPlayMode(o, alternate ? ARKUI_ANIMATION_PLAY_MODE_ALTERNATE : ARKUI_ANIMATION_PLAY_MODE_NORMAL);
    ArkUI_CurveHandle curve = ease == "easeIn" ? OH_ArkUI_Curve_CreateCubicBezierCurve(0.42f, 0, 1, 1) : ease == "easeOut" ? OH_ArkUI_Curve_CreateCubicBezierCurve(0, 0, 0.58f, 1)
        : ease == "easeInOut" ? OH_ArkUI_Curve_CreateCubicBezierCurve(0.42f, 0, 0.58f, 1) : OH_ArkUI_Curve_CreateCubicBezierCurve(0, 0, 1, 1);
    OH_ArkUI_AnimateOption_SetICurve(o, curve);
    ArkUI_ContextCallback update{&m, [](void* data) { show(*static_cast<Moving*>(data)); }};
    animate()->animateTo(context, o, &update, nullptr);
    OH_ArkUI_Curve_DisposeCurve(curve);
    OH_ArkUI_AnimateOption_Dispose(o);
  }
  void startRepeat(View& v) {
    if (v.repeating) stopRepeat(v);
    v.repeating = true;
    struct Part { std::string prop, ease; float to; double ms, offset; bool alternate; };
    std::vector<Part> parts;
    Moving all{v.node, v.opacity, v.translateX, v.translateY, v.scale * v.scaleX, v.scale * v.scaleY, v.rotate, false, false, false, false};
    auto put = [&](Moving& m, const std::string& prop, float value) {
      if (prop == "opacity") m.o = true, m.opacity = value;
      else if (prop == "translateX") m.t = true, m.tx = v.translateX + value;
      else if (prop == "translateY") m.t = true, m.ty = v.translateY + value;
      else if (prop == "scale") m.s = true, m.sx = v.scale * v.scaleX * value, m.sy = v.scale * v.scaleY * value;
      else if (prop == "scaleX") m.s = true, m.sx = v.scale * v.scaleX * value;
      else if (prop == "scaleY") m.s = true, m.sy = v.scale * v.scaleY * value;
      else if (prop == "rotate") m.r = true, m.angle = v.rotate + value;
    };
    for (size_t at = 0; at < v.repeat.size();) {
      size_t end = v.repeat.find(';', at);
      if (end == std::string::npos) end = v.repeat.size();
      char prop[32] = {0}, ease[16] = "linear";
      double from = 0, to = 0, ms = 1, alternate = 0, offset = 0;
      if (std::sscanf(v.repeat.substr(at, end - at).c_str(), "%31[^,],%lf,%lf,%lf,%lf,%15[^,],%lf", prop, &from, &to, &ms, &alternate, ease, &offset) >= 4) {
        put(all, prop, static_cast<float>(from));
        parts.push_back({prop, ease, static_cast<float>(to), ms, offset, alternate != 0});
      }
      at = end + 1;
    }
    v.turns = all.r;
    v.scales = all.s;
    if (all.r || all.s) transform(v);
    show(all);
    for (const Part& p : parts) {
      // each by itself: only its attribute, on top of what the ones before it have set
      all.o = all.t = all.s = all.r = false;
      put(all, p.prop, p.to);
      moveTo(all, std::max(1, static_cast<int>(std::lround(p.ms))), -static_cast<int>(std::lround(p.offset)), true, p.alternate, p.ease);
    }
  }
  /** what the style says is there again */
  void stopRepeat(View& v) {
    v.repeating = false;
    // a value like the one it goes to is no change for ArkUI, and the old animation would go on: a little beside it first
    Moving m{v.node, v.opacity > 0.5f ? v.opacity - 0.01f : v.opacity + 0.01f, v.translateX + 0.01f, v.translateY + 0.01f, 1.001f, 1.001f, 0.01f, true, true, true, true};
    moveTo(m, 0, 0, false, false, "linear");
    m = {v.node, v.opacity, v.translateX, v.translateY, 1, 1, 0, true, true, true, true};
    moveTo(m, 0, 0, false, false, "linear");
    if (v.turns || v.scales) {
      v.turns = v.scales = false;
      transform(v);
    }
  }

  // press: NODE_ON_CLICK (a finger, the mouse, the keyboard), as a tap gesture of our own loses against it. longPress:
  // a gesture of 500 ms; the click when that finger goes up is not a press
  void gesture(View& v) {
    if (!gestures) return;
    dropGesture(v);
    if (!v.events.count("longPress")) return;
    v.gesture = gestures->createLongPressGesture(1, false, 500);
    gestures->setGestureEventTarget(v.gesture, GESTURE_EVENT_ACTION_ACCEPT | GESTURE_EVENT_ACTION_END, reinterpret_cast<void*>(static_cast<intptr_t>(v.id)), [](ArkUI_GestureEvent* e, void* id) {
      if (!current_) return;
      const int key = static_cast<int>(reinterpret_cast<intptr_t>(id));
      if (OH_ArkUI_GestureEvent_GetActionType(e) == GESTURE_EVENT_ACTION_ACCEPT) return current_->pressed(key, "longPress");
      if (View* held = current_->find(key)) held->heldUntil = std::chrono::steady_clock::now() + std::chrono::milliseconds(400);
    });
    gestures->addGestureToNode(v.node, v.gesture, NORMAL, NORMAL_GESTURE_MASK);
  }

  void dropGesture(View& v) {
    if (!v.gesture) return;
    gestures->removeGestureFromNode(v.node, v.gesture);
    gestures->dispose(v.gesture);
    v.gesture = nullptr;
  }

  void pressed(int id, const char* event, float x = -1, float y = -1) {
    View* v = find(id);
    if (!v || v->disabled) return;
    napi_handle_scope scope = nullptr;
    napi_open_handle_scope(env_, &scope);
    const int span = std::string(event) == "press" && x >= 0 ? spanAt(*v, x, y) : -1;
    if (span >= 0) emit(id, "spanPress", static_cast<double>(span));
    else if (v->events.count(event)) emit(id, event, {});
    if (scope) napi_close_handle_scope(env_, scope);
  }

  // the part of a text (its spanPress id) at this point of the view, in vp; -1: none
  int spanAt(View& v, float x, float y) {
    if (v.type != "text" || !v.events.count("spanPress") || v.frame.width <= 0) return -1;
    Paragraph& p = paragraph(v);
    p.layout(textWidth(v));
    return p.spanAt(x - v.padding.left, y - v.padding.top);
  }

  // what gets touches: a view only when it reacts to them, otherwise what is behind it gets them too
  void hitTest(View& v) {
    if (v.type != "view" && v.type != "canvas") return;
    int mode = ARKUI_HIT_TEST_MODE_TRANSPARENT;
    if (v.pointerEvents == "none") mode = ARKUI_HIT_TEST_MODE_NONE;
    else if (v.catchTouches || v.events.count("press") || v.events.count("longPress") || v.events.count("touch")) mode = ARKUI_HIT_TEST_MODE_DEFAULT;
    setI(v.node, NODE_HIT_TEST_BEHAVIOR, mode);
  }

  // asset:/assets/x.png is a raw file of the app; a path (/data/storage/…) a file of it: ArkUI takes its file:// uri
  std::string imageSource(const std::string& src) {
    if (src.compare(0, 7, "asset:/") == 0) return "resource://RAWFILE/" + src.substr(7);
    if (src.compare(0, 1, "/") == 0) {
      char* uri = nullptr;
      if (OH_FileUri_GetUriFromPath(src.c_str(), static_cast<unsigned>(src.size()), &uri) == ERR_OK && uri) {
        std::string result = uri;
        std::free(uri);
        return result;
      }
    }
    return src;
  }

  void emit(int id, const std::string& name, const Value& payload) {
    if (runtime) guard([&] { runtime->dispatchEvent(id, name, payload); });
  }

  static void nodeEvent(ArkUI_NodeEvent* e) {
    if (!current_) return;
    napi_handle_scope scope = nullptr;
    napi_open_handle_scope(current_->env_, &scope);
    current_->onEvent(e);
    if (scope) napi_close_handle_scope(current_->env_, scope);
  }
  // canvases and icons draw themselves
  static void customEvent(ArkUI_NodeCustomEvent* e) {
    if (current_) current_->onDraw(e);
  }

  void onEvent(ArkUI_NodeEvent* e) {
    const int id = OH_ArkUI_NodeEvent_GetTargetId(e);
    View* v = find(id);
    if (!v) return;
    ArkUI_NodeComponentEvent* c = OH_ArkUI_NodeEvent_GetNodeComponentEvent(e);
    switch (OH_ArkUI_NodeEvent_GetEventType(e)) {
    case NODE_ON_CLICK: {
      if (std::chrono::steady_clock::now() < v->heldUntil) break;
      // where in the view (vp): a finger or the mouse; the keyboard has none
      const int source = c->data[3].i32;
      const bool pointer = source == UI_INPUT_EVENT_SOURCE_TYPE_TOUCH_SCREEN || source == UI_INPUT_EVENT_SOURCE_TYPE_MOUSE;
      pressed(id, "press", pointer ? c->data[0].f32 : -1, pointer ? c->data[1].f32 : -1);
      break;
    }
    case NODE_TOGGLE_ON_CHANGE:
      v->value = c->data[0].i32 != 0;
      emit(id, "valueChange", v->value != 0);
      break;
    case NODE_SLIDER_EVENT_ON_CHANGE:
      v->value = c->data[0].f32;
      emit(id, "valueChange", v->value);
      break;
    case NODE_TEXT_INPUT_ON_CHANGE:
    case NODE_TEXT_AREA_ON_CHANGE: {
      ArkUI_StringAsyncEvent* s = OH_ArkUI_NodeEvent_GetStringAsyncEvent(e);
      const std::string now = s && s->pStr ? s->pStr : "";
      if (now == v->inputText) break; // what the app has set itself
      v->inputText = now;
      emit(id, "changeText", v->inputText);
      break;
    }
    case NODE_TEXT_INPUT_ON_CONTENT_SIZE_CHANGE:
    case NODE_TEXT_AREA_ON_CONTENT_SIZE_CHANGE:
      // the width of the field (as on Android) and the height of its text, in vp
      emit(id, "contentSize", number(v->frame.width) + "," + number(c->data[1].f32));
      break;
    case NODE_IMAGE_ON_COMPLETE:
      // the pixels of the picture
      if (!v->loaded && v->events.count("load")) emit(id, "load", number(c->data[1].f32) + "," + number(c->data[2].f32));
      v->loaded = true;
      break;
    case NODE_IMAGE_ON_ERROR:
      if (!v->placed) break; // a node without a picture (it is being loaded)
      v->loaded = false;
      if (v->events.count("error")) emit(id, "error", "error " + std::to_string(c->data[0].i32));
      break;
    case NODE_TEXT_INPUT_ON_SUBMIT:
      emit(id, "submit", v->inputText);
      break;
    case NODE_ON_FOCUS:
      emit(id, "focus", {});
      break;
    case NODE_ON_BLUR:
      emit(id, "blur", {});
      break;
    case NODE_SCROLL_EVENT_ON_SCROLL_STOP: {
      // where paging has stopped
      const bool across = getI(v->node, NODE_SCROLL_SCROLL_DIRECTION) == ARKUI_SCROLL_DIRECTION_HORIZONTAL;
      rested(*v, getF(v->node, NODE_SCROLL_OFFSET, across ? 0 : 1));
      const float size = across ? v->frame.width : v->frame.height;
      if (size <= 0) break;
      const int page = static_cast<int>(std::lround(getF(v->node, NODE_SCROLL_OFFSET, across ? 0 : 1) / size));
      if (page != v->page) {
        v->page = page;
        emit(id, "page", static_cast<double>(page));
      }
      break;
    }
    case NODE_TOUCH_EVENT:
      touch(id, *v, OH_ArkUI_NodeEvent_GetInputEvent(e));
      break;
    case NODE_SCROLL_EVENT_ON_SCROLL: {
      const float x = getF(v->node, NODE_SCROLL_OFFSET, 0), y = getF(v->node, NODE_SCROLL_OFFSET, 1);
      const float cw = getF(v->content, NODE_WIDTH), ch = getF(v->content, NODE_HEIGHT);
      emit(id, "scroll", number(x) + "," + number(y) + "," + number(cw) + "," + number(ch) + "," + number(v->frame.width) + "," + number(v->frame.height));
      break;
    }
    default:
      break;
    }
  }

  // a scroll view with snapInterval has come to rest here (vp): snap with the number of the stop
  void rested(View& v, float at) {
    if (v.snap <= 0 || !v.events.count("snap")) return;
    const int stop = static_cast<int>(std::lround(at / v.snap));
    if (stop == v.snapped) return;
    v.snapped = stop;
    emit(v.id, "snap", static_cast<double>(stop));
  }

  // "type,time,index|id,x,y,pageX,pageY;..." as on the other platforms (parseTouch in src/gestures.ts)
  void touch(int id, View& v, ArkUI_UIInputEvent* e) {
    if (!e) return;
    const int action = OH_ArkUI_UIInputEvent_GetAction(e);
    const char* type = action == UI_TOUCH_EVENT_ACTION_DOWN ? "start" : action == UI_TOUCH_EVENT_ACTION_MOVE ? "move" : action == UI_TOUCH_EVENT_ACTION_UP ? "end" : "cancel";
    const uint32_t count = OH_ArkUI_PointerEvent_GetPointerCount(e);
    std::string list;
    for (uint32_t i = 0; i < count; i++) {
      if (i) list += ';';
      list += std::to_string(OH_ArkUI_PointerEvent_GetPointerId(e, i)) + ',' + number(OH_ArkUI_PointerEvent_GetXByIndex(e, i)) + ',' + number(OH_ArkUI_PointerEvent_GetYByIndex(e, i)) + ',' +
              number(OH_ArkUI_PointerEvent_GetWindowXByIndex(e, i)) + ',' + number(OH_ArkUI_PointerEvent_GetWindowYByIndex(e, i));
    }
    uint32_t changed = 0;
    if (OH_ArkUI_PointerEvent_GetChangedPointerId(e, &changed) != ARKUI_ERROR_CODE_NO_ERROR || changed >= count) changed = 0;
    const std::string time = number(std::round(OH_ArkUI_UIInputEvent_GetEventTime(e) / 1e6));
    if (v.grab && count) {
      // the scroll views around must not take it over: they don't scroll while the finger is down
      const float x = OH_ArkUI_PointerEvent_GetWindowXByIndex(e, 0), y = OH_ArkUI_PointerEvent_GetWindowYByIndex(e, 0);
      if (action == UI_TOUCH_EVENT_ACTION_DOWN && count == 1) {
        v.startX = x;
        v.startY = y;
        v.decided = false;
        if (v.grab == 1) holdScrolls(v, true);
      } else if (action == UI_TOUCH_EVENT_ACTION_MOVE && v.grab > 1 && !v.decided) {
        const float dx = std::fabs(x - v.startX), dy = std::fabs(y - v.startY);
        // earlier than the scroll views decide (5 vp)
        v.decided = std::max(dx, dy) > 3;
        if (v.decided && (dx > dy) == (v.grab == 'x')) holdScrolls(v, true);
      } else if ((action == UI_TOUCH_EVENT_ACTION_UP && count <= 1) || action == UI_TOUCH_EVENT_ACTION_CANCEL) {
        holdScrolls(v, false);
      }
    }
    // a move is about all of them
    if (action == UI_TOUCH_EVENT_ACTION_MOVE)
      for (uint32_t i = 0; i < count; i++) emit(id, "touch", std::string(type) + ',' + time + ',' + std::to_string(i) + '|' + list);
    else emit(id, "touch", std::string(type) + ',' + time + ',' + std::to_string(changed) + '|' + list);
  }

  // the scroll views that contain v: they stop scrolling (on) or may again
  void holdScrolls(View& v, bool on) {
    if (v.holding == on) return;
    v.holding = on;
    for (ArkUI_NodeHandle n = api->getParent(v.node); n; n = api->getParent(n)) {
      auto it = byNode_.find(n);
      View* s = it == byNode_.end() ? nullptr : find(it->second);
      if (s && s->type == "scroll") setI(s->node, NODE_SCROLL_ENABLE_SCROLL_INTERACTION, on ? 0 : s->scrollEnabled);
    }
  }

  // a page of a scroll view with paging: as wide as the view (or as high)
  void showPage(View& v, int page, bool animated) {
    v.page = page;
    if (v.frame.width <= 0) return;
    const bool across = getI(v.node, NODE_SCROLL_SCROLL_DIRECTION) == ARKUI_SCROLL_DIRECTION_HORIZONTAL;
    ArkUI_NumberValue n[3];
    n[0].f32 = across ? page * v.frame.width : 0;
    n[1].f32 = across ? 0 : page * v.frame.height;
    n[2].i32 = animated ? 300 : 0;
    ArkUI_AttributeItem item = {n, 3};
    api->setAttribute(v.node, NODE_SCROLL_OFFSET, &item);
  }

  int addPicture(const std::vector<uint8_t>& rgba, int width, int height, bool opaque) {
    Picture& p = pictures_[nextPicture_];
    p.width = std::max(1, width);
    p.height = std::max(1, height);
    p.rgba = rgba;
    p.rgba.resize(static_cast<size_t>(p.width) * p.height * 4);
    OH_Drawing_Image_Info info = {p.width, p.height, COLOR_FORMAT_RGBA_8888, opaque ? ALPHA_FORMAT_OPAQUE : ALPHA_FORMAT_UNPREMUL};
    p.bitmap = OH_Drawing_BitmapCreateFromPixels(&info, p.rgba.data(), static_cast<uint32_t>(p.width) * 4);
    return nextPicture_++;
  }

  // data, texts, width, height, scale: what the commands paint, as red, green, blue, alpha
  std::vector<uint8_t> paintCanvas(const Args& a, int& w, int& h) {
    const float scale = static_cast<float>(toNumber(arg(a, 4), 1));
    w = std::max(1, static_cast<int>(std::lround(toNumber(arg(a, 2)) * scale)));
    h = std::max(1, static_cast<int>(std::lround(toNumber(arg(a, 3)) * scale)));
    OH_Drawing_Bitmap* bitmap = OH_Drawing_BitmapCreate();
    OH_Drawing_BitmapFormat format = {COLOR_FORMAT_RGBA_8888, ALPHA_FORMAT_PREMUL};
    OH_Drawing_BitmapBuild(bitmap, w, h, &format);
    OH_Drawing_Canvas* canvas = OH_Drawing_CanvasCreate();
    OH_Drawing_CanvasBind(canvas, bitmap);
    OH_Drawing_CanvasClear(canvas, 0);
    OH_Drawing_CanvasScale(canvas, scale, scale);
    const auto& data = toBytes(arg(a, 0));
    drawCommands(canvas, reinterpret_cast<const float*>(data.data()), data.size() / sizeof(float), toString(arg(a, 1)), scale, picture());
    std::vector<uint8_t> out(static_cast<size_t>(w) * h * 4);
    OH_Drawing_Image_Info info = {w, h, COLOR_FORMAT_RGBA_8888, ALPHA_FORMAT_UNPREMUL};
    OH_Drawing_CanvasReadPixels(canvas, &info, out.data(), static_cast<uint32_t>(w) * 4, 0, 0);
    OH_Drawing_CanvasDestroy(canvas);
    OH_Drawing_BitmapDestroy(bitmap);
    return out;
  }

  // a picture file (a path, asset:/..., http(s)://...) decoded: "id,width,height"
  void loadImage(int call, const std::string& src, const std::string& headers) {
    std::thread([this, call, src, headers] {
      std::vector<uint8_t> data, rgba;
      std::string error;
      int w = 0, h = 0;
      try {
        if (src.compare(0, 7, "http://") == 0 || src.compare(0, 8, "https://") == 0) {
          HttpReply reply = httpFetch("GET", src, headers, {}, 30000);
          if (reply.status < 200 || reply.status >= 300) throw std::runtime_error("HTTP " + std::to_string(reply.status));
          data = std::move(reply.body);
        } else if (src.compare(0, 5, "data:") == 0) {
          // data:image/png;base64,...
          const size_t comma = src.find(',');
          if (comma == std::string::npos || src.rfind(";base64", comma) == std::string::npos) throw std::runtime_error("not base64: " + src.substr(0, 40));
          data = base64(src.substr(comma + 1));
        } else if (src.compare(0, 7, "asset:/") == 0) {
          if (!readAsset(src.substr(7), data)) throw std::runtime_error("no such asset: " + src);
        } else {
          std::ifstream in(src.compare(0, 7, "file://") == 0 ? src.substr(7) : src, std::ios::binary);
          if (!in) throw std::runtime_error("can't open " + src);
          data.assign(std::istreambuf_iterator<char>(in), {});
        }
        if (!decodeImage(data, rgba, w, h, error)) throw std::runtime_error(error + ": " + src);
      } catch (const std::exception& e) {
        error = e.what();
        rgba.clear();
      }
      post([this, call, rgba = std::move(rgba), w, h, error] {
        if (!runtime) return;
        if (!error.empty() && rgba.empty()) return runtime->answer(call, false, error);
        runtime->answer(call, true, std::to_string(addPicture(rgba, w, h, false)) + "," + std::to_string(w) + "," + std::to_string(h));
      });
    }).detach();
  }

  // a task on a thread of its own, then the answer of the call on the UI thread
  void work(int call, std::function<Value()> task) {
    std::thread([this, call, task] {
      bool ok = true;
      Value value;
      try {
        value = task();
      } catch (const std::exception& e) {
        ok = false;
        value = std::string(e.what());
      }
      post([this, call, ok, value] {
        if (runtime) runtime->answer(call, ok, value);
      });
    }).detach();
  }

  // a picture from the network: we fetch it ourselves (headers, an error event with a reason), into a file of the
  // cache, which the Image node then shows
  // the picture or the video: once when both src and its headers are there (or change)
  void setSource(View& v, const std::string& name, const std::string& value) {
    std::string& old = name == "src" ? v.source : v.headers;
    if (name == "headers" && old == value) return;
    old = value;
    const auto show = [this](View& v) {
      if (v.video) return v.video->setSource(v.source, v.headers);
      v.loaded = v.placed = false;
      if (v.source.compare(0, 7, "http://") == 0 || v.source.compare(0, 8, "https://") == 0) downloadImage(v, v.source);
      else v.placed = true, setS(v.node, NODE_IMAGE_SRC, imageSource(v.source));
    };
    if (v.source.compare(0, 4, "http") != 0) {
      if (name == "src") show(v);
      return;
    }
    if (v.sourceAsked) return;
    v.sourceAsked = true;
    post([this, id = v.id, show] {
      View* v = find(id);
      if (!v) return;
      v->sourceAsked = false;
      show(*v);
    });
  }

  void downloadImage(View& v, const std::string& url) {
    const int download = ++v.download;
    const int id = v.id;
    const std::string key = url + '\n' + v.headers;
    auto known = downloaded_.find(key);
    if (known != downloaded_.end()) return v.placed = true, setS(v.node, NODE_IMAGE_SRC, known->second);
    const std::string file = cache_ + "/image-" + std::to_string(std::hash<std::string>{}(key));
    std::thread([this, id, download, key, url, headers = v.headers, file] {
      std::string error, uri;
      try {
        HttpReply reply = httpFetch("GET", url, headers, {}, 30000);
        if (reply.status < 200 || reply.status >= 300) throw std::runtime_error("HTTP " + std::to_string(reply.status));
        std::ofstream(file, std::ios::binary).write(reinterpret_cast<const char*>(reply.body.data()), static_cast<std::streamsize>(reply.body.size()));
        char* result = nullptr;
        if (OH_FileUri_GetUriFromPath(file.c_str(), static_cast<unsigned>(file.size()), &result) != ERR_OK || !result) throw std::runtime_error("no uri for " + file);
        uri = result;
        std::free(result);
      } catch (const std::exception& e) {
        error = e.what();
      }
      post([this, id, download, key, uri, error] {
        View* v = find(id);
        if (!v || v->download != download) return;
        if (error.empty()) {
          downloaded_[key] = uri;
          v->placed = true;
          setS(v->node, NODE_IMAGE_SRC, uri);
        } else if (v->events.count("error")) emit(id, "error", error);
      });
    }).detach();
  }

  std::function<OH_Drawing_Bitmap*(int)> picture() {
    return [this](int id) {
      auto it = pictures_.find(id);
      return it == pictures_.end() ? nullptr : it->second.bitmap;
    };
  }

  void onDraw(ArkUI_NodeCustomEvent* e) {
    if (OH_ArkUI_NodeCustomEvent_GetEventType(e) != ARKUI_NODE_CUSTOM_EVENT_ON_DRAW) return;
    View* v = find(OH_ArkUI_NodeCustomEvent_GetEventTargetId(e));
    ArkUI_DrawContext* context = OH_ArkUI_NodeCustomEvent_GetDrawContextInDraw(e);
    auto* canvas = context ? static_cast<OH_Drawing_Canvas*>(OH_ArkUI_DrawContext_GetCanvas(context)) : nullptr;
    if (!v || !canvas) return;
    OH_Drawing_CanvasSave(canvas);
    OH_Drawing_CanvasScale(canvas, density_, density_);
    if (v->type == "canvas" && !v->commands.empty()) drawCommands(canvas, v->commands.data(), v->commands.size(), v->texts, density_, picture());
    if (v->type == "icon") drawIcon(canvas, v->icon, v->frame.width, v->frame.height, v->fill, v->strokeWidth, v->iconColor);
    OH_Drawing_CanvasRestore(canvas);
  }

  // a function of the object that ArkTS has given (Index.ets); what it gives back
  napi_value callBridge(const char* name, std::vector<napi_value> args = {}) {
    napi_value bridge, fn, result = nullptr;
    if (!bridge_ || napi_get_reference_value(env_, bridge_, &bridge) != napi_ok) return nullptr;
    if (napi_get_named_property(env_, bridge, name, &fn) != napi_ok) return nullptr;
    if (napi_call_function(env_, bridge, fn, args.size(), args.data(), &result) != napi_ok) {
      napi_value error;
      napi_get_and_clear_last_exception(env_, &error);
      print(LOG_ERROR, std::string("ArkTS: ") + name + " failed");
      return nullptr;
    }
    return result;
  }
  napi_value jsNumber(double n) {
    napi_value v;
    napi_create_double(env_, n, &v);
    return v;
  }
  napi_value jsString(const std::string& s) {
    napi_value v;
    napi_create_string_utf8(env_, s.data(), s.size(), &v);
    return v;
  }
  // the arguments of a call as they are (null, boolean, number, string, ArrayBuffer)
  napi_value jsArray(const Args& a) {
    napi_value list;
    napi_create_array_with_length(env_, a.size(), &list);
    for (size_t i = 0; i < a.size(); i++) {
      napi_value v = nullptr;
      if (auto* b = std::get_if<bool>(&a[i])) napi_get_boolean(env_, *b, &v);
      else if (auto* n = std::get_if<double>(&a[i])) v = jsNumber(*n);
      else if (auto* t = std::get_if<std::string>(&a[i])) v = jsString(*t);
      else if (auto* bytes = std::get_if<Bytes>(&a[i]); bytes && *bytes) {
        void* data = nullptr;
        napi_create_arraybuffer(env_, (*bytes)->size(), &data, &v);
        if (data && !(*bytes)->empty()) std::memcpy(data, (*bytes)->data(), (*bytes)->size());
      } else napi_get_null(env_, &v);
      napi_set_element(env_, list, i, v);
    }
    return list;
  }

  void runTasks() {
    std::vector<std::function<void()>> list;
    {
      std::lock_guard<std::mutex> lock(mutex_);
      list.swap(tasks_);
    }
    // a uv callback has no handle scope of napi: the values that the tasks make (callBridge) go when it closes
    napi_handle_scope scope = nullptr;
    napi_open_handle_scope(env_, &scope);
    for (auto& task : list) guard(task);
    if (scope) napi_close_handle_scope(env_, scope);
  }

  // small values: one file, "key U+001F value" records separated by U+001E
  void loadItems() {
    std::ifstream in(documents_ + "/lupine-items");
    std::stringstream all;
    all << in.rdbuf();
    const std::string text = all.str();
    size_t at = 0;
    while (at < text.size()) {
      size_t end = text.find('\x1e', at);
      if (end == std::string::npos) end = text.size();
      const size_t sep = text.find('\x1f', at);
      if (sep < end) items_[text.substr(at, sep - at)] = text.substr(sep + 1, end - sep - 1);
      at = end + 1;
    }
  }
  void saveItems() {
    std::string text;
    for (auto& [k, v] : items_) text += k + '\x1f' + v + '\x1e';
    std::ofstream(documents_ + "/lupine-items.new", std::ios::binary) << text;
    std::rename((documents_ + "/lupine-items.new").c_str(), (documents_ + "/lupine-items").c_str());
  }

  static inline HarmonyHost* current_ = nullptr;
  napi_env env_;
  ArkUI_NodeContentHandle slot_;
  NativeResourceManager* resources_;
  std::string documents_, cache_, language_;
  float density_;
  napi_ref bridge_;
  uv_loop_t* loop_ = nullptr;
  uv_async_t wake_;
  OH_NativeVSync* vsync_ = nullptr;
  bool frameAsked_ = false, dark_ = false, statusBarSet_ = false;
  std::mutex mutex_;
  std::vector<std::function<void()>> tasks_;
  std::unordered_map<int, std::unique_ptr<View>> views_;
  std::unordered_map<ArkUI_NodeHandle, int> byNode_;
  std::deque<std::string> shotLines_;
  uv_timer_t* shotTimer_ = nullptr;
  std::vector<std::unique_ptr<View>> dying_; // destroyed views, disposed by bury()
  std::deque<std::pair<std::chrono::steady_clock::time_point, std::unique_ptr<Paragraph>>> retired_; // see retire()
  uv_timer_t* retireTimer_ = nullptr;
  uv_timer_t* buryTimer_ = nullptr;
  std::map<std::string, std::string> items_;
  std::unordered_map<int, Picture> pictures_;
  std::unordered_map<std::string, std::string> downloaded_; // url and headers: the file uri
  int nextPicture_ = 1;
};

std::vector<uint8_t> base64(const std::string& text) {
  std::vector<uint8_t> out;
  uint32_t bits = 0;
  int count = 0;
  for (char ch : text) {
    int v = ch >= 'A' && ch <= 'Z' ? ch - 'A' : ch >= 'a' && ch <= 'z' ? ch - 'a' + 26 : ch >= '0' && ch <= '9' ? ch - '0' + 52 : ch == '+' || ch == '-' ? 62 : ch == '/' || ch == '_' ? 63 : -1;
    if (v < 0) continue;
    bits = bits << 6 | static_cast<uint32_t>(v);
    if ((count += 6) >= 8) {
      count -= 8;
      out.push_back(static_cast<uint8_t>(bits >> count));
    }
  }
  return out;
}

// a gzip file (the app is packed that way: the package is smaller, the cloud phones take it faster)
bool inflate(const std::vector<uint8_t>& in, std::string& out) {
  z_stream z = {};
  if (inflateInit2(&z, 16 + MAX_WBITS) != Z_OK) return false;
  z.next_in = const_cast<Bytef*>(in.data());
  z.avail_in = static_cast<uInt>(in.size());
  char buffer[1 << 16];
  int result;
  do {
    z.next_out = reinterpret_cast<Bytef*>(buffer);
    z.avail_out = sizeof buffer;
    result = ::inflate(&z, Z_NO_FLUSH);
    out.append(buffer, sizeof buffer - z.avail_out);
  } while (result == Z_OK);
  inflateEnd(&z);
  return result == Z_STREAM_END;
}

HarmonyHost* host = nullptr;
struct Window {
  float width = 0, height = 0;
  Insets insets;
  bool dark = false;
} pending;

std::string text(napi_env env, napi_value v) {
  size_t size = 0;
  napi_get_value_string_utf8(env, v, nullptr, 0, &size);
  std::string s(size, '\0');
  napi_get_value_string_utf8(env, v, s.data(), size + 1, &size);
  return s;
}
double num(napi_env env, napi_value v) {
  double d = 0;
  napi_get_value_double(env, v, &d);
  return d;
}

// start(content, resourceManager, filesDir, cacheDir, language, density, bridge { exit() })
napi_value start(napi_env env, napi_callback_info info) {
  size_t argc = 7;
  napi_value a[7] = {};
  napi_get_cb_info(env, info, &argc, a, nullptr, nullptr);
  if (host) return nullptr;
  OH_ArkUI_GetModuleInterface(ARKUI_NATIVE_NODE, ArkUI_NativeNodeAPI_1, api);
  OH_ArkUI_GetModuleInterface(ARKUI_NATIVE_GESTURE, ArkUI_NativeGestureAPI_1, gestures);
  ArkUI_NodeContentHandle content = nullptr;
  OH_ArkUI_GetNodeContentFromNapiValue(env, a[0], &content);
  if (!api || !content) {
    print(LOG_ERROR, "no ArkUI node API or content");
    return nullptr;
  }
  napi_ref bridge = nullptr;
  napi_create_reference(env, a[6], 1, &bridge);
  host = new HarmonyHost(env, content, OH_ResourceManager_InitNativeResourceManager(env, a[1]), text(env, a[2]), text(env, a[3]), text(env, a[4]),
                         static_cast<float>(num(env, a[5])), bridge);
  host->runtime = std::make_unique<Runtime>(*host, host->density());
  if (pending.width > 0) host->setWindow(pending.width, pending.height, pending.insets, pending.dark);
  for (std::string name : {"app.qbc", "app.js"}) {
    std::vector<uint8_t> data;
    std::string code;
    if (host->readAsset(name + ".gz", data)) {
      if (!inflate(data, code)) print(LOG_ERROR, name + ".gz is broken");
    } else if (host->readAsset(name, data)) {
      code.assign(data.begin(), data.end());
    } else {
      continue;
    }
    host->guard([&] { host->runtime->run(std::move(code), name); });
    return nullptr;
  }
  print(LOG_ERROR, "no app.qbc / app.js (.gz) in the raw files");
  return nullptr;
}

// window(width, height, top, right, bottom, left, dark): in vp
napi_value window(napi_env env, napi_callback_info info) {
  size_t argc = 7;
  napi_value a[7] = {};
  napi_get_cb_info(env, info, &argc, a, nullptr, nullptr);
  bool dark = false;
  napi_get_value_bool(env, a[6], &dark);
  pending = {static_cast<float>(num(env, a[0])), static_cast<float>(num(env, a[1])),
             {static_cast<float>(num(env, a[2])), static_cast<float>(num(env, a[3])), static_cast<float>(num(env, a[4])), static_cast<float>(num(env, a[5]))},
             dark};
  if (host) host->setWindow(pending.width, pending.height, pending.insets, pending.dark);
  return nullptr;
}

napi_value back(napi_env env, napi_callback_info) {
  napi_value result;
  napi_get_boolean(env, host && host->back(), &result);
  return result;
}

// app events: appState active | background; window active | inactive (another window is in front)
napi_value app(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value a[2] = {};
  napi_get_cb_info(env, info, &argc, a, nullptr, nullptr);
  if (host && host->runtime) {
    const std::string name = text(env, a[0]), value = text(env, a[1]);
    if (name == "window") host->inFront(value == "active", host->background_);
    else {
      if (name == "appState") host->inFront(host->windowActive, value == "background");
      host->guard([&] { host->runtime->dispatchEvent(0, name, value); });
    }
  }
  return nullptr;
}

// reply(call, ok, text): the answer of something that ArkTS has done for a call
napi_value reply(napi_env env, napi_callback_info info) {
  size_t argc = 3;
  napi_value a[3] = {};
  napi_get_cb_info(env, info, &argc, a, nullptr, nullptr);
  bool ok = false;
  napi_get_value_bool(env, a[1], &ok);
  if (host && host->runtime) {
    const int call = static_cast<int>(num(env, a[0]));
    // null: no value (secure.get of a key that isn't there); booleans, numbers, ArrayBuffers as they are, else text
    napi_valuetype type = napi_undefined;
    napi_typeof(env, a[2], &type);
    Value value;
    bool buffer = false;
    napi_is_arraybuffer(env, a[2], &buffer);
    if (type == napi_boolean) {
      bool b = false;
      napi_get_value_bool(env, a[2], &b);
      value = b;
    } else if (type == napi_number) value = num(env, a[2]);
    else if (buffer) {
      void* data = nullptr;
      size_t size = 0;
      napi_get_arraybuffer_info(env, a[2], &data, &size);
      const auto* bytes = static_cast<const uint8_t*>(data);
      value = std::make_shared<std::vector<uint8_t>>(bytes, bytes + size);
    } else if (type != napi_null && type != napi_undefined) value = text(env, a[2]);
    host->guard([&] { host->runtime->answer(call, ok, value); });
  }
  return nullptr;
}

// picture(name, jpeg | null, why): the window, for screenshot(); null: it failed
napi_value picture(napi_env env, napi_callback_info info) {
  size_t argc = 3;
  napi_value a[3] = {};
  napi_get_cb_info(env, info, &argc, a, nullptr, nullptr);
  if (!host) return nullptr;
  const std::string name = text(env, a[0]);
  void* data = nullptr;
  size_t size = 0;
  bool buffer = false;
  napi_is_arraybuffer(env, a[1], &buffer);
  if (buffer && napi_get_arraybuffer_info(env, a[1], &data, &size) == napi_ok && size) {
    const auto* bytes = static_cast<const uint8_t*>(data);
#if LUPINE_TESTING
    host->sendPicture(name, std::vector<uint8_t>(bytes, bytes + size));
#else
    (void)bytes;
#endif
  } else print(LOG_WARN, "SHOT " + name + " failed: " + text(env, a[2]));
  return nullptr;
}

// webEvent(id, name, text or bytes): a web view of Index.ets says something (message, load)
napi_value webEvent(napi_env env, napi_callback_info info) {
  size_t argc = 3;
  napi_value a[3] = {};
  napi_get_cb_info(env, info, &argc, a, nullptr, nullptr);
  if (host && host->runtime) {
    const int id = static_cast<int>(num(env, a[0]));
    const std::string name = text(env, a[1]);
    Value value;
    bool buffer = false;
    napi_is_arraybuffer(env, a[2], &buffer);
    if (buffer) {
      void* data = nullptr;
      size_t size = 0;
      napi_get_arraybuffer_info(env, a[2], &data, &size);
      const auto* bytes = static_cast<const uint8_t*>(data);
      value = std::make_shared<std::vector<uint8_t>>(bytes, bytes + size);
    } else value = text(env, a[2]);
    host->guard([&] { host->runtime->dispatchEvent(id, name, value); });
  }
  return nullptr;
}

} // namespace

EXTERN_C_START
static napi_value Init(napi_env env, napi_value exports) {
  napi_property_descriptor desc[] = {
      {"start", nullptr, start, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"window", nullptr, window, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"back", nullptr, back, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"app", nullptr, app, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"reply", nullptr, reply, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"webEvent", nullptr, webEvent, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"picture", nullptr, picture, nullptr, nullptr, nullptr, napi_default, nullptr},
  };
  napi_define_properties(env, exports, sizeof desc / sizeof desc[0], desc);
  return exports;
}
EXTERN_C_END

static napi_module entryModule = {1, 0, nullptr, Init, "entry", nullptr, {0}};
extern "C" __attribute__((constructor)) void RegisterEntryModule() { napi_module_register(&entryModule); }
