import { bodies } from './bodies';
import { Bag, betterNeeds, count, has, Item, missing, put, Recipe, take } from './items';
import { Chunk, createLand, Land, Prop, propKey, TILE } from './land';
import { cosine, distance, limit, roll, sine, spot } from './maths';
import { decide, live, Senses, wishes } from './minds';
import { findPath } from './paths';
import type { Beast, BeastKind, Blow, Command, Happening, Mark, Move, Player, Rules, Shot, Theme, WorldState } from './types';

// The rules of a world: state + what every player does in this step = the next state. Thirty steps in a second. Nothing here
// draws, asks the clock or throws dice of its own, so a server or a second phone comes to the same result.

export const RATE = 30;
/** the oldest of their kind: larger, much stronger, with more to win */
const ELDER = { hp: 5, power: 1.3, size: 1.36 };
const NEAR = 1500;
const FAR = 2050;
/** nobody appears nearer than this, after the first two seconds */
const HIDDEN = 820;
/** steps between two meals: food helps in a fight, but doesn't win it */
export const BITE = 270;
/** so many steps he has to walk after a button was let go, before he picks things up by himself again: a mere touch of the land isn't walking */
const STAYS = 15;
/** steps without own ideas after a button of a weapon was let go */
const EASE = 32;
const ROLL = { steps: 12, safe: 9, speed: 10.4, breath: 22 };

export interface Totals {
  power: number;
  guard: number;
  hp: number;
  wind: number;
  speed: number;
  luck: number;
  resist: { [kind: string]: number };
  perk: { [name: string]: number };
  item: Item;
}
export interface HerdSpot {
  id: string;
  beast: string;
  zone: number;
  n: number;
  night: boolean;
  elder: boolean;
  x: number;
  y: number;
  /** where the road is, and the way from there; the place is settled when somebody comes near */
  from: readonly [number, number, number, number, number];
  settled?: boolean;
  /** hurt, alone and slow */
  lame: boolean;
}
/** what the hand can do here */
export type Reach = { k: 'pick'; key: number; chunk: Chunk; prop: Prop } | { k: 'camp'; zone: number } | { k: 'chest'; place: string; zone: number } | { k: 'sack'; id: number } | { k: 'ride' | 'feed'; id: number } | { k: 'lair'; boss: number } | { k: 'down' };

export const freshState = (theme: Theme, seed: number, rules: Partial<Rules> = {}, players = 1): WorldState => {
  const s: WorldState = {
    version: 1, seed, dice: seed ^ 0x5bd1e995, step: 0, time: Math.round(theme.day * 0.12), next: 1,
    rules: { mode: 'story', hostile: true, hard: 1, raids: true, ...rules },
    players: [], beasts: [], shots: [], drops: [], marks: [], gone: {}, herds: {}, camps: [0], build: {}, gates: [], beaten: [], goal: 0, tally: {}, found: [], seen: [], fight: null, raid: 0, since: 0, arena: null, over: '',
  };
  for (let i = 0; i < players; i++) s.players.push({
    id: i, x: 0, y: 0, px: 0, py: 0, hx: 0, hy: 1, hp: theme.player.hp, breath: theme.player.wind, act: 'go', t: 0, move: 0, soon: 0, held: 0, safe: 0, freeze: 0, ax: 0, ay: 1,
    belt: theme.start.belt.slice(), hand: 0, wear: { ...theme.start.wear }, level: {}, bag: { ...theme.start.bag }, stash: { ...theme.start.stash }, own: [...theme.start.belt, ...Object.values(theme.start.wear)],
    can: {}, states: {}, food: null, helps: {}, mount: 0, work: -1, works: 0, moved: 0, room: theme.player.bag, ups: 0, adUps: 0, dead: 0, fed: -999, calm: 0, vx: 0, vy: 0, alone: 0,
  });
  return s;
};

