import { inOrder, Node, Pen, place, Transform } from './nodes';
import type { Page, Texture } from './textures';

// Everything with a picture goes into one list of numbers: ten for each quad (where its corners lie, the part of the page,
// color, page). A stage of a thousand sprites from up to eight pages is one draw call.

const quads = 4096;
const words = 10;
const units = 8;

const vertex = `#version 300 es
layout(location=0) in vec4 axes; layout(location=1) in vec2 at; layout(location=2) in vec4 part; layout(location=3) in vec4 color; layout(location=4) in uvec4 what;
uniform vec2 view; out vec2 uv; out vec4 tint; flat out uint page; flat out float light;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 p = at + axes.xy * corner.x + axes.zw * corner.y;
  gl_Position = vec4(p.x / view.x * 2. - 1., 1. - p.y / view.y * 2., 0., 1.);
  uv = part.xy + part.zw * corner; tint = vec4(color.rgb * color.a, color.a); page = what.x; light = float(what.y);
}`;
const fragment = `#version 300 es
precision mediump float; uniform sampler2D pages[${units}]; in highp vec2 uv; in vec4 tint; flat in uint page; flat in float light; out vec4 result;
void main() {
  vec4 c;
  ${Array.from({ length: units }, (_, i) => `${i ? 'else ' : ''}if (page == ${i}u) c = texture(pages[${i}], uv);`).join('\n  ')}
  c *= tint; result = vec4(c.rgb, c.a * (1. - light));
}`;
const meshVertex = `#version 300 es
layout(location=0) in vec2 place; layout(location=1) in vec2 part; uniform vec2 view; uniform vec4 axes; uniform vec2 at; uniform vec4 area; out vec2 uv;
void main() {
  vec2 p = axes.xy * place.x + axes.zw * place.y + at;
  gl_Position = vec4(p.x / view.x * 2. - 1., 1. - p.y / view.y * 2., 0., 1.); uv = area.xy + area.zw * part;
}`;
const meshFragment = `#version 300 es
precision mediump float; uniform sampler2D page; uniform vec4 tint; uniform float plain; in highp vec2 uv; out vec4 result;
void main() { result = (plain > .5 ? vec4(1.) : texture(page, uv)) * tint; }`;

const shadeVertex = `#version 300 es
layout(location=0) in vec2 corner; uniform vec2 view; uniform vec4 axes; uniform vec2 at; out vec2 uv;
void main() {
  vec2 p = axes.xy * corner.x + axes.zw * corner.y + at;
  gl_Position = vec4(p.x / view.x * 2. - 1., 1. - p.y / view.y * 2., 0., 1.); uv = corner;
}`;
/** the program of a Shader around its function */
export const shadeFragment = (source: string) => `#version 300 es
precision highp float; precision highp int; uniform sampler2D page; uniform vec4 area; uniform vec2 size; uniform float faint; uniform float bare; in vec2 uv; out vec4 result;
vec4 picture(vec2 at) { return bare > .5 ? vec4(0.) : texture(page, area.xy + area.zw * clamp(at, 0., 1.)); }
${source}
void main() { result = shade(uv) * faint; }`;

/** frames per second, ms of JS for a frame, draw calls, quads: of the last second, for tests */
export const stageStats = { fps: 0, ms: 0, calls: 0, quads: 0 };

