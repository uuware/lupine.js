// A CanvasRenderingContext2D that records. The native hosts replay the commands (see readCommands in the hosts); the web
// paints on the real one, so the same code runs on both.
import { services, withWeb } from './app-services';
import * as web from './web-parts';
import { parseColor } from './color';
import { looks } from './fonts';
import { normalizePath } from './svg';

export interface CanvasImage {
  width: number;
  height: number;
}
/** as in browsers: red, green, blue, alpha, row by row from the top */
export interface ImageData {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}
export interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;
}

// path segments: 0 move x y, 1 line x y, 2 curve x1 y1 x2 y2 x y, 3 close
type PathData = number[];

export const op = {
  save: 1, restore: 2, transform: 3, clip: 4, fill: 10, stroke: 11, fillGradient: 12, strokeGradient: 13, text: 20, strokeText: 21, image: 30, shadow: 41, blend: 42, clear: 50,
} as const;

class PathBuilder {
  data: PathData = [];
  private x = 0;
  private y = 0;
  private startX = 0;
  private startY = 0;

  moveTo(x: number, y: number) {
    this.data.push(0, x, y);
    this.x = this.startX = x;
    this.y = this.startY = y;
  }
  lineTo(x: number, y: number) {
    if (!this.data.length) return this.moveTo(x, y);
    this.data.push(1, x, y);
    this.x = x;
    this.y = y;
  }
  bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number) {
    if (!this.data.length) this.moveTo(a, b);
    this.data.push(2, a, b, c, d, x, y);
    this.x = x;
    this.y = y;
  }
  quadraticCurveTo(qx: number, qy: number, x: number, y: number) {
    if (!this.data.length) this.moveTo(qx, qy);
    const k = 2 / 3;
    this.bezierCurveTo(this.x + k * (qx - this.x), this.y + k * (qy - this.y), x + k * (qx - x), y + k * (qy - y), x, y);
  }
  closePath() {
    if (!this.data.length) return;
    this.data.push(3);
    this.x = this.startX;
    this.y = this.startY;
  }
  rect(x: number, y: number, w: number, h: number) {
    this.moveTo(x, y);
    this.lineTo(x + w, y);
    this.lineTo(x + w, y + h);
    this.lineTo(x, y + h);
    this.closePath();
  }
  roundRect(x: number, y: number, w: number, h: number, radii: number | number[] = 0) {
    const list = Array.isArray(radii) ? radii : [radii];
    const [tl, tr, br, bl] = [list[0], list[1] ?? list[0], list[2] ?? list[0], list[3] ?? list[1] ?? list[0]].map((r) => Math.max(0, Math.min(r || 0, w / 2, h / 2)));
    const k = 0.5522847;
    const c = (r: number) => r * (1 - k);
    this.moveTo(x + tl, y);
    this.lineTo(x + w - tr, y);
    if (tr) this.bezierCurveTo(x + w - c(tr), y, x + w, y + c(tr), x + w, y + tr);
    this.lineTo(x + w, y + h - br);
    if (br) this.bezierCurveTo(x + w, y + h - c(br), x + w - c(br), y + h, x + w - br, y + h);
    this.lineTo(x + bl, y + h);
    if (bl) this.bezierCurveTo(x + c(bl), y + h, x, y + h - c(bl), x, y + h - bl);
    this.lineTo(x, y + tl);
    if (tl) this.bezierCurveTo(x, y + c(tl), x + c(tl), y, x + tl, y);
    this.closePath();
  }
  arc(x: number, y: number, r: number, start: number, end: number, ccw = false) {
    this.ellipse(x, y, r, r, 0, start, end, ccw);
  }
  ellipse(x: number, y: number, rx: number, ry: number, rotation: number, start: number, end: number, ccw = false) {
    let sweep = end - start;
    const full = 2 * Math.PI;
    if (!ccw && sweep >= full) sweep = full;
    else if (ccw && sweep <= -full) sweep = -full;
    else {
      sweep %= full;
      if (!ccw && sweep < 0) sweep += full;
      if (ccw && sweep > 0) sweep -= full;
    }
    // icons and patterns are made of thousands of these: no lists and no functions in here
    const cos = rotation ? Math.cos(rotation) : 1;
    const sin = rotation ? Math.sin(rotation) : 0;
    const xa = rx * cos, xb = ry * sin, ya = rx * sin, yb = ry * cos;
    const parts = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9));
    const step = sweep / parts;
    const k = (4 / 3) * Math.tan(step / 4);
    let ca = Math.cos(start);
    let sa = Math.sin(start);
    this.lineTo(x + ca * xa - sa * xb, y + ca * ya + sa * yb);
    const { data } = this;
    for (let i = 1; i <= parts; i++) {
      const b = start + i * step;
      const cb = Math.cos(b);
      const sb = Math.sin(b);
      const c1 = ca - k * sa, s1 = sa + k * ca, c2 = cb + k * sb, s2 = sb - k * cb;
      data.push(2, x + c1 * xa - s1 * xb, y + c1 * ya + s1 * yb, x + c2 * xa - s2 * xb, y + c2 * ya + s2 * yb, (this.x = x + cb * xa - sb * xb), (this.y = y + cb * ya + sb * yb));
      ca = cb;
      sa = sb;
    }
  }
  arcTo(x1: number, y1: number, x2: number, y2: number, r: number) {
    const [x0, y0] = [this.x, this.y];
    const [ax, ay, bx, by] = [x0 - x1, y0 - y1, x2 - x1, y2 - y1];
    const [la, lb] = [Math.hypot(ax, ay), Math.hypot(bx, by)];
    const cross = ax * by - ay * bx;
    if (!r || !la || !lb || Math.abs(cross) < 1e-9) return this.lineTo(x1, y1);
    const angle = Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb))));
    const d = r / Math.tan(angle / 2);
    const [sx, sy, ex, ey] = [x1 + (ax / la) * d, y1 + (ay / la) * d, x1 + (bx / lb) * d, y1 + (by / lb) * d];
    const h = Math.hypot(d, r);
    const [mx, my] = [ax / la + bx / lb, ay / la + by / lb];
    const lm = Math.hypot(mx, my) || 1;
    const [cx, cy] = [x1 + (mx / lm) * h, y1 + (my / lm) * h];
    this.lineTo(sx, sy);
    this.arc(cx, cy, r, Math.atan2(sy - cy, sx - cx), Math.atan2(ey - cy, ex - cx), cross > 0);
  }
  addSvg(d: string) {
    for (const m of normalizePath(d).match(/[MLCZ][^MLCZ]*/g) || []) {
      const v = m.slice(1).split(' ').map(Number);
      if (m[0] === 'M') this.moveTo(v[0], v[1]);
      else if (m[0] === 'L') this.lineTo(v[0], v[1]);
      else if (m[0] === 'C') this.bezierCurveTo(v[0], v[1], v[2], v[3], v[4], v[5]);
      else this.closePath();
    }
  }
}

