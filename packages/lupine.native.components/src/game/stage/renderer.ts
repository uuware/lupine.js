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

/** frames per second, ms of JS for a frame, draw calls, quads: of the last second, for tests */
export const stageStats = { fps: 0, ms: 0, calls: 0, quads: 0 };

export const createRenderer = (gl: any) => {
  const build = (vs: string, fs: string) => {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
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
  let n = 0;
  let calls = 0;
  let drawn = 0;
  let pages: Page[] = [];
  let view = { width: 1, height: 1 };
  let ratio = 1;

  const flush = () => {
    if (!n) return;
    gl.useProgram(program);
    gl.uniform2f(u.view, view.width, view.height);
    pages.forEach((p, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, p.gl);
    });
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, f32, 0, n * words);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.bindVertexArray(null);
    calls++;
    drawn += n;
    n = 0;
    pages = [];
  };
  const pageOf = (p: Page) => {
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
      const [pw, ph, k] = [65535 / t.page.size.w, 65535 / t.page.size.h, i * 2 + 12];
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
    if (node.children.length) for (const child of inOrder(node)) walk(child, node.world, a);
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
      [calls, drawn, clips] = [0, 0, []];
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
      return { calls, quads: drawn };
    },
  };
};
export type StageRenderer = ReturnType<typeof createRenderer>;
