import type { TouchEvent } from 'lupine.native.core';
import type { Texture } from './textures';

/** Where a node lies in the stage: x' = a x + c y + tx, y' = b x + d y + ty. */
export interface Transform {
  a: number;
  b: number;
  c: number;
  d: number;
  tx: number;
  ty: number;
}
export type HitArea = { radius: number } | { x: number; y: number; w: number; h: number } | { points: { x: number; y: number }[] };
export interface StageTouch {
  type: 'start' | 'move' | 'end' | 'cancel';
  /** in the stage */
  x: number;
  y: number;
  /** in the coordinates of the node that hears it */
  local: { x: number; y: number };
  /** of the finger: several can be down */
  id: number;
  /** the node that was touched; its parents hear of it after it */
  target: Node;
  /** the parents, and what lies behind the stage, don't hear of it */
  stop: () => void;
  event: TouchEvent;
}
export type Tint = number;

/** What is drawn by a node; made by the renderer. */
export interface Pen {
  quad(texture: Texture, m: Transform, x: number, y: number, w: number, h: number, color: number, alpha: number, add: boolean, part?: { u: number; v: number; w: number; h: number }): void;
  mesh(texture: Texture | null, m: Transform, vertices: Float32Array, uvs: Float32Array | null, indices: Uint16Array, color: number, alpha: number, add: boolean, version: number): void;
  shade?(source: string, texture: Texture | null, m: Transform, x: number, y: number, w: number, h: number, uniforms: { [name: string]: Uniform }, alpha: number): void;
  direct?(paint: (at: DirectAt) => void, m: Transform, alpha: number): void;
}
/** What a Direct is told before each frame. */
export interface DirectAt {
  gl: any;
  /** where the node lies, in points of the view: x' = a x + c y + tx, y' = b x + d y + ty */
  world: Transform;
  alpha: number;
  /** the view in points; on the graphics card x goes from -1 to 1 for 0 to width, y from 1 to -1 for 0 to height */
  width: number;
  height: number;
  /** pixels of a point */
  ratio: number;
}
/** a number, or two to four of them (vec2 to vec4); for arrays (uniform vec3 levels[8]) all their numbers in one list */
export type Uniform = number | readonly number[] | Float32Array;

/**
 * Something in a tree: its place, size, turn and alpha count for everything in it. A plain Node is a group. Change its
 * numbers; it is drawn as it is at the next frame.
 */
export class Node {
  x = 0;
  y = 0;
  scaleX = 1;
  scaleY = 1;
  /** radians */
  rotation = 0;
  alpha = 1;
  visible = true;
  /** among its brothers: more is in front; equal ones in the order in which they were added */
  z = 0;
  /** draws its children from the smallest y to the largest (what stands farther down is in front), whatever their z */
  sortByY = false;
  /** only what is in it is seen: a rectangle in its own coordinates, not turned */
  clip: { x: number; y: number; w: number; h: number } | null = null;
  parent: Node | null = null;
  readonly children: Node[] = [];
  /** where it can be touched; without: where it is drawn, for groups where their children are */
  hit: HitArea | null = null;
  onTouch: ((t: StageTouch) => void) | null = null;
  /** seconds since the last frame, with the speed of the stage */
  onUpdate: ((seconds: number) => void) | null = null;
  onRemove: (() => void) | null = null;
  name = '';
  /** @internal see inOrder */
  _sorted: { from: Node[]; keys: number[]; list: Node[] } | null = null;
  /** @internal pictures one after the other */
  advances = false;
  /** of the last frame */
  readonly world: Transform = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };

  constructor(o: Partial<Pick<Node, 'x' | 'y' | 'scaleX' | 'scaleY' | 'rotation' | 'alpha' | 'visible' | 'z' | 'sortByY' | 'clip' | 'hit' | 'onTouch' | 'onUpdate' | 'name'>> & { scale?: number } = {}) {
    const { scale, ...rest } = o;
    if (scale !== undefined) this.scale = scale;
    for (const k in rest) if ((rest as any)[k] !== undefined) (this as any)[k] = (rest as any)[k];
  }
  get scale() {
    return this.scaleX;
  }
  set scale(v: number) {
    this.scaleX = this.scaleY = v;
  }
  add<T extends Node>(child: T): T {
    child.remove(false);
    child.parent = this;
    this.children.push(child);
    return child;
  }
  /** out of its parent; over: it isn't used again (default), onRemove is called for it and everything in it */
  remove(over = true) {
    const list = this.parent?.children;
    if (list) list.splice(list.indexOf(this), 1);
    this.parent = null;
    if (over) this.end();
  }
  clear() {
    for (const child of this.children.splice(0)) {
      child.parent = null;
      child.end();
    }
  }
  private end() {
    this.onRemove?.();
    for (const child of this.children) child.end();
  }
  /** a point of the stage in the coordinates of this node (of the last frame) */
  toLocal(x: number, y: number) {
    const { a, b, c, d, tx, ty } = this.world;
    const det = a * d - b * c || 1e-9;
    return { x: (d * (x - tx) - c * (y - ty)) / det, y: (a * (y - ty) - b * (x - tx)) / det };
  }
  toStage(x: number, y: number) {
    const { a, b, c, d, tx, ty } = this.world;
    return { x: a * x + c * y + tx, y: b * x + d * y + ty };
  }
  /** how large it is without children, around its place; null: nothing of its own */
  bounds(): { x: number; y: number; w: number; h: number } | null {
    return null;
  }
  holds(p: { x: number; y: number }): boolean {
    const h = this.hit ?? this.bounds();
    if (!h) return false;
    if ('radius' in h) return p.x * p.x + p.y * p.y <= h.radius * h.radius;
    if ('points' in h) {
      let inside = false;
      for (let i = 0, j = h.points.length - 1; i < h.points.length; j = i++) {
        const [p1, p2] = [h.points[i], h.points[j]];
        if (p1.y > p.y !== p2.y > p.y && p.x < ((p2.x - p1.x) * (p.y - p1.y)) / (p2.y - p1.y) + p1.x) inside = !inside;
      }
      return inside;
    }
    return p.x >= h.x && p.y >= h.y && p.x <= h.x + h.w && p.y <= h.y + h.h;
  }
  /** for nodes that draw something */
  draw(_pen: Pen, _alpha: number): void {}
}

