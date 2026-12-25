import { TILE } from './land';
import { distance } from './maths';
import { findPath } from './paths';
import type { World } from './sim';

/** Walks to a place by himself, for a tap on what is next: gives the direction of each step like a thumb. It looks at the land around
 *  him, not at all of it, so it may stop before something wide; the thumb takes over at any time. It changes nothing in the world. */
export const createWalker = (w: World, player = 0) => {
  let goal: { x: number; y: number } | null = null;
  let way: number[] = [];
  let next = 0;
  let last = { x: 0, y: 0, n: 0 };
  let nearest = 1e9;
  let tries = 0;
  const me = () => w.state.players[player];
  const free = w.freeTile();
  /** room for his shoulders: not along the edge of a rock */
  const look = () => {
    const p = me();
    const at = (v: number) => Math.floor(v / TILE);
    const list = findPath(at(p.x), at(p.y), at(goal!.x), at(goal!.y), free, { most: 1600, near: 1.5 });
    (way = list ?? []), (next = 0);
  };
  const clear = (x: number, y: number) => {
    const p = me();
    const d = distance(x - p.x, y - p.y) || 1;
    for (let i = 14; i < d; i += 14) for (const e of [-12, 12]) if (!free(Math.floor((p.x + ((x - p.x) * i - (y - p.y) * e) / d) / TILE), Math.floor((p.y + ((y - p.y) * i + (x - p.x) * e) / d) / TILE))) return false;
    return true;
  };
  const walker = {
    on: () => !!goal,
    to: (x: number, y: number) => {
      (goal = { x, y }), (nearest = 1e9), (tries = 0);
      (last = { x: me().x, y: me().y, n: 0 });
      look();
    },
    stop: () => void (goal = null),
    /** the direction of this step; null: he is there, or there is no way on */
    think: (): { x: number; y: number } | null => {
      if (!goal) return null;
      const p = me();
      const d = distance(goal.x - p.x, goal.y - p.y);
      if (d < 46) return (goal = null);
      const at = (i: number): [number, number] => [(way[i] + 0.5) * TILE, (way[i + 1] + 0.5) * TILE];
      while (next < way.length && distance(at(next)[0] - p.x, at(next)[1] - p.y) < 20) next += 2;
      // corners are cut where nothing stands
      while (next + 2 < way.length && clear(...at(next + 2))) next += 2;
      if (++last.n >= 45) {
        const stuck = distance(p.x - last.x, p.y - last.y) < 20;
        last = { x: p.x, y: p.y, n: 0 };
        if (stuck) { if (++tries > 2) return (goal = null); next = way.length; }
      }
      if (next >= way.length) {
        // the end of what was looked at: on from here, as long as it gets nearer
        if (d > nearest - 20 && ++tries > 2) return (goal = null);
        nearest = Math.min(nearest, d);
        look();
        if (!way.length) return (goal = null);
      }
      const [x, y] = at(next);
      const l = distance(x - p.x, y - p.y) || 1;
      return { x: (x - p.x) / l, y: (y - p.y) / l };
    },
  };
  return walker;
};
export type Walker = ReturnType<typeof createWalker>;