/** Use createPath: on the web it is the browser's Path2D. */
export class RecordedPath extends PathBuilder {
  constructor(d?: string) {
    super();
    if (d) this.addSvg(d);
  }
}

class Gradient {
  stops: number[] = [];
  constructor(readonly kind: number, readonly geometry: number[]) {}
  addColorStop(offset: number, color: string) {
    this.stops.push(offset, ...parseColor(color));
  }
}

const aligns = ['left', 'center', 'right', 'start', 'end'];
const baselines = ['alphabetic', 'top', 'middle', 'bottom', 'hanging', 'ideographic'];
const caps = ['butt', 'round', 'square'];
const joins = ['miter', 'round', 'bevel'];
const blends = ['source-over', 'destination-out', 'lighter', 'multiply', 'screen', 'destination-over', 'source-in', 'source-atop', 'xor', 'copy'];

interface State {
  fillStyle: any;
  strokeStyle: any;
  lineWidth: number;
  lineCap: string;
  lineJoin: string;
  miterLimit: number;
  globalAlpha: number;
  globalCompositeOperation: string;
  font: string;
  textAlign: string;
  textBaseline: string;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  imageSmoothingEnabled: boolean;
  dash: number[];
}

const parsedFonts = new Map<string, { size: number; weight: number; italic: boolean; family: string }>();
export const parseFont = (font: string) => {
  let f = parsedFonts.get(font);
  if (!f) {
    const size = /([\d.]+)px/.exec(font);
    const head = size ? font.slice(0, size.index) : '';
    const weight = /\b([1-9]00)\b/.exec(head);
    f = {
      size: size ? Number(size[1]) : 10,
      weight: weight ? Number(weight[1]) : /\bbold\b/.test(head) ? 700 : 400,
      italic: /italic|oblique/.test(head),
      family: size ? font.slice(size.index + size[0].length).replace(/^\/[\d.]+\w*/, '').trim().split(',')[0].replace(/['"]/g, '') : '',
    };
    parsedFonts.set(font, f);
  }
  return f;
};

export class RecordedContext implements State {
  fillStyle: any = '#000000';
  strokeStyle: any = '#000000';
  lineWidth = 1;
  lineCap = 'butt';
  lineJoin = 'miter';
  miterLimit = 10;
  globalAlpha = 1;
  globalCompositeOperation = 'source-over';
  font = '10px sans-serif';
  textAlign = 'left';
  textBaseline = 'alphabetic';
  shadowColor = 'rgba(0,0,0,0)';
  shadowBlur = 0;
  shadowOffsetX = 0;
  shadowOffsetY = 0;
  imageSmoothingEnabled = true;
  dash: number[] = [];

  commands: number[] = [];
  texts: string[] = [];
  /** what keeps the pictures alive that were made here */
  pictures: object[] = [];
  /** there is more than painting one thing over the other */
  mixed = false;
  canvas: { width: number; height: number } = this;
  private path = new PathBuilder();
  private stack: State[] = [];
  private sentShadow = '';
  private sentBlend = 'source-over';
  // of the states on the stack
  private shadowStack: [string, string, Matrix, boolean][] = [];
  private matrix: Matrix = [1, 0, 0, 1, 0, 0];
  private clipped = false;
  private snapshot: { size: number; image: any } | null = null;

  constructor(public width: number, public height: number) {}

  /** as setting the size of a <canvas>: everything starts again */
  resize(width: number, height: number) {
    const { canvas } = this;
    Object.assign(this, new RecordedContext(width, height), { canvas });
  }

  save() {
    const { fillStyle, strokeStyle, lineWidth, lineCap, lineJoin, miterLimit, globalAlpha, globalCompositeOperation, font, textAlign, textBaseline, shadowColor, shadowBlur, shadowOffsetX, shadowOffsetY, imageSmoothingEnabled, dash } = this;
    this.stack.push({ fillStyle, strokeStyle, lineWidth, lineCap, lineJoin, miterLimit, globalAlpha, globalCompositeOperation, font, textAlign, textBaseline, shadowColor, shadowBlur, shadowOffsetX, shadowOffsetY, imageSmoothingEnabled, dash });
    this.shadowStack.push([this.sentShadow, this.sentBlend, this.matrix, this.clipped]);
    this.commands.push(op.save);
  }
  restore() {
    const state = this.stack.pop();
    if (!state) return;
    Object.assign(this, state);
    [this.sentShadow, this.sentBlend, this.matrix, this.clipped] = this.shadowStack.pop()!;
    this.commands.push(op.restore);
  }
  transform(a: number, b: number, c: number, d: number, e: number, f: number) {
    this.matrix = multiply(this.matrix, [a, b, c, d, e, f]);
    this.commands.push(op.transform, a, b, c, d, e, f);
  }
  setTransform(a: number | { a: number; b: number; c: number; d: number; e: number; f: number } = 1, b = 0, c = 0, d = 1, e = 0, f = 0): void {
    if (typeof a === 'object') return this.setTransform(a.a, a.b, a.c, a.d, a.e, a.f);
    this.transform(...multiply(inverse(this.matrix), [a, b, c, d, e, f]));
  }
  resetTransform() {
    this.setTransform();
  }
  getTransform() {
    const [a, b, c, d, e, f] = this.matrix;
    return { a, b, c, d, e, f };
  }
  translate(x: number, y: number) {
    this.transform(1, 0, 0, 1, x, y);
  }
  scale(x: number, y: number) {
    this.transform(x, 0, 0, y, 0, 0);
  }
  rotate(r: number) {
    this.transform(Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0);
  }

  beginPath() {
    this.path = new PathBuilder();
  }
  moveTo(x: number, y: number) {
    this.path.moveTo(x, y);
  }
  lineTo(x: number, y: number) {
    this.path.lineTo(x, y);
  }
  bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number) {
    this.path.bezierCurveTo(a, b, c, d, x, y);
  }
  quadraticCurveTo(a: number, b: number, x: number, y: number) {
    this.path.quadraticCurveTo(a, b, x, y);
  }
  arc(x: number, y: number, r: number, start: number, end: number, ccw = false) {
    this.path.arc(x, y, r, start, end, ccw);
  }
  arcTo(x1: number, y1: number, x2: number, y2: number, r: number) {
    this.path.arcTo(x1, y1, x2, y2, r);
  }
  ellipse(x: number, y: number, rx: number, ry: number, rotation: number, start: number, end: number, ccw = false) {
    this.path.ellipse(x, y, rx, ry, rotation, start, end, ccw);
  }
  rect(x: number, y: number, w: number, h: number) {
    this.path.rect(x, y, w, h);
  }
  roundRect(x: number, y: number, w: number, h: number, r?: number | number[]) {
    this.path.roundRect(x, y, w, h, r);
  }
  closePath() {
    this.path.closePath();
  }

  fill(path?: any, rule?: string) {
    const p = typeof path === 'object' ? path.data : this.path.data;
    this.paint((typeof path === 'string' ? path : rule) === 'evenodd', p);
  }
  stroke(path?: any) {
    this.strokePath(path ? path.data : this.path.data);
  }
  clip(path?: any, rule?: string) {
    const p = typeof path === 'object' ? path.data : this.path.data;
    this.clipped = true;
    this.commands.push(op.clip, (typeof path === 'string' ? path : rule) === 'evenodd' ? 1 : 0, p.length);
    this.append(p);
  }
  fillRect(x: number, y: number, w: number, h: number) {
    if (this.commands.length && this.covers(x, y, w, h) && this.globalAlpha === 1 && this.globalCompositeOperation === 'source-over' && !(this.fillStyle instanceof Gradient) && parseColor(String(this.fillStyle))[1] === 1) this.forget();
    const p = new PathBuilder();
    p.rect(x, y, w, h);
    this.paint(false, p.data);
  }
  strokeRect(x: number, y: number, w: number, h: number) {
    const p = new PathBuilder();
    p.rect(x, y, w, h);
    this.strokePath(p.data);
  }
  clearRect(x: number, y: number, w: number, h: number) {
    if (this.covers(x, y, w, h)) return this.forget();
    this.mixed = true;
    this.commands.push(op.clear, x, y, w, h);
  }

  private covers(x: number, y: number, w: number, h: number): boolean {
    const [a, b, c, d, e, f] = this.matrix;
    return !b && !c && a * x + e <= 0 && d * y + f <= 0 && a * (x + w) + e >= this.width && d * (y + h) + f >= this.height && !this.clipped;
  }
  /** What is covered doesn't have to be kept. */
  private forget(): void {
    const levels = [...this.shadowStack.map((s) => s[2]), this.matrix];
    this.commands = [];
    this.texts = [];
    this.pictures = [];
    this.mixed = false;
    this.snapshot = null;
    this.sentShadow = '';
    this.sentBlend = 'source-over';
    this.shadowStack.forEach((s) => ([s[0], s[1]] = ['', 'source-over']));
    levels.forEach((m, i) => {
      if (i) this.commands.push(op.save);
      const step = i ? multiply(inverse(levels[i - 1]), m) : m;
      if (step.join() !== '1,0,0,1,0,0') this.commands.push(op.transform, ...step);
    });
  }

  // ---- pixels

  createImageData(width: number | ImageData, height = 0): ImageData {
    if (typeof width === 'object') return this.createImageData(width.width, width.height);
    return { width, height, data: new Uint8ClampedArray(width * height * 4) };
  }
  getImageData(x: number, y: number, width: number, height: number): ImageData {
    const { data, texts } = this.finish();
    const [w, h] = [Math.max(1, Math.round(this.width)), Math.max(1, Math.round(this.height))];
    const all = new Uint8ClampedArray(services().callSync('canvas.pixels', data, texts, w, h, 1));
    if (!x && !y && width === w && height === h) return { width, height, data: all };
    const part = this.createImageData(width, height);
    const [left, right] = [Math.max(0, x), Math.min(w, x + width)];
    for (let row = Math.max(0, -y); row < height && y + row < h && left < right; row++) part.data.set(all.subarray(((y + row) * w + left) * 4, ((y + row) * w + right) * 4), (row * width + left - x) * 4);
    return part;
  }
  /** a clip is not ignored here */
  putImageData(image: ImageData, x: number, y: number, sx = 0, sy = 0, sw = image.width - sx, sh = image.height - sy) {
    const m = this.matrix;
    if (x + sx <= 0 && y + sy <= 0 && x + sx + sw >= this.width && y + sy + sh >= this.height && !this.clipped) this.forget();
    const picture = createPicture(image);
    this.pictures.push(picture.handle);
    this.mixed = true;
    this.save();
    this.transform(...inverse(m));
    this.commands.push(op.shadow, 0, 0, 0, 0, 0, op.blend, blends.indexOf('copy'), op.image, picture.id, sx, sy, sw, sh, x + sx, y + sy, sw, sh, 1, 0);
    this.restore();
  }
  /** what is painted so far, as a picture */
  private toPicture() {
    if (this.snapshot?.size !== this.commands.length) this.snapshot = { size: this.commands.length, image: createPicture(this.getImageData(0, 0, Math.round(this.width), Math.round(this.height))) };
    return this.snapshot!.image;
  }

  private append(list: number[]) {
    addAll(this.commands, list, 0, list.length);
  }
  private effects() {
    const shadow = this.shadowBlur || this.shadowOffsetX || this.shadowOffsetY ? `${this.shadowBlur},${this.shadowOffsetX},${this.shadowOffsetY},${this.shadowColor}` : '';
    if (shadow !== this.sentShadow) {
      const [rgb, a] = shadow ? parseColor(this.shadowColor) : [0, 0];
      this.commands.push(op.shadow, shadow ? this.shadowBlur : 0, this.shadowOffsetX, this.shadowOffsetY, rgb, a * this.globalAlpha);
      this.sentShadow = shadow;
    }
    if (this.globalCompositeOperation !== this.sentBlend) {
      this.mixed = true;
      this.commands.push(op.blend, Math.max(0, blends.indexOf(this.globalCompositeOperation)));
      this.sentBlend = this.globalCompositeOperation;
    }
  }
  private paint(evenOdd: boolean, p: PathData) {
    if (!p.length) return;
    this.effects();
    const style = this.fillStyle;
    if (style instanceof Gradient) {
      this.commands.push(op.fillGradient, style.kind, ...style.geometry, style.stops.length / 3);
      for (let i = 0; i < style.stops.length; i += 3) this.commands.push(style.stops[i], style.stops[i + 1], style.stops[i + 2] * this.globalAlpha);
      this.commands.push(evenOdd ? 1 : 0, p.length);
    } else {
      const c = parseColor(typeof style === 'string' ? style : String(style));
      this.commands.push(op.fill, c[0], c[1] * this.globalAlpha, evenOdd ? 1 : 0, p.length);
    }
    this.append(p);
  }
  private strokeColor(): [number, number] {
    const s = this.strokeStyle;
    const [rgb, a] = s instanceof Gradient ? [s.stops[1] || 0, s.stops[2] ?? 1] : parseColor(String(s));
    return [rgb, a * this.globalAlpha];
  }
  private strokePath(p: PathData) {
    if (!p.length) return;
    this.effects();
    const line = [this.lineWidth, Math.max(0, caps.indexOf(this.lineCap)), Math.max(0, joins.indexOf(this.lineJoin)), this.miterLimit, this.dash.length, ...this.dash, p.length];
    const style = this.strokeStyle;
    if (style instanceof Gradient) {
      this.commands.push(op.strokeGradient, style.kind, ...style.geometry, style.stops.length / 3);
      for (let i = 0; i < style.stops.length; i += 3) this.commands.push(style.stops[i], style.stops[i + 1], style.stops[i + 2] * this.globalAlpha);
      this.commands.push(...line);
    } else this.commands.push(op.stroke, ...this.strokeColor(), ...line);
    this.append(p);
  }

  setLineDash(dash: number[]) {
    this.dash = dash.length % 2 ? [...dash, ...dash] : [...dash];
  }
  getLineDash() {
    return [...this.dash];
  }
  createLinearGradient(x0: number, y0: number, x1: number, y1: number) {
    return new Gradient(0, [x0, y0, x1, y1, 0, 0]);
  }
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) {
    return new Gradient(1, [x0, y0, x1, y1, r0, r1]);
  }

  private textIndex(text: string) {
    const i = this.texts.indexOf(text);
    return i >= 0 ? i : this.texts.push(text) - 1;
  }
  private textCommand(code: number, color: [number, number], text: string, x: number, y: number) {
    this.effects();
    const f = parseFont(this.font);
    const align = aligns.indexOf(this.textAlign);
    const base = baselines.indexOf(this.textBaseline);
    this.commands.push(
      code, ...color, this.lineWidth, x, y, f.size, f.weight, f.italic ? 1 : 0,
      align === 3 || align < 0 ? 0 : align === 4 ? 2 : align, base === 4 ? 1 : base === 5 || base < 0 ? 0 : base,
      this.textIndex(String(text)), this.textIndex(f.family)
    );
  }
  fillText(text: string, x: number, y: number) {
    const s = this.fillStyle;
    const [rgb, a] = s instanceof Gradient ? [s.stops[1] || 0, s.stops[2] ?? 1] : parseColor(String(s));
    this.textCommand(op.text, [rgb, a * this.globalAlpha], text, x, y);
  }
  strokeText(text: string, x: number, y: number) {
    this.textCommand(op.strokeText, this.strokeColor(), text, x, y);
  }
  measureText(text: string) {
    return measureText(text, this.font);
  }

  drawImage(image: any, ...a: number[]) {
    const w = image.width;
    const h = image.height;
    const [sx, sy, sw, sh, dx, dy, dw, dh] = a.length >= 8 ? a : [0, 0, w, h, a[0], a[1], a[2] ?? w, a[3] ?? h];
    const c: RecordedContext | undefined = image.context;
    if (c && (c === this || c.mixed || sx || sy || sw !== w || sh !== h || this.globalAlpha !== 1 || this.globalCompositeOperation !== 'source-over')) {
      image = c.toPicture();
    } else if (c) {
      // another recording
      this.pictures.push(...c.pictures);
      this.save();
      this.translate(dx, dy);
      this.scale(dw / sw, dh / sh);
      this.translate(-sx, -sy);
      const offset = c.texts.map((t) => this.textIndex(t));
      copyCommands(c.commands, this.commands, offset);
      this.restore();
      return;
    }
    if (image.handle) this.pictures.push(image.handle);
    this.effects();
    this.commands.push(op.image, image.id, sx, sy, sw, sh, dx, dy, dw, dh, this.globalAlpha, this.imageSmoothingEnabled ? 1 : 0);
  }

  finish(): { data: ArrayBuffer; texts: string } {
    const data = new Float32Array(this.commands.length + this.stack.length);
    data.set(this.commands);
    // a missing restore must not leak into the next frame
    data.fill(op.restore, this.commands.length);
    return { data: data.buffer, texts: this.texts.join('\u001f') };
  }
}

