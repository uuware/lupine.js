// GL: a view with a WebGL 2 context, for three.js and the like. On the web the context is the browser's, on native it is
// made here, on top of cpp/lupine/gl.cpp.
import { services, withWeb } from './app-services';
import * as web from './web-parts';
import { RecordedContext } from './canvas';
import { View, ViewProps } from './components';
import { constants } from './gl-constants';
import { VNode, VNODE } from './jsx';

/** What looks like the <canvas> of the context: new THREE.WebGLRenderer({ canvas: gl.canvas, context: gl }) */
export interface GLCanvas {
  /** pixels; they follow the size of the view until the app sets them */
  width: number;
  height: number;
  readonly clientWidth: number;
  readonly clientHeight: number;
  readonly style: any;
  addEventListener(...a: any[]): void;
  removeEventListener(...a: any[]): void;
  getContext(type?: string): any;
}
type Constants = typeof constants;
/** WebGL2RenderingContext, its methods without types */
export interface GLContext extends Constants {
  readonly canvas: GLCanvas;
  readonly drawingBufferWidth: number;
  readonly drawingBufferHeight: number;
  [method: string]: any;
}

/** Objects of WebGL: buffers, textures, programs ... */
class GLObject {
  source = ''; // of a shader
  readonly shaders: GLObject[] = []; // of a program
  constructor(readonly kind: string, public id: number) {}
}

// [the extension of OpenGL ES, '' if it is part of ES 3.0; the one of desktop OpenGL, '' if it is part of 3.3; what is in it]
const astc = Object.fromEntries(['4x4', '5x4', '5x5', '6x5', '6x6', '8x5', '8x6', '8x8', '10x5', '10x6', '10x8', '10x10', '12x10', '12x12'].flatMap((s, i) => [[`COMPRESSED_RGBA_ASTC_${s}_KHR`, 0x93b0 + i], [`COMPRESSED_SRGB8_ALPHA8_ASTC_${s}_KHR`, 0x93d0 + i]]));
const extensions: { [name: string]: [string, string, any] } = {
  EXT_color_buffer_float: ['GL_EXT_color_buffer_float', '', {}],
  EXT_color_buffer_half_float: ['GL_EXT_color_buffer_half_float', '', { RGBA16F_EXT: 0x881a, RGB16F_EXT: 0x881b, FRAMEBUFFER_ATTACHMENT_COMPONENT_TYPE_EXT: 0x8211, UNSIGNED_NORMALIZED_EXT: 0x8c17 }],
  EXT_float_blend: ['GL_EXT_float_blend', '', {}],
  OES_texture_float_linear: ['GL_OES_texture_float_linear', '', {}],
  EXT_texture_filter_anisotropic: ['GL_EXT_texture_filter_anisotropic', 'GL_EXT_texture_filter_anisotropic', { TEXTURE_MAX_ANISOTROPY_EXT: 0x84fe, MAX_TEXTURE_MAX_ANISOTROPY_EXT: 0x84ff }],
  WEBGL_compressed_texture_etc: ['', 'GL_ARB_ES3_compatibility', { COMPRESSED_R11_EAC: 0x9270, COMPRESSED_SIGNED_R11_EAC: 0x9271, COMPRESSED_RG11_EAC: 0x9272, COMPRESSED_SIGNED_RG11_EAC: 0x9273, COMPRESSED_RGB8_ETC2: 0x9274, COMPRESSED_SRGB8_ETC2: 0x9275, COMPRESSED_RGB8_PUNCHTHROUGH_ALPHA1_ETC2: 0x9276, COMPRESSED_SRGB8_PUNCHTHROUGH_ALPHA1_ETC2: 0x9277, COMPRESSED_RGBA8_ETC2_EAC: 0x9278, COMPRESSED_SRGB8_ALPHA8_ETC2_EAC: 0x9279 }],
  WEBGL_compressed_texture_astc: ['GL_KHR_texture_compression_astc_ldr', 'GL_KHR_texture_compression_astc_ldr', { ...astc, getSupportedProfiles: () => ['ldr'] }],
  WEBGL_compressed_texture_s3tc: ['GL_EXT_texture_compression_s3tc', 'GL_EXT_texture_compression_s3tc', { COMPRESSED_RGB_S3TC_DXT1_EXT: 0x83f0, COMPRESSED_RGBA_S3TC_DXT1_EXT: 0x83f1, COMPRESSED_RGBA_S3TC_DXT3_EXT: 0x83f2, COMPRESSED_RGBA_S3TC_DXT5_EXT: 0x83f3 }],
  WEBGL_compressed_texture_s3tc_srgb: ['GL_EXT_texture_compression_s3tc_srgb', 'GL_EXT_texture_sRGB', { COMPRESSED_SRGB_S3TC_DXT1_EXT: 0x8c4c, COMPRESSED_SRGB_ALPHA_S3TC_DXT1_EXT: 0x8c4d, COMPRESSED_SRGB_ALPHA_S3TC_DXT3_EXT: 0x8c4e, COMPRESSED_SRGB_ALPHA_S3TC_DXT5_EXT: 0x8c4f }],
  WEBGL_compressed_texture_pvrtc: ['GL_IMG_texture_compression_pvrtc', 'GL_IMG_texture_compression_pvrtc', { COMPRESSED_RGB_PVRTC_4BPPV1_IMG: 0x8c00, COMPRESSED_RGB_PVRTC_2BPPV1_IMG: 0x8c01, COMPRESSED_RGBA_PVRTC_4BPPV1_IMG: 0x8c02, COMPRESSED_RGBA_PVRTC_2BPPV1_IMG: 0x8c03 }],
  WEBGL_debug_renderer_info: ['', '', { UNMASKED_VENDOR_WEBGL: 0x9245, UNMASKED_RENDERER_WEBGL: 0x9246 }],
};

