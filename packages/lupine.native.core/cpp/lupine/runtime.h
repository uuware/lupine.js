#pragma once
#include <memory>
#include <string>
#include <unordered_map>
#include <vector>
#include "engine.h"
#include "host.h"
#include "modules.h"

struct YGNode;
struct YGConfig;

namespace lupine {

// JS engine + Yoga tree + host. One per app window. UI thread only.
class Runtime {
 public:
  static constexpr int kRoot = 1;

  Runtime(Host& host, float pointScale);
  ~Runtime();

  bool run(std::string code, const std::string& url);
  void setWindow(const WindowInfo& info);
  void setPointScale(float scale); // the window is on another screen; call setWindow afterwards
  void dispatchEvent(int id, const std::string& name, const Value& payload);
  // the app ends
  void finish() { modules_.finish(std::chrono::seconds(2)); }
  void fireTimer(int timer);
  void frame(double ms);
  // the result of Host::call; ok = false: value is the error message. UI thread.
  void answer(int call, bool ok, const Value& value);
#if LUPINE_DEV
  // lupine-native dev: the app again with new code (hot reload). Its views, its JS engine and what it plays go; the
  // window, the host and the modules stay. During JS it waits until JS is done.
  void reload(std::string code, const std::string& url);
  // a page with the error over the app, until it is tapped or the app is loaded again
  void showError(const std::string& text);
  void hideError();
#endif

 private:
  struct Node {
    int id = 0;
    std::string type;
    YGNode* yoga = nullptr;
    Node* parent = nullptr;
    std::vector<Node*> children;
    Runtime* runtime = nullptr;
    Rect frame;
    Size content;
    Insets padding;
    bool placed = false, alignSelf = false, wantsLayout = false;
    int z = 0;
    bool sorted = false; // a child has a zIndex
    Value translateX, translateY;
  };

  Node* find(int id);
  Node* createNode(int id, const std::string& type);
  void setProp(Node* node, const std::string& name, const Value& value);
  void setStyle(Node* node, const std::string& name, const Value& value);
  void insert(Node* parent, Node* child, Node* before);
  void place(Node* child);
  void detach(Node* child);
  void destroy(Node* node);
  void installApi();
  void afterJs();
  void updateFrames();
  void layout();
  void runCommands();
  void applyLayout(Node* node);
  void applyTranslate(Node* node);
  void markMeasureDirty(Node* node);
  std::unique_ptr<JsEngine> makeEngine();

  Host& host_;
  YGConfig* config_;
  std::unordered_map<int, std::unique_ptr<Node>> nodes_;
  int nextId_ = kRoot + 1;
  WindowInfo window_;
  std::vector<int> translateDirty_;
  std::vector<int> layoutEvents_;
  struct Command {
    int node;
    std::string name;
    Value value;
  };
  std::vector<Command> commands_;
  bool dirty_ = false;
  int jsDepth_ = 0, layoutDepth_ = 0;
#if LUPINE_TESTING
  std::unordered_map<std::string, std::vector<int>> testIds_;
#endif
  // timers and calls get numbers from here on; lupine-native dev: what an engine before a reload asked for has smaller ones
  int base_ = 0;
#if LUPINE_DEV
  int errorPage_ = 0; // the text of the error page (the page is 2 before it)
#endif
  Modules modules_;
  std::unique_ptr<JsEngine> engine_;
};

} // namespace lupine