/** Three times as fast as one push for each number; a call takes only so many arguments. */
const addAll = (to: number[], from: number[], start: number, end: number) => {
  const { push } = to;
  if (!start && end === from.length && end <= 500) push.apply(to, from);
  else for (let i = start; i < end; i += 500) push.apply(to, from.slice(i, Math.min(end, i + 500)));
};

type Matrix = [number, number, number, number, number, number];
/** n comes first */
const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const inverse = ([a, b, c, d, e, f]: Matrix): Matrix => {
  const k = a * d - b * c || 1;
  return [d / k, -b / k, -c / k, a / k, (c * f - d * e) / k, (b * e - a * f) / k];
};

/** A picture of the host; it is freed when its handle is. */
export const createPicture = (image: Pixels, opaque = false): { id: number; width: number; height: number; handle: object } => {
  const { buffer, byteOffset, byteLength } = image.data;
  const data = byteLength === buffer.byteLength ? buffer : buffer.slice(byteOffset, byteOffset + byteLength);
  const id = services().callSync('image.create', data, image.width, image.height, opaque);
  return { id, width: image.width, height: image.height, handle: (globalThis as any).__lupine.handle(-id, byteLength) };
};

/** What createOffscreen makes on native. It looks like a <canvas>. */
export class RecordedCanvas {
  readonly context: RecordedContext;
  constructor(width: number, height: number) {
    this.context = new RecordedContext(width, height);
    this.context.canvas = this;
  }
  get width() {
    return this.context.width;
  }
  set width(v: number) {
    this.context.resize(v, this.height);
  }
  get height() {
    return this.context.height;
  }
  set height(v: number) {
    this.context.resize(this.width, v);
  }
  getContext(type: string) {
    return type === '2d' ? this.context : null;
  }
}