// getParameter: names that aren't one integer
const c = constants;
const bindings: { [name: number]: string } = {
  [c.ARRAY_BUFFER_BINDING]: 'buffer', [c.ELEMENT_ARRAY_BUFFER_BINDING]: 'buffer', [c.UNIFORM_BUFFER_BINDING]: 'buffer', [c.TRANSFORM_FEEDBACK_BUFFER_BINDING]: 'buffer', [c.COPY_READ_BUFFER_BINDING]: 'buffer',
  [c.COPY_WRITE_BUFFER_BINDING]: 'buffer', [c.PIXEL_PACK_BUFFER_BINDING]: 'buffer', [c.PIXEL_UNPACK_BUFFER_BINDING]: 'buffer', [c.TEXTURE_BINDING_2D]: 'texture', [c.TEXTURE_BINDING_CUBE_MAP]: 'texture',
  [c.TEXTURE_BINDING_3D]: 'texture', [c.TEXTURE_BINDING_2D_ARRAY]: 'texture', [c.CURRENT_PROGRAM]: 'program', [c.DRAW_FRAMEBUFFER_BINDING]: 'framebuffer', [c.READ_FRAMEBUFFER_BINDING]: 'framebuffer',
  [c.RENDERBUFFER_BINDING]: 'renderbuffer', [c.SAMPLER_BINDING]: 'sampler', [c.VERTEX_ARRAY_BINDING]: 'vertexArray', [c.TRANSFORM_FEEDBACK_BINDING]: 'transformFeedback',
};
const maxAnisotropy = 0x84ff;
const floats = new Set<number>([c.LINE_WIDTH, c.POLYGON_OFFSET_FACTOR, c.POLYGON_OFFSET_UNITS, c.DEPTH_CLEAR_VALUE, c.SAMPLE_COVERAGE_VALUE, c.MAX_TEXTURE_LOD_BIAS, maxAnisotropy]);
const floatLists: { [name: number]: number } = { [c.BLEND_COLOR]: 4, [c.COLOR_CLEAR_VALUE]: 4, [c.DEPTH_RANGE]: 2, [c.ALIASED_POINT_SIZE_RANGE]: 2, [c.ALIASED_LINE_WIDTH_RANGE]: 2 };
const intLists: { [name: number]: number } = { [c.VIEWPORT]: 4, [c.SCISSOR_BOX]: 4, [c.MAX_VIEWPORT_DIMS]: 2 };
const flags = new Set<number>([c.BLEND, c.CULL_FACE, c.DEPTH_TEST, c.DITHER, c.POLYGON_OFFSET_FILL, c.SAMPLE_ALPHA_TO_COVERAGE, c.SAMPLE_COVERAGE, c.SCISSOR_TEST, c.STENCIL_TEST, c.RASTERIZER_DISCARD, c.DEPTH_WRITEMASK, c.SAMPLE_COVERAGE_INVERT, c.TRANSFORM_FEEDBACK_ACTIVE, c.TRANSFORM_FEEDBACK_PAUSED, c.UNPACK_FLIP_Y_WEBGL, c.UNPACK_PREMULTIPLY_ALPHA_WEBGL]);
const masks = new Set<number>([c.STENCIL_WRITEMASK, c.STENCIL_BACK_WRITEMASK, c.STENCIL_VALUE_MASK, c.STENCIL_BACK_VALUE_MASK]);
const large = new Set<number>([c.MAX_UNIFORM_BLOCK_SIZE, c.MAX_SERVER_WAIT_TIMEOUT, c.MAX_COMBINED_VERTEX_UNIFORM_COMPONENTS, c.MAX_COMBINED_FRAGMENT_UNIFORM_COMPONENTS]);

