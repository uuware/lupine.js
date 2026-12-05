// Boards of squares and hexagons: from cells to pixels and back, neighbours, shapes, ways.

export interface Cell {
  c: number;
  r: number;
}
export interface XY {
  x: number;
  y: number;
}
export interface Area extends XY {
  w: number;
  h: number;
}

// ---- squares

export interface SquareBoard {
  cols: number;
  rows: number;
  /** of a cell */
  size: number;
  gap: number;
  /** of the whole board, in the middle of its space */
  area: Area;
  cell(c: number, r: number): Area;
  center(c: number, r: number): XY;
  /** the cell at a point, null outside */
  at(x: number, y: number): Cell | null;
  /** the nearest cell for the top left corner of something, also outside */
  snap(x: number, y: number): Cell;
  inside(c: number, r: number): boolean;
  index(c: number, r: number): number;
  ofIndex(i: number): Cell;
}

/** The largest board that fits into width x height. */
export const squareBoard = (o: { cols: number; rows: number; width: number; height: number; gap?: number; padding?: number; maxCell?: number }): SquareBoard => {
  const { cols, rows, gap = 0, padding = 0 } = o;
  const size = Math.max(1, Math.min(o.maxCell ?? Infinity, Math.floor(Math.min((o.width - padding * 2 - gap * (cols - 1)) / cols, (o.height - padding * 2 - gap * (rows - 1)) / rows))));
  const [w, h] = [cols * (size + gap) - gap + padding * 2, rows * (size + gap) - gap + padding * 2];
  const area = { x: Math.round((o.width - w) / 2), y: Math.round((o.height - h) / 2), w, h };
  const [left, top, step] = [area.x + padding, area.y + padding, size + gap];
  const inside = (c: number, r: number) => c >= 0 && r >= 0 && c < cols && r < rows;
  return {
    cols, rows, size, gap, area, inside,
    cell: (c, r) => ({ x: left + c * step, y: top + r * step, w: size, h: size }),
    center: (c, r) => ({ x: left + c * step + size / 2, y: top + r * step + size / 2 }),
    at: (x, y) => {
      // a gap belongs to the nearer cell
      const [c, r] = [Math.floor((x - left + gap / 2) / step), Math.floor((y - top + gap / 2) / step)];
      return inside(c, r) ? { c, r } : null;
    },
    snap: (x, y) => ({ c: Math.round((x - left) / step), r: Math.round((y - top) / step) }),
    index: (c, r) => r * cols + c,
    ofIndex: (i) => ({ c: i % cols, r: Math.floor(i / cols) }),
  };
};

export const directions = { up: { c: 0, r: -1 }, right: { c: 1, r: 0 }, down: { c: 0, r: 1 }, left: { c: -1, r: 0 } } as const;
export type Direction = keyof typeof directions;
export const opposite = (d: Direction): Direction => (({ up: 'down', down: 'up', left: 'right', right: 'left' }) as const)[d];
export const around4: readonly Cell[] = Object.values(directions);
export const around8: readonly Cell[] = [...around4, { c: -1, r: -1 }, { c: 1, r: -1 }, { c: 1, r: 1 }, { c: -1, r: 1 }];

// ---- searching; nodes are whatever `key` can tell apart

type Key<T> = (node: T) => string | number;

/** everything that can be reached */
export const flood = <T>(start: T, next: (node: T) => readonly T[], key: Key<T>): T[] => {
  const seen = new Set([key(start)]);
  const list = [start];
  for (let i = 0; i < list.length; i++)
    for (const n of next(list[i])) {
      if (seen.has(key(n))) continue;
      seen.add(key(n));
      list.push(n);
    }
  return list;
};

/** the shortest way, with start and goal; null: none */
export const findPath = <T>(start: T, isGoal: (node: T) => boolean, next: (node: T) => readonly T[], key: Key<T>): T[] | null => {
  const from = new Map<string | number, T | null>([[key(start), null]]);
  const list = [start];
  for (let i = 0; i < list.length; i++) {
    const node = list[i];
    if (isGoal(node)) {
      const path: T[] = [];
      for (let n: T | null = node; n !== null; n = from.get(key(n))!) path.unshift(n);
      return path;
    }
    for (const n of next(node)) {
      if (from.has(key(n))) continue;
      from.set(key(n), node);
      list.push(n);
    }
  }
  return null;
};

// ---- shapes of squares

export type Shape = readonly Cell[];
/** '##.\n.##' -> cells */
export const parseShape = (text: string): Shape => text.trim().split('\n').flatMap((line, r) => [...line.trim()].flatMap((ch, c) => (ch === '.' || ch === ' ' ? [] : [{ c, r }])));
export const shapeSize = (s: Shape) => ({ cols: Math.max(...s.map((x) => x.c)) + 1, rows: Math.max(...s.map((x) => x.r)) + 1 });
/** moved to the top left corner, in order */
export const normalizeShape = (s: Shape): Shape => {
  const [c0, r0] = [Math.min(...s.map((x) => x.c)), Math.min(...s.map((x) => x.r))];
  return s.map(({ c, r }) => ({ c: c - c0, r: r - r0 })).sort((a, b) => a.r - b.r || a.c - b.c);
};
/** by a quarter to the right */
export const rotateShape = (s: Shape): Shape => normalizeShape(s.map(({ c, r }) => ({ c: -r, r: c })));
export const flipShape = (s: Shape): Shape => normalizeShape(s.map(({ c, r }) => ({ c: -c, r })));
const shapeKey = (s: Shape) => s.map(({ c, r }) => `${c},${r}`).join(' ');
/** all different positions: turned, and turned over */
export const shapeVariants = (s: Shape, flips = true): Shape[] => {
  const found = new Map<string, Shape>();
  for (let side of flips ? [normalizeShape(s), flipShape(s)] : [normalizeShape(s)])
    for (let i = 0; i < 4; i++) {
      found.set(shapeKey(side), side);
      side = rotateShape(side);
    }
  return [...found.values()];
};
export const fits = (s: Shape, at: Cell, free: (c: number, r: number) => boolean) => s.every(({ c, r }) => free(at.c + c, at.r + r));