/** Copy a recording into another one; the texts have other numbers there. */
const copyCommands = (from: number[], to: number[], texts: number[]) => {
  const first = to.length;
  addAll(to, from, 0, from.length);
  if (!texts.length) return;
  for (let i = 0; i < from.length; ) {
    const c = from[i];
    let n = 1;
    if (c === op.transform) n = 7;
    else if (c === op.clip) n = 3 + from[i + 2];
    else if (c === op.fill) n = 5 + from[i + 4];
    else if (c === op.stroke) {
      const dash = from[i + 7];
      n = 9 + dash + from[i + 8 + dash];
    } else if (c === op.fillGradient) {
      const stops = from[i + 8];
      n = 11 + stops * 3 + from[i + 10 + stops * 3];
    } else if (c === op.strokeGradient) {
      // the gradient as in fillGradient, then the line as in stroke
      const at = 9 + from[i + 8] * 3;
      const dash = from[i + at + 4];
      n = at + 6 + dash + from[i + at + 5 + dash];
    } else if (c === op.text || c === op.strokeText) n = 13;
    else if (c === op.image) n = 12;
    else if (c === op.shadow) n = 6;
    else if (c === op.blend) n = 2;
    else if (c === op.clear) n = 5;
    if (c === op.text || c === op.strokeText) {
      to[first + i + 11] = texts[from[i + 11]];
      to[first + i + 12] = texts[from[i + 12]];
    }
    i += n;
  }
};

