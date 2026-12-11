#pragma once
// gl.view: OpenGL ES 3 (src/gl.ts, cpp/lupine/gl.cpp) into an XComponent (a surface) that fills the view's node.
// Everything on the UI thread.
#include <arkui/native_node.h>

#include <functional>
#include <memory>
#include <string>

struct OH_NativeXComponent;
struct NativeWindow;

namespace lupine {

namespace gl {
class Context;
}
class GLSurface;

class GLView {
 public:
  // context "id,scale" when it can be drawn on, error message
  using Emit = std::function<void(const std::string& name, const std::string& payload)>;

  GLView(ArkUI_NativeNodeAPI_1* api, ArkUI_NodeHandle box, float density, Emit emit);
  ~GLView();

  bool antialias = true, alpha = false;
  // with the properties set: the context for JS
  void open();
  void onSurface(NativeWindow* window);

 private:
  ArkUI_NativeNodeAPI_1* api_;
  ArkUI_NodeHandle box_, surface_ = nullptr;
  float density_;
  Emit emit_;
  int key_;
  OH_NativeXComponent* component_ = nullptr;
  NativeWindow* window_ = nullptr;
  std::shared_ptr<gl::Context> context_;
  GLSurface* gl_ = nullptr; // of the context
};

} // namespace lupine
