// What the mini game shell knows about a view (as shells/windows/src/view.h): its place, its looks, its text, its
// state (pressed, scrolled, typed). The shell draws all of them on the one canvas of the game.
import type { Insets } from './yoga';
import type { TextSpec } from './text';

export const now = () => Date.now();

/** A number that may be on its way (ease out, as the Windows shell). */
export class Animated {
  now: number;
  to: number;
  from = 0;
  start = 0;
  ms = 0;
  constructor(v = 0) {
    this.now = this.to = v;
  }
  set(v: number) {
    this.now = this.to = v;
    this.ms = 0;
  }
  go(v: number, duration: number) {
    if (duration <= 0) return this.set(v);
    this.from = this.now;
    this.to = v;
    this.start = now();
    this.ms = duration;
  }
  /** false: it stands still */
  step(time: number) {
    if (this.ms <= 0) return false;
    const t = Math.min(1, (time - this.start) / this.ms);
    const u = 1 - t;
    this.now = this.from + (this.to - this.from) * (1 - u * u * u);
    if (t >= 1) this.set(this.to);
    return true;
  }
}

/** a b c d e f, as setTransform */
export type Matrix = [number, number, number, number, number, number];
export const identity = (): Matrix => [1, 0, 0, 1, 0, 0];
export const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
export const translate = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y];
export const invert = (m: Matrix): Matrix => {
  const det = m[0] * m[3] - m[1] * m[2] || 1e-9;
  return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det];
};
export const apply = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export const flat = (m: Matrix) => Math.abs(m[0] * m[3] - m[1] * m[2]) < 1e-6;

export type Rect = { x: number; y: number; width: number; height: number };
export type Stop = { at: number; color: string };

export interface View {
  id: number;
  type: string;
  parent: View | null;
  children: View[];
  events: Set<string>;
  testID?: string;

  frame: Rect;
  padding: Insets;
  opacity: Animated;
  tx: Animated;
  ty: Animated;
  scale: Animated;
  scaleX: Animated;
  scaleY: Animated;
  rotate: number;
  rotateX: number;
  rotateY: number;
  transition: number;
  /** a touch that moves: 1 anyhow, 'x' or 'y' that way */
  grab: 0 | 1 | 'x' | 'y';
  translated: boolean;
  hidden: boolean;
  /** pointerEvents none */
  through: boolean;
  boxNone: boolean;
  catchTouches: boolean;
  feedback: boolean;
  pressed: boolean;
  disabled: boolean;
  z: number;

  // looks
  background: string;
  border: string;
  borderWidth: number;
  radius: number;
  corners: [number, number, number, number];
  gradient: Stop[];
  gradientAngle: number;
  shadow: { x: number; y: number; blur: number; color: string } | null;
  clip: boolean;
  color: string;

  // text, the title of a button, the value of an input
  spec: TextSpec;
  textGradient: Stop[];
  textAngle: number;
  layout: any;
  layoutWidth: number;

  // input
  value: string;
  placeholder: string;
  placeholderColor: string;
  password: boolean;
  bare: boolean;
  numeric: boolean;
  editable: boolean;
  maxLength: number;
  returnKey: string;
  caret: number;

  // switch, slider; a spinner is large if it is 1
  number: number;
  min: number;
  max: number;
  step: number;

  // icon
  path: string;
  filled: boolean;
  strokeWidth: number;

  // image, canvas
  src: string;
  mode: string;
  picture: any;
  tint: string;
  contentWidth: number;
  contentHeight: number;
  /** a canvas: what it was painted on */
  surface: any;

  // scroll
  content: { width: number; height: number };
  scrollX: Animated;
  scrollY: Animated;
  pulled: number;
  snap: number;
  horizontal: boolean;
  paging: boolean;
  locked: boolean;
  indicator: boolean;
  page: number;
}

export const makeView = (id: number, type: string): View => ({
  id,
  type,
  parent: null,
  children: [],
  events: new Set(),
  frame: { x: 0, y: 0, width: 0, height: 0 },
  padding: { top: 0, right: 0, bottom: 0, left: 0 },
  opacity: new Animated(1),
  tx: new Animated(),
  ty: new Animated(),
  scale: new Animated(1),
  scaleX: new Animated(1),
  scaleY: new Animated(1),
  rotate: 0,
  rotateX: 0,
  rotateY: 0,
  transition: 0,
  grab: 0,
  translated: false,
  hidden: false,
  through: false,
  boxNone: false,
  catchTouches: false,
  feedback: true,
  pressed: false,
  disabled: false,
  z: 0,
  background: '',
  border: '',
  borderWidth: 0,
  radius: 0,
  corners: [-1, -1, -1, -1],
  gradient: [],
  gradientAngle: 180,
  shadow: null,
  clip: false,
  color: '',
  spec: { text: '', spans: null, family: '', size: 14, lineHeight: 0, letterSpacing: 0, weight: 400, italic: false, underline: false, strike: false, align: 0, lines: 0, wrap: true },
  textGradient: [],
  textAngle: 180,
  layout: null,
  layoutWidth: -1,
  value: '',
  placeholder: '',
  placeholderColor: '',
  password: false,
  bare: false,
  numeric: false,
  editable: true,
  maxLength: 0,
  returnKey: 'done',
  caret: -1,
  number: 0,
  min: 0,
  max: 1,
  step: 0,
  path: '',
  filled: false,
  strokeWidth: 2,
  src: '',
  mode: 'cover',
  picture: null,
  tint: '',
  contentWidth: -1,
  contentHeight: -1,
  surface: null,
  content: { width: 0, height: 0 },
  scrollX: new Animated(),
  scrollY: new Animated(),
  pulled: 0,
  snap: 0,
  horizontal: false,
  paging: false,
  locked: false,
  indicator: true,
  page: 0,
});