// a typed array or an ArrayBuffer is passed as buffer, byte offset, bytes; offset and count are in elements
const bufferOf = (v: any): ArrayBuffer => v.buffer || v;
const unit = (v: any): number => v.BYTES_PER_ELEMENT || 1;
const startOf = (v: any, offset = 0): number => (v.byteOffset || 0) + offset * unit(v);
const sizeOf = (v: any, offset = 0, count = 0): number => (count || v.byteLength / unit(v) - offset) * unit(v);

/** The pixels (RGBA) of what texImage2D accepts: loadImage, createOffscreen, ImageData. */
const pixelsOf = (source: any): { width: number; height: number; data: any } => {
  if (source.data && source.width) return source;
  if (source.context instanceof RecordedContext) return source.context.getImageData(0, 0, source.width, source.height);
  if (source.id) return { width: source.width, height: source.height, data: new Uint8Array(services().callSync('image.pixels', source.id)) };
  throw new Error('not a picture that a texture can be made of');
};
const isData = (v: any) => v === null || v === undefined || typeof v === 'number' || ArrayBuffer.isView(v) || v instanceof ArrayBuffer;

/** id: of a context of cpp/lupine/gl.cpp */
const createContext = (id: number, attributes: { antialias: boolean; alpha: boolean }): GLContext => {
  const text = (name: string, ...args: any[]): any => services().callSync(`gl.${name}`, id, ...args);
  const g = globalThis as any;
  text('open');
  const n = g[`__lupineGL${id}`];
  delete g[`__lupineGL${id}`];

  const known: { [kind: string]: Map<number, GLObject> } = {};
  const made = (kind: string, number: number) => {
    const o = new GLObject(kind, number);
    (known[kind] = known[kind] || new Map()).set(number, o);
    return o;
  };
  const idOf = (o: GLObject | null | undefined) => (o ? o.id : 0);
  const gl: any = { ...constants, ...n };

  // ---- objects
  for (const kind of ['Buffer', 'Framebuffer', 'Program', 'Query', 'Renderbuffer', 'Sampler', 'Shader', 'Texture', 'TransformFeedback', 'VertexArray']) {
    const name = kind[0].toLowerCase() + kind.slice(1);
    const [create, remove] = [n[`create${kind}`], n[`delete${kind}`]];
    gl[`create${kind}`] = (type?: number) => made(name, create(type));
    gl[`delete${kind}`] = (o: GLObject | null) => {
      if (!o || !o.id) return;
      remove(o.id);
      if (known[name].get(o.id) === o) known[name].delete(o.id);
      o.id = 0;
    };
    gl[`is${kind}`] = (o: any) => o instanceof GLObject && o.kind === name && o.id > 0;
  }
  const bind = (name: string, fn = n[name]) => (target: number, o: GLObject | null) => fn(target, o ? o.id : 0);
  const of = (name: string, fn = n[name]) => (o: GLObject | null) => fn(o ? o.id : 0);
  for (const name of ['bindBuffer', 'bindFramebuffer', 'bindRenderbuffer', 'bindSampler', 'bindTexture', 'bindTransformFeedback', 'beginQuery']) gl[name] = bind(name);
  for (const name of ['bindVertexArray', 'useProgram', 'compileShader', 'linkProgram', 'validateProgram']) gl[name] = of(name);

  Object.assign(gl, {
    bindBufferBase: (target: number, index: number, o: GLObject | null) => n.bindBufferBase(target, index, idOf(o)),
    bindBufferRange: (target: number, index: number, o: GLObject | null, offset: number, size: number) => n.bindBufferRange(target, index, idOf(o), offset, size),
    framebufferRenderbuffer: (target: number, attachment: number, kind: number, o: GLObject | null) => n.framebufferRenderbuffer(target, attachment, kind, idOf(o)),
    framebufferTexture2D: (target: number, attachment: number, kind: number, o: GLObject | null, level: number) => n.framebufferTexture2D(target, attachment, kind, idOf(o), level),
    framebufferTextureLayer: (target: number, attachment: number, o: GLObject | null, level: number, layer: number) => n.framebufferTextureLayer(target, attachment, idOf(o), level, layer),
    uniformBlockBinding: (o: GLObject, index: number, binding: number) => n.uniformBlockBinding(idOf(o), index, binding),
    samplerParameterf: (o: GLObject, name: number, v: number) => n.samplerParameterf(idOf(o), name, v),
    samplerParameteri: (o: GLObject, name: number, v: number) => n.samplerParameteri(idOf(o), name, v),
    attachShader(p: GLObject, s: GLObject) {
      p.shaders.push(s);
      n.attachShader(p.id, s.id);
    },
    detachShader(p: GLObject, s: GLObject) {
      p.shaders.splice(p.shaders.indexOf(s), 1);
      n.detachShader(p.id, s.id);
    },
    getAttachedShaders: (p: GLObject) => [...p.shaders],
    fenceSync: (condition: number, bits: number) => made('sync', n.fenceSync(condition, bits)),
    deleteSync: (o: GLObject | null) => o && (n.deleteSync(o.id), (o.id = 0)),
    isSync: (o: any) => o instanceof GLObject && o.kind === 'sync' && o.id > 0,
    clientWaitSync: (o: GLObject, bits: number, timeout: number) => n.clientWaitSync(o.id, bits, timeout),
    waitSync: (o: GLObject) => n.waitSync(o.id),
    getSyncParameter: (o: GLObject, name: number) => n.getSyncParameter(o.id, name),

    // ---- shaders
    shaderSource(s: GLObject, source: string) {
      s.source = source;
      text('source', s.id, source);
    },
    getShaderSource: (s: GLObject) => s.source,
    getShaderInfoLog: (s: GLObject) => text('log', 'shader', s.id),
    getProgramInfoLog: (p: GLObject) => text('log', 'program', p.id),
    getShaderParameter: (s: GLObject, name: number) => (name === c.SHADER_TYPE ? n.getShaderParameter(s.id, name) : !!n.getShaderParameter(s.id, name)),
    getProgramParameter: (p: GLObject, name: number) => {
      const v = n.getProgramParameter(p.id, name);
      return name === c.LINK_STATUS || name === c.VALIDATE_STATUS || name === c.DELETE_STATUS ? !!v : v;
    },
    getShaderPrecisionFormat(shader: number, precision: number) {
      const v = new Int32Array(3);
      n.getPrecision(shader, precision, v.buffer);
      return { rangeMin: v[0], rangeMax: v[1], precision: v[2] };
    },
    bindAttribLocation: (p: GLObject, index: number, name: string) => void text('bindAttribute', p.id, index, name),
    getAttribLocation: (p: GLObject, name: string): number => text('find', 'attribute', p.id, name),
    getFragDataLocation: (p: GLObject, name: string): number => text('find', 'output', p.id, name),
    getUniformBlockIndex: (p: GLObject, name: string): number => text('find', 'block', p.id, name),
    /** one larger than the location of OpenGL */
    getUniformLocation(p: GLObject, name: string): number | null {
      const at = text('find', 'uniform', p.id, name);
      return at < 0 ? null : at + 1;
    },
    getActiveUniform: (p: GLObject, i: number) => active('uniform', p, i),
    getActiveAttrib: (p: GLObject, i: number) => active('attribute', p, i),
    getTransformFeedbackVarying: (p: GLObject, i: number) => active('varying', p, i),
    getActiveUniformBlockName: (p: GLObject, i: number) => active('block', p, i).name,
    getUniformIndices: (p: GLObject, names: string[]) => String(text('indices', p.id, names.join('\n'))).split(',').map(Number),
    getActiveUniforms: (p: GLObject, list: number[], name: number) => Array.from(list, (i) => (name === c.UNIFORM_IS_ROW_MAJOR ? !!n.getActiveUniform(p.id, i, name) : n.getActiveUniform(p.id, i, name))),
    getActiveUniformBlockParameter(p: GLObject, block: number, name: number) {
      const v = n.getActiveUniformBlock(p.id, block, name === c.UNIFORM_BLOCK_ACTIVE_UNIFORM_INDICES ? c.UNIFORM_BLOCK_ACTIVE_UNIFORMS : name);
      if (name === c.UNIFORM_BLOCK_ACTIVE_UNIFORM_INDICES) {
        const list = new Uint32Array(v);
        n.getBlockUniforms(p.id, block, list.buffer);
        return list;
      }
      return name === c.UNIFORM_BLOCK_REFERENCED_BY_VERTEX_SHADER || name === c.UNIFORM_BLOCK_REFERENCED_BY_FRAGMENT_SHADER ? !!v : v;
    },
    transformFeedbackVaryings: (p: GLObject, names: string[], mode: number) => void text('varyings', p.id, names.join('\n'), mode),
    getUniform(p: GLObject, location: number) {
      for (let i = 0; i < n.getProgramParameter(p.id, c.ACTIVE_UNIFORMS); i++) {
        const u = active('uniform', p, i);
        const first = gl.getUniformLocation(p, u.name);
        if (first === null || location < first || location >= first + u.size) continue;
        const [kind, count] = uniformType(u.type);
        const v = kind === 1 ? new Int32Array(16) : kind === 2 ? new Uint32Array(16) : new Float32Array(16);
        n.getUniform(p.id, location, kind === 3 ? 0 : kind, v.buffer);
        const list = kind === 3 ? Array.from(v, Boolean).slice(0, count) : v.slice(0, count);
        return count === 1 ? list[0] : list;
      }
      return null;
    },

    // ---- framebuffers
    drawBuffers(list: number[]) {
      const v = new Uint32Array(list);
      n.drawBuffers(v.buffer, 0, v.byteLength);
    },
    invalidateFramebuffer(target: number, list: number[]) {
      const v = new Uint32Array(list);
      n.invalidateFramebuffer(target, v.buffer, 0, v.byteLength, 0, 0, -1, -1);
    },
    invalidateSubFramebuffer(target: number, list: number[], x: number, y: number, w: number, h: number) {
      const v = new Uint32Array(list);
      n.invalidateFramebuffer(target, v.buffer, 0, v.byteLength, x, y, w, h);
    },
    getFramebufferAttachmentParameter(target: number, attachment: number, name: number) {
      const own = gl.getParameter(target === c.READ_FRAMEBUFFER ? c.READ_FRAMEBUFFER_BINDING : c.DRAW_FRAMEBUFFER_BINDING) === null;
      if (own && name === c.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE) return c.FRAMEBUFFER_DEFAULT;
      const v = n.getFramebufferAttachmentParameter(target, attachment, name);
      if (name !== c.FRAMEBUFFER_ATTACHMENT_OBJECT_NAME) return v;
      return known[n.getFramebufferAttachmentParameter(target, attachment, c.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE) === c.RENDERBUFFER ? 'renderbuffer' : 'texture']?.get(v) ?? null;
    },
    getInternalformatParameter(target: number, format: number, name: number) {
      if (name !== c.SAMPLES) return null;
      const v = new Int32Array(16);
      return v.slice(0, n.getSamples(target, format, v.buffer));
    },
    readPixels(x: number, y: number, w: number, h: number, format: number, type: number, to: any, offset = 0) {
      if (typeof to === 'number') n.readPixels(x, y, w, h, format, type, to);
      else if (to) n.readPixels(x, y, w, h, format, type, bufferOf(to), startOf(to, offset), sizeOf(to, offset));
    },

    // ---- buffers
    bufferData(target: number, data: any, usage: number, offset = 0, count = 0) {
      if (typeof data === 'number' || !data) n.bufferData(target, usage, null, 0, data || 0);
      else n.bufferData(target, usage, bufferOf(data), startOf(data, offset), sizeOf(data, offset, count));
    },
    bufferSubData: (target: number, at: number, data: any, offset = 0, count = 0) => n.bufferSubData(target, at, bufferOf(data), startOf(data, offset), sizeOf(data, offset, count)),
    getBufferSubData: (target: number, at: number, data: any, offset = 0, count = 0) => n.getBufferSubData(target, at, bufferOf(data), startOf(data, offset), sizeOf(data, offset, count)),

    // ---- textures
    texImage2D(target: number, level: number, internal: number, w: any, h: any, border: any, format?: any, type?: any, data?: any, offset = 0) {
      if (arguments.length < 9) return picture(target, level, internal, 0, 0, w, h, border);
      if (!isData(data)) return picture(target, level, internal, 0, 0, format, type, data);
      if (data && typeof data === 'object') n.texImage2D(target, level, internal, w, h, border, format, type, bufferOf(data), startOf(data, offset), sizeOf(data, offset));
      else n.texImage2D(target, level, internal, w, h, border, format, type, data || 0, 0, 0);
    },
    texSubImage2D(target: number, level: number, x: number, y: number, w: any, h: any, format: any, type?: any, data?: any, offset = 0) {
      if (arguments.length < 9) return picture(target, level, 0, x, y, w, h, format);
      if (!isData(data)) return picture(target, level, 0, x, y, format, type, data);
      if (data && typeof data === 'object') n.texSubImage2D(target, level, x, y, w, h, format, type, bufferOf(data), startOf(data, offset), sizeOf(data, offset));
      else n.texSubImage2D(target, level, x, y, w, h, format, type, data || 0, 0, 0);
    },
    texImage3D(target: number, level: number, internal: number, w: number, h: number, d: number, border: number, format: number, type: number, data: any, offset = 0) {
      const p = isData(data) ? data : pixelsOf(data).data;
      if (p && typeof p === 'object') n.texImage3D(target, level, internal, w, h, d, border, format, type, bufferOf(p), startOf(p, offset), sizeOf(p, offset));
      else n.texImage3D(target, level, internal, w, h, d, border, format, type, p || 0, 0, 0);
    },
    texSubImage3D(target: number, level: number, x: number, y: number, z: number, w: number, h: number, d: number, format: number, type: number, data: any, offset = 0) {
      const p = isData(data) ? data : pixelsOf(data).data;
      if (p && typeof p === 'object') n.texSubImage3D(target, level, x, y, z, w, h, d, format, type, bufferOf(p), startOf(p, offset), sizeOf(p, offset));
      else n.texSubImage3D(target, level, x, y, z, w, h, d, format, type, p || 0, 0, 0);
    },
    compressedTexImage2D(target: number, level: number, internal: number, w: number, h: number, border: number, data: any, offset = 0, count = 0) {
      if (typeof data === 'number') n.compressedTexImage2D(target, level, internal, w, h, border, offset, 0, data);
      else n.compressedTexImage2D(target, level, internal, w, h, border, bufferOf(data), startOf(data, offset), sizeOf(data, offset, count));
    },
    compressedTexSubImage2D(target: number, level: number, x: number, y: number, w: number, h: number, format: number, data: any, offset = 0, count = 0) {
      if (typeof data === 'number') n.compressedTexSubImage2D(target, level, x, y, w, h, format, offset, 0, data);
      else n.compressedTexSubImage2D(target, level, x, y, w, h, format, bufferOf(data), startOf(data, offset), sizeOf(data, offset, count));
    },
    compressedTexImage3D(target: number, level: number, internal: number, w: number, h: number, d: number, border: number, data: any, offset = 0, count = 0) {
      if (typeof data === 'number') n.compressedTexImage3D(target, level, internal, w, h, d, border, offset, 0, data);
      else n.compressedTexImage3D(target, level, internal, w, h, d, border, bufferOf(data), startOf(data, offset), sizeOf(data, offset, count));
    },
    compressedTexSubImage3D(target: number, level: number, x: number, y: number, z: number, w: number, h: number, d: number, format: number, data: any, offset = 0, count = 0) {
      if (typeof data === 'number') n.compressedTexSubImage3D(target, level, x, y, z, w, h, d, format, offset, 0, data);
      else n.compressedTexSubImage3D(target, level, x, y, z, w, h, d, format, bufferOf(data), startOf(data, offset), sizeOf(data, offset, count));
    },
    getTexParameter: (target: number, name: number) => n.getTexParameter(target, name),
    getSamplerParameter: (o: GLObject, name: number) => n.getSamplerParameter(o.id, name),

    // ---- attributes
    getVertexAttrib(index: number, name: number) {
      if (name === c.CURRENT_VERTEX_ATTRIB) {
        const v = new Float32Array(4);
        n.getCurrentAttrib(index, v.buffer);
        return v;
      }
      const v = n.getVertexAttrib(index, name);
      if (name === c.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING) return known.buffer?.get(v) ?? null;
      return name === c.VERTEX_ATTRIB_ARRAY_ENABLED || name === c.VERTEX_ATTRIB_ARRAY_NORMALIZED || name === c.VERTEX_ATTRIB_ARRAY_INTEGER ? !!v : v;
    },
    getVertexAttribOffset: (index: number, name: number) => n.getVertexAttribOffset(index, name),

    // ---- state
    isEnabled: (name: number) => !!n.isEnabled(name),
    isContextLost: () => false,
    getContextAttributes: () => ({ ...attributes, depth: true, stencil: true, premultipliedAlpha: true, preserveDrawingBuffer: false, desynchronized: false, failIfMajorPerformanceCaveat: false, powerPreference: 'default' }),
    getQuery: (target: number, name: number) => (name === c.CURRENT_QUERY ? queries.get(target) ?? null : null),
    getQueryParameter: (o: GLObject, name: number) => (name === c.QUERY_RESULT_AVAILABLE ? !!n.getQueryParameter(o.id, name) : n.getQueryParameter(o.id, name)),
    getIndexedParameter(name: number, index: number) {
      const v = n.getIndexed(name, index);
      return name === c.UNIFORM_BUFFER_BINDING || name === c.TRANSFORM_FEEDBACK_BUFFER_BINDING ? known.buffer?.get(v) ?? null : v;
    },
    getParameter(name: number): any {
      if (name in bindings) return known[bindings[name]]?.get(n.getInteger(name)) ?? null;
      if (floats.has(name)) return n.getFloat(name);
      if (flags.has(name)) return !!n.getBoolean(name);
      if (masks.has(name)) return n.getInteger(name) >>> 0;
      if (large.has(name)) return n.getInteger64(name);
      if (name in floatLists) {
        const v = new Float32Array(4);
        n.getFloats(name, v.buffer);
        return v.slice(0, floatLists[name]);
      }
      if (name in intLists || name === c.COLOR_WRITEMASK) {
        const v = new Int32Array(4);
        n.getIntegers(name, v.buffer);
        return name === c.COLOR_WRITEMASK ? Array.from(v, Boolean) : v.slice(0, intLists[name]);
      }
      if (name === c.VERSION) return 'WebGL 2.0 (lupine)';
      if (name === c.SHADING_LANGUAGE_VERSION) return 'WebGL GLSL ES 3.00 (lupine)';
      if (name === c.VENDOR || name === c.RENDERER) return text('string', name);
      if (name === 0x9245 || name === 0x9246) return text('string', name - 0x9245 + c.VENDOR);
      if (name === c.MAX_ELEMENT_INDEX) return 0xffffffff;
      if (name === c.MAX_CLIENT_WAIT_TIMEOUT_WEBGL) return 0;
      if (name === c.UNPACK_COLORSPACE_CONVERSION_WEBGL) return c.BROWSER_DEFAULT_WEBGL;
      if (name === c.COMPRESSED_TEXTURE_FORMATS) return new Uint32Array(compressed);
      return n.getInteger(name);
    },
    getSupportedExtensions: () => Object.keys(extensions).filter(supports),
    getExtension(name: string) {
      if (!extensions[name] || !supports(name)) return null;
      const what = extensions[name][2];
      for (const k in what) if (k.startsWith('COMPRESSED_') && !compressed.includes(what[k])) compressed.push(what[k]);
      return what;
    },
  });

  const picture = (target: number, level: number, internal: number, x: number, y: number, format: number, type: number, source: any) => {
    const p = pixelsOf(source);
    n.texPicture(target, level, internal, x, y, p.width, p.height, format, type, bufferOf(p.data), startOf(p.data), p.data.byteLength);
  };
  const active = (kind: string, p: GLObject, i: number) => {
    const [size, type, ...name] = String(text('active', kind, p.id, i)).split(',');
    return { size: Number(size), type: Number(type), name: name.join(',') };
  };
  const compressed: number[] = [];
  let available: Set<string> | undefined;
  const supports = (name: string) => {
    available = available || new Set(String(text('string', EXTENSIONS)).split(' '));
    const [es, desktop] = extensions[name];
    const needed = available.has('es') ? es : desktop;
    return !needed || available.has(needed);
  };
  const queries = new Map<number, GLObject>();
  gl.beginQuery = (target: number, o: GLObject) => {
    queries.set(target, o);
    n.beginQuery(target, o.id);
  };
  gl.endQuery = (target: number) => {
    queries.delete(target);
    n.endQuery(target);
  };

  // lists of numbers that aren't typed arrays are copied into these
  const f32 = new Float32Array(4);
  for (const [type, List] of [['f', Float32Array], ['i', Int32Array], ['ui', Uint32Array]] as const) {
    for (let size = 1; size <= 4; size++) {
      const name = `uniform${size}${type}v`;
      const fn = n[name];
      const passed = passer(List);
      gl[name] = (location: number | null, v: any, offset = 0, count = 0) => {
        const p = passed(v);
        fn(location, p.buffer, p.start + offset * 4, (count || p.length - offset) * 4);
      };
      const attrib = `vertexAttrib${type === 'f' ? `${size}f` : `I4${type}`}`;
      if (type === 'f') gl[`${attrib}v`] = (index: number, v: ArrayLike<number>) => (f32.set(Array.from(v).slice(0, 4)), n[attrib](index, f32[0], f32[1], f32[2], f32[3]));
      else gl[`${attrib}v`] = (index: number, v: ArrayLike<number>) => n[attrib](index, v[0], v[1], v[2], v[3]);
      const clear = `clearBuffer${type}v`;
      gl[clear] = (target: number, buffer: number, v: any, offset = 0) => {
        const list = ArrayBuffer.isView(v) ? v : new List(v);
        n[clear](target, buffer, list.buffer, startOf(list, offset), sizeOf(list, offset));
      };
    }
  }
  for (const size of ['2', '3', '4', '2x3', '3x2', '2x4', '4x2', '3x4', '4x3']) {
    const fn = n[`uniformMatrix${size}fv`];
    const passed = passer(Float32Array);
    gl[`uniformMatrix${size}fv`] = (location: number | null, transpose: boolean, v: any, offset = 0, count = 0) => {
      const p = passed(v);
      fn(location, transpose, p.buffer, p.start + offset * 4, (count || p.length - offset) * 4);
    };
  }

  let [width, height] = [1, 1];
  const resize = (w: number, h: number) => {
    [width, height] = [Math.max(1, Math.floor(w) || 0), Math.max(1, Math.floor(h) || 0)];
    n.resize(width, height);
  };
  gl.canvas = {
    get width() {
      return width;
    },
    set width(v: number) {
      resize(v, height);
    },
    get height() {
      return height;
    },
    set height(v: number) {
      resize(width, v);
    },
    clientWidth: 0,
    clientHeight: 0,
    style: {},
    addEventListener() {},
    removeEventListener() {},
    getContext: () => gl,
  };
  return Object.defineProperties(gl, { drawingBufferWidth: { get: () => width }, drawingBufferHeight: { get: () => height } });
};
const EXTENSIONS = 0x1f03;

