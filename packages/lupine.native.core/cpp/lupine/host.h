#pragma once
#include <cmath>
#include <cstdint>
#include <functional>
#include <memory>
#include <string>
#include <vector>
#include "value.h"

namespace lupine {

struct Rect {
  float x = 0, y = 0, width = 0, height = 0;
  bool operator==(const Rect& o) const { return x == o.x && y == o.y && width == o.width && height == o.height; }
};
struct Size {
  float width = 0, height = 0;
};
struct Insets {
  float top = 0, right = 0, bottom = 0, left = 0;
};
struct WindowInfo {
  float width = 0, height = 0;
  Insets insets; // not covered by system bars, notches or the keyboard
  bool dark = false;
};

struct Sound {
  int rate = 0, channels = 0;
  std::vector<float> samples; // interleaved
};

class Modules;

// What each platform implements with its own controls. Everything runs on the UI thread. Sizes are in density
// independent pixels. Node 1 is the root view; the host creates it itself.
class Host {
 public:
  virtual ~Host() = default;
  virtual const char* platform() const = 0;
  virtual void createView(int id, const std::string& type) = 0;
  virtual void destroyView(int id) = 0; // already detached; children are destroyed first
  // child may already be in parent: then move it without losing focus, if the platform can
  virtual void insertView(int parent, int child, int index) = 0;
  virtual void detachView(int parent, int child) = 0;
  // properties
  //   text    text numberOfLines            button  title disabled            switch  value disabled
  //   input   value placeholder secureTextEntry keyboardType bare (no frame of its own)
  //   slider  value min max step            icon    path (24 x 24, only absolute M L C Z) fill strokeWidth
  //   scroll  horizontal paging page refreshing
  //   view    feedback (look pressed, default true) catchTouches (nothing behind it gets touches)
  //   image, video   src headers ("Name: value" lines, before src)
  //   any     testID hidden transition (ms, animates opacity and translation)
  //   root    appearance (light | dark) exit
  // styles: backgroundColor opacity borderWidth borderColor borderRadius overflow color fontSize fontWeight textAlign
  virtual void setProp(int id, const std::string& name, const Value& value) = 0;
  virtual void setPadding(int id, const Insets& padding) = 0; // for views that draw their own content
  virtual void listen(int id, const std::string& event) = 0;
  virtual void setFrame(int id, const Rect& frame) = 0;
  virtual void setTranslate(int id, float x, float y) = 0; // the first call doesn't animate
  virtual void setContentSize(int id, const Size& size) = 0; // scroll views
  virtual Size measure(int id, float maxWidth, float maxHeight) = 0; // INFINITY: no limit
  virtual void setTimer(int timer, double ms) = 0; // then call Runtime::fireTimer
  virtual void log(int level, const std::string& message) = 0;
  // things a control can do: focus blur scrollTo "x,y,animated" play pause seek load eval
  virtual void command(int id, const std::string& name, const Value& value) = 0;
  // a canvas: 32 bit floats, see src/canvas.ts, and the texts they refer to, separated by U+001F
  virtual void draw(int id, Bytes commands, const std::string& texts) = 0;
  // synchronous platform functions, for example "text.measure"; an unknown name throws
  virtual Value callSync(const std::string& name, const Args& args) = 0;
  // asynchronous platform functions: answer with Runtime::answer(call, ...), on the UI thread
  virtual void call(int call, const std::string& name, const Args& args) = 0;
  virtual void fontsChanged() = 0; // font.load has added one: the texts of views that use it have to be shown again
  virtual void requestFrame() = 0;                  // then Runtime::frame once, with the next refresh of the screen
  virtual void post(std::function<void()> task) = 0; // any thread: run it on the UI thread
  virtual std::string directory(const std::string& kind) = 0; // documents | cache, without a slash at the end
  virtual bool readAsset(const std::string& name, std::vector<uint8_t>& data) = 0; // files bundled with the app, any thread
  // the same without a copy, where the platform can; null: no such file. Any thread
  virtual std::shared_ptr<const uint8_t> mapAsset(const std::string& name, size_t& size) {
    auto data = std::make_shared<std::vector<uint8_t>>();
    if (!readAsset(name, *data)) return nullptr;
    size = data->size();
    return {data, data->data()};
  }
  // a sound file in a format that the engine doesn't know (aac, ogg ...); any thread; false: can't
  virtual bool decodeSound(const std::string& file, Sound& sound) { return false; }
  // native functions of the platform that are written in C++
  virtual void registerModules(Modules& modules) {}
  virtual std::string language() = 0; // such as zh-CN
  virtual Value getItem(const std::string& key) = 0; // small persistent values
  virtual void setItem(const std::string& key, const Value& value) = 0; // null: remove
#if LUPINE_TESTING
  // Automated tests: act on the real control and read it back.
  // click | type (text) | toggle | text | fits | value | enabled | x y width height screenX (in the window) | focus | focused | caret | screenshot (file) | exit
  // (shown: the runtime answers it, from the layout: it and the views around it displayed and with a size)
  virtual Value test(int id, const std::string& action, const Value& arg) = 0;
#endif
};

// Look and behavior that every view has, also one that a plugin brings along (its type has a dot in it).
bool isCommonProp(const std::string& name);

// "#rgb" "#rrggbb" "#rrggbbaa" "rgb()" "rgba()" and a few names. 0xAARRGGBB; false if it isn't a color.
bool parseColor(const std::string& text, uint32_t& argb);

} // namespace lupine
