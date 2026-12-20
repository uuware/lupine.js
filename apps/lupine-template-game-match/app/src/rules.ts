// The rules, without anything on the screen: the pages show a State and call these functions.
//
// Tiles lie in layers; a tile that a tile of a higher layer overlaps is covered and can't be taken. A tile that is
// taken goes into the tray, next to those like it; `match` alike leave it. A full tray loses, an empty board wins.
// Other games of the kind change these functions: two alike (pairs), a tray of 4 and more layers, or tiles that merge.
import { Random, seededRandom } from 'lupine.native.components/game';

export interface Tile {
  id: number;
  /** which picture (an index into config.tiles) */
  kind: number;
  /** the middle, in tiles from the middle of the board: tiles of a layer with an odd width lie half a tile apart */
  x: number;
  y: number;
  /** the layer, 0 at the bottom */
  z: number;
}

export interface State {
  board: Tile[];
  /** set aside by the helper: they can be taken again (they are never covered) */
  aside: Tile[];
  tray: Tile[];
  /** the tile that was taken last, while it is in the tray: undo puts it back */
  last: number | null;
  /** of the helpers in this level */
  used: { undo: number; shuffle: number; aside: number };
  revived: boolean;
}

/** A level of levels.json: the layers from the bottom, each a picture of rows ('#': a tile, '.': none). */
export interface Level {
  layers: string[];
  /** how many pictures */
  kinds: number;
  /** how far apart the alike tiles may be in a way to solve it: 3 (easy) to 9 (hard), default 6 */
  mix?: number;
}

export interface Rules {
  tray: number;
  match: number;
}

/** Each layer centred on the board: a layer one wider or narrower than the one below lies half a tile apart. */
export const positions = (level: Level) =>
  level.layers.flatMap((layer, z) => {
    const rows = layer.trim().split('\n').map((row) => row.trim());
    const cols = Math.max(...rows.map((row) => row.length));
    return rows.flatMap((row, r) => [...row].flatMap((ch, c) => (ch === '#' ? [{ x: c - (cols - 1) / 2, y: r - (rows.length - 1) / 2, z }] : [])));
  });

/** covered: a tile of a higher layer lies over a part of it */
export const isFree = (t: Tile, board: readonly Pick<Tile, 'x' | 'y' | 'z' | 'id'>[]) => !board.some((o) => o.z > t.z && Math.abs(o.x - t.x) < 1 && Math.abs(o.y - t.y) < 1);

/**
 * The tiles of a level, with pictures that can always be solved: tiles are taken away one by one, each time one that
 * is free (in a random order of the seed); the pictures are then given in groups of `match` along that way, mixed a
 * little (a window of `mix` tiles). Taking them in that order never has more than `mix` - 1 tiles in the tray.
 */
export const deal = (level: Level, seed: string | number, rules: Rules, kindsAvailable: number): Tile[] => {
  const random = seededRandom(seed);
  let spots = positions(level).map((p, id) => ({ ...p, id, kind: 0 }));
  // a whole number of groups: the last ones of the top layer go
  spots = spots.slice(0, spots.length - (spots.length % rules.match));
  const way: Tile[] = [];
  let left = spots.slice();
  while (left.length) {
    const free = left.filter((t) => isFree(t, left));
    const t = random.pick(free);
    way.push(t);
    left = left.filter((o) => o !== t);
  }
  const kinds = Math.max(1, Math.min(level.kinds, kindsAvailable));
  // which pictures (of all of them) this level uses, and in which order the groups come
  const faces = random.shuffle(Array.from({ length: kindsAvailable }, (_, i) => i)).slice(0, kinds);
  const groups = way.length / rules.match;
  const order = random.shuffle(Array.from({ length: groups }, (_, g) => faces[g % kinds]));
  const kindsOnWay = way.map((_, i) => order[Math.floor(i / rules.match)]);
  // a window must hold whole groups, and less than a full tray
  const most = Math.floor((rules.tray - 1) / (rules.match - 1)) * rules.match;
  const mix = Math.max(rules.match, Math.min(most, Math.round((level.mix ?? 6) / rules.match) * rules.match));
  for (let at = 0; at < kindsOnWay.length; at += mix) {
    const part = random.shuffle(kindsOnWay.slice(at, at + mix));
    part.forEach((k, i) => (kindsOnWay[at + i] = k));
  }
  way.forEach((t, i) => (t.kind = kindsOnWay[i]));
  return spots;
};

/** A level made from a seed (the challenge of the day): layers that get smaller, each with holes. */
export const makeLevel = (seed: string, o: { layers: number; size: number; kinds: number }): Level => {
  const random = seededRandom(seed);
  const layers: string[] = [];
  for (let z = 0; z < o.layers; z++) {
    const size = Math.max(2, o.size - Math.floor(z / 2) - (z % 2));
    const rows = Array.from({ length: size }, (_, r) =>
      Array.from({ length: size }, (_, c) => {
        // the same left and right, like most stacks
        const mirror = Math.min(c, size - 1 - c);
        return random.chance(z === 0 ? 0.85 : 0.7) || mirror === Math.floor(size / 2) ? '#' : '.';
      }).join(''),
    );
    layers.push(rows.map((row) => row.slice(0, Math.ceil(size / 2)) + [...row.slice(0, Math.floor(size / 2))].reverse().join('')).join('\n'));
  }
  return { layers, kinds: o.kinds, mix: 6 };
};

