#pragma once
#include <lupine/host.h>
#include <lupine/runtime.h>

#include <mutex>
#include <string>
#include <unordered_map>
#include <vector>

#include "drawing.h"
#include "gpu.h"
#include "view.h"

namespace lupine {

// One window in which all views are drawn. Only a text field that is being edited, a web page and a video are windows.
class WinHost : public Host {
 public:
  WinHost(HINSTANCE instance, HWND window, float scale);
  void attach(Runtime* runtime) { runtime_ = runtime; }
  HWND root() const { return root_; }
  void resize(int width, int height);
  void setScale(float scale); // then resize
  // Tab: the next control in the order of the app
  bool focusNext(bool back);
  // a key of the keyboard, for native.on('key')
  void keyPressed(const MSG& msg);
  void onActivate();

  const char* platform() const override { return "windows"; }
  void createView(int node, const std::string& type) override;
  void destroyView(int node) override;
  void insertView(int parent, int child, int index) override;
  void detachView(int parent, int child) override;
  void setProp(int node, const std::string& name, const Value& value) override;
  void setPadding(int node, const Insets& padding) override;
  void listen(int node, const std::string& event) override;
  void setFrame(int node, const Rect& frame) override;
  void setTranslate(int node, float x, float y) override;
  void setContentSize(int node, const Size& size) override;
  Size measure(int node, float maxWidth, float maxHeight) override;
  void setTimer(int timer, double ms) override;
  void log(int level, const std::string& message) override;
  void command(int node, const std::string& name, const Value& value) override;
  void draw(int node, Bytes commands, const std::string& texts) override;
  Value callSync(const std::string& name, const Args& args) override;
  void call(int call, const std::string& name, const Args& args) override;
  void fontsChanged() override;
  void requestFrame() override;
  void post(std::function<void()> task) override;
  std::string directory(const std::string& kind) override;
  bool readAsset(const std::string& name, std::vector<uint8_t>& data) override;
  bool decodeSound(const std::string& file, Sound& sound) override;
  void registerModules(Modules& modules) override;
  std::string language() override;
  Value getItem(const std::string& key) override;
  void setItem(const std::string& key, const Value& value) override;
#if LUPINE_TESTING
  Value test(int node, const std::string& action, const Value& arg) override;
#endif

 private:
  View* find(int id);
  View& view(int id) { return *views_.at(id); }
  void emit(int node, const char* event, Value payload) {
    if (runtime_) runtime_->dispatchEvent(node, event, payload);
  }
  bool setLook(View& v, const std::string& name, const Value& value);
  bool setTextProp(View& v, const std::string& name, const Value& value);
  bool readSource(const std::string& src, const std::string& headers, std::vector<uint8_t>& data, std::string& error);
  void setSource(View& v, const std::string& src);
  void loadVideo(View& v);
  void work(int call, std::function<Value()> task);

  // paint.cpp
  void paint();
  void paintScene(Painter& p);
  void drawStale();
  void deviceLost();
  void paintView(Painter& p, View& v);
  void paintContent(Painter& p, View& v);
  void paintInput(Painter& p, View& v);
  bool bounds(View& v, Rect& out); // with everything that sticks out, in the parent
  void redraw() { InvalidateRect(root_, nullptr, FALSE); }
  void redraw(View& v);
  Matrix toWindow(View& v); // pixels
  Rect inputBox(View& v);
  void placeWindows();
  bool visibleRect(View& v, RECT& r);
  void tick();
  void startTicking();
  uint32_t accent() const { return dark_ ? 0xff60cdff : 0xff005fb8; }
  uint32_t textColor(const View& v) const { return v.hasColor ? v.color : dark_ ? 0xffffffff : 0xff000000; }