/** The part of CanvasRenderingContext2D that works everywhere. */
export type Context2D = Pick<RecordedContext, Exclude<keyof RecordedContext, 'commands' | 'texts' | 'pictures' | 'mixed' | 'finish' | 'resize' | 'dash' | 'width' | 'height'>>;
export interface CanvasSize {
  width: number;
  height: number;
}

const widths = new Map<string, number>();
let widthsOf = 0;
export const measureText = /* @__PURE__ */ withWeb(web.addCanvas, (text: string, font: string): { width: number } => {
  if (widthsOf !== looks()) widths.clear();
  widthsOf = looks();
  const key = font + '\n' + text;
  let width = widths.get(key);
  if (width === undefined) {
    width = services().measureText(text, font);
    if (widths.size > 2000) widths.clear();
    widths.set(key, width);
  }
  return { width };
});

export const createPath = /* @__PURE__ */ withWeb(web.addCanvas, (d?: string): any => services().createPath(d));

/** Of the request for a picture or a video, for what needs a session. */
export type RequestHeaders = { [name: string]: string };
export const headerLines = (h: RequestHeaders | undefined): string => (h ? Object.keys(h).map((k) => `${k}: ${h[k]}`).join('\n') : '');
/** http(s), data:, asset:/ or a file */
export const loadImage = /* @__PURE__ */ withWeb(web.addCanvas, (src: string, options: { headers?: RequestHeaders } = {}): Promise<CanvasImage> => services().loadImage(src, headerLines(options.headers)));
/** A picture from its pixels, for drawImage. opaque: their alpha doesn't count (faster). */
export const createImage = /* @__PURE__ */ withWeb(web.addCanvas, (image: Pixels, opaque = false): CanvasImage => services().createImage(image, opaque));
/** Something to paint on that isn't shown; drawImage accepts it. */
export const createOffscreen = /* @__PURE__ */ withWeb(web.addCanvas, (width: number, height: number): CanvasImage & { context: Context2D } => services().createOffscreen(width, height));
/** Paint frames of a film, for example: red, green, blue, alpha. */
export const paintPixels = /* @__PURE__ */ withWeb(web.addCanvas, (width: number, height: number, paint: (ctx: Context2D) => void): Promise<Uint8Array> => services().paintPixels(width, height, paint));
/** Paint into a PNG file (its bytes). */
export const paintPng = /* @__PURE__ */ withWeb(web.addCanvas, (width: number, height: number, scale: number, paint: (ctx: Context2D) => void): Promise<Uint8Array> => services().paintPng(width, height, scale, paint));
