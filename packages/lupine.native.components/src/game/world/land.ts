import { distance, hills, limit, rough, spot } from './maths';

// The land: endless detail out of one number, so only what has changed is stored. It is made of zones (a rectangle each,
// with its own ground, plants and height); chunks of 16 x 16 tiles are made when somebody comes near. What a zone needs
// (places) is always there, and roads lead to all of it.

export const TILE = 32;
/** x >> TILE_BITS is the tile of a place */
export const TILE_BITS = 5;
export const CHUNK = 16;

/** what the ground is like: walk 1 as usual, less: slower, 0: nobody walks there */
export interface Ground {
  id: string;
  walk: number;
  /** water: who swims or has a raft can cross it */
  deep?: boolean;
}
/** Something that stands on the land. */
export interface PropKind {
  id: string;
  /** how large it is where one bumps into it; 0: one walks through it */
  r: number;
  /** what it gives, with which tool, after how many hits */
  gives?: { [item: string]: [number, number] };
  hits?: number;
  /** without it: slower, or not at all with `only` */
  tool?: string;
  only?: boolean;
  /** steps until it is there again; 0: never */
  back?: number;
  /** what a mount has to be able to do to break it */
  blocks?: string;
}
export interface Growth {
  id: string;
  /** part of the tiles that have it */
  chance: number;
  /** more of them together: from this value of the hills on */
  groups?: number;
  on?: readonly string[];
}
export interface ZoneKind {
  id: string;
  /** column and row in the plan */
  at: readonly [number, number];
  /** kinds of ground: the usual one, where it is moist, where it is dry, the road, the shore */
  ground: { base: string; moist: string; dry: string; road: string; shore: string; water: string };
  /** 0 to 1: part of the land that is water, that is high */
  water: number;
  high: number;
  growths: readonly Growth[];
  /** what has to be there besides the camp and the lair: name, how many */
  places: readonly { id: string; n: number; r: number }[];
}
export interface LandPlan {
  columns: number;
  rows: number;
  /** tiles of a zone in each direction */
  zone: number;
  /** a zone has rooms x rooms places for camps, lairs and all else (3) */
  rooms?: number;
  /** 0 to 1: how much large plains and hills differ (0) */
  broad?: number;
  grounds: readonly Ground[];
  props: readonly PropKind[];
  zones: readonly ZoneKind[];
}
export interface Place {
  /** its kind, from the second of a kind on with a number: cave, cave2 */
  id: string;
  kind: string;
  zone: number;
  /** tiles */
  x: number;
  y: number;
  r: number;
}
export interface Prop {
  /** number of its kind */
  kind: number;
  x: number;
  y: number;
  /** 0 to 1: what is different about it */
  look: number;
}
export interface Chunk {
  cx: number;
  cy: number;
  /** ground of each tile */
  ground: Uint8Array;
  /** 1: high land, nobody can go there */
  high: Uint8Array;
  props: Prop[];
  /** for each tile: the prop that stands in the way there, plus one */
  block: Uint8Array;
  /** by tile, found when it is asked for: 1 nothing to bump into on it and around it, 2 something */
  empty: Uint8Array;
}