  // input.cpp
  struct Pointer {
    int id = 0;
    bool mouse = false;
    float x = 0, y = 0, startX = 0, startY = 0; // window
    std::vector<int> chain;                     // the views under it, the innermost first
    std::vector<int> touching;                  // those that follow it
    int press = 0, span = -1, selecting = 0, scroll = 0, slider = 0, thumb = 0;
    bool moved = false;
    float scrollX = 0, scrollY = 0; // of the dragged view, at the start
    struct Sample {
      float x, y;
      double time;
    };
    std::vector<Sample> samples;
  };
  static LRESULT CALLBACK rootProc(HWND, UINT, WPARAM, LPARAM);
  static LRESULT CALLBACK editProc(HWND, UINT, WPARAM, LPARAM, UINT_PTR, DWORD_PTR);
  LRESULT onMessage(UINT message, WPARAM w, LPARAM l);
  View* hit(View& v, float x, float y);
  View* hitAt(float x, float y) { return hit(view(Runtime::kRoot), x, y); }
  void pointerDown(int id, float x, float y, bool mouse);
  void pointerMove(int id, float x, float y);
  void pointerUp(int id, bool cancelled);
  void sendTouch(int node, const char* type, const Pointer& p);
  void cancelTouches(Pointer& p, size_t below);
  void setPressed(int node, bool on);
  void startScroll(Pointer& p);
  void dragScroll(Pointer& p);
  void endScroll(Pointer& p);
  void dragSlider(View& v, const Pointer& p);
  void setSlider(View& v, double value);
  bool activate(View& v);
  void wheel(float x, float y, float dx, float dy);
  // a wheel with ctrl, or a pinch of a touchpad: zoom events for the pinches of gestures.ts
  bool touchAt(float x, float y, const std::string& head);
  bool zoom(float x, float y, float scale);
  void hover(View* top);
  void pull(View& v, float distance);
  void letGo();
  void snapTo(View& v, float speed);
  void rest(View& v);
  int spanOf(View& v, float x, float y);

  // selection.cpp
  bool textPosition(View& v, float x, float y, UINT32& position);
  void startSelection(View& v, float x, float y);
  void clearSelection();
  void selectTo(float x, float y);
  void selectWord(View& v, float x, float y);
  bool selectionKey(WPARAM key);
  bool copySelection();
  void paintSelection(Painter& p, View& v, IDWriteTextLayout* layout);

  void scrollTo(View& v, float x, float y, double ms);
  void scrolled(View& v);
  void showPage(View& v, int page);
  void userPage(View& v, int page);
  void key(WPARAM key);
  bool focusable(View& v);
  void collectFocusable(View& v, std::vector<View*>& list);
  void setFocus(int node, bool visible);

  View* viewOfEdit(HWND edit);
  void openEdit(View& v);
  void focusInput(View& v);
  void closeEdit(View& v);
  void onEditChange(View& v);
  void contentSizeLater(View& v); // onContentSize of an input, if it has changed
  void writeInput(View& v, const std::wstring& text);
  std::wstring editText(View& v);

  HINSTANCE instance_;
  HWND window_, root_;
  float scale_;
  int width_ = 0, height_ = 0; // pixels
  HDC buffer_ = nullptr;
  HBITMAP bitmap_ = nullptr;
  uint32_t* pixels_ = nullptr;
#if LUPINE_TESTING
  double paintMs_ = 0, paintLongest_ = 0;
  int paints_ = 0;
#endif
  std::unique_ptr<Gpu> gpu_; // else it draws into pixels_
  std::vector<int> stale_;   // canvases to be drawn
  std::unordered_map<int, std::unique_ptr<View>> views_;
  std::vector<Pointer> pointers_;
  Images images_;
  Runtime* runtime_ = nullptr;
  int focus_ = 0;          // control with the keyboard
  bool focusVisible_ = false, dark_ = false, writing_ = false, ticking_ = false, frameRequested_ = false;
  int editing_ = 0, selected_ = 0, pulling_ = 0;
  std::vector<int> hovered_; // of those that want to know
  COLORREF editBack_ = 0, editColor_ = 0;
  HBRUSH editBrush_ = nullptr;
  struct Fling {
    int node;
    float vx, vy; // per second
    double time;
  };
  std::vector<Fling> flings_;
  std::vector<int> spinners_; // painted since the last tick
  std::mutex mutex_;
  std::vector<std::function<void()>> tasks_;
};

} // namespace lupine
