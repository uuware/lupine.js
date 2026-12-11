#include "gl_view.h"

#include <EGL/egl.h>
#include <ace/xcomponent/native_interface_xcomponent.h>
#include <dlfcn.h>
#include <hilog/log.h>
#include <lupine/gl.h>
#include <native_window/external_window.h>

#include <cstdio>
#include <map>
#include <stdexcept>

namespace lupine {

// The EGL context of a view: on a small pbuffer until the XComponent has its window, then into that (as android_gl.cpp)
class GLSurface : public gl::Surface {
 public:
  GLSurface() {
    display_ = eglGetDisplay(EGL_DEFAULT_DISPLAY);
    eglInitialize(display_, nullptr, nullptr);
    constexpr EGLint es3 = 0x40;
    const EGLint wanted[] = {EGL_RENDERABLE_TYPE, es3, EGL_SURFACE_TYPE, EGL_WINDOW_BIT | EGL_PBUFFER_BIT, EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8, EGL_ALPHA_SIZE, 8, EGL_NONE};
    EGLint count = 0;
    if (!eglChooseConfig(display_, wanted, &config_, 1, &count) || !count) throw std::runtime_error("no EGL configuration");
    const EGLint version[] = {EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE};
    context_ = eglCreateContext(display_, config_, EGL_NO_CONTEXT, version);
    const EGLint size[] = {EGL_WIDTH, 1, EGL_HEIGHT, 1, EGL_NONE};
    small_ = eglCreatePbufferSurface(display_, config_, size);
    if (context_ == EGL_NO_CONTEXT || small_ == EGL_NO_SURFACE) {
      close();
      throw std::runtime_error("no EGL context");
    }
  }
  ~GLSurface() override { close(); }

  // the window of the XComponent (it owns it), nullptr: gone
  void show(NativeWindow* window) {
    makeInvisible();
    window_ = window;
  }
  bool makeCurrent() override {
    const EGLSurface surface = shown_ != EGL_NO_SURFACE ? shown_ : small_;
    return eglMakeCurrent(display_, surface, surface, context_);
  }
  void* find(const char* name) override {
    static void* library = dlopen("libGLESv3.so", RTLD_LAZY);
    void* p = library ? dlsym(library, name) : nullptr;
    return p ? p : reinterpret_cast<void*>(eglGetProcAddress(name));
  }
  bool present(gl::Context& c) override {
    if (!window_) return false;
    if (shown_ == EGL_NO_SURFACE || width_ != c.width() || height_ != c.height()) {
      makeInvisible();
      width_ = c.width();
      height_ = c.height();
      OH_NativeWindow_NativeWindowHandleOpt(reinterpret_cast<OHNativeWindow*>(window_), SET_BUFFER_GEOMETRY, width_, height_);
      shown_ = eglCreateWindowSurface(display_, config_, reinterpret_cast<EGLNativeWindowType>(window_), nullptr);
      if (shown_ == EGL_NO_SURFACE || !makeCurrent()) return false;
      // never wait for the screen on the UI thread
      eglSwapInterval(display_, 0);
    }
    c.copyTo(0, width_, height_, false);
    eglSwapBuffers(display_, shown_);
    return true;
  }