export const start = (tiles: Tile[]): State => ({ board: tiles, aside: [], tray: [], last: null, used: { undo: 0, shuffle: 0, aside: 0 }, revived: false });

/** Into the tray, after the last one like it. null: it can't be taken (covered, not there, the tray is full). */
export const take = (s: State, id: number, rules: Rules): State | null => {
  if (s.tray.length >= rules.tray) return null;
  const onBoard = s.board.find((t) => t.id === id);
  const t = onBoard && isFree(onBoard, s.board) ? onBoard : s.aside.find((a) => a.id === id);
  if (!t) return null;
  const after = s.tray.map((o) => o.kind).lastIndexOf(t.kind);
  const tray = after < 0 ? [...s.tray, t] : [...s.tray.slice(0, after + 1), t, ...s.tray.slice(after + 1)];
  return { ...s, board: s.board.filter((o) => o !== t), aside: s.aside.filter((o) => o !== t), tray, last: onBoard ? t.id : null };
};

/** The group that is complete leaves the tray; kind: of the group, or null when none is. */
export const settle = (s: State, rules: Rules): { state: State; kind: number | null } => {
  const kind = s.tray.find((t) => s.tray.filter((o) => o.kind === t.kind).length >= rules.match)?.kind;
  if (kind === undefined) return { state: s, kind: null };
  let n = 0;
  const tray = s.tray.filter((t) => t.kind !== kind || ++n > rules.match);
  return { state: { ...s, tray, last: s.tray.some((t) => t.id === s.last && t.kind === kind) ? null : s.last }, kind };
};

export const status = (s: State, rules: Rules): 'playing' | 'won' | 'lost' => {
  if (!s.board.length && !s.aside.length && !s.tray.length) return 'won';
  return s.tray.length >= rules.tray ? 'lost' : 'playing';
};

// ---- the helpers

/** The last tile taken goes back to its place. */
export const undo = (s: State): State | null => {
  const t = s.tray.find((o) => o.id === s.last);
  if (!t) return null;
  return { ...s, board: [...s.board, t], tray: s.tray.filter((o) => o !== t), last: null, used: { ...s.used, undo: s.used.undo + 1 } };
};

/** The pictures of the board change places (the places stay). */
export const shuffle = (s: State, random: Random = seededRandom()): State | null => {
  if (s.board.length < 2) return null;
  const kinds = random.shuffle(s.board.map((t) => t.kind));
  return { ...s, board: s.board.map((t, i) => ({ ...t, kind: kinds[i] })), last: null, used: { ...s.used, shuffle: s.used.shuffle + 1 } };
};

/** The first `count` tiles of the tray go aside (above the tray), where they can be taken again. */
export const putAside = (s: State, count = 3, counted = true): State | null => {
  if (!s.tray.length) return null;
  const out = s.tray.slice(0, count);
  return { ...s, aside: [...s.aside, ...out], tray: s.tray.slice(out.length), last: null, used: counted ? { ...s.used, aside: s.used.aside + 1 } : s.used };
};

/** after sharing: the tray is no longer full */
export const revive = (s: State): State | null => (s.revived ? null : { ...putAside(s, 3, false)!, revived: true });

export const helpersUsed = (s: State) => s.used.undo + s.used.shuffle + s.used.aside;

/** 3 without helpers, 2 with up to `twoStars`, 1 otherwise (a revive counts as many helpers) */
export const stars = (s: State, twoStars: number) => {
  const n = helpersUsed(s) + (s.revived ? twoStars + 1 : 0);
  return n === 0 ? 3 : n <= twoStars ? 2 : 1;
};

/** A way to solve it from here, if taking the free tiles in some order gets there (for tests and hints): tile ids. */
export const solve = (s: State, rules: Rules, limit = 20000): number[] | null => {
  let tries = 0;
  const go = (st: State, way: number[]): number[] | null => {
    const now = status(st, rules);
    if (now === 'won') return way;
    if (now === 'lost' || ++tries > limit) return null;
    const free = [...st.aside, ...st.board.filter((t) => isFree(t, st.board))];
    // first the tiles that complete a group, then those that start one with others in the tray
    const inTray = (k: number) => st.tray.filter((t) => t.kind === k).length;
    free.sort((a, b) => inTray(b.kind) - inTray(a.kind));
    for (const t of free) {
      let next = take(st, t.id, rules);
      if (!next) continue;
      for (let r = settle(next, rules); r.kind !== null; r = settle(next, rules)) next = r.state;
      const found = go(next, [...way, t.id]);
      if (found) return found;
    }
    return null;
  };
  return go(s, []);
};
