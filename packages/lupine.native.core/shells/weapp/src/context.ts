import { normalizePath } from '../../../src/svg';
import { mp } from './wx';

// What the 2d context of a mini program lacks (Skyline, checked on a phone): roundRect, reset. Added to each context.

type Radius = number | { x: number; y: number };
const radiusOf = (r: Radius) => (typeof r === 'number' ? r : Math.min(r.x, r.y));

/** radii: one, or a list of 1 to 4 (as on the web): top left, top right, bottom right, bottom left */
function roundRect(this: any, x: number, y: number, w: number, h: number, radii: Radius | Radius[] = 0) {
  const list = (Array.isArray(radii) ? radii : [radii]).map(radiusOf);
  const [tl, tr, br, bl] =
    list.length === 1 ? [list[0], list[0], list[0], list[0]] : list.length === 2 ? [list[0], list[1], list[0], list[1]] : list.length === 3 ? [list[0], list[1], list[2], list[1]] : list;
  // not more than half of a side
  const most = (r: number) => Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  const [a, b, c, d] = [most(tl), most(tr), most(br), most(bl)];
  this.moveTo(x + a, y);
  this.lineTo(x + w - b, y);
  this.arcTo(x + w, y, x + w, y + b, b);
  this.lineTo(x + w, y + h - c);
  this.arcTo(x + w, y + h, x + w - c, y + h, c);
  this.lineTo(x + d, y + h);
  this.arcTo(x, y + h, x, y + h - d, d);
  this.lineTo(x, y + a);
  this.arcTo(x, y, x + a, y, a);
  this.closePath();
}

function reset(this: any) {
  this.setTransform(1, 0, 0, 1, 0, 0);
  this.clearRect(0, 0, this.canvas ? this.canvas.width : 1e5, this.canvas ? this.canvas.height : 1e5);
  this.beginPath();
  this.globalAlpha = 1;
  this.globalCompositeOperation = 'source-over';
  this.setLineDash?.([]);
}

/** a mini game: its canvas knows a font of the app by the name that wx.loadFont gave (shells/minigame fills this) */
export const fontNames = new Map<string, string>();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** "bold 20px MyFont, sans-serif" with the names of the canvas */
export const canvasFont = (font: string) => {
  let f = String(font);
  fontNames.forEach((name, family) => {
    f = f.replace(new RegExp(`(^|[\\s,])(["']?)${escape(family)}\\2(?=$|[\\s,])`, 'g'), `$1"${name}"`);
  });
  return f;
};
const fontProperty = (c: any) => {
  for (let o = c; o; o = Object.getPrototypeOf(o)) {
    const d = Object.getOwnPropertyDescriptor(o, 'font');
    if (d) return d;
  }
  return undefined;
};

// ---- paths: a path of wx (createPath2D) draws nothing on a phone (Skyline) when it was made from svg text, or on
// another canvas than the one it was made on, and says nothing. So a path is a list of what to do, which fill(path),
// stroke(path), clip(path) and isPointInPath(path, ...) do again on the context that paints (its current path is then
// that path, as after beginPath and drawing it)

