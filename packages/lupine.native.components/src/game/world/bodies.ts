import { Chunk, Land, propKey, TILE_BITS } from './land';
import { distance } from './maths';
import type { Beast, Blow } from './types';

// Moving bodies against land and plants, and the shapes of blows.

/** where a blow arrives: a disc, a line with a width, or a cone (its cosine) */
export interface Shape {
  kind: 'disc' | 'line' | 'cone' | 'none';
  x: number;
  y: number;
  r: number;
  hx: number;
  hy: number;
  long: number;
  arc: number;
}
export const bodies = (land: Land, solid: (tx: number, ty: number, swims: boolean, flies: boolean) => boolean, isGone: (key: number) => boolean) => {
  const props = land.plan.props;
  const hits = (x: number, y: number, r: number, swims: boolean, flies: boolean) => {
    const x0 = (x - r) >> TILE_BITS;
    const x1 = (x + r) >> TILE_BITS;
    const y0 = (y - r) >> TILE_BITS;
    const y1 = (y + r) >> TILE_BITS;
    if (solid(x0, y0, swims, flies)) return true;
    if (x1 !== x0 && solid(x1, y0, swims, flies)) return true;
    if (y1 !== y0 && (solid(x0, y1, swims, flies) || (x1 !== x0 && solid(x1, y1, swims, flies)))) return true;
    return false;
  };
  const nothingNear = (tx: number, ty: number) => {
    for (let q = ty - 1; q <= ty + 1; q++) for (let p = tx - 1; p <= tx + 1; p++) if (land.chunk(p >> 4, q >> 4).block[(q & 15) * 16 + (p & 15)]) return false;
    return true;
  };
  /** the middle of a body that stands on free land never goes into a wall, however much its sides touch one: else it walks on through the whole mountain */
  const deeper = (b: { x: number; y: number }, x: number, y: number, swims: boolean, flies: boolean) =>
    (x >> TILE_BITS !== b.x >> TILE_BITS || y >> TILE_BITS !== b.y >> TILE_BITS) && solid(x >> TILE_BITS, y >> TILE_BITS, swims, flies) && !solid(b.x >> TILE_BITS, b.y >> TILE_BITS, swims, flies);
  /** Goes by dx, dy; slides along walls and around trunks. Long ways in several steps. */
  const walk = (b: { x: number; y: number }, dx: number, dy: number, r: number, swims: boolean, flies: boolean): void => {
    const l = distance(dx, dy);
    if (l < 1e-9) return;
    const n = Math.ceil(l / 14);
    const sx = dx / n, sy = dy / n;
    for (let i = 0; i < n; i++) {
      // who stands in a wall already (a gate that closed, a jump) may get out
      const x = b.x + sx;
      const y = b.y + sy;
      // on the same tiles as before nothing can be in the way
      // (numbers cut by >> cost much less than Math.floor, and nobody stands at less than 0)
      const newX = (x - r) >> TILE_BITS !== (b.x - r) >> TILE_BITS || (x + r) >> TILE_BITS !== (b.x + r) >> TILE_BITS;
      const newY = (y - r) >> TILE_BITS !== (b.y - r) >> TILE_BITS || (y + r) >> TILE_BITS !== (b.y + r) >> TILE_BITS;
      const inside = (newX || newY) && hits(b.x, b.y, r, swims, flies);
      if ((!newX || inside || !hits(x, b.y, r, swims, flies)) && !deeper(b, x, b.y, swims, flies)) b.x = x;
      if ((!newY || inside || !hits(b.x, y, r, swims, flies)) && !deeper(b, b.x, y, swims, flies)) b.y = y;
      if (flies) continue;
      const tx = b.x >> TILE_BITS;
      const ty = b.y >> TILE_BITS;
      let c: Chunk | undefined = land.chunk(tx >> 4, ty >> 4);
      // most of the land has nothing to bump into: that is found once for each tile
      const at = (ty & 15) * 16 + (tx & 15);
      if (!c.empty[at] && c.cx >= 0) c.empty[at] = nothingNear(tx, ty) ? 1 : 2;
      if (c.empty[at] === 1) continue;
      for (let q = ty - 1; q <= ty + 1; q++) for (let p = tx - 1; p <= tx + 1; p++) {
        if (!c || p >> 4 !== c.cx || q >> 4 !== c.cy) c = land.chunk(p >> 4, q >> 4);
        const k = c.block[(q & 15) * 16 + (p & 15)];
        if (!k) continue;
        const o = c.props[k - 1];
        const ex = b.x - o.x;
        const ey = b.y - o.y;
        const far = r + props[o.kind].r;
        const d2 = ex * ex + ey * ey;
        if (d2 >= far * far || d2 < 1e-6 || isGone(propKey(land, c, k - 1))) continue;
        const d = Math.sqrt(d2);
        const m = (far - d) / d;
        if (!hits(b.x + ex * m, b.y + ey * m, r, swims, flies) && !deeper(b, b.x + ex * m, b.y + ey * m, swims, flies)) {
          b.x += ex * m;
          b.y += ey * m;
        }
      }
    }
  };
  /** what a blow covers, from the moment when its place is fixed */
  const blowShape = (b: Beast, w: Blow): Shape => {
    const size = b.size;
    const s: Shape = { kind: 'disc', x: b.x, y: b.y, r: w.reach * size, hx: b.hx, hy: b.hy, long: 0, arc: -1 };
    if (w.shape === 'bite') {
      s.x += b.hx * w.reach * size;
      s.y += b.hy * w.reach * size;
      s.r = w.wide * size;
    } else if (w.shape === 'charge') {
      s.kind = 'line';
      s.r = w.wide * size;
      s.long = b.act === 'hit' ? w.wide * size * 0.9 : w.reach;
    } else if (w.shape === 'leap') {
      s.x = b.ax;
      s.y = b.ay;
      s.r = w.wide * size;
    } else if (w.shape === 'spit') {
      s.kind = 'line';
      s.r = w.wide * 1.3;
      s.long = w.reach;
    } else if (w.shape === 'breath') {
      s.kind = 'cone';
      s.arc = w.wide;
    } else if (w.shape === 'sweep' && w.dir !== 'round') {
      s.kind = 'cone';
      s.arc = w.wide;
      if (w.dir === 'back') (s.hx = -b.hx), (s.hy = -b.hy);
    } else if (w.shape === 'call' && !w.power) s.kind = 'none';
    return s;
  };
  const inBlow = (s: Shape, x: number, y: number, r: number): boolean => {
    if (s.kind === 'none') return false;
    const dx = x - s.x;
    const dy = y - s.y;
    const d = distance(dx, dy);
    if (s.kind === 'disc') return d < s.r + r;
    const along = dx * s.hx + dy * s.hy;
    if (s.kind === 'line') return along > -r && along < s.long + r && Math.abs(dy * s.hx - dx * s.hy) < s.r + r;
    return d < s.r + r && (d < r * 2 || along / (d || 1) > s.arc);
  };
  return { walk, hits, blowShape, inBlow };
};
