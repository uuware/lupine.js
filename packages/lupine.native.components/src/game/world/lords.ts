import type { Land } from './land';
import { TILE } from './land';
import { distance, roll, spot } from './maths';
import type { Beast, BeastKind, Happening, LordState, Player, Theme, WorldState } from './types';

// The lord of a region: one that is too strong for whoever meets it first. It goes its round between a few places, so one learns where
// it will be; it sees, comes after one, gets out of breath, and can be shaken off in many ways. It is always somewhere, also while
// nobody is near: then only its place on the round is known.

/** what the rules lend it */
export interface Hands {
  s: WorldState;
  theme: Theme;
  land: Land;
  kinds: { [id: string]: BeastKind };
  tell: (k: string, x: number, y: number, more?: Partial<Happening>) => void;
  openLand: (x: number, y: number) => boolean;
  spawn: (kind: string, x: number, y: number, herd: string, n: number, o: { hp?: number; power?: number; size?: number }) => Beast;
  beastOf: (id: number) => Beast | undefined;
  campAt: (x: number, y: number) => number;
  zoneAt: (x: number, y: number) => number;
  /** goes there; true: it is there */
  goTo: (b: Beast, k: BeastKind, x: number, y: number, v: number) => boolean;
  turnTo: (b: Beast, x: number, y: number, much: number) => void;
  /** something lies on the ground: it comes to whoever is near */
  drop: (item: string, n: number, x: number, y: number, to: Player) => void;
}
/** it becomes a real animal at this distance, and is only a place on its round again at that one */
const NEAR = 1300;
const FAR = 1900;
/** nobody sees it come out of nothing */
const HIDDEN = 780;
/** steps: how long it looks for somebody who is gone, stays at a place of its round, eats, fights with others */
const SEEK = 110;
const STAY = 240;
const MEAL = 170;
const BRAWL = 210;
/** how near one is found although one hides */
const NOSE = 74;
/** steps after a fight with a boss, after standing up again and in a new region in which it leaves everybody alone */
export const PEACE = { boss: 300, up: 900, arrival: 1800 };
/** steps that one stands still in the green until one can't be seen any more */
export const LOW = 11;