export const createRenderer = (gl: any) => {
  const build = (vs: string, fs: string) => {
    const program = gl.createProgram();
    const shaders = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, source]) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      return shader;
    });
    gl.linkProgram(program);
    // not asked before: a program that is known from last time needs no compiled shaders
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error([...shaders.map((s) => gl.getShaderInfoLog(s)), gl.getProgramInfoLog(program)].filter(Boolean).join('\n'));
    shaders.forEach((s) => gl.deleteShader(s));
    return program;
  };
  const program = build(vertex, fragment);
  const meshProgram = build(meshVertex, meshFragment);
  const uniforms = (p: any, names: string[]) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)]));
  const u = uniforms(program, ['view']);
  const mu = uniforms(meshProgram, ['view', 'axes', 'at', 'area', 'tint', 'plain', 'page']);
  gl.useProgram(program);
  gl.uniform1iv(gl.getUniformLocation(program, 'pages'), new Int32Array(units).map((_, i) => i));

  const data = new ArrayBuffer(quads * words * 4);
  const [f32, u32, u16] = [new Float32Array(data), new Uint32Array(data), new Uint16Array(data)];
  const buffer = gl.createBuffer();
  const array = gl.createVertexArray();
  gl.bindVertexArray(array);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  const stride = words * 4;
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, stride, 0);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 16);
  gl.vertexAttribPointer(2, 4, gl.UNSIGNED_SHORT, true, stride, 24);
  gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, stride, 32);
  gl.vertexAttribIPointer(4, 4, gl.UNSIGNED_BYTE, stride, 36);
  for (let i = 0; i < 5; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribDivisor(i, 1);
  }
  gl.bindVertexArray(null);

  // meshes keep their buffers while they are drawn
  const meshes = new WeakMap<Float32Array, { array: any; place: any; part: any; index: any; version: number }>();
  // programs of the game's own, by their source
  interface Own {
    program: any;
    u: any;
    set: { [name: string]: (v: any) => void };
    /** what the program was told last */
    now: { w: number; h: number; alpha: number; bare: boolean | null; page: Page | null };
  }
  const shaders = new Map<string, Own>();
  /** the one that was used just before, nothing else since */
  let shading: Own | null = null;
  let corners: { array: any } | null = null;
  const shaderOf = (source: string) => {
    let own = shaders.get(source);
    if (own) return own;
    const p = build(shadeVertex, shadeFragment(source));
    const set: { [name: string]: (v: any) => void } = {};
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
      const { name, type, size } = gl.getActiveUniform(p, i);
      const at = gl.getUniformLocation(p, name);
      const width = type === gl.FLOAT_VEC2 ? 2 : type === gl.FLOAT_VEC3 ? 3 : type === gl.FLOAT_VEC4 ? 4 : 1;
      const all = new Float32Array(width * size);
      const put = `uniform${width}fv`;
      if (type === gl.FLOAT || width > 1)
        set[name.replace(/\[0\]$/, '')] = (v) => {
          if (typeof v === 'number') all[0] = v;
          else all.set(v.length > all.length ? v.slice(0, all.length) : v);
          gl[put](at, all);
        };
    }
    own = { program: p, u: uniforms(p, ['view', 'axes', 'at', 'area', 'size', 'faint', 'bare', 'page']), set, now: { w: -1, h: -1, alpha: -1, bare: null, page: null } };
    shaders.set(source, own);
    return own;
  };
  const cornersOf = () => {
    if (corners) return corners.array;
    const made = gl.createVertexArray();
    gl.bindVertexArray(made);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    corners = { array: made };
    return made;
  };
  let n = 0;
  let calls = 0;
  let drawn = 0;
  let pages: Page[] = [];
  let view = { width: 1, height: 1 };
  let ratio = 1;

  const flush = () => {
    if (!n) return;
    shading = null;
    gl.useProgram(program);
    gl.uniform2f(u.view, view.width, view.height);
    pages.forEach((p, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, p.gl);
    });
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    // new memory each time: the graphics card may still draw from what was written before, and phones of Apple wait for it
    gl.bufferData(gl.ARRAY_BUFFER, f32, gl.STREAM_DRAW, 0, n * words);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.bindVertexArray(null);
    calls++;
    drawn += n;
    n = 0;
    pages = [];
  };
  const pageOf = (p: Page) => {
    const last = pages.length - 1;
    if (last >= 0 && pages[last] === p) return last;
    let i = pages.indexOf(p);
    if (i < 0) {
      if (pages.length === units) flush();
      i = pages.push(p) - 1;
    }
    return i;
  };
  const pen: Pen = {
    quad(t: Texture, m: Transform, x, y, w, h, color, alpha, add, part) {
      if (n === quads) flush();
      const page = pageOf(t.page);
      const i = n++ * words;
      f32[i] = m.a * w;
      f32[i + 1] = m.b * w;
      f32[i + 2] = m.c * h;
      f32[i + 3] = m.d * h;
      f32[i + 4] = m.a * x + m.c * y + m.tx;
      f32[i + 5] = m.b * x + m.d * y + m.ty;
      const size = t.page.size;
      const pw = 65535 / size.w;
      const ph = 65535 / size.h;
      const k = i * 2 + 12;
      if (part) {
        u16[k] = (t.x + part.u * t.w) * pw;
        u16[k + 1] = (t.y + part.v * t.h) * ph;
        u16[k + 2] = part.w * t.w * pw;
        u16[k + 3] = part.h * t.h * ph;
      } else {
        u16[k] = t.x * pw;
        u16[k + 1] = t.y * ph;
        u16[k + 2] = t.w * pw;
        u16[k + 3] = t.h * ph;
      }
      // r, g, b, a as bytes one after the other
      u32[i + 8] = (((alpha * 255) & 255) << 24) | ((color & 255) << 16) | (color & 0xff00) | ((color >> 16) & 255);
      u32[i + 9] = page | (add ? 256 : 0);
    },
    mesh(t, m, vertices, uvs, indices, color, alpha, _add, version) {
      flush();
      shading = null;
      let own = meshes.get(vertices);
      const fresh = !own;
      if (!own) {
        own = { array: gl.createVertexArray(), place: gl.createBuffer(), part: gl.createBuffer(), index: gl.createBuffer(), version: 0 };
        meshes.set(vertices, own);
      }
      gl.bindVertexArray(own.array);
      if (own.version !== version) {
        own.version = version;
        gl.bindBuffer(gl.ARRAY_BUFFER, own.place);
        gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
        if (fresh) {
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, own.part);
        gl.bufferData(gl.ARRAY_BUFFER, uvs ?? new Float32Array(vertices.length), gl.DYNAMIC_DRAW);
        if (fresh) {
          gl.enableVertexAttribArray(1);
          gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
        }
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, own.index);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.DYNAMIC_DRAW);
      }
      gl.useProgram(meshProgram);
      gl.uniform2f(mu.view, view.width, view.height);
      gl.uniform4f(mu.axes, m.a, m.b, m.c, m.d);
      gl.uniform2f(mu.at, m.tx, m.ty);
      gl.uniform1f(mu.plain, t ? 0 : 1);
      gl.uniform1i(mu.page, 0);
      if (t) {
        gl.uniform4f(mu.area, t.x / t.page.size.w, t.y / t.page.size.h, t.w / t.page.size.w, t.h / t.page.size.h);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, t.page.gl);
      }
      gl.uniform4f(mu.tint, (((color >> 16) & 255) / 255) * alpha, (((color >> 8) & 255) / 255) * alpha, ((color & 255) / 255) * alpha, alpha);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
      gl.bindVertexArray(null);
      calls++;
    },
    shade(source, t, m, x, y, w, h, values, alpha) {
      flush();
      const own = shaderOf(source);
      const { u: v, now } = own;
      // several one after the other: what stays the same is not said again
      if (shading !== own) {
        gl.bindVertexArray(cornersOf());
        gl.useProgram(own.program);
        gl.uniform2f(v.view, view.width, view.height);
        gl.uniform1i(v.page, 0);
        gl.activeTexture(gl.TEXTURE0);
        shading = own;
        now.page = null;
      }
      gl.uniform4f(v.axes, m.a * w, m.b * w, m.c * h, m.d * h);
      gl.uniform2f(v.at, m.a * x + m.c * y + m.tx, m.b * x + m.d * y + m.ty);
      if (now.w !== w || now.h !== h) gl.uniform2f(v.size, (now.w = w), (now.h = h));
      if (now.alpha !== alpha) gl.uniform1f(v.faint, (now.alpha = alpha));
      if (now.bare !== !t) gl.uniform1f(v.bare, (now.bare = !t) ? 1 : 0);
      if (t) {
        gl.uniform4f(v.area, t.x / t.page.size.w, t.y / t.page.size.h, t.w / t.page.size.w, t.h / t.page.size.h);
        if (now.page !== t.page) gl.bindTexture(gl.TEXTURE_2D, (now.page = t.page).gl);
      }
      for (const name in values) own.set[name]?.(values[name]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      calls++;
    },
    direct(paint, m, alpha) {
      flush();
      shading = null;
      paint({ gl, world: m, alpha, width: view.width, height: view.height, ratio });
      gl.bindVertexArray(null);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      calls++;
    },
  };

  // rectangles in pixels of the picture, from its bottom
  let clips: number[][] = [];
  const cut = (r: number[] | undefined) => {
    if (!r) return gl.disable(gl.SCISSOR_TEST);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(r[0], r[1], Math.max(0, r[2] - r[0]), Math.max(0, r[3] - r[1]));
  };
  const walk = (node: Node, up: Transform, alpha: number) => {
    if (!node.visible) return;
    const a = alpha * node.alpha;
    place(node, up);
    // its place is needed for touches, but nothing of it is seen
    if (a <= 0.002) return;
    if (node.clip) {
      flush();
      const [p, q] = [node.toStage(node.clip.x, node.clip.y), node.toStage(node.clip.x + node.clip.w, node.clip.y + node.clip.h)];
      const last = clips[clips.length - 1] ?? [0, 0, Infinity, Infinity];
      const H = gl.drawingBufferHeight;
      clips.push([Math.max(last[0], Math.round(Math.min(p.x, q.x) * ratio)), Math.max(last[1], Math.round(H - Math.max(p.y, q.y) * ratio)), Math.min(last[2], Math.round(Math.max(p.x, q.x) * ratio)), Math.min(last[3], Math.round(H - Math.min(p.y, q.y) * ratio))]);
      cut(clips[clips.length - 1]);
    }
    node.draw(pen, Math.min(1, a));
    if (node.children.length !== 0) {
      const list = inOrder(node);
      for (let i = 0; i < list.length; i++) walk(list[i], node.world, a);
    }
    if (node.clip) {
      flush();
      clips.pop();
      cut(clips[clips.length - 1]);
    }
  };
  return {
    gl,
    /** width, height: of the view in points */
    render: (root: Node, width: number, height: number, background: [number, number, number, number]) => {
      view = { width, height };
      ratio = gl.drawingBufferWidth / width;
      [calls, drawn, clips, shading] = [0, 0, [], null];
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.SCISSOR_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(...background);
      gl.clear(gl.COLOR_BUFFER_BIT);
      walk(root, { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 }, 1);
      flush();
      if (shading) gl.bindVertexArray(null);
      return { calls, quads: drawn };
    },
  };
};
export type StageRenderer = ReturnType<typeof createRenderer>;