export const rounded = (v: View) => v.radius > 0 || v.corners.some((c) => c > 0);
export const isInput = (v: View) => v.type === 'input' || v.type === 'textarea';
export const isControl = (v: View) => v.type === 'button' || v.type === 'switch' || v.type === 'slider';
export const maxX = (v: View) => Math.max(0, v.content.width - v.frame.width);
export const maxY = (v: View) => Math.max(0, v.content.height - v.frame.height);

/** to the parent: as in CSS, rotate, then rotateX / rotateY (only flatter), then scale, around the middle */
export const matrixOf = (v: View): Matrix => {
  const m = translate(v.frame.x + v.tx.now, v.frame.y + v.ty.now);
  if (v.scale.now === 1 && v.scaleX.now === 1 && v.scaleY.now === 1 && !v.rotate && !v.rotateX && !v.rotateY) return m;
  const x = v.frame.width / 2;
  const y = v.frame.height / 2;
  const a = (v.rotate * Math.PI) / 180;
  const kx = v.scale.now * v.scaleX.now * Math.cos((v.rotateY * Math.PI) / 180);
  const ky = v.scale.now * v.scaleY.now * Math.cos((v.rotateX * Math.PI) / 180);
  let r = multiply(m, translate(x, y));
  r = multiply(r, [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]);
  r = multiply(r, [kx, 0, 0, ky, 0, 0]);
  return multiply(r, translate(-x, -y));
};

/** from the view to the window (CSS pixels) */
export const toWindow = (v: View): Matrix => {
  if (!v.parent) return identity();
  let m = toWindow(v.parent);
  if (v.parent.type === 'scroll') m = multiply(m, translate(-v.parent.scrollX.now, -v.parent.scrollY.now));
  return multiply(m, matrixOf(v));
};

// "linear-gradient(135deg, #fff 0%, #000)"
export const parseGradient = (css: string): { stops: Stop[]; angle: number } => {
  const none = { stops: [], angle: 180 };
  if (!css || !css.startsWith('linear-gradient(')) return none;
  const parts: string[] = [];
  let depth = 0;
  let part = '';
  for (const c of css.slice(16, -1) + ',') {
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (c === ',' && depth === 0) {
      parts.push(part.trim());
      part = '';
    } else part += c;
  }
  const sides: { [k: string]: number } = { 'to top': 0, 'to right': 90, 'to bottom': 180, 'to left': 270, 'to bottom right': 135, 'to top right': 45, 'to bottom left': 225, 'to top left': 315 };
  let angle = 180;
  if (parts[0].endsWith('deg')) {
    angle = parseFloat(parts[0]);
    parts.shift();
  } else if (parts[0] in sides) {
    angle = sides[parts.shift()!];
  }
  const stops = parts.map((p, i) => {
    const m = /^(.*\S)\s+([\d.]+)%$/.exec(p);
    return { at: m ? parseFloat(m[2]) / 100 : parts.length > 1 ? i / (parts.length - 1) : 0, color: m ? m[1] : p };
  });
  return stops.length < 2 ? none : { stops, angle };
};

// "0 4px 12px rgba(0,0,0,0.2)"
export const parseShadow = (css: string) => {
  const numbers: number[] = [];
  let rest = String(css || '').trim();
  while (numbers.length < 4) {
    const m = /^(-?[\d.]+)(px)?\s*/.exec(rest);
    if (!m) break;
    numbers.push(parseFloat(m[1]));
    rest = rest.slice(m[0].length);
  }
  if (numbers.length < 2) return null;
  return { x: numbers[0], y: numbers[1], blur: numbers[2] || 0, color: rest || 'rgba(0,0,0,0.3)' };
};

/** a color without its alpha: 0 if it can't be seen */
export const visible = (color: string) => !!color && color !== 'transparent' && !/^rgba\([^)]*,\s*0\s*\)$/.test(color) && !/^#([0-9a-f]{3}0|[0-9a-f]{6}00)$/i.test(color);