type NodeOptions = ConstructorParameters<typeof Node>[0] & {};

/** A picture. */
export class Sprite extends Node {
  /** 0.5: its middle is at its place; 0: its left or top edge */
  anchorX = 0.5;
  anchorY = 0.5;
  /** 0xrrggbb: times the colors of the picture */
  tint: Tint = 0xffffff;
  /** light: it makes brighter what is behind it in the stage. Give the StageView a `background`: over a clear one it isn't seen everywhere */
  glow = false;
  /** how large it is shown; default: as large as the picture is */
  width: number;
  height: number;
  constructor(public texture: Texture, o: NodeOptions & { anchor?: number; anchorX?: number; anchorY?: number; tint?: Tint; glow?: boolean; width?: number; height?: number } = {}) {
    const { anchor, anchorX, anchorY, tint, glow, width, height, ...rest } = o;
    super(rest);
    this.anchorX = anchorX ?? anchor ?? 0.5;
    this.anchorY = anchorY ?? anchor ?? 0.5;
    this.tint = tint ?? 0xffffff;
    this.glow = glow ?? false;
    this.width = width ?? (height !== undefined ? (texture.width * height) / texture.height : texture.width);
    this.height = height ?? (texture.height * this.width) / texture.width;
  }
  /** another picture in the same size */
  set(texture: Texture) {
    this.texture = texture;
  }
  bounds() {
    return { x: -this.anchorX * this.width, y: -this.anchorY * this.height, w: this.width, h: this.height };
  }
  draw(pen: Pen, alpha: number) {
    pen.quad(this.texture, this.world, -this.anchorX * this.width, -this.anchorY * this.height, this.width, this.height, this.tint, alpha, this.glow);
  }
}

/** Pictures one after the other. */
export class Frames extends Sprite {
  private at = 0;
  playing = true;
  constructor(public frames: Texture[], public fps: number, o: ConstructorParameters<typeof Sprite>[1] & { loop?: boolean; onEnd?: () => void; start?: number } = {}) {
    const { loop, onEnd, start, ...rest } = o;
    super(frames[0], rest);
    this.advances = true;
    this.loop = loop ?? true;
    this.onEnd = onEnd ?? null;
    this.at = start ?? 0;
  }
  loop: boolean;
  onEnd: (() => void) | null;
  /** from the first one; others: another animation */
  play(frames = this.frames, fps = this.fps) {
    [this.frames, this.fps, this.at, this.playing] = [frames, fps, 0, true];
  }
  get frame() {
    return Math.min(this.frames.length - 1, Math.floor(this.at));
  }
  advance(seconds: number) {
    if (!this.playing) return;
    this.at += seconds * this.fps;
    if (this.at >= this.frames.length) {
      if (this.loop) this.at %= this.frames.length;
      else {
        this.at = this.frames.length - 1;
        this.playing = false;
        this.texture = this.frames[this.frame];
        this.onEnd?.();
        return;
      }
    }
    this.texture = this.frames[this.frame];
  }
}

