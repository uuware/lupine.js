// WebGL 2 without three.js: what is drawn is read back. Runs on native and in browsers.
import { createOffscreen, GLContext } from 'lupine.native.core';

type Check = (name: string, actual: unknown, expected?: unknown) => void;

export const program = (gl: GLContext, vertex: string, fragment: string): any => {
  const p = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`${gl.getShaderInfoLog(s)}\n${source}`);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
};
const es3 = '#version 300 es\nprecision highp float;\nprecision highp sampler2DArray;\nprecision highp sampler3D;\nprecision mediump sampler2DShadow;\nprecision highp usampler2D;\n';
// a quad that covers everything, uv from the bottom left
const quad = '#version 300 es\nout vec2 uv;\nvoid main() { uv = vec2(gl_VertexID & 1, gl_VertexID >> 1); gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }';

/** skipped: the names of checks that the platform can't pass, shown as skipped */
export const rawChecks = (gl: GLContext, check: Check, skipped: string[] = []) => {
  const counted = check;
  check = (name, actual, expected) => (skipped.includes(name) ? console.log(`TEST skip ${name}`) : counted(name, actual, expected));
  const pixel = (x: number, y: number) => {
    const p = new Uint8Array(4);
    gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
    return p.join();
  };
  const near = (expected: string, by = 2) => (actual: any) => String(actual).split(',').every((v, i) => Math.abs(Number(v) - Number(expected.split(',')[i])) <= by);
  const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
  const programs: { [source: string]: any } = {};
  /** draws one quad with a fragment shader */
  const paint = (fragment: string, uniforms: { [name: string]: number[] | number } = {}) => {
    const p = (programs[fragment] = programs[fragment] || program(gl, quad, `${es3}in vec2 uv;\n${fragment}`));
    gl.useProgram(p);
    for (const name in uniforms) {
      const at = gl.getUniformLocation(p, name);
      const v = uniforms[name];
      if (typeof v === 'number') gl.uniform1i(at, v);
      else gl[`uniform${v.length}fv`](at, v);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  const one = 'out vec4 color; uniform vec4 c; void main() { color = c; }';
  const textured = 'out vec4 color; uniform sampler2D t; void main() { color = texture(t, uv); }';
  const texture = (target: number = gl.TEXTURE_2D, filter: number = gl.NEAREST) => {
    const t = gl.createTexture();
    gl.bindTexture(target, t);
    for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(target, name, filter);
    for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(target, name, gl.CLAMP_TO_EDGE);
    return t;
  };
  /** a framebuffer with a texture */
  const target = (format: number, size = 8) => {
    const t = texture();
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, size, size);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, f };
  };
  const group = (name: string, fn: () => void) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    try {
      fn();
    } catch (e: any) {
      check(name, `error: ${e.stack || e}`);
    }
    const error = gl.getError();
    if (error) check(`${name}: error`, `0x${error.toString(16)}`, 0);
    for (const n of [gl.BLEND, gl.DEPTH_TEST, gl.STENCIL_TEST, gl.SCISSOR_TEST]) gl.disable(n);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  };

  group('context', () => {
    check('version', String(gl.getParameter(gl.VERSION)).startsWith('WebGL 2.0'));
    check('size', w > 50 && h > 50 && w === gl.canvas.width && h === gl.canvas.height);
    check('attributes', gl.getContextAttributes().antialias, true);
    check('not lost', gl.isContextLost(), false);
    check('viewport', gl.getParameter(gl.VIEWPORT).join(), `0,0,${w},${h}`);
    check('limits', gl.getParameter(gl.MAX_TEXTURE_SIZE) >= 2048 && gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) >= 8 && gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS) >= 128 && gl.getParameter(gl.MAX_VARYING_VECTORS) >= 8);
    check('precision', gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT).precision > 0);
    check('samples', gl.getParameter(gl.SAMPLES) > 1);
    check('bits', [gl.RED_BITS, gl.DEPTH_BITS, gl.STENCIL_BITS].map((n) => gl.getParameter(n)).join(), '8,24,8');
    gl.clearColor(0.25, 0.5, 0.75, 1);
    check('state', [...gl.getParameter(gl.COLOR_CLEAR_VALUE)].join(), '0.25,0.5,0.75,1');
    gl.colorMask(true, false, true, true);
    check('color mask', gl.getParameter(gl.COLOR_WRITEMASK).join(), 'true,false,true,true');
    gl.colorMask(true, true, true, true);
    check('flags', [gl.getParameter(gl.DEPTH_WRITEMASK), gl.getParameter(gl.BLEND), gl.isEnabled(gl.DITHER)].join(), 'true,false,true');
    check('default framebuffer', gl.getParameter(gl.FRAMEBUFFER_BINDING), null);
    check('framebuffer is complete', gl.checkFramebufferStatus(gl.FRAMEBUFFER), gl.FRAMEBUFFER_COMPLETE);
    check('unknown extension', gl.getExtension('no_such'), null);
    check('anisotropy', gl.getExtension('EXT_texture_filter_anisotropic') === null || gl.getParameter(0x84ff) >= 2);
  });

  group('clear', () => {
    gl.clearColor(1, 0.5, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    check('clear', pixel(5, 5), near('255,128,0,255', 1));
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, 10, 10);
    gl.clearColor(0, 0, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    check('scissor', `${pixel(5, 5)} ${pixel(15, 5)}`, (v: string) => v.startsWith('0,0,255,255 255,'));
  });

  group('triangle', () => {
    const p = program(gl, '#version 300 es\nin vec2 at; in vec3 tint; out vec3 c; uniform mat4 m; void main() { c = tint; gl_Position = m * vec4(at, 0.0, 1.0); }', `${es3}in vec3 c; out vec4 color; void main() { color = vec4(c, 1.0); }`);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, 0, 0, 1, -1, 0, 1, 0, 0, 1, 0, 0, 1]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(p, 'at');
    const tint = gl.getAttribLocation(p, 'tint');
    for (const [i, n, offset] of [[at, 2, 0], [tint, 3, 8]]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, 20, offset);
    }
    gl.useProgram(p);
    const m = gl.getUniformLocation(p, 'm');
    gl.uniformMatrix4fv(m, false, new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const [a, b, c] = [pixel(Math.round(w * 0.1), 3), pixel(Math.round(w * 0.9), 3), pixel(Math.round(w / 2), Math.round(h * 0.9))].map((v) => v.split(',').map(Number));
    check('colors at the corners', `${a} ${b} ${c}`, () => a[0] > 200 && b[1] > 200 && c[2] > 200);
    check('outside of it', pixel(3, h - 5), '0,0,0,255');
    let soft = 0;
    for (let x = 0; x < w / 2; x++) if (near('0,0,0,255', 4)(pixel(x, Math.round(h / 2))) === false && pixel(x, Math.round(h / 2)).split(',').slice(0, 3).reduce((s, v) => s + Number(v), 0) < 200) soft++;
    check('antialias', soft > 0);
    check('active attributes', gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES), 2);
    const u = gl.getActiveUniform(p, 0);
    check('active uniform', `${u.name} ${u.size} ${u.type === gl.FLOAT_MAT4}`, 'm 1 true');
    check('no such uniform', gl.getUniformLocation(p, 'none'), null);
    gl.uniform1f(null, 1);
    check('uniform value', gl.getUniform ? [...gl.getUniform(p, m)].join() : 'no getUniform', '1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1');
    check('current program', gl.getParameter(gl.CURRENT_PROGRAM) === p);
    check('buffer of an attribute', gl.getVertexAttrib(at, gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING) === buffer);
    check('attribute is enabled', gl.getVertexAttrib(at, gl.VERTEX_ATTRIB_ARRAY_ENABLED), true);
    const back = new Float32Array(3);
    gl.getBufferSubData(gl.ARRAY_BUFFER, 8, back);
    check('buffer data', back.join(), '1,0,0');
    gl.bufferSubData(gl.ARRAY_BUFFER, 8, new Float32Array([9, 9, 0.5, 0.25, 0.125, 9]), 2, 3);
    gl.getBufferSubData(gl.ARRAY_BUFFER, 8, back);
    check('part of a buffer', back.join(), '0.5,0.25,0.125');
    gl.deleteBuffer(buffer);
    check('deleted', gl.isBuffer(buffer), false);
    for (const i of [at, tint]) gl.disableVertexAttribArray(i);
  });

  group('errors', () => {
    const s = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(s, `${es3}out vec4 color;\nvoid main() { color = nothing; }`);
    gl.compileShader(s);
    check('shader error', gl.getShaderParameter(s, gl.COMPILE_STATUS), false);
    check('its message', gl.getShaderInfoLog(s), (v: string) => /nothing/.test(v));
    check('shader source', gl.getShaderSource(s).endsWith('nothing; }'));
    gl.enable(0x1234);
    check('getError', gl.getError(), gl.INVALID_ENUM);
    check('no error any more', gl.getError(), gl.NO_ERROR);
    let failed = '';
    try {
      program(gl, '#version 300 es\nvoid main() { gl_Position = vec4(0.0); }', `${es3}in vec4 missing; out vec4 color; void main() { color = missing; }`);
    } catch (e: any) {
      failed = String(e.message);
    }
    check('link error', failed.length > 0);
  });

  group('textures', () => {
    const data = new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 0, 255]);
    const corners = () => {
      paint(textured, { t: 0 });
      return [pixel(2, 2), pixel(w - 3, 2), pixel(2, h - 3), pixel(w - 3, h - 3)].join(' ');
    };
    const [red, green, blue, yellow] = ['255,0,0,255', '0,255,0,255', '0,0,255,255', '255,255,0,255'];
    texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 2, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    check('texture', corners(), `${red} ${green} ${blue} ${yellow}`);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 2, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    check('upside down', corners(), `${blue} ${yellow} ${red} ${green}`);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1, 2, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 255, 0, 255, 255, 0, 0, 255]));
    check('a part, upside down', corners(), `${red} ${yellow} ${green} ${green}`);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([200, 100, 50, 128]));
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    paint('out vec4 color; uniform sampler2D t; void main() { color = vec4(texture(t, uv).rgb, 1.0); }', { t: 0 });
    check('premultiplied', pixel(2, 2), near('100,50,25,255'));
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 3, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([10, 20, 30, 40, 50, 60, 70, 80, 90]));
    paint(textured, { t: 0 });
    check('rgb', pixel(w - 2, 2), '70,80,90,255');
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    const list: [string, number, number[], string][] = [['luminance', gl.LUMINANCE, [77], '77,77,77,255'], ['luminance alpha', gl.LUMINANCE_ALPHA, [77, 255], '77,77,77,255'], ['alpha', gl.ALPHA, [255], '0,0,0,255']];
    for (const [name, format, v, expected] of list) {
      texture();
      gl.texImage2D(gl.TEXTURE_2D, 0, format, 1, 1, 0, format, gl.UNSIGNED_BYTE, new Uint8Array(v.concat([0, 0, 0])));
      paint(textured, { t: 0 });
      check(name, pixel(2, 2), expected);
    }
    texture();
    gl.texStorage2D(gl.TEXTURE_2D, 3, gl.RGBA8, 4, 4);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_NEAREST);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 4, 4, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(64).map((_, i) => (i % 4 === 3 ? 255 : i >= 32 ? 200 : 100)));
    gl.generateMipmap(gl.TEXTURE_2D);
    paint('out vec4 color; uniform sampler2D t; void main() { color = textureLod(t, uv, 2.0); }', { t: 0 });
    check('mipmaps', pixel(2, 2), near('150,150,150,255', 3));
    texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([188, 188, 188, 255]));
    paint(textured, { t: 0 });
    check('sRGB texture', pixel(2, 2), near('128,128,128,255'));

    const layers = texture(gl.TEXTURE_2D_ARRAY);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, 1, 1, 2);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 1, 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([1, 2, 3, 255]));
    paint('out vec4 color; uniform sampler2DArray t; void main() { color = texture(t, vec3(uv, 1.0)); }', { t: 0 });
    check('array texture', pixel(2, 2), '1,2,3,255');
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    gl.deleteTexture(layers);
    texture(gl.TEXTURE_3D);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, 1, 1, 2, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0]).fill(90, 4, 5));
    gl.bindTexture(gl.TEXTURE_3D, null);
    texture(gl.TEXTURE_CUBE_MAP);
    for (let i = 0; i < 6; i++) gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([i * 20, 0, 0, 255]));
    paint('out vec4 color; uniform samplerCube t; void main() { color = texture(t, vec3(0.0, -1.0, 0.0)); }', { t: 0 });
    check('cube map', pixel(2, 2), '60,0,0,255');
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8UI, 1, 1, 0, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, new Uint8Array([7, 0, 0, 0]));
    paint('out vec4 color; uniform usampler2D t; void main() { color = vec4(texelFetch(t, ivec2(0), 0).r == 7u ? 1.0 : 0.0, 0.0, 0.0, 1.0); }', { t: 0 });
    check('integer texture', pixel(2, 2), '255,0,0,255');
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 4, 4, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    check('too few bytes', gl.getError(), gl.INVALID_OPERATION);
  });

  group('pictures', () => {
    const canvas = createOffscreen(8, 8) as any;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ff0000';
    ctx.fillRect(0, 0, 8, 4);
    ctx.fillStyle = 'rgba(0,0,255,0.5)';
    ctx.fillRect(0, 4, 8, 4);
    texture();
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    paint(textured, { t: 0 });
    check('canvas: top', pixel(2, h - 3), '255,0,0,255');
    gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D), 0);
    check('canvas: below, not premultiplied', pixel(2, 1), near('0,0,255,128'));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    texture();
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.SRGB8_ALPHA8, 8, 8);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    paint(textured, { t: 0 });
    check('canvas into a part', pixel(2, h - 3), '255,0,0,255');
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, canvas);
    paint(textured, { t: 0 });
    check('canvas as rgb', pixel(2, 2), '255,0,0,255');
  });

  group('framebuffers', () => {
    // the simulator of iOS only has the second one
    const floats = gl.getExtension('EXT_color_buffer_float') !== null;
    check('EXT_color_buffer_half_float', floats || gl.getExtension('EXT_color_buffer_half_float') !== null);
    const list: [string, number][] = [['half float', gl.RGBA16F]];
    if (floats) list.push(['float', gl.RGBA32F]);
    for (const [name, format] of list) {
      target(format);
      check(`${name}: complete`, gl.checkFramebufferStatus(gl.FRAMEBUFFER), gl.FRAMEBUFFER_COMPLETE);
      gl.viewport(0, 0, 8, 8);
      paint(one, { c: [2.5, -1, 0.5, 8] });
      const v = new Float32Array(4);
      gl.readPixels(1, 1, 1, 1, gl.RGBA, gl.FLOAT, v);
      check(`${name}: values`, v.join(), '2.5,-1,0.5,8');
    }
    target(gl.SRGB8_ALPHA8);
    paint(one, { c: [0.5, 0.5, 0.5, 1] });
    check('sRGB target', pixel(1, 1), near('188,188,188,255'));

    const samples = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA8, gl.SAMPLES);
    check('samples of a format', samples[0] >= 4);
    const multi = gl.createFramebuffer();
    const color = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, color);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.RGBA8, 8, 8);
    gl.bindFramebuffer(gl.FRAMEBUFFER, multi);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
    const depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.DEPTH24_STENCIL8, 8, 8);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, depth);
    check('multisample: complete', gl.checkFramebufferStatus(gl.FRAMEBUFFER), gl.FRAMEBUFFER_COMPLETE);
    paint(one, { c: [0, 1, 0, 1] });
    const single = target(gl.RGBA8);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, multi);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, single.f);
    gl.blitFramebuffer(0, 0, 8, 8, 0, 0, 8, 8, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, single.f);
    check('multisample: resolved', pixel(3, 3), '0,255,0,255');
    check('attachment', gl.getFramebufferAttachmentParameter(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.FRAMEBUFFER_ATTACHMENT_OBJECT_NAME) === single.t);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, multi);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.DEPTH_STENCIL_ATTACHMENT]);

    // two at once
    const many = gl.createFramebuffer();
    const list2 = [texture(), texture()];
    list2.forEach((t, i) => {
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 8, 8);
      gl.bindFramebuffer(gl.FRAMEBUFFER, many);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
    });
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    paint('layout(location = 0) out vec4 a; layout(location = 1) out vec4 b; void main() { a = vec4(1.0, 0.0, 0.0, 1.0); b = vec4(0.0, 0.0, 1.0, 1.0); }');
    gl.readBuffer(gl.COLOR_ATTACHMENT1);
    check('two targets', pixel(1, 1), '0,0,255,255');
    gl.deleteFramebuffer(many);
    check('deleting goes back to the default one', gl.getParameter(gl.FRAMEBUFFER_BINDING), null);
    gl.drawBuffers([gl.BACK]);
    gl.readBuffer(gl.BACK);
    gl.viewport(0, 0, w, h);
    paint(one, { c: [0, 1, 1, 1] });
    check('default framebuffer again', pixel(1, 1), '0,255,255,255');

    // a depth texture as a shadow map
    const map = texture(gl.TEXTURE_2D, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, 8, 8, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    const shadow = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadow);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, map, 0);
    gl.drawBuffers([gl.NONE]);
    gl.clearDepth(0.5);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.clearDepth(1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    paint('out vec4 color; uniform sampler2DShadow t; void main() { color = vec4(texture(t, vec3(0.5, 0.5, 0.4)), texture(t, vec3(0.5, 0.5, 0.6)), 0.0, 1.0); }', { t: 0 });
    check('shadow map', pixel(2, 2), '255,0,0,255');

    const copy = texture();
    gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, 0, 0, 4, 4, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, copy, 0);
    check('copy of the default framebuffer', pixel(1, 1), '255,0,0,255');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  });

  group('drawing', () => {
    const p = program(gl, '#version 300 es\nlayout(location = 0) in vec2 at; layout(location = 1) in vec2 move; layout(location = 2) in vec4 tint; flat out vec4 c; void main() { c = tint; gl_Position = vec4(at * 0.4 + move, 0.0, 1.0); }', `${es3}flat in vec4 c; out vec4 color; void main() { color = c; }`);
    gl.useProgram(p);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const put = (i: number, data: any, n: number, type: number, normalized: boolean, divisor: number) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, type, normalized, 0, 0);
      gl.vertexAttribDivisor(i, divisor);
    };
    put(0, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), 2, gl.FLOAT, false, 0);
    put(1, new Float32Array([-0.5, -0.5, 0.5, 0.5]), 2, gl.FLOAT, false, 1);
    put(2, new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255]), 4, gl.UNSIGNED_BYTE, true, 1);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0xffff, 2, 1, 3]), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    check('no vertex array', gl.getParameter(gl.VERTEX_ARRAY_BINDING), null);
    gl.bindVertexArray(vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 2);
    const at = (x: number, y: number) => pixel(Math.round(w * x), Math.round(h * y));
    check('instances', `${at(0.25, 0.25)} ${at(0.75, 0.75)} ${at(0.75, 0.25)}`, '255,0,0,255 0,255,0,255 0,0,0,255');
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawElementsInstanced(gl.TRIANGLE_STRIP, 7, gl.UNSIGNED_SHORT, 0, 1);
    check('indices with a restart', `${at(0.1, 0.1)} ${at(0.4, 0.4)} ${at(0.75, 0.75)}`, '255,0,0,255 255,0,0,255 0,0,0,255');
    gl.bindVertexArray(null);

    const block = program(gl, quad, `${es3}layout(std140) uniform Look { vec4 a; vec4 b; }; out vec4 color; void main() { color = a + b; }`);
    gl.useProgram(block);
    const buffer = gl.createBuffer();
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, buffer);
    gl.bufferData(gl.UNIFORM_BUFFER, new Float32Array([1, 0, 0, 0.5, 0, 0, 1, 0.5]), gl.DYNAMIC_DRAW);
    const index = gl.getUniformBlockIndex(block, 'Look');
    gl.uniformBlockBinding(block, index, 1);
    check('block size', gl.getActiveUniformBlockParameter(block, index, gl.UNIFORM_BLOCK_DATA_SIZE), 32);
    check('block name', gl.getActiveUniformBlockName(block, index), 'Look');
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    check('uniform buffer', pixel(2, 2), '255,0,255,255');
    check('indexed parameter', gl.getIndexedParameter(gl.UNIFORM_BUFFER_BINDING, 1) === buffer);

    const points = program(gl, '#version 300 es\nvoid main() { gl_PointSize = 20.0; gl_Position = vec4(0.0, 0.0, 0.0, 1.0); }', `${es3}out vec4 color; void main() { color = vec4(gl_PointCoord.y > 0.5 ? 1.0 : 0.0, 1.0, 0.0, 1.0); }`);
    gl.useProgram(points);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, 1);
    const [cx, cy] = [Math.round(w / 2), Math.round(h / 2)];
    check('points', `${pixel(cx, cy - 6)} ${pixel(cx, cy + 6)} ${pixel(cx + 14, cy)}`, '255,255,0,255 0,255,0,255 0,0,0,255');

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    paint(one, { c: [1, 0, 0, 0.5] });
    paint(one, { c: [0, 0, 1, 1] });
    check('additive blending', pixel(2, 2), near('128,0,255,255'));
    gl.disable(gl.BLEND);

    const deep = 'out vec4 color; uniform vec4 c; uniform vec2 z; void main() { gl_FragDepth = z.x; color = c; }';
    gl.enable(gl.DEPTH_TEST);
    paint(deep, { c: [1, 0, 0, 1], z: [0.3, 0] });
    paint(deep, { c: [0, 1, 0, 1], z: [0.6, 0] });
    check('depth test', pixel(2, 2), '255,0,0,255');
    gl.depthFunc(gl.ALWAYS);
    gl.disable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(gl.ALWAYS, 1, 255);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, 8, 8);
    paint(one, { c: [0, 0, 0, 1] });
    gl.disable(gl.SCISSOR_TEST);
    gl.stencilFunc(gl.EQUAL, 1, 255);
    paint(one, { c: [1, 1, 1, 1] });
    check('stencil', `${pixel(2, 2)} ${pixel(20, 20)}`, '255,255,255,255 255,0,0,255');
    gl.disable(gl.STENCIL_TEST);

    const query = gl.createQuery();
    gl.beginQuery(gl.ANY_SAMPLES_PASSED, query);
    paint(one, { c: [1, 1, 1, 1] });
    gl.endQuery(gl.ANY_SAMPLES_PASSED);
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    check('sync', gl.isSync(sync));
    gl.deleteSync(sync);

    // a shader of WebGL 1
    const old = program(gl, 'attribute vec2 at; varying vec2 v; void main() { v = at; gl_Position = vec4(at, 0.0, 1.0); }', 'precision mediump float; varying vec2 v; uniform sampler2D t; void main() { gl_FragColor = texture2D(t, v) * vec4(1.0, 0.5, 1.0, 1.0); }');
    gl.useProgram(old);
    texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(old, 'at');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    check('shader of WebGL 1', pixel(2, 2), near('255,128,255,255'));
    gl.disableVertexAttribArray(a);
  });

  group('transform feedback', () => {
    const p = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, '#version 300 es\nout float v; void main() { v = float(gl_VertexID) * 2.0; gl_Position = vec4(0.0); }'], [gl.FRAGMENT_SHADER, `${es3}out vec4 color; void main() { color = vec4(0.0); }`]] as const) {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.transformFeedbackVaryings(p, ['v'], gl.SEPARATE_ATTRIBS);
    gl.linkProgram(p);
    check('varying', gl.getTransformFeedbackVarying(p, 0).name, 'v');
    gl.useProgram(p);
    const feedback = gl.createTransformFeedback();
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, feedback);
    const buffer = gl.createBuffer();
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, buffer);
    gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER, 16, gl.STREAM_READ);
    gl.enable(gl.RASTERIZER_DISCARD);
    gl.beginTransformFeedback(gl.POINTS);
    gl.drawArrays(gl.POINTS, 0, 4);
    gl.endTransformFeedback();
    gl.disable(gl.RASTERIZER_DISCARD);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const v = new Float32Array(4);
    gl.getBufferSubData(gl.ARRAY_BUFFER, 0, v);
    check('transform feedback', v.join(), '0,2,4,6');
  });

  // what is left to be seen: four colors and a triangle
  group('picture', () => {
    texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 2, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 0, 0, 255, 0, 160, 0, 255, 0, 0, 255, 255, 255, 220, 0, 255]));
    paint(textured, { t: 0 });
    const p = program(gl, '#version 300 es\nvoid main() { gl_Position = vec4(gl_VertexID == 1 ? 0.6 : -0.6, gl_VertexID == 2 ? 0.6 : -0.6, 0.0, 1.0); }', `${es3}out vec4 color; void main() { color = vec4(1.0); }`);
    gl.useProgram(p);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  });
};