export const createLand = (plan: LandPlan, seed: number) => {
  const Z = plan.zone;
  const R = plan.rooms ?? 3;
  const broad = plan.broad ?? 0;
  const width = plan.columns * Z;
  const height = plan.rows * Z;
  const groundOf = Object.fromEntries(plan.grounds.map((g, i) => [g.id, i])) as { [id: string]: number };
  const propOf = Object.fromEntries(plan.props.map((p, i) => [p.id, i])) as { [id: string]: number };
  const zoneIndex = new Int8Array(plan.columns * plan.rows).fill(-1);
  plan.zones.forEach((z, i) => (zoneIndex[z.at[1] * plan.columns + z.at[0]] = i));
  const recipes = plan.zones.map((z) => ({
    base: groundOf[z.ground.base], moist: groundOf[z.ground.moist], dry: groundOf[z.ground.dry], road: groundOf[z.ground.road], shore: groundOf[z.ground.shore], water: groundOf[z.ground.water],
    grow: z.growths.map((g) => ({ kind: propOf[g.id], chance: g.chance, groups: g.groups ?? 0, on: g.on?.map((o) => groundOf[o]) ?? null, r: plan.props[propOf[g.id]].r })),
  }));

  // ---- places, the same in every world only by name
  const places: Place[] = [];
  const gates: { x: number; y: number; from: number; to: number; /** the wall that it is in goes from left to right */ flat: boolean }[] = [];
  const cell = (z: number, n: number, k: number) => {
    // a zone has nine rooms; a place lies somewhere in the middle of one
    const [cx, cy] = plan.zones[z].at;
    const third = Z / R;
    return { x: Math.floor(cx * Z + (n % R) * third + third * (0.32 + spot(seed + 5, z * 31 + k, n) * 0.36)), y: Math.floor(cy * Z + Math.floor(n / R) * third + third * (0.32 + spot(seed + 6, z * 31 + k, n) * 0.36)) };
  };
  for (let z = 0; z + 1 < plan.zones.length; z++) {
    const a = plan.zones[z].at, b = plan.zones[z + 1].at;
    const along = Math.floor(Z * (0.36 + spot(seed + 7, z, 1) * 0.28));
    if (a[1] === b[1]) gates.push({ x: Math.max(a[0], b[0]) * Z, y: a[1] * Z + along, from: z, to: z + 1, flat: false });
    else gates.push({ x: a[0] * Z + along, y: Math.max(a[1], b[1]) * Z, from: z, to: z + 1, flat: true });
  }
  const roads: { ax: number; ay: number; bx: number; by: number }[] = [];
  const road = (a: { x: number; y: number }, b: { x: number; y: number }, n: number) => {
    // a way with bends
    const l = distance(b.x - a.x, b.y - a.y);
    const parts = Math.max(1, Math.round(l / 9));
    let px = a.x, py = a.y;
    for (let i = 1; i <= parts; i++) {
      const t = i / parts;
      const w = i === parts ? 0 : (hills(seed + 11 + n, t * 4.2, n) - 0.5) * Math.min(26, l * 0.4);
      const x = a.x + (b.x - a.x) * t - ((b.y - a.y) / (l || 1)) * w;
      const y = a.y + (b.y - a.y) * t + ((b.x - a.x) / (l || 1)) * w;
      roads.push({ ax: px, ay: py, bx: x, by: y });
      [px, py] = [x, y];
    }
  };
  plan.zones.forEach((zone, z) => {
    const inGate = gates.find((g) => g.to === z);
    const outGate = gates.find((g) => g.from === z);
    const own: Place[] = [];
    const free = Array.from({ length: R * R }, (_, i) => i).sort((a, b) => spot(seed + 8, z, a) - spot(seed + 8, z, b));
    const far = (n: number, g?: { x: number; y: number }) => { const c = cell(z, n, 0); return g ? distance(c.x - g.x, c.y - g.y) : 0; };
    const take = (n: number, id: string, r: number) => {
      free.splice(free.indexOf(n), 1);
      own.push({ id, kind: id.replace(/\d+$/, ''), zone: z, r, ...cell(z, n, 0) });
    };
    // the camp near the way in, the lair near the way out but not next to the camp
    const entry = inGate ?? (outGate ? { x: plan.zones[z].at[0] * Z * 2 + Z - outGate.x, y: plan.zones[z].at[1] * Z * 2 + Z - outGate.y } : undefined);
    take(free.slice().sort((a, b) => far(a, entry) - far(b, entry))[0], 'camp', 7);
    const camp = own[0];
    const goal = outGate ?? { x: camp.x * -1 + plan.zones[z].at[0] * Z * 2 + Z, y: camp.y * -1 + plan.zones[z].at[1] * Z * 2 + Z };
    take(free.slice().sort((a, b) => far(a, goal) - Math.min(60, far(a, camp)) - (far(b, goal) - Math.min(60, far(b, camp))))[0], 'lair', 11);
    for (const p of zone.places) for (let i = 0; i < p.n && free.length; i++) take(free[0], i ? `${p.id}${i + 1}` : p.id, p.r);
    // each place gets a road to the nearest one that has one already
    const joined = [camp as { x: number; y: number }];
    const rest: { x: number; y: number }[] = [...own.slice(1), ...[inGate, outGate].filter((g) => !!g).map((g) => {
      // a gate is reached from the inside
      const inside = { x: g!.x, y: g!.y };
      const mid = { x: (zone.at[0] + 0.5) * Z, y: (zone.at[1] + 0.5) * Z };
      if (g!.flat) inside.y += mid.y > g!.y ? 7 : -7;
      else inside.x += mid.x > g!.x ? 7 : -7;
      roads.push({ ax: inside.x, ay: inside.y, bx: g!.x, by: g!.y });
      return inside;
    })];
    while (rest.length) {
      let bi = 0, bj = 0, best = 1e9;
      for (let i = 0; i < rest.length; i++) for (let j = 0; j < joined.length; j++) {
        const d = distance(rest[i].x - joined[j].x, rest[i].y - joined[j].y);
        if (d < best) [bi, bj, best] = [i, j, d];
      }
      road(joined[bj], rest[bi], z * 13 + joined.length);
      joined.push(rest[bi]);
      rest.splice(bi, 1);
    }
    places.push(...own);
  });

  /** is it far enough from every border that nothing of another zone can be there? */
  const inside = (tx: number, ty: number) => {
    const a = ((tx % Z) + Z) % Z, b = ((ty % Z) + Z) % Z;
    return a > 7 && b > 7 && a < Z - 7 && b < Z - 7;
  };
  const zoneAt = (tx: number, ty: number): number => {
    if (tx >= 0 && ty >= 0 && tx < width && ty < height && inside(tx, ty)) return zoneIndex[Math.floor(ty / Z) * plan.columns + Math.floor(tx / Z)];
    // borders are not straight lines
    const wx = tx + (hills(seed + 41, ty * 0.09, 3) - 0.5) * 7;
    const wy = ty + (hills(seed + 42, tx * 0.09, 5) - 0.5) * 7;
    const c = Math.floor(wx / Z);
    const r = Math.floor(wy / Z);
    return c < 0 || r < 0 || c >= plan.columns || r >= plan.rows ? -1 : zoneIndex[r * plan.columns + c];
  };
  /** tiles to the nearest road */
  const toRoad = (list: typeof roads, x: number, y: number) => {
    let best = 1e9;
    for (const s of list) {
      const dx = s.bx - s.ax, dy = s.by - s.ay;
      const t = limit(((x - s.ax) * dx + (y - s.ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      const ex = x - s.ax - dx * t, ey = y - s.ay - dy * t;
      const d = ex * ex + ey * ey;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  };

  // roads by squares of 64 tiles, with a margin
  const bucket = new Map<number, typeof roads>();
  for (const q of roads) {
    const m = CHUNK * 1.25 + 8;
    for (let y = Math.floor((Math.min(q.ay, q.by) - m) / 64); y <= (Math.max(q.ay, q.by) + m) / 64; y++) for (let x = Math.floor((Math.min(q.ax, q.bx) - m) / 64); x <= (Math.max(q.ax, q.bx) + m) / 64; x++) {
      const k = y * 4096 + x;
      const l = bucket.get(k);
      l ? l.push(q) : bucket.set(k, [q]);
    }
  }
  /** a chunk, two rows at a time: so that making land never holds up a picture */
  function* making(cx: number, cy: number): Generator<void, Chunk> {
    const c: Chunk = { cx, cy, ground: new Uint8Array(CHUNK * CHUNK), high: new Uint8Array(CHUNK * CHUNK), props: [], block: new Uint8Array(CHUNK * CHUNK), empty: new Uint8Array(CHUNK * CHUNK) };
    const x0 = cx * CHUNK, y0 = cy * CHUNK;
    const mx = x0 + CHUNK / 2, my = y0 + CHUNK / 2;
    const near = (bucket.get((my >> 6) * 4096 + (mx >> 6)) ?? []).filter((s) => {
      const x = (s.ax + s.bx) / 2, y = (s.ay + s.by) / 2;
      return distance(x - mx, y - my) < CHUNK * 0.72 + 8 + distance(s.bx - s.ax, s.by - s.ay) / 2;
    });
    const around = places.filter((p) => distance(p.x - mx, p.y - my) < CHUNK + p.r + 4);
    const doors = gates.filter((g) => distance(g.x - mx, g.y - my) < CHUNK + 12);
    // the height and the water on every second tile, in between by their neighbors
    const G = CHUNK / 2 + 1;
    const ups = new Float64Array(G * G), wets = new Float64Array(G * G);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      ups[j * G + i] = rough(seed + 101, (x0 + i * 2) * 0.041, (y0 + j * 2) * 0.041) + (broad ? (hills(seed + 121, (x0 + i * 2) * 0.011, (y0 + j * 2) * 0.011) - 0.5) * broad : 0);
      wets[j * G + i] = rough(seed + 211, (x0 + i * 2) * 0.042, (y0 + j * 2) * 0.042) + (broad ? (hills(seed + 221, (x0 + i * 2) * 0.012, (y0 + j * 2) * 0.012) - 0.5) * broad : 0);
    }
    const between = (g: Float64Array, i: number, j: number) => {
      const at = (j >> 1) * G + (i >> 1);
      const [a, b] = i & 1 ? [(g[at] + g[at + 1]) / 2, (g[at + G] + g[at + G + 1]) / 2] : [g[at], g[at + G]];
      return j & 1 ? (a + b) / 2 : a;
    };
    yield;
    for (let j = 0; j < CHUNK; j++) for (let i = 0; i < CHUNK; i++) {
      if (!i && !(j & 1)) yield;
      const x = x0 + i, y = y0 + j, at = j * CHUNK + i;
      const z = zoneAt(x, y);
      if (z < 0 || x < 3 || y < 3 || x >= width - 3 || y >= height - 3) {
        c.high[at] = 1;
        c.ground[at] = recipes[Math.max(0, z)].base;
        continue;
      }
      const zone = plan.zones[z];
      const r = recipes[z];
      // a wall where another zone begins, open at a gate
      let wall = false;
      if (!inside(x, y)) wall = zoneAt(x + 2, y) !== z || zoneAt(x - 2, y) !== z || zoneAt(x, y + 2) !== z || zoneAt(x, y - 2) !== z;
      let door = 1e9;
      for (const g of doors) door = Math.min(door, distance(x - g.x, y - g.y));
      const way = near.length ? toRoad(near, x, y) : 1e9;
      let open = 1e9;
      for (const p of around) open = Math.min(open, distance(x - p.x, y - p.y) - p.r + (hills(seed + 3, x * 0.4, y * 0.4) - 0.5) * 3);
      const up = between(ups, i, j);
      const wet = between(wets, i, j);
      let ground = wet < 0.42 ? r.moist : up < 0.36 ? r.dry : r.base;
      let high = 0;
      if (up > 1 - zone.high * 0.62 - 0.16 && zone.high > 0) high = 1;
      const lake = zone.water * 0.62 + 0.16;
      if (zone.water > 0 && wet < lake) ground = wet < lake - 0.045 ? r.water : r.shore;
      if (wall) high = 1;
      if (way < 3.2 || open < 1.5 || door < 4) high = 0;
      if (way < 1.5 || door < 3) ground = r.road;
      else if ((open < 0 || way < 2.4) && ground === r.water) ground = r.shore;
      c.ground[at] = ground;
      c.high[at] = high;
      if (high || way < 1.9 || door < 5) continue;
      if (plan.grounds[ground].deep) continue;
      // one thing at most on a tile; large ones keep a distance from each other
      let luck = spot(seed + 301, x, y);
      const crowd = hills(seed + 302 + z, x * 0.16, y * 0.16);
      for (const g of r.grow) {
        if (g.on && !g.on.includes(ground)) continue;
        if (g.r >= 9 && ((x + y * 2) % 3 !== 0 || open < 1)) continue;
        if (open < 0) continue;
        const chance = (crowd > g.groups ? g.chance * (g.groups ? 1.6 : 1) : g.chance * 0.12) * (g.r >= 9 ? 3 : 1);
        if (luck < chance) {
          const px = (x + 0.25 + spot(seed + 303, x, y) * 0.5) * TILE;
          const py = (y + 0.25 + spot(seed + 304, x, y) * 0.5) * TILE;
          c.props.push({ kind: g.kind, x: px, y: py, look: spot(seed + 305, x, y) });
          if (g.r > 0) c.block[at] = c.props.length;
          break;
        }
        luck -= chance;
      }
    }
    return c;
  }
  const make = (cx: number, cy: number): Chunk => {
    const g = making(cx, cy);
    for (;;) { const q = g.next(); if (q.done) return q.value; }
  };
  let job: { key: number; g: Generator<void, Chunk> } | undefined;
  const chunks = new Map<number, Chunk>();
  const columns = Math.ceil(width / CHUNK);
  const rowsOf = Math.ceil(height / CHUNK);
  const nothing: Chunk = { cx: -1, cy: -1, ground: new Uint8Array(CHUNK * CHUNK), high: new Uint8Array(CHUNK * CHUNK).fill(1), props: [], block: new Uint8Array(CHUNK * CHUNK), empty: new Uint8Array(CHUNK * CHUNK) };
  let last: Chunk = nothing;
  const land = {
    plan, seed, width, height, columns, rows: rowsOf, places, gates, roads, groundOf, propOf, zoneAt,
    /** goes on making what is missing within r tiles of a place, the nearest first, while `more` says so; false: all is there */
    prepare: (tx: number, ty: number, r: number, more: () => boolean): boolean => {
      const cx = Math.floor(tx / CHUNK), cy = Math.floor(ty / CHUNK);
      for (;;) {
        if (!job) {
          search: for (let d = 0; d <= Math.ceil(r / CHUNK); d++) for (let j = -d; j <= d; j++) for (let i = -d; i <= d; i++) {
            if (Math.max(Math.abs(i), Math.abs(j)) !== d || land.ready(cx + i, cy + j)) continue;
            job = { key: (cy + j) * columns + cx + i, g: making(cx + i, cy + j) };
            break search;
          }
          if (!job) return false;
        }
        do {
          const q = job.g.next();
          if (!q.done) continue;
          // the rules may have needed it meanwhile
          if (!chunks.has(job.key)) chunks.set(job.key, q.value);
          job = undefined;
          break;
        } while (more());
        if (!more()) return true;
      }
    },
    /** is it made already? */
    ready: (cx: number, cy: number) => cx < 0 || cy < 0 || cx >= columns || cy >= rowsOf || chunks.has(cy * columns + cx),
    chunk: (cx: number, cy: number): Chunk => {
      if (last.cx === cx && last.cy === cy) return last;
      if (cx < 0 || cy < 0 || cx >= columns || cy >= rowsOf) return nothing;
      const key = cy * columns + cx;
      let c = chunks.get(key);
      if (!c) chunks.set(key, (c = make(cx, cy)));
      return (last = c);
    },
    ground: (tx: number, ty: number): Ground => plan.grounds[land.chunk(tx >> 4, ty >> 4).ground[(ty & 15) * CHUNK + (tx & 15)]],
    high: (tx: number, ty: number): boolean => land.chunk(tx >> 4, ty >> 4).high[(ty & 15) * CHUNK + (tx & 15)] === 1,
    place: (id: string, zone: number) => places.find((p) => p.id === id && p.zone === zone),
    /** forgets chunks that are far from all of these (tiles) */
    forget: (near: readonly { x: number; y: number }[], tiles = 120) => {
      for (const [key, c] of chunks) if (near.every((p) => distance(c.cx * CHUNK + 8 - p.x, c.cy * CHUNK + 8 - p.y) > tiles)) chunks.delete(key);
    },
    count: () => chunks.size,
  };
  return land;
};
export type Land = ReturnType<typeof createLand>;
/** the number of a prop in a world */
export const propKey = (land: Land, c: Chunk, index: number): number => (c.cy * land.columns + c.cx) * 256 + index;
