// gl.view: OpenGL ES 3 into the Surface of a TextureView. Everything on the UI thread.
#include <EGL/egl.h>
#include <android/log.h>
#include <android/native_window_jni.h>
#include <dlfcn.h>
#include <jni.h>
#include <lupine/gl.h>

#include <stdexcept>

using namespace lupine;

namespace {

class TextureSurface : public gl::Surface {
 public:
  TextureSurface() {
    display_ = eglGetDisplay(EGL_DEFAULT_DISPLAY);
    eglInitialize(display_, nullptr, nullptr);
    constexpr EGLint es3 = 0x40;
    const EGLint wanted[] = {EGL_RENDERABLE_TYPE, es3, EGL_SURFACE_TYPE, EGL_WINDOW_BIT | EGL_PBUFFER_BIT, EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8, EGL_ALPHA_SIZE, 8, EGL_NONE};
    EGLint count = 0;
    if (!eglChooseConfig(display_, wanted, &config_, 1, &count) || !count) throw std::runtime_error("no EGL configuration");
    const EGLint version[] = {EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE};
    context_ = eglCreateContext(display_, config_, EGL_NO_CONTEXT, version);
    // until there is something to show it on
    const EGLint size[] = {EGL_WIDTH, 1, EGL_HEIGHT, 1, EGL_NONE};
    small_ = eglCreatePbufferSurface(display_, config_, size);
    if (context_ == EGL_NO_CONTEXT || small_ == EGL_NO_SURFACE) {
      close();
      throw std::runtime_error("no EGL context");
    }
  }
  ~TextureSurface() override { close(); }

  void show(ANativeWindow* window) {
    hide();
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
      ANativeWindow_setBuffersGeometry(window_, width_, height_, WINDOW_FORMAT_RGBA_8888);
      shown_ = eglCreateWindowSurface(display_, config_, window_, nullptr);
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
  void hide() {
    makeInvisible();
    if (window_) ANativeWindow_release(window_);
    window_ = nullptr;
  }
  void close() {
    hide();
    eglMakeCurrent(display_, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
    if (small_ != EGL_NO_SURFACE) eglDestroySurface(display_, small_);
    if (context_ != EGL_NO_CONTEXT) eglDestroyContext(display_, context_);
  }
  EGLDisplay display_ = EGL_NO_DISPLAY;
  EGLConfig config_ = nullptr;
  EGLContext context_ = EGL_NO_CONTEXT;
  EGLSurface small_ = EGL_NO_SURFACE, shown_ = EGL_NO_SURFACE;
  ANativeWindow* window_ = nullptr;
  int width_ = 0, height_ = 0;
};

struct View {
  std::shared_ptr<gl::Context> context;
  TextureSurface* surface; // of the context
};
View* at(jlong handle) { return reinterpret_cast<View*>(handle); }

} // namespace

#define LUPINE_JNI(type, name) extern "C" JNIEXPORT type JNICALL Java_com_uuware_lupine_GLView_##name

LUPINE_JNI(jlong, nativeOpen)(JNIEnv*, jobject, jboolean antialias, jboolean alpha) {
  try {
    auto surface = std::make_unique<TextureSurface>();
    auto* raw = surface.get();
    auto context = gl::Context::open(std::move(surface), {true, antialias == JNI_TRUE, alpha == JNI_TRUE});
    return reinterpret_cast<jlong>(new View{std::move(context), raw});
  } catch (const std::exception& e) {
    __android_log_write(ANDROID_LOG_WARN, "lupine", e.what());
    return 0;
  }
}

LUPINE_JNI(jint, nativeId)(JNIEnv*, jobject, jlong handle) { return at(handle)->context->id; }

LUPINE_JNI(void, nativeShow)(JNIEnv* env, jobject, jlong handle, jobject surface) {
  at(handle)->surface->show(ANativeWindow_fromSurface(env, surface));
  // what was drawn before
  at(handle)->context->present();
}

LUPINE_JNI(void, nativeClose)(JNIEnv*, jobject, jlong handle) {
  at(handle)->context->close();
  delete at(handle);
}