/** A typed array comes again and again, and asking it for its buffer takes longer than the call. */
const passer = (List: any) => {
  let last: any;
  const p = { buffer: null as any, start: 0, length: 0 };
  return (v: any) => {
    if (v === last) return p;
    const typed = ArrayBuffer.isView(v);
    const list: any = typed ? v : new List(v);
    last = typed ? v : undefined;
    p.buffer = list.buffer;
    p.start = list.byteOffset;
    p.length = list.length;
    return p;
  };
};

/** [0 float, 1 int, 2 unsigned, 3 bool; how many] */
const uniformType = (type: number): [number, number] => {
  const list: { [type: number]: [number, number] } = {
    [c.FLOAT]: [0, 1], [c.FLOAT_VEC2]: [0, 2], [c.FLOAT_VEC3]: [0, 3], [c.FLOAT_VEC4]: [0, 4], [c.INT_VEC2]: [1, 2], [c.INT_VEC3]: [1, 3], [c.INT_VEC4]: [1, 4], [c.UNSIGNED_INT]: [2, 1], [c.UNSIGNED_INT_VEC2]: [2, 2],
    [c.UNSIGNED_INT_VEC3]: [2, 3], [c.UNSIGNED_INT_VEC4]: [2, 4], [c.BOOL]: [3, 1], [c.BOOL_VEC2]: [3, 2], [c.BOOL_VEC3]: [3, 3], [c.BOOL_VEC4]: [3, 4], [c.FLOAT_MAT2]: [0, 4], [c.FLOAT_MAT3]: [0, 9], [c.FLOAT_MAT4]: [0, 16],
    [c.FLOAT_MAT2x3]: [0, 6], [c.FLOAT_MAT3x2]: [0, 6], [c.FLOAT_MAT2x4]: [0, 8], [c.FLOAT_MAT4x2]: [0, 8], [c.FLOAT_MAT3x4]: [0, 12], [c.FLOAT_MAT4x3]: [0, 12],
  };
  return list[type] || [1, 1];
};