 private:
  void makeInvisible() {
    if (shown_ == EGL_NO_SURFACE) return;
    eglMakeCurrent(display_, small_, small_, context_);
    eglDestroySurface(display_, shown_);
    shown_ = EGL_NO_SURFACE;
  }
  void close() {
    makeInvisible();
    window_ = nullptr;
    eglMakeCurrent(display_, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
    if (small_ != EGL_NO_SURFACE) eglDestroySurface(display_, small_);
    if (context_ != EGL_NO_CONTEXT) eglDestroyContext(display_, context_);
  }
  EGLDisplay display_ = EGL_NO_DISPLAY;
  EGLConfig config_ = nullptr;
  EGLContext context_ = EGL_NO_CONTEXT;
  EGLSurface small_ = EGL_NO_SURFACE, shown_ = EGL_NO_SURFACE;
  NativeWindow* window_ = nullptr;
  int width_ = 0, height_ = 0;
};

namespace {

// the views that are alive, by their XComponent
std::map<OH_NativeXComponent*, GLView*>& views() {
  static std::map<OH_NativeXComponent*, GLView*> all;
  return all;
}
int nextKey = 1;

void onSurfaceCreated(OH_NativeXComponent* component, void* window) {
  auto it = views().find(component);
  if (it != views().end()) it->second->onSurface(static_cast<NativeWindow*>(window));
}
void onSurfaceDestroyed(OH_NativeXComponent* component, void*) {
  auto it = views().find(component);
  if (it != views().end()) it->second->onSurface(nullptr);
}
void onSurfaceChanged(OH_NativeXComponent*, void*) {}
void onTouch(OH_NativeXComponent*, void*) {}
OH_NativeXComponent_Callback callbacks = {onSurfaceCreated, onSurfaceChanged, onSurfaceDestroyed, onTouch};

} // namespace

GLView::GLView(ArkUI_NativeNodeAPI_1* api, ArkUI_NodeHandle box, float density, Emit emit)
    : api_(api), box_(box), density_(density), emit_(std::move(emit)), key_(nextKey++) {
  surface_ = api_->createNode(ARKUI_NODE_XCOMPONENT);
  const std::string name = "lupine-gl-" + std::to_string(key_);
  ArkUI_AttributeItem id = {nullptr, 0, name.c_str()};
  api_->setAttribute(surface_, NODE_XCOMPONENT_ID, &id);
  ArkUI_NumberValue type[] = {{.i32 = ARKUI_XCOMPONENT_TYPE_SURFACE}};
  ArkUI_AttributeItem typeItem = {type, 1};
  api_->setAttribute(surface_, NODE_XCOMPONENT_TYPE, &typeItem);
  ArkUI_NumberValue full[] = {{.f32 = 1}};
  ArkUI_AttributeItem fullItem = {full, 1};
  api_->setAttribute(surface_, NODE_WIDTH_PERCENT, &fullItem);
  api_->setAttribute(surface_, NODE_HEIGHT_PERCENT, &fullItem);
  ArkUI_NumberValue through[] = {{.i32 = ARKUI_HIT_TEST_MODE_TRANSPARENT}};
  ArkUI_AttributeItem throughItem = {through, 1};
  api_->setAttribute(surface_, NODE_HIT_TEST_BEHAVIOR, &throughItem);
  component_ = OH_NativeXComponent_GetNativeXComponent(surface_);
  if (component_) {
    views()[component_] = this;
    OH_NativeXComponent_RegisterCallback(component_, &callbacks);
  }
  api_->addChild(box_, surface_);
}

GLView::~GLView() {
  if (context_) context_->close();
  context_.reset();
  if (component_) views().erase(component_);
  api_->removeChild(box_, surface_);
  api_->disposeNode(surface_);
}

void GLView::open() {
  if (context_) return;
  try {
    auto surface = std::make_unique<GLSurface>();
    gl_ = surface.get();
    context_ = gl::Context::open(std::move(surface), {true, antialias, alpha});
  } catch (const std::exception& e) {
    OH_LOG_Print(LOG_APP, LOG_WARN, 0x4c50, "lupine", "lupine: gl %{public}s", e.what());
    gl_ = nullptr;
    return emit_("error", "OpenGL ES 3 is not available");
  }
  if (window_) gl_->show(window_);
  char scale[32];
  std::snprintf(scale, sizeof scale, "%g", density_);
  emit_("context", std::to_string(context_->id) + "," + scale);
}

void GLView::onSurface(NativeWindow* window) {
  window_ = window;
  if (!gl_) return;
  gl_->show(window);
  // what was drawn before
  if (window && context_) context_->present();
}

} // namespace lupine