// ---- hexagons, axial coordinates (q, r); pointed at the top unless flat

export interface Hex {
  q: number;
  r: number;
}
export const hexAround: readonly Hex[] = [{ q: 1, r: 0 }, { q: 1, r: -1 }, { q: 0, r: -1 }, { q: -1, r: 0 }, { q: -1, r: 1 }, { q: 0, r: 1 }];
export const hexKey = ({ q, r }: Hex) => `${q},${r}`;
export const hexNeighbours = (h: Hex): Hex[] => hexAround.map((d) => ({ q: h.q + d.q, r: h.r + d.r }));
export const hexDistance = (a: Hex, b: Hex) => (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2;
/** a hexagon of hexagons */
export const hexDisc = (radius: number): Hex[] => {
  const list: Hex[] = [];
  for (let r = -radius; r <= radius; r++) for (let q = Math.max(-radius, -r - radius); q <= Math.min(radius, -r + radius); q++) list.push({ q, r });
  return list;
};

export interface HexBoard {
  /** from the centre to a corner */
  size: number;
  center(h: Hex): XY;
  corners(h: Hex, inset?: number): XY[];
  at(x: number, y: number): Hex | null;
}

/** The largest board of these cells that fits. */
export const hexBoard = (o: { cells: readonly Hex[]; width: number; height: number; gap?: number; padding?: number; flat?: boolean; maxSize?: number }): HexBoard => {
  const { cells, gap = 0, padding = 0, flat } = o;
  const unit = ({ q, r }: Hex): XY => (flat ? { x: 1.5 * q, y: Math.sqrt(3) * (r + q / 2) } : { x: Math.sqrt(3) * (q + r / 2), y: 1.5 * r });
  const points = cells.map(unit);
  const half = flat ? { x: 1, y: Math.sqrt(3) / 2 } : { x: Math.sqrt(3) / 2, y: 1 };
  const [x0, x1, y0, y1] = [Math.min(...points.map((p) => p.x)) - half.x, Math.max(...points.map((p) => p.x)) + half.x, Math.min(...points.map((p) => p.y)) - half.y, Math.max(...points.map((p) => p.y)) + half.y];
  const size = Math.max(1, Math.min(o.maxSize ?? Infinity, (o.width - padding * 2) / (x1 - x0), (o.height - padding * 2) / (y1 - y0)));
  const origin = { x: o.width / 2 - ((x0 + x1) / 2) * size, y: o.height / 2 - ((y0 + y1) / 2) * size };
  const center = (h: Hex) => ({ x: origin.x + unit(h).x * size, y: origin.y + unit(h).y * size });
  const known = new Set(cells.map(hexKey));
  return {
    size, center,
    corners: (h, inset = 0) => {
      const m = center(h);
      const r = size - gap / Math.sqrt(3) - inset;
      return Array.from({ length: 6 }, (_, i) => ({ x: m.x + r * Math.cos(((i * 60 - (flat ? 0 : 30)) * Math.PI) / 180), y: m.y + r * Math.sin(((i * 60 - (flat ? 0 : 30)) * Math.PI) / 180) }));
    },
    at: (px, py) => {
      const [x, y] = [(px - origin.x) / size, (py - origin.y) / size];
      const [q, r] = flat ? [(2 / 3) * x, y / Math.sqrt(3) - x / 3] : [x / Math.sqrt(3) - y / 3, (2 / 3) * y];
      // round to the nearest: q + r + s = 0
      let [a, b, c] = [Math.round(q), Math.round(r), Math.round(-q - r)];
      const [da, db, dc] = [Math.abs(a - q), Math.abs(b - r), Math.abs(c + q + r)];
      if (da > db && da > dc) a = -b - c;
      else if (db > dc) b = -a - c;
      const hex = { q: a + 0, r: b + 0 };
      return known.has(hexKey(hex)) ? hex : null;
    },
  };
};

// ---- what is at a point

export const inArea = (p: XY, a: Area, margin = 0) => p.x >= a.x - margin && p.y >= a.y - margin && p.x < a.x + a.w + margin && p.y < a.y + a.h + margin;
export const inCircle = (p: XY, center: XY, radius: number) => Math.hypot(p.x - center.x, p.y - center.y) <= radius;
export const inPolygon = (p: XY, polygon: readonly XY[]) => {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [a, b] = [polygon[i], polygon[j]];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
};
/** the last one of the list (what is painted last is on top) */
export const hitTop = <T>(list: readonly T[], hit: (item: T) => boolean): T | null => {
  for (let i = list.length - 1; i >= 0; i--) if (hit(list[i])) return list[i];
  return null;
};
