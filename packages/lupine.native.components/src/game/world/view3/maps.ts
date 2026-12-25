import * as THREE from 'three';
import { hills, limit, spot } from '../maths';
import { CHUNK, Land, TILE } from '../land';
import type { Look3 } from './look';

// The land around the player as pictures that the graphics card reads: height (two samples a tile), and for each tile its ground, what
// grows there, shade and moisture. They go round and round: what is far away on one side is overwritten by what comes on the other.
// So the land needs no meshes of its own, and the memory stays the same however large the world is.

/** tiles that the pictures cover in each direction */
import { TILE_SPAN } from './sizes';
export const SPAN = TILE_SPAN;
const FINE = SPAN * 2;
export type Maps = ReturnType<typeof createMaps>;

export const createMaps = (land: Land, look: Look3) => {
  const M = TILE / look.metre;
  const heights = new Float32Array(FINE * FINE);
  const half = new Uint16Array(FINE * FINE);
  const tiles = new Uint8Array(SPAN * SPAN * 4);
  const smooth = { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false } as const;
  const heightMap = Object.assign(new THREE.DataTexture(half, FINE, FINE, THREE.RedFormat, THREE.HalfFloatType), smooth, { needsUpdate: true });
  const tileMap = Object.assign(new THREE.DataTexture(tiles, SPAN, SPAN, THREE.RGBAFormat, THREE.UnsignedByteType), { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, needsUpdate: true });
  // small pieces for the card, one land chunk each
  const F = CHUNK * 2;
  const pieceH = new THREE.DataTexture(new Uint16Array(F * F), F, F, THREE.RedFormat, THREE.HalfFloatType);
  const pieceT = new THREE.DataTexture(new Uint8Array(CHUNK * CHUNK * 4), CHUNK, CHUNK, THREE.RGBAFormat, THREE.UnsignedByteType);
  /** which chunk lies at each place of the pictures */
  const N = SPAN / CHUNK;
  const has = new Int32Array(N * N).fill(-1);
  const groundIds = Object.values(land.plan.grounds).map((g) => g.id);
  const deep = land.plan.grounds.map((g) => (g.deep ? 1 : 0));
  const looks = groundIds.map((id) => look.grounds[id]);

  const E = CHUNK + 4;
  const up = new Float32Array(E * E);
  const low = new Float32Array(E * E);
  const up2 = new Float32Array(E * E), low2 = new Float32Array(E * E);
  const blur = (a: Float32Array, b: Float32Array) => {
    for (let j = 1; j < E - 1; j++) for (let i = 1; i < E - 1; i++) {
      const q = j * E + i;
      b[q] = (a[q] * 4 + (a[q - 1] + a[q + 1] + a[q - E] + a[q + E]) * 2 + a[q - E - 1] + a[q - E + 1] + a[q + E - 1] + a[q + E + 1]) / 16;
    }
  };
  const ease = (a: number, b: number, v: number) => { const t = limit((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const plain = (x: number, y: number) => hills(land.seed + 77, x * 0.045, y * 0.045) * 0.75 + hills(land.seed + 78, x * 0.21, y * 0.21) * 0.16;
  /** a row or two at a time */
  function* fill(cx: number, cy: number): Generator<void> {
    const x0 = cx * CHUNK, y0 = cy * CHUNK;
    for (let j = 0; j < E; j++) for (let i = 0; i < E; i++) {
      const tx = x0 + i - 2, ty = y0 + j - 2;
      const c = land.chunk(tx >> 4, ty >> 4);
      const at = (ty & 15) * CHUNK + (tx & 15);
      up[j * E + i] = c.high[at];
      low[j * E + i] = c.high[at] ? 0 : deep[c.ground[at]];
    }
    blur(up, up2);
    blur(low, low2);
    yield;
    const z = Math.max(0, land.zoneAt(x0 + 8, y0 + 8));
    const zone = look.zones[z];
    const read = (a: Float32Array, i: number, j: number) => {
      // two samples a tile: the first on its middle, the second between it and the next
      const p = (i >> 1) + 2, q = (j >> 1) + 2;
      const at = q * E + p;
      return i & 1 ? (j & 1 ? (a[at] + a[at + 1] + a[at + E] + a[at + E + 1]) / 4 : (a[at] + a[at + 1]) / 2) : j & 1 ? (a[at] + a[at + E]) / 2 : a[at];
    };
    const ph = pieceH.image.data as Uint16Array;
    for (let j = 0; j < F; j++) for (let i = 0; i < F; i++) {
      if (!i && j % 3 === 2) yield;
      const x = x0 + i / 2, y = y0 + j / 2;
      const h = ease(0.3, 0.78, read(up2, i, j));
      const w = ease(0.25, 0.85, read(low2, i, j));
      const mesa = zone.lift * (0.72 + 0.7 * hills(land.seed + 79, x * 0.09, y * 0.09));
      const v = plain(x, y) * (1 - w) + h * mesa - w * 1.05 + (h > 0.05 && h < 0.98 ? (hills(land.seed + 80, x * 0.8, y * 0.8) - 0.5) * 0.7 : 0);
      const at = ((y0 * 2 + j) & (FINE - 1)) * FINE + ((x0 * 2 + i) & (FINE - 1));
      heights[at] = v;
      half[at] = ph[j * F + i] = THREE.DataUtils.toHalfFloat(v);
    }
    yield;
    const pt = pieceT.image.data as Uint8Array;
    const c = land.chunk(cx, cy);
    for (let j = 0; j < CHUNK; j++) for (let i = 0; i < CHUNK; i++) {
      const q = j * CHUNK + i;
      const at = (((y0 + j) & (SPAN - 1)) * SPAN + ((x0 + i) & (SPAN - 1))) * 4;
      const g = c.ground[q];
      const l = looks[g];
      const e = (j + 2) * E + i + 2;
      const high = c.high[q];
      const luck = hills(land.seed + 81, (x0 + i) * 0.13, (y0 + j) * 0.13);
      const edge = up2[e] > 0.04 && up2[e] < 0.96;
      tiles[at] = pt[q * 4] = g;
      tiles[at + 1] = pt[q * 4 + 1] = Math.round(255 * limit((l.cover ?? 0) * (0.45 + luck * 1.1) * (high && edge ? 0.25 : 1), 0, 1));
      const covers = l.covers ?? [0];
      tiles[at + 2] = pt[q * 4 + 2] = covers[Math.floor(spot(land.seed + 82, x0 + i, y0 + j) ** 2 * covers.length)] ?? 0;
      tiles[at + 3] = pt[q * 4 + 3] = 255;
    }
    yield;
    // trees make the ground around them dark, high land the foot of its walls
    for (let j = 0; j < CHUNK; j++) for (let i = 0; i < CHUNK; i++) {
      const e = (j + 2) * E + i + 2;
      if (up2[e] > 0.02 && !up[e]) dark(x0 + i, y0 + j, 1 - up2[e] * 0.55, pt, x0, y0);
    }
    for (const p of c.props) {
      const l = look.props[land.plan.props[p.kind].id];
      if (!l?.shade) continue;
      const tx = p.x / TILE - 0.5, ty = p.y / TILE - 0.5, r = l.shade / M;
      for (let j = Math.floor(ty - r); j <= ty + r; j++) for (let i = Math.floor(tx - r); i <= tx + r; i++) {
        const d = Math.hypot(i - tx, j - ty) / r;
        if (d < 1) dark(i, j, 0.52 + 0.48 * d, pt, x0, y0);
      }
    }
    has[(cy & (N - 1)) * N + (cx & (N - 1))] = keyOf(cx, cy);
  }
  let job: { cx: number; cy: number; g: Generator<void> } | undefined;
  const dark = (tx: number, ty: number, f: number, pt: Uint8Array, x0: number, y0: number) => {
    // only inside this chunk: its neighbors look after themselves
    const i = tx - x0, j = ty - y0;
    if (i < 0 || j < 0 || i >= CHUNK || j >= CHUNK) return;
    const at = ((ty & (SPAN - 1)) * SPAN + (tx & (SPAN - 1))) * 4 + 3;
    tiles[at] = pt[(j * CHUNK + i) * 4 + 3] = Math.max(70, Math.round(tiles[at] * f));
  };
  const keyOf = (cx: number, cy: number) => (cy + 1) * (land.columns + 4) + cx + 1;
  const missing = (cx: number, cy: number) => cx >= -1 && cy >= -1 && cx <= land.columns && cy <= land.rows && has[(cy & (N - 1)) * N + (cx & (N - 1))] !== keyOf(cx, cy);
  let times = 0;
  const place = new THREE.Vector2();
  let fresh = true;
  return {
    M, heightMap, tileMap,
    /** goes on with the nearest pieces that are missing within r tiles, while `more` says so; false: nothing to do. Without a renderer: before the first picture */
    near: (tx: number, ty: number, r: number, renderer: THREE.WebGLRenderer | null, more: () => boolean): boolean => {
      const px = Math.floor(tx / CHUNK), py = Math.floor(ty / CHUNK);
      const n = Math.min(N / 2 - 1, Math.ceil(r / CHUNK));
      for (;;) {
        if (!job) {
          search: for (let d = 0; d <= n; d++) for (let j = -d; j <= d; j++) for (let i = -d; i <= d; i++) {
            if (Math.max(Math.abs(i), Math.abs(j)) !== d || !missing(px + i, py + j)) continue;
            job = { cx: px + i, cy: py + j, g: fill(px + i, py + j) };
            break search;
          }
          if (!job) return false;
        }
        let done = false;
        do done = !!job.g.next().done; while (!done && more());
        if (done) {
          times++;
          const { cx, cy } = job;
          job = undefined;
          if (renderer && !fresh) {
            pieceH.needsUpdate = pieceT.needsUpdate = true;
            renderer.copyTextureToTexture(pieceH, heightMap, null, place.set((cx * F) & (FINE - 1), (cy * F) & (FINE - 1)));
            renderer.copyTextureToTexture(pieceT, tileMap, null, place.set((cx * CHUNK) & (SPAN - 1), (cy * CHUNK) & (SPAN - 1)));
          }
        }
        if (!more()) return true;
      }
    },
    /** after the first round: all of it goes to the card at once */
    send: () => void ((heightMap.needsUpdate = tileMap.needsUpdate = true), (fresh = false)),
    ready: (tx: number, ty: number) => !missing(Math.floor(tx / CHUNK), Math.floor(ty / CHUNK)),
    /** how many pieces have come: another number, another land */
    pieces: () => times,
    /** how densely it grows at most on n x n tiles and right around them, 0 to 1 */
    grows: (tx: number, ty: number, n: number): number => {
      let v = 0;
      for (let j = -1; j <= n; j++) for (let i = -1; i <= n; i++) { const g = tiles[(((ty + j) & (SPAN - 1)) * SPAN + ((tx + i) & (SPAN - 1))) * 4 + 1]; if (g > v) v = g; }
      return v / 255;
    },
    /** height of the land in metres; x, y in units of the rules */
    height: (x: number, y: number): number => {
      const a = (x / TILE - 0.5) * 2, b = (y / TILE - 0.5) * 2;
      const i = Math.floor(a), j = Math.floor(b);
      const u = a - i, v = b - j;
      const at = (p: number, q: number) => heights[(q & (FINE - 1)) * FINE + (p & (FINE - 1))];
      return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
    },
    edge: (tx: number, ty: number) => {
      // high land next to low land
      if (!land.high(tx, ty)) return false;
      return !land.high(tx + 1, ty) || !land.high(tx - 1, ty) || !land.high(tx, ty + 1) || !land.high(tx, ty - 1);
    },
    dispose: () => [heightMap, tileMap, pieceH, pieceT].forEach((t) => t.dispose()),
  };
};
