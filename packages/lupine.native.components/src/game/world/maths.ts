// Numbers that are the same on every device: only + - * / and square roots, no Math.sin, no Math.random. What two players
// compute apart from each other ends in the same state.

const TAU = 6.283185307179586;
/** radians */
export const sine = (a: number): number => {
  a -= Math.floor(a / TAU + 0.5) * TAU;
  // folded into -90 to 90 degrees
  if (a > 1.5707963267948966) a = 3.141592653589793 - a;
  else if (a < -1.5707963267948966) a = -3.141592653589793 - a;
  const q = a * a;
  return a * (1 + q * (-0.16666666666666666 + q * (0.008333333333333333 + q * (-0.0001984126984126984 + q * 0.0000027557319223985893))));
};
export const cosine = (a: number): number => sine(a + 1.5707963267948966);
export const root = Math.sqrt;
export const distance = (dx: number, dy: number): number => Math.sqrt(dx * dx + dy * dy);
export const limit = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

/** A number from 0 to 1 for a place: always the same one. */
export const spot = (seed: number, x: number, y: number): number => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h = Math.imul(h ^ (h >>> 15), 1540483477);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Soft hills between 0 and 1. */
export const hills = (seed: number, x: number, y: number): number => {
  const i = Math.floor(x);
  const j = Math.floor(y);
  let u = x - i;
  let v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = spot(seed, i, j);
  const b = spot(seed, i + 1, j);
  const c = spot(seed, i, j + 1);
  const d = spot(seed, i + 1, j + 1);
  return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v;
};
/** Hills with smaller hills on them. */
export const rough = (seed: number, x: number, y: number): number => hills(seed, x, y) * 0.6 + hills(seed + 17, x * 2.1, y * 2.1) * 0.28 + hills(seed + 31, x * 4.3, y * 4.3) * 0.12;

/** The dice of a world lie in its state: { dice: number }. 0 up to, not including, 1. */
export const roll = (s: { dice: number }): number => {
  s.dice = (s.dice + 0x6d2b79f5) | 0;
  let t = Math.imul(s.dice ^ (s.dice >>> 15), 1 | s.dice);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
/** a whole number from a to b */
export const rollInt = (s: { dice: number }, a: number, b: number): number => a + Math.floor(roll(s) * (b - a + 1));

/** Everything in a state as one number: to compare two worlds. Order of keys counts, functions and undefined don't. */
export const fingerprint = (value: unknown): number => {
  let h = 2166136261;
  const put = (n: number) => {
    h = Math.imul(h ^ (n & 0xffff), 16777619);
    h = Math.imul(h ^ (n >>> 16), 16777619);
  };
  const walk = (v: any) => {
    if (typeof v === 'number') {
      put(Math.floor(v));
      put(Math.round((v - Math.floor(v)) * 1e9));
    } else if (typeof v === 'string') for (let i = 0; i < v.length; i++) put(v.charCodeAt(i));
    else if (Array.isArray(v)) {
      put(v.length);
      for (const e of v) walk(e);
    } else if (v && typeof v === 'object') for (const k of Object.keys(v).sort()) {
      if (v[k] === undefined || typeof v[k] === 'function') continue;
      walk(k);
      walk(v[k]);
    } else put(v ? 1 : 2);
  };
  walk(value);
  return h >>> 0;
};
