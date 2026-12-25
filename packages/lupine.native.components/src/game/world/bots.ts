import type { Bag } from './items';
import { betterNeeds, count, has, missing } from './items';
import { TILE } from './land';
import { cosine, distance, roll, sine } from './maths';
import type { World } from './sim';
import type { Beast, Blow, Command, Player } from './types';

// Players that a computer plays: they go for the goals like somebody who follows them, craft what is missing, fight as well
// as their skill allows. They measure how long a game is and what is too hard, and they fill places in a test.

export interface Skill {
  id: string;
  /** steps until it reacts to an announcement; how often it sees one at all */
  react: number;
  sees: number;
  /** hits although something is coming, 0 to 1 */
  greed: number;
  /** steps for reading and choosing whenever something is made; part of the time in which it looks around */
  menu: number;
  idle: number;
  /** pieces of clothes and betterments before the first try of a boss, and more after so many lost fights */
  wear: number;
  patience: number;
  /** classes it likes, the first one most */
  likes: readonly string[];
}
export const SKILLS: { [id: string]: Skill } = {
  new: { id: 'new', react: 13, sees: 0.55, greed: 0.75, menu: 300, idle: 0.55, wear: 1, patience: 2, likes: ['spear', 'axe'] },
  normal: { id: 'normal', react: 9, sees: 0.76, greed: 0.45, menu: 200, idle: 0.36, wear: 2, patience: 2, likes: ['axe', 'spear'] },
  good: { id: 'good', react: 6, sees: 0.92, greed: 0.2, menu: 100, idle: 0.15, wear: 2, patience: 3, likes: ['blades', 'spear'] },
};
/** the whole land as a map for finding ways: once for each world */
const mapOf = (w: World) => {
  const { land } = w;
  const [W, H] = [land.width, land.height];
  const free = new Uint8Array(W * H);
  const props: { [kind: number]: number[] } = {};
  for (let cy = 0; cy < land.rows; cy++) for (let cx = 0; cx < land.columns; cx++) {
    const c = land.chunk(cx, cy);
    for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
      const at = j * 16 + i;
      // 0 no way, 1 free, 2 only by water
      free[(cy * 16 + j) * W + cx * 16 + i] = c.high[at] ? 0 : land.plan.grounds[c.ground[at]].deep ? 2 : c.block[at] && land.plan.props[c.props[c.block[at] - 1].kind].r >= 9 ? 0 : 1;
    }
    c.props.forEach((p, n) => (props[p.kind] ??= []).push((cy * land.columns + cx) * 256 + n, p.x, p.y));
  }
  land.forget([], 0);
  return { W, H, free, props };
};
export interface BotOptions {
  /** stands up again with helpers that it has (and so many that it buys for a fight) */
  ups?: boolean;
  seed?: number;
  /** looks at nothing but fights */
  arena?: boolean;
}
export const createBot = (w: World, id: number, skill: Skill, o: BotOptions = {}) => {
  const { theme, state: s, land } = w;
  const me = () => s.players[id];
  const dice = { dice: (o.seed ?? 1) * 7919 + id };
  const map = o.arena ? null : mapOf(w);
  // ---- where things come from
  const fromProps: { [item: string]: { kind: number; zones: number[] }[] } = {};
  theme.plan.props.forEach((p, kind) => { for (const item in p.gives) (fromProps[item] ??= []).push({ kind, zones: theme.plan.zones.flatMap((z, i) => (z.growths.some((g) => g.id === p.id) ? [i] : [])) }); });
  const fromBeasts: { [item: string]: { beast: string; part: string; n: number }[] } = {};
  for (const b of theme.beasts) {
    for (const item in b.drops) (fromBeasts[item] ??= []).push({ beast: b.id, part: '', n: (b.drops[item][0] + b.drops[item][1]) / 2 });
    for (const p of b.parts) for (const item in p.drops) (fromBeasts[item] ??= []).push({ beast: b.id, part: p.id, n: (p.drops[item][0] + p.drops[item][1]) / 2 });
  }
  const openZones = () => theme.plan.zones.map((_, i) => i).filter((i) => i === 0 || s.gates.includes(i - 1) || s.rules.mode === 'free');

  // ---- ways: a field of distances around every place it goes to
  const fields = new Map<string, Uint16Array>();
  const whole = new WeakSet<Uint16Array>();
  const fieldTo = (tx: number, ty: number, all = false): Uint16Array => {
    const { W, H, free } = map!;
    const swim = w.can(me(), 'swim');
    const key = `${tx},${ty},${swim},${s.gates.length}`;
    let f = fields.get(key);
    const here = Math.floor(me().y / TILE) * W + Math.floor(me().x / TILE);
    if (f && (whole.has(f) || f[here] < 65535)) return f;
    if (fields.size > 5) fields.delete(fields.keys().next().value!);
    f = new Uint16Array(W * H).fill(65535);
    const shut = new Set<number>();
    if (s.rules.mode === 'story') land.gates.forEach((g, i) => { if (!s.gates.includes(i)) for (let a = -7; a <= 7; a++) for (let b = -1; b <= 1; b++) shut.add(g.flat ? (g.y + b) * W + g.x + a : (g.y + a) * W + g.x + b); });
    const start = ty * W + tx;
    let list = [start];
    f[start] = 0;
    // no farther than it needs, unless it wants to know all that can be reached
    let most = 65000;
    if (all) whole.add(f);
    for (let d = 1; list.length && d < most; d++) {
      if (!all && most === 65000 && f[here] < 65535) most = d + 70;
      const next: number[] = [];
      for (const at of list) for (const n of [at - 1, at + 1, at - W, at + W]) if (n >= 0 && n < W * H && f[n] === 65535 && (free[n] === 1 || (swim && free[n] === 2)) && !shut.has(n)) (f[n] = d), next.push(n);
      list = next;
    }
    fields.set(key, f);
    return f;
  };
  /** the direction to there; null: there already */
  const way = (p: Player, x: number, y: number, near = 30): [number, number] | null => {
    const d = distance(x - p.x, y - p.y);
    if (d < near) return null;
    if (!map || d < 60) return [(x - p.x) / d, (y - p.y) / d];
    let [tx, ty] = [Math.floor(x / TILE), Math.floor(y / TILE)];
    const { W, free } = map;
    if (!free[ty * W + tx]) for (let r = 1, done = false; r < 6 && !done; r++) for (let j = -r; j <= r && !done; j++) for (let i = -r; i <= r && !done; i++) if (free[(ty + j) * W + tx + i] === 1) (tx += i), (ty += j), (done = true);
    const f = fieldTo(tx, ty);
    let [cx, cy] = [Math.floor(p.x / TILE), Math.floor(p.y / TILE)];
    if (f[cy * W + cx] === 65535) {
      // stands on a tile without a way: to the next one that has one
      let best = 1e9;
      for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (f[(cy + j) * W + cx + i] < 65535 && Math.abs(i) + Math.abs(j) < best) (best = Math.abs(i) + Math.abs(j)), (cx = Math.floor(p.x / TILE) + i), (cy = Math.floor(p.y / TILE) + j);
      if (best === 1e9) return [(x - p.x) / d, (y - p.y) / d];
      const [ex, ey] = [(cx + 0.5) * TILE - p.x, (cy + 0.5) * TILE - p.y];
      const l = distance(ex, ey) || 1;
      if (l > 8) return [ex / l, ey / l];
    }
    let [gx, gy] = [cx, cy];
    for (let k = 0; k < 9; k++) {
      let [bx, by, best] = [cx, cy, f[cy * W + cx]];
      for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (f[(cy + j) * W + cx + i] < best) [bx, by, best] = [cx + i, cy + j, f[(cy + j) * W + cx + i]];
      if (bx === cx && by === cy) break;
      [cx, cy] = [bx, by];
      // straight there, as long as nothing is between
      const [ex, ey] = [(cx + 0.5) * TILE - p.x, (cy + 0.5) * TILE - p.y];
      const n = Math.ceil(distance(ex, ey) / 12);
      const l = distance(ex, ey) || 1;
      let clear = true;
      for (let i = 1; i <= n && clear; i++) for (const e of [-13, 13]) {
        const at = Math.floor((p.y + (ey * i) / n + (ex / l) * e) / TILE) * W + Math.floor((p.x + (ex * i) / n - (ey / l) * e) / TILE);
        if (f[at] === 65535) clear = false;
      }
      if (clear || k === 0) [gx, gy] = [cx, cy];
      else break;
    }
    const [ex, ey] = [(gx + 0.5) * TILE - p.x, (gy + 0.5) * TILE - p.y];
    const l = distance(ex, ey) || 1;
    return [ex / l, ey / l];
  };

  // ---- fighting
  let seen = { id: 0, at: 0, yes: false };
  let tap = 0;
  let side = 1;
  let rest = 0;
  const dodge = (p: Player, out: Command): boolean => {
    for (const b of s.beasts) {
      if (b.owner || (b.act !== 'wind' && b.act !== 'hit')) continue;
      const w0: Blow | undefined = w.blowsOf(b)[b.blow];
      if (!w0) continue;
      const lasts = w0.shape === 'breath' || w0.shape === 'charge' || w0.shape === 'spit' || w0.shape === 'leap';
      if (b.act === 'hit' && !lasts) continue;
      if (distance(b.x - p.x, b.y - p.y) > w0.reach + 200) continue;
      const mark = b.id * 100000 + (b.act === 'wind' ? s.step - b.t : 0);
      if (b.act === 'wind' && seen.id !== mark) seen = { id: mark, at: s.step, yes: roll(dice) < skill.sees };
      if (!seen.yes || (b.act === 'wind' && b.t < skill.react)) continue;
      const q = w.blowShape(b, w0);
      if (!w.inBlow(q, p.x, p.y, 20)) continue;
      const left = b.act === 'wind' ? w0.wind - b.t : 0;
      let [dx, dy] = [p.x - q.x, p.y - q.y];
      if (q.kind === 'line' || (q.kind === 'cone' && w0.shape === 'breath')) {
        const sideways = dy * q.hx - dx * q.hy >= 0 ? 1 : -1;
        [dx, dy] = [-q.hy * sideways, q.hx * sideways];
      } else if (q.kind === 'disc' && w0.shape === 'bite') {
        // to the side, past its head
        const sideways = dy * q.hx - dx * q.hy >= 0 ? 1 : -1;
        [dx, dy] = [dx - q.hy * sideways * 26 - q.hx * 6, dy + q.hx * sideways * 26 - q.hy * 6];
      }
      const l = distance(dx, dy) || 1;
      out.x = dx / l;
      out.y = dy / l;
      if (left <= 4 && p.act !== 'roll') out.roll = true;
      return true;
    }
    for (const q of s.shots) if (q.from < 0) {
      const [dx, dy] = [p.x - q.x, p.y - q.y];
      const v = distance(q.vx, q.vy) || 1;
      const along = (dx * q.vx + dy * q.vy) / v;
      const off = (dy * q.vx - dx * q.vy) / v;
      if (along < 0 || along > 130 || Math.abs(off) > q.r + 16 || (q.id * 31) % 100 > skill.sees * 100) continue;
      const k = off >= 0 ? 1 : -1;
      (out.x = (-q.vy / v) * k), (out.y = (q.vx / v) * k);
      if (along < 40) out.roll = true;
      return true;
    }
    for (const m of s.marks) if (m.from < 0 && distance(m.x - p.x, m.y - p.y) < m.r + 12) {
      const l = distance(p.x - m.x, p.y - m.y) || 1;
      (out.x = (p.x - m.x) / l), (out.y = (p.y - m.y) / l);
      return true;
    }
    return false;
  };
  /** nothing in the straight way */
  const clear = (ax: number, ay: number, bx: number, by: number, far: number) => {
    const free = w.freeTile(w.can(me(), 'swim'));
    for (let d = 24; d < far - 24; d += 20) if (!free(Math.floor((ax + ((bx - ax) * d) / far) / TILE), Math.floor((ay + ((by - ay) * d) / far) / TILE))) return false;
    return true;
  };
  const fight = (p: Player, b: Beast, part = ''): Command => {
    // something is between them: around it
    const away = distance(b.x - p.x, b.y - p.y);
    if (away > 80 && !w.kinds[b.kind].flies && !clear(p.x, p.y, b.x, b.y, away)) { const c = wander(p, b.x, b.y, 70); if (c) return c; }
    const out: Command = { x: 0, y: 0 };
    const t = w.gear(p);
    const cls = w.classes[t.item.cls!];
    if (p.hp < t.hp * 0.45 && s.step - p.fed > 300) {
      const food = Object.keys(p.bag).filter((f) => w.items[f].eat && p.bag[f] > 0).sort((a, c) => (w.items[c].eat!.heal ?? 0) - (w.items[a].eat!.heal ?? 0))[0];
      if (food) out.do = [['eat', food]];
    }
    if (dodge(p, out)) return out;
    const k = w.kinds[b.kind];
    // which part: the wanted one, or the one that suffers most and is near
    let best = 0;
    let most = -1e9;
    k.parts.forEach((q, i) => {
      const v = (q.id === part && b.part[i] > 0 && (q.at >= 0 || b.act === 'down' || distance(b.x + b.hx * q.at * b.size - p.x, b.y + b.hy * q.at * b.size - p.y) < q.r * b.size + 110) ? 400 : 0) + q.soft[cls.harm] * 70 + (q.hp && b.part[i] > 0 ? 14 : 0) - distance(b.x + b.hx * q.at * b.size - p.x, b.y + b.hy * q.at * b.size - p.y) * 0.5;
      if (v > most) (most = v), (best = i);
    });
    const q = k.parts[best];
    const [gx, gy] = [b.x + b.hx * q.at * b.size - p.x, b.y + b.hy * q.at * b.size - p.y];
    const d = distance(gx, gy) || 1;
    const [ux, uy] = [gx / d, gy / d];
    const far = d - q.r * b.size;
    const safe = b.act === 'rest' || b.act === 'down' || b.act === 'hurt' || b.act === 'go';
    if (cls.moves[0].shot) {
      const shot = cls.moves[0].shot;
      const range = shot.speed * shot.life;
      const like = shot.lob ? range * 0.62 : range * 0.55;
      (out.ax = ux), (out.ay = uy);
      if (p.act === 'hold') {
        out.hit = out.heavy = !(p.t >= cls.charge * (skill.id === 'new' ? 0.6 : 1) && far < range * 0.95 && (!shot.lob || Math.abs(d - range * 0.99) < 70 || p.t > 45));
      } else out.hit = far < range && p.act === 'go' && p.t > 2;
      const go = far < like * 0.7 ? -1 : far > like * 1.2 ? 1 : 0;
      if (s.step % 80 === 0) side = roll(dice) < 0.5 ? -1 : 1;
      out.x = ux * go - uy * side * 0.6;
      out.y = uy * go + ux * side * 0.6;
      return out;
    }
    const reach = cls.moves[0].reach;
    if (far > reach * 0.72) {
      const g = distance(gx, gy) > 260 ? way(p, b.x, b.y, 10) : null;
      (out.x = g ? g[0] : ux), (out.y = g ? g[1] : uy);
      // not straight into something that comes
      if (b.act === 'wind' && b.t >= skill.react && seen.yes && far < reach + 70) (out.x *= -0.6), (out.y *= -0.6);
    } else if (((out.ax = ux), (out.ay = uy), safe) || roll(dice) < skill.greed * 0.2) {
      const calm = b.act === 'down' || (b.act === 'rest' && w.blowsOf(b)[b.blow]?.rest > 24);
      if (p.act === 'hold') out.heavy = p.t < cls.charge;
      else if (calm && p.breath > (cls.wind ?? 0) && skill.id !== 'new' && p.act === 'rest' && p.move >= cls.moves.length - 1) out.heavy = true;
      else out.hit = ++tap % 3 === 0;
      if (p.act === 'rest' && tap % 3 && !out.hit) out.hit = false;
      // stays near it
      if (p.act === 'go' && far > reach * 0.5) (out.x = ux * 0.4), (out.y = uy * 0.4);
    } else if (p.act === 'go') (out.x = -ux * 0.5), (out.y = -uy * 0.5);
    return out;
  };
  /** the kind that it is making friends with */
  let friend = '';
  /** the animal that wants something from it */
  const threat = (p: Player): Beast | undefined => {
    let best: Beast | undefined;
    let near = 380;
    for (const b of s.beasts) {
      if (b.owner || b.act === 'die' || (b.kind === friend && b.anger < 0.7) || (b.want !== 'fight' && b.want !== 'hunt') || b.foe !== -1 - id) continue;
      const d = distance(b.x - p.x, b.y - p.y);
      if (d < near) (near = d), (best = b);
    }
    return best;
  };

  // ---- what to do next
  let lost: { [boss: number]: number } = {};
  let fights = 0;
  let quarry = { spot: '', id: 0, away: 0 };
  /** the animal it looks at from the same place, since when; and those it leaves alone until a step */
  let stare = { id: 0, hp: 0, x: 0, y: 0, at: 0 };
  const avoid: { [id: number]: number } = {};
  let wait = 0;
  let last = { x: 0, y: 0, n: 0, away: 0, dx: 0, dy: 0 };
  const orders: (string | number)[][] = [];
  const say = (...a: (string | number)[]) => { orders.push(a); wait = skill.menu; };
  const wander = (p: Player, x: number, y: number, near = 30): Command | null => {
    const g = way(p, x, y, near);
    if (!g) return null;
    // stuck behind something small: a few steps to the side
    if (s.step % 30 === 0) {
      if (distance(p.x - last.x, p.y - last.y) < 24 && p.act === 'go') (last.away = 16), (last.dx = -g[1] + (roll(dice) - 0.5)), (last.dy = g[0] + (roll(dice) - 0.5)), last.n++ % 2 && ((last.dx *= -1), (last.dy *= -1));
      (last.x = p.x), (last.y = p.y);
    }
    if (last.away > 0) return last.away--, { x: last.dx, y: last.dy };
    return { x: g[0], y: g[1] };
  };
  const nearestCamp = (p: Player) => s.camps.map((z) => w.campSpot(z)).sort((a, b) => distance(a.x - p.x, a.y - p.y) - distance(b.x - p.x, b.y - p.y))[0];
  const goHome = (p: Player): Command | null => (w.campAt(p.x, p.y) >= 0 ? null : wander(p, nearestCamp(p).x, nearestCamp(p).y + 60, 100));
  /** goes to an animal of this kind; the fight itself starts when it is near */
  const hunt = (p: Player, beast: string, part = '', tame = false, elder = false): Command => {
    let b = s.beasts.filter((q) => q.kind === beast && !!q.elder === elder && !q.owner && !q.boss && q.act !== 'die' && !(s.step < (avoid[q.id] ?? 0)) && (!part || q.part[w.kinds[beast].parts.findIndex((e) => e.id === part)] > 0)).sort((a, c) => distance(a.x - p.x, a.y - p.y) - distance(c.x - p.x, c.y - p.y))[0];
    if (b && b.size < 0.75 && !part) b = s.beasts.find((q) => q.kind === beast && !!q.elder === elder && !q.owner && !q.boss && q.act !== 'die' && q.size >= 0.75) ?? b;
    if (b) {
      const d = distance(b.x - p.x, b.y - p.y);
      if (tame) {
        if (w.reachOf(p)?.k === 'feed') return { x: 0, y: 0, act: true };
        return wander(p, b.x, b.y, w.kinds[beast].r + 34) ?? { x: 0, y: 0 };
      }
      // it stands where one can't get to: another one, or later
      if (stare.id !== b.id || b.hp !== stare.hp || distance(p.x - stare.x, p.y - stare.y) > 40) stare = { id: b.id, hp: b.hp, x: p.x, y: p.y, at: s.step };
      else if (s.step - stare.at > 420) (avoid[b.id] = s.step + 2700), (stare.id = 0);
      if (d < 330) return fight(p, b, part);
      return wander(p, b.x, b.y, 200) ?? { x: 0, y: 0 };
    }
    // to one of its places; those that are empty for now are left out
    const zones = openZones();
    const spots = zones.flatMap((z) => w.herdsOf(z)).filter((h) => h.beast === beast && h.elder === elder && (!h.night || w.dark() > 0.4) && !(s.herds[h.id] && s.step < s.herds[h.id].back && popcount(s.herds[h.id].dead) >= h.n));
    if (!spots.length) {
      // all of them are gone for today: a night's sleep
      const c = goHome(p);
      if (c) return c;
      say('sleep');
      return { x: 0, y: 0 };
    }
    const here = spots.find((h) => h.id === quarry.spot) ?? spots.sort((a, c) => distance(a.x - p.x, a.y - p.y) - distance(c.x - p.x, c.y - p.y))[0];
    quarry.spot = here.id;
    if (s.step < quarry.away) { const g = goHome(p); if (g) return g; }
    const c = wander(p, here.x, here.y, 90);
    if (c) return c;
    // nobody here: they have gone somewhere else
    quarry.id++;
    const next = spots.filter((h) => h.id !== here.id);
    quarry.spot = next.length ? next[Math.floor(roll(dice) * next.length)].id : '';
    if (!next.length) quarry.away = s.step + 700;
    return { x: 1, y: 0 };
  };
  const popcount = (n: number) => { let c = 0; for (; n; n &= n - 1) c++; return c; };
  const pick = (p: Player, kind: number, zones: number[]): Command => {
    // the nearest one of the land that is still there
    let best = -1;
    let near = 1e12;
    const list = map!.props[kind] ?? [];
    for (let i = 0; i < list.length; i += 3) {
      const [x, y] = [list[i + 1], list[i + 2]];
      const d = distance(x - p.x, y - p.y);
      if (d >= near || !known.has(Math.floor(y / 512) * 4096 + Math.floor(x / 512)) || w.isGone(list[i]) || !zones.includes(w.zoneAt(x, y)) || skip.has(list[i])) continue;
      if (fieldHere(p)[Math.floor(y / TILE) * map!.W + Math.floor(x / TILE)] === 65535 && theme.plan.props[kind].r < 9) continue;
      (near = d), (best = i);
    }
    if (best < 0) return explore(p, zones);
    const [x, y] = [list[best + 1], list[best + 2]];
    const c = wander(p, x, y, theme.plan.props[kind].r + 26);
    if (list[best] !== target.key) target = { key: list[best], since: s.step };
    if (s.step - target.since > 2400) skip.add(list[best]);
    if (c) return c;
    if (count(p.bag) >= w.roomOf(p) && !w.givesNeeded(p, kind)) return goHome(p) ?? { x: 0, y: 0 };
    return { x: 0, y: 0, act: p.act === 'go' && s.step % 8 === 0 };
  };
  /** it only knows what it has seen */
  const known = new Set<number>();
  const look = (p: Player) => {
    for (let j = -430; j <= 430; j += 430) for (let i = -330; i <= 330; i += 330) known.add(Math.floor((p.y + j) / 512) * 4096 + Math.floor((p.x + i) / 512));
  };
  let trail = { x: 0, y: 0, until: 0 };
  /** somewhere along the roads of a zone, to see new land */
  const explore = (p: Player, zones: number[]): Command => {
    const here = w.zoneAt(p.x, p.y);
    if (s.step > trail.until || distance(trail.x - p.x, trail.y - p.y) < 90) {
      const zone = zones.includes(here) ? here : zones[zones.length - 1];
      const [zx, zy] = theme.plan.zones[zone].at;
      const Z = theme.plan.zone;
      const list = land.roads.filter((r) => Math.floor(r.ax / Z) === zx && Math.floor(r.ay / Z) === zy);
      const fresh = list.filter((r) => !known.has(Math.floor((r.ay * TILE) / 512) * 4096 + Math.floor((r.ax * TILE) / 512)));
      const from = (fresh.length ? fresh : list).sort((a, b) => distance(a.ax * TILE - p.x, a.ay * TILE - p.y) - distance(b.ax * TILE - p.x, b.ay * TILE - p.y));
      const r = fresh.length ? from[Math.floor(roll(dice) * Math.min(5, from.length))] : from[Math.floor(roll(dice) * from.length)];
      trail = { x: (r.ax + 0.5) * TILE, y: (r.ay + 0.5) * TILE, until: s.step + 1500 };
    }
    return wander(p, trail.x, trail.y, 90) ?? { x: 0, y: 0 };
  };
  const skip = new Set<number>();
  let target = { key: -1, since: 0 };
  let around: { step: number; f: Uint16Array } = { step: -1, f: new Uint16Array(0) };
  const fieldHere = (p: Player) => {
    if (around.step < 0 || s.step - around.step > 1500) around = { step: s.step, f: fieldTo(Math.floor(p.x / TILE), Math.floor(p.y / TILE), true) };
    return around.f;
  };
  const obtain = (p: Player, item: string): Command => {
    if (count(p.bag) >= w.roomOf(p) - 1 && !w.needed(p, item)) return goHome(p) ?? { x: 0, y: 0 };
    const zones = openZones();
    const here = w.zoneAt(p.x, p.y);
    const plants = (fromProps[item] ?? []).filter((q) => q.zones.some((z) => zones.includes(z)) && !theme.plan.props[q.kind].blocks);
    if (plants.length) return pick(p, (plants.find((q) => q.zones.includes(here)) ?? plants[0]).kind, zones.filter((z) => plants.some((q) => q.zones.includes(z))));
    const beasts = (fromBeasts[item] ?? []).map((q) => ({ ...q, zone: zones.find((z) => theme.herds[z].some((h) => h.beast === q.beast && (!h.night || w.dark() > 0.5))) ?? -1, tier: w.kinds[q.beast].tier })).filter((q) => q.zone >= 0);
    beasts.sort((a, b) => b.n - b.tier * 0.2 - (a.n - a.tier * 0.2));
    if (beasts.length) return hunt(p, beasts[0].beast, beasts[0].part);
    return goHome(p) ?? { x: 0, y: 0 };
  };
  const can = (item: string, zones: number[]): boolean => (fromProps[item] ?? []).some((q) => q.zones.some((z) => zones.includes(z)) && !theme.plan.props[q.kind].blocks) || (fromBeasts[item] ?? []).some((q) => zones.some((z) => theme.herds[z].some((h) => h.beast === q.beast && !h.night)));
  const possible = (needs: Bag, p: Player) => Object.keys(missing(needs, p.stash, p.bag)).every((i) => can(i, openZones()));
  /** makes, builds or betters something, or gets what is missing for it */
  const work = (p: Player, needs: Bag, order: (string | number)[]): Command => {
    if (has(needs, p.stash, p.bag)) {
      const c = goHome(p);
      if (c) return c;
      say(...order);
      return { x: 0, y: 0 };
    }
    return obtain(p, Object.keys(missing(needs, p.stash, p.bag))[0]);
  };
  const make = (p: Player, item: string): Command => {
    const r = w.recipes[item];
    const l = s.build[r.at] ?? 0;
    if (l < r.level) return work(p, theme.buildings.find((b) => b.id === r.at)!.levels[l], ['build', r.at]);
    return work(p, r.needs, ['make', item]);
  };
  /** what it would like to have for a fight, the most important first */
  const kit = (p: Player, zone: number): { item: string; better: boolean }[] => {
    const tier = zone + 1;
    const out: { item: string; better: boolean }[] = [];
    const level = (at: string) => s.build[at] ?? 0;
    const ok = (id: string) => { const r = w.recipes[id]; return !!r && r.level <= Math.max(level(r.at), tier) && possible(r.needs, p); };
    const weapons = theme.items.filter((i) => i.kind === 'weapon' && i.tier <= tier && skill.likes.includes(i.cls!) && (p.own.includes(i.id) || ok(i.id))).sort((a, b) => b.power! - a.power! || skill.likes.indexOf(a.cls!) - skill.likes.indexOf(b.cls!));
    if (weapons[0] && !p.own.includes(weapons[0].id)) out.push({ item: weapons[0].id, better: false });
    const wears = theme.slots.flatMap((slot) => {
      const best = theme.items.filter((i) => i.slot === slot && i.tier <= tier && (p.own.includes(i.id) || ok(i.id))).sort((a, b) => b.guard! - a.guard!)[0];
      return best && !p.own.includes(best.id) ? [best] : [];
    }).sort((a, b) => b.guard! - a.guard!);
    out.push(...wears.map((i) => ({ item: i.id, better: false })));
    if (weapons[0]) for (const l of [2, 3]) if ((p.level[weapons[0].id] ?? 1) < l) { out.push({ item: weapons[0].id, better: true }); break; }
    for (const slot of theme.slots) if (p.wear[slot] && w.recipes[p.wear[slot]] && (p.level[p.wear[slot]] ?? 1) < 3) out.push({ item: p.wear[slot], better: true });
    return out.filter((q) => !q.better || possible(betterNeeds(w.recipes[q.item], (p.level[q.item] ?? 1) + 1), p));
  };
  let wants = { boss: -1, left: 0 };
  const boss = (p: Player, n: number): Command => {
    const zone = theme.bosses[n].zone;
    if (wants.boss !== n) wants = { boss: n, left: skill.wear };
    if (wants.left > 0) {
      const list = kit(p, zone);
      if (!list.length) wants.left = 0;
      else {
        const q = list[0];
        const done = () => { wants.left--; };
        if (!q.better) {
          const before = p.own.length;
          const c = make(p, q.item);
          if (orders.some((e) => e[0] === 'make')) done();
          return before === p.own.length ? c : { x: 0, y: 0 };
        }
        const c = work(p, betterNeeds(w.recipes[q.item], (p.level[q.item] ?? 1) + 1), ['better', q.item]);
        if (orders.length) done();
        return c;
      }
    }
    // the best dish that can be cooked out of what is there
    if (!p.food) {
      const dish = theme.items.filter((i) => i.eat?.steps && ((p.stash[i.id] ?? 0) + (p.bag[i.id] ?? 0) > 0 || w.canMake(p, i.id))).sort((a, b) => (b.eat!.hp ?? 0) + (b.eat!.power ?? 0) * 300 + (b.eat!.guard ?? 0) * 2 - (a.eat!.hp ?? 0) - (a.eat!.power ?? 0) * 300 - (a.eat!.guard ?? 0) * 2)[0];
      if (dish) {
        const c = goHome(p);
        if (c) return c;
        if (!((p.stash[dish.id] ?? 0) + (p.bag[dish.id] ?? 0))) say('make', dish.id);
        orders.push(['eat', dish.id]);
        return { x: 0, y: 0 };
      }
    }
    const at = w.lairSpot(zone);
    return wander(p, at.x, at.y + 60, 60) ?? { x: 0, y: 0, act: s.step % 6 === 0 };
  };
  const follow = (p: Player): Command => {
    friend = '';
    const g = w.goalNow();
    if (!g) return goHome(p) ?? { x: 0, y: 0 };
    const a = g.aim;
    if (a.kind === 'make') return make(p, a.item);
    if (a.kind === 'build') return work(p, theme.buildings.find((b) => b.id === a.id)!.levels[s.build[a.id] ?? 0], ['build', a.id]);
    if (a.kind === 'gather') return obtain(p, a.item);
    if (a.kind === 'hunt') return hunt(p, a.beast);
    if (a.kind === 'elder') return hunt(p, a.beast, '', false, true);
    if (a.kind === 'break') return hunt(p, a.beast, a.part);
    if (a.kind === 'find') {
      const q = land.places.filter((v) => v.kind === a.place && v.zone === a.zone).sort((u, v) => distance(u.x * TILE - p.x, u.y * TILE - p.y) - distance(v.x * TILE - p.x, v.y * TILE - p.y))[0];
      return wander(p, (q.x + 0.5) * TILE, (q.y + 0.5) * TILE, 60) ?? { x: 0, y: 0, act: s.step % 6 === 0 };
    }
    if (a.kind === 'beat') return boss(p, a.boss);
    const beast = a.beast ?? theme.beasts.find((b) => b.ride && b.likes && openZones().some((z) => theme.herds[z].some((h) => h.beast === b.id)) && can(b.likes, openZones()))!.id;
    const food = w.kinds[beast].likes!;
    friend = beast;
    return (p.bag[food] ?? 0) + (p.stash[food] ?? 0) < 3 ? obtain(p, food) : hunt(p, beast, '', true);
  };
  const think = (): Command => {
    const p = me();
    if (s.step % 20 === 1) look(p);
    if (p.act === 'down') {
      if (p.t < 50 || p.t % 20) return { x: 0, y: 0 };
      if (!s.fight) return { x: 0, y: 0, do: [['giveup']] };
      const up = theme.items.find((i) => i.help?.up)?.id;
      const b = w.beastOf(s.fight.beast);
      if (o.ups && up && (p.stash[up] ?? 0) > 0 && p.ups < 3 && b && b.hp < b.most * 0.5) return { x: 0, y: 0, do: [['up']] };
      const n = s.fight.boss;
      lost[n] = (lost[n] ?? 0) + 1;
      fights++;
      p.held = 0;
      // now and then it goes and gets something better, otherwise at once again
      if (s.arena) return { x: 0, y: 0, do: [['giveup']] };
      if (lost[n] % skill.patience === 0) return (wants = { boss: n, left: 2 }), { x: 0, y: 0, do: [['giveup']] };
      return { x: 0, y: 0, do: [['again']] };
    }
    if (p.mount) return { x: 0, y: 0, act: true };
    if (s.fight) {
      const helper = s.beasts.filter((b) => b.herd === 'help' && b.act !== 'die' && distance(b.x - p.x, b.y - p.y) < 130)[0];
      const b = helper ?? w.beastOf(s.fight.beast);
      if (b) return b.act === 'hurt' && b.t < 0 ? { x: 0, y: 0 } : fight(p, b);
    }
    const t = threat(p);
    if (t && w.campAt(p.x, p.y) < 0) {
      // badly hurt and not good at it: away
      return fight(p, t);
    }
    if (s.raid) { const b = s.beasts.find((q) => q.herd === 'raid' && q.act !== 'die'); if (b) return fight(p, b); }
    // in an arena there is nothing else to do
    if (!map) return { x: 0, y: 0 };
    if (wait > 0) return wait--, wait === 0 && orders.length ? { x: 0, y: 0, do: orders.splice(0) } : { x: 0, y: 0 };
    if (orders.length) return { x: 0, y: 0, do: orders.splice(0) };
    // people look around, read, take a picture
    if (rest > 0) return rest--, { x: 0, y: 0 };
    if (skill.idle && s.step % 90 === 0 && roll(dice) < skill.idle) rest = 60 + Math.floor(roll(dice) * 60);
    if (p.hp < w.gear(p).hp * 0.4) {
      const food = Object.keys(p.bag).find((f) => w.items[f].eat && !w.items[f].eat!.steps);
      if (food && s.step - p.fed > 300) return { x: 0, y: 0, do: [['eat', food]] };
      const c = goHome(p);
      if (c) return c;
      if (p.hp < w.gear(p).hp * 0.9) return { x: 0, y: 0 };
    }
    // keeps the best weapon of those it likes in its hand
    if (s.step % 60 === 0) {
      const best = p.own.filter((i) => w.items[i].kind === 'weapon' && skill.likes.includes(w.items[i].cls!)).sort((a, b) => w.items[b].power! * (1 + 0.16 * (p.level[b] ?? 1)) - w.items[a].power! * (1 + 0.16 * (p.level[a] ?? 1)))[0];
      if (best && p.belt[p.hand] !== best) return { x: 0, y: 0, do: [['belt', best, p.hand]] };
    }
    return follow(p);
  };
  return { think, lost, fights: () => fights, turn: (a: number) => [cosine(a), sine(a)] };
};
