#include "gl.h"

#include <algorithm>
#include <cstring>
#include <stdexcept>
#include <type_traits>
#include <vector>

#include "gl_programs.h"
#include "modules.h"

namespace lupine {
namespace gl {

namespace {

using Arg = JsEngine::Arg;

std::unordered_map<int, Context*> contexts; // the open ones
int nextContext = 1;

// ---- shaders for OpenGL 3.3

bool isName(char c) { return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_'; }

// "precision highp float;" for samplers isn't known there
std::string withoutPrecision(std::string s) {
  static const std::string word = "precision";
  for (size_t at = s.find(word); at != std::string::npos; at = s.find(word, at + 1)) {
    if (at && isName(s[at - 1])) continue;
    const size_t end = s.find(';', at);
    if (end == std::string::npos) break;
    const std::string rest = s.substr(at + word.size(), end - at - word.size());
    const size_t first = rest.find_first_not_of(" \t");
    if (first == std::string::npos || first == 0) continue;
    if (rest.compare(first, 4, "lowp") && rest.compare(first, 5, "highp") && rest.compare(first, 7, "mediump")) continue;
    std::fill(s.begin() + static_cast<long>(at), s.begin() + static_cast<long>(end) + 1, ' ');
  }
  return s;
}

std::string renamed(const std::string& s, const std::unordered_map<std::string, std::string>& names) {
  std::string out;
  for (size_t i = 0; i < s.size();) {
    if (!isName(s[i])) {
      out += s[i++];
      continue;
    }
    size_t end = i;
    while (end < s.size() && isName(s[end])) end++;
    const std::string name = s.substr(i, end - i);
    auto it = names.find(name);
    out += it == names.end() ? name : it->second;
    i = end;
  }
  return out;
}

std::string toDesktop(const std::string& source, bool vertex) {
  const size_t version = source.find("#version");
  const size_t end = version == std::string::npos ? std::string::npos : source.find('\n', version);
  if (end != std::string::npos && source.find("300", version) < end) {
    // three.js makes macros of these; not every compiler likes that
    static const std::unordered_map<std::string, std::string> macros = {{"gl_FragColor", "lupine_FragColor"}, {"gl_FragDepthEXT", "lupine_FragDepth"}};
    return "#version 330 core\n#line 2\n" + renamed(withoutPrecision(source.substr(end + 1)), macros);
  }
  // GLSL ES 1.00
  std::unordered_map<std::string, std::string> names = {
      {"texture2D", "texture"}, {"texture2DProj", "textureProj"}, {"texture2DLod", "textureLod"}, {"texture2DLodEXT", "textureLod"}, {"texture2DGradEXT", "textureGrad"},
      {"textureCube", "texture"}, {"textureCubeLod", "textureLod"}, {"textureCubeLodEXT", "textureLod"}, {"textureCubeGradEXT", "textureGrad"}, {"gl_FragDepthEXT", "gl_FragDepth"},
      {"varying", vertex ? "out" : "in"}};
  if (vertex) names["attribute"] = "in";
  else names["gl_FragColor"] = names["gl_FragData"] = "lupine_FragColor";
  const bool list = source.find("gl_FragData") != std::string::npos;
  std::string body = end == std::string::npos ? source : source.substr(end + 1);
  std::string head = "#version 330 core\n";
  // extensions come before everything else, and all of them are part of 3.3
  for (size_t at = body.find("#extension"); at != std::string::npos; at = body.find("#extension", at)) body.replace(at, 2, "//");
  if (!vertex) head += list ? "out vec4 lupine_FragColor[1];\n" : "out vec4 lupine_FragColor;\n";
  return head + (end == std::string::npos ? "#line 1\n" : "#line 2\n") + renamed(withoutPrecision(body), names);
}

// ---- formats

// bytes of a pixel, 0: unknown
size_t pixelSize(GLenum format, GLenum type) {
  switch (type) {
    case 0x8033: case 0x8034: case 0x8363: return 2;              // 4444 5551 565
    case 0x8368: case 0x8C3B: case 0x8C3E: case 0x84FA: return 4; // 2_10_10_10 10F_11F_11F 5_9_9_9 24_8
    case 0x8DAD: return 8;                                        // float, 24_8
  }
  const size_t size = type == kByte || type == kUnsignedByte ? 1 : type == kShort || type == kUnsignedShort || type == kHalfFloat ? 2 : type == kInt || type == kUnsignedInt || type == kFloat ? 4 : 0;
  switch (format) {
    case kRed: case 0x8D94: case kAlpha: case kLuminance: case 0x1902: return size;
    case kRg: case 0x8228: case kLuminanceAlpha: return size * 2;
    case kRgb: case 0x8D98: return size * 3;
    case kRgba: case 0x8D99: return size * 4;
  }
  return 0;
}

// what texImage2D wants for a sized format, where texStorage2D is missing
bool formatOf(GLenum internal, GLenum& format, GLenum& type) {
  static const GLenum list[][3] = {
      {kR8, kRed, kUnsignedByte}, {0x8F94, kRed, kByte}, {0x822D, kRed, kHalfFloat}, {0x822E, kRed, kFloat}, {0x8232, 0x8D94, kUnsignedByte}, {0x8231, 0x8D94, kByte},
      {0x8234, 0x8D94, kUnsignedShort}, {0x8233, 0x8D94, kShort}, {0x8236, 0x8D94, kUnsignedInt}, {0x8235, 0x8D94, kInt},
      {kRg8, kRg, kUnsignedByte}, {0x8F95, kRg, kByte}, {0x822F, kRg, kHalfFloat}, {0x8230, kRg, kFloat}, {0x8238, 0x8228, kUnsignedByte}, {0x8237, 0x8228, kByte},
      {0x823A, 0x8228, kUnsignedShort}, {0x8239, 0x8228, kShort}, {0x823C, 0x8228, kUnsignedInt}, {0x823B, 0x8228, kInt},
      {0x8051, kRgb, kUnsignedByte}, {0x8C41, kRgb, kUnsignedByte}, {0x8D62, kRgb, 0x8363}, {0x8F96, kRgb, kByte}, {0x8C3A, kRgb, 0x8C3B}, {0x8C3D, kRgb, 0x8C3E}, {0x881B, kRgb, kHalfFloat}, {0x8815, kRgb, kFloat},
      {0x8D7D, 0x8D98, kUnsignedByte}, {0x8D8F, 0x8D98, kByte}, {0x8D77, 0x8D98, kUnsignedShort}, {0x8D89, 0x8D98, kShort}, {0x8D71, 0x8D98, kUnsignedInt}, {0x8D83, 0x8D98, kInt},
      {kRgba8, kRgba, kUnsignedByte}, {0x8C43, kRgba, kUnsignedByte}, {0x8F97, kRgba, kByte}, {0x8057, kRgba, 0x8034}, {0x8056, kRgba, 0x8033}, {0x8059, kRgba, 0x8368}, {0x881A, kRgba, kHalfFloat}, {0x8814, kRgba, kFloat},
      {0x8D7C, 0x8D99, kUnsignedByte}, {0x8D8E, 0x8D99, kByte}, {0x906F, 0x8D99, 0x8368}, {0x8D76, 0x8D99, kUnsignedShort}, {0x8D88, 0x8D99, kShort}, {0x8D70, 0x8D99, kUnsignedInt}, {0x8D82, 0x8D99, kInt},
      {0x81A5, 0x1902, kUnsignedShort}, {0x81A6, 0x1902, kUnsignedInt}, {0x8CAC, 0x1902, kFloat}, {kDepth24Stencil8, kDepthStencil, 0x84FA}, {0x8CAD, kDepthStencil, 0x8DAD}};
  for (auto& f : list)
    if (f[0] == internal) {
      format = f[1];
      type = f[2];
      return true;
    }
  return false;
}

bool isOld(GLenum format) { return format == kLuminance || format == kLuminanceAlpha || format == kAlpha; }
GLenum channelsOf(GLenum old) { return old == kLuminanceAlpha ? kRg : kRed; }

// ---- arguments

template <typename T>
T as(const Arg& a) {
  if constexpr (std::is_pointer_v<T>) return reinterpret_cast<T>(static_cast<intptr_t>(a.number));
  else if constexpr (std::is_floating_point_v<T>) return static_cast<T>(a.number);
  else return static_cast<T>(static_cast<int64_t>(a.number));
}

// buffer, byte offset, bytes: as JS passes a typed array; a number instead of the buffer is an offset
Pointer bytesOf(const Arg* a) { return a->data ? a->data + as<size_t>(a[1]) : as<Pointer>(*a); }
bool isInside(const Arg* a) { return !a->data || (a[1].number >= 0 && a[2].number >= 0 && a[1].number + a[2].number <= static_cast<double>(a->size)); }

} // namespace

Context* Context::current = nullptr;

// ---- functions without anything special

template <auto F>
struct Direct;
template <typename R, typename... A, R(LUPINE_GLAPI* Api::*F)(A...)>
struct Direct<F> {
  static constexpr int arity = sizeof...(A);
  template <size_t... I>
  static double run(const Api& gl, const Arg* a, std::index_sequence<I...>) {
    if constexpr (std::is_void_v<R>) {
      (gl.*F)(as<A>(a[I])...);
      return 0;
    } else {
      return static_cast<double>((gl.*F)(as<A>(a[I])...));
    }
  }
  // a location of JS is one larger, 0 is null
  template <typename L, typename... B, size_t... I>
  static void runUniform(const Api& gl, void(LUPINE_GLAPI* Api::*)(L, B...), const Arg* a, std::index_sequence<I...>) {
    (gl.*F)(as<GLint>(a[0]) - 1, as<B>(a[I + 1])...);
  }
};

struct Functions {
  template <auto F>
  static double direct(void* self, const Arg* a) {
    Context* c = Context::enter(self);
    return c ? Direct<F>::run(c->gl, a, std::make_index_sequence<Direct<F>::arity>()) : 0;
  }
  template <auto F>
  static double uniform(void* self, const Arg* a) {
    if (Context* c = Context::enter(self)) Direct<F>::runUniform(c->gl, F, a, std::make_index_sequence<Direct<F>::arity - 1>());
    return 0;
  }
  // location, buffer, byte offset, bytes
  template <auto F, int N, typename T>
  static double uniformList(void* self, const Arg* a) {
    Context* c = Context::enter(self);
    if (!c || !a[1].data || !isInside(a + 1)) return 0;
    (c->gl.*F)(as<GLint>(a[0]) - 1, as<GLsizei>(a[3]) / (N * 4), static_cast<const T*>(bytesOf(a + 1)));
    return 0;
  }
  // location, transpose, buffer, byte offset, bytes
  template <auto F, int N>
  static double uniformMatrix(void* self, const Arg* a) {
    Context* c = Context::enter(self);
    if (!c || !a[2].data || !isInside(a + 2)) return 0;
    (c->gl.*F)(as<GLint>(a[0]) - 1, as<GLsizei>(a[4]) / (N * 4), as<GLboolean>(a[1]), static_cast<const GLfloat*>(bytesOf(a + 2)));
    return 0;
  }
  template <auto F>
  static double create(void* self, const Arg*) {
    Context* c = Context::enter(self);
    GLuint id = 0;
    if (c && c->gl.*F) (c->gl.*F)(1, &id);
    return id;
  }
  template <auto F>
  static double remove(void* self, const Arg* a) {
    Context* c = Context::enter(self);
    const GLuint id = as<GLuint>(a[0]);
    if (c && c->gl.*F) (c->gl.*F)(1, &id);
    return 0;
  }
  static const std::vector<JsEngine::Fast>& list();
};

#define DIRECT(js, name) {#js, Direct<&Api::name>::arity, Functions::direct<&Api::name>}
#define UNIFORM(js, name) {#js, Direct<&Api::name>::arity, Functions::uniform<&Api::name>}
#define UNIFORMS(js, name, n, type) {#js, 4, Functions::uniformList<&Api::name, n, type>}
#define MATRIX(js, name, n) {#js, 5, Functions::uniformMatrix<&Api::name, n>}
#define CREATE(js, name) {#js, 0, Functions::create<&Api::name>}
#define REMOVE(js, name) {#js, 1, Functions::remove<&Api::name>}
#define FN(js, arity, ...)                       \
  {#js, arity, [](void* self, const Arg* a) -> double { \
     Context* c = Context::enter(self);          \
     if (!c) return 0;                           \
     const Api& gl = c->gl;                      \
     __VA_ARGS__;                                \
     (void)a, (void)gl;                          \
     return 0;                                   \
   }}

// names and arguments must match src/gl.ts
const std::vector<JsEngine::Fast>& Functions::list() {
  static const std::vector<JsEngine::Fast> functions = {
      DIRECT(activeTexture, ActiveTexture), DIRECT(beginQuery, BeginQuery), DIRECT(beginTransformFeedback, BeginTransformFeedback),
      DIRECT(bindBuffer, BindBuffer), DIRECT(bindBufferBase, BindBufferBase), DIRECT(bindBufferRange, BindBufferRange), DIRECT(bindRenderbuffer, BindRenderbuffer), DIRECT(bindSampler, BindSampler),
      DIRECT(bindTexture, BindTexture), DIRECT(blendColor, BlendColor), DIRECT(blendEquation, BlendEquation), DIRECT(blendEquationSeparate, BlendEquationSeparate), DIRECT(blendFunc, BlendFunc),
      DIRECT(blendFuncSeparate, BlendFuncSeparate), DIRECT(checkFramebufferStatus, CheckFramebufferStatus), DIRECT(clearColor, ClearColor), DIRECT(clearStencil, ClearStencil),
      DIRECT(copyBufferSubData, CopyBufferSubData), DIRECT(createProgram, CreateProgram), DIRECT(createShader, CreateShader), DIRECT(cullFace, CullFace),
      DIRECT(depthFunc, DepthFunc), DIRECT(disableVertexAttribArray, DisableVertexAttribArray),
      DIRECT(enableVertexAttribArray, EnableVertexAttribArray), DIRECT(endQuery, EndQuery), DIRECT(endTransformFeedback, EndTransformFeedback), DIRECT(frontFace, FrontFace), DIRECT(generateMipmap, GenerateMipmap),
      DIRECT(isEnabled, IsEnabled), DIRECT(polygonOffset, PolygonOffset), DIRECT(sampleCoverage, SampleCoverage), DIRECT(samplerParameterf, SamplerParameterf),
      DIRECT(samplerParameteri, SamplerParameteri), DIRECT(scissor, Scissor), DIRECT(stencilFunc, StencilFunc), DIRECT(stencilFuncSeparate, StencilFuncSeparate), DIRECT(stencilOp, StencilOp),
      DIRECT(stencilOpSeparate, StencilOpSeparate), DIRECT(texParameterf, TexParameterf), DIRECT(texParameteri, TexParameteri), DIRECT(uniformBlockBinding, UniformBlockBinding), DIRECT(useProgram, UseProgram),
      DIRECT(validateProgram, ValidateProgram), DIRECT(vertexAttrib1f, VertexAttrib1f), DIRECT(vertexAttrib2f, VertexAttrib2f), DIRECT(vertexAttrib3f, VertexAttrib3f), DIRECT(vertexAttrib4f, VertexAttrib4f),
      DIRECT(vertexAttribI4i, VertexAttribI4i), DIRECT(vertexAttribI4ui, VertexAttribI4ui), DIRECT(vertexAttribDivisor, VertexAttribDivisor), DIRECT(vertexAttribIPointer, VertexAttribIPointer),
      DIRECT(vertexAttribPointer, VertexAttribPointer), DIRECT(viewport, Viewport),

      UNIFORM(uniform1f, Uniform1f), UNIFORM(uniform2f, Uniform2f), UNIFORM(uniform3f, Uniform3f), UNIFORM(uniform4f, Uniform4f), UNIFORM(uniform1i, Uniform1i), UNIFORM(uniform2i, Uniform2i),
      UNIFORM(uniform3i, Uniform3i), UNIFORM(uniform4i, Uniform4i), UNIFORM(uniform1ui, Uniform1ui), UNIFORM(uniform2ui, Uniform2ui), UNIFORM(uniform3ui, Uniform3ui), UNIFORM(uniform4ui, Uniform4ui),
      UNIFORMS(uniform1fv, Uniform1fv, 1, GLfloat), UNIFORMS(uniform2fv, Uniform2fv, 2, GLfloat), UNIFORMS(uniform3fv, Uniform3fv, 3, GLfloat), UNIFORMS(uniform4fv, Uniform4fv, 4, GLfloat),
      UNIFORMS(uniform1iv, Uniform1iv, 1, GLint), UNIFORMS(uniform2iv, Uniform2iv, 2, GLint), UNIFORMS(uniform3iv, Uniform3iv, 3, GLint), UNIFORMS(uniform4iv, Uniform4iv, 4, GLint),
      UNIFORMS(uniform1uiv, Uniform1uiv, 1, GLuint), UNIFORMS(uniform2uiv, Uniform2uiv, 2, GLuint), UNIFORMS(uniform3uiv, Uniform3uiv, 3, GLuint), UNIFORMS(uniform4uiv, Uniform4uiv, 4, GLuint),
      MATRIX(uniformMatrix2fv, UniformMatrix2fv, 4), MATRIX(uniformMatrix3fv, UniformMatrix3fv, 9), MATRIX(uniformMatrix4fv, UniformMatrix4fv, 16), MATRIX(uniformMatrix2x3fv, UniformMatrix2x3fv, 6),
      MATRIX(uniformMatrix3x2fv, UniformMatrix3x2fv, 6), MATRIX(uniformMatrix2x4fv, UniformMatrix2x4fv, 8), MATRIX(uniformMatrix4x2fv, UniformMatrix4x2fv, 8), MATRIX(uniformMatrix3x4fv, UniformMatrix3x4fv, 12),
      MATRIX(uniformMatrix4x3fv, UniformMatrix4x3fv, 12),

      CREATE(createBuffer, GenBuffers), CREATE(createFramebuffer, GenFramebuffers), CREATE(createQuery, GenQueries), CREATE(createRenderbuffer, GenRenderbuffers), CREATE(createSampler, GenSamplers),
      CREATE(createTexture, GenTextures), CREATE(createTransformFeedback, GenTransformFeedbacks), CREATE(createVertexArray, GenVertexArrays), REMOVE(deleteBuffer, DeleteBuffers), REMOVE(deleteQuery, DeleteQueries),
      REMOVE(deleteRenderbuffer, DeleteRenderbuffers), REMOVE(deleteSampler, DeleteSamplers), REMOVE(deleteTexture, DeleteTextures), REMOVE(deleteTransformFeedback, DeleteTransformFeedbacks),

      // ---- framebuffers: 0 is the default one

      FN(resize, 2, c->resize(as<int>(a[0]), as<int>(a[1]))),
      FN(bindFramebuffer, 2, {
        const GLenum target = as<GLenum>(a[0]);
        const GLuint id = as<GLuint>(a[1]);
        if (target != kReadFramebuffer) c->draw_ = id;
        if (target != kDrawFramebuffer) c->read_ = id;
        gl.BindFramebuffer(target, id ? id : c->framebuffer_);
      }),
      FN(deleteFramebuffer, 1, {
        const GLuint id = as<GLuint>(a[0]);
        if (c->draw_ == id) c->draw_ = 0;
        if (c->read_ == id) c->read_ = 0;
        gl.DeleteFramebuffers(1, &id);
        c->bindFramebuffers();
      }),
      FN(framebufferRenderbuffer, 4, {
        if (c->ownFramebuffer(as<GLenum>(a[0]))) return c->fail(kInvalidOperation), 0;
        gl.FramebufferRenderbuffer(as<GLenum>(a[0]), as<GLenum>(a[1]), as<GLenum>(a[2]), as<GLuint>(a[3]));
      }),
      FN(framebufferTexture2D, 5, {
        if (c->ownFramebuffer(as<GLenum>(a[0]))) return c->fail(kInvalidOperation), 0;
        gl.FramebufferTexture2D(as<GLenum>(a[0]), as<GLenum>(a[1]), as<GLenum>(a[2]), as<GLuint>(a[3]), as<GLint>(a[4]));
      }),
      FN(framebufferTextureLayer, 5, {
        if (c->ownFramebuffer(as<GLenum>(a[0]))) return c->fail(kInvalidOperation), 0;
        gl.FramebufferTextureLayer(as<GLenum>(a[0]), as<GLenum>(a[1]), as<GLuint>(a[2]), as<GLint>(a[3]), as<GLint>(a[4]));
      }),
      FN(getFramebufferAttachmentParameter, 3, {
        GLenum attachment = as<GLenum>(a[1]);
        if (c->ownFramebuffer(as<GLenum>(a[0]))) attachment = attachment == kDepth ? kDepthAttachment : attachment == kStencil ? kStencilAttachment : kColorAttachment0;
        GLint value = 0;
        gl.GetFramebufferAttachmentParameteriv(as<GLenum>(a[0]), attachment, as<GLenum>(a[2]), &value);
        return value;
      }),
      FN(readBuffer, 1, gl.ReadBuffer(c->read_ == 0 && as<GLenum>(a[0]) == kBack ? static_cast<GLenum>(kColorAttachment0) : as<GLenum>(a[0]))),
      FN(drawBuffers, 3, {
        if (!a[0].data || !isInside(a)) return 0;
        auto* from = static_cast<const GLenum*>(bytesOf(a));
        std::vector<GLenum> list(from, from + as<size_t>(a[2]) / 4);
        for (auto& b : list)
          if (c->draw_ == 0 && b == kBack) b = kColorAttachment0;
        gl.DrawBuffers(static_cast<GLsizei>(list.size()), list.data());
      }),
      // target, list of attachments, x, y, width, height (-1: all)
      FN(invalidateFramebuffer, 8, {
        if (!a[1].data || !isInside(a + 1) || !gl.InvalidateFramebuffer) return 0;
        auto* from = static_cast<const GLenum*>(bytesOf(a + 1));
        std::vector<GLenum> list;
        const bool own = c->ownFramebuffer(as<GLenum>(a[0]));
        for (size_t i = 0; i < as<size_t>(a[3]) / 4; i++) {
          if (own) list.push_back(from[i] == kDepth ? kDepthAttachment : from[i] == kStencil ? kStencilAttachment : kColorAttachment0);
          else if (from[i] != kDepthStencilAttachment) list.push_back(from[i]);
          else list.insert(list.end(), {kDepthAttachment, kStencilAttachment}); // iOS doesn't know both in one
        }
        const auto n = static_cast<GLsizei>(list.size());
        if (a[6].number < 0) gl.InvalidateFramebuffer(as<GLenum>(a[0]), n, list.data());
        else gl.InvalidateSubFramebuffer(as<GLenum>(a[0]), n, list.data(), as<GLint>(a[4]), as<GLint>(a[5]), as<GLsizei>(a[6]), as<GLsizei>(a[7]));
      }),
      FN(blitFramebuffer, 10, {
        if (c->paused) return 0;
        const bool resolve = c->read_ == 0 && c->multisampled() && as<GLbitfield>(a[8]) == kColorBufferBit;
        if (resolve) {
          const GLuint from = c->resolve();
          c->bindFramebuffers();
          gl.BindFramebuffer(kReadFramebuffer, from);
        }
        Direct<&Api::BlitFramebuffer>::run(gl, a, std::make_index_sequence<10>());
        if (resolve) c->bindFramebuffers();
        c->touch();
      }),
      FN(renderbufferStorage, 4, gl.RenderbufferStorage(as<GLenum>(a[0]), as<GLenum>(a[1]) == kDepthStencil ? static_cast<GLenum>(kDepth24Stencil8) : as<GLenum>(a[1]), as<GLsizei>(a[2]), as<GLsizei>(a[3]))),
      FN(renderbufferStorageMultisample, 5, gl.RenderbufferStorageMultisample(as<GLenum>(a[0]), as<GLsizei>(a[1]), as<GLenum>(a[2]) == kDepthStencil ? static_cast<GLenum>(kDepth24Stencil8) : as<GLenum>(a[2]), as<GLsizei>(a[3]), as<GLsizei>(a[4]))),
      FN(getRenderbufferParameter, 2, GLint v = 0; gl.GetRenderbufferParameteriv(as<GLenum>(a[0]), as<GLenum>(a[1]), &v); return v),
      // x, y, width, height, format, type, buffer (or offset), byte offset, bytes
      FN(readPixels, 9, {
        if (c->paused) return 0;
        const GLsizei w = as<GLsizei>(a[2]);
        const GLsizei h = as<GLsizei>(a[3]);
        const size_t pixel = pixelSize(as<GLenum>(a[4]), as<GLenum>(a[5]));
        const size_t align = static_cast<size_t>(c->packAlignment_);
        const size_t row = ((c->packRowLength_ ? static_cast<size_t>(c->packRowLength_) : static_cast<size_t>(std::max(0, w))) * pixel + align - 1) / align * align;
        const size_t skip = row * static_cast<size_t>(c->packSkipRows_) + pixel * static_cast<size_t>(c->packSkipPixels_);
        if (w < 0 || h < 0) return c->fail(kInvalidValue), 0;
        if (!w || !h) return 0;
        if (a[6].data && (!isInside(a + 6) || as<size_t>(a[8]) < skip + row * static_cast<size_t>(h - 1) + static_cast<size_t>(w) * pixel)) return c->fail(kInvalidOperation), 0;
        const bool resolve = c->read_ == 0 && c->multisampled();
        if (resolve) {
          const GLuint from = c->resolve();
          c->bindFramebuffers();
          gl.BindFramebuffer(kReadFramebuffer, from);
        }
        auto* to = static_cast<uint8_t*>(const_cast<void*>(bytesOf(a + 6)));
        gl.ReadPixels(as<GLint>(a[0]), as<GLint>(a[1]), w, h, as<GLenum>(a[4]), as<GLenum>(a[5]), to);
        if (resolve) c->bindFramebuffers();
        if (c->read_ == 0 && !c->options.alpha && a[6].data && pixel == 4)
          for (GLsizei y = 0; y < h; y++)
            for (GLsizei x = 0; x < w; x++) to[skip + row * static_cast<size_t>(y) + static_cast<size_t>(x) * 4 + 3] = 255;
      }),

      // ---- drawing

      FN(clear, 1, {
        if (c->paused) return 0;
        gl.Clear(as<GLbitfield>(a[0]));
        c->touch();
      }),
      FN(clearBufferfv, 5, if (!c->paused && a[2].data && isInside(a + 2) && a[4].number >= (as<GLenum>(a[0]) == kColor ? 16 : 4)) gl.ClearBufferfv(as<GLenum>(a[0]), as<GLint>(a[1]), static_cast<const GLfloat*>(bytesOf(a + 2))), c->touch()),
      FN(clearBufferiv, 5, if (!c->paused && a[2].data && isInside(a + 2) && a[4].number >= (as<GLenum>(a[0]) == kColor ? 16 : 4)) gl.ClearBufferiv(as<GLenum>(a[0]), as<GLint>(a[1]), static_cast<const GLint*>(bytesOf(a + 2))), c->touch()),
      FN(clearBufferuiv, 5, if (!c->paused && a[2].data && isInside(a + 2) && a[4].number >= 16) gl.ClearBufferuiv(as<GLenum>(a[0]), as<GLint>(a[1]), static_cast<const GLuint*>(bytesOf(a + 2))), c->touch()),
      FN(clearBufferfi, 4, if (!c->paused) gl.ClearBufferfi(as<GLenum>(a[0]), as<GLint>(a[1]), as<GLfloat>(a[2]), as<GLint>(a[3])), c->touch()),
      FN(drawArrays, 3, {
        if (c->paused) return 0;
        c->restartIndex(kUnsignedInt);
        gl.DrawArrays(as<GLenum>(a[0]), as<GLint>(a[1]), as<GLsizei>(a[2]));
        c->touch();
      }),
      FN(drawArraysInstanced, 4, {
        if (c->paused) return 0;
        c->restartIndex(kUnsignedInt);
        gl.DrawArraysInstanced(as<GLenum>(a[0]), as<GLint>(a[1]), as<GLsizei>(a[2]), as<GLsizei>(a[3]));
        c->touch();
      }),
      FN(drawElements, 4, {
        if (c->paused) return 0;
        c->restartIndex(as<GLenum>(a[2]));
        gl.DrawElements(as<GLenum>(a[0]), as<GLsizei>(a[1]), as<GLenum>(a[2]), as<Pointer>(a[3]));
        c->touch();
      }),
      FN(drawElementsInstanced, 5, {
        if (c->paused) return 0;
        c->restartIndex(as<GLenum>(a[2]));
        gl.DrawElementsInstanced(as<GLenum>(a[0]), as<GLsizei>(a[1]), as<GLenum>(a[2]), as<Pointer>(a[3]), as<GLsizei>(a[4]));
        c->touch();
      }),
      FN(drawRangeElements, 6, {
        if (c->paused) return 0;
        c->restartIndex(as<GLenum>(a[4]));
        gl.DrawRangeElements(as<GLenum>(a[0]), as<GLuint>(a[1]), as<GLuint>(a[2]), as<GLsizei>(a[3]), as<GLenum>(a[4]), as<Pointer>(a[5]));
        c->touch();
      }),
      FN(finish, 0, if (!c->paused) gl.Finish()),
      FN(flush, 0, if (!c->paused) gl.Flush()),

      // ---- state

      FN(enable, 1, {
        if (as<GLenum>(a[0]) == kScissorTest) c->scissor_ = true;
        gl.Enable(as<GLenum>(a[0]));
      }),
      FN(disable, 1, {
        if (as<GLenum>(a[0]) == kScissorTest) c->scissor_ = false;
        gl.Disable(as<GLenum>(a[0]));
      }),
      FN(colorMask, 4, {
        for (int i = 0; i < 4; i++) c->colorMask_[i] = a[i].number != 0;
        gl.ColorMask(c->colorMask_[0], c->colorMask_[1], c->colorMask_[2], c->colorMask_[3]);
      }),
      FN(depthMask, 1, gl.DepthMask(c->depthMask_ = a[0].number != 0)),
      FN(stencilMask, 1, gl.StencilMask(c->stencilMask_[0] = c->stencilMask_[1] = as<GLuint>(a[0]))),
      FN(stencilMaskSeparate, 2, {
        if (as<GLenum>(a[0]) != kBack) c->stencilMask_[0] = as<GLuint>(a[1]);
        if (as<GLenum>(a[0]) != 0x0404) c->stencilMask_[1] = as<GLuint>(a[1]);
        gl.StencilMaskSeparate(as<GLenum>(a[0]), as<GLuint>(a[1]));
      }),
      FN(clearDepth, 1, if (gl.ClearDepthf) gl.ClearDepthf(as<GLfloat>(a[0])); else gl.ClearDepth(a[0].number)),
      FN(depthRange, 2, if (gl.DepthRangef) gl.DepthRangef(as<GLfloat>(a[0]), as<GLfloat>(a[1])); else gl.DepthRange(a[0].number, a[1].number)),
      // no wide lines in a core profile
      FN(lineWidth, 1, if (c->options.es) gl.LineWidth(as<GLfloat>(a[0]))),
      FN(hint, 2, if (c->options.es || as<GLenum>(a[0]) != 0x8192) gl.Hint(as<GLenum>(a[0]), as<GLenum>(a[1]))),
      FN(pixelStorei, 2, {
        const GLenum name = as<GLenum>(a[0]);
        const GLint value = as<GLint>(a[1]);
        switch (name) {
          case 0x9240: return c->flipY_ = value != 0, 0;
          case 0x9241: return c->premultiply_ = value != 0, 0;
          case 0x9243: return 0; // color space
          case kUnpackAlignment: c->unpack_.alignment = value; break;
          case kUnpackRowLength: c->unpack_.rowLength = value; break;
          case kUnpackSkipRows: c->unpack_.skipRows = value; break;
          case kUnpackSkipPixels: c->unpack_.skipPixels = value; break;
          case kUnpackImageHeight: c->unpack_.imageHeight = value; break;
          case kUnpackSkipImages: c->unpack_.skipImages = value; break;
          case kPackAlignment: c->packAlignment_ = value; break;
          case kPackRowLength: c->packRowLength_ = value; break;
          case kPackSkipRows: c->packSkipRows_ = value; break;
          case kPackSkipPixels: c->packSkipPixels_ = value; break;
        }
        gl.PixelStorei(name, value);
      }),
      FN(bindVertexArray, 1, {
        c->boundVertexArray_ = as<GLuint>(a[0]);
        gl.BindVertexArray(c->boundVertexArray_ ? c->boundVertexArray_ : c->vertexArray_);
      }),
      FN(deleteVertexArray, 1, {
        const GLuint id = as<GLuint>(a[0]);
        gl.DeleteVertexArrays(1, &id);
        if (c->boundVertexArray_ == id) gl.BindVertexArray(c->vertexArray_), c->boundVertexArray_ = 0;
      }),
      FN(bindTransformFeedback, 2, if (gl.BindTransformFeedback) gl.BindTransformFeedback(as<GLenum>(a[0]), as<GLuint>(a[1]))),
      FN(pauseTransformFeedback, 0, if (gl.PauseTransformFeedback) gl.PauseTransformFeedback()),
      FN(resumeTransformFeedback, 0, if (gl.ResumeTransformFeedback) gl.ResumeTransformFeedback()),

      // ---- buffers

      // target, usage, buffer or null, byte offset, bytes
      FN(bufferData, 5, {
        if (!isInside(a + 2)) return c->fail(kInvalidValue), 0;
        std::vector<uint8_t> zeros(a[2].data ? 0 : as<size_t>(a[4]));
        gl.BufferData(as<GLenum>(a[0]), as<GLsizeiptr>(a[4]), a[2].data ? bytesOf(a + 2) : zeros.data(), as<GLenum>(a[1]));
      }),
      // target, offset, buffer, byte offset, bytes
      FN(bufferSubData, 5, if (a[2].data && isInside(a + 2)) gl.BufferSubData(as<GLenum>(a[0]), as<GLintptr>(a[1]), as<GLsizeiptr>(a[4]), bytesOf(a + 2))),
      FN(getBufferSubData, 5, {
        if (!a[2].data || !isInside(a + 2)) return c->fail(kInvalidValue), 0;
        if (a[4].number <= 0) return 0;
        void* from = gl.MapBufferRange(as<GLenum>(a[0]), as<GLintptr>(a[1]), as<GLsizeiptr>(a[4]), 1);
        if (!from) return 0;
        std::memcpy(const_cast<void*>(bytesOf(a + 2)), from, as<size_t>(a[4]));
        gl.UnmapBuffer(as<GLenum>(a[0]));
      }),
      FN(getBufferParameter, 2, GLint v = 0; gl.GetBufferParameteriv(as<GLenum>(a[0]), as<GLenum>(a[1]), &v); return v),

      // ---- textures

      // target, level, internal format, width, height, border, format, type, buffer (or offset), byte offset, bytes
      FN(texImage2D, 11, c->upload(false, false, as<GLenum>(a[0]), as<GLint>(a[1]), as<GLint>(a[2]), 0, 0, as<GLsizei>(a[3]), as<GLsizei>(a[4]), as<GLenum>(a[6]), as<GLenum>(a[7]), a + 8)),
      // target, level, x, y, width, height, format, type, buffer (or offset), byte offset, bytes
      FN(texSubImage2D, 11, c->upload(true, false, as<GLenum>(a[0]), as<GLint>(a[1]), 0, as<GLint>(a[2]), as<GLint>(a[3]), as<GLsizei>(a[4]), as<GLsizei>(a[5]), as<GLenum>(a[6]), as<GLenum>(a[7]), a + 8)),
      // a picture (RGBA): target, level, internal format (0: a part), x, y, width, height, format, type, buffer, byte offset, bytes
      FN(texPicture, 12, c->upload(a[2].number == 0, true, as<GLenum>(a[0]), as<GLint>(a[1]), as<GLint>(a[2]), as<GLint>(a[3]), as<GLint>(a[4]), as<GLsizei>(a[5]), as<GLsizei>(a[6]), as<GLenum>(a[7]), as<GLenum>(a[8]), a + 9)),
      FN(texImage3D, 12, if (!c->enough(as<GLenum>(a[7]), as<GLenum>(a[8]), a + 3, a + 9)) return c->fail(kInvalidOperation), 0; gl.TexImage3D(as<GLenum>(a[0]), as<GLint>(a[1]), as<GLint>(a[2]), as<GLsizei>(a[3]), as<GLsizei>(a[4]), as<GLsizei>(a[5]), 0, as<GLenum>(a[7]), as<GLenum>(a[8]), bytesOf(a + 9))),
      FN(texSubImage3D, 13, if (!c->enough(as<GLenum>(a[8]), as<GLenum>(a[9]), a + 5, a + 10)) return c->fail(kInvalidOperation), 0; gl.TexSubImage3D(as<GLenum>(a[0]), as<GLint>(a[1]), as<GLint>(a[2]), as<GLint>(a[3]), as<GLint>(a[4]), as<GLsizei>(a[5]), as<GLsizei>(a[6]), as<GLsizei>(a[7]), as<GLenum>(a[8]), as<GLenum>(a[9]), bytesOf(a + 10))),
      FN(compressedTexImage2D, 9, if (isInside(a + 6)) gl.CompressedTexImage2D(as<GLenum>(a[0]), as<GLint>(a[1]), as<GLenum>(a[2]), as<GLsizei>(a[3]), as<GLsizei>(a[4]), 0, as<GLsizei>(a[8]), bytesOf(a + 6))),
      FN(compressedTexSubImage2D, 10, if (isInside(a + 7)) gl.CompressedTexSubImage2D(as<GLenum>(a[0]), as<GLint>(a[1]), as<GLint>(a[2]), as<GLint>(a[3]), as<GLsizei>(a[4]), as<GLsizei>(a[5]), as<GLenum>(a[6]), as<GLsizei>(a[9]), bytesOf(a + 7))),
      FN(compressedTexImage3D, 10, if (isInside(a + 7)) gl.CompressedTexImage3D(as<GLenum>(a[0]), as<GLint>(a[1]), as<GLenum>(a[2]), as<GLsizei>(a[3]), as<GLsizei>(a[4]), as<GLsizei>(a[5]), 0, as<GLsizei>(a[9]), bytesOf(a + 7))),
      FN(compressedTexSubImage3D, 12, if (isInside(a + 9)) gl.CompressedTexSubImage3D(as<GLenum>(a[0]), as<GLint>(a[1]), as<GLint>(a[2]), as<GLint>(a[3]), as<GLint>(a[4]), as<GLsizei>(a[5]), as<GLsizei>(a[6]), as<GLsizei>(a[7]), as<GLenum>(a[8]), as<GLsizei>(a[11]), bytesOf(a + 9))),
      FN(texStorage2D, 5, c->storage(as<GLenum>(a[0]), as<GLsizei>(a[1]), as<GLenum>(a[2]), as<GLsizei>(a[3]), as<GLsizei>(a[4]), 0)),
      FN(texStorage3D, 6, c->storage(as<GLenum>(a[0]), as<GLsizei>(a[1]), as<GLenum>(a[2]), as<GLsizei>(a[3]), as<GLsizei>(a[4]), as<GLsizei>(a[5]))),
      FN(copyTexImage2D, 8, {
        const bool resolve = c->read_ == 0 && c->multisampled();
        if (resolve) gl.BindFramebuffer(kReadFramebuffer, c->resolve());
        Direct<&Api::CopyTexImage2D>::run(gl, a, std::make_index_sequence<8>());
        if (resolve) c->bindFramebuffers();
      }),
      FN(copyTexSubImage2D, 8, {
        const bool resolve = c->read_ == 0 && c->multisampled();
        if (resolve) gl.BindFramebuffer(kReadFramebuffer, c->resolve());
        Direct<&Api::CopyTexSubImage2D>::run(gl, a, std::make_index_sequence<8>());
        if (resolve) c->bindFramebuffers();
      }),
      FN(copyTexSubImage3D, 9, {
        const bool resolve = c->read_ == 0 && c->multisampled();
        if (resolve) gl.BindFramebuffer(kReadFramebuffer, c->resolve());
        Direct<&Api::CopyTexSubImage3D>::run(gl, a, std::make_index_sequence<9>());
        if (resolve) c->bindFramebuffers();
      }),
      FN(getTexParameter, 2, GLfloat v = 0; gl.GetTexParameterfv(as<GLenum>(a[0]), as<GLenum>(a[1]), &v); return v),
      FN(getSamplerParameter, 2, GLfloat v = 0; gl.GetSamplerParameterfv(as<GLuint>(a[0]), as<GLenum>(a[1]), &v); return v),

      // ---- queries

      FN(getError, 0, const GLenum e = c->error_; c->error_ = 0; return e ? e : gl.GetError()),
      FN(getInteger, 1, {
        double known;
        if (c->number(as<GLenum>(a[0]), known)) return known;
        GLint v = 0;
        gl.GetIntegerv(as<GLenum>(a[0]), &v);
        return v;
      }),
      FN(getInteger64, 1, GLint64 v = 0; gl.GetInteger64v(as<GLenum>(a[0]), &v); return static_cast<double>(v)),
      FN(getFloat, 1, GLfloat v = 0; gl.GetFloatv(as<GLenum>(a[0]), &v); return v),
      FN(getBoolean, 1, {
        if (as<GLenum>(a[0]) == 0x9240) return c->flipY_;
        if (as<GLenum>(a[0]) == 0x9241) return c->premultiply_;
        GLboolean v = 0;
        gl.GetBooleanv(as<GLenum>(a[0]), &v);
        return v;
      }),
      // name, buffer of 16 bytes
      FN(getIntegers, 2, if (a[1].size >= 16) gl.GetIntegerv(as<GLenum>(a[0]), reinterpret_cast<GLint*>(a[1].data))),
      FN(getFloats, 2, if (a[1].size >= 16) gl.GetFloatv(!c->options.es && as<GLenum>(a[0]) == 0x846D ? 0x0B12 : as<GLenum>(a[0]), reinterpret_cast<GLfloat*>(a[1].data))),
      FN(getIndexed, 2, GLint v = 0; gl.GetIntegeri_v(as<GLenum>(a[0]), as<GLuint>(a[1]), &v); return v),
      FN(getPrecision, 3, {
        if (a[2].size < 12) return 0;
        auto* out = reinterpret_cast<GLint*>(a[2].data);
        const bool isFloat = as<GLenum>(a[1]) <= 0x8DF2;
        out[0] = isFloat ? 127 : 31;
        out[1] = isFloat ? 127 : 30;
        out[2] = isFloat ? 23 : 0;
        if (c->options.es) gl.GetShaderPrecisionFormat(as<GLenum>(a[0]), as<GLenum>(a[1]), out, out + 2);
      }),
      // the samples that a format supports, into a buffer; how many
      FN(getSamples, 3, {
        auto* out = reinterpret_cast<GLint*>(a[2].data);
        const auto room = static_cast<GLsizei>(a[2].size / 4);
        if (gl.GetInternalformativ) {
          GLint n = 0;
          gl.GetInternalformativ(as<GLenum>(a[0]), as<GLenum>(a[1]), 0x9380, 1, &n);
          gl.GetInternalformativ(as<GLenum>(a[0]), as<GLenum>(a[1]), 0x80A9, std::min(n, room), out);
          return std::min(n, room);
        }
        GLint most = 0;
        GLsizei n = 0;
        gl.GetIntegerv(kMaxSamples, &most);
        for (GLint s = most; s > 1 && n < room; s /= 2) out[n++] = s;
        return n;
      }),
      FN(attachShader, 2, {
        gl.AttachShader(as<GLuint>(a[0]), as<GLuint>(a[1]));
        auto it = c->shaders_.find(as<GLuint>(a[1]));
        if (it != c->shaders_.end()) c->programs_[as<GLuint>(a[0])].shaders.push_back(it->second);
      }),
      FN(detachShader, 2, {
        gl.DetachShader(as<GLuint>(a[0]), as<GLuint>(a[1]));
        auto& list = c->programs_[as<GLuint>(a[0])].shaders;
        list.erase(std::remove_if(list.begin(), list.end(), [&](auto& s) { return s->id == as<GLuint>(a[1]); }), list.end());
      }),
      FN(compileShader, 1, c->compile(as<GLuint>(a[0]))),
      FN(deleteShader, 1, gl.DeleteShader(as<GLuint>(a[0])); c->shaders_.erase(as<GLuint>(a[0]))),
      FN(linkProgram, 1, c->link(as<GLuint>(a[0]))),
      FN(deleteProgram, 1, {
        // the end of a scene that was only drawn a few times
        for (size_t i = c->saves_.size(); i-- > 0;)
          if (c->saves_[i].program == as<GLuint>(a[0])) c->save(i);
        gl.DeleteProgram(as<GLuint>(a[0]));
        c->programs_.erase(as<GLuint>(a[0]));
      }),
      FN(getShaderParameter, 2, {
        if (as<GLenum>(a[1]) == 0x8B81) { // COMPILE_STATUS
          auto* s = c->shaderOf(as<GLuint>(a[0]));
          if (s && c->isFine(*s)) return 1;
          if (s) c->compileNow(*s);
        }
        GLint v = 0;
        gl.GetShaderiv(as<GLuint>(a[0]), as<GLenum>(a[1]), &v);
        return v;
      }),
      FN(getProgramParameter, 2, GLint v = 0; gl.GetProgramiv(as<GLuint>(a[0]), as<GLenum>(a[1]), &v); return v),
      FN(getQueryParameter, 2, GLuint v = 0; gl.GetQueryObjectuiv(as<GLuint>(a[0]), as<GLenum>(a[1]), &v); return v),
      FN(getActiveUniform, 3, const GLuint i = as<GLuint>(a[1]); GLint v = 0; gl.GetActiveUniformsiv(as<GLuint>(a[0]), 1, &i, as<GLenum>(a[2]), &v); return v),
      FN(getActiveUniformBlock, 3, GLint v = 0; gl.GetActiveUniformBlockiv(as<GLuint>(a[0]), as<GLuint>(a[1]), as<GLenum>(a[2]), &v); return v),
      // program, block, buffer
      FN(getBlockUniforms, 3, if (a[2].data) gl.GetActiveUniformBlockiv(as<GLuint>(a[0]), as<GLuint>(a[1]), 0x8A43, reinterpret_cast<GLint*>(a[2].data))),
      // program, location, kind (0 float, 1 int, 2 unsigned), buffer of 64 bytes
      FN(getUniform, 4, {
        if (a[3].size < 64) return 0;
        const GLint at = as<GLint>(a[1]) - 1;
        if (a[2].number == 0) gl.GetUniformfv(as<GLuint>(a[0]), at, reinterpret_cast<GLfloat*>(a[3].data));
        else if (a[2].number == 1) gl.GetUniformiv(as<GLuint>(a[0]), at, reinterpret_cast<GLint*>(a[3].data));
        else gl.GetUniformuiv(as<GLuint>(a[0]), at, reinterpret_cast<GLuint*>(a[3].data));
      }),
      FN(getVertexAttrib, 2, GLint v = 0; gl.GetVertexAttribiv(as<GLuint>(a[0]), as<GLenum>(a[1]), &v); return v),
      FN(getCurrentAttrib, 2, if (a[1].size >= 16) gl.GetVertexAttribfv(as<GLuint>(a[0]), 0x8626, reinterpret_cast<GLfloat*>(a[1].data))),
      FN(getVertexAttribOffset, 2, void* p = nullptr; gl.GetVertexAttribPointerv(as<GLuint>(a[0]), as<GLenum>(a[1]), &p); return static_cast<double>(reinterpret_cast<intptr_t>(p))),
      FN(fenceSync, 2, {
        c->syncs_[c->nextSync_] = gl.FenceSync(as<GLenum>(a[0]), as<GLbitfield>(a[1]));
        return c->nextSync_++;
      }),
      FN(deleteSync, 1, {
        auto it = c->syncs_.find(as<int>(a[0]));
        if (it == c->syncs_.end()) return 0;
        gl.DeleteSync(it->second);
        c->syncs_.erase(it);
      }),
      FN(clientWaitSync, 3, auto it = c->syncs_.find(as<int>(a[0])); return it == c->syncs_.end() ? 0 : gl.ClientWaitSync(it->second, as<GLbitfield>(a[1]), as<GLuint64>(a[2]))),
      FN(waitSync, 1, auto it = c->syncs_.find(as<int>(a[0])); if (it != c->syncs_.end()) gl.WaitSync(it->second, 0, ~GLuint64(0))),
      FN(getSyncParameter, 2, {
        GLint v = 0;
        auto it = c->syncs_.find(as<int>(a[0]));
        if (it != c->syncs_.end()) gl.GetSynciv(it->second, as<GLenum>(a[1]), 1, nullptr, &v);
        return v;
      }),
  };
  return functions;
}

// ---- context

Context::Context(std::unique_ptr<Surface> surface, const Options& o) : id(nextContext++), options(o), surface_(std::move(surface)) {}

std::shared_ptr<Context> Context::open(std::unique_ptr<Surface> surface, const Options& options) {
  std::shared_ptr<Context> c(new Context(std::move(surface), options));
  Api& gl = c->gl;
  if (!c->use()) throw std::runtime_error("OpenGL is not available");
#define X(result, name, arguments) gl.name = reinterpret_cast<result(LUPINE_GLAPI*) arguments>(c->surface_->find("gl" #name));
  LUPINE_GL(X)
  LUPINE_GL_OPTIONAL(X)
#undef X
#define X(result, name, arguments) \
  if (!gl.name) throw std::runtime_error("OpenGL is too old: no gl" #name);
  LUPINE_GL(X)
#undef X
  GLint samples = 0;
  gl.GetIntegerv(kMaxSamples, &samples);
  c->samples_ = options.antialias && samples > 1 ? std::min(samples, 4) : 0;
  // a core profile has no default one; with an own one nothing can be read from the memory of the app
  gl.GenVertexArrays(1, &c->vertexArray_);
  gl.BindVertexArray(c->vertexArray_);
  if (options.es) {
    gl.Enable(kPrimitiveRestartFixedIndex);
  } else {
    for (GLenum always : {kFramebufferSrgb, kProgramPointSize, kTextureCubeMapSeamless, kPrimitiveRestart}) gl.Enable(always);
    c->restartIndex(kUnsignedInt);
  }
  // Phones (tiled GPUs): the samples stay in the GPU and are resolved there. Otherwise they are in the memory, four
  // times the picture, and copied each frame, which is too much for small GPUs with large screens.
  if (options.es && c->samples_ && gl.FramebufferTexture2DMultisampleEXT && gl.RenderbufferStorageMultisampleEXT && gl.TexStorage2D) {
    GLint n = 0;
    gl.GetIntegerv(0x821D, &n); // NUM_EXTENSIONS
    for (GLint i = 0; i < n && !c->tiled_; i++) {
      const auto* name = reinterpret_cast<const char*>(gl.GetStringi(kExtensions, static_cast<GLuint>(i)));
      c->tiled_ = name && std::string(name) == "GL_EXT_multisampled_render_to_texture";
    }
  }
  GLint formats = 0;
  if (gl.GetProgramBinary && gl.ProgramBinary && gl.ProgramParameteri) gl.GetIntegerv(0x87FE, &formats); // NUM_PROGRAM_BINARY_FORMATS
  if (formats > 0)
    for (GLenum name : {0x1F00u, 0x1F01u, 0x1F02u}) { // vendor, renderer, version
      const GLubyte* s = gl.GetString(name);
      c->driver_ += (s ? reinterpret_cast<const char*>(s) : "?") + std::string("\n");
    }
  gl.GetError(); // a driver that doesn't know the question
  gl.GenFramebuffers(1, &c->framebuffer_);
  if (!c->tiled_) gl.GenRenderbuffers(1, &c->color_); // a texture otherwise, made by resize
  gl.GenRenderbuffers(1, &c->depth_);
  gl.BindFramebuffer(kFramebuffer, c->framebuffer_);
  for (GLuint buffer : {c->color_, c->depth_}) {
    if (!buffer) continue;
    gl.BindRenderbuffer(kRenderbuffer, buffer);
    gl.FramebufferRenderbuffer(kFramebuffer, buffer == c->color_ ? kColorAttachment0 : kDepthStencilAttachment, kRenderbuffer, buffer);
  }
  gl.BindRenderbuffer(kRenderbuffer, 0);
  c->resize(1, 1);
  if (gl.CheckFramebufferStatus(kFramebuffer) != kFramebufferComplete) throw std::runtime_error("OpenGL: no framebuffer");
  contexts[c->id] = c.get();
  return c;
}

void Context::close() {
  if (!surface_) return;
  if (!saves_.empty() && use())
    while (!saves_.empty()) save();
  contexts.erase(id);
  // its objects go with it
  surface_.reset();
  if (current == this) current = nullptr;
}

bool Context::use() {
  if (!surface_ || !surface_->makeCurrent()) return false;
  current = this;
  return true;
}

void Context::resize(int width, int height) {
  GLint bound = 0, most = 0;
  gl.GetIntegerv(kRenderbufferBinding, &bound);
  gl.GetIntegerv(kMaxRenderbufferSize, &most);
  width = std::clamp(width, 1, most);
  height = std::clamp(height, 1, most);
  if (width == width_ && height == height_) return clear();
  width_ = width;
  height_ = height;
  if (tiled_) {
    // a new texture of the new size; storage of its own, so that the unpack state of the app doesn't matter
    GLint texture = 0;
    gl.GetIntegerv(kTextureBinding2D, &texture);
    if (color_) gl.DeleteTextures(1, &color_);
    gl.GenTextures(1, &color_);
    gl.BindTexture(kTexture2D, color_);
    gl.TexStorage2D(kTexture2D, 1, kRgba8, width_, height_);
    gl.BindTexture(kTexture2D, static_cast<GLuint>(texture));
    gl.BindFramebuffer(kFramebuffer, framebuffer_);
    gl.FramebufferTexture2DMultisampleEXT(kFramebuffer, kColorAttachment0, kTexture2D, color_, 0, samples_);
    gl.BindRenderbuffer(kRenderbuffer, depth_);
    gl.RenderbufferStorageMultisampleEXT(kRenderbuffer, samples_, kDepth24Stencil8, width_, height_);
    gl.FramebufferRenderbuffer(kFramebuffer, kDepthStencilAttachment, kRenderbuffer, depth_);
  } else {
    gl.BindRenderbuffer(kRenderbuffer, color_);
    gl.RenderbufferStorageMultisample(kRenderbuffer, samples_, kRgba8, width_, height_);
    gl.BindRenderbuffer(kRenderbuffer, depth_);
    gl.RenderbufferStorageMultisample(kRenderbuffer, samples_, kDepth24Stencil8, width_, height_);
  }
  if (resolvedColor_) {
    gl.BindRenderbuffer(kRenderbuffer, resolvedColor_);
    gl.RenderbufferStorage(kRenderbuffer, kRgba8, width_, height_);
  }
  gl.BindRenderbuffer(kRenderbuffer, static_cast<GLuint>(bound));
  clear();
}

// The default framebuffer is empty again.
void Context::clear() {
  const GLfloat color[4] = {0, 0, 0, options.alpha ? 0.f : 1.f};
  gl.BindFramebuffer(kDrawFramebuffer, framebuffer_);
  if (scissor_) gl.Disable(kScissorTest);
  gl.ColorMask(1, 1, 1, 1);
  gl.DepthMask(1);
  gl.StencilMask(~0u);
  gl.ClearBufferfv(kColor, 0, color);
  gl.ClearBufferfi(kDepthStencil, 0, 1, 0);
  gl.ColorMask(colorMask_[0], colorMask_[1], colorMask_[2], colorMask_[3]);
  gl.DepthMask(depthMask_);
  gl.StencilMaskSeparate(0x0404, stencilMask_[0]);
  gl.StencilMaskSeparate(kBack, stencilMask_[1]);
  if (scissor_) gl.Enable(kScissorTest);
  bindFramebuffers();
}

void Context::bindFramebuffers() {
  gl.BindFramebuffer(kDrawFramebuffer, draw_ ? draw_ : framebuffer_);
  gl.BindFramebuffer(kReadFramebuffer, read_ ? read_ : framebuffer_);
}

// A framebuffer with the picture without samples. The caller binds the framebuffers again.
GLuint Context::resolve() {
  if (!resolved_) {
    GLint bound = 0;
    gl.GetIntegerv(kRenderbufferBinding, &bound);
    gl.GenFramebuffers(1, &resolved_);
    gl.GenRenderbuffers(1, &resolvedColor_);
    gl.BindRenderbuffer(kRenderbuffer, resolvedColor_);
    gl.RenderbufferStorage(kRenderbuffer, kRgba8, width_, height_);
    gl.BindFramebuffer(kDrawFramebuffer, resolved_);
    gl.FramebufferRenderbuffer(kDrawFramebuffer, kColorAttachment0, kRenderbuffer, resolvedColor_);
    gl.BindRenderbuffer(kRenderbuffer, static_cast<GLuint>(bound));
  }
  if (scissor_) gl.Disable(kScissorTest);
  gl.BindFramebuffer(kReadFramebuffer, framebuffer_);
  gl.BindFramebuffer(kDrawFramebuffer, resolved_);
  gl.BlitFramebuffer(0, 0, width_, height_, 0, 0, width_, height_, kColorBufferBit, kNearest);
  if (scissor_) gl.Enable(kScissorTest);
  return resolved_;
}

void Context::copyTo(GLuint target, int width, int height, bool flip) {
  const bool same = width == width_ && height == height_;
  if (options.es && gl.InvalidateFramebuffer) {
    // the picture is complete and the framebuffer is cleared afterwards: phones then don't write depth and stencil
    // to the memory
    const GLenum unused[] = {kDepthAttachment, kStencilAttachment};
    gl.BindFramebuffer(kDrawFramebuffer, framebuffer_);
    gl.InvalidateFramebuffer(kDrawFramebuffer, 2, unused);
  }
  const GLuint source = multisampled() && (flip || !same) ? resolve() : framebuffer_;
  if (scissor_) gl.Disable(kScissorTest);
  gl.BindFramebuffer(kReadFramebuffer, source);
  gl.BindFramebuffer(kDrawFramebuffer, target);
  gl.BlitFramebuffer(0, 0, width_, height_, 0, flip ? height : 0, width, flip ? 0 : height, kColorBufferBit, same ? kNearest : kLinear);
#ifdef __APPLE__
  constexpr bool opaqueLayer = false; // see apple/gl_view.mm
#else
  const bool opaqueLayer = options.es;
#endif
  if (!options.alpha && !opaqueLayer) {
    // nothing behind it is to be seen
    const GLfloat opaque[4] = {0, 0, 0, 1};
    gl.ColorMask(0, 0, 0, 1);
    gl.ClearBufferfv(kColor, 0, opaque);
    gl.ColorMask(colorMask_[0], colorMask_[1], colorMask_[2], colorMask_[3]);
  }
  if (scissor_) gl.Enable(kScissorTest);
}

void Context::present() {
  if (!dirty_ || paused || !use()) return;
  // not in the first pictures of a page, which take long enough, and one at a time
  if (!saves_.empty() && --saveIn_ <= 0) save();
  const bool done = surface_->present(*this);
  if (done) {
    dirty_ = false;
    clear();
  } else {
    bindFramebuffers();
  }
}

// ---- programs

void Context::source(GLuint id, const std::string& text) {
  auto& s = shaders_[id];
  if (!s) s = std::make_shared<Shader>();
  s->id = id;
  // what was asked for before was meant for the old text
  compileNow(*s);
  GLint type = 0;
  gl.GetShaderiv(id, 0x8B4F, &type);
  s->source = options.es ? text : toDesktop(text, type == static_cast<GLint>(kVertexShader));
  s->fine = false;
  const char* p = s->source.c_str();
  gl.ShaderSource(id, 1, &p, nullptr);
}

void Context::compile(GLuint id) {
  Shader* s = shaderOf(id);
  if (s && !driver_.empty()) s->waits = true;
  else gl.CompileShader(id);
}

void Context::compileNow(Shader& s) {
  if (!s.waits) return;
  s.waits = false;
  gl.CompileShader(s.id);
}

bool Context::isFine(Shader& s) {
  if (!s.waits) return false;
  if (!s.fine) s.fine = ProgramCache::find(ProgramCache::keyOf({driver_, s.source})) != nullptr;
  return s.fine;
}

void Context::link(GLuint id) {
  Program& p = programs_[id];
  saves_.erase(std::remove_if(saves_.begin(), saves_.end(), [&](auto& s) { return s.program == id; }), saves_.end());
  std::string key;
  // drivers of phones are known to forget the varyings of a transform feedback
  if (!driver_.empty() && !p.varyings && p.shaders.size() == 2) {
    std::vector<std::string> parts = {driver_};
    for (auto& s : p.shaders) parts.push_back(s->source);
    std::sort(parts.begin() + 1, parts.end());
    parts.insert(parts.end(), p.places.begin(), p.places.end());
    key = ProgramCache::keyOf(parts);
    if (auto known = ProgramCache::find(key)) {
      fail(gl.GetError());
      gl.ProgramBinary(id, known->format, known->bytes.data(), static_cast<GLsizei>(known->bytes.size()));
      GLint ok = 0;
      gl.GetProgramiv(id, 0x8B82, &ok); // LINK_STATUS
      gl.GetError();
      if (ok) {
        for (auto& s : p.shaders) s->fine = true;
        return;
      }
      ProgramCache::forget(key);
    }
  }
  for (auto& s : p.shaders) compileNow(*s);
  if (!key.empty()) gl.ProgramParameteri(id, 0x8257, 1); // PROGRAM_BINARY_RETRIEVABLE_HINT
  gl.LinkProgram(id);
  if (key.empty()) return;
  saves_.push_back({id, key, {}});
  for (auto& s : p.shaders) saves_.back().sources.push_back(ProgramCache::keyOf({driver_, s->source}));
  saveIn_ = 20;
}

void Context::save(size_t i) {
  const Save s = saves_[i];
  saves_.erase(saves_.begin() + static_cast<long>(i));
  saveIn_ = 2;
  GLint ok = 0, size = 0;
  gl.GetProgramiv(s.program, 0x8B82, &ok);
  if (ok) gl.GetProgramiv(s.program, 0x8741, &size); // PROGRAM_BINARY_LENGTH
  if (size <= 0) return;
  ProgramBinary b;
  b.bytes.resize(static_cast<size_t>(size));
  GLsizei n = 0;
  gl.GetProgramBinary(s.program, size, &n, &b.format, b.bytes.data());
  if (n <= 0 || n > size) return;
  b.bytes.resize(static_cast<size_t>(n));
  ProgramCache::put(s.key, std::move(b));
  // many ask whether a shader could be compiled before they link: the answer is known then as well
  for (auto& source : s.sources) ProgramCache::put(source, {1, {1}});
}

// WebGL: the largest index always starts again. Some drivers do that without indices too.
void Context::restartIndex(GLenum type) {
  if (options.es || type == restartType_) return;
  restartType_ = type;
  gl.PrimitiveRestartIndex(type == kUnsignedByte ? 0xffu : type == kUnsignedShort ? 0xffffu : 0xffffffffu);
}

// what a core profile doesn't know, and what is ours
bool Context::number(GLenum name, double& value) const {
  const auto quarter = [&](GLenum components) {
    GLint v = 0;
    gl.GetIntegerv(components, &v);
    value = v / 4;
    return true;
  };
  if (name >= 0x0D52 && name <= 0x0D55) return value = name == 0x0D55 && !options.alpha ? 0 : 8, true; // RED_BITS ..
  if (name == 0x0D56) return value = 24, true;                                                          // DEPTH_BITS
  if (name == 0x0D57) return value = 8, true;                                                           // STENCIL_BITS
  if (name == kUnpackRowLength) return value = unpack_.rowLength, true;
  if (name == kUnpackSkipRows) return value = unpack_.skipRows, true;
  if (name == kUnpackSkipPixels) return value = unpack_.skipPixels, true;
  if (options.es) return false;
  switch (name) {
    case 0x8DFB: return quarter(0x8B4A); // MAX_VERTEX_UNIFORM_VECTORS
    case 0x8DFC: return quarter(0x9122); // MAX_VARYING_VECTORS
    case 0x8B4B: return quarter(0x9122), value *= 4, true; // MAX_VARYING_COMPONENTS
    case 0x8DFD: return quarter(0x8B49); // MAX_FRAGMENT_UNIFORM_VECTORS
    case 0x8B9A: return value = kUnsignedByte, true;
    case 0x8B9B: return value = kRgba, true;
    case 0x8192: return value = 0x1100, true; // GENERATE_MIPMAP_HINT: DONT_CARE
  }
  return false;
}

// Pixels from JS: rows upside down, multiplied by alpha, or a picture that has to be converted.
void Context::upload(bool sub, bool picture, GLenum target, GLint level, GLint internal, GLint x, GLint y, GLsizei w, GLsizei h, GLenum format, GLenum type, const Arg* data) {
  if (w < 0 || h < 0) return fail(kInvalidValue);
  const GLenum asked = format;
  if (!options.es && isOld(format)) {
    if (!sub) {
      const GLint red = kRed, green = 0x1904, one = 1, zero = 0;
      const GLint swizzle[4] = {asked == kAlpha ? zero : red, asked == kAlpha ? zero : red, asked == kAlpha ? zero : red, asked == kAlpha ? red : asked == kLuminanceAlpha ? green : one};
      for (GLenum i = 0; i < 4; i++) gl.TexParameteri(target >= kTextureCubeMapPositiveX && target < kTextureCubeMapPositiveX + 6 ? static_cast<GLenum>(kTextureCubeMap) : target, kTextureSwizzleR + i, swizzle[i]);
      internal = asked == kLuminanceAlpha ? kRg8 : kR8;
    }
    format = channelsOf(asked);
  }
  const auto send = [&](Pointer pixels) {
    if (sub) gl.TexSubImage2D(target, level, x, y, w, h, format, type, pixels);
    else gl.TexImage2D(target, level, internal, w, h, 0, format, type, pixels);
  };
  if (!data->data) return send(bytesOf(data));

  const size_t pixel = picture ? 4 : pixelSize(format, type), width = static_cast<size_t>(w), height = static_cast<size_t>(h);
  const size_t align = static_cast<size_t>(unpack_.alignment);
  const size_t row = picture ? width * 4 : ((unpack_.rowLength ? static_cast<size_t>(unpack_.rowLength) : width) * pixel + align - 1) / align * align;
  const size_t skip = picture ? 0 : row * static_cast<size_t>(unpack_.skipRows) + pixel * static_cast<size_t>(unpack_.skipPixels);
  if (!isInside(data) || (w && h && as<size_t>(data[2]) < skip + row * (height - 1) + width * pixel)) return fail(kInvalidOperation);
  auto* from = static_cast<const uint8_t*>(bytesOf(data));
  const bool multiply = premultiply_ && type == kUnsignedByte && (asked == kRgba || asked == kLuminanceAlpha);
  if (!picture && !flipY_ && !multiply) return send(from);
  if (picture && (type != kUnsignedByte || !pixelSize(format, type))) return fail(kInvalidOperation); // not into floats

  const size_t size = pixelSize(format, type);
  std::vector<uint8_t> out(width * height * size);
  for (size_t i = 0; i < height; i++) {
    const uint8_t* p = from + skip + row * (flipY_ ? height - 1 - i : i);
    uint8_t* q = out.data() + width * size * i;
    if (!multiply && size == pixel) {
      std::memcpy(q, p, width * size);
      continue;
    }
    if (size == 4 && pixel == 4) { // most pixels are clear or full
      for (size_t k = 0; k < width; k++, p += 4, q += 4) {
        const uint32_t alpha = p[3];
        if (alpha == 255) std::memcpy(q, p, 4);
        else if (alpha) { // (out is empty: nothing to do for a clear one)
          for (int c = 0; c < 3; c++) q[c] = static_cast<uint8_t>((p[c] * alpha + 127) / 255);
          q[3] = p[3];
        }
      }
      continue;
    }
    for (size_t k = 0; k < width; k++, p += pixel, q += size) {
      const uint32_t alpha = multiply ? p[pixel - 1] : 255;
      const auto times = [&](uint8_t v) { return static_cast<uint8_t>((v * alpha + 127) / 255); };
      if (size == 4) q[0] = times(p[0]), q[1] = times(p[1]), q[2] = times(p[2]), q[3] = p[3];
      else if (size == 3) q[0] = p[0], q[1] = p[1], q[2] = p[2];
      else if (size == 2) q[0] = times(p[0]), q[1] = asked == kRg ? p[1] : p[pixel - 1];
      else q[0] = asked == kAlpha ? p[pixel - 1] : p[0];
    }
  }
  const bool special = unpack_.rowLength || unpack_.skipRows || unpack_.skipPixels;
  gl.PixelStorei(kUnpackAlignment, 1);
  if (special)
    for (GLenum name : {kUnpackRowLength, kUnpackSkipRows, kUnpackSkipPixels}) gl.PixelStorei(name, 0);
  send(out.data());
  gl.PixelStorei(kUnpackAlignment, unpack_.alignment);
  if (special) {
    gl.PixelStorei(kUnpackRowLength, unpack_.rowLength);
    gl.PixelStorei(kUnpackSkipRows, unpack_.skipRows);
    gl.PixelStorei(kUnpackSkipPixels, unpack_.skipPixels);
  }
}

// three dimensions: are there as many bytes as will be read?
bool Context::enough(GLenum format, GLenum type, const Arg* size, const Arg* data) const {
  if (!data->data) return true;
  const size_t w = as<size_t>(size[0]), h = as<size_t>(size[1]), d = as<size_t>(size[2]), pixel = pixelSize(format, type), align = static_cast<size_t>(unpack_.alignment);
  if (!w || !h || !d) return true;
  const size_t row = ((unpack_.rowLength ? static_cast<size_t>(unpack_.rowLength) : w) * pixel + align - 1) / align * align, image = row * (unpack_.imageHeight ? static_cast<size_t>(unpack_.imageHeight) : h);
  const size_t skip = image * static_cast<size_t>(unpack_.skipImages) + row * static_cast<size_t>(unpack_.skipRows) + pixel * static_cast<size_t>(unpack_.skipPixels);
  return isInside(data) && as<size_t>(data[2]) >= skip + image * (d - 1) + row * (h - 1) + w * pixel;
}

// depth 0: two dimensions
void Context::storage(GLenum target, GLsizei levels, GLenum internal, GLsizei w, GLsizei h, GLsizei depth) {
  if (depth ? gl.TexStorage3D != nullptr : gl.TexStorage2D != nullptr) {
    if (depth) gl.TexStorage3D(target, levels, internal, w, h, depth);
    else gl.TexStorage2D(target, levels, internal, w, h);
    return;
  }
  GLenum format, type;
  if (!formatOf(internal, format, type)) return fail(0x0500);
  gl.TexParameteri(target, kTextureBaseLevel, 0);
  gl.TexParameteri(target, kTextureMaxLevel, levels - 1);
  for (GLsizei i = 0; i < levels; i++) {
    const GLsizei lw = std::max(1, w >> i), lh = std::max(1, h >> i);
    const auto format32 = static_cast<GLint>(internal);
    if (depth) gl.TexImage3D(target, i, format32, lw, lh, target == kTexture2DArray ? depth : std::max(1, depth >> i), 0, format, type, nullptr);
    else if (target != kTextureCubeMap) gl.TexImage2D(target, i, format32, lw, lh, 0, format, type, nullptr);
    else
      for (GLenum face = 0; face < 6; face++) gl.TexImage2D(kTextureCubeMapPositiveX + face, i, format32, lw, lh, 0, format, type, nullptr);
  }
}

// ---- what needs text

class Registry {
 public:
  static void add(Modules& m) {
    ProgramCache::open(m);
    const auto with = [&m](const std::string& name, std::function<Value(Context&, const Args&)> fn) {
      m.add("gl." + name, [fn](const Args& a) -> Value {
        auto it = contexts.find(toInt(arg(a, 0)));
        Context* c = it == contexts.end() ? nullptr : Context::enter(it->second);
        return c ? fn(*c, a) : Value();
      });
    };
    const auto id = [](const Value& v) { return static_cast<GLuint>(toNumber(v)); };
    with("open", [&m](Context& c, const Args&) -> Value {
      m.setFast("__lupineGL" + std::to_string(c.id), Functions::list(), c.shared_from_this());
      return true;
    });
    with("source", [id](Context& c, const Args& a) -> Value {
      c.source(id(arg(a, 1)), toString(arg(a, 2)));
      return {};
    });
    // kind: shader | program
    with("log", [id](Context& c, const Args& a) -> Value {
      const bool program = toString(arg(a, 1)) == "program";
      if (auto* s = program ? nullptr : c.shaderOf(id(arg(a, 2)))) {
        if (c.isFine(*s)) return std::string();
        c.compileNow(*s);
      }
      GLint size = 0;
      program ? c.gl.GetProgramiv(id(arg(a, 2)), 0x8B84, &size) : c.gl.GetShaderiv(id(arg(a, 2)), 0x8B84, &size);
      std::string text(static_cast<size_t>(std::max(0, size)), '\0');
      GLsizei n = 0;
      if (size > 0) program ? c.gl.GetProgramInfoLog(id(arg(a, 2)), size, &n, text.data()) : c.gl.GetShaderInfoLog(id(arg(a, 2)), size, &n, text.data());
      text.resize(static_cast<size_t>(n));
      return text;
    });
    // kind: uniform | attribute | block | output; program, name
    with("find", [id](Context& c, const Args& a) -> Value {
      const std::string& kind = toString(arg(a, 1));
      const char* name = toString(arg(a, 3)).c_str();
      const GLuint p = id(arg(a, 2));
      if (kind == "block") return static_cast<double>(c.gl.GetUniformBlockIndex(p, name));
      return static_cast<double>(kind == "uniform" ? c.gl.GetUniformLocation(p, name) : kind == "attribute" ? c.gl.GetAttribLocation(p, name) : c.gl.GetFragDataLocation(p, name));
    });
    with("bindAttribute", [id](Context& c, const Args& a) -> Value {
      c.gl.BindAttribLocation(id(arg(a, 1)), id(arg(a, 2)), toString(arg(a, 3)).c_str());
      c.programs_[id(arg(a, 1))].places.push_back(std::to_string(id(arg(a, 2))) + " " + toString(arg(a, 3)));
      return {};
    });
    // kind: uniform | attribute | varying | block; program, index: "size,type,name"
    with("active", [id](Context& c, const Args& a) -> Value {
      const std::string& kind = toString(arg(a, 1));
      const GLuint p = id(arg(a, 2)), i = id(arg(a, 3));
      char name[1024] = "";
      GLint size = 0;
      GLenum type = 0;
      if (kind == "uniform") c.gl.GetActiveUniform(p, i, sizeof name, nullptr, &size, &type, name);
      else if (kind == "attribute") c.gl.GetActiveAttrib(p, i, sizeof name, nullptr, &size, &type, name);
      else if (kind == "varying") c.gl.GetTransformFeedbackVarying(p, i, sizeof name, nullptr, &size, &type, name);
      else c.gl.GetActiveUniformBlockName(p, i, sizeof name, nullptr, name);
      return std::to_string(size) + "," + std::to_string(type) + "," + name;
    });
    // program, names in lines: their numbers
    with("indices", [id](Context& c, const Args& a) -> Value {
      std::string out;
      for (auto& name : lines(toString(arg(a, 2)))) {
        const char* p = name.c_str();
        GLuint index = 0;
        c.gl.GetUniformIndices(id(arg(a, 1)), 1, &p, &index);
        out += (out.empty() ? "" : ",") + std::to_string(index);
      }
      return out;
    });
    // program, names in lines, mode
    with("varyings", [id](Context& c, const Args& a) -> Value {
      const auto names = lines(toString(arg(a, 2)));
      std::vector<const char*> list;
      for (auto& name : names) list.push_back(name.c_str());
      c.programs_[id(arg(a, 1))].varyings = true;
      c.gl.TransformFeedbackVaryings(id(arg(a, 1)), static_cast<GLsizei>(list.size()), list.data(), id(arg(a, 3)));
      return {};
    });
    // vendor, renderer, version, and the extensions with spaces
    with("string", [id](Context& c, const Args& a) -> Value {
      const GLenum name = id(arg(a, 1));
      const auto text = [](const GLubyte* s) { return s ? std::string(reinterpret_cast<const char*>(s)) : std::string(); };
      if (name != kExtensions) return text(c.gl.GetString(name));
      GLint n = 0;
      std::string all = c.options.es ? "es" : "desktop";
      c.gl.GetIntegerv(0x821D, &n);
      for (GLint i = 0; i < n; i++) all += " " + text(c.gl.GetStringi(kExtensions, static_cast<GLuint>(i)));
      return all;
    });
    m.afterJs.push_back([] {
      for (auto& entry : contexts) entry.second->present();
      // something else in the app may have a context of its own
      Context::current = nullptr;
    });
  }

 private:
  static std::vector<std::string> lines(const std::string& text) {
    std::vector<std::string> list;
    for (size_t from = 0; from <= text.size();) {
      const size_t to = std::min(text.find('\n', from), text.size());
      list.push_back(text.substr(from, to - from));
      from = to + 1;
    }
    return list;
  }
};

} // namespace gl

void registerGL(Modules& modules) { gl::Registry::add(modules); }

} // namespace lupine
