// WebGL 2 for JS (src/gl.ts) on OpenGL ES 3.0 or OpenGL 3.3 and newer. UI thread.
#pragma once
#include <memory>
#include <string>
#include <unordered_map>
#include <vector>

#include "engine.h"
#include "gl_api.h"

namespace lupine::gl {

class Context;

// What a platform brings along: an OpenGL context and a place where its pictures go.
class Surface {
 public:
  virtual ~Surface() = default; // the end of the OpenGL context
  virtual bool makeCurrent() = 0;
  virtual void* find(const char* name) = 0; // an OpenGL function
  // A picture is complete: show it, with Context::copyTo. false: not now, call Context::present later.
  virtual bool present(Context& context) = 0;
};

struct Options {
  bool es = true, antialias = true, alpha = false;
};

class Context : public std::enable_shared_from_this<Context> {
 public:
  // throws std::runtime_error
  static std::shared_ptr<Context> open(std::unique_ptr<Surface> surface, const Options& options);
  ~Context() { close(); }
  // The view is gone. What JS still calls does nothing.
  void close();
  bool use(); // make it current
  // the picture, into a framebuffer of the platform
  void copyTo(GLuint framebuffer, int width, int height, bool flip);
  void present();
  int width() const { return width_; }
  int height() const { return height_; }

  const int id;
  const Options options;
  Api gl;
  bool paused = false; // no drawing now

 private:
  friend struct Functions;
  friend class Registry;
  Context(std::unique_ptr<Surface> surface, const Options& options);
  static Context* enter(void* self) {
    auto* c = static_cast<Context*>(self);
    return c == current || c->use() ? c : nullptr;
  }
  void resize(int width, int height);
  void clear();
  GLuint resolve();
  void bindFramebuffers();
  void fail(GLenum error) {
    if (!error_) error_ = error;
  }
  // the default framebuffer has samples that have to be resolved before it is read
  bool multisampled() const { return samples_ && !tiled_; }
  bool ownFramebuffer(GLenum target) const { return (target == kReadFramebuffer ? read_ : draw_) == 0; }
  void touch() {
    if (draw_ == 0) dirty_ = true;
  }
  void restartIndex(GLenum type);
  void upload(bool sub, bool picture, GLenum target, GLint level, GLint internal, GLint x, GLint y, GLsizei w, GLsizei h, GLenum format, GLenum type, const JsEngine::Arg* data);
  bool enough(GLenum format, GLenum type, const JsEngine::Arg* size, const JsEngine::Arg* data) const;
  void storage(GLenum target, GLsizei levels, GLenum internal, GLsizei w, GLsizei h, GLsizei depth);
  bool number(GLenum name, double& value) const;

  // Shaders are only compiled when the program that they make isn't in the cache (see gl_programs.h), or when JS asks
  // whether they could be compiled.
  struct Shader {
    GLuint id = 0;
    std::string source;
    bool waits = false;  // JS has asked for it, the driver doesn't know yet
    bool fine = false;   // it can be compiled: a program that is in the cache was made of the same text
  };
  struct Program {
    std::vector<std::shared_ptr<Shader>> shaders;
    std::vector<std::string> places; // of the attributes
    bool varyings = false;
  };
  struct Save {
    GLuint program;
    std::string key;
    std::vector<std::string> sources; // the keys of its shaders
  };
  void source(GLuint shader, const std::string& text);
  void compile(GLuint shader);
  void compileNow(Shader& shader);
  bool isFine(Shader& shader); // without compiling it
  Shader* shaderOf(GLuint id) {
    auto it = shaders_.find(id);
    return it == shaders_.end() ? nullptr : it->second.get();
  }
  void link(GLuint program);
  void save(size_t i = 0);
  std::unordered_map<GLuint, std::shared_ptr<Shader>> shaders_;
  std::unordered_map<GLuint, Program> programs_;
  std::vector<Save> saves_; // linked here, not yet in the cache
  int saveIn_ = 0;          // pictures until the next one
  std::string driver_;      // empty: this driver gives no programs away

  static Context* current;
  std::unique_ptr<Surface> surface_;
  // the default framebuffer
  int width_ = 0, height_ = 0, samples_ = 0;
  // GL_EXT_multisampled_render_to_texture: the color is a texture, the GPU resolves the samples itself
  bool tiled_ = false;
  GLuint framebuffer_ = 0, color_ = 0, depth_ = 0, resolved_ = 0, resolvedColor_ = 0, vertexArray_ = 0;
  // the state that is needed here; 0: the default framebuffer
  GLuint draw_ = 0, read_ = 0, boundVertexArray_ = 0;
  bool dirty_ = false, scissor_ = false, flipY_ = false, premultiply_ = false;
  GLboolean colorMask_[4] = {1, 1, 1, 1}, depthMask_ = 1;
  GLuint stencilMask_[2] = {~0u, ~0u};
  struct {
    GLint alignment = 4, rowLength = 0, skipRows = 0, skipPixels = 0, imageHeight = 0, skipImages = 0;
  } unpack_;
  GLint packAlignment_ = 4, packRowLength_ = 0, packSkipRows_ = 0, packSkipPixels_ = 0;
  GLenum error_ = 0, restartType_ = 0;
  std::unordered_map<int, GLsync> syncs_;
  int nextSync_ = 1;
};

} // namespace lupine::gl
