import { formatNumber } from '../format';
// The math of the charts.

export interface Point {
  x: number;
  y: number;
}
export interface Box extends Point {
  w: number;
  h: number;
}
export type Value = number | null | undefined;

export const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** without the noise of floats: 0.1 + 0.2 -> 0.3 */
const tidy = (v: number) => (v === 0 ? 0 : parseFloat(v.toPrecision(12)));

// ---- ticks and scales

/** 1, 2, 2.5, 5 or 10 times a power of ten, at least x */
export const niceNum = (x: number) => {
  if (x <= 0 || !Number.isFinite(x)) return 1;
  const power = Math.pow(10, Math.floor(Math.log10(x)));
  const f = x / power;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * power;
};

/** Ticks around [min, max], about `count` intervals. */
export const niceTicks = (min: number, max: number, count = 5) => {
  if (!isNum(min) || !isNum(max)) [min, max] = [0, 1];
  if (min > max) [min, max] = [max, min];
  if (min === max) {
    const v = min;
    const pad = Math.abs(v) * 0.5 || 1;
    [min, max] = v === 0 ? [0, 1] : v > 0 ? [Math.max(0, v - pad), v + pad] : [v - pad, Math.min(0, v + pad)];
  }
  const step = niceNum((max - min) / Math.max(1, Math.round(count)));
  const low = tidy(Math.floor(min / step + 1e-9) * step);
  const high = tidy(Math.ceil(max / step - 1e-9) * step);
  const ticks: number[] = [];
  for (let i = 0; low + i * step <= high + step * 1e-6 && i < 1000; i++) ticks.push(tidy(low + i * step));
  return { min: low, max: high, step, ticks };
};

export const extent = (values: Iterable<Value>, o: { zero?: boolean; min?: number; max?: number } = {}): [number, number] => {
  let [low, high] = [Infinity, -Infinity];
  for (const v of values) {
    if (!isNum(v)) continue;
    if (v < low) low = v;
    if (v > high) high = v;
  }
  if (low === Infinity) [low, high] = [0, 0];
  if (o.zero) [low, high] = [Math.min(low, 0), Math.max(high, 0)];
  return [o.min ?? low, o.max ?? high];
};

export const scale = (d0: number, d1: number, r0: number, r1: number) => {
  const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0);
  return (v: number) => r0 + (v - d0) * k;
};

/** n bands of equal width with some space between them, at most maxBand wide */
export const bands = (n: number, start: number, length: number, padding = 0.3, maxBand = Infinity) => {
  const step = length / Math.max(1, n);
  const band = Math.min(maxBand, step * (1 - padding));
  return { step, band, start: (i: number) => start + i * step + (step - band) / 2, center: (i: number) => start + (i + 0.5) * step, at: (pos: number) => clamp(Math.floor((pos - start) / step), 0, Math.max(0, n - 1)) };
};

/** every how many labels of this width can be shown */
export const labelEvery = (step: number, labelWidth: number, gap = 8) => Math.max(1, Math.ceil((labelWidth + gap) / Math.max(1e-6, step)));

/** Positive values upwards from 0, negative ones downwards: low[s][i] and high[s][i] are the ends of a part. */
export const stack = (series: Value[][], n: number) => {
  const up = new Array(n).fill(0);
  const down = new Array(n).fill(0);
  const low: number[][] = [];
  const high: number[][] = [];
  for (const values of series) {
    const l: number[] = [];
    const h: number[] = [];
    for (let i = 0; i < n; i++) {
      const v = values[i] || 0;
      const sums = v >= 0 ? up : down;
      const before = sums[i];
      sums[i] = tidy(before + v);
      l.push(Math.min(before, sums[i]));
      h.push(Math.max(before, sums[i]));
    }
    low.push(l);
    high.push(h);
  }
  return { low, high, min: Math.min(0, ...down), max: Math.max(0, ...up) };
};

// ---- lines

export interface Pen {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number): void;
}

/** runs of points without gaps */
export const segments = (points: (Point | null)[]): Point[][] => {
  const list: Point[][] = [];
  let run: Point[] | null = null;
  for (const p of points) {
    if (!p) run = null;
    else if (run) run.push(p);
    else list.push((run = [p]));
  }
  return list;
};

/** Through the points; curved: smooth, but never beyond the values (monotone cubic by Fritsch and Carlson; x ascending or descending). */
export const line = (pen: Pen, p: Point[], curved = false, move = true) => {
  if (move) pen.moveTo(p[0].x, p[0].y);
  else pen.lineTo(p[0].x, p[0].y);
  const n = p.length;
  if (!curved || n < 3) {
    for (let i = 1; i < n; i++) pen.lineTo(p[i].x, p[i].y);
    return;
  }
  const d = p.slice(1).map((q, i) => q.x - p[i].x);
  const m = p.slice(1).map((q, i) => (d[i] === 0 ? 0 : (q.y - p[i].y) / d[i]));
  const t = p.map((_, i) => {
    if (i === 0) return m[0];
    if (i === n - 1) return m[n - 2];
    return m[i - 1] * m[i] <= 0 ? 0 : (3 * (d[i - 1] + d[i])) / ((2 * d[i] + d[i - 1]) / m[i - 1] + (d[i] + 2 * d[i - 1]) / m[i]);
  });
  for (let i = 0; i < n - 1; i++) {
    const h = d[i] / 3;
    pen.bezierCurveTo(p[i].x + h, p[i].y + t[i] * h, p[i + 1].x - h, p[i + 1].y - t[i + 1] * h, p[i + 1].x, p[i + 1].y);
  }
};

