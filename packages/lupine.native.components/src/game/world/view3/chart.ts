import { CanvasImage, Context2D, createImage } from 'lupine.native.core';
import { CHUNK, Land, TILE } from '../land';
import { limit, spot } from '../maths';
import type { Look3 } from './look';

// The map: a dot for each tile, painted where somebody has been, in squares of 128 tiles that a canvas scales. Used by the small round map
// and by the large one.

const B = 128;
const K = B / CHUNK;
/** close up: so many dots for a tile, painted in squares of 32 tiles */
const S = 4;
const Q = 32;
const N = Q * S;
/** from so many dots of the canvas for a tile on */
const CLOSE = 2;
const KEEP = 40;
interface Fine { data: Uint8ClampedArray; image: CanvasImage | null; row: number; used: number }
interface Sheet { /** ground of each tile, 128 more where it is high, 0 where nothing was painted */ kinds: Uint8Array; data: Uint8ClampedArray; image: CanvasImage | null; fresh: boolean; at: number }

export const createChart = (land: Land, look: Look3, known: (cx: number, cy: number) => boolean) => {
  const sheets = new Map<number, Sheet>();
  const done = new Uint8Array(land.columns * land.rows);
  /** what stands on the land that was painted: number in its chunk, kind, x, y (units) for each */
  const stands = new Map<number, number[]>();
  const across = Math.ceil(land.columns / K);
  const colors = land.plan.grounds.map((g) => look.grounds[g.id].map ?? 0x808080);
  const water = land.plan.grounds.map((g) => !!g.deep);
  const big = land.plan.props.map((p) => (look.props[p.id]?.shade ? 1 : 0));
  const sheetAt = (cx: number, cy: number) => {
    const key = Math.floor(cy / K) * across + Math.floor(cx / K);
    let s = sheets.get(key);
    if (!s) sheets.set(key, (s = { kinds: new Uint8Array(B * B), data: new Uint8ClampedArray(B * B * 4), image: null, fresh: true, at: -9999 }));
    return s;
  };
  /** what nobody has seen yet: only how the regions lie, dark, a dot for each square of 16 tiles */
  let under: CanvasImage | undefined;
  const outline = () => {
    const [w, h] = [land.columns, land.rows];
    const d = new Uint8ClampedArray(w * h * 4);
    const at = (x: number, y: number) => land.zoneAt(x * CHUNK + 8, y * CHUNK + 8);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const z = at(x, y), o = (y * w + x) * 4;
      if (z < 0) continue;
      const edge = at(x + 1, y) !== z || at(x, y + 1) !== z || at(x - 1, y) !== z || at(x, y - 1) !== z;
      const c = look.zones[z].map ?? 0x4a4a40;
      // all of them about as bright, whatever their own color: a good deal darker than what was seen
      const f = (edge ? 92 : 56 + spot(8, x, y) * 6) / Math.max(40, ((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.56 + (c & 255) * 0.14);
      (d[o] = ((c >> 16) & 255) * f), (d[o + 1] = ((c >> 8) & 255) * f), (d[o + 2] = (c & 255) * f), (d[o + 3] = 255);
    }
    return createImage({ width: w, height: h, data: d });
  };
  const alpha = (cx: number, cy: number) => {
    // the edge of what is known fades away
    const s = sheetAt(cx, cy);
    const ox = (cx % K) * CHUNK, oy = (cy % K) * CHUNK;
    const k = (i: number, j: number) => (known(cx + i, cy + j) ? 1 : 0);
    const c = [k(-1, -1), k(0, -1), k(1, -1), k(-1, 0), 1, k(1, 0), k(-1, 1), k(0, 1), k(1, 1)];
    for (let j = 0; j < CHUNK; j++) for (let i = 0; i < CHUNK; i++) {
      const u = (i + 0.5) / CHUNK, v = (j + 0.5) / CHUNK;
      const x = u < 0.5 ? 0 : 1, y = v < 0.5 ? 0 : 1;
      const a = u < 0.5 ? 0.5 - u : u - 0.5, b = v < 0.5 ? 0.5 - v : v - 0.5;
      const n = (p: number, q: number) => c[q * 3 + p];
      const side = x ? 2 : 0;
      const end = y ? 2 : 0;
      const w = (1 - a) * (1 - b) + n(side, 1) * a * (1 - b) + n(1, end) * (1 - a) * b + n(side, end) * a * b;
      s.data[((oy + j) * B + ox + i) * 4 + 3] = 255 * limit((w - 0.5) * 2.2 + spot(5, cx * CHUNK + i, cy * CHUNK + j) * 0.12, 0, 1);
    }
    s.fresh = true;
  };
  const paint = (cx: number, cy: number) => {
    const c = land.chunk(cx, cy);
    const s = sheetAt(cx, cy);
    const ox = (cx % K) * CHUNK, oy = (cy % K) * CHUNK;
    const zone = look.zones[Math.max(0, land.zoneAt(cx * CHUNK + 8, cy * CHUNK + 8))];
    for (let j = 0; j < CHUNK; j++) for (let i = 0; i < CHUNK; i++) {
      const q = j * CHUNK + i;
      const g = c.ground[q];
      const high = c.high[q];
      s.kinds[(oy + j) * B + ox + i] = 1 + g + (high ? 128 : 0);
      const color = high ? zone.map ?? 0x4a4a40 : colors[g];
      let f = 0.92 + spot(3, cx * CHUNK + i, cy * CHUNK + j) * 0.16;
      // light from the upper left
      const up = (a: number, b: number) => (a < 0 || b < 0 || a >= CHUNK || b >= CHUNK ? high : c.high[b * CHUNK + a]);
      if (high) f *= up(i - 1, j - 1) ? (up(i + 1, j + 1) ? 1 : 0.72) : 1.5;
      else if (up(i - 1, j - 1)) f *= 0.62;
      else if (water[g]) f *= 0.96;
      const o = ((oy + j) * B + ox + i) * 4;
      s.data[o] = ((color >> 16) & 255) * f;
      s.data[o + 1] = ((color >> 8) & 255) * f;
      s.data[o + 2] = (color & 255) * f;
    }
    if (c.props.length) stands.set(cy * land.columns + cx, c.props.flatMap((p, n) => [n, p.kind, p.x, p.y]));
    for (const p of c.props) if (big[p.kind]) {
      const i = Math.floor(p.x / TILE) - cx * CHUNK, j = Math.floor(p.y / TILE) - cy * CHUNK;
      for (const [a, b, f] of [[0, 0, 0.55], [1, 0, 0.66], [0, 1, 0.66], [-1, 0, 0.85], [0, -1, 0.85]]) {
        if (i + a < 0 || j + b < 0 || i + a >= CHUNK || j + b >= CHUNK) continue;
        const o = ((oy + j + b) * B + ox + i + a) * 4;
        for (let n = 0; n < 3; n++) s.data[o + n] *= f;
      }
    }
    s.fresh = true;
  };
  // ---- close up: soft shores and edges, crowns of trees
  const fines = new Map<number, Fine>();
  let paper: { a: Float32Array; b: Float32Array; c: Float32Array } | undefined;
  /** smooth noise that repeats every 64 tiles, made once: two to bend the edges, one for the grain */
  const noises = () => {
    if (paper) return paper;
    const wide = 64 * S;
    const make = (seed: number, steps: number[]) => {
      const out = new Float32Array(wide * wide);
      for (const step of steps) {
        const n = wide / step;
        const v = (x: number, y: number) => spot(seed + step, x % n, y % n) - 0.5;
        for (let y = 0; y < wide; y++) for (let x = 0; x < wide; x++) {
          const i = Math.floor(x / step), j = Math.floor(y / step);
          let f = x / step - i, g = y / step - j;
          (f = f * f * (3 - 2 * f)), (g = g * g * (3 - 2 * g));
          out[y * wide + x] += ((v(i, j) * (1 - f) + v(i + 1, j) * f) * (1 - g) + (v(i, j + 1) * (1 - f) + v(i + 1, j + 1) * f) * g) * (step / steps[0]);
        }
      }
      return out;
    };
    return (paper = { a: make(11, [16, 8, 4]), b: make(23, [16, 8, 4]), c: make(37, [8, 4, 2, 1]) });
  };
  const kindAt = (tx: number, ty: number) => {
    if (tx < 0 || ty < 0) return 0;
    const s = sheets.get(Math.floor(ty / B) * across + Math.floor(tx / B));
    return s && Math.floor(tx / B) < across ? s.kinds[(ty % B) * B + (tx % B)] : 0;
  };
  const alphaAt = (tx: number, ty: number) => sheets.get(Math.floor(ty / B) * across + Math.floor(tx / B))?.data[((ty % B) * B + (tx % B)) * 4 + 3] ?? 0;
  const dim = (c: number) => ((((c >> 16) & 255) * 0.58) << 16) | ((((c >> 8) & 255) * 0.62) << 8) | ((c & 255) * 0.52);
  const crown = (f: Fine, x: number, y: number, r: number, color: number, k: number) => {
    // its shadow, then the crown, lit from the upper left
    for (const [ox, oy, shade] of [[r * 0.45, r * 0.5, true], [0, 0, false]] as const) for (let j = Math.max(0, Math.floor(y + oy - r)); j <= Math.min(N - 1, y + oy + r); j++) for (let i = Math.max(0, Math.floor(x + ox - r)); i <= Math.min(N - 1, x + ox + r); i++) {
      const dx = (i + 0.5 - x - ox) / r, dy = (j + 0.5 - y - oy) / r;
      const e = 1 - dx * dx - dy * dy + (spot(9, (i + k) & 63, j & 63) - 0.5) * 0.35;
      if (e <= 0) continue;
      const o = (j * N + i) * 4, soft = Math.min(1, e * 3.5);
      if (shade) { const q = 1 - soft * 0.42; (f.data[o] *= q), (f.data[o + 1] *= q), (f.data[o + 2] *= q); continue; }
      const light = 0.82 - (dx + dy) * 0.42 + (spot(4, (i * 3 + k) & 127, j) - 0.5) * 0.28;
      f.data[o] += (((color >> 16) & 255) * light - f.data[o]) * soft;
      f.data[o + 1] += (((color >> 8) & 255) * light - f.data[o + 1]) * soft;
      f.data[o + 2] += ((color & 255) * light - f.data[o + 2]) * soft;
    }
  };
  /** goes on with one square; true: it is finished */
  const refine = (f: Fine, qx: number, qy: number, until: number): boolean => {
    const { a, b, c } = noises();
    const wide = 64 * S;
    const x0 = qx * Q, y0 = qy * Q;
    const wall = look.zones[Math.max(0, land.zoneAt(x0 + Q / 2, y0 + Q / 2))].map ?? 0x4a4a40;
    const near = [0, 0, 0, 0], part = [0, 0, 0, 0];
    for (; f.row < N; f.row++) {
      if (performance.now() > until) return false;
      const j = f.row;
      for (let i = 0; i < N; i++) {
        const n = (((y0 % 64) * S + j) % wide) * wide + (((x0 % 64) * S + i) % wide);
        const tx = x0 + (i + 0.5) / S - 0.5 + a[n] * 1.7, ty = y0 + (j + 0.5) / S - 0.5 + b[n] * 1.7;
        const ix = Math.floor(tx), iy = Math.floor(ty);
        const own = kindAt(x0 + (i >> 2), y0 + (j >> 2));
        const o = (j * N + i) * 4;
        if (!own) { f.data[o + 3] = 0; continue; }
        near[0] = kindAt(ix, iy) || own, near[1] = kindAt(ix + 1, iy) || own, near[2] = kindAt(ix, iy + 1) || own, near[3] = kindAt(ix + 1, iy + 1) || own;
        let r = 0, g = 0, l = 0, wet = 0, high = 0;
        if (near[0] === near[1] && near[0] === near[2] && near[0] === near[3]) {
          const up = near[0] > 128, id = (near[0] & 127) - 1, color = up ? wall : colors[id];
          (r = (color >> 16) & 255), (g = (color >> 8) & 255), (l = color & 255), (high = up ? 1 : 0), (wet = !up && water[id] ? 1 : 0);
        } else {
          const u = limit((tx - ix - 0.5) * 2.4 + 0.5, 0, 1), v = limit((ty - iy - 0.5) * 2.4 + 0.5, 0, 1);
          (part[0] = (1 - u) * (1 - v)), (part[1] = u * (1 - v)), (part[2] = (1 - u) * v), (part[3] = u * v);
          for (let q = 0; q < 4; q++) {
            const p = part[q];
            if (!p) continue;
            const up = near[q] > 128, id = (near[q] & 127) - 1, color = up ? wall : colors[id];
            (r += ((color >> 16) & 255) * p), (g += ((color >> 8) & 255) * p), (l += (color & 255) * p), (high += up ? p : 0), (wet += !up && water[id] ? p : 0);
          }
        }
        let light = 1 + c[n] * (high > 0.5 ? 0.75 : wet > 0.5 ? 0.12 : 0.34);
        // the edge of a rock is lit on one side and dark on the other
        if (high > 0.02 && high < 0.98) light *= (near[0] > 128 ? 1 : 0) + (near[1] > 128 ? 0.5 : 0) + (near[2] > 128 ? 0.5 : 0) < (near[3] > 128 ? 1 : 0) + 0.6 ? 1.35 : 0.62;
        const shore = wet > 0.02 && wet < 0.98 ? 1 - Math.abs(wet - 0.45) * 2.6 : 0;
        if (shore > 0) (r += (226 - r) * shore * 0.55), (g += (216 - g) * shore * 0.55), (l += (188 - l) * shore * 0.55);
        (f.data[o] = r * light), (f.data[o + 1] = g * light), (f.data[o + 2] = l * light), (f.data[o + 3] = alphaAt(x0 + (i >> 2), y0 + (j >> 2)));
      }
    }
    const cx = x0 / CHUNK, cy = y0 / CHUNK;
    for (let v = cy - 1; v <= cy + 2; v++) for (let h = cx - 1; h <= cx + 2; h++) {
      const list = h < 0 || v < 0 || h >= land.columns ? undefined : stands.get(v * land.columns + h);
      if (list) for (let i = 0; i < list.length; i += 4) {
        const p = look.props[land.plan.props[list[i + 1]].id];
        const x = (list[i + 2] / TILE - x0) * S, y = (list[i + 3] / TILE - y0) * S;
        if (x < -9 || y < -9 || x > N + 9 || y > N + 9) continue;
        if (p?.shade) crown(f, x, y, S * (1.05 + spot(6, list[i], h + v * 7) * 0.5), dim(p.tint ?? 0x7f9b58), list[i]);
      }
    }
    return true;
  };
  return {
    /** paints up to `most` chunks that are known and not yet painted, within r chunks, for at most ms; true: there are more */
    grow: (x: number, y: number, r: number, most = 2, ms = 0): boolean => {
      const px = Math.floor(x / TILE / CHUNK), py = Math.floor(y / TILE / CHUNK);
      const t = ms ? performance.now() : 0;
      // the nearest first
      for (let d = 0; d <= r; d++) for (let cy = Math.max(0, py - d); cy <= Math.min(land.rows - 1, py + d); cy++) {
        const edge = Math.abs(cy - py) === d;
        for (let cx = px - d; cx <= px + d; cx += edge || !d ? 1 : d * 2) {
          if (cx < 0 || cx >= land.columns) continue;
          const at = cy * land.columns + cx;
          if (done[at] || !known(cx, cy)) continue;
          if (most-- <= 0 || (ms && performance.now() - t > ms)) return true;
          done[at] = 1;
          paint(cx, cy);
          for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) fines.delete(((cy + j) >> 1) * 4096 + ((cx + i) >> 1));
          for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (cx + i >= 0 && cy + j >= 0 && cx + i < land.columns && cy + j < land.rows && done[(cy + j) * land.columns + cx + i]) alpha(cx + i, cy + j);
        }
      }
      return false;
    },
    /** x, y (units) is at ox, oy of the canvas; k: dots for a tile; true: not all of it is up to date, draw again soon */
    draw: (ctx: Context2D, x: number, y: number, ox: number, oy: number, k: number, w: number, h: number, now = 0): boolean => {
      let late = false;
      const tx = x / TILE, ty = y / TILE;
      const x0 = tx - ox / k, y0 = ty - oy / k, x1 = tx + (w - ox) / k, y1 = ty + (h - oy) / k;
      under ??= outline();
      ctx.drawImage(under, ox - tx * k, oy - ty * k, land.columns * CHUNK * k, land.rows * CHUNK * k);
      for (let j = Math.max(0, Math.floor(y0 / B)); j <= Math.floor(y1 / B); j++) for (let i = Math.max(0, Math.floor(x0 / B)); i <= Math.min(across - 1, Math.floor(x1 / B)); i++) {
        const s = sheets.get(j * across + i);
        if (!s) continue;
        if (s.fresh && (!s.image || now - s.at > 500)) (s.image = createImage({ width: B, height: B, data: s.data.slice() })), (s.fresh = false), (s.at = now);
        late ||= s.fresh;
        // a little larger than it is: no seams
        ctx.drawImage(s.image!, ox + (i * B - tx) * k, oy + (j * B - ty) * k, B * k + 0.6, B * k + 0.6);
      }
      if (k >= CLOSE) {
        const until = performance.now() + 7;
        let used = 0;
        for (let j = Math.max(0, Math.floor(y0 / Q)); j <= Math.floor(y1 / Q); j++) for (let i = Math.max(0, Math.floor(x0 / Q)); i <= Math.floor(x1 / Q); i++) {
          if (i * 2 >= land.columns || j * 2 >= land.rows) continue;
          const key = j * 4096 + i;
          let f = fines.get(key);
          if (!f) fines.set(key, (f = { data: new Uint8ClampedArray(N * N * 4), image: null, row: 0, used: now }));
          f.used = now;
          used++;
          if (!f.image) {
            if (performance.now() > until) { late = true; continue; }
            if (!refine(f, i, j, until)) { late = true; continue; }
            f.image = createImage({ width: N, height: N, data: f.data });
          }
          ctx.drawImage(f.image, ox + (i * Q - tx) * k, oy + (j * Q - ty) * k, Q * k + 0.4, Q * k + 0.4);
        }
        // the oldest ones make room
        if (fines.size > Math.max(KEEP, used * 2)) { let old = -1, t = 1e12; for (const [key, f] of fines) if (f.used < t) (t = f.used), (old = key); if (t < now) fines.delete(old); }
      }
      return late;
    },
    stands,
  };
};
export type Chart = ReturnType<typeof createChart>;
