// gl.view: OpenGL 3.3+ without a window to be seen. The pictures are read without waiting for them, so that other views
// can be drawn over them.
#ifndef UNICODE
#define UNICODE
#define _UNICODE
#endif
#include <windows.h>

#include <lupine/gl.h>

#include <cstring>
#include <stdexcept>

#include "module_view.h"

namespace lupine {

namespace {

constexpr UINT_PTR kTimer = 1;

class OffscreenSurface : public gl::Surface {
 public:
  using Show = std::function<void(const uint8_t* rows, int width, int height)>; // BGRA, the last row first
  explicit OffscreenSurface(Show show) : show_(std::move(show)) {
    WNDCLASSW cls = {};
    cls.style = CS_OWNDC;
    cls.lpfnWndProc = windowProc;
    cls.hInstance = GetModuleHandleW(nullptr);
    cls.lpszClassName = L"LupineGL";
    RegisterClassW(&cls);
    window_ = CreateWindowExW(0, cls.lpszClassName, L"", WS_POPUP, 0, 0, 1, 1, nullptr, nullptr, cls.hInstance, nullptr);
    SetWindowLongPtrW(window_, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(this));
    dc_ = GetDC(window_);
    PIXELFORMATDESCRIPTOR format = {};
    format.nSize = sizeof format;
    format.nVersion = 1;
    format.dwFlags = PFD_DRAW_TO_WINDOW | PFD_SUPPORT_OPENGL | PFD_DOUBLEBUFFER;
    format.cColorBits = 32;
    SetPixelFormat(dc_, ChoosePixelFormat(dc_, &format), &format);
    HGLRC first = wglCreateContext(dc_);
    if (first && wglMakeCurrent(dc_, first)) {
      using Create = HGLRC(WINAPI*)(HDC, HGLRC, const int*);
      if (auto create = reinterpret_cast<Create>(find("wglCreateContextAttribsARB")))
        for (int version : {46, 45, 43, 41, 33}) {
          const int wanted[] = {0x2091, version / 10, 0x2092, version % 10, 0x9126, 1, 0x2094, 2, 0}; // major, minor, core profile, forward compatible
          if ((context_ = create(dc_, nullptr, wanted))) break;
        }
      wglMakeCurrent(nullptr, nullptr);
    }
    if (first) wglDeleteContext(first);
    if (!context_) {
      DestroyWindow(window_);
      throw std::runtime_error("OpenGL 3.3 is not available");
    }
  }
  ~OffscreenSurface() override {
    wglMakeCurrent(nullptr, nullptr);
    wglDeleteContext(context_);
    DestroyWindow(window_);
  }
  bool makeCurrent() override { return wglMakeCurrent(dc_, context_); }
  void* find(const char* name) override {
    void* p = reinterpret_cast<void*>(wglGetProcAddress(name));
    const auto n = reinterpret_cast<intptr_t>(p);
    // what is part of OpenGL 1.1
    if (n >= -1 && n <= 3) p = reinterpret_cast<void*>(GetProcAddress(GetModuleHandleW(L"opengl32.dll"), name));
    return p;
  }

  bool present(gl::Context& c) override {
    owner_ = &c;
    const gl::Api& gl = c.gl;
    Reading& r = readings_[next_]; // the oldest one
    collect(&r);
    next_ = (next_ + 1) % kCount;
    const int w = c.width(), h = c.height();
    if (!framebuffer_) {
      gl.GenFramebuffers(1, &framebuffer_);
      gl.GenRenderbuffers(1, &color_);
    }
    if (w != width_ || h != height_) {
      width_ = w;
      height_ = h;
      gl::GLint bound = 0;
      gl.GetIntegerv(gl::kRenderbufferBinding, &bound);
      gl.BindRenderbuffer(gl::kRenderbuffer, color_);
      gl.RenderbufferStorage(gl::kRenderbuffer, gl::kRgba8, w, h);
      gl.BindFramebuffer(gl::kDrawFramebuffer, framebuffer_);
      gl.FramebufferRenderbuffer(gl::kDrawFramebuffer, gl::kColorAttachment0, gl::kRenderbuffer, color_);
      gl.BindRenderbuffer(gl::kRenderbuffer, static_cast<gl::GLuint>(bound));
    }
    c.copyTo(framebuffer_, w, h, false);
    // the state of the app
    static constexpr gl::GLenum names[] = {gl::kPackRowLength, gl::kPackSkipRows, gl::kPackSkipPixels};
    gl::GLint bound = 0, pack[3] = {};
    gl.GetIntegerv(0x88ED, &bound); // PIXEL_PACK_BUFFER_BINDING
    for (int i = 0; i < 3; i++) {
      gl.GetIntegerv(names[i], &pack[i]);
      if (pack[i]) gl.PixelStorei(names[i], 0);
    }
    if (!r.buffer) gl.GenBuffers(1, &r.buffer);
    gl.BindBuffer(gl::kPixelPackBuffer, r.buffer);
    const auto size = static_cast<gl::GLsizeiptr>(w) * h * 4;
    if (r.width != w || r.height != h) gl.BufferData(gl::kPixelPackBuffer, size, nullptr, gl::kStreamRead);
    r.width = w;
    r.height = h;
    gl.BindFramebuffer(gl::kReadFramebuffer, framebuffer_);
    gl.ReadPixels(0, 0, w, h, gl::kBgra, 0x8367, nullptr); // UNSIGNED_INT_8_8_8_8_REV
    r.done = gl.FenceSync(gl::kSyncGpuCommandsComplete, 0);
    gl.Flush();
    gl.BindBuffer(gl::kPixelPackBuffer, static_cast<gl::GLuint>(bound));
    for (int i = 0; i < 3; i++)
      if (pack[i]) gl.PixelStorei(names[i], pack[i]);
    SetTimer(window_, kTimer, USER_TIMER_MINIMUM, nullptr);
    return true;
  }