export const createWorld = (theme: Theme, state: WorldState) => {
  const s = state;
  const land: Land = createLand(theme.plan, s.seed);
  const items = Object.fromEntries(theme.items.map((i) => [i.id, i])) as { [id: string]: Item };
  const recipes = Object.fromEntries(theme.recipes.map((r) => [r.id, r])) as { [id: string]: Recipe };
  const kinds = Object.fromEntries(theme.beasts.map((b) => [b.id, b])) as { [id: string]: BeastKind };
  const classes = Object.fromEntries(theme.classes.map((c) => [c.id, c])) as { [id: string]: Theme['classes'][number] };
  const stateKinds = Object.fromEntries(theme.states.map((k) => [k.id, k])) as { [id: string]: Theme['states'][number] };
  let events: Happening[] = [];
  const tell = (k: string, x: number, y: number, more?: Partial<Happening>) => void events.push({ k, x, y, ...more });
  const tallied = (what: string, n = 1) => void (s.tally[what] = (s.tally[what] ?? 0) + n);
  const open = (gate: number) => s.rules.mode !== 'story' || s.gates.includes(gate);

  // ---- what has been seen
  s.seen ??= [];
  // worlds saved before bodies had speeds of their own
  for (const p of s.players) (p.vx ??= 0), (p.vy ??= 0), (p.alone ??= 0);
  for (const b of s.beasts) b.v ??= 0;
  const known = (cx: number, cy: number) => { const i = cy * land.columns + cx; return cx >= 0 && cy >= 0 && cx < land.columns && cy < land.rows && (((s.seen[Math.floor(i / 30)] ?? 0) >> i % 30) & 1) === 1; };
  /** the fog goes away around a place (units), r chunks far */
  const uncover = (x: number, y: number, r: number) => {
    const px = x / TILE / 16 - 0.5, py = y / TILE / 16 - 0.5;
    for (let cy = Math.max(0, Math.ceil(py - r)); cy <= Math.min(land.rows - 1, py + r); cy++) for (let cx = Math.max(0, Math.ceil(px - r)); cx <= Math.min(land.columns - 1, px + r); cx++) {
      if (distance(cx - px, cy - py) > r) continue;
      const i = cy * land.columns + cx;
      const at = Math.floor(i / 30);
      while (s.seen.length <= at) s.seen.push(0);
      s.seen[at] |= 1 << i % 30;
    }
  };

  // ---- where one can go
  const isGone = (key: number) => {
    const until = s.gone[key];
    if (until === undefined) return false;
    if (until && s.step >= until) {
      delete s.gone[key];
      return false;
    }
    return true;
  };
  const doors = land.gates.map((g, i) => ({ i, x0: g.x - (g.flat ? 7 : 1.5), x1: g.x + (g.flat ? 7 : 1.5), y0: g.y - (g.flat ? 1.5 : 7), y1: g.y + (g.flat ? 1.5 : 7) }));
  const shut = (tx: number, ty: number) => {
    // asked many times in each step: nothing is made here
    for (let i = 0; i < doors.length; i++) {
      const g = doors[i];
      if (tx > g.x0 && tx < g.x1 && ty > g.y0 && ty < g.y1 && !open(i)) return true;
    }
    return false;
  };
  const solidFor = (tx: number, ty: number, swims: boolean, flies: boolean): boolean => {
    if (tx < 2 || ty < 2 || tx >= land.width - 2 || ty >= land.height - 2) return true;
    const c = land.chunk(tx >> 4, ty >> 4);
    const at = (ty & 15) * 16 + (tx & 15);
    if (!flies && c.high[at]) return true;
    if (!flies && !swims && theme.plan.grounds[c.ground[at]].deep) return true;
    return shut(tx, ty);
  };
  const { walk, inBlow, blowShape } = bodies(land, solidFor, isGone);
  /** for ways: a tile that a beast or a player can stand on */
  const freeTile = (swims = false, flies = false) => (tx: number, ty: number) => {
    if (solidFor(tx, ty, swims, flies)) return false;
    const c = land.chunk(tx >> 4, ty >> 4);
    const b = c.block[(ty & 15) * 16 + (tx & 15)];
    return !b || flies || isGone(propKey(land, c, b - 1));
  };
  /** is this a place from which one gets on? Some hollows in the rocks and small islands are closed: whoever stands there can't be reached */
  const openLand = (x: number, y: number) => {
    const free = freeTile();
    const first = Math.floor(y / TILE) * land.width + Math.floor(x / TILE);
    if (!free(first % land.width, Math.floor(first / land.width))) return false;
    const list = [first], seen = new Set(list);
    for (let i = 0; i < list.length; i++) {
      if (list.length > 160) return true;
      const tx = list[i] % land.width, ty = Math.floor(list[i] / land.width);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = (ty + dy) * land.width + tx + dx;
        if (!seen.has(n) && free(tx + dx, ty + dy)) seen.add(n), list.push(n);
      }
    }
    return false;
  };
  // looked up once: the rules ask for them hundreds of times in a step
  const lookedUp = new Map<string, { x: number; y: number }[]>();
  const spotAt = (id: string, zone: number) => {
    let list = lookedUp.get(id);
    if (!list) lookedUp.set(id, (list = []));
    if (!list[zone]) { const c = land.place(id, zone)!; list[zone] = { x: (c.x + 0.5) * TILE, y: (c.y + 0.5) * TILE }; }
    return list[zone];
  };
  const campSpot = (zone: number) => { const c = spotAt('camp', zone); return { x: c.x, y: c.y }; };
  const lairSpot = (zone: number) => { const c = spotAt('lair', zone); return { x: c.x, y: c.y }; };
  const zoneAt = (x: number, y: number) => land.zoneAt(Math.floor(x / TILE), Math.floor(y / TILE));
  /** the lit camp that somebody stands in, or -1 */
  const campAt = (x: number, y: number) => {
    const list = s.camps;
    for (let i = 0; i < list.length; i++) {
      const c = spotAt('camp', list[i]);
      const dx = x - c.x;
      if (dx >= 8 * TILE || dx <= -8 * TILE) continue;
      if (distance(dx, y - c.y) < 8 * TILE) return list[i];
    }
    return -1;
  };
  /** fires that are lit, beside those of the camps */
  const fires = () => (theme.fires ? land.places.filter((q) => q.kind === theme.fires && s.found.includes(`${q.id}:${q.zone}`)).map((q) => ({ key: `${q.id}:${q.zone}`, zone: q.zone, x: (q.x + 0.5) * TILE, y: (q.y + 0.5) * TILE })) : []);
  /** a camp or a lit fire is near, nobody fights: one can travel from here */
  const travels = (p: Player) => !s.fight && p.act !== 'down' && (campAt(p.x, p.y) >= 0 || fires().some((f) => distance(f.x - p.x, f.y - p.y) < 6 * TILE));
  const dark = () => {
    // day until 0.62, night from 0.72 to 0.94
    const t = (s.time % theme.day) / theme.day;
    return t < 0.6 ? 0 : t < 0.72 ? (t - 0.6) / 0.12 : t < 0.92 ? 1 : (1 - t) / 0.08;
  };
  /** 0: dry, up to 1: it pours. Out of the hour, so it doesn't have to be stored */
  const rain = () => {
    const hour = s.time / (theme.day / 8);
    const at = (h: number) => (spot(s.seed + 77, Math.floor(h), 1) > 0.78 ? 1 : 0);
    const f = hour - Math.floor(hour);
    return at(hour) * Math.min(1, f * 6, (1 - f) * 6);
  };

  // ---- herds: always at the same places in this world, near a road
  const spots: HerdSpot[][] = [];
  const herdsOf = (zone: number): HerdSpot[] => {
    if (spots[zone]) return spots[zone];
    const out: HerdSpot[] = [];
    const Z = theme.plan.zone;
    const [zx, zy] = theme.plan.zones[zone].at;
    const roads = land.roads.filter((r) => Math.floor(r.ax / Z) === zx && Math.floor(r.ay / Z) === zy);
    const camp = land.place('camp', zone)!;
    const lair = land.place('lair', zone)!;
    const own = land.places.filter((p) => p.zone === zone);
    const wide = theme.plenty ? 26 : 8;
    // the great ones first, then each kind in turn: so all of them are spread over the zone
    const list = theme.herds[zone].flatMap((h, hi) => Array.from({ length: h.elder ? h.count : Math.max(1, Math.round(h.count * (theme.plenty ?? 1))) }, (_, i) => ({ h, hi, i }))).sort((a, b) => (a.h.elder ? 0 : 1) - (b.h.elder ? 0 : 1) || a.i - b.i || a.hi - b.hi);
    list.forEach(({ h, hi, i }, n) => {
      // of some places near a road the one that is farthest from the others
      let best: HerdSpot | null = null;
      let far = -1;
      for (let tries = 0; tries < 10; tries++) {
        const k = i * 97 + tries;
        const r = roads[Math.floor(spot(s.seed + 501, zone * 100 + hi, k) * roads.length)];
        const t = spot(s.seed + 502, zone * 100 + hi, k);
        const side = spot(s.seed + 503, zone * 100 + hi, k) < 0.5 ? -1 : 1;
        const off = 4 + spot(s.seed + 504, zone * 100 + hi, k) ** 1.4 * wide;
        const dx = r.bx - r.ax, dy = r.by - r.ay;
        const l = distance(dx, dy) || 1;
        const x0 = r.ax + dx * t, y0 = r.ay + dy * t, nx = (-dy / l) * side, ny = (dx / l) * side;
        const x = x0 + nx * off, y = y0 + ny * off;
        if (distance(x0 - camp.x, y0 - camp.y) < 19 || distance(x0 - lair.x, y0 - lair.y) < 19 || distance(x - camp.x, y - camp.y) < 19 || distance(x - lair.x, y - lair.y) < 19) continue;
        let d = 60;
        for (const q of out) d = Math.min(d, distance(q.x / TILE - x, q.y / TILE - y));
        if (theme.plenty) for (const p of own) d = Math.min(d, distance(p.x - x, p.y - y) + 12);
        if (d > far) (far = d), (best = { id: '', beast: h.beast, zone, n: 0, night: !!h.night, elder: !!h.elder, x: x * TILE, y: y * TILE, from: [x0, y0, nx, ny, off], lame: false });
      }
      if (!best) return;
      const alone = !h.elder && !h.night && !!theme.plenty && spot(s.seed + 506, zone, n) < 0.07;
      out.push({ ...(best as HerdSpot), id: `${zone}.${n}`, lame: alone, n: alone ? 1 : h.n[0] + Math.floor(spot(s.seed + 505, zone, n) * (h.n[1] - h.n[0] + 1)) });
    });
    // until its place is settled one looks for it at the road: what lies beside may be a wall
    for (const h of out) (h.x = h.from[0] * TILE), (h.y = h.from[1] * TILE);
    return (spots[zone] = out);
  };
  const herdOf = new Map<string, HerdSpot | undefined>();
  const spotOfHerd = (id: string) => {
    if (!herdOf.has(id)) herdOf.set(id, herdsOf(Number(id.split('.')[0])).find((h) => h.id === id));
    const h = herdOf.get(id);
    return h && settle(h);
  };
  /** from the road to its place without a wall between. Only now does the land there have to be known */
  const settle = (h: HerdSpot) => {
    if (h.settled) return h;
    h.settled = true;
    const [x0, y0, nx, ny, off] = h.from;
    const go = (side: number) => {
      let k = 0;
      while (k < off && !solidFor(Math.floor(x0 + nx * side * (k + 1)), Math.floor(y0 + ny * side * (k + 1)), false, false)) k++;
      return k;
    };
    let k = go(1), side = 1;
    if (k < 4) { const other = go(-1); if (other > k) (k = other), (side = -1); }
    // not right at the wall
    if (k < off) k = Math.max(0, k - 1.5);
    (h.x = (x0 + nx * side * k) * TILE), (h.y = (y0 + ny * side * k) * TILE);
    return h;
  };

  // ---- players and what they wear
  const totals = new Map<number, { key: string; t: Totals }>();
  const gear = (p: Player): Totals => {
    let key = p.belt[p.hand];
    for (const slot in p.wear) key += p.wear[slot] + (p.level[p.wear[slot]] ?? 1);
    key += `${p.level[p.belt[p.hand]] ?? 1}${p.food?.id ?? ''}`;
    for (const h in p.helps) key += h;
    const old = totals.get(p.id);
    if (old?.key === key) return old.t;
    const item = items[p.belt[p.hand]];
    const t: Totals = { power: (item.power ?? 1) * (1 + 0.16 * ((p.level[item.id] ?? 1) - 1)), guard: 0, hp: theme.player.hp, wind: theme.player.wind, speed: 1, luck: 0, resist: {}, perk: {}, item };
    const perk = (q?: readonly [string, number]) => q && (t.perk[q[0]] = (t.perk[q[0]] ?? 0) + q[1]);
    const resist = (r?: { [kind: string]: number }, k = 1) => { for (const id in r) t.resist[id] = Math.min(0.9, (t.resist[id] ?? 0) + r[id] * k); };
    perk(item.perk);
    const sets: { [id: string]: number } = {};
    for (const slot of theme.slots) {
      const w = items[p.wear[slot]];
      if (!w) continue;
      const better = 1 + 0.16 * ((p.level[w.id] ?? 1) - 1);
      t.guard += (w.guard ?? 0) * better;
      resist(w.resist, better);
      perk(w.perk);
      if (w.set) sets[w.set] = (sets[w.set] ?? 0) + 1;
    }
    for (const set in sets) if (theme.sets[set] && sets[set] >= theme.sets[set][0]) perk(theme.sets[set][1]);
    const eat = p.food && items[p.food.id].eat;
    if (eat) {
      t.hp += eat.hp ?? 0;
      t.wind += eat.wind ?? 0;
      t.power *= 1 + (eat.power ?? 0);
      t.guard += eat.guard ?? 0;
      t.speed += eat.speed ?? 0;
      t.luck += eat.luck ?? 0;
      resist(eat.resist);
    }
    for (const id in p.helps) {
      const h = items[id].help!;
      t.power *= 1 + (h.power ?? 0);
      t.guard += h.guard ?? 0;
      t.speed += h.speed ?? 0;
      resist(h.resist);
    }
    t.hp += t.perk.hp ?? 0;
    t.wind += t.perk.breath ?? 0;
    t.speed += t.perk.speed ?? 0;
    t.luck += t.perk.luck ?? 0;
    totals.set(p.id, { key, t });
    return t;
  };
  const roomOf = (p: Player) => p.room + (beastOf(p.mount)?.owner === p.id ? kinds[beastOf(p.mount)!.kind].ride?.bag ?? 0 : 0);
  const beastOf = (id: number) => { if (id > 0) for (const b of s.beasts) if (b.id === id) return b; return undefined; };
  const can = (p: Player, what: string) => (p.can[what] ?? 0) > 0 || (p.mount > 0 && kinds[beastOf(p.mount)?.kind ?? '']?.ride?.can === what);
  const give = (p: Player, item: string, n: number) => {
    // weapons, clothes and helpers don't fill the bag
    const it = items[item];
    if (it.kind === 'help') return void put(p.stash, item, n);
    if (it.kind === 'weapon' || it.kind === 'wear') return void (p.own.includes(item) || p.own.push(item));
    const m = needed(p, item) ? n : Math.min(n, Math.max(0, roomOf(p) - count(p.bag)));
    if (m > 0) put(p.bag, item, m);
  };
  /** is this what the goal of now still asks for? That fits into the bag however full it is: nobody shall be kept from going on by what he picked up before */
  const needed = (p: Player, item: string): boolean => {
    const a = goalNow()?.aim;
    if (!a) return false;
    if (a.kind === 'gather') return a.item === item;
    if (a.kind === 'tame') return !!a.beast && kinds[a.beast].likes === item && !((p.bag[item] ?? 0) + (p.stash[item] ?? 0));
    const lacks = (id: string, level: number): boolean => {
      const l = s.build[id] ?? 0;
      return l < level && !!missing(theme.buildings.find((b) => b.id === id)?.levels[l] ?? {}, p.bag, p.stash)[item];
    };
    if (a.kind === 'build') return lacks(a.id, a.level);
    if (a.kind !== 'make') return false;
    const r = recipes[a.item];
    return !!r && (levelOf(r.at) < r.level ? lacks(r.at, r.level) : !!missing(r.needs, p.bag, p.stash)[item]);
  };

  // ---- hurting
  const addState = (states: { [id: string]: number[] }, id: string, steps: number, power: number) => {
    const old = states[id];
    states[id] = old ? [Math.max(old[0], steps), Math.max(old[1], power)] : [steps, power];
  };
  const hurtPlayer = (p: Player, power: number, o: { kind?: string; does?: Blow['does']; hx: number; hy: number; push: number; by: string }): boolean => {
    if (p.act === 'down' || p.dead) return false;
    if (p.safe > 0) {
      if (p.act === 'roll') {
        tell('dodge', p.x, p.y, { id: p.id });
        tallied('dodge');
        const t = gear(p);
        if (t.perk.dodge) p.breath = Math.min(t.wind, p.breath + t.perk.dodge);
        p.safe = Math.max(p.safe, 4);
      }
      return false;
    }
    const t = gear(p);
    const resist = o.kind ? t.resist[o.kind] ?? 0 : 0;
    let n = (power * s.rules.hard * 100) / (100 + t.guard) * (1 - resist);
    if (s.fight) n *= 1 - lesson(s.fight.boss) * 0.6;
    const m = beastOf(p.mount);
    if (m) {
      n *= 0.6;
      m.hp = Math.max(1, m.hp - n * 0.5);
    }
    n = Math.max(1, Math.round(n));
    p.hp -= n;
    p.calm = 0;
    p.safe = 22;
    p.work = -1;
    for (const id in o.does) if (resist < 0.75) addState(p.states, id, Math.round(o.does[id][0] * (1 - resist)), o.does[id][1] * (1 - resist));
    tell('hurt', p.x, p.y, { id: p.id, n, a: o.by, b: o.kind });
    if (p.hp <= 0) return fall(p, o.by), true;
    if (!m && o.push > 6) {
      p.act = 'hurt';
      p.t = 0;
      p.ax = o.hx * o.push * 0.12;
      p.ay = o.hy * o.push * 0.12;
    }
    return true;
  };
  const fall = (p: Player, by: string) => {
    p.hp = 0;
    p.act = 'down';
    p.t = 0;
    p.states = {};
    if (p.mount) getOff(p);
    tell('down', p.x, p.y, { id: p.id, a: by });
    tallied('down');
    if (s.fight) s.fight.downs++;
  };
  const getOff = (p: Player) => {
    const b = beastOf(p.mount);
    p.mount = 0;
    if (b) (p.x = b.x + b.hy * 30), (p.y = b.y - b.hx * 30);
    if (solidFor(Math.floor(p.x / TILE), Math.floor(p.y / TILE), can(p, 'swim'), false) && b) (p.x = b.x), (p.y = b.y);
  };
  const partOf = (b: Beast, id: string) => kinds[b.kind].parts.findIndex((q) => q.id === id);
  const dropFrom = (list: { [item: string]: [number, number] | readonly [number, number] }, x: number, y: number, to: Player, luck: number, half = false) => {
    for (const item in list) {
      const [a, b] = list[item];
      let n = a + (b - a) * roll(s) + (roll(s) < luck ? 1 : 0);
      n = Math.floor(half ? n * 0.6 : n + 0.35);
      if (n > 0) s.drops.push({ id: s.next++, x: x + (roll(s) - 0.5) * 50, y: y + (roll(s) - 0.5) * 34, item, n, t: 0, to: to.id });
    }
  };
  const nearPlayers = (x: number, y: number, r: number) => s.players.filter((p) => !p.dead && distance(p.x - x, p.y - y) < r);
  const die = (b: Beast, by: Player | null) => {
    const k = kinds[b.kind];
    b.hp = 0;
    b.act = 'die';
    b.t = 0;
    b.states = {};
    for (const p of s.players) if (p.mount === b.id) getOff(p);
    tell('die', b.x, b.y, { id: b.id, a: b.kind, n: b.boss });
    if (b.herd) {
      const h = (s.herds[b.herd] ??= { dead: 0, back: 0 });
      h.dead |= 1 << b.n;
      h.back = s.step + theme.day;
    }
    if (by) {
      tallied(`hunt:${b.kind}`);
      if (b.elder) tallied(`elder:${b.kind}`);
      const all = nearPlayers(b.x, b.y, 1100);
      for (const p of all.length ? all : [by]) for (let i = 0; i < (b.elder ? 3 : 1); i++) dropFrom(b.boss ? theme.bosses[b.boss - 1].drops : k.drops, b.x, b.y, p, gear(p).luck);
      // a part that was not broken gives less, and only now and then
      if (!b.boss) k.parts.forEach((q, i) => { if (q.drops && b.part[i] > 0 && roll(s) < 0.45) for (const p of all.length ? all : [by]) dropFrom(q.drops, b.x, b.y, p, 0, true); });
    }
    if (!b.boss) return;
    const n = b.boss - 1;
    s.fight = null;
    for (const m of s.marks) if (m.from < 0) m.left = Math.min(m.left, 20);
    for (const o of s.beasts) if (o.herd === 'help' && o.act !== 'die') die(o, null);
    if (s.arena) {
      s.arena.at++;
      s.arena.wait = 110;
      if (s.arena.at >= s.arena.list.length) s.over = 'won';
      return;
    }
    if (!s.beaten.includes(n)) s.beaten.push(n);
    tallied(`beat:${n}`);
    if (n < land.gates.length && !s.gates.includes(n)) {
      s.gates.push(n);
      const g = land.gates[n];
      tell('gate', g.x * TILE, g.y * TILE, { n });
    }
  };
  /** a player's hit arrives */
  const strike = (p: Player, b: Beast, partIndex: number, o: { power: number; harm: 'cut' | 'blunt' | 'pierce'; push: number; stop: number; daze: number; heavy: boolean; /** a strong blow: how much strength was gathered */ full?: number; hx: number; hy: number; shot?: boolean }) => {
    const k = kinds[b.kind];
    const part = k.parts[partIndex];
    const t = gear(p);
    const perk = t.perk;
    const broken = b.part[partIndex] <= 0 && part.hp;
    let soft = broken ? Math.max(1, part.soft[o.harm]) : part.soft[o.harm];
    // a strong blow goes through what is hard, and breaks it
    const might = o.heavy ? (o.full ?? 0) : 0;
    if (soft < 1) soft += (1 - soft) * Math.min(1, (perk.pierce ?? 0) + might * 0.5);
    let n = o.power * soft * (0.94 + roll(s) * 0.12);
    const behind = b.hx * o.hx + b.hy * o.hy > 0.45;
    if (perk.back && behind) n *= 1 + perk.back;
    if (perk.first && b.hp >= b.most * 0.98) n *= 1 + perk.first;
    if (perk.finish && b.hp < b.most * 0.3) n *= 1 + perk.finish;
    if (perk.low && p.hp < t.hp * 0.4) n *= 1 + perk.low;
    if (perk.night) n *= 1 + perk.night * dark();
    if (perk.heavy && o.heavy) n *= 1 + perk.heavy;
    if (b.boss) n *= 1 + lesson(b.boss - 1);
    let sharp = b.act === 'down' ? 1.35 : 1;
    if (perk.sharp && roll(s) < perk.sharp) sharp *= 1.7;
    n = Math.max(1, Math.round(n * sharp));
    b.hp -= n;
    const stop = Math.min(o.stop, o.heavy ? 3 : 2);
    b.freeze = Math.max(b.freeze, stop);
    if (!o.shot) p.freeze = Math.max(p.freeze, stop);
    const px = b.x + b.hx * part.at * b.size;
    const py = b.y + b.hy * part.at * b.size;
    tell('blow', px, py, { id: b.id, n, a: part.id, b: sharp > 1 || soft >= 1.25 ? 'weak' : soft < 0.6 ? 'hard' : '', hx: o.hx, hy: o.hy });
    for (const q of theme.states) if (perk[q.id] && roll(s) < (o.heavy ? 1 : 0.4)) addState(b.states, q.id, 150, o.power * perk[q.id]);
    if (perk.drain) p.hp = Math.min(t.hp, p.hp + Math.max(1, n * perk.drain));
    if (perk.gust) p.breath = Math.min(t.wind, p.breath + perk.gust);
    // feelings, and those of the others
    b.anger = Math.min(1, b.anger + 0.55);
    if (k.mind.brave < 0.35 && !b.elder) b.fear = 1;
    b.foe = -1 - p.id;
    b.think = 0;
    for (const o2 of s.beasts) if (o2 !== b && o2.kind === b.kind && !o2.owner && distance(o2.x - b.x, o2.y - b.y) < 420) {
      o2.anger = Math.min(1, o2.anger + (k.mind.social > 0.5 ? 0.6 : 0.3));
      o2.fear = Math.min(1, o2.fear + 0.7);
      o2.foe = -1 - p.id;
    }
    const breaks = (i: number, much: number, x: number, y: number) => {
      const q = k.parts[i];
      if (!q.hp || b.part[i] <= 0) return;
      b.part[i] -= much;
      if (b.part[i] > 0) return;
      b.part[i] = 0;
      tell('break', x, y, { id: b.id, a: q.id, b: b.kind });
      tallied(`break:${b.kind}:${q.id}`);
      if (q.drops) for (const o3 of nearPlayers(b.x, b.y, 1100)) dropFrom(q.drops, x, y, o3, gear(o3).luck);
      b.dazed += k.daze * 0.45;
      if (b.act !== 'down' && b.hp > 0) (b.act = 'hurt'), (b.t = 0);
    };
    if (!broken) breaks(partIndex, n * (1 + (perk.break ?? 0) + might * 0.8), px, py);
    // the part that the goal asks for gets loose with every blow: a tail can hardly be reached while the animal turns to one
    if (n > 0) k.parts.forEach((q, i) => i !== partIndex && isWanted(b.kind, q) && breaks(i, n * 0.2, b.x + b.hx * q.at * b.size, b.y + b.hy * q.at * b.size));
    if (b.hp <= 0) return die(b, p);
    b.dazed += o.daze * (1 + (perk.daze ?? 0) + might * 0.6);
    if (b.dazed >= k.daze * (b.boss ? 1.7 : b.elder ? 1.5 : 1) && b.act !== 'down') {
      b.dazed = 0;
      b.act = 'down';
      b.t = 0;
      tell('fall', b.x, b.y, { id: b.id });
    } else if (!b.boss && b.act !== 'down' && k.hp < 200 && o.push > 8 && b.act !== 'hit') {
      b.act = 'hurt';
      b.t = 0;
    }
    if (!b.boss && !k.flies && b.act !== 'hit') (b.kx += o.hx * o.push * (30 / (30 + k.r))), (b.ky += o.hy * o.push * (30 / (30 + k.r)));
  };
  /** What a player is after gets the blows if it can be reached: the part that the goal names, or one that has what is missing for the goal. */
  const isWanted = (kind: string, part: Theme['beasts'][number]['parts'][number]): boolean => {
    const a = s.rules.mode === 'story' ? theme.goals[s.goal]?.aim : undefined;
    if (!a || !part.hp) return false;
    if (a.kind === 'break') return a.beast === kind && a.part === part.id;
    if (a.kind !== 'make' || !part.drops) return false;
    const needs = recipes[a.item]?.needs;
    const p = s.players[0];
    for (const id in part.drops) if (needs?.[id] > (p.bag[id] ?? 0) + (p.stash[id] ?? 0)) return true;
    return false;
  };
  /** the part of an animal that a blow from here in this direction meets, and how near its middle: -1 none */
  const partHit = (b: Beast, x: number, y: number, hx: number, hy: number, reach: number, arc: number): number => {
    const k = kinds[b.kind];
    let best = -1;
    let most = -9;
    for (let i = 0; i < k.parts.length; i++) {
      const q = k.parts[i];
      const dx = b.x + b.hx * q.at * b.size - x;
      const dy = b.y + b.hy * q.at * b.size - y;
      const d = distance(dx, dy);
      const r = q.r * b.size;
      if (d - r > reach) continue;
      const along = d < 1 ? 1 : (dx * hx + dy * hy) / d;
      if (d > r + 14 && along < arc - r / (d + 1)) continue;
      const v = along - (d / (reach + r)) * 0.35 + (q.hp && b.part[i] > 0 ? 0.03 + (isWanted(b.kind, q) ? 0.6 : 0) : 0);
      if (v > most) (most = v), (best = i);
    }
    return best;
  };
  const swing = (p: Player, m: Move, heavy: boolean, full: number) => {
    const t = gear(p);
    const cls = classes[t.item.cls!];
    const power = t.power * m.power * (heavy ? 0.55 + 0.45 * full : 1);
    if (m.shot) {
      const n = (m.shot.n ?? 1) + (heavy || m.shot.lob ? 0 : 0) + (t.perk.twin && full >= 1 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const turn = (i - (n - 1) / 2) * 0.14;
        const c = cosine(turn), q = sine(turn);
        const v = m.shot.speed * (0.7 + 0.3 * full) * (1 + (t.perk.swift ?? 0));
        const state = theme.states.find((k) => t.perk[k.id])?.id ?? '';
        s.shots.push({ id: s.next++, x: p.x + p.ax * 20, y: p.y + p.ay * 20, px: p.x, py: p.y, vx: (p.ax * c - p.ay * q) * v, vy: (p.ax * q + p.ay * c) * v, left: m.shot.life, whole: m.shot.life, r: m.shot.r, power, from: p.id, item: t.item.id, state, blast: m.shot.blast ?? 0, lob: m.shot.lob ? 1 : 0, through: m.shot.through || t.perk.through ? 1 : 0, daze: m.daze ?? 0, hits: [], full });
      }
      tell('shot', p.x, p.y, { id: p.id, a: t.item.id, n: full });
      return;
    }
    let any = false;
    const reach = m.reach * (1 + (t.perk.long ?? 0));
    for (const b of s.beasts.slice()) {
      if (b.act === 'die' || b.owner - 1 === p.id || distance(b.x - p.x, b.y - p.y) > reach + kinds[b.kind].long * b.size) continue;
      const part = partHit(b, p.x, p.y, p.ax, p.ay, reach, m.arc);
      if (part < 0) continue;
      any = true;
      strike(p, b, part, { power, harm: cls.harm, push: m.push ?? 0, stop: m.stop ?? 0, daze: m.daze ?? 0, heavy, full, hx: p.ax, hy: p.ay });
    }
    tell('swing', p.x, p.y, { id: p.id, a: cls.id, n: heavy ? 9 : p.move, b: any ? 'hit' : '', hx: p.ax, hy: p.ay });
    // plants in the way fall too
    const c = reachOf(p, true);
    if (c && c.k === 'pick' && theme.plan.props[c.prop.kind].tool === cls.id) chop(p, c, heavy ? 2 : 1);
    if (t.perk.wave && heavy && full >= 1) s.shots.push({ id: s.next++, x: p.x + p.ax * 30, y: p.y + p.ay * 30, px: p.x, py: p.y, vx: p.ax * 13, vy: p.ay * 13, left: 18, whole: 18, r: 26, power: power * t.perk.wave, from: p.id, item: 'wave', state: '', blast: 0, lob: 0, through: 1, daze: 4, hits: [], full: 1 });
  };
  const blast = (x: number, y: number, r: number, from: number, power: number, state: string, daze: number) => {
    tell('boom', x, y, { n: r, a: state });
    if (from >= 0) {
      const p = s.players[from];
      for (const b of s.beasts.slice()) {
        if (b.act === 'die' || b.owner - 1 === from) continue;
        const d = distance(b.x - x, b.y - y);
        if (d > r + kinds[b.kind].r * b.size) continue;
        const l = d || 1;
        // the part that is nearest to it
        let part = 0;
        let near = 1e9;
        kinds[b.kind].parts.forEach((q, i) => { const e = distance(b.x + b.hx * q.at * b.size - x, b.y + b.hy * q.at * b.size - y) - q.r; if (e < near) (near = e), (part = i); });
        strike(p, b, part, { power, harm: 'blunt', push: 14, stop: 2, daze, heavy: true, hx: (b.x - x) / l, hy: (b.y - y) / l, shot: true });
        if (state && b.hp > 0) addState(b.states, state, 180, power * 0.12);
      }
    } else for (const p of s.players) if (distance(p.x - x, p.y - y) < r + 10) {
      const l = distance(p.x - x, p.y - y) || 1;
      hurtPlayer(p, power, { hx: (p.x - x) / l, hy: (p.y - y) / l, push: 16, by: 'boom', kind: state || undefined, does: state ? { [state]: [120, power * 0.05] } : undefined });
    }
  };

  /** the boss whose place somebody stands in: it comes when it is called */
  const lairAt = (p: Player): number => {
    if (s.fight || s.arena) return -1;
    const n = theme.bosses.findIndex((b) => b.zone === zoneAt(p.x, p.y));
    if (n < 0) return -1;
    const at = lairSpot(theme.bosses[n].zone);
    return distance(p.x - at.x, p.y - at.y) < 170 ? n : -1;
  };
  // ---- the hand
  const REACH = 58;
  const reachOf = (p: Player, onlyProps = false): Reach | null => {
    if (p.act === 'down') return null;
    if (!onlyProps) {
      if (p.mount) return { k: 'down' };
      const n = lairAt(p);
      if (n >= 0) return { k: 'lair', boss: n };
      for (const m of s.marks) if (m.kind === 'sack' && distance(m.x - p.x, m.y - p.y) < REACH) return { k: 'sack', id: m.id };
      const z = zoneAt(p.x, p.y);
      if (z >= 0 && !s.camps.includes(z) && s.rules.mode !== 'arena') {
        const c = campSpot(z);
        if (distance(c.x - p.x, c.y - p.y) < 110) return { k: 'camp', zone: z };
      }
      if (s.rules.mode !== 'arena') for (const q of land.places) if (q.zone === z && (theme.chests?.[q.kind] || q.kind === theme.fires || q.kind === theme.towers) && !s.found.includes(`${q.id}:${z}`) && distance((q.x + 0.5) * TILE - p.x, (q.y + 0.5) * TILE - p.y) < 80) return { k: 'chest', place: q.id, zone: z };
      for (const b of s.beasts) {
        if (b.act === 'die' || distance(b.x - p.x, b.y - p.y) > kinds[b.kind].r * b.size + REACH) continue;
        const k = kinds[b.kind];
        if (b.owner === p.id + 1 && k.ride) return { k: 'ride', id: b.id };
        if (!b.owner && !b.boss && !b.elder && k.ride && k.likes && b.anger < 0.4 && s.step - b.fed > 200 && ((p.bag[k.likes] ?? 0) + (p.stash[k.likes] ?? 0)) > 0) return { k: 'feed', id: b.id };
      }
    }
    let best: Reach | null = null;
    let near = REACH;
    const tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE);
    for (let cy = (ty - 2) >> 4; cy <= (ty + 2) >> 4; cy++) for (let cx = (tx - 2) >> 4; cx <= (tx + 2) >> 4; cx++) {
      const c = land.chunk(cx, cy);
      for (let i = 0; i < c.props.length; i++) {
        const q = c.props[i];
        const kind = theme.plan.props[q.kind];
        if (!kind.gives) continue;
        const dx = q.x - p.x, dy = q.y - p.y;
        if (dx > 90 || dx < -90 || dy > 90 || dy < -90) continue;
        const d = distance(dx, dy) - kind.r;
        if (d >= near) continue;
        const key = propKey(land, c, i);
        if (isGone(key) || (kind.only && kind.tool && !hasTool(p, kind.tool)) || kind.blocks) continue;
        near = d;
        best = { k: 'pick', key, chunk: c, prop: q };
      }
    }
    return best;
  };
  const hasTool = (p: Player, tool: string) => p.belt.some((id) => items[id].cls === tool) || p.own.some((id) => items[id].cls === tool);
  const chop = (p: Player, r: Extract<Reach, { k: 'pick' }>, n = 1) => {
    const kind = theme.plan.props[r.prop.kind];
    if (p.work !== r.key) (p.work = r.key), (p.works = 0);
    p.works += kind.tool && !hasTool(p, kind.tool) ? n * 0.5 : n * (1 + (gear(p).perk.gather ?? 0));
    tell('chop', r.prop.x, r.prop.y, { id: p.id, a: kind.id, n: r.key });
    if (p.works < (kind.hits ?? 1)) return;
    p.work = -1;
    p.works = 0;
    s.gone[r.key] = kind.back === 0 ? 0 : s.step + (kind.back ?? theme.day);
    tell('taken', r.prop.x, r.prop.y, { a: kind.id, n: r.key });
    const luck = gear(p).luck;
    for (const item in kind.gives) {
      const [a, b] = kind.gives[item];
      const m = Math.floor(a + (b - a + 1) * roll(s) * 0.999) + (roll(s) < luck ? 1 : 0);
      if (m > 0) s.drops.push({ id: s.next++, x: r.prop.x + (roll(s) - 0.5) * 20, y: r.prop.y + 6 + (roll(s) - 0.5) * 14, item, n: m, t: 0, to: p.id });
    }
  };
  /** does this kind of thing hold what the goal asks for? */
  const givesNeeded = (p: Player, kind: number) => { for (const id in theme.plan.props[kind].gives) if (needed(p, id)) return true; return false; };
  const useHand = (p: Player) => {
    const r = reachOf(p);
    if (!r) return;
    if (r.k === 'down') return getOff(p);
    if (r.k === 'lair') return startFight(r.boss, lairSpot(theme.bosses[r.boss].zone));
    if (r.k === 'pick') {
      if (p.act === 'go') (p.act = 'gather'), (p.t = 0), (p.work = r.key), (p.works = 0);
      return;
    }
    if (r.k === 'sack') {
      const m = s.marks.find((q) => q.id === r.id)!;
      for (const id in m.bag) put(p.bag, id, m.bag[id]);
      s.marks.splice(s.marks.indexOf(m), 1);
      return tell('sack', p.x, p.y, { id: p.id });
    }
    if (r.k === 'camp') {
      s.camps.push(r.zone);
      const c = campSpot(r.zone);
      tallied('camp');
      return tell('camp', c.x, c.y, { n: r.zone });
    }
    if (r.k === 'chest') {
      s.found.push(`${r.place}:${r.zone}`);
      const q = land.place(r.place, r.zone)!;
      const qx = (q.x + 0.5) * TILE, qy = (q.y + 0.5) * TILE;
      if (q.kind === theme.towers) return uncover(qx, qy, 11), tallied('tower'), tell('tower', qx, qy, { a: r.place, n: r.zone });
      if (q.kind === theme.fires) return tallied('fire'), tell('lit', qx, qy, { a: r.place, n: r.zone });
      const bag = (q.id !== q.kind && theme.chests!.cache?.[r.zone]) || (theme.chests![q.kind][r.zone] ?? {});
      tell('chest', (q.x + 0.5) * TILE, (q.y + 0.5) * TILE, { a: r.place, n: r.zone });
      for (const item in bag) s.drops.push({ id: s.next++, x: (q.x + 0.5) * TILE + (roll(s) - 0.5) * 40, y: (q.y + 0.5) * TILE + (roll(s) - 0.5) * 24, item, n: bag[item], t: 0, to: p.id });
      return;
    }
    const b = beastOf(r.id)!;
    if (r.k === 'ride') {
      p.mount = b.id;
      p.act = 'go';
      p.states = {};
      return tell('ride', b.x, b.y, { id: b.id, a: b.kind });
    }
    const food = kinds[b.kind].likes!;
    take({ [food]: 1 }, p.bag, p.stash);
    b.trust++;
    b.fed = s.step;
    b.hunger = 0;
    b.fear = b.anger = 0;
    b.want = 'eat';
    b.think = 90;
    tell('fed', b.x, b.y, { id: b.id, n: b.trust, a: b.kind });
    if (b.trust < 3) return;
    const mine = s.beasts.filter((q) => q.owner === p.id + 1);
    if (mine.length >= 1 + (s.build.pen ?? 0)) {
      // the one that has been there longest goes its own way
      const old = mine[0];
      old.owner = 0;
      old.trust = 0;
      old.herd = '';
    }
    b.owner = p.id + 1;
    if (b.herd) {
      const h = (s.herds[b.herd] ??= { dead: 0, back: 0 });
      h.dead |= 1 << b.n;
      h.back = s.step + theme.day;
      b.herd = '';
    }
    tallied('tame');
    tallied(`tame:${b.kind}`);
    tell('tamed', b.x, b.y, { id: b.id, a: b.kind });
  };

  // ---- things that are done at once
  const levelOf = (id: string) => s.build[id] ?? (theme.buildings.find((b) => b.id === id) ? 0 : 9);
  const canMake = (p: Player, id: string) => { const r = recipes[id]; return !!r && levelOf(r.at) >= r.level && has(r.needs, p.stash, p.bag); };
  const betterOf = (p: Player, id: string) => { const l = p.level[id] ?? 1; return l < 3 && recipes[id] ? { level: l + 1, needs: betterNeeds(recipes[id], l + 1) } : null; };
  const order = (p: Player, c: readonly (string | number)[]) => {
    const [what, a, b] = c as [string, any, any];
    const home = campAt(p.x, p.y) >= 0 && !s.fight;
    const it = items[a];
    if (what === 'make') {
      const r = recipes[a];
      if (!home || !canMake(p, a) || ((it.kind === 'weapon' || it.kind === 'wear') && p.own.includes(a))) return;
      take(r.needs, p.stash, p.bag);
      if (it.kind === 'weapon' || it.kind === 'wear') p.own.push(a);
      else put(p.stash, a, r.n ?? 1);
      tallied(`make:${a}`);
      tallied('make');
      if (it.kind === 'wear') { const old = items[p.wear[it.slot!]]; if (!old || (old.guard ?? 0) <= (it.guard ?? 0)) p.wear[it.slot!] = a; }
      if (it.kind === 'weapon') { const at = p.belt.findIndex((q) => items[q].cls === it.cls && (items[q].power ?? 0) < (it.power ?? 0)); if (at >= 0) p.belt[at] = a; else if (p.belt.length < 2) p.belt.push(a); }
      return tell('make', p.x, p.y, { id: p.id, a });
    }
    if (what === 'better') {
      const r = betterOf(p, a);
      if (!home || !p.own.includes(a) || !r || !has(r.needs, p.stash, p.bag)) return;
      take(r.needs, p.stash, p.bag);
      p.level[a] = r.level;
      tallied('better');
      return tell('make', p.x, p.y, { id: p.id, a, n: r.level });
    }
    if (what === 'build') {
      const k = theme.buildings.find((q) => q.id === a);
      const l = s.build[a] ?? 0;
      if (!home || !k || l >= k.levels.length || !has(k.levels[l], p.stash, p.bag)) return;
      take(k.levels[l], p.stash, p.bag);
      s.build[a] = l + 1;
      if (k.room) for (const q of s.players) q.room += k.room;
      tallied(`build:${a}`);
      for (const ability in theme.abilities) { const [id, level] = theme.abilities[ability]; if (id === a && l + 1 >= level) for (const q of s.players) q.can[ability] = 1; }
      return tell('build', p.x, p.y, { a, n: l + 1 });
    }
    if (what === 'wear') {
      if (it?.kind !== 'wear' || !p.own.includes(a)) return;
      p.wear[it.slot!] = a;
      return tell('wear', p.x, p.y, { id: p.id, a });
    }
    if (what === 'belt') {
      if (it?.kind !== 'weapon' || !p.own.includes(a) || b > 1) return;
      const other = p.belt.indexOf(a);
      if (other >= 0 && p.belt[b] !== undefined) p.belt[other] = p.belt[b];
      p.belt[Math.min(b, p.belt.length)] = a;
      p.hand = Math.min(p.hand, p.belt.length - 1);
      return tell('wear', p.x, p.y, { id: p.id, a });
    }
    if (what === 'swap') {
      if (p.belt.length < 2 || p.act === 'down') return;
      p.hand = 1 - p.hand;
      if (p.act !== 'hurt') (p.act = 'go'), (p.t = 0);
      return tell('swap', p.x, p.y, { id: p.id, a: p.belt[p.hand] });
    }
    if (what === 'eat') {
      if (!it?.eat || !((p.bag[a] ?? 0) + (p.stash[a] ?? 0)) || p.act === 'down') return;
      if (s.step - p.fed < BITE) return tell('full', p.x, p.y, { id: p.id, a: 'food' });
      p.fed = s.step;
      take({ [a]: 1 }, p.bag, p.stash);
      const before = gear(p).hp;
      if (it.eat.steps) p.food = { id: a, left: it.eat.steps };
      const t = gear(p);
      p.hp = Math.min(t.hp, p.hp + (it.eat.heal ?? 0) + Math.max(0, t.hp - before));
      tallied('eat');
      return tell('eat', p.x, p.y, { id: p.id, a });
    }
    if (what === 'use') {
      if (!it?.help || it.help.up || !(p.stash[a] ?? 0) || p.act === 'down') return;
      put(p.stash, a, -1);
      p.helps[a] = it.help.steps ?? 3600;
      return tell('use', p.x, p.y, { id: p.id, a });
    }
    if (what === 'travel') {
      // to a camp (its zone) or to a fire that is lit ('fire2:0'), from one of them
      const lit = typeof a === 'string' ? fires().find((f) => f.key === a) : undefined;
      if ((typeof a === 'string' ? !lit : !s.camps.includes(a)) || !travels(p)) return;
      const q = lit ?? campSpot(a);
      const pet = beastOf(p.mount);
      p.x = p.px = q.x + 40;
      p.y = p.py = q.y + 60;
      for (const o of s.beasts) if (o.owner === p.id + 1) (o.x = o.px = p.x + 60), (o.y = o.py = p.y + 30);
      if (pet) (pet.x = p.x), (pet.y = p.y);
      return tell('travel', p.x, p.y, { id: p.id, n: a });
    }
    if (what === 'sleep') {
      if (!home) return;
      s.time = (Math.floor(s.time / theme.day) + 1) * theme.day + Math.round(theme.day * 0.04);
      for (const q of s.players) (q.hp = gear(q).hp), (q.states = {});
      return tell('sleep', p.x, p.y);
    }
    if (what === 'up') {
      // stands up again where it lies: with a helper, or after an ad (once in a fight)
      if (p.act !== 'down' || !s.fight || p.ups >= 3) return;
      if (a === 'ad') {
        if (p.adUps) return;
        p.adUps++;
      } else {
        const id = theme.items.find((i) => i.help?.up)?.id;
        if (!id || !(p.stash[id] ?? 0)) return;
        put(p.stash, id, -1);
        p.ups++;
      }
      p.hp = gear(p).hp;
      p.breath = gear(p).wind;
      p.act = 'go';
      p.t = 0;
      p.safe = 75;
      p.states = {};
      const boss = beastOf(s.fight.beast);
      for (const q of s.beasts) if (!q.owner && distance(q.x - p.x, q.y - p.y) < 420) {
        const l = distance(q.x - p.x, q.y - p.y) || 1;
        walk(q, ((q.x - p.x) / l) * 150, ((q.y - p.y) / l) * 150, 20, !!kinds[q.kind].swims, false);
        q.act = 'hurt';
        q.t = -24;
      }
      s.shots = s.shots.filter((q) => q.from >= 0);
      s.marks = s.marks.filter((q) => q.from >= 0);
      return tell('up', p.x, p.y, { id: p.id, n: boss ? boss.hp / boss.most : 0 });
    }
    if (what === 'again') {
      // the same fight once more, at once: at the edge of its place, the boss is well again too
      if (p.act !== 'down' || !s.fight || s.arena) return;
      const boss = s.fight.boss;
      const at = lairSpot(theme.bosses[boss].zone);
      if (s.players.every((o) => o === p || o.act === 'down')) endFight();
      recover(p, at.x, at.y + 230);
      p.helps = {};
      if (!s.fight) startFight(boss, at);
      return tell('again', p.x, p.y, { id: p.id });
    }
    if (what === 'giveup') return void (p.act === 'down' && goHome(p));
    if (what === 'leave') return void (s.over = s.over || 'lost');
    // from outside of the world: it goes to the camp, however full the bag is
    if (what === 'gift') return it?.kind === 'weapon' || it?.kind === 'wear' ? give(p, a, b) : it && put(p.stash, a, b);
    if (what === 'open') {
      // bought: one can come in
      if (!s.gates.includes(a)) s.gates.push(a);
    }
  };
  const goHome = (p: Player) => {
    const z = zoneAt(p.x, p.y);
    if (s.arena) return void (s.over = 'lost');
    // what was in the bag stays there and can be fetched
    if (count(p.bag) && !s.fight) s.marks.push({ id: s.next++, kind: 'sack', x: p.x, y: p.y, r: 20, left: theme.day * 2, whole: theme.day * 2, from: p.id, power: 0, bag: { ...p.bag } });
    if (!s.fight) p.bag = {};
    let near = s.camps[0];
    let best = 1e12;
    for (const c of s.camps) {
      const q = campSpot(c);
      const d = distance(q.x - p.x, q.y - p.y) + (c > z && z >= 0 ? 1e6 : 0);
      if (d < best) (best = d), (near = c);
    }
    const q = campSpot(near);
    recover(p, q.x + 34, q.y + 54);
    p.helps = {};
    if (s.fight && s.players.every((o) => o.act !== 'down' || o === p) && nearPlayers(lairSpot(theme.bosses[s.fight.boss].zone).x, lairSpot(theme.bosses[s.fight.boss].zone).y, 900).length === 0) endFight();
    tell('home', p.x, p.y, { id: p.id, n: near });
  };
  const recover = (p: Player, x: number, y: number) => {
    place(p, x, y);
    p.act = 'go';
    p.t = 0;
    p.hp = gear(p).hp;
    p.breath = gear(p).wind;
    p.states = {};
    p.ups = p.adUps = 0;
    p.safe = 60;
  };
  /** Who has lost knows a boss better the next time: so much more it does to it, and so much less it gets. */
  const lesson = (boss: number, more = 0) => (s.rules.mode === 'arena' ? 0 : Math.min(6, (s.tally[`lost:${boss}`] ?? 0) + more) * 0.05);
  const endFight = (beaten = false) => {
    const id = s.fight!.beast;
    if (!beaten && s.fight!.t > 240 && s.players.some((p) => p.act === 'down' || p.safe > 40)) tallied(`lost:${s.fight!.boss}`);
    s.fight = null;
    s.beasts = s.beasts.filter((b) => b.id !== id && b.herd !== 'help');
    s.shots = [];
    s.marks = s.marks.filter((m) => m.from >= 0);
    for (const p of s.players) p.ups = p.adUps = 0;
  };

  // ---- a player's step
  const faceFoe = (p: Player, reach: number): boolean => {
    let best = 1e9;
    let fx = p.hx, fy = p.hy;
    for (const b of s.beasts) {
      if (b.act === 'die' || b.owner === p.id + 1) continue;
      const k = kinds[b.kind];
      if (distance(b.x - p.x, b.y - p.y) > reach + k.long * b.size + 40) continue;
      for (let i = 0; i < k.parts.length; i++) {
        const q = k.parts[i];
        const dx = b.x + b.hx * q.at * b.size - p.x;
        const dy = b.y + b.hy * q.at * b.size - p.y;
        const l = distance(dx, dy) || 1;
        // the nearest part, rather one that it looks at, that is soft or can break, and rather a dangerous animal
        const v = l - q.r * b.size - ((dx * p.hx + dy * p.hy) / l) * 34 - (q.hp && b.part[i] > 0 ? 8 + (isWanted(b.kind, q) ? 40 : 0) : 0) - (b.anger > 0.3 ? 20 : 0);
        if (l - q.r * b.size < reach && v < best) (best = v), (fx = dx / l), (fy = dy / l);
      }
    }
    if (best < 1e9) (p.ax = p.hx = fx), (p.ay = p.hy = fy);
    return best < 1e9;
  };
  const aim = (p: Player, c: Command, reach: number) => {
    const l = distance(c.ax ?? 0, c.ay ?? 0);
    if (l > 0.3) (p.ax = p.hx = c.ax! / l), (p.ay = p.hy = c.ay! / l);
    else if (!faceFoe(p, reach)) (p.ax = p.hx), (p.ay = p.hy);
  };
  const stepPlayer = (p: Player, c: Command) => {
    p.px = p.x;
    p.py = p.y;
    if (p.safe > 0) p.safe--;
    if (p.dead) return;
    if (c.do) for (const o of c.do) order(p, o);
    const pressed = !!c.hit && !p.held;
    // let go: nothing more comes out of a button that was held, and for a second he does nothing by himself. Picking what lies around
    // looks like more blows: that waits until he has walked
    if (p.held && !c.hit) p.held > 6 && (p.soon = 0), (p.ease = EASE), (p.stays = STAYS);
    else if (p.ease) p.ease--;
    p.held = c.hit ? p.held + 1 : 0;
    if (p.stays && distance(c.x, c.y) > 0.25) p.stays--;
    const t = gear(p);
    if (p.act === 'down') {
      p.t++;
      // alone in the open: the way home by itself
      if (!s.fight && p.t > 75) goHome(p);
      return;
    }
    if (p.food && --p.food.left <= 0) p.food = null;
    for (const id in p.helps) if (--p.helps[id] <= 0) delete p.helps[id];
    // who isn't hurt for a while gets well again, slowly
    if (++p.calm > 180 && !s.fight) p.hp += t.hp * 0.0007;
    p.hp = Math.min(p.hp, t.hp);
    let slow = 1;
    let tires = false;
    for (const id in p.states) {
      const q = p.states[id];
      const k = stateKinds[id];
      slow *= k.slow ?? 1;
      tires ||= !!k.tires;
      if (--q[0] <= 0) delete p.states[id];
      if (q[0] % 15 === 0 && k.hurts && q[1] > 0 && p.hp > 1) {
        const n = Math.max(1, Math.round(q[1] * k.hurts));
        p.hp = Math.max(1, p.hp - n);
        tell('tick', p.x, p.y, { id: p.id, n, a: id });
      }
    }
    if (p.freeze > 0) return void p.freeze--;
    p.t++;
    // the button that is held goes on hitting
    if (pressed) p.soon = 9;
    else if (c.hit && p.held > 6) p.soon = Math.max(p.soon, 2);
    else if (p.soon > 0) p.soon--;
    if (!(p.act === 'roll' || p.act === 'hold')) p.breath = Math.min(t.wind, p.breath + (tires ? 0.35 : 0.95));
    const l = distance(c.x, c.y);
    const [ix, iy] = l > 1 ? [c.x / l, c.y / l] : [c.x, c.y];
    const want = Math.min(1, l);
    const raft = can(p, 'swim');
    const glide = can(p, 'glide') && p.mount > 0;
    const cls = classes[t.item.cls!];
    if (p.mount) return ride(p, c, ix, iy, want, pressed, glide);

    // rolling comes first and out of almost everything
    if (c.roll && p.act !== 'roll' && p.act !== 'hurt' && p.breath >= ROLL.breath * 0.6) {
      p.act = 'roll';
      p.t = 0;
      p.breath = Math.max(0, p.breath - ROLL.breath * (1 - (t.perk.light ?? 0)));
      p.safe = Math.max(p.safe, ROLL.safe + (t.perk.light ? 3 : 0));
      if (want > 0.2) (p.hx = ix / (want || 1)), (p.hy = iy / (want || 1));
      p.move = 0;
      tell('roll', p.x, p.y, { id: p.id });
    }
    let speed = 0;
    switch (p.act) {
      case 'roll':
        walk(p, p.hx * ROLL.speed * (1 - (p.t / ROLL.steps) * 0.45), p.hy * ROLL.speed * (1 - (p.t / ROLL.steps) * 0.45), 11, raft, false);
        if (p.t >= ROLL.steps) (p.act = 'go'), (p.t = 0);
        break;
      case 'hurt':
        walk(p, p.ax * (1 - p.t / 12), p.ay * (1 - p.t / 12), 11, raft, false);
        if (p.t >= 11) (p.act = 'go'), (p.t = 0);
        break;
      case 'gather': {
        if (want > 0.25 || pressed) {
          (p.act = 'go'), (p.t = 0);
          break;
        }
        const r = reachOf(p, true);
        if (!r || r.k !== 'pick') {
          (p.act = 'go'), (p.t = 0);
          break;
        }
        const d = distance(r.prop.x - p.x, r.prop.y - p.y) || 1;
        (p.hx = (r.prop.x - p.x) / d), (p.hy = (r.prop.y - p.y) / d);
        if (p.t % 13 === 9) chop(p, r);
        if (p.t % 13 === 12 && p.work < 0) (p.act = 'go'), (p.t = 0);
        break;
      }
      case 'hold': {
        speed = 0.45 * (cls.pace ?? 1);
        aim(p, c, cls.heavy.shot ? cls.heavy.shot.speed * cls.heavy.shot.life : cls.heavy.reach + 60);
        if (p.t === cls.charge) tell('full', p.x, p.y, { id: p.id });
        // held for a strong blow: until it is let go. A bow that is held shoots again and again, each time fully drawn
        if (!c.heavy && !(c.hit && cls.moves[0].shot && p.t < cls.charge)) {
          const full = Math.min(1, p.t / cls.charge);
          if (!cls.heavy.shot && p.breath >= (cls.wind ?? 0) * 0.5) p.breath = Math.max(0, p.breath - (cls.wind ?? 0));
          p.move = -1;
          p.act = 'wind';
          p.t = 0;
          (p.ease = EASE), (p.stays = STAYS);
          p.works = full;
        }
        break;
      }
      case 'wind':
      case 'hit':
      case 'rest': {
        const heavy = p.move < 0;
        const m = heavy ? cls.heavy : cls.moves[p.move % cls.moves.length];
        const quick = 1 + (t.perk.quick ?? 0);
        if (p.act === 'wind') {
          // it may turn or go a little to the side meanwhile: he turns with it, until shortly before the blow
          if (!heavy && (p.t === 1 || p.t === Math.floor(m.wind * 0.6))) aim(p, c, m.reach + 70);
          if (p.t * quick >= m.wind) {
            p.act = 'hit';
            p.t = 0;
            p.lunge = m.step ? lunge(p, m.step, m.reach) : 0;
            swing(p, m, heavy, heavy ? p.works : 1);
          }
        } else if (p.act === 'hit') {
          if (p.lunge) walk(p, (p.ax * p.lunge) / m.hit, (p.ay * p.lunge) / m.hit, 11, raft, false);
          if (p.t >= m.hit) (p.act = 'rest'), (p.t = 0);
        } else {
          speed = 0.25;
          const early = p.t * quick >= m.rest * 0.45;
          if (early && c.heavy) charge(p);
          else if (early && p.soon > 0) {
            p.soon = 0;
            p.move = heavy ? 0 : (p.move + 1) % cls.moves.length;
            begin(p, c, cls);
            p.self = false;
          } else if (p.t * quick >= m.rest || (early && want > 0.5)) {
            p.act = 'go';
            p.t = 0;
            p.move = heavy ? 0 : p.move + 1;
          }
        }
        break;
      }
      default: {
        speed = 1;
        // a pause: the next blow is the first one again
        if (p.t > 16) p.move = 0;
        if (c.heavy) {
          charge(p);
          break;
        }
        const own = !p.soon && !p.ease && p.t > 3 && s.step % 2 === 0 && touches(p, ix, iy, want);
        if (own) p.soon = 1;
        if (p.soon > 0) {
          p.soon = 0;
          begin(p, c, cls);
          p.self = own;
          break;
        }
        if (want < 0.1) {
          p.moved = 0;
          // standing next to something that can be picked: the hand does it by itself
          if (c.act) useHand(p);
          else if (!p.stays && !p.ease && (p.t === 7 || (p.t > 7 && p.t % 12 === 0))) {
            const r = reachOf(p, true);
            if (r && r.k === 'pick' && (count(p.bag) < roomOf(p) || givesNeeded(p, r.prop.kind)) && !s.beasts.some((b) => !b.owner && b.anger > 0.35 && distance(b.x - p.x, b.y - p.y) < 380)) (p.act = 'gather'), (p.t = 0), (p.work = r.key), (p.works = 0);
          }
        } else {
          p.moved++;
          if (c.act) useHand(p);
        }
      }
    }
    // he needs a moment to be as fast as he can, and one to stand still
    let tx = 0, ty = 0;
    if (speed > 0 && want > 0.1) {
      const g = land.ground(Math.floor(p.x / TILE), Math.floor(p.y / TILE));
      const v = theme.player.run * want * speed * slow * (t.speed || 1) * (g.deep ? 0.72 : g.walk);
      (tx = ix * v), (ty = iy * v);
    }
    if (p.act === 'roll') (p.vx = p.hx * theme.player.run * 0.8), (p.vy = p.hy * theme.player.run * 0.8);
    else if (p.act === 'hurt' || p.act === 'hit' || p.act === 'gather') p.vx = p.vy = 0;
    else {
      const ax = tx - p.vx, ay = ty - p.vy;
      const a = distance(ax, ay);
      const most = theme.player.run * (p.act === 'go' ? (tx || ty ? 0.21 : 0.27) : 0.4);
      if (a <= most) (p.vx = tx), (p.vy = ty);
      else (p.vx += (ax / a) * most), (p.vy += (ay / a) * most);
      if (p.vx || p.vy) walk(p, p.vx, p.vy, 11, raft, false);
    }
    if (speed > 0 && want > 0.1) {
      if (p.act === 'go') turnTo(p, ix / l0(ix, iy), iy / l0(ix, iy), 0.42);
    }
    // the camp: rest, and what was found goes into the chest
    const camp = campAt(p.x, p.y);
    if (camp >= 0 && !s.fight && !s.raid) {
      p.hp = Math.min(t.hp, p.hp + t.hp * 0.006 * (1 + (s.build.tent ?? 0)));
      if (count(p.bag)) {
        let n = 0;
        for (const id in p.bag) if (items[id].kind !== 'food' || p.bag[id] > 3) {
          const m = items[id].kind === 'food' ? p.bag[id] - 3 : p.bag[id];
          put(p.stash, id, m);
          put(p.bag, id, -m);
          n += m;
        }
        if (n) tell('stored', p.x, p.y, { id: p.id, n });
      }
    }
  };
  const l0 = (x: number, y: number) => distance(x, y) || 1;
  /** `much` says how nimble it is: nearly there it goes slower, and nothing turns on the spot in no time */
  const turnTo = (b: { hx: number; hy: number }, x: number, y: number, much: number) => {
    const cross = b.hx * y - b.hy * x, dot = b.hx * x + b.hy * y;
    const most = much * 0.8;
    // how far it is: exact enough below half a radian, and above that it doesn't matter
    const far = dot > 0.86 ? Math.abs(cross) * (1 + cross * cross * 0.17) : 9;
    if (far < 0.004) return void ((b.hx = x), (b.hy = y));
    const by = Math.min(most, far * Math.min(1, much * 2 + 0.2)) * (cross < 0 ? -1 : 1);
    const c = cosine(by), q = sine(by);
    const hx = b.hx * c - b.hy * q, hy = b.hx * q + b.hy * c;
    const l = distance(hx, hy);
    (b.hx = hx / l), (b.hy = hy / l);
  };
  const begin = (p: Player, c: Command, cls: Theme['classes'][number]) => {
    p.t = 0;
    p.work = -1;
    if (cls.moves[0].shot && cls.charge > 0) {
      p.act = 'hold';
      return;
    }
    p.act = 'wind';
    p.move = Math.max(0, p.move) % cls.moves.length;
    aim(p, c, cls.moves[p.move].reach + 70);
  };
  const charge = (p: Player) => {
    p.act = 'hold';
    p.t = p.soon = 0;
    p.work = -1;
    tell('hold', p.x, p.y, { id: p.id });
  };
  /** the nearest part of an animal in the direction of the blow: how far its skin is */
  const gapTo = (p: Player, hx: number, hy: number, most: number, wild = false): number => {
    let gap = 1e9;
    for (const b of s.beasts) {
      if (b.act === 'die' || b.owner === p.id + 1) continue;
      const k = kinds[b.kind];
      const ox = b.x - p.x, oy = b.y - p.y, far = most + k.long * b.size;
      if (ox > far || ox < -far || oy > far || oy < -far) continue;
      if (wild && b.anger < 0.3 && k.likes && ((p.bag[k.likes] ?? 0) > 0 || (p.stash[k.likes] ?? 0) > 0)) continue;
      for (const q of k.parts) {
        const dx = ox + b.hx * q.at * b.size, dy = oy + b.hy * q.at * b.size;
        const l = distance(dx, dy) || 1;
        const v = l - q.r * b.size;
        if (v < gap && v < most && (v < 0 || (dx * hx + dy * hy) / l > 0.35)) gap = v;
      }
    }
    return gap;
  };
  /** a step forward with the blow, as far as it takes and no farther: what is in reach already isn't run into */
  const lunge = (p: Player, step: number, reach: number) => {
    const gap = gapTo(p, p.ax, p.ay, reach + step + 40);
    return gap > 1e8 ? step * 0.6 : limit(gap - reach * 0.45, 0, step);
  };
  /** right beside an animal, standing or going at it: he hits by himself. Not one that he could make friends with */
  const touches = (p: Player, ix: number, iy: number, want: number) => {
    const l = distance(ix, iy) || 1;
    return want > 0.15 ? gapTo(p, ix / l, iy / l, 20, true) < 20 : gapTo(p, p.hx, p.hy, 34, true) < 34;
  };
  const ride = (p: Player, c: Command, ix: number, iy: number, want: number, pressed: boolean, glide: boolean) => {
    const b = beastOf(p.mount);
    if (!b || b.act === 'die') return void (p.mount = 0);
    const k = kinds[b.kind];
    const r = k.ride!;
    p.act = 'go';
    if (c.act || c.roll) {
      // a jump off its back is a roll as well
      getOff(p);
      if (c.roll) (p.act = 'roll'), (p.t = 0), (p.safe = 10), want > 0.2 && ((p.hx = ix / want), (p.hy = iy / want));
      return;
    }
    const t = gear(p);
    if (b.act === 'hit') {
      // ramming
      b.t++;
      const v = r.run * 1.75;
      walk(b, b.hx * v, b.hy * v, k.r * 0.6, true, glide);
      for (const o of s.beasts.slice()) if (o !== b && o.act !== 'die' && !o.owner && !b.cools.includes(o.id)) {
        const part = partHit(o, b.x, b.y, b.hx, b.hy, k.r + 40, 0.3);
        if (part < 0) continue;
        b.cools.push(o.id);
        strike(p, o, part, { power: t.power * (classes[t.item.cls!]?.rides ?? 0) + b.power * 1.5 * (1 + (t.perk.ram ?? 0)), harm: 'blunt', push: 22, stop: 3, daze: 22, heavy: true, hx: b.hx, hy: b.hy, shot: true });
      }
      if (r.can === 'ram') smash(b.x + b.hx * k.r, b.y + b.hy * k.r, p);
      if (b.t > 14) (b.act = 'go'), (b.t = 0), (b.cool = 24);
    } else {
      if (b.cool > 0) b.cool--;
      if (pressed && !b.cool && p.breath > 12) {
        aim(p, c, 260);
        b.act = 'hit';
        b.t = 0;
        b.cools = [];
        (b.hx = p.ax), (b.hy = p.ay);
        p.breath -= 18;
        tell('ram', b.x, b.y, { id: b.id });
      } else if (want > 0.1) {
        const g = land.ground(Math.floor(b.x / TILE), Math.floor(b.y / TILE));
        turnTo(b, ix / l0(ix, iy), iy / l0(ix, iy), 0.12 + k.turn);
        // it runs where it looks
        const v = r.run * want * (glide ? 1 : g.deep ? 0.75 : g.walk) * Math.max(0.3, (b.hx * ix + b.hy * iy) / l0(ix, iy));
        b.v = b.speed = pace(b.v, v, r.run * 0.13);
      } else b.v = b.speed = pace(b.v, 0, r.run * 0.13);
      if (b.v > 0) walk(b, b.hx * b.v, b.hy * b.v, Math.min(20, k.r * 0.6), true, glide);
    }
    p.x = b.x;
    p.y = b.y;
    p.hx = b.hx;
    p.hy = b.hy;
    b.states = {};
  };
  /** a rock that only a ram opens */
  const smash = (x: number, y: number, p: Player) => {
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    for (let j = ty - 1; j <= ty + 1; j++) for (let i = tx - 1; i <= tx + 1; i++) {
      const c = land.chunk(i >> 4, j >> 4);
      const n = c.block[(j & 15) * 16 + (i & 15)];
      if (!n) continue;
      const kind = theme.plan.props[c.props[n - 1].kind];
      const key = propKey(land, c, n - 1);
      if (kind.blocks !== 'ram' || isGone(key)) continue;
      chop(p, { k: 'pick', key, chunk: c, prop: c.props[n - 1] }, 99);
    }
  };

  // ---- an animal's step
  const playerOf = (foe: number): Player | undefined => (foe < 0 ? s.players[-1 - foe] : undefined);
  const hidden = (p: Player) => p.act === 'down' || p.dead > 0 || (!s.raid && !s.fight && campAt(p.x, p.y) >= 0);
  /** from one speed to another; it brakes better than it starts */
  const pace = (v: number, to: number, much: number) => (v < to ? Math.min(to, v + much) : Math.max(to, v - much * 1.7));
  /** how much faster it gets in a step: a small one is off at once, a giant needs most of a second */
  const start = (k: BeastKind) => k.run / (3 + k.r * 0.36);
  /** who has gone by himself in this step */
  let went = 0;
  const steer = (b: Beast, k: BeastKind, x: number, y: number, v: number): boolean => {
    let dx = x - b.x, dy = y - b.y;
    const l = distance(dx, dy);
    if (l < 6) return true;
    dx /= l;
    dy /= l;
    if (!k.flies) {
      // looks a little ahead and goes around what is in the way
      const far = Math.min(l, k.r * 0.7 + 30);
      const blocked = (cx: number, cy: number) => solidFor(Math.floor((b.x + cx * far) / TILE), Math.floor((b.y + cy * far) / TILE), !!k.swims, false);
      if (blocked(dx, dy)) {
        const side = b.id & 1 ? 1 : -1;
        for (const [c, q] of [[0.77, 0.64], [0.34, 0.94], [-0.34, 0.94]]) {
          let done = false;
          for (const f of [side, -side]) {
            const ex = dx * c - dy * q * f, ey = dx * q * f + dy * c;
            if (blocked(ex, ey)) continue;
            [dx, dy, done] = [ex, ey, true];
            break;
          }
          if (done) break;
        }
      }
    }
    turnTo(b, dx, dy, k.turn);
    const ahead = Math.max(0.15, b.hx * dx + b.hy * dy);
    const g = k.flies ? 1 : theme.plan.grounds[land.chunk(Math.floor(b.x / TILE) >> 4, Math.floor(b.y / TILE) >> 4).ground[(Math.floor(b.y / TILE) & 15) * 16 + (Math.floor(b.x / TILE) & 15)]].walk || 1;
    let slow = 1;
    for (const id in b.states) slow *= stateKinds[id].slow ?? 1;
    const speed = pace(b.v, v * ahead * g * slow, start(k));
    b.v = b.speed = speed;
    went = b.id;
    const ox = b.x, oy = b.y;
    walk(b, b.hx * speed, b.hy * speed, Math.min(k.r * 0.55, 15), !!k.swims, !!k.flies);
    b.stuck = distance(b.x - ox, b.y - oy) < speed * 0.3 ? b.stuck + 1 : Math.max(0, b.stuck - 1);
    return false;
  };
  let searches = 0;
  /** goes there, on a way around things when the straight one doesn't work */
  const goTo = (b: Beast, k: BeastKind, x: number, y: number, v: number): boolean => {
    if (b.way.length && s.step % 60 !== b.id % 60) {
      const wx = (b.way[0] + 0.5) * TILE, wy = (b.way[1] + 0.5) * TILE;
      if (distance(wx - b.x, wy - b.y) < 26) b.way.splice(0, 2);
      else {
        steer(b, k, wx, wy, v);
        if (b.stuck > 25) (b.way = []), (b.stuck = 0);
      }
      return false;
    }
    if (b.stuck > 12 && searches > 0 && !k.flies) {
      searches--;
      b.stuck = 0;
      b.way = findPath(Math.floor(b.x / TILE), Math.floor(b.y / TILE), Math.floor(x / TILE), Math.floor(y / TILE), freeTile(!!k.swims), { most: 260 }) ?? [];
    } else b.way = [];
    return steer(b, k, x, y, v);
  };
  const stageOf = (b: Beast) => (b.boss ? (b.hp > b.most * 0.66 ? 1 : b.hp > b.most * 0.33 ? 2 : 3) : 3);
  const blowsOf = (b: Beast) => (b.boss ? theme.bosses[b.boss - 1].blows : kinds[b.kind].blows);
  const chooseBlow = (b: Beast, d: number): number => {
    const list = blowsOf(b);
    let sum = 0;
    const fits = list.map((w, i) => {
      if (d < w.min || d > w.max || b.cools[i] > s.step || (w.stage ?? 1) > b.stage) return 0;
      if (w.part) { const n = partOf(b, w.part); if (n >= 0 && kinds[b.kind].parts[n].hp && b.part[n] <= 0) return 0; }
      if (w.shape === 'call' && w.calls && s.beasts.filter((o) => o.herd === 'help').length > 2) return 0;
      const v = w.often ?? 1;
      sum += v;
      return v;
    });
    if (!sum) return -1;
    let r = roll(s) * sum;
    for (let i = 0; i < fits.length; i++) if ((r -= fits[i]) < 0 && fits[i]) return i;
    return -1;
  };
  const attack = (b: Beast, k: BeastKind, w: Blow) => {
    // what happens when the blow arrives, and as long as it lasts
    const first = b.t === 1;
    const power = b.power * w.power;
    const shape = blowShape(b, w);
    // it can't stop at once behind it
    if (w.shape === 'charge') b.v = k.run * 0.75;
    if (w.shape === 'charge') walk(b, (b.hx * w.reach) / w.hit, (b.hy * w.reach) / w.hit, Math.min(k.r * 0.5, 14), !!k.swims, !!k.flies);
    else if (w.shape === 'leap') {
      if (first) (b.hx0 = b.x), (b.hy0 = b.y);
      const f = b.t / w.hit;
      const nx = b.hx0 + (b.ax - b.hx0) * f, ny = b.hy0 + (b.ay - b.hy0) * f;
      walk(b, nx - b.x, ny - b.y, Math.min(k.r * 0.5, 14), !!k.swims, true);
      if (b.t < w.hit) return;
      if (solidFor(Math.floor(b.x / TILE), Math.floor(b.y / TILE), !!k.swims, !!k.flies)) (b.x = b.hx0), (b.y = b.hy0);
    } else if (w.shape === 'spit') {
      const n = w.n ?? 1;
      const every = Math.max(1, Math.floor(w.hit / n));
      if (b.t % every !== 1 % every || b.t > every * n) return;
      const i = Math.floor(b.t / every);
      const turn = n > 1 ? (i - (n - 1) / 2) * 0.24 : 0;
      const c = cosine(turn), q = sine(turn);
      const v = 8.5;
      const state = Object.keys(w.does ?? {})[0] ?? '';
      const from = { x: b.x + b.hx * k.long * 0.4 * b.size, y: b.y + b.hy * k.long * 0.4 * b.size };
      const steps = Math.round(w.reach / v);
      s.shots.push({ id: s.next++, ...from, px: from.x, py: from.y, vx: (b.hx * c - b.hy * q) * v, vy: (b.hx * q + b.hy * c) * v, left: steps, whole: steps, r: w.wide, power, from: -1 - b.id, item: w.id, state, blast: 0, lob: 0, through: 0, daze: 0, hits: [], full: 1 });
      return tell('spit', from.x, from.y, { id: b.id, a: state });
    } else if (w.shape === 'call') {
      if (!first) return;
      tell('call', b.x, b.y, { id: b.id, a: b.kind });
      if (w.calls) for (let i = 0; i < (w.n ?? 1); i++) {
        const turn = roll(s) * 6.28;
        const o = spawn(w.calls, b.x + cosine(turn) * 190, b.y + sine(turn) * 150, 'help', i);
        o.anger = 1;
        o.foe = b.foe;
        if (solidFor(Math.floor(o.x / TILE), Math.floor(o.y / TILE), false, false)) (o.x = o.px = b.x), (o.y = o.py = b.y);
      }
      if (w.power > 0) for (const p of s.players) if (inBlow(shape, p.x, p.y, 10)) hurtPlayer(p, power, { hx: (p.x - b.x) / (distance(p.x - b.x, p.y - b.y) || 1), hy: (p.y - b.y) / (distance(p.x - b.x, p.y - b.y) || 1), push: w.push ?? 0, by: b.kind, kind: w.kind, does: w.does });
      return;
    } else if (w.shape !== 'breath' && !first) return;
    if (first || w.shape === 'leap') {
      tell('land', shape.x, shape.y, { id: b.id, a: w.shape, n: w.shape === 'bite' ? w.wide : w.reach, b: w.id });
      if (w.leaves) s.marks.push({ id: s.next++, kind: w.leaves.id, x: shape.x, y: shape.y, r: w.leaves.r, left: w.leaves.steps, whole: w.leaves.steps, from: -1 - b.id, power: power * 0.1 });
    }
    for (const p of s.players) {
      if (p.act === 'down' || p.dead || !inBlow(shape, p.x, p.y, 10)) continue;
      const l = distance(p.x - b.x, p.y - b.y) || 1;
      const [hx, hy] = w.shape === 'charge' ? [b.hx, b.hy] : [(p.x - b.x) / l, (p.y - b.y) / l];
      hurtPlayer(p, power, { hx, hy, push: w.push ?? 10, by: b.kind, kind: w.kind, does: w.does });
    }
    // others that it is angry with, pets of a player
    if (first || w.shape === 'charge') for (const o of s.beasts) if (o !== b && o.act !== 'die' && (o.id === b.foe || (b.foe < 0 && o.owner)) && inBlow(shape, o.x, o.y, kinds[o.kind].r * 0.8)) {
      if (o.freeze > 0) continue;
      o.hp -= power * (o.owner ? 0.5 : 1);
      o.freeze = 6;
      o.foe = b.id;
      o.fear = 1;
      tell('bite', o.x, o.y, { id: o.id });
      if (o.hp > 0) continue;
      if (o.owner) {
        // a friend doesn't die: it runs home and is well again there
        o.hp = o.most * 0.5;
        const c = campSpot(s.camps[s.camps.length - 1]);
        for (const p of s.players) if (p.mount === o.id) getOff(p);
        (o.x = o.px = c.x + 70), (o.y = o.py = c.y + 40), (o.foe = 0);
        tell('fled', o.x, o.y, { id: o.id });
      } else {
        die(o, null);
        b.hunger = 0;
        const p = nearPlayers(o.x, o.y, 700)[0];
        if (p) dropFrom(kinds[o.kind].drops, o.x, o.y, p, 0, true);
      }
    }
    if (w.shape === 'charge') for (const p of s.players) if (p.safe === 22 && b.t < w.hit - 4 && distance(p.x - b.x, p.y - b.y) < k.r + 30) b.t = Math.max(b.t, w.hit - 4);
  };
  const near = { b: null as Beast | null, d: 0 };
  const nearestPrey = (b: Beast, k: BeastKind, r: number) => {
    near.b = null;
    near.d = r;
    for (const o of s.beasts) {
      if (o === b || o.act === 'die' || o.kind === b.kind || o.boss || o.owner || kinds[o.kind].mind.hunts || kinds[o.kind].hp > k.hp * 1.6) continue;
      const d = distance(o.x - b.x, o.y - b.y);
      if (d < near.d) (near.d = d), (near.b = o);
    }
    return near;
  };
  /** a step of an animal; whoever ran and doesn't want to go on still needs some ground to stop */
  const stepBeast = (b: Beast) => {
    went = 0;
    const still = b.freeze > 0;
    think(b);
    if (went === b.id || still || !b.v || b.act === 'hit' || s.players.some((p) => p.mount === b.id)) return;
    const k = kinds[b.kind];
    b.v = b.act === 'die' || b.act === 'hurt' ? 0 : pace(b.v, 0, start(k) * 1.3);
    if (b.v > 0) walk(b, b.hx * b.v, b.hy * b.v, Math.min(k.r * 0.55, 15), !!k.swims, !!k.flies);
  };
  const think = (b: Beast) => {
    b.px = b.x;
    b.py = b.y;
    const k = kinds[b.kind];
    if (b.act === 'die') return void b.t++;
    for (const p of s.players) if (p.mount === b.id) return;
    if (b.freeze > 0) return void b.freeze--;
    if (b.kx || b.ky) {
      // a blow throws it back: fast at first
      walk(b, b.kx * 0.4, b.ky * 0.4, k.r * 0.5, !!k.swims, false);
      b.kx *= 0.6;
      b.ky *= 0.6;
      if (Math.abs(b.kx) + Math.abs(b.ky) < 0.4) b.kx = b.ky = 0;
    }
    for (const id in b.states) {
      const q = b.states[id];
      const kind = stateKinds[id];
      if (--q[0] <= 0) delete b.states[id];
      if (kind.hurts && q[0] % 15 === 0 && q[1] > 0) {
        const n = Math.max(1, Math.round(q[1] * kind.hurts));
        b.hp -= n;
        tell('tick', b.x, b.y, { n, a: id });
        const p = playerOf(b.foe) ?? s.players[0];
        if (b.hp <= 0) return die(b, p);
      }
    }
    b.t++;
    b.dazed = Math.max(0, b.dazed - k.daze * 0.0016);
    if (b.act === 'hurt') {
      b.speed = 0;
      if (b.t > 14) (b.act = 'go'), (b.t = 0);
      return;
    }
    if (b.act === 'down') {
      b.speed = 0;
      if (b.t > (b.boss ? 105 : 78)) (b.act = 'go'), (b.t = 0), (b.cool = 12), tell('rise', b.x, b.y, { id: b.id });
      return;
    }
    if (b.act === 'wind') {
      const w = blowsOf(b)[b.blow];
      const quick = b.boss ? 1 + (b.stage - 1) * 0.1 : 1;
      const f = playerOf(b.foe) ?? beastOf(b.foe);
      // it still turns at first; then the place is fixed, and one can get out of it
      if (f && b.t * quick < w.wind * 0.55) {
        const l = distance(f.x - b.x, f.y - b.y) || 1;
        // a blow with the tail: it turns its back, and shows what it hits with
        const back = w.dir === 'back' ? -1 : 1;
        turnTo(b, ((f.x - b.x) / l) * back, ((f.y - b.y) / l) * back, Math.min(0.5, k.turn * (back < 0 ? 2.6 : 1.1)));
        const far = Math.min(l, w.reach);
        (b.ax = b.x + ((f.x - b.x) / l) * far), (b.ay = b.y + ((f.y - b.y) / l) * far);
      }
      b.speed = 0;
      if (b.t * quick >= w.wind) (b.act = 'hit'), (b.t = 0);
      return;
    }
    if (b.act === 'hit') {
      const w = blowsOf(b)[b.blow];
      attack(b, k, w);
      if (b.t >= w.hit && b.act === 'hit') (b.act = 'rest'), (b.t = 0);
      return;
    }
    if (b.act === 'rest') {
      b.speed = 0;
      const w = blowsOf(b)[b.blow];
      if (b.t >= w.rest * (b.boss ? 1 - (b.stage - 1) * 0.14 : 1)) (b.act = 'go'), (b.t = 0), (b.cool = Math.round(k.pause * (b.elder ? 0.75 : 1) * (b.boss ? 1 - (b.stage - 1) * 0.2 : 1) * (0.7 + roll(s) * 0.6)));
      return;
    }
    if (b.cool > 0) b.cool--;
    if (b.boss) {
      const st = stageOf(b);
      if (st > b.stage) {
        b.stage = st;
        tell('stage', b.x, b.y, { id: b.id, n: st });
        // it roars and pushes everybody away, without hurting
        for (const p of s.players) if (distance(p.x - b.x, p.y - b.y) < 190 && p.act !== 'down') {
          const l = distance(p.x - b.x, p.y - b.y) || 1;
          (p.act = 'hurt'), (p.t = 0), (p.ax = ((p.x - b.x) / l) * 9), (p.ay = ((p.y - b.y) / l) * 9), (p.safe = 24);
        }
        (b.act = 'hurt'), (b.t = -22);
        return;
      }
    }
    if (b.owner) return follow(b, k);
    // ---- thinking, not in every step
    if (--b.think <= 0) {
      const every = 7 + (b.id % 5);
      const dk = dark();
      live(b, k, every, dk);
      let pd = 1e9, pn = 0;
      let close = 0, tame = false;
      for (const p of s.players) {
        if (hidden(p)) continue;
        let d = distance(p.x - b.x, p.y - b.y);
        const lured = !!k.likes && !b.boss && !b.elder && b.anger < 0.4 && ((p.bag[k.likes] ?? 0) + (p.stash[k.likes] ?? 0)) > 0 && b.herd !== 'raid' && p.act !== 'wind' && p.act !== 'hit';
        const skin = d - k.r * b.size;
        if (skin < 56 && !b.owner) {
          // somebody stands right beside it: a clever one does something at once, a dull one needs a moment, nobody ignores it
          close = -1 - p.id;
          tame = lured;
          b.nerve = (b.nerve ?? 0) + every * (skin < 20 ? 2 : 1);
        }
        if (lured) {
          // it smells what it likes: whoever doesn't hit it is forgiven soon, and may come near
          if (d < 260) (b.anger = Math.max(0, b.anger - every * 0.006)), (b.fear = Math.max(0, b.fear - every * 0.006));
          if (b.anger < 0.4) d = Math.max(d, k.mind.shy * 0.99);
        }
        if (d < pd) (pd = d), (pn = -1 - p.id);
      }
      if (!close) b.nerve = 0;
      else if (!tame && b.nerve! > 10 + (1 - (k.mind.wit ?? 0.5)) * 44) {
        b.nerve = 0;
        // it fights, or it is off
        if (b.hp > b.most * 0.3 && (k.mind.hunts || k.mind.brave + b.nature * 0.12 > 0.42)) (b.anger = Math.max(b.anger, 0.9)), (b.foe = close);
        else (b.fear = Math.max(b.fear, 1)), (b.foe = close);
      }
      if (b.want === 'sleep' && b.anger < 0.1 && b.fear < 0.1) pd *= 2.4;
      const spotOf = b.herd && b.herd !== 'help' && b.herd !== 'raid' && b.herd !== 'pass' ? spotOfHerd(b.herd) : undefined;
      let danger = 1e9;
      if (!k.mind.hunts) for (const o of s.beasts) if (o.act !== 'die' && kinds[o.kind].mind.hunts && o.want === 'hunt' && kinds[o.kind].hp > k.hp * 0.5) danger = Math.min(danger, distance(o.x - b.x, o.y - b.y));
      const prey = k.mind.hunts ? nearestPrey(b, k, k.mind.sight) : near;
      const huntsPlayer = k.mind.hunts && pd < k.mind.sight * (1 + dk * 0.25) && s.rules.hostile && (b.foe >= 0 || b.want === 'hunt' || b.anger > 0);
      const senses: Senses = { dark: dk, player: s.rules.hostile || k.mind.brave < 0.45 ? pd : 1e9, danger, prey: k.mind.hunts ? Math.min(prey.b ? prey.d : 1e9, huntsPlayer ? pd * 0.8 : 1e9) : 1e9, herd: spotOf ? distance(spotOf.x - b.x, spotOf.y - b.y) : 0, water: 1e9, home: spotOf ? distance(spotOf.x - b.x, spotOf.y - b.y) : 0, health: b.hp / b.most, young: b.young > 0, mood: roll(s) };
      const all = wishes(b, k, senses);
      if (b.elder && pd < 420) all.fight += 0.7;
      if (b.boss || b.herd === 'help' || b.herd === 'raid') (all.fight = 9), pn && (b.foe = pn);
      let want = decide(all, b.want);
      // before that it lifts its head and looks
      if (close && want !== 'fight' && want !== 'flee' && want !== 'hunt') want = 'watch';
      if (want !== b.want) {
        if ((want === 'fight' || want === 'hunt') && b.want !== 'fight' && b.want !== 'hunt') tell('alert', b.x, b.y, { id: b.id, a: b.kind });
        if (want === 'flee' && b.want !== 'flee') tell('fright', b.x, b.y, { id: b.id });
        b.way = [];
      }
      b.want = want;
      b.think = every;
      if (want === 'fight' && pn && (b.foe >= 0 || !playerOf(b.foe) || hidden(playerOf(b.foe)!))) b.foe = pn;
      if (want === 'hunt') b.foe = prey.b && (!huntsPlayer || prey.d < pd * 0.8) ? prey.b.id : pn || (prey.b ? prey.b.id : 0);
      if (want === 'flee') {
        const f = playerOf(b.foe) ?? (pn ? playerOf(pn) : undefined);
        if (f && b.fear > 0.2) {
          const l = distance(b.x - f.x, b.y - f.y) || 1;
          (b.gx = b.x + ((b.x - f.x) / l) * 340), (b.gy = b.y + ((b.y - f.y) / l) * 340);
        } else if (f || danger < 1e8) {
          let [ox, oy] = f ? [f.x, f.y] : [b.gx, b.gy];
          if (!f) for (const o of s.beasts) if (kinds[o.kind].mind.hunts && distance(o.x - b.x, o.y - b.y) <= danger + 1) (ox = o.x), (oy = o.y);
          const l = distance(b.x - ox, b.y - oy) || 1;
          (b.gx = b.x + ((b.x - ox) / l) * 260), (b.gy = b.y + ((b.y - oy) / l) * 260);
        }
      } else if (want === 'flock' || want === 'home') {
        if (spotOf) (b.gx = spotOf.x + ((b.n % 3) - 1) * 60), (b.gy = spotOf.y + (Math.floor(b.n / 3) - 1) * 50);
      } else if (want === 'wander' && (distance(b.gx - b.x, b.gy - b.y) < 30 || roll(s) < 0.06)) {
        const turn = roll(s) * 6.28;
        (b.gx = b.x + cosine(turn) * 150), (b.gy = b.y + sine(turn) * 130);
      }
    }
    // one that flies doesn't rest where nobody can come to it: it lands on open ground first
    if (k.flies && b.want !== 'flee' && b.want !== 'fight' && b.want !== 'hunt' && solidFor(Math.floor(b.x / TILE), Math.floor(b.y / TILE), false, false)) {
      if (distance(b.gx - b.x, b.gy - b.y) < 24 || solidFor(Math.floor(b.gx / TILE), Math.floor(b.gy / TILE), false, false)) {
        search: for (let r = 3; r < 40; r += 3) for (let i = 0; i < 8; i++) {
          const x = b.x + cosine(i * 0.785) * r * TILE, y = b.y + sine(i * 0.785) * r * TILE;
          if (!openLand(x, y)) continue;
          (b.gx = x), (b.gy = y);
          break search;
        }
      }
      return void goTo(b, k, b.gx, b.gy, k.walk * 1.7);
    }
    // ---- and doing it
    switch (b.want) {
      case 'wander':
        if ((s.step + b.id * 37) % 260 < 130) goTo(b, k, b.gx, b.gy, k.walk);
        else b.speed = 0;
        break;
      case 'flock':
      case 'home':
        goTo(b, k, b.gx, b.gy, b.want === 'home' ? k.run * 0.6 : k.walk * 1.3);
        break;
      case 'eat':
        b.speed = 0;
        b.hunger = Math.max(0, b.hunger - 0.0022);
        break;
      case 'drink':
        b.speed = 0;
        b.thirst = Math.max(0, b.thirst - 0.004);
        break;
      case 'sleep':
        b.speed = 0;
        b.tired = Math.max(0, b.tired - 0.0004);
        break;
      case 'watch': {
        b.speed = 0;
        const p = s.players.find((q) => !hidden(q) && distance(q.x - b.x, q.y - b.y) < Math.max(k.mind.shy * 1.2, k.r * b.size + 80));
        if (p) { const l = distance(p.x - b.x, p.y - b.y) || 1; turnTo(b, (p.x - b.x) / l, (p.y - b.y) / l, k.turn * 0.6); }
        break;
      }
      case 'flee':
        goTo(b, k, b.gx, b.gy, k.run);
        break;
      default: {
        const p = playerOf(b.foe);
        const o = beastOf(b.foe);
        const f = p ?? o;
        if (!f || (p && hidden(p)) || (o && o.act === 'die')) {
          b.foe = 0;
          b.speed = 0;
          if (!b.boss) b.anger = Math.max(0, b.anger - 0.02);
          break;
        }
        const d = distance(f.x - b.x, f.y - b.y);
        if (!b.cool && (b.boss || b.herd || !p || !crowded(b))) {
          const n = chooseBlow(b, d);
          if (n >= 0 && (d > 160 || blowsOf(b)[n].dir === 'back' || blowsOf(b)[n].dir === 'round' || ((f.x - b.x) * b.hx + (f.y - b.y) * b.hy) / (d || 1) > 0.1)) {
            b.act = 'wind';
            b.blow = n;
            b.t = 0;
            b.cools[n] = s.step + (blowsOf(b)[n].cool ?? 0);
            (b.ax = f.x), (b.ay = f.y);
            tell('wind', b.x, b.y, { id: b.id, a: blowsOf(b)[n].shape, n: blowsOf(b)[n].wind });
            break;
          }
        }
        // between two attacks it goes around at a distance; a pack does it from all sides
        const keep = k.r * b.size + 34;
        if (b.cool > 8 && d < keep + 120 && k.mind.social > 0.6 && k.mind.hunts) {
          const side = b.id & 1 ? 1 : -1;
          const l = d || 1;
          const ux = (b.x - f.x) / l, uy = (b.y - f.y) / l;
          goTo(b, k, f.x + (ux * 0.86 - uy * 0.5 * side) * (keep + 78), f.y + (uy * 0.86 + ux * 0.5 * side) * (keep + 78), k.walk * 1.9);
        } else if (d > keep) goTo(b, k, f.x, f.y, b.cool > 8 && d < keep + 60 ? k.walk : k.run);
        else {
          const l = d || 1;
          turnTo(b, (f.x - b.x) / l, (f.y - b.y) / l, k.turn * 0.7);
          b.speed = 0;
        }
      }
    }
  };
  /** not everybody at once: three are about to hit the same one already */
  const crowded = (b: Beast) => {
    let n = 0;
    for (const o of s.beasts) if ((o.act === 'wind' || o.act === 'hit') && o.foe === b.foe && o !== b && ++n === 3) return true;
    return false;
  };
  const follow = (b: Beast, k: BeastKind) => {
    const p = s.players[b.owner - 1];
    if (!p) return;
    b.hp = Math.min(b.most, b.hp + b.most * 0.0004);
    const d = distance(p.x - b.x, p.y - b.y);
    if (d > 900) (b.x = b.px = p.x - p.hx * 90), (b.y = b.py = p.y - p.hy * 90);
    // helps against what its friend fights with
    let foe: Beast | undefined;
    if (k.mind.brave > 0.4 && d < 420) for (const o of s.beasts) if (!o.owner && o.act !== 'die' && o.foe === -1 - p.id && o.anger > 0.2 && distance(o.x - b.x, o.y - b.y) < 330) (foe ??= o);
    if (foe) {
      const e = distance(foe.x - b.x, foe.y - b.y);
      if (e < k.r + kinds[foe.kind].r * foe.size + 30) {
        if (!b.cool) {
          b.cool = 50;
          const part = partHit(foe, b.x, b.y, (foe.x - b.x) / (e || 1), (foe.y - b.y) / (e || 1), k.r + 90, -1);
          strike(p, foe, Math.max(0, part), { power: b.power * 0.5, harm: 'blunt', push: 4, stop: 0, daze: 4, heavy: false, hx: (foe.x - b.x) / (e || 1), hy: (foe.y - b.y) / (e || 1), shot: true });
        }
        b.speed = 0;
      } else goTo(b, k, foe.x, foe.y, k.run);
    } else if (d > k.r + 90) goTo(b, k, p.x, p.y, d > 260 ? k.run : k.walk * 1.7);
    else b.speed = 0;
  };
  const spawn = (kind: string, x: number, y: number, herd: string, n: number, o: { boss?: number; hp?: number; power?: number; size?: number } = {}): Beast => {
    const k = kinds[kind];
    const nature = roll(s) * 2 - 1;
    const hp = Math.round((o.hp ?? k.hp * (1 + nature * 0.08)) * (o.boss ? 0.6 + 0.4 * s.players.length : 1) * (s.rules.hard > 1 ? 1 + (s.rules.hard - 1) * 0.6 : s.rules.hard));
    const turn = roll(s) * 6.28;
    const b: Beast = {
      id: s.next++, kind, herd, n, x, y, px: x, py: y, hx: cosine(turn), hy: sine(turn), hp, most: hp, part: k.parts.map((q) => (q.hp ?? 0) * hp), act: 'go', t: 0, blow: 0, ax: 0, ay: 0, cool: 20, cools: [], dazed: 0,
      want: 'wander', think: n % 7, gx: x, gy: y, way: [], stuck: 0, hunger: roll(s) * 0.7, thirst: roll(s) * 0.5, tired: roll(s) * 0.4, fear: 0, anger: 0, nature, foe: 0, hx0: 0, hy0: 0, states: {}, freeze: 0, kx: 0, ky: 0,
      boss: o.boss ?? 0, stage: o.boss ? 1 : 3, size: (o.size ?? 1) * (o.boss ? 1 : 1 + nature * 0.05), power: o.power ?? 10 * tierPower(k.tier), trust: 0, fed: -999, owner: 0, speed: 0, v: 0, young: 0, elder: 0,
    };
    s.beasts.push(b);
    return b;
  };
  /** how hard animals of a tier hit */
  const tierPower = (tier: number) => [1, 1.4, 2.2, 3.2, 4.7, 6.6, 9][tier] ?? 9;

  // ---- what comes and goes
  const startFight = (n: number, at: { x: number; y: number }) => {
    const k = theme.bosses[n];
    const b = spawn(k.beast, at.x, at.y, '', 0, { boss: n + 1, hp: k.hp, power: k.power, size: k.size });
    b.anger = 1;
    b.cool = 55;
    (b.act = 'hurt'), (b.t = -42);
    let near = s.players[0];
    for (const p of s.players) if (distance(p.x - b.x, p.y - b.y) < distance(near.x - b.x, near.y - b.y)) near = p;
    b.foe = -1 - near.id;
    const l = distance(near.x - b.x, near.y - b.y) || 1;
    (b.hx = (near.x - b.x) / l), (b.hy = (near.y - b.y) / l);
    s.fight = { boss: n, beast: b.id, t: 0, downs: 0 };
    for (const p of s.players) p.ups = p.adUps = 0;
    tell('boss', b.x, b.y, { id: b.id, n });
  };
  const wake = () => {
    const seen = new Set<number>();
    for (const p of s.players) {
      const z = zoneAt(p.x, p.y);
      if (z >= 0) seen.add(z);
    }
    for (const z of [...seen].sort((a, b) => a - b)) for (const h of herdsOf(z)) {
      // first roughly, measured to the road; its place itself needs the land there
      if (!s.players.some((p) => distance(p.x - h.from[0] * TILE, p.y - h.from[1] * TILE) < NEAR + h.from[4] * TILE)) continue;
      settle(h);
      if (!s.players.some((p) => distance(p.x - h.x, p.y - h.y) < NEAR)) continue;
      if (h.night && dark() < 0.5) continue;
      const gone = s.herds[h.id];
      if (gone && s.step >= gone.back) delete s.herds[h.id];
      const dead = s.herds[h.id]?.dead ?? 0;
      if (s.beasts.some((b) => b.herd === h.id)) continue;
      if (s.players.some((p) => distance(p.x - h.x, p.y - h.y) < HIDDEN) && s.step > 60) continue;
      for (let i = 0; i < h.n; i++) {
        if (dead & (1 << i)) continue;
        let x = h.x, y = h.y;
        for (let k = 0; k < 6; k++) {
          const nx = h.x + (roll(s) - 0.5) * 230, ny = h.y + (roll(s) - 0.5) * 190;
          if (openLand(nx, ny)) {
            [x, y] = [nx, ny];
            break;
          }
        }
        const b = spawn(h.beast, x, y, h.id, i, h.elder ? { hp: kinds[h.beast].hp * ELDER.hp, power: 10 * tierPower(kinds[h.beast].tier) * ELDER.power, size: ELDER.size } : {});
        if (h.elder) (b.elder = 1), (b.hp = Math.round(b.most * (s.herds[h.id]?.hurt ?? 1)));
        else if (h.lame) (b.hp = Math.round(b.most * 0.42)), (b.speed = 0.5);
        else if (i === h.n - 1 && h.n > 2 && !kinds[h.beast].mind.hunts) (b.size *= 0.62), (b.hp = b.most = Math.round(b.most * 0.45)), (b.part = b.part.map((v) => v * 0.45));
        else if (h.n > 2 && !kinds[h.beast].mind.hunts) b.young = 1;
      }
    }
    // far away: they are still there, only nobody computes them
    const stays = (b: Beast) => !!b.owner || !!b.boss || b.act === 'die' || s.players.some((p) => distance(p.x - b.x, p.y - b.y) < FAR);
    // a leader keeps its wounds for a day: who was beaten by it has not fought for nothing
    for (const b of s.beasts) if (b.elder && b.herd && b.hp < b.most * 0.98 && !stays(b)) s.herds[b.herd] = { dead: s.herds[b.herd]?.dead ?? 0, back: s.step + theme.day, hurt: Math.max(0.12, b.hp / b.most) };
    s.beasts = s.beasts.filter(stays);
    for (const m of s.marks) if (m.kind === 'sack' && m.left < 2) m.left = 0;
  };
  /** a long walk with nothing on the way: somebody crosses it. A small herd, a hurt one, or one that hunts another */
  const passers = () => {
    if (!theme.calm || s.fight) return;
    for (const p of s.players) {
      const near = (x: number, y: number, r: number) => distance(x - p.x, y - p.y) < r;
      if (campAt(p.x, p.y) >= 0 || s.beasts.some((b) => b.act !== 'die' && !b.owner && near(b.x, b.y, 560)) || land.places.some((q) => near((q.x + 0.5) * TILE, (q.y + 0.5) * TILE, 480))) { p.alone = 0; continue; }
      const v = distance(p.x - p.px, p.y - p.py);
      if (v < 1) continue;
      p.alone += 15;
      const z = zoneAt(p.x, p.y);
      if (p.alone < theme.calm || z < 0 || s.beasts.length > 34) continue;
      const list = theme.herds[z].filter((h) => !h.night && !h.elder);
      const [ux, uy] = [(p.x - p.px) / v, (p.y - p.py) / v];
      const side = roll(s) < 0.5 ? -1 : 1;
      // out of sight ahead, or a little to one side of it
      for (const turn of [0.25, 0.6, -0.4, 1, -0.9]) {
        const c = cosine(turn * side), e = sine(turn * side);
        const x = p.x + (ux * c - uy * e) * 860, y = p.y + (uy * c + ux * e) * 860;
        if (zoneAt(x, y) !== z || campAt(x, y) >= 0 || !openLand(x, y)) continue;
        const luck = roll(s);
        const calm = list.filter((h) => !kinds[h.beast].mind.hunts), wild = list.filter((h) => kinds[h.beast].mind.hunts);
        const some = luck < 0.3 && wild.length ? wild : calm.length ? calm : wild;
        const h = some[Math.floor(roll(s) * some.length)];
        const n = luck > 0.85 ? 1 : Math.min(h.n[1], 1 + Math.floor(roll(s) * 3));
        for (let i = 0; i < n; i++) {
          const [ax, ay] = [x + (i % 2) * 70, y + (i >> 1) * 70];
          const b = openLand(ax, ay) ? spawn(h.beast, ax, ay, 'pass', i, {}) : spawn(h.beast, x, y, 'pass', i, {});
          if (luck > 0.85) (b.hp = Math.round(b.most * 0.42)), (b.speed = 0.5);
          // across the way
          (b.gx = p.x + ux * 420 - uy * side * -260 + i * 40), (b.gy = p.y + uy * 420 + ux * side * -260);
        }
        p.alone = 0;
        break;
      }
    }
  };
  const raids = () => {
    const t = s.time % theme.day;
    if (s.raid) {
      s.raid--;
      const left = s.beasts.filter((b) => b.herd === 'raid' && b.act !== 'die').length;
      if (!left || !s.raid) {
        s.raid = 0;
        s.beasts = s.beasts.filter((b) => b.herd !== 'raid' || b.act === 'die');
        tell('raidend', 0, 0, { n: left ? 0 : 1 });
        tallied('raid');
      }
      return;
    }
    if (!s.rules.raids || !s.rules.hostile || s.fight || t !== Math.round(theme.day * 0.74) || s.goal < 8 || roll(s) > 0.3) return;
    const p = s.players[0];
    const z = campAt(p.x, p.y);
    if (z < 0) return;
    const hunters = theme.herds[z].filter((h) => kinds[h.beast].mind.hunts);
    if (!hunters.length) return;
    s.raid = 2700;
    const c = campSpot(z);
    const fence = s.build.fence ?? 0;
    const n = 3 + Math.min(3, s.beaten.length);
    for (let i = 0; i < n; i++) {
      const turn = (i / n) * 6.28 + roll(s);
      const b = spawn(hunters[i % hunters.length].beast, c.x + cosine(turn) * 420, c.y + sine(turn) * 360, 'raid', i, { power: 10 * tierPower(z + 1) * (1 - fence * 0.15) });
      b.hp *= 1 - fence * 0.12;
      b.anger = 1;
      if (solidFor(Math.floor(b.x / TILE), Math.floor(b.y / TILE), false, false)) (b.x = b.px = c.x + cosine(turn) * 120), (b.y = b.py = c.y + sine(turn) * 120);
    }
    tell('raid', c.x, c.y, { n });
  };
  // ---- goals
  const goalNow = () => (s.rules.mode === 'story' ? theme.goals[s.goal] : undefined);
  const goalPart = (g = goalNow(), p = s.players[0]): [number, number] => {
    if (!g) return [0, 1];
    const a = g.aim;
    const since = (k: string) => (s.tally[k] ?? 0) - s.since;
    if (a.kind === 'make') return [p.own.includes(a.item) || s.tally[`make:${a.item}`] ? 1 : 0, 1];
    if (a.kind === 'build') return [Math.min(s.build[a.id] ?? 0, a.level), a.level];
    if (a.kind === 'hunt') return [Math.min(since(`hunt:${a.beast}`), a.n), a.n];
    if (a.kind === 'elder') return [Math.min(s.tally[`elder:${a.beast}`] ?? 0, 1), 1];
    if (a.kind === 'break') return [Math.min(since(`break:${a.beast}:${a.part}`), a.n), a.n];
    if (a.kind === 'gather') return [Math.min(since(`got:${a.item}`), a.n), a.n];
    if (a.kind === 'find') return [a.place === 'camp' ? (s.camps.includes(a.zone) ? 1 : 0) : s.found.some((f) => f.replace(/\d*:/, ':') === `${a.place}:${a.zone}`) ? 1 : 0, 1];
    if (a.kind === 'tame') return [s.tally[a.beast ? `tame:${a.beast}` : 'tame'] ? 1 : 0, 1];
    return [s.beaten.includes(a.boss) ? 1 : 0, 1];
  };
  const goalKey = (g = goalNow()) => (!g ? '' : g.aim.kind === 'hunt' ? `hunt:${g.aim.beast}` : g.aim.kind === 'break' ? `break:${g.aim.beast}:${g.aim.part}` : g.aim.kind === 'gather' ? `got:${g.aim.item}` : '');
  const goals = () => {
    for (let i = 0; i < 4; i++) {
      const g = goalNow();
      if (!g) return;
      const [n, all] = goalPart(g);
      if (n < all) return;
      s.goal++;
      s.since = s.tally[goalKey()] ?? 0;
      for (const p of s.players) for (const id in g.gives) items[id].kind === 'stuff' || items[id].kind === 'food' ? put(p.stash, id, g.gives[id]) : give(p, id, g.gives[id]);
      tell('goal', s.players[0].x, s.players[0].y, { a: g.id, n: s.goal });
    }
  };

  let reach = new Float64Array(64), atX = new Float64Array(64), atY = new Float64Array(64), pushX = new Float64Array(64), pushY = new Float64Array(64);
  const separate = () => {
    // animals don't stand in each other or in somebody
    const list = s.beasts;
    if (reach.length < list.length) (reach = new Float64Array(list.length * 2)), (atX = new Float64Array(list.length * 2)), (atY = new Float64Array(list.length * 2)), (pushX = new Float64Array(list.length * 2)), (pushY = new Float64Array(list.length * 2));
    // most pairs are far apart: that is found with nothing but numbers. -1: nobody bumps into it
    let widest = 0;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      const k = kinds[a.kind];
      reach[i] = a.act === 'die' ? -1 : (k.r > k.long * 0.42 ? k.r : k.long * 0.42) * a.size;
      if (reach[i] > widest) widest = reach[i];
      atX[i] = a.x;
      atY[i] = a.y;
      pushX[i] = pushY[i] = 0;
    }
    for (let i = 0; i < list.length; i++) {
      if (reach[i] < 0) continue;
      const a = list[i];
      const ka = kinds[a.kind];
      const far = Math.min(220, (reach[i] + widest) * 1.35);
      // each pair in every second step
      for (let j = i + 1 + ((s.step + i) & 1); j < list.length; j += 2) {
        const dx = atX[j] - atX[i];
        if (dx > far || dx < -far) continue;
        const dy = atY[j] - atY[i];
        if (dy > far || dy < -far || reach[j] < 0) continue;
        const q = dx * dx + dy * dy;
        if (q >= 220 * 220 || q < 0.01) continue;
        const l = Math.sqrt(q);
        if (l >= (reach[i] + reach[j]) * 1.35) continue;
        const b = list[j];
        const kb = kinds[b.kind];
        // bodies are long: more room along them than across, and some more behind each other, where the picture is flat
        const ux = dx / l;
        const uy = dy / l;
        const r = (Math.max(ka.r, ka.long * 0.42 * Math.abs(ux * a.hx + uy * a.hy)) * a.size + Math.max(kb.r, kb.long * 0.42 * Math.abs(ux * b.hx + uy * b.hy)) * b.size) * (1 + 0.35 * Math.abs(uy));
        if (l >= r) continue;
        const m = Math.min(5, (r - l) * 0.34) / l;
        const w = kb.r / (ka.r + kb.r);
        // the pushes of all its neighbours together are one walk
        if (!a.boss) (pushX[i] -= dx * m * w), (pushY[i] -= dy * m * w);
        if (!b.boss) (pushX[j] += dx * m * (1 - w)), (pushY[j] += dy * m * (1 - w));
      }
      if (Math.abs(pushX[i]) + Math.abs(pushY[i]) > 0.03) walk(a, pushX[i], pushY[i], 8, !!ka.swims, !!ka.flies);
      for (const p of s.players) {
        if (p.act === 'down' || p.mount || p.act === 'roll' || a.owner) continue;
        const dx = p.x - a.x, dy = p.y - a.y;
        const r = ka.r * a.size * 0.8 + 9;
        const q = dx * dx + dy * dy;
        if (q >= r * r || q < 0.01) continue;
        const l = Math.sqrt(q);
        walk(p, (dx / l) * (r - l) * 0.5, (dy / l) * (r - l) * 0.5, 11, can(p, 'swim'), false);
      }
    }
  };
  const stepShot = (q: Shot) => {
    q.px = q.x;
    q.py = q.y;
    q.x += q.vx;
    q.y += q.vy;
    q.left--;
    if (q.lob) {
      if (q.left <= 0) {
        if (q.blast) blast(q.x, q.y, q.blast, q.from, q.power, q.state, q.daze);
        else s.marks.push({ id: s.next++, kind: 'trap', x: q.x, y: q.y, r: q.r, left: 900, whole: 900, from: q.from, power: q.power });
      }
      return;
    }
    if (land.high(Math.floor(q.x / TILE), Math.floor(q.y / TILE))) return void ((q.left = 0), tell('thud', q.x, q.y, { a: q.item }));
    if (q.from >= 0) {
      const p = s.players[q.from];
      const cls = classes[items[q.item]?.cls ?? '']?.harm ?? 'pierce';
      for (const b of s.beasts) {
        if (b.act === 'die' || b.owner - 1 === q.from || q.hits.includes(b.id)) continue;
        const k = kinds[b.kind];
        if (distance(b.x - q.x, b.y - q.y) > k.long * b.size * 0.7 + 30) continue;
        const v = distance(q.vx, q.vy) || 1;
        let part = -1;
        let best = 1e9;
        for (let i = 0; i < k.parts.length; i++) {
          const e = k.parts[i];
          const d = distance(b.x + b.hx * e.at * b.size - q.x, b.y + b.hy * e.at * b.size - q.y) - e.r * b.size;
          if (d < q.r + v * 0.3 && d < best) (best = d), (part = i);
        }
        if (part < 0) continue;
        q.hits.push(b.id);
        strike(p, b, part, { power: q.power, harm: cls, push: 3 + 5 * q.full, stop: q.full >= 1 ? 2 : 0, daze: q.daze, heavy: q.full >= 1, full: q.full, hx: q.vx / v, hy: q.vy / v, shot: true });
        if (q.blast) blast(q.x, q.y, q.blast, q.from, q.power * 0.6, q.state, q.daze);
        if (!q.through) q.left = 0;
        break;
      }
    } else for (const p of s.players) if (p.act !== 'down' && distance(p.x - q.x, p.y - q.y) < q.r + 10) {
      const v = distance(q.vx, q.vy) || 1;
      if (hurtPlayer(p, q.power, { hx: q.vx / v, hy: q.vy / v, push: 8, by: 'spit', kind: q.state || undefined, does: q.state ? { [q.state]: [150, q.power * 0.12] } : undefined })) q.left = 0;
    }
  };
  const stepMark = (m: Mark) => {
    m.left--;
    if (m.kind === 'sack') return;
    if (m.kind === 'trap') {
      if (m.whole - m.left < 15) return;
      for (const b of s.beasts) if (b.act !== 'die' && !b.owner && !kinds[b.kind].flies && distance(b.x - m.x, b.y - m.y) < m.r + kinds[b.kind].r * b.size * 0.6) {
        m.left = 0;
        strike(s.players[m.from], b, 0, { power: m.power, harm: 'pierce', push: 0, stop: 3, daze: 60, heavy: true, hx: b.hx, hy: b.hy, shot: true });
        if (b.hp > 0 && b.act !== 'down') (b.act = 'down'), (b.t = 0), tell('fall', b.x, b.y, { id: b.id });
        return tell('snap', m.x, m.y);
      }
      return;
    }
    // a cloud or a fire on the ground
    if (m.left % 15 === 0) for (const p of s.players) if (p.act !== 'down' && p.act !== 'roll' && distance(p.x - m.x, p.y - m.y) < m.r) {
      const r = gear(p).resist[m.kind] ?? 0;
      if (r < 0.75) addState(p.states, m.kind, 45, Math.max(1, m.power * (1 - r)));
    }
  };

  const nothing: Command = { x: 0, y: 0 };
  const step = (commands: readonly (Command | undefined)[]): Happening[] => {
    events = [];
    if (s.over) return events;
    s.step++;
    s.time++;
    // one way at most every second step: the others wait for their turn
    searches = s.step & 1;
    for (let i = 0; i < s.players.length; i++) stepPlayer(s.players[i], commands[i] ?? nothing);
    if (s.step % 15 === 1 && s.rules.mode !== 'arena') wake(), passers();
    for (const b of s.beasts.slice()) stepBeast(b);
    separate();
    s.beasts = s.beasts.filter((b) => b.act !== 'die' || b.t < 46);
    if (s.shots.length) {
      for (const q of s.shots.slice()) stepShot(q);
      s.shots = s.shots.filter((q) => q.left > 0);
    }
    if (s.marks.length) {
      for (const m of s.marks.slice()) stepMark(m);
      s.marks = s.marks.filter((m) => m.left > 0);
    }
    if (s.drops.length) {
      for (const d of s.drops) {
        d.t++;
        const p = s.players[d.to];
        if (d.t < 24 || !p || p.act === 'down') continue;
        const heavy = items[d.item].kind === 'stuff' || items[d.item].kind === 'food';
        const camp = campAt(p.x, p.y) >= 0;
        if (heavy && !camp && count(p.bag) + d.n > roomOf(p) && !needed(p, d.item)) {
          if (d.t === 24) tell('fullbag', p.x, p.y, { id: p.id, a: d.item });
          continue;
        }
        if (d.t > 34 && distance(p.x - d.x, p.y - d.y) > 700) continue;
        if (camp && heavy) put(p.stash, d.item, d.n);
        else give(p, d.item, d.n);
        tallied(`got:${d.item}`, d.n);
        tell('got', p.x, p.y, { id: p.id, a: d.item, n: d.n });
        d.t = -1;
      }
      s.drops = s.drops.filter((d) => d.t >= 0 && d.t < 5400);
    }
    if (s.fight) {
      s.fight.t++;
      // everybody has run away: it goes back to its place
      const at = lairSpot(theme.bosses[s.fight.boss].zone);
      if (!s.arena && s.players.every((p) => p.act !== 'down' && distance(p.x - at.x, p.y - at.y) > 1050)) endFight(), tell('left', at.x, at.y);
    }
    if (s.arena) {
      s.arena.t++;
      if (!s.fight && !s.over && --s.arena.wait <= 0) {
        const n = s.arena.list[s.arena.at];
        const at = lairSpot(theme.bosses[n].zone);
        s.players.forEach((p, i) => {
          p.x = p.px = at.x + i * 40;
          p.y = p.py = at.y + 210;
          const t = gear(p);
          p.hp = Math.min(t.hp, p.hp + t.hp * (s.arena!.at ? 0.45 : 1));
        });
        startFight(n, at);
      }
    }
    if (s.rules.mode !== 'arena') {
      raids();
      if (s.step % 10 === 5) goals();
    }
    if (s.step % 12 === 1) for (const p of s.players) uncover(p.x, p.y, 1.9);
    if (s.step % 600 === 0) land.forget(s.players.map((p) => ({ x: p.x / TILE, y: p.y / TILE })));
    return events;
  };
  const place = (p: Player, x: number, y: number) => {
    p.x = p.px = x;
    p.y = p.py = y;
  };
  if (s.step === 0 && s.players[0]?.x === 0) {
    const c = campSpot(0);
    s.players.forEach((p, i) => place(p, c.x + 30 + i * 36, c.y + 70));
    if (s.rules.mode === 'free') for (let i = 0; i < theme.plan.zones.length - 1; i++) s.gates.push(i);
  }

  return {
    theme, state: s, land, items, recipes, kinds, classes, step, gear, needed, givesNeeded, reachOf, herdsOf, campAt, campSpot, lairSpot, zoneAt, dark, rain, blowsOf, isGone, freeTile, solidFor, lesson, blowShape, inBlow, canMake, betterOf, roomOf, beastOf, can, hasTool, goalNow, known, uncover, fires, travels, settle, goalPart, spawn, startFight, lairAt, place, playerOf, levelOf, partHit,
    events: () => events,
    /** the prop of a key */
    propOf: (key: number) => { const n = Math.floor(key / 256); const c = land.chunk(n % land.columns, Math.floor(n / land.columns)); return { chunk: c, prop: c.props[key % 256] }; },
  };
};
export type World = ReturnType<typeof createWorld>;