export const createLords = (h: Hands) => {
  const { s, theme, land, kinds, tell } = h;
  const list = theme.lords ?? [];
  const of = (zone: number) => list.find((l) => l.zone === zone);
  const rounds = new Map<number, { x: number; y: number }[]>();
  /** the places it goes to, one after the other, around the middle of its region */
  const roundOf = (zone: number): { x: number; y: number }[] => {
    let r = rounds.get(zone);
    if (r) return r;
    const all = land.places.filter((p) => p.zone === zone && p.kind !== 'camp' && p.kind !== 'lair').map((p) => ({ x: (p.x + 0.5) * TILE, y: (p.y + 0.5) * TILE }));
    const camp = land.places.find((p) => p.zone === zone && p.kind === 'camp');
    const wide = all.filter((p) => !camp || distance(p.x - camp.x * TILE, p.y - camp.y * TILE) > 1100);
    const from = wide.length >= 4 ? wide : all;
    r = [];
    // far from each other, the first by chance
    let next = from[Math.floor(spot(s.seed + 911, zone, 3) * from.length)];
    while (next && r.length < 4) {
      r.push(next);
      next = from.filter((p) => !r!.includes(p)).sort((a, b) => Math.min(...r!.map((q) => distance(q.x - b.x, q.y - b.y))) - Math.min(...r!.map((q) => distance(q.x - a.x, q.y - a.y))))[0];
    }
    const mx = r.reduce((n, p) => n + p.x, 0) / r.length, my = r.reduce((n, p) => n + p.y, 0) / r.length;
    // around the middle, in the order of a clock (without angles: they aren't the same on every device)
    const half = (p: { x: number; y: number }) => (p.y >= my ? 0 : 1);
    r.sort((a, b) => half(a) - half(b) || (a.x - mx) * (b.y - my) * -1 + (b.x - mx) * (a.y - my));
    rounds.set(zone, r);
    return r;
  };
  const stateOf = (zone: number): LordState | undefined => {
    if (!of(zone) || s.rules.mode === 'arena') return undefined;
    const all = (s.lords ??= {});
    if (!all[zone]) {
      const r = roundOf(zone);
      if (!r.length) return undefined;
      all[zone] = { x: r[0].x, y: r[0].y, at: 1 % r.length, wait: 0, beast: 0, hurt: 1, known: 0, beaten: 0, mood: 'walk', t: 0, lx: 0, ly: 0, met: 0, calm: 0 };
    }
    return all[zone];
  };
  const shift = (l: LordState, mood: LordState['mood']) => ((l.mood = mood), (l.t = 0));
  /** can it be seen from there? Whoever sits still in the green, is in a camp or lies on the ground can't. */
  const hides = (p: Player, d: number) => p.act === 'down' || p.dead > 0 || h.campAt(p.x, p.y) >= 0 || ((p.low ?? 0) >= LOW && d > NOSE);

  /** its walk while nobody is near, and when it becomes a real one */
  const wake = () => {
    if (s.rules.mode === 'arena') return;
    for (const q of list) {
      const near = s.players.filter((p) => h.zoneAt(p.x, p.y) === q.zone);
      const l = stateOf(q.zone);
      if (!l || l.beaten) continue;
      const b = l.beast ? h.beastOf(l.beast) : undefined;
      if (b) {
        (l.x = b.x), (l.y = b.y);
        l.hurt = Math.max(0.05, b.hp / b.most);
        if (b.act !== 'die' && s.players.every((p) => distance(p.x - b.x, p.y - b.y) > FAR)) (s.beasts = s.beasts.filter((o) => o !== b)), (l.beast = 0), shift(l, 'walk');
        continue;
      }
      l.beast = 0;
      // hurt ones get well again, but not within a day
      l.hurt = Math.min(1, l.hurt + 15 / (theme.day * 1.5));
      const k = kinds[q.beast];
      const to = roundOf(q.zone)[l.at];
      if (l.wait > 0) l.wait -= 15;
      else {
        const d = distance(to.x - l.x, to.y - l.y), v = k.walk * 15;
        if (d <= v) (l.x = to.x), (l.y = to.y), (l.at = (l.at + 1) % roundOf(q.zone).length), (l.wait = STAY);
        else (l.x += ((to.x - l.x) / d) * v), (l.y += ((to.y - l.y) / d) * v);
      }
      const d = Math.min(...near.map((p) => distance(p.x - l.x, p.y - l.y)), 1e9);
      if (d > NEAR || d < HIDDEN || s.fight || s.step < l.calm) continue;
      // on open land, not in a rock that lies on its way
      for (const [i, j] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [6, 2], [-6, -2], [2, 6], [-2, -6]]) {
        const x = l.x + i * TILE, y = l.y + j * TILE;
        if (!h.openLand(x, y)) continue;
        appear(q, l, x, y);
        break;
      }
    }
  };
  const appear = (q: NonNullable<Theme['lords']>[number], l: LordState, x: number, y: number) => {
    const b = h.spawn(q.beast, x, y, 'lord', q.zone, { hp: q.hp, power: q.power, size: q.size });
    b.hp = Math.max(1, Math.round(b.most * l.hurt));
    l.beast = b.id;
    shift(l, 'walk');
    return b;
  };
  /** it has lost whoever it was after: it goes to where he was last, and looks around there */
  const lose = (b: Beast, l: LordState, why: string) => {
    shift(l, 'seek');
    b.foe = 0;
    b.anger = 0;
    tell('lost', b.x, b.y, { id: b.id, a: why });
  };

  /** What it does in this step. True: it is after somebody, the rules let it strike and run as every animal. */
  const mind = (b: Beast, k: BeastKind): boolean => {
    const q = of(b.n);
    const l = stateOf(b.n);
    if (!q || !l) return false;
    l.t++;
    b.want = 'wander';
    // who is there
    let p: Player | undefined, pd = 1e9;
    for (const o of s.players) { const d = distance(o.x - b.x, o.y - b.y); if (d < pd && !hides(o, d)) (pd = d), (p = o); }
    const foe = b.foe < 0 ? s.players[-1 - b.foe] : undefined;
    // whoever hits it has no peace
    if (b.anger > 0.5 && b.foe < 0 && (l.mood === 'walk' || l.mood === 'seek' || l.mood === 'eat')) (l.calm = 0), (l.gentle = 0), shift(l, 'walk');
    const quiet = s.step < l.calm || !!s.fight || !!s.raid;
    if (quiet && l.mood === 'walk') b.foe = 0;
    // what it likes lies somewhere: nothing is as good as that
    if (l.mood !== 'eat' && l.mood !== 'brawl') {
      const bait = s.marks.find((m) => m.kind === 'bait' && distance(m.x - b.x, m.y - b.y) < 560);
      if (bait) (l.lx = bait.x), (l.ly = bait.y), shift(l, 'eat'), (b.foe = 0), tell('bait', b.x, b.y, { id: b.id });
    }
    switch (l.mood) {
      case 'eat': {
        const there = distance(l.lx - b.x, l.ly - b.y) < k.long * 0.5 * b.size + 20;
        if (!there && l.t < 260) return void h.goTo(b, k, l.lx, l.ly, q.run * 0.9), false;
        if (there && l.t < 1000) (l.t = 1000), (b.speed = 0);
        b.want = 'eat';
        b.speed = 0;
        if (l.t < 1000 + MEAL) return false;
        s.marks = s.marks.filter((m) => m.kind !== 'bait' || distance(m.x - l.lx, m.y - l.ly) > 40);
        l.calm = Math.max(l.calm, s.step + 200);
        shift(l, 'walk');
        return false;
      }
      case 'come':
        // it has heard something and comes to look
        if (!foe || l.t > 420) return shift(l, 'walk'), false;
        if (distance(foe.x - b.x, foe.y - b.y) > 330) return void h.goTo(b, k, foe.x, foe.y, q.run), false;
        shift(l, 'walk');
        return false;
      case 'walk': {
        if (p && !quiet) {
          // ahead it sees far, behind it hardly at all; whoever crawls through the green is seen late
          const front = ((p.x - b.x) * b.hx + (p.y - b.y) * b.hy) / (pd || 1);
          const eyes = q.sees * (front > 0.3 ? 1 : front > -0.3 ? 0.7 : 0.42) * ((p.low ?? 0) > 0 ? 0.6 : 1);
          if (pd < eyes || b.foe < 0) {
            b.foe = -1 - p.id;
            b.anger = 0;
            l.met++;
            l.known = 1;
            // it lifts its head and roars: that is the time one has
            (b.act = 'hurt'), (b.t = -34);
            (b.hx = (p.x - b.x) / (pd || 1)), (b.hy = (p.y - b.y) / (pd || 1));
            shift(l, 'chase');
            tell('spotted', b.x, b.y, { id: b.id, n: b.n, a: b.kind });
            return false;
          }
        }
        if (pd < 1000) l.known = 1;
        const to = roundOf(q.zone)[l.at];
        // a place that it can't get to: the next one
        l.stuck = b.v < k.walk * 0.4 && !l.wait ? (l.stuck ?? 0) + 1 : 0;
        if (l.stuck > 160) (l.stuck = 0), (l.at = (l.at + 1) % roundOf(q.zone).length);
        if (l.wait > 0) return l.wait--, (b.speed = 0), (b.want = 'eat'), false;
        if (h.goTo(b, k, to.x, to.y, k.walk) || distance(to.x - b.x, to.y - b.y) < 90) (l.at = (l.at + 1) % roundOf(q.zone).length), (l.wait = STAY);
        return false;
      }
      case 'seek': {
        // somebody shows himself again
        if (p && !quiet && pd < q.sees * 0.6 && l.t > 24) return shift(l, 'chase'), (b.foe = -1 - p.id), tell('spotted', b.x, b.y, { id: b.id, n: b.n, a: b.kind }), false;
        if (l.t < SEEK && distance(l.lx - b.x, l.ly - b.y) > 60) return void h.goTo(b, k, l.lx, l.ly, k.walk * 1.4), false;
        b.speed = 0;
        b.want = 'watch';
        if (l.t < SEEK * 2) return false;
        shift(l, 'walk');
        l.calm = s.step + (l.gentle ? 900 : 150);
        l.gentle = 0;
        tell('gaveup', b.x, b.y, { id: b.id, n: b.n });
        // whoever got rid of it finds something of it
        if (q.sheds && (l.shed ?? 0) < 3) {
          l.shed = (l.shed ?? 0) + 1;
          for (const o of s.players) if (distance(o.x - b.x, o.y - b.y) < 1200) h.drop(q.sheds, 1, b.x, b.y, o);
        }
        return false;
      }
      case 'breath':
        b.speed = 0;
        b.want = 'watch';
        if (foe) h.turnTo(b, (foe.x - b.x) / (distance(foe.x - b.x, foe.y - b.y) || 1), (foe.y - b.y) / (distance(foe.x - b.x, foe.y - b.y) || 1), k.turn * 0.4);
        if (l.t < q.breath) return false;
        if (foe && !hides(foe, distance(foe.x - b.x, foe.y - b.y)) && distance(foe.x - b.x, foe.y - b.y) < q.sees * 1.5) return shift(l, 'chase'), false;
        return lose(b, l, 'far'), false;
      case 'brawl': {
        const o = h.beastOf(b.foe);
        if (l.t > BRAWL || !o || o.act === 'die') return (l.calm = s.step + 120), (b.foe = 0), shift(l, 'walk'), false;
        b.want = 'fight';
        return true;
      }
      default: {
        if (!foe || quiet) return shift(l, 'walk'), (b.foe = 0), (l.calm = Math.max(l.calm, s.step + 60)), false;
        const d = distance(foe.x - b.x, foe.y - b.y);
        if (foe.act === 'down' || foe.dead > 0) return (l.calm = s.step + PEACE.up), (b.foe = 0), shift(l, 'walk'), false;
        if (hides(foe, d)) return lose(b, l, h.campAt(foe.x, foe.y) >= 0 ? 'camp' : 'green'), false;
        (l.lx = foe.x), (l.ly = foe.y);
        // it can't get to him: the gap is too narrow, the water too deep
        l.stuck = b.stuck > 3 || (b.v < q.run * 0.3 && d > 130) ? (l.stuck ?? 0) + 1 : Math.max(0, (l.stuck ?? 0) - 2);
        if (l.stuck > 105) return (l.stuck = 0), (l.calm = s.step + 240), lose(b, l, 'gap'), false;
        // others that don't let themselves be run over
        if (l.t % 10 === 0) for (const o of s.beasts) {
          if (o === b || o.owner || o.act === 'die' || o.boss || o.herd === 'lord' || distance(o.x - b.x, o.y - b.y) > 150 + kinds[o.kind].r * o.size) continue;
          const m = kinds[o.kind].mind;
          if (m.brave < 0.6 || kinds[o.kind].hp * o.size < 90) continue;
          for (const f of s.beasts) if (f.herd === o.herd && !f.owner && distance(f.x - o.x, f.y - o.y) < 420) (f.foe = b.id), (f.anger = 1), (f.want = 'fight'), (f.think = 40);
          b.foe = o.id;
          shift(l, 'brawl');
          tell('brawl', b.x, b.y, { id: b.id, a: o.kind });
          return false;
        }
        if (l.t > q.chase && b.act === 'go') return shift(l, 'breath'), tell('puffed', b.x, b.y, { id: b.id }), false;
        b.want = 'fight';
        return true;
      }
    }
  };
  /** the first meeting: it comes out of the woods beside him, looks for him, and goes away again whatever he does */
  const enter = (zone: number, p: Player): Beast | undefined => {
    const q = of(zone);
    const l = stateOf(zone);
    if (!q || !l || l.beast || l.beaten || s.fight) return undefined;
    const first = Math.floor(roll(s) * 8);
    for (let i = 0; i < 16; i++) {
      const [c, e] = [[1, 0], [0.7, -0.7], [0, -1], [-0.7, -0.7], [-1, 0], [-0.7, 0.7], [0, 1], [0.7, 0.7]][(first + i) % 8];
      const r = i < 8 ? 620 : 480;
      const x = p.x + c * r, y = p.y + e * r;
      if (h.zoneAt(x, y) !== zone || !h.openLand(x, y)) continue;
      const b = appear(q, l, x, y);
      (b.hx = -c), (b.hy = -e);
      b.foe = -1 - p.id;
      l.known = 1;
      l.gentle = 1;
      l.calm = 0;
      shift(l, 'come');
      return b;
    }
    return undefined;
  };
  const die = (b: Beast) => { const l = stateOf(b.n); if (l) (l.beaten = 1), (l.beast = 0), (l.known = 1); };
  /** nobody is chased for so many steps */
  const calm = (steps: number) => { for (const l of Object.values(s.lords ?? {})) l.calm = Math.max(l.calm, s.step + steps); };
  return { of, stateOf, roundOf, wake, mind, enter, die, calm, hides };
};
export type Lords = ReturnType<typeof createLords>;
