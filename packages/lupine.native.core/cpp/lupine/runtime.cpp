#include "runtime.h"

#include <yoga/Yoga.h>

#include <algorithm>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <stdexcept>
#include <unordered_set>

namespace lupine {
namespace {

struct Length {
  enum Unit { Undefined, Points, Percent, Auto } unit = Undefined;
  float value = 0;
};

Length toLength(const Value& v) {
  if (auto* n = std::get_if<double>(&v)) return {Length::Points, static_cast<float>(*n)};
  if (auto* s = std::get_if<std::string>(&v)) {
    if (*s == "auto") return {Length::Auto, 0};
    if (!s->empty() && s->back() == '%') return {Length::Percent, std::strtof(s->c_str(), nullptr)};
  }
  return {};
}

using SetPoint = void (*)(YGNodeRef, float);
using SetAuto = void (*)(YGNodeRef);
struct LengthSetter {
  SetPoint points;
  SetPoint percent;
  SetAuto automatic; // may be null
};

void apply(YGNodeRef node, const LengthSetter& set, const Value& value) {
  Length l = toLength(value);
  if (l.unit == Length::Percent) set.percent(node, l.value);
  else if (l.unit == Length::Auto && set.automatic) set.automatic(node);
  else if (l.unit == Length::Points) set.points(node, l.value);
  else if (set.automatic && l.unit == Length::Undefined) set.automatic(node);
  else set.points(node, YGUndefined);
}

const std::unordered_map<std::string, LengthSetter> kLengths = {
    {"width", {YGNodeStyleSetWidth, YGNodeStyleSetWidthPercent, YGNodeStyleSetWidthAuto}},
    {"height", {YGNodeStyleSetHeight, YGNodeStyleSetHeightPercent, YGNodeStyleSetHeightAuto}},
    {"minWidth", {YGNodeStyleSetMinWidth, YGNodeStyleSetMinWidthPercent, nullptr}},
    {"maxWidth", {YGNodeStyleSetMaxWidth, YGNodeStyleSetMaxWidthPercent, nullptr}},
    {"minHeight", {YGNodeStyleSetMinHeight, YGNodeStyleSetMinHeightPercent, nullptr}},
    {"maxHeight", {YGNodeStyleSetMaxHeight, YGNodeStyleSetMaxHeightPercent, nullptr}},
    {"flexBasis", {YGNodeStyleSetFlexBasis, YGNodeStyleSetFlexBasisPercent, YGNodeStyleSetFlexBasisAuto}},
};

const std::unordered_map<std::string, YGEdge> kEdges = {
    {"", YGEdgeAll}, {"Top", YGEdgeTop}, {"Right", YGEdgeRight}, {"Bottom", YGEdgeBottom}, {"Left", YGEdgeLeft},
    {"Horizontal", YGEdgeHorizontal}, {"Vertical", YGEdgeVertical},
};

const std::unordered_map<std::string, YGEdge> kPositions = {
    {"top", YGEdgeTop}, {"right", YGEdgeRight}, {"bottom", YGEdgeBottom}, {"left", YGEdgeLeft}};

template <typename T>
using Names = std::unordered_map<std::string, T>;
template <typename T>
T pick(const Names<T>& names, const Value& v, T fallback) {
  auto it = names.find(toString(v));
  return it == names.end() ? fallback : it->second;
}

const Names<YGFlexDirection> kDirections = {
    {"column", YGFlexDirectionColumn}, {"row", YGFlexDirectionRow},
    {"column-reverse", YGFlexDirectionColumnReverse}, {"row-reverse", YGFlexDirectionRowReverse}};
const Names<YGJustify> kJustify = {
    {"flex-start", YGJustifyFlexStart}, {"center", YGJustifyCenter}, {"flex-end", YGJustifyFlexEnd},
    {"space-between", YGJustifySpaceBetween}, {"space-around", YGJustifySpaceAround},
    {"space-evenly", YGJustifySpaceEvenly}};
const Names<YGAlign> kAlign = {
    {"auto", YGAlignAuto}, {"stretch", YGAlignStretch}, {"flex-start", YGAlignFlexStart},
    {"center", YGAlignCenter}, {"flex-end", YGAlignFlexEnd}};

// Handles a layout style. Returns false if the name isn't one.
bool setLayoutStyle(YGNodeRef y, const std::string& name, const Value& v) {
  auto length = kLengths.find(name);
  if (length != kLengths.end()) return apply(y, length->second, v), true;

  auto position = kPositions.find(name);
  if (position != kPositions.end()) {
    Length l = toLength(v);
    if (l.unit == Length::Percent) YGNodeStyleSetPositionPercent(y, position->second, l.value);
    else YGNodeStyleSetPosition(y, position->second, l.unit == Length::Points ? l.value : YGUndefined);
    return true;
  }
  if (name.compare(0, 6, "margin") == 0) {
    auto edge = kEdges.find(name.substr(6));
    if (edge == kEdges.end()) return false;
    Length l = toLength(v);
    if (l.unit == Length::Percent) YGNodeStyleSetMarginPercent(y, edge->second, l.value);
    else if (l.unit == Length::Auto) YGNodeStyleSetMarginAuto(y, edge->second);
    else YGNodeStyleSetMargin(y, edge->second, l.unit == Length::Points ? l.value : YGUndefined);
    return true;
  }
  if (name.compare(0, 7, "padding") == 0) {
    auto edge = kEdges.find(name.substr(7));
    if (edge == kEdges.end()) return false;
    Length l = toLength(v);
    if (l.unit == Length::Percent) YGNodeStyleSetPaddingPercent(y, edge->second, l.value);
    else YGNodeStyleSetPadding(y, edge->second, l.unit == Length::Points ? l.value : YGUndefined);
    return true;
  }
  const float number = static_cast<float>(toNumber(v, YGUndefined));
  if (name == "flex") {
    // as in React Native: flex: n is grow n, shrink 1, basis 0
    YGNodeStyleSetFlex(y, number);
  } else if (name == "flexGrow") YGNodeStyleSetFlexGrow(y, number);
  else if (name == "flexShrink") YGNodeStyleSetFlexShrink(y, number);
  else if (name == "aspectRatio") YGNodeStyleSetAspectRatio(y, number);
  else if (name == "gap") YGNodeStyleSetGap(y, YGGutterAll, isNull(v) ? 0 : number);
  else if (name == "flexDirection") YGNodeStyleSetFlexDirection(y, pick(kDirections, v, YGFlexDirectionColumn));
  else if (name == "justifyContent") YGNodeStyleSetJustifyContent(y, pick(kJustify, v, YGJustifyFlexStart));
  else if (name == "alignItems") YGNodeStyleSetAlignItems(y, pick(kAlign, v, YGAlignStretch));
  else if (name == "alignSelf") YGNodeStyleSetAlignSelf(y, pick(kAlign, v, YGAlignAuto));
  else if (name == "flexWrap") YGNodeStyleSetFlexWrap(y, toString(v) == "wrap" ? YGWrapWrap : YGWrapNoWrap);
  else if (name == "position")
    YGNodeStyleSetPositionType(y, toString(v) == "absolute" ? YGPositionTypeAbsolute : YGPositionTypeRelative);
  else if (name == "display") YGNodeStyleSetDisplay(y, toString(v) == "none" ? YGDisplayNone : YGDisplayFlex);
  else return false;
  return true;
}

// Controls whose size comes from the platform.
bool isMeasured(const std::string& type) {
  return type == "text" || type == "button" || type == "input" || type == "textarea" || type == "switch" || type == "slider" || type == "spinner";
}

bool affectsSize(const std::string& name) {
  return name == "text" || name == "title" || name == "fontSize" || name == "fontWeight" || name == "numberOfLines" ||
      name == "bare" || name == "lineHeight" || name == "spans" || name == "multiline" || name == "fontFamily" ||
      name == "letterSpacing";
}

std::string toText(const WindowInfo& w) {
  char text[160];
  std::snprintf(text, sizeof text, "%.2f,%.2f,%.2f,%.2f,%.2f,%.2f,%d", w.width, w.height, w.insets.top, w.insets.right,
                w.insets.bottom, w.insets.left, w.dark ? 1 : 0);
  return text;
}

} // namespace

Runtime::Runtime(Host& host, float pointScale)
    : host_(host),
      config_(YGConfigNew()),
      modules_(host, [this](const std::string& event, Value payload) { dispatchEvent(0, event, payload); }),
      engine_(makeEngine()) {
  // whole device pixels
  YGConfigSetPointScaleFactor(config_, pointScale);
  createNode(kRoot, "view");
  registerFiles(modules_);
  registerAudio(modules_);
  registerGL(modules_);
  registerProcess(modules_);
  registerPack(modules_);
  modules_.setFast = [this](const std::string& object, const std::vector<JsEngine::Fast>& functions, std::shared_ptr<void> self) { engine_->setFast(object, functions, std::move(self)); };
  host_.registerModules(modules_);
  lupineRegisterPlugins(modules_);
  lupineRegisterModules(modules_);
  installApi();
}

std::unique_ptr<JsEngine> Runtime::makeEngine() {
  return JsEngine::create([this](const std::string& message) {
    host_.log(3, message);
#if LUPINE_DEV
    showError(message); // on the screen, not only in the log
#endif
  });
}

Runtime::~Runtime() {
  engine_.reset();
  for (auto& entry : nodes_) YGNodeFree(entry.second->yoga);
  YGConfigFree(config_);
}

Runtime::Node* Runtime::find(int id) {
  auto it = nodes_.find(id);
  return it == nodes_.end() ? nullptr : it->second.get();
}

Runtime::Node* Runtime::createNode(int id, const std::string& type) {
  auto node = std::make_unique<Node>();
  node->id = id;
  node->type = type;
  node->runtime = this;
  node->yoga = YGNodeNewWithConfig(config_);
  YGNodeSetContext(node->yoga, node.get());
  if (type == "scroll") YGNodeStyleSetOverflow(node->yoga, YGOverflowScroll);
  if (isMeasured(type)) {
    YGNodeSetMeasureFunc(
        node->yoga,
        [](YGNodeConstRef y, float width, YGMeasureMode widthMode, float height, YGMeasureMode heightMode) -> YGSize {
          auto* n = static_cast<Node*>(YGNodeGetContext(y));
          Size size = n->runtime->host_.measure(
              n->id,
              widthMode == YGMeasureModeUndefined ? INFINITY : width,
              heightMode == YGMeasureModeUndefined ? INFINITY : height);
          if (widthMode == YGMeasureModeExactly) size.width = width;
          if (widthMode == YGMeasureModeAtMost) size.width = std::min(size.width, width);
          if (heightMode == YGMeasureModeExactly) size.height = height;
          if (heightMode == YGMeasureModeAtMost) size.height = std::min(size.height, height);
          return {size.width, size.height};
        });
  }
  Node* result = node.get();
  nodes_[id] = std::move(node);
  return result;
}

void Runtime::markMeasureDirty(Node* node) {
  if (isMeasured(node->type)) YGNodeMarkDirty(node->yoga);
}

void Runtime::setProp(Node* node, const std::string& name, const Value& value) {
#if LUPINE_TESTING
  if (name == "testID") testIds_[toString(value)].push_back(node->id);
#endif
  if (name == "horizontal" && node->type == "scroll")
    YGNodeStyleSetFlexDirection(node->yoga, toBool(value) ? YGFlexDirectionRow : YGFlexDirectionColumn);
  host_.setProp(node->id, name, value);
  if (affectsSize(name)) markMeasureDirty(node);
  dirty_ = true;
}

void Runtime::setStyle(Node* node, const std::string& name, const Value& value) {
  dirty_ = true;
  if (setLayoutStyle(node->yoga, name, value)) {
    if (name == "alignSelf") node->alignSelf = true;
    if (name == "display") host_.setProp(node->id, "hidden", toString(value) == "none");
    return;
  }
  if (name == "translateX" || name == "translateY") {
    (name == "translateX" ? node->translateX : node->translateY) = value;
    translateDirty_.push_back(node->id);
    return;
  }
  if (name == "zIndex") {
    node->z = static_cast<int>(toNumber(value, 0));
    if (node->parent) place(node);
    return;
  }
  if (name == "borderWidth")
    YGNodeStyleSetBorder(node->yoga, YGEdgeAll, static_cast<float>(toNumber(value, YGUndefined)));
  host_.setProp(node->id, name, value);
  if (affectsSize(name)) markMeasureDirty(node);
}

void Runtime::insert(Node* parent, Node* child, Node* before) {
  if (child->parent && child->parent != parent) throw std::runtime_error("insert: the node has another parent");
  auto& list = parent->children;
  if (child->parent) {
    list.erase(std::find(list.begin(), list.end(), child));
    YGNodeRemoveChild(parent->yoga, child->yoga);
  }
  auto it = before ? std::find(list.begin(), list.end(), before) : list.end();
  if (before && it == list.end()) throw std::runtime_error("insert: 'before' is not in this parent");
  const int index = static_cast<int>(it - list.begin());
  list.insert(it, child);
  child->parent = parent;
  // a control of fixed size isn't stretched across a column
  if (child->type == "switch" && !child->alignSelf)
    YGNodeStyleSetAlignSelf(child->yoga, YGNodeStyleGetFlexDirection(parent->yoga) == YGFlexDirectionColumn ? YGAlignFlexStart : YGAlignAuto);
  YGNodeInsertChild(parent->yoga, child->yoga, index);
  if (child->z || parent->sorted) place(child);
  else host_.insertView(parent->id, child->id, index);
  dirty_ = true;
}

// The hosts know the children in the order of their zIndex.
void Runtime::place(Node* child) {
  int index = 0;
  bool before = true;
  for (Node* other : child->parent->children) {
    if (other == child) before = false;
    else if (other->z < child->z || (before && other->z == child->z)) index++;
  }
  child->parent->sorted = true;
  host_.insertView(child->parent->id, child->id, index);
}

void Runtime::detach(Node* child) {
  Node* parent = child->parent;
  if (!parent) return;
  auto& list = parent->children;
  list.erase(std::find(list.begin(), list.end(), child));
  YGNodeRemoveChild(parent->yoga, child->yoga);
  child->parent = nullptr;
  host_.detachView(parent->id, child->id);
  dirty_ = true;
}

void Runtime::destroy(Node* node) {
  while (!node->children.empty()) {
    Node* child = node->children.back();
    node->children.pop_back();
    YGNodeRemoveChild(node->yoga, child->yoga);
    child->parent = nullptr;
    destroy(child);
  }
  host_.destroyView(node->id);
  YGNodeFree(node->yoga);
  nodes_.erase(node->id);
}

void Runtime::installApi() {
  auto node = [this](const Value& id) {
    Node* n = find(toInt(id));
    if (!n) throw std::runtime_error("no such node: " + std::to_string(toInt(id)));
    return n;
  };
  // names and order must match src/native-globals.d.ts
  std::vector<std::pair<std::string, JsEngine::Function>> functions = {
      {"createNode",
       [this](const std::vector<Value>& a) -> Value {
         const int id = nextId_++;
         createNode(id, toString(a.at(0)));
         host_.createView(id, toString(a.at(0)));
         return static_cast<double>(id);
       }},
      {"setProp",
       [this, node](const std::vector<Value>& a) -> Value {
         setProp(node(a.at(0)), toString(a.at(1)), a.at(2));
         return {};
       }},
      {"setStyle",
       [this, node](const std::vector<Value>& a) -> Value {
         setStyle(node(a.at(0)), toString(a.at(1)), a.at(2));
         return {};
       }},
      {"listen",
       [this, node](const std::vector<Value>& a) -> Value {
         Node* n = node(a.at(0));
         if (toString(a.at(1)) == "layout") n->wantsLayout = true;
         else host_.listen(n->id, toString(a.at(1)));
         return {};
       }},
      {"insert",
       [this, node](const std::vector<Value>& a) -> Value {
         insert(node(a.at(0)), node(a.at(1)), toInt(a.at(2)) ? node(a.at(2)) : nullptr);
         return {};
       }},
      {"remove",
       [this, node](const std::vector<Value>& a) -> Value {
         Node* n = node(a.at(0));
         detach(n);
         destroy(n);
         return {};
       }},
      {"setTimer",
       [this](const std::vector<Value>& a) -> Value {
         host_.setTimer(base_ + toInt(a.at(0)), toNumber(a.at(1)));
         return {};
       }},
      {"measure",
       [this, node](const std::vector<Value>& a) -> Value {
         Node* n = node(a.at(0));
         updateFrames();
         char text[128];
         std::snprintf(text, sizeof text, "%.2f,%.2f,%.2f,%.2f,", n->frame.x, n->frame.y, n->frame.width, n->frame.height);
         return text + toString(host_.callSync("view.window", {static_cast<double>(n->id)}));
       }},
      {"command",
       [this, node](const std::vector<Value>& a) -> Value {
         // a new scroll view can't scroll before it has a size
         commands_.push_back({node(a.at(0))->id, toString(a.at(1)), arg(a, 2)});
         if (!dirty_) runCommands();
         return {};
       }},
      {"draw",
       [this, node](const std::vector<Value>& a) -> Value {
         if (auto* bytes = std::get_if<Bytes>(&a.at(1))) host_.draw(node(a.at(0))->id, *bytes, toString(arg(a, 2)));
         return {};
       }},
      {"requestFrame",
       [this](const std::vector<Value>&) -> Value {
         host_.requestFrame();
         return {};
       }},
      {"fontsChanged",
       [this](const std::vector<Value>&) -> Value {
         host_.fontsChanged();
         for (auto& entry : nodes_) markMeasureDirty(entry.second.get());
         dirty_ = true;
         return {};
       }},
      {"now",
       [](const std::vector<Value>&) -> Value {
         static const auto start = std::chrono::steady_clock::now();
         return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
       }},
      {"callSync",
       [this](const std::vector<Value>& a) -> Value {
         const std::string& name = toString(a.at(0));
         const Args args(a.begin() + 1, a.end());
         if (auto* fn = modules_.find(name)) return (*fn)(args);
         return host_.callSync(name, args);
       }},
      {"call",
       [this](const std::vector<Value>& a) -> Value {
         const int id = base_ + toInt(a.at(0));
         const std::string name = toString(a.at(1));
         Args args(a.begin() + 2, a.end());
         if (auto* async = modules_.findAsync(name)) {
           const Modules::Answer done = [this, id](bool ok, Value value) { host_.post([this, id, ok, value] { answer(id, ok, value); }); };
           try {
             (*async)(args, done);
           } catch (const std::exception& e) {
             done(false, std::string(e.what()));
           }
           return {};
         }
         auto* fn = modules_.find(name);
         if (!fn) return host_.call(id, name, args), Value();
         modules_.queue(name).add([this, id, fn, args = std::move(args)] {
           bool ok = true;
           Value value;
           try {
             value = (*fn)(args);
           } catch (const std::exception& e) {
             ok = false;
             value = std::string(e.what());
           }
           host_.post([this, id, ok, value] { answer(id, ok, value); });
         });
         return {};
       }},
      {"windowInfo", [this](const std::vector<Value>&) -> Value { return toText(window_); }},
      {"getItem", [this](const std::vector<Value>& a) -> Value { return host_.getItem(toString(a.at(0))); }},
      {"setItem",
       [this](const std::vector<Value>& a) -> Value {
         host_.setItem(toString(a.at(0)), a.at(1));
         return {};
       }},
      {"log",
       [this](const std::vector<Value>& a) -> Value {
         host_.log(toInt(a.at(0)), toString(a.at(1)));
         return {};
       }},
  };
#if LUPINE_DEV
  // (code: bytecode or source, url): see reload
  functions.push_back({"reload", [this](const std::vector<Value>& a) -> Value {
    const auto& bytes = toBytes(a.at(0));
    reload(bytes.empty() ? toString(a.at(0)) : std::string(bytes.begin(), bytes.end()), toString(arg(a, 1)));
    return {};
  }});
  // (text): an error of the build; empty: away with it
  functions.push_back({"showError", [this](const std::vector<Value>& a) -> Value {
    if (toString(arg(a, 0)).empty()) hideError();
    else showError(toString(a.at(0)));
    return {};
  }});
#endif
#if LUPINE_TESTING
  functions.push_back({"test", [this](const std::vector<Value>& a) -> Value {
    const std::string& name = toString(a.at(0));
    if (toString(a.at(1)) == "profile") return engine_->profile(a.size() > 2 ? toNumber(a[2]) : 0);
    // pages on top of each other may use the same id: the newest one that is still there
    auto& ids = testIds_[name];
    while (!ids.empty() && !find(ids.back())) ids.pop_back();
    const int id = name.empty() ? kRoot : ids.empty() ? 0 : ids.back();
    if (!find(id)) return std::string("<missing>");
    // on the screen as far as the layout goes: it and the views around it displayed, none of them without a size (a
    // view with display none keeps its size; the inside of a shut Collapse too)
    if (toString(a.at(1)) == "shown") {
      for (Node* n = find(id); n; n = n->parent) {
        if (YGNodeStyleGetDisplay(n->yoga) == YGDisplayNone) return false;
        if (n->id != kRoot && (!n->placed || n->frame.width <= 0 || n->frame.height <= 0)) return false;
      }
      return true;
    }
    return host_.test(id, toString(a.at(1)), a.size() > 2 ? a[2] : Value());
  }});
#endif
  engine_->setObject(
      "__lupine", std::move(functions),
      {{"platform", std::string(host_.platform())},
       {"language", host_.language()},
       {"documents", host_.directory("documents")},
       {"cache", host_.directory("cache")},
       {"root", static_cast<double>(kRoot)},
       // where numbers of the app may start (lupine-native dev: a reloaded app has new ones)
       {"idBase", static_cast<double>(base_)}});
  // nodes and buffers of the audio engine, and pictures of the host, are freed when JS has dropped them
  auto* release = modules_.find("audio.release");
  engine_->setHandles("__lupine", "handle", [release, host = &host_](int id) {
    if (id > 0) (*release)({static_cast<double>(id)});
    else host->post([host, id] { host->callSync("image.free", {static_cast<double>(-id)}); });
  });
}

bool Runtime::run(std::string code, const std::string& url) {
  jsDepth_++;
  const bool ok = engine_->evaluate(std::move(code), url);
  afterJs();
  return ok;
}

void Runtime::dispatchEvent(int id, const std::string& name, const Value& payload) {
  if (id != 0 && !find(id)) return; // 0: the app itself
#if LUPINE_DEV
  if (errorPage_ && id > errorPage_ - 3 && id <= errorPage_) {
    if (name == "press") hideError();
    return;
  }
#endif
  jsDepth_++;
  engine_->call("__lupineEvent", {static_cast<double>(id), name, payload});
  afterJs();
}

void Runtime::fireTimer(int timer) {
#if LUPINE_DEV
  if (timer < base_) return; // of the app before a reload
#endif
  jsDepth_++;
  engine_->call("__lupineTimer", {static_cast<double>(timer - base_)});
  afterJs();
}

void Runtime::frame(double ms) {
  jsDepth_++;
  engine_->call("__lupineFrame", {ms});
  afterJs();
}

void Runtime::answer(int call, bool ok, const Value& value) {
#if LUPINE_DEV
  if (call < base_) return; // asked for before a reload
#endif
  jsDepth_++;
  engine_->call("__lupineAnswer", {static_cast<double>(call - base_), ok, value});
  afterJs();
}

// A control may report an event synchronously while JS is setting it up (focus moves, for example), so only the
// outermost call drains and lays out.
void Runtime::afterJs() {
  if (jsDepth_ == 1) {
    engine_->drainMicrotasks();
    layout();
    for (auto& fn : modules_.afterJs) fn();
  }
  jsDepth_--;
}

void Runtime::setWindow(const WindowInfo& info) {
  const std::string before = toText(window_);
  window_ = info;
  const std::string now = toText(window_);
  if (now == before) return;
  dirty_ = true;
  dispatchEvent(0, "resize", now);
}

void Runtime::runCommands() {
  std::vector<Command> list;
  list.swap(commands_);
  for (auto& c : list)
    if (find(c.node)) host_.command(c.node, c.name, c.value);
}

void Runtime::setPointScale(float scale) {
  YGConfigSetPointScaleFactor(config_, scale);
  dirty_ = true;
}

void Runtime::updateFrames() {
  if (!dirty_ || window_.width <= 0 || window_.height <= 0) return;
  dirty_ = false;
  Node* root = find(kRoot);
  YGNodeStyleSetWidth(root->yoga, window_.width);
  YGNodeStyleSetHeight(root->yoga, window_.height);
  YGNodeCalculateLayout(root->yoga, window_.width, window_.height, YGDirectionLTR);
  applyLayout(root);
  std::vector<int> list;
  list.swap(translateDirty_);
  for (int id : list)
    if (Node* node = find(id)) applyTranslate(node);
}

void Runtime::layout() {
  if (window_.width <= 0 || window_.height <= 0) return;
  updateFrames();
  runCommands();
  // the app may change things now: lay out again, but not forever
  for (int round = 0; round < 10 && !layoutEvents_.empty(); round++) {
    std::vector<int> events;
    events.swap(layoutEvents_);
    for (int id : events) {
      Node* node = find(id);
      if (!node) continue;
      char text[96];
      std::snprintf(text, sizeof text, "%.2f,%.2f,%.2f,%.2f", node->frame.x, node->frame.y, node->frame.width, node->frame.height);
      jsDepth_++;
      engine_->call("__lupineEvent", {static_cast<double>(id), std::string("layout"), std::string(text)});
      engine_->drainMicrotasks();
      jsDepth_--;
    }
    if (dirty_ && layoutDepth_ < 8) {
      layoutDepth_++;
      layout();
      layoutDepth_--;
    }
  }
}

void Runtime::applyTranslate(Node* node) {
  if (!node->placed) {
    translateDirty_.push_back(node->id); // not in the page yet
    return;
  }
  auto resolve = [](const Value& v, float size) {
    Length l = toLength(v);
    return l.unit == Length::Percent ? l.value * size / 100 : l.unit == Length::Points ? l.value : 0;
  };
  host_.setTranslate(node->id, resolve(node->translateX, node->frame.width), resolve(node->translateY, node->frame.height));
}

void Runtime::applyLayout(Node* node) {
  if (!YGNodeGetHasNewLayout(node->yoga)) return;
  YGNodeSetHasNewLayout(node->yoga, false);
  YGNodeRef y = node->yoga;
  // the host has hidden it; it keeps its size and scroll positions
  if (YGNodeStyleGetDisplay(y) == YGDisplayNone) return;
  const Rect frame = {YGNodeLayoutGetLeft(y), YGNodeLayoutGetTop(y), YGNodeLayoutGetWidth(y), YGNodeLayoutGetHeight(y)};
  if (node->id != kRoot && (!node->placed || !(frame == node->frame))) {
    const bool resized = frame.width != node->frame.width || frame.height != node->frame.height;
    node->placed = true;
    node->frame = frame;
    host_.setFrame(node->id, frame);
    if (node->wantsLayout) layoutEvents_.push_back(node->id);
    if (resized && (std::holds_alternative<std::string>(node->translateX) || std::holds_alternative<std::string>(node->translateY)))
      translateDirty_.push_back(node->id);
  }
  if (node->type == "text" || node->type == "input" || node->type == "textarea") {
    const Insets p = {
        YGNodeLayoutGetPadding(y, YGEdgeTop) + YGNodeLayoutGetBorder(y, YGEdgeTop),
        YGNodeLayoutGetPadding(y, YGEdgeRight) + YGNodeLayoutGetBorder(y, YGEdgeRight),
        YGNodeLayoutGetPadding(y, YGEdgeBottom) + YGNodeLayoutGetBorder(y, YGEdgeBottom),
        YGNodeLayoutGetPadding(y, YGEdgeLeft) + YGNodeLayoutGetBorder(y, YGEdgeLeft)};
    const Insets& o = node->padding;
    if (p.top != o.top || p.right != o.right || p.bottom != o.bottom || p.left != o.left) {
      node->padding = p;
      host_.setPadding(node->id, p);
    }
  }
  for (Node* child : node->children) applyLayout(child);
  if (node->type == "scroll") {
    const bool row = YGNodeStyleGetFlexDirection(y) == YGFlexDirectionRow;
    Size size = row ? Size{0, frame.height} : Size{frame.width, 0};
    for (Node* child : node->children) {
      if (YGNodeStyleGetDisplay(child->yoga) == YGDisplayNone) continue;
      const Rect& f = child->frame;
      if (row) size.width = std::max(size.width, f.x + f.width + YGNodeLayoutGetMargin(child->yoga, YGEdgeRight));
      else size.height = std::max(size.height, f.y + f.height + YGNodeLayoutGetMargin(child->yoga, YGEdgeBottom));
    }
    if (row) size.width += YGNodeLayoutGetPadding(y, YGEdgeRight);
    else size.height += YGNodeLayoutGetPadding(y, YGEdgeBottom);
    if (size.width != node->content.width || size.height != node->content.height) {
      node->content = size;
      host_.setContentSize(node->id, size);
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------

bool isCommonProp(const std::string& name) {
  static const std::unordered_set<std::string> names = {"testID", "hidden", "transition", "repeat", "pointerEvents", "grabTouches", "feedback", "catchTouches", "backgroundColor", "backgroundImage", "boxShadow", "opacity", "scale", "scaleX", "scaleY", "rotate", "rotateX", "rotateY",
      "overflow", "borderColor", "borderWidth", "borderRadius", "borderTopLeftRadius", "borderTopRightRadius", "borderBottomRightRadius", "borderBottomLeftRadius"};
  return names.count(name) > 0;
}

bool parseColor(const std::string& text, uint32_t& argb) {
  static const std::unordered_map<std::string, uint32_t> names = {
      {"transparent", 0x00000000}, {"black", 0xff000000}, {"white", 0xffffffff}, {"red", 0xffff0000},
      {"green", 0xff008000}, {"blue", 0xff0000ff}, {"gray", 0xff808080}, {"orange", 0xffffa500},
      {"yellow", 0xffffff00}, {"purple", 0xff800080}};
  auto name = names.find(text);
  if (name != names.end()) return argb = name->second, true;

  if (!text.empty() && text[0] == '#') {
    std::string hex = text.substr(1);
    if (hex.find_first_not_of("0123456789abcdefABCDEF") != std::string::npos) return false;
    if (hex.size() == 3 || hex.size() == 4) {
      std::string wide;
      for (char c : hex) wide += {c, c};
      hex = wide;
    }
    if (hex.size() == 6) hex += "ff";
    if (hex.size() != 8) return false;
    const uint32_t rgba = static_cast<uint32_t>(std::strtoul(hex.c_str(), nullptr, 16));
    argb = (rgba >> 8) | (rgba << 24);
    return true;
  }
  if (text.compare(0, 3, "rgb") == 0) {
    const auto open = text.find('(');
    if (open == std::string::npos) return false;
    const char* p = text.c_str() + open + 1;
    double v[4] = {0, 0, 0, 1};
    int count = 0;
    while (count < 4) {
      char* end;
      const double n = std::strtod(p, &end);
      if (end == p) break;
      v[count++] = n;
      p = end;
      while (*p == ' ' || *p == ',' || *p == '/') p++;
    }
    if (count < 3) return false;
    auto byte = [](double n) { return static_cast<uint32_t>(std::min(255.0, std::max(0.0, n)) + 0.5); };
    argb = byte(v[3] * 255) << 24 | byte(v[0]) << 16 | byte(v[1]) << 8 | byte(v[2]);
    return true;
  }
  return false;
}

} // namespace lupine

#if LUPINE_DEV
namespace lupine {

void Runtime::reload(std::string code, const std::string& url) {
  if (jsDepth_) {
    host_.post([this, code = std::move(code), url]() mutable { reload(std::move(code), url); });
    return;
  }
  const auto started = std::chrono::steady_clock::now();
  hideError();
  Node* root = find(kRoot);
  while (!root->children.empty()) detach(root->children.back());
  root->sorted = false;
  // also what JS had made and kept aside
  std::vector<int> loose;
  for (auto& entry : nodes_)
    if (entry.first != kRoot && !entry.second->parent) loose.push_back(entry.first);
  for (int id : loose)
    if (Node* n = find(id)) destroy(n);
  for (auto& fn : modules_.atReload) fn();
  engine_.reset(); // what JS held is released
  translateDirty_.clear();
  layoutEvents_.clear();
  commands_.clear();
#if LUPINE_TESTING
  testIds_.clear();
#endif
  // node numbers go on counting: an event that is on its way for an old view finds none
  constexpr int kSpan = 10000000;
  base_ = base_ + kSpan < 2000000000 ? base_ + kSpan : kSpan;
  engine_ = makeEngine();
  installApi();
  dirty_ = true;
  const auto cleared = std::chrono::steady_clock::now();
  run(std::move(code), url);
  const auto ms = [](auto from, auto to) { return std::to_string(std::chrono::duration_cast<std::chrono::milliseconds>(to - from).count()); };
  host_.log(1, "lupine-native dev: the app is loaded again (the old one gone in " + ms(started, cleared) + " ms, the new one started in " +
                   ms(cleared, std::chrono::steady_clock::now()) + " ms)");
}

// Three nodes: a page (scroll), what can be tapped, the text. Not known to JS; above everything (zIndex).
void Runtime::showError(const std::string& text) {
  if (errorPage_ && find(errorPage_ - 2)) {
    if (Node* t = find(errorPage_)) setProp(t, "text", "Error (tap to close)\n\n" + text);
    if (!jsDepth_) layout();
    return;
  }
  Node* root = find(kRoot);
  if (!root) return;
  const int page = nextId_++, inner = nextId_++, label = nextId_++;
  errorPage_ = label;
  Node* p = createNode(page, "scroll");
  host_.createView(page, "scroll");
  Node* in = createNode(inner, "view");
  host_.createView(inner, "view");
  Node* t = createNode(label, "text");
  host_.createView(label, "text");
  for (auto& [name, value] : std::vector<std::pair<std::string, Value>>{{"position", std::string("absolute")}, {"top", 0.0}, {"left", 0.0}, {"right", 0.0}, {"bottom", 0.0}, {"zIndex", 1000000.0}, {"backgroundColor", std::string("#9E1B1B")}})
    setStyle(p, name, value);
  setStyle(in, "paddingTop", static_cast<double>(window_.insets.top + 16));
  setStyle(in, "paddingBottom", static_cast<double>(window_.insets.bottom + 16));
  setStyle(in, "paddingHorizontal", 16.0);
  setStyle(in, "minHeight", static_cast<double>(window_.height)); // a tap anywhere
  setProp(in, "feedback", false);
  host_.listen(inner, "press");
  setStyle(t, "color", std::string("#FFFFFF"));
  setStyle(t, "fontSize", 13.0);
  setProp(t, "text", "Error (tap to close)\n\n" + text);
  insert(in, t, nullptr);
  insert(p, in, nullptr);
  insert(root, p, nullptr);
  if (!jsDepth_) layout();
}

void Runtime::hideError() {
  Node* page = find(errorPage_ - 2);
  errorPage_ = 0;
  if (!page) return;
  detach(page);
  destroy(page);
  if (!jsDepth_) layout();
}

} // namespace lupine
#endif