/** A picture whose corners stay as they are when it is made larger: buttons, panels. edge: of the corners, in points of the picture */
export class Panel extends Node {
  tint: Tint = 0xffffff;
  constructor(public texture: Texture, public edge: number | { left: number; top: number; right: number; bottom: number }, public width: number, public height: number, o: NodeOptions & { tint?: Tint } = {}) {
    const { tint, ...rest } = o;
    super(rest);
    this.tint = tint ?? 0xffffff;
  }
  bounds() {
    return { x: -this.width / 2, y: -this.height / 2, w: this.width, h: this.height };
  }
  draw(pen: Pen, alpha: number) {
    const e = typeof this.edge === 'number' ? { left: this.edge, top: this.edge, right: this.edge, bottom: this.edge } : this.edge;
    const { width: tw, height: th } = this.texture;
    // smaller than its corners: they shrink
    const k = Math.min(1, this.width / (e.left + e.right || 1), this.height / (e.top + e.bottom || 1));
    const xs = [0, e.left * k, this.width - e.right * k, this.width];
    const ys = [0, e.top * k, this.height - e.bottom * k, this.height];
    const us = [0, e.left / tw, 1 - e.right / tw, 1];
    const vs = [0, e.top / th, 1 - e.bottom / th, 1];
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 3; c++) {
        const [w, h] = [xs[c + 1] - xs[c], ys[r + 1] - ys[r]];
        if (w > 0 && h > 0) pen.quad(this.texture, this.world, xs[c] - this.width / 2, ys[r] - this.height / 2, w, h, this.tint, alpha, false, { u: us[c], v: vs[r], w: us[c + 1] - us[c], h: vs[r + 1] - vs[r] });
      }
  }
}

/**
 * Triangles of your own: a flag that waves, water, a rope, the parts of a skeleton (Spine, DragonBones: their runtimes give
 * vertices, uvs and indices). After changing the numbers in the arrays call changed().
 */
export class Mesh extends Node {
  tint: Tint = 0xffffff;
  version = 1;
  /** vertices: x, y, x, y …; uvs: 0 to 1 of the picture; indices: three for each triangle. texture null: only the tint */
  constructor(public texture: Texture | null, public vertices: Float32Array, public uvs: Float32Array | null, public indices: Uint16Array, o: NodeOptions & { tint?: Tint } = {}) {
    const { tint, ...rest } = o;
    super(rest);
    this.tint = tint ?? 0xffffff;
  }
  changed() {
    this.version++;
  }
  draw(pen: Pen, alpha: number) {
    pen.mesh(this.texture, this.world, this.vertices, this.uvs, this.indices, this.tint, alpha, false, this.version);
  }
}

/**
 * A rectangle whose colors a small program of your own computes on the graphics card (GLSL ES 3.00): liquid, fire, fog,
 * light. It has a function `vec4 shade(vec2 uv)`, uv from 0, 0 (top left) to 1, 1, that returns a color times its alpha,
 * and can declare uniforms: their values are in `uniforms`, change them as you like. `size` is the size in points;
 * `picture(uv)` is the color of the texture there (clear without one). Each of them is a draw call of its own.
 *   new Shader('uniform float time; vec4 shade(vec2 uv) { return vec4(uv * abs(sin(time)), 0., 1.); }', 100, 60, { uniforms: { time: 0 } })
 */
