// The part of OpenGL ES 3.0 / OpenGL 3.3+ that WebGL 2 needs, without the headers of the platform.
#pragma once
#include <cstdint>

#ifdef _WIN32
#define LUPINE_GLAPI __stdcall
#else
#define LUPINE_GLAPI
#endif

namespace lupine::gl {

using GLenum = uint32_t;
using GLbitfield = uint32_t;
using GLuint = uint32_t;
using GLint = int32_t;
using GLsizei = int32_t;
using GLboolean = uint8_t;
using GLubyte = uint8_t;
using GLchar = char;
using GLfloat = float;
using GLdouble = double;
using GLintptr = intptr_t;
using GLsizeiptr = intptr_t;
using GLint64 = int64_t;
using GLuint64 = uint64_t;
using GLsync = struct Sync*;
using Pointer = const void*;

// clang-format off
// X(result, name, arguments)
#define LUPINE_GL(X) \
  X(void, ActiveTexture, (GLenum)) X(void, AttachShader, (GLuint, GLuint)) \
  X(void, BeginQuery, (GLenum, GLuint)) X(void, BeginTransformFeedback, (GLenum)) \
  X(void, BindAttribLocation, (GLuint, GLuint, const GLchar*)) X(void, BindBuffer, (GLenum, GLuint)) \
  X(void, BindBufferBase, (GLenum, GLuint, GLuint)) X(void, BindBufferRange, (GLenum, GLuint, GLuint, GLintptr, GLsizeiptr)) \
  X(void, BindFramebuffer, (GLenum, GLuint)) X(void, BindRenderbuffer, (GLenum, GLuint)) X(void, BindSampler, (GLuint, GLuint)) \
  X(void, BindTexture, (GLenum, GLuint)) X(void, BindVertexArray, (GLuint)) \
  X(void, BlendColor, (GLfloat, GLfloat, GLfloat, GLfloat)) X(void, BlendEquation, (GLenum)) X(void, BlendEquationSeparate, (GLenum, GLenum)) \
  X(void, BlendFunc, (GLenum, GLenum)) X(void, BlendFuncSeparate, (GLenum, GLenum, GLenum, GLenum)) \
  X(void, BlitFramebuffer, (GLint, GLint, GLint, GLint, GLint, GLint, GLint, GLint, GLbitfield, GLenum)) \
  X(void, BufferData, (GLenum, GLsizeiptr, Pointer, GLenum)) X(void, BufferSubData, (GLenum, GLintptr, GLsizeiptr, Pointer)) \
  X(GLenum, CheckFramebufferStatus, (GLenum)) X(void, Clear, (GLbitfield)) X(void, ClearBufferfi, (GLenum, GLint, GLfloat, GLint)) \
  X(void, ClearBufferfv, (GLenum, GLint, const GLfloat*)) X(void, ClearBufferiv, (GLenum, GLint, const GLint*)) X(void, ClearBufferuiv, (GLenum, GLint, const GLuint*)) \
  X(void, ClearColor, (GLfloat, GLfloat, GLfloat, GLfloat)) X(void, ClearStencil, (GLint)) X(GLenum, ClientWaitSync, (GLsync, GLbitfield, GLuint64)) \
  X(void, ColorMask, (GLboolean, GLboolean, GLboolean, GLboolean)) X(void, CompileShader, (GLuint)) \
  X(void, CompressedTexImage2D, (GLenum, GLint, GLenum, GLsizei, GLsizei, GLint, GLsizei, Pointer)) \
  X(void, CompressedTexImage3D, (GLenum, GLint, GLenum, GLsizei, GLsizei, GLsizei, GLint, GLsizei, Pointer)) \
  X(void, CompressedTexSubImage2D, (GLenum, GLint, GLint, GLint, GLsizei, GLsizei, GLenum, GLsizei, Pointer)) \
  X(void, CompressedTexSubImage3D, (GLenum, GLint, GLint, GLint, GLint, GLsizei, GLsizei, GLsizei, GLenum, GLsizei, Pointer)) \
  X(void, CopyBufferSubData, (GLenum, GLenum, GLintptr, GLintptr, GLsizeiptr)) \
  X(void, CopyTexImage2D, (GLenum, GLint, GLenum, GLint, GLint, GLsizei, GLsizei, GLint)) \
  X(void, CopyTexSubImage2D, (GLenum, GLint, GLint, GLint, GLint, GLint, GLsizei, GLsizei)) \
  X(void, CopyTexSubImage3D, (GLenum, GLint, GLint, GLint, GLint, GLint, GLint, GLsizei, GLsizei)) \
  X(GLuint, CreateProgram, ()) X(GLuint, CreateShader, (GLenum)) X(void, CullFace, (GLenum)) \
  X(void, DeleteBuffers, (GLsizei, const GLuint*)) X(void, DeleteFramebuffers, (GLsizei, const GLuint*)) X(void, DeleteProgram, (GLuint)) \
  X(void, DeleteQueries, (GLsizei, const GLuint*)) X(void, DeleteRenderbuffers, (GLsizei, const GLuint*)) X(void, DeleteSamplers, (GLsizei, const GLuint*)) \
  X(void, DeleteShader, (GLuint)) X(void, DeleteSync, (GLsync)) X(void, DeleteTextures, (GLsizei, const GLuint*)) \
  X(void, DeleteVertexArrays, (GLsizei, const GLuint*)) X(void, DepthFunc, (GLenum)) X(void, DepthMask, (GLboolean)) \
  X(void, DetachShader, (GLuint, GLuint)) X(void, Disable, (GLenum)) X(void, DisableVertexAttribArray, (GLuint)) \
  X(void, DrawArrays, (GLenum, GLint, GLsizei)) X(void, DrawArraysInstanced, (GLenum, GLint, GLsizei, GLsizei)) X(void, DrawBuffers, (GLsizei, const GLenum*)) \
  X(void, DrawElements, (GLenum, GLsizei, GLenum, Pointer)) X(void, DrawElementsInstanced, (GLenum, GLsizei, GLenum, Pointer, GLsizei)) \
  X(void, DrawRangeElements, (GLenum, GLuint, GLuint, GLsizei, GLenum, Pointer)) \
  X(void, Enable, (GLenum)) X(void, EnableVertexAttribArray, (GLuint)) X(void, EndQuery, (GLenum)) X(void, EndTransformFeedback, ()) \
  X(GLsync, FenceSync, (GLenum, GLbitfield)) X(void, Finish, ()) X(void, Flush, ()) \
  X(void, FramebufferRenderbuffer, (GLenum, GLenum, GLenum, GLuint)) X(void, FramebufferTexture2D, (GLenum, GLenum, GLenum, GLuint, GLint)) \
  X(void, FramebufferTextureLayer, (GLenum, GLenum, GLuint, GLint, GLint)) X(void, FrontFace, (GLenum)) \
  X(void, GenBuffers, (GLsizei, GLuint*)) X(void, GenFramebuffers, (GLsizei, GLuint*)) X(void, GenQueries, (GLsizei, GLuint*)) \
  X(void, GenRenderbuffers, (GLsizei, GLuint*)) X(void, GenSamplers, (GLsizei, GLuint*)) X(void, GenTextures, (GLsizei, GLuint*)) \
  X(void, GenVertexArrays, (GLsizei, GLuint*)) X(void, GenerateMipmap, (GLenum)) \
  X(void, GetActiveAttrib, (GLuint, GLuint, GLsizei, GLsizei*, GLint*, GLenum*, GLchar*)) X(void, GetActiveUniform, (GLuint, GLuint, GLsizei, GLsizei*, GLint*, GLenum*, GLchar*)) \
  X(void, GetActiveUniformBlockName, (GLuint, GLuint, GLsizei, GLsizei*, GLchar*)) X(void, GetActiveUniformBlockiv, (GLuint, GLuint, GLenum, GLint*)) \
  X(void, GetActiveUniformsiv, (GLuint, GLsizei, const GLuint*, GLenum, GLint*)) X(GLint, GetAttribLocation, (GLuint, const GLchar*)) \
  X(void, GetBooleanv, (GLenum, GLboolean*)) X(void, GetBufferParameteriv, (GLenum, GLenum, GLint*)) X(GLenum, GetError, ()) X(void, GetFloatv, (GLenum, GLfloat*)) \
  X(GLint, GetFragDataLocation, (GLuint, const GLchar*)) X(void, GetFramebufferAttachmentParameteriv, (GLenum, GLenum, GLenum, GLint*)) \
  X(void, GetInteger64v, (GLenum, GLint64*)) X(void, GetIntegeri_v, (GLenum, GLuint, GLint*)) X(void, GetIntegerv, (GLenum, GLint*)) \
  X(void, GetProgramInfoLog, (GLuint, GLsizei, GLsizei*, GLchar*)) X(void, GetProgramiv, (GLuint, GLenum, GLint*)) \
  X(void, GetQueryObjectuiv, (GLuint, GLenum, GLuint*)) X(void, GetRenderbufferParameteriv, (GLenum, GLenum, GLint*)) \
  X(void, GetSamplerParameterfv, (GLuint, GLenum, GLfloat*)) X(void, GetShaderInfoLog, (GLuint, GLsizei, GLsizei*, GLchar*)) X(void, GetShaderiv, (GLuint, GLenum, GLint*)) \
  X(const GLubyte*, GetString, (GLenum)) X(const GLubyte*, GetStringi, (GLenum, GLuint)) X(void, GetSynciv, (GLsync, GLenum, GLsizei, GLsizei*, GLint*)) \
  X(void, GetTexParameterfv, (GLenum, GLenum, GLfloat*)) X(void, GetTransformFeedbackVarying, (GLuint, GLuint, GLsizei, GLsizei*, GLsizei*, GLenum*, GLchar*)) \
  X(GLuint, GetUniformBlockIndex, (GLuint, const GLchar*)) X(void, GetUniformIndices, (GLuint, GLsizei, const GLchar* const*, GLuint*)) \
  X(GLint, GetUniformLocation, (GLuint, const GLchar*)) X(void, GetUniformfv, (GLuint, GLint, GLfloat*)) X(void, GetUniformiv, (GLuint, GLint, GLint*)) X(void, GetUniformuiv, (GLuint, GLint, GLuint*)) \
  X(void, GetVertexAttribPointerv, (GLuint, GLenum, void**)) X(void, GetVertexAttribfv, (GLuint, GLenum, GLfloat*)) X(void, GetVertexAttribiv, (GLuint, GLenum, GLint*)) \
  X(void, Hint, (GLenum, GLenum)) X(GLboolean, IsEnabled, (GLenum)) X(void, LineWidth, (GLfloat)) X(void, LinkProgram, (GLuint)) \
  X(void*, MapBufferRange, (GLenum, GLintptr, GLsizeiptr, GLbitfield)) X(void, PixelStorei, (GLenum, GLint)) X(void, PolygonOffset, (GLfloat, GLfloat)) \
  X(void, ReadBuffer, (GLenum)) X(void, ReadPixels, (GLint, GLint, GLsizei, GLsizei, GLenum, GLenum, void*)) \
  X(void, RenderbufferStorage, (GLenum, GLenum, GLsizei, GLsizei)) X(void, RenderbufferStorageMultisample, (GLenum, GLsizei, GLenum, GLsizei, GLsizei)) \
  X(void, SampleCoverage, (GLfloat, GLboolean)) X(void, SamplerParameterf, (GLuint, GLenum, GLfloat)) X(void, SamplerParameteri, (GLuint, GLenum, GLint)) \
  X(void, Scissor, (GLint, GLint, GLsizei, GLsizei)) X(void, ShaderSource, (GLuint, GLsizei, const GLchar* const*, const GLint*)) \
  X(void, StencilFunc, (GLenum, GLint, GLuint)) X(void, StencilFuncSeparate, (GLenum, GLenum, GLint, GLuint)) X(void, StencilMask, (GLuint)) X(void, StencilMaskSeparate, (GLenum, GLuint)) \
  X(void, StencilOp, (GLenum, GLenum, GLenum)) X(void, StencilOpSeparate, (GLenum, GLenum, GLenum, GLenum)) \
  X(void, TexImage2D, (GLenum, GLint, GLint, GLsizei, GLsizei, GLint, GLenum, GLenum, Pointer)) \
  X(void, TexImage3D, (GLenum, GLint, GLint, GLsizei, GLsizei, GLsizei, GLint, GLenum, GLenum, Pointer)) \
  X(void, TexParameterf, (GLenum, GLenum, GLfloat)) X(void, TexParameteri, (GLenum, GLenum, GLint)) \
  X(void, TexSubImage2D, (GLenum, GLint, GLint, GLint, GLsizei, GLsizei, GLenum, GLenum, Pointer)) \
  X(void, TexSubImage3D, (GLenum, GLint, GLint, GLint, GLint, GLsizei, GLsizei, GLsizei, GLenum, GLenum, Pointer)) \
  X(void, TransformFeedbackVaryings, (GLuint, GLsizei, const GLchar* const*, GLenum)) \
  X(void, Uniform1f, (GLint, GLfloat)) X(void, Uniform2f, (GLint, GLfloat, GLfloat)) X(void, Uniform3f, (GLint, GLfloat, GLfloat, GLfloat)) X(void, Uniform4f, (GLint, GLfloat, GLfloat, GLfloat, GLfloat)) \
  X(void, Uniform1i, (GLint, GLint)) X(void, Uniform2i, (GLint, GLint, GLint)) X(void, Uniform3i, (GLint, GLint, GLint, GLint)) X(void, Uniform4i, (GLint, GLint, GLint, GLint, GLint)) \
  X(void, Uniform1ui, (GLint, GLuint)) X(void, Uniform2ui, (GLint, GLuint, GLuint)) X(void, Uniform3ui, (GLint, GLuint, GLuint, GLuint)) X(void, Uniform4ui, (GLint, GLuint, GLuint, GLuint, GLuint)) \
  X(void, Uniform1fv, (GLint, GLsizei, const GLfloat*)) X(void, Uniform2fv, (GLint, GLsizei, const GLfloat*)) X(void, Uniform3fv, (GLint, GLsizei, const GLfloat*)) X(void, Uniform4fv, (GLint, GLsizei, const GLfloat*)) \
  X(void, Uniform1iv, (GLint, GLsizei, const GLint*)) X(void, Uniform2iv, (GLint, GLsizei, const GLint*)) X(void, Uniform3iv, (GLint, GLsizei, const GLint*)) X(void, Uniform4iv, (GLint, GLsizei, const GLint*)) \
  X(void, Uniform1uiv, (GLint, GLsizei, const GLuint*)) X(void, Uniform2uiv, (GLint, GLsizei, const GLuint*)) X(void, Uniform3uiv, (GLint, GLsizei, const GLuint*)) X(void, Uniform4uiv, (GLint, GLsizei, const GLuint*)) \
  X(void, UniformMatrix2fv, (GLint, GLsizei, GLboolean, const GLfloat*)) X(void, UniformMatrix3fv, (GLint, GLsizei, GLboolean, const GLfloat*)) X(void, UniformMatrix4fv, (GLint, GLsizei, GLboolean, const GLfloat*)) \
  X(void, UniformMatrix2x3fv, (GLint, GLsizei, GLboolean, const GLfloat*)) X(void, UniformMatrix3x2fv, (GLint, GLsizei, GLboolean, const GLfloat*)) \
  X(void, UniformMatrix2x4fv, (GLint, GLsizei, GLboolean, const GLfloat*)) X(void, UniformMatrix4x2fv, (GLint, GLsizei, GLboolean, const GLfloat*)) \
  X(void, UniformMatrix3x4fv, (GLint, GLsizei, GLboolean, const GLfloat*)) X(void, UniformMatrix4x3fv, (GLint, GLsizei, GLboolean, const GLfloat*)) \
  X(void, UniformBlockBinding, (GLuint, GLuint, GLuint)) X(GLboolean, UnmapBuffer, (GLenum)) X(void, UseProgram, (GLuint)) X(void, ValidateProgram, (GLuint)) \
  X(void, VertexAttrib1f, (GLuint, GLfloat)) X(void, VertexAttrib2f, (GLuint, GLfloat, GLfloat)) X(void, VertexAttrib3f, (GLuint, GLfloat, GLfloat, GLfloat)) X(void, VertexAttrib4f, (GLuint, GLfloat, GLfloat, GLfloat, GLfloat)) \
  X(void, VertexAttribI4i, (GLuint, GLint, GLint, GLint, GLint)) X(void, VertexAttribI4ui, (GLuint, GLuint, GLuint, GLuint, GLuint)) X(void, VertexAttribDivisor, (GLuint, GLuint)) \
  X(void, VertexAttribIPointer, (GLuint, GLint, GLenum, GLsizei, Pointer)) X(void, VertexAttribPointer, (GLuint, GLint, GLenum, GLboolean, GLsizei, Pointer)) \
  X(void, Viewport, (GLint, GLint, GLsizei, GLsizei)) X(void, WaitSync, (GLsync, GLbitfield, GLuint64))

// not everywhere
#define LUPINE_GL_OPTIONAL(X) \
  X(void, BindTransformFeedback, (GLenum, GLuint)) X(void, DeleteTransformFeedbacks, (GLsizei, const GLuint*)) X(void, GenTransformFeedbacks, (GLsizei, GLuint*)) \
  X(void, PauseTransformFeedback, ()) X(void, ResumeTransformFeedback, ()) \
  X(void, ClearDepthf, (GLfloat)) X(void, ClearDepth, (GLdouble)) X(void, DepthRangef, (GLfloat, GLfloat)) X(void, DepthRange, (GLdouble, GLdouble)) \
  X(void, GetInternalformativ, (GLenum, GLenum, GLenum, GLsizei, GLint*)) X(void, GetShaderPrecisionFormat, (GLenum, GLenum, GLint*, GLint*)) \
  X(void, InvalidateFramebuffer, (GLenum, GLsizei, const GLenum*)) X(void, InvalidateSubFramebuffer, (GLenum, GLsizei, const GLenum*, GLint, GLint, GLsizei, GLsizei)) \
  X(void, PrimitiveRestartIndex, (GLuint)) \
  X(void, GetProgramBinary, (GLuint, GLsizei, GLsizei*, GLenum*, void*)) X(void, ProgramBinary, (GLuint, GLenum, Pointer, GLsizei)) X(void, ProgramParameteri, (GLuint, GLenum, GLint)) \
  X(void, TexStorage2D, (GLenum, GLsizei, GLenum, GLsizei, GLsizei)) X(void, TexStorage3D, (GLenum, GLsizei, GLenum, GLsizei, GLsizei, GLsizei)) \
  /* GL_EXT_multisampled_render_to_texture (phones): the samples stay in the GPU */ \
  X(void, FramebufferTexture2DMultisampleEXT, (GLenum, GLenum, GLenum, GLuint, GLint, GLsizei)) \
  X(void, RenderbufferStorageMultisampleEXT, (GLenum, GLsizei, GLenum, GLsizei, GLsizei))
// clang-format on

struct Api {
#define X(result, name, arguments) result(LUPINE_GLAPI* name) arguments = nullptr;
  LUPINE_GL(X) LUPINE_GL_OPTIONAL(X)
#undef X
};

// only what is used here
enum : GLenum {
  kScissorTest = 0x0C11, kUnpackRowLength = 0x0CF2, kUnpackSkipRows = 0x0CF3, kUnpackSkipPixels = 0x0CF4, kUnpackAlignment = 0x0CF5,
  kPackRowLength = 0x0D02, kPackSkipRows = 0x0D03, kPackSkipPixels = 0x0D04, kPackAlignment = 0x0D05, kByte = 0x1400, kUnsignedByte = 0x1401, kShort = 0x1402, kUnsignedShort = 0x1403,
  kInt = 0x1404, kUnsignedInt = 0x1405, kFloat = 0x1406, kHalfFloat = 0x140B, kColor = 0x1800, kDepth = 0x1801, kStencil = 0x1802, kRed = 0x1903, kAlpha = 0x1906, kRgb = 0x1907, kRgba = 0x1908,
  kLuminance = 0x1909, kLuminanceAlpha = 0x190A, kExtensions = 0x1F03, kTexture2D = 0x0DE1, kTextureBinding2D = 0x8069, kNearest = 0x2600, kLinear = 0x2601,
  kBack = 0x0405, kColorBufferBit = 0x4000, kRgba8 = 0x8058, kUnpackSkipImages = 0x806D, kUnpackImageHeight = 0x806E, kBgra = 0x80E1, kTextureBaseLevel = 0x813C, kTextureMaxLevel = 0x813D, kRg = 0x8227,
  kR8 = 0x8229, kRg8 = 0x822B, kDepthStencil = 0x84F9, kTextureRectangle = 0x84F5, kTextureCubeMap = 0x8513, kTextureCubeMapPositiveX = 0x8515, kProgramPointSize = 0x8642, kTextureCubeMapSeamless = 0x884F,
  kStreamRead = 0x88E1, kPixelPackBuffer = 0x88EB, kDepth24Stencil8 = 0x88F0, kTexture2DArray = 0x8C1A, kFramebufferSrgb = 0x8DB9, kReadFramebuffer = 0x8CA8,
  kDrawFramebuffer = 0x8CA9, kFramebufferComplete = 0x8CD5, kColorAttachment0 = 0x8CE0, kDepthAttachment = 0x8D00, kStencilAttachment = 0x8D20, kDepthStencilAttachment = 0x821A, kFramebuffer = 0x8D40,
  kRenderbuffer = 0x8D41, kMaxSamples = 0x8D57, kPrimitiveRestart = 0x8F9D, kPrimitiveRestartFixedIndex = 0x8D69, kTextureSwizzleR = 0x8E42, kSyncGpuCommandsComplete = 0x9117, kMaxRenderbufferSize = 0x84E8, kRenderbufferBinding = 0x8CA7,
  kVertexShader = 0x8B31, kInvalidValue = 0x0501, kInvalidOperation = 0x0502,
};

} // namespace lupine::gl