export interface GLProps extends ViewProps {
  /** Once, when the view has its size. What is drawn appears when the app's code is done for now. */
  onContext: (gl: GLContext) => void;
  /** there is no WebGL 2 */
  onError?: (message: string) => void;
  /** default: true */
  antialias?: boolean;
  /** what is behind the view can be seen; default: false */
  alpha?: boolean;
}
/** A view with a WebGL 2 context. Children lie over the picture. */
export const GL = /* @__PURE__ */ withWeb(web.addGl, ({ onContext, onError, antialias = true, alpha = false, onLayout, children, ...props }: GLProps): VNode => {
  let gl: GLContext | undefined;
  let scale = 1;
  let size = { width: 0, height: 0 };
  let fitted = '';
  const fit = () => {
    if (!gl || !size.width || !size.height) return;
    const canvas = gl.canvas;
    const first = !fitted;
    // the app may have set another one
    if (first || fitted === `${canvas.width},${canvas.height}`) {
      const [width, height] = [Math.round(size.width * scale), Math.round(size.height * scale)];
      // the same size again: nothing (a canvas of the web clears itself)
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      fitted = `${canvas.width},${canvas.height}`;
    }
    if (!first) return;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.scissor(0, 0, canvas.width, canvas.height);
    onContext(gl);
  };
  const resized = (p: { x: number; y: number; width: number; height: number }) => {
    size = p;
    setClientSize();
    fit();
    onLayout?.(p);
  };
  // a real <canvas> knows it
  let own = false;
  const setClientSize = () => {
    if (!own) return;
    const canvas = gl!.canvas as any;
    for (const [name, value] of [['clientWidth', size.width], ['clientHeight', size.height]] as const) {
      try {
        canvas[name] = value;
      } catch {}
      if (canvas[name] !== value) Object.defineProperty(canvas, name, { value, writable: true, configurable: true });
    }
  };
  const opened = (p: string | { gl: GLContext; scale: number }) => {
    if (typeof p === 'string') {
      const [id, ratio] = p.split(',').map(Number);
      scale = ratio;
      gl = createContext(id, { antialias, alpha });
      own = true;
      setClientSize();
    } else {
      scale = p.scale;
      gl = p.gl;
      // a mini program's canvas on a phone doesn't know its size (the DevTools' does)
      own = !(Number((gl.canvas as any).clientWidth) > 0);
      setClientSize();
    }
    fit();
  };
  return View({
    ...props,
    onLayout: resized,
    children: [{ type: 'gl.view', native: true, $$typeof: VNODE, props: { pointerEvents: 'none', antialias, alpha, onContext: opened, onError, style: { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' } } }, children],
  });
});