export class Shader extends Node {
  uniforms: { [name: string]: Uniform };
  texture: Texture | null;
  anchorX: number;
  anchorY: number;
  constructor(readonly source: string, public width: number, public height: number, o: NodeOptions & { uniforms?: { [name: string]: Uniform }; texture?: Texture | null; anchorX?: number; anchorY?: number } = {}) {
    const { uniforms, texture, anchorX, anchorY, ...rest } = o;
    super(rest);
    this.uniforms = uniforms ?? {};
    this.texture = texture ?? null;
    this.anchorX = anchorX ?? 0.5;
    this.anchorY = anchorY ?? 0.5;
  }
  bounds() {
    return { x: -this.anchorX * this.width, y: -this.anchorY * this.height, w: this.width, h: this.height };
  }
  draw(pen: Pen, alpha: number) {
    pen.shade?.(this.source, this.texture, this.world, -this.anchorX * this.width, -this.anchorY * this.height, this.width, this.height, this.uniforms, alpha);
  }
}

/**
 * What the game draws itself with WebGL, at its place between the other nodes: tens of thousands of grains, a program with
 * textures of its own. Bind what you use (program, vertex array, textures) each time and unbind nothing: the stage sets
 * what it needs again. Textures of whole numbers (R8UI, RG16UI …) belong on the units from 8 on: those of the stage are 0
 * to 7. Colors are times their alpha.
 *   new Direct(({ gl, world, width, height }) => { gl.useProgram(mine); …; gl.drawArrays(gl.POINTS, 0, 50000); })
 */
export class Direct extends Node {
  constructor(public paint: (at: DirectAt) => void, o: NodeOptions = {}) {
    super(o);
  }
  draw(pen: Pen, alpha: number) {
    pen.direct?.(this.paint, this.world, alpha);
  }
}

// ---- the tree

/** Moves what moves by itself; a list that changes meanwhile does no harm. */
// These run for every node in every frame, by an interpreter on phones: no arrays, no iterators.
export const updateTree = (node: Node, seconds: number) => {
  if (node.onUpdate !== null) node.onUpdate(seconds);
  if (node.advances) (node as Frames).advance(seconds);
  if (node.children.length === 0) return;
  // (it may change meanwhile)
  const list = node.children.slice();
  for (let i = 0; i < list.length; i++) {
    const child = list[i];
    if (child.parent === node && (child.onUpdate !== null || child.advances || child.children.length !== 0)) updateTree(child, seconds);
  }
};
export const place = (node: Node, p: Transform) => {
  const w = node.world;
  const { x, y, scaleX, scaleY, rotation } = node;
  const { a, b, c, d } = p;
  if (rotation) {
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    w.a = (a * cos + c * sin) * scaleX;
    w.b = (b * cos + d * sin) * scaleX;
    w.c = (c * cos - a * sin) * scaleY;
    w.d = (d * cos - b * sin) * scaleY;
  } else {
    w.a = a * scaleX;
    w.b = b * scaleX;
    w.c = c * scaleY;
    w.d = d * scaleY;
  }
  w.tx = a * x + c * y + p.tx;
  w.ty = b * x + d * y + p.ty;
};
/** the children from the back to the front; the order is kept until one of them moves in it */
export const inOrder = (node: Node): Node[] => {
  const list = node.children;
  const n = list.length;
  const byY = node.sortByY;
  let sorted = true;
  for (let i = 1; i < n && sorted; i++) sorted = byY ? list[i].y >= list[i - 1].y : list[i].z >= list[i - 1].z;
  if (sorted) return list;
  let kept = node._sorted;
  if (kept !== null && kept.from.length === n) {
    let same = true;
    for (let i = 0; i < n && same; i++) same = kept.from[i] === list[i] && kept.keys[i] === (byY ? list[i].y : list[i].z);
    if (same) return kept.list;
  }
  kept = node._sorted = { from: list.slice(), keys: list.map((c) => (byY ? c.y : c.z)), list: byY ? list.slice().sort((p, q) => p.y - q.y) : list.slice().sort((p, q) => p.z - q.z) };
  return kept.list;
};
/** What a finger is on: the front one that can hear it, itself or through a parent. */
export const nodeAt = (node: Node, x: number, y: number, heard = false): Node | null => {
  if (!node.visible || node.alpha <= 0) return null;
  const p = node.toLocal(x, y);
  if (node.clip && !(p.x >= node.clip.x && p.y >= node.clip.y && p.x <= node.clip.x + node.clip.w && p.y <= node.clip.y + node.clip.h)) return null;
  const hears = heard || !!node.onTouch;
  const list = inOrder(node);
  for (let i = list.length - 1; i >= 0; i--) {
    const found = nodeAt(list[i], x, y, hears);
    if (found) return found;
  }
  return hears && node.holds(p) ? node : null;
};