type Op = [string, number[]];
/** createPath (shells/weapp/src/parts.ts): Path2D of the web, d: svg path text */
export class RecordedPath {
  ops: Op[] = [];
  constructor(d?: string | RecordedPath) {
    if (d instanceof RecordedPath) this.ops = d.ops.slice();
    else if (d) this.svg(normalizePath(d));
  }
  private svg(d: string) {
    // normalizePath gives M, L, C (absolute) and Z
    for (const part of d.match(/[MLCZ][^MLCZ]*/g) || []) {
      const v = (part.slice(1).match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || []).map(Number);
      const name = { M: 'moveTo', L: 'lineTo', C: 'bezierCurveTo', Z: 'closePath' }[part[0] as 'M']!;
      this.ops.push([name, v]);
    }
  }
  private add(name: string, v: number[]) {
    this.ops.push([name, v]);
  }
  moveTo(x: number, y: number) { this.add('moveTo', [x, y]); }
  lineTo(x: number, y: number) { this.add('lineTo', [x, y]); }
  bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number) { this.add('bezierCurveTo', [a, b, c, d, x, y]); }
  quadraticCurveTo(a: number, b: number, x: number, y: number) { this.add('quadraticCurveTo', [a, b, x, y]); }
  arc(x: number, y: number, r: number, from: number, to: number, ccw = false) { this.add('arc', [x, y, r, from, to, ccw ? 1 : 0]); }
  arcTo(a: number, b: number, c: number, d: number, r: number) { this.add('arcTo', [a, b, c, d, r]); }
  ellipse(x: number, y: number, rx: number, ry: number, turn: number, from: number, to: number, ccw = false) { this.add('ellipse', [x, y, rx, ry, turn, from, to, ccw ? 1 : 0]); }
  rect(x: number, y: number, w: number, h: number) { this.add('rect', [x, y, w, h]); }
  roundRect(x: number, y: number, w: number, h: number, radii: Radius | Radius[] = 0) { roundRect.call(this, x, y, w, h, radii); }
  closePath() { this.add('closePath', []); }
  /** another path; with a matrix only for its points (lines and curves) */
  addPath(path: RecordedPath, m?: { a: number; b: number; c: number; d: number; e: number; f: number }) {
    if (!(path instanceof RecordedPath)) return;
    for (const [name, v] of path.ops) {
      const points = m && /^(moveTo|lineTo|bezierCurveTo|quadraticCurveTo)$/.test(name);
      this.ops.push([name, points ? v.map((n, i) => (i % 2 ? m!.b * v[i - 1] + m!.d * n + m!.f : m!.a * n + m!.c * v[i + 1] + m!.e)) : v]);
    }
  }
  /** on a context, after beginPath */
  drawOn(ctx: any) {
    for (const [name, v] of this.ops) {
      if (name === 'arc') ctx.arc(v[0], v[1], v[2], v[3], v[4], !!v[5]);
      else if (name === 'ellipse') ctx.ellipse(v[0], v[1], v[2], v[3], v[4], v[5], v[6], !!v[7]);
      else ctx[name](...v);
    }
  }
}

const pathTaking = ['fill', 'stroke', 'clip', 'isPointInPath', 'isPointInStroke'];
/** fill(path, rule) ...: the path drawn first, then the context's own fill(rule) */
const withPaths = (c: any) => {
  const out: { [name: string]: Function } = {};
  for (const name of pathTaking) {
    const own = c[name];
    if (typeof own !== 'function') continue;
    out[name] = (...a: any[]) => {
      if (!(a[0] instanceof RecordedPath)) return own.apply(c, a);
      c.beginPath();
      a[0].drawOn(c);
      return own.apply(c, a.slice(1));
    };
  }
  return out;
};

const added: { [name: string]: Function } = { roundRect, reset };
/** a context of wx (canvas, offscreen canvas) with what it lacks; one that takes no new properties: through a Proxy */
export const complete = <T>(ctx: T): T => {
  const c = ctx as any;
  if (!c || c.__lnComplete) return ctx;
  const game = !!mp && typeof mp.createCanvas === 'function' && typeof mp.createOffscreenCanvas !== 'function';
  const paths = withPaths(c);
  try {
    for (const k in added) if (typeof c[k] !== 'function') c[k] = added[k];
    for (const k in paths) c[k] = paths[k];
    if (game) {
      const own = fontProperty(c);
      if (own && own.set && own.get)
        Object.defineProperty(c, 'font', { configurable: true, get: () => own.get!.call(c), set: (v: string) => own.set!.call(c, canvasFont(v)) });
      else throw new Error('font');
    }
    if (typeof c.roundRect === 'function' && c.fill === paths.fill) {
      c.__lnComplete = true;
      return ctx;
    }
  } catch {}
  return new Proxy(c, {
    get: (t, k: any) => {
      if (k === '__lnComplete') return true;
      if (paths[k]) return paths[k];
      if (typeof t[k] !== 'function' && added[k]) return added[k].bind(t);
      const v = t[k];
      return typeof v === 'function' ? v.bind(t) : v;
    },
    set: (t, k: any, v) => ((t[k] = k === 'font' && fontNames.size ? canvasFont(v) : v), true),
  });
};