 private:
  static constexpr int kCount = 3;
  struct Reading {
    gl::GLuint buffer = 0;
    gl::GLsync done = nullptr;
    int width = 0, height = 0;
  };

  // Shows what has arrived, in order; waits until this one is free.
  void collect(Reading* wanted) {
    const gl::Api& gl = owner_->gl;
    Reading* newest = nullptr;
    for (int i = 0; i < kCount; i++) {
      Reading& r = readings_[(next_ + i) % kCount];
      if (!r.done) continue;
      const bool ready = gl.ClientWaitSync(r.done, 1, &r == wanted ? 100000000 : 0) != 0x911B; // TIMEOUT_EXPIRED
      if (!ready && &r != wanted) break;
      gl.DeleteSync(r.done);
      r.done = nullptr;
      newest = &r;
    }
    if (!newest) return;
    gl::GLint bound = 0;
    gl.GetIntegerv(0x88ED, &bound);
    gl.BindBuffer(gl::kPixelPackBuffer, newest->buffer);
    if (void* rows = gl.MapBufferRange(gl::kPixelPackBuffer, 0, static_cast<gl::GLsizeiptr>(newest->width) * newest->height * 4, 1)) {
      show_(static_cast<const uint8_t*>(rows), newest->width, newest->height);
      gl.UnmapBuffer(gl::kPixelPackBuffer);
    }
    gl.BindBuffer(gl::kPixelPackBuffer, static_cast<gl::GLuint>(bound));
  }

  static LRESULT CALLBACK windowProc(HWND window, UINT message, WPARAM w, LPARAM l) {
    auto* self = reinterpret_cast<OffscreenSurface*>(GetWindowLongPtrW(window, GWLP_USERDATA));
    if (message == WM_TIMER && self && self->owner_ && self->owner_->use()) {
      self->collect(nullptr);
      bool waiting = false;
      for (auto& r : self->readings_) waiting |= r.done != nullptr;
      if (!waiting) KillTimer(window, kTimer);
      return 0;
    }
    return DefWindowProcW(window, message, w, l);
  }

  Show show_;
  HWND window_ = nullptr;
  HDC dc_ = nullptr;
  HGLRC context_ = nullptr;
  gl::Context* owner_ = nullptr; // it owns this
  gl::GLuint framebuffer_ = 0, color_ = 0;
  int width_ = 0, height_ = 0, next_ = 0;
  Reading readings_[kCount];
};

class GLView : public ModuleView {
 public:
  explicit GLView(Host host) : host_(std::move(host)) {}
  ~GLView() override {
    if (context_) context_->close();
  }
  void setProp(const std::string& name, const Value& value) override {
    if (name == "antialias") options_.antialias = toBool(value);
    else if (name == "alpha") options_.alpha = toBool(value);
  }
  void listen(const std::string& event) override {
    // with all properties, and in a turn of its own
    if (event == "context") host_.post([this] { open(); });
  }

 private:
  void open() {
    options_.es = false;
    try {
      context_ = gl::Context::open(std::make_unique<OffscreenSurface>([this](const uint8_t* rows, int w, int h) { show(rows, w, h); }), options_);
    } catch (const std::exception& e) {
      return host_.emit("error", std::string(e.what()));
    }
    host_.emit("context", std::to_string(context_->id) + "," + std::to_string(host_.scale));
  }
  void show(const uint8_t* rows, int w, int h) {
    if (!picture || picture->width != w || picture->height != h) picture = std::make_shared<Bitmap>(w, h);
    picture->half = nullptr;
    picture->version++;
    for (int y = 0; y < h; y++) std::memcpy(&picture->pixels[static_cast<size_t>(y) * w], rows + static_cast<size_t>(h - 1 - y) * w * 4, static_cast<size_t>(w) * 4);
    host_.redraw();
  }
  Host host_;
  gl::Options options_;
  std::shared_ptr<gl::Context> context_;
};

} // namespace

std::unique_ptr<ModuleView> makeGLView(ModuleView::Host host) { return std::make_unique<GLView>(std::move(host)); }

} // namespace lupine