/** For many points: in each of `buckets` ranges of x only the lowest and the highest one. */
export const thin = (points: (Point | null)[], buckets: number): (Point | null)[] => {
  if (points.length <= buckets * 2) return points;
  const list: (Point | null)[] = [];
  const size = points.length / buckets;
  for (let b = 0; b < buckets; b++) {
    let [low, high, gap]: [Point | null, Point | null, boolean] = [null, null, false];
    for (let i = Math.floor(b * size); i < Math.floor((b + 1) * size); i++) {
      const p = points[i];
      if (!p) gap = true;
      else {
        if (!low || p.y < low.y) low = p;
        if (!high || p.y > high.y) high = p;
      }
    }
    if (low && high) list.push(...(low === high ? [low] : low.x < high.x ? [low, high] : [high, low]));
    if (gap) list.push(null);
  }
  return list;
};

// ---- circles; degrees, 0 is at the top, clockwise

export const polar = (cx: number, cy: number, r: number, degrees: number): Point => {
  const a = ((degrees - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
};
export const radians = (degrees: number) => ((degrees - 90) * Math.PI) / 180;
/** the angle and distance of a point */
export const toPolar = (cx: number, cy: number, p: Point) => ({ angle: ((Math.atan2(p.y - cy, p.x - cx) * 180) / Math.PI + 90 + 360) % 360, r: Math.hypot(p.x - cx, p.y - cy) });

/** the slices of the positive values */
export const pieAngles = (values: Value[], start = 0, sweep = 360) => {
  const total = values.reduce<number>((sum, v) => sum + (isNum(v) && v > 0 ? v : 0), 0);
  let a = start;
  return values.flatMap((v, index) => {
    if (!isNum(v) || v <= 0) return [];
    const from = a;
    a += (v / total) * sweep;
    return [{ index, value: v, fraction: v / total, start: from, end: a, mid: (from + a) / 2 }];
  });
};

// ---- texts

/** decimals that multiples of step need: 0.25 -> 2 */
export const decimalsFor = (step: number) => {
  if (!isNum(step) || step <= 0) return 0;
  for (let d = 0; d < 10; d++) if (Math.abs(Math.round(step * 10 ** d) - step * 10 ** d) < 1e-6) return d;
  return 10;
};
/** the numbers of the charts: 12345.678 -> 12,345.68 (formatNumber of the package with maxDecimals, default 2) */
export const chartNumber = (v: number, maxDecimals = 2): string => formatNumber(v, { maxDecimals });
/** 15000 -> 15k, 2000000 -> 2M */
export const formatCompact = (v: number, step = 0): string => {
  const a = Math.abs(v);
  const units: [number, number, string][] = [[1e12, 1e12, 'T'], [1e9, 1e9, 'B'], [1e6, 1e6, 'M'], [1e4, 1e3, 'k']];
  for (const [from, unit, suffix] of units) if (a >= from) return chartNumber(v / unit, Math.min(2, decimalsFor(step / unit))) + suffix;
  return chartNumber(v, Math.min(6, decimalsFor(step) || (a > 0 && a < 1 ? 2 : 0)));
};
export const formatPercent = (fraction: number, decimals = 1) => chartNumber(fraction * 100, decimals) + '%';

/** right of the anchor, or left where there is no room; inside of bounds */
export const placeTooltip = (anchor: Point, w: number, h: number, bounds: Box, gap = 10): Point => {
  const x = anchor.x + gap + w > bounds.x + bounds.w ? anchor.x - gap - w : anchor.x + gap;
  return { x: clamp(x, bounds.x, Math.max(bounds.x, bounds.x + bounds.w - w)), y: clamp(anchor.y - h / 2, bounds.y, Math.max(bounds.y, bounds.y + bounds.h - h)) };
};

// ---- funnel and rings

/** The stages of a funnel, from the top: widths by the largest value (at least minWidth), each one narrowing to the next. */
export const funnelStages = (values: Value[], o: { width: number; height: number; gap?: number; minWidth?: number; narrow?: boolean }) => {
  const n = values.length;
  const gap = o.gap ?? 2;
  const h = Math.max(1, (o.height - gap * (n - 1)) / Math.max(1, n));
  const max = Math.max(1e-9, ...values.map((v) => (isNum(v) ? v : 0)));
  const first = isNum(values[0]) ? values[0] : 0;
  const widthOf = (v: Value) => Math.max(o.minWidth ?? 0, ((isNum(v) && v > 0 ? v : 0) / max) * o.width);
  return values.map((v, i) => {
    const value = isNum(v) ? v : 0;
    const before = i > 0 && isNum(values[i - 1]) ? values[i - 1]! : 0;
    const top = widthOf(v);
    return { index: i, value, y: i * (h + gap), h, top, bottom: o.narrow !== false && i < n - 1 ? Math.min(top, widthOf(values[i + 1])) : top, ofFirst: first > 0 ? value / first : 0, ofPrevious: i === 0 ? 1 : before > 0 ? value / before : 0 };
  });
};

/** Rings from the outside in, between radius and hole: the middle of each and the width of its bar. */
export const rings = (n: number, radius: number, hole: number, fill = 0.72) => {
  const step = (radius - hole) / Math.max(1, n);
  return Array.from({ length: n }, (_, i) => ({ r: radius - step * (i + 0.5), width: step * fill, step }));
};
