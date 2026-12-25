import type { Area, XY } from './board';

// Do two things touch? For games that need no more physics than that.

export interface Disc extends XY {
  r: number;
}
export const boxesTouch = (a: Area, b: Area) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const discsTouch = (a: Disc, b: Disc) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 < (a.r + b.r) ** 2;
export const discTouchesBox = (d: Disc, b: Area) => {
  const [x, y] = [Math.max(b.x, Math.min(d.x, b.x + b.w)), Math.max(b.y, Math.min(d.y, b.y + b.h))];
  return (d.x - x) ** 2 + (d.y - y) ** 2 < d.r * d.r;
};
/** The shortest way out of b for a: null when they don't touch. Add it to a's place. */
export const wayOut = (a: Area, b: Area): XY | null => {
  if (!boxesTouch(a, b)) return null;
  const [left, right, up, down] = [a.x + a.w - b.x, b.x + b.w - a.x, a.y + a.h - b.y, b.y + b.h - a.y];
  const least = Math.min(left, right, up, down);
  return least === left ? { x: -left, y: 0 } : least === right ? { x: right, y: 0 } : least === up ? { x: 0, y: -up } : { x: 0, y: down };
};
