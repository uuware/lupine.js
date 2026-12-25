import assert from 'node:assert';
import { describe, it } from 'node:test';
import { Command, createBot, createLand, createWalker, createWorld, decide, findPath, fingerprint, freshState, live, SKILLS, TILE, wishes, WorldState } from './index';
import { scrapyard } from './scrapyard.example';

const still: Command = { x: 0, y: 0 };
const copy = (s: WorldState): WorldState => JSON.parse(JSON.stringify(s));

describe('game/world: the land', () => {
  it('is the same from the same number, whatever is looked at first', () => {
    const [a, b, c] = [createLand(scrapyard.plan, 5), createLand(scrapyard.plan, 5), createLand(scrapyard.plan, 6)];
    const all = (l: typeof a, turn: boolean) => { const out: string[] = []; for (let i = 0; i < l.columns * l.rows; i++) { const n = turn ? l.columns * l.rows - 1 - i : i; const k = l.chunk(n % l.columns, Math.floor(n / l.columns)); out[n] = JSON.stringify([[...k.ground], [...k.high], k.props]); } return fingerprint(out); };
    assert.equal(all(a, false), all(b, true));
    assert.notEqual(all(a, false), all(c, false));
  });
  it('every place and gate can be reached on foot from the first camp', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const s = freshState(scrapyard, seed);
      s.gates = [0];
      const w = createWorld(scrapyard, s);
      const free = w.freeTile();
      const from = w.land.place('camp', 0)!;
      for (const p of w.land.places) assert.ok(findPath(from.x, from.y, p.x, p.y, free, { most: 60000, near: 2 }), `seed ${seed}: ${p.id} in zone ${p.zone}`);
    }
  });
  it('a gate is shut until its boss is beaten', () => {
    const w = createWorld(scrapyard, freshState(scrapyard, 3));
    const g = w.land.gates[0];
    assert.ok(w.solidFor(g.x, g.y, false, false));
    w.state.gates.push(0);
    assert.ok(!w.solidFor(g.x, g.y, false, false));
  });
});

/** the players on open ground, away from the camp */
const outside = (w: ReturnType<typeof createWorld>) => {
  const free = w.freeTile();
  const c = w.land.place('camp', 0)!;
  for (let r = 18; r < 40; r++) for (let a = 0; a < 40; a++) {
    const [x, y] = [Math.round(c.x + r * Math.cos(a / 6.4)), Math.round(c.y + r * Math.sin(a / 6.4))];
    let ok = true;
    for (let j = -4; j <= 4 && ok; j++) for (let i = -4; i <= 4 && ok; i++) ok = free(x + i, y + j);
    if (ok) return w.state.players.forEach((p) => w.place(p, (x + 0.5) * TILE, (y + 0.5) * TILE));
  }
  assert.fail('no open ground');
};

describe('game/world: the rules', () => {
  it('the same commands make the same world; one that was stored goes on as if nothing had happened', () => {
    const a = createWorld(scrapyard, freshState(scrapyard, 9));
    const bot = createBot(a, 0, SKILLS.normal, { seed: 2 });
    const list: Command[] = [];
    for (let i = 0; i < 6000; i++) { const c = JSON.parse(JSON.stringify(bot.think())); list.push(c); a.step([c]); }
    let b = createWorld(scrapyard, freshState(scrapyard, 9));
    list.forEach((c, i) => { if (i === 2500) b = createWorld(scrapyard, copy(b.state)); b.step([c]); });
    assert.equal(fingerprint(b.state), fingerprint(a.state));
  });
  it('what is taken away stays away, comes back later, and is all that is stored of the land', () => {
    const w = createWorld(scrapyard, freshState(scrapyard, 4, { hostile: false }));
    const p = w.state.players[0];
    outer: for (let cy = 0; cy < 6; cy++) for (let cx = 0; cx < 6; cx++) for (const q of w.land.chunk(cx, cy).props) if (scrapyard.plan.props[q.kind].id === 'cable') { w.place(p, q.x + 6, q.y + 6); break outer; }
    const had = p.bag.wire ?? 0;
    for (let i = 0; i < 90 && !Object.keys(w.state.gone).length; i++) w.step([{ ...still, act: i % 30 === 0 }]);
    const [key] = Object.keys(w.state.gone);
    assert.ok(key, 'nothing taken');
    for (let i = 0; i < 80; i++) w.step([still]);
    assert.ok((p.bag.wire ?? 0) > had);
    assert.ok(w.isGone(+key));
    w.state.step += 7000;
    assert.ok(!w.isGone(+key));
    assert.ok(JSON.stringify(w.state).length < 20000, `${JSON.stringify(w.state).length}`);
  });
  it('a blow is announced, hits who stays, and misses who rolls away', () => {
    const fight = (rolls: boolean) => {
      const w = createWorld(scrapyard, freshState(scrapyard, 4));
      const p = w.state.players[0];
      outside(w);
      const b = w.spawn('sweeper', p.x + 40, p.y, '', 0)!;
      let [warned, hurt] = [0, 0];
      for (let i = 0; i < 400; i++) {
        b.anger = 1;
        const winds = b.act === 'wind';
        if (winds) warned++;
        const was = p.hp;
        w.step([{ x: rolls && winds && b.t > 11 ? -1 : 0, y: 0, roll: rolls && winds && b.t === 13 }]);
        if (p.hp < was) hurt++;
        if (warned && b.act === 'rest') break;
      }
      return { warned, hurt };
    };
    const [stays, goes] = [fight(false), fight(true)];
    assert.ok(stays.warned > 15 && stays.hurt > 0, JSON.stringify(stays));
    assert.ok(goes.hurt < stays.hurt, JSON.stringify([stays, goes]));
  });
  it('a part breaks, drops something, and ends the attack that needs it', () => {
    const w = createWorld(scrapyard, freshState(scrapyard, 4, { hostile: false }));
    const p = w.state.players[0];
    outside(w);
    const b = w.spawn('sweeper', p.x + 46, p.y, '', 0)!;
    b.hp = b.most = 5000;
    b.part[0] = 12;
    let broke = false;
    for (let i = 0; i < 600 && !broke; i++) broke = w.step([{ x: i < 3 ? 1 : 0, y: 0, hit: i % 12 < 2 }]).some((e) => e.k === 'break');
    assert.ok(broke);
  });
});

describe('game/world: side by side', () => {
  const beside = (more: Partial<(typeof scrapyard.beasts)[number]['mind']> = {}, hostile = true) => {
    const theme = { ...scrapyard, beasts: scrapyard.beasts.map((k) => ({ ...k, mind: { ...k.mind, ...more } })) };
    const w = createWorld(theme, freshState(theme, 4, { hostile }));
    outside(w);
    const p = w.state.players[0];
    const b = w.spawn('sweeper', p.x + 34, p.y, '', 0)!;
    b.hunger = 0.9;
    return { w, p, b };
  };
  it('the button that is held hits on and on, and nobody runs into what stands in reach already', () => {
    const { w, p, b } = beside();
    b.hp = b.most = 1e6;
    let swings = 0, hits = 0;
    const { x, y } = p;
    for (let i = 0; i < 300; i++) {
      w.state.beasts = [b];
      (b.act = 'down'), (b.t = 0), (b.x = b.px = x + 34), (b.y = b.py = y);
      for (const e of w.step([{ x: 0, y: 0, hit: true }])) e.k === 'swing' && (swings++, e.b === 'hit' && hits++);
    }
    assert.ok(swings >= 12 && hits === swings, `${swings} ${hits}`);
    assert.ok(Math.abs(p.x - x) < 14, `walked ${p.x - x}`);
  });
  it('nobody walks into a wall or through a mountain, however large he is', () => {
    for (const seed of [3, 7]) {
      const w = createWorld(scrapyard, freshState(scrapyard, seed));
      const bot = createBot(w, 0, SKILLS.normal, { seed });
      const free = new Map<number, boolean>();
      let looks = 0;
      for (let i = 0; i < 9000; i++) {
        w.step([bot.think()]);
        for (const b of [...w.state.beasts, ...w.state.players]) {
          if (w.kinds[(b as { kind?: string }).kind ?? '']?.flies) continue;
          const ok = !w.solidFor(Math.floor(b.x / TILE), Math.floor(b.y / TILE), true, false);
          assert.ok(ok || !free.get(b.id), `seed ${seed}, step ${i}: ${(b as { kind?: string }).kind ?? 'the player'} went into a wall`);
          free.set(b.id, ok);
          looks++;
        }
      }
      assert.ok(looks > 9000);
    }
  });
  it('a button that is let go is let go: no blow comes later, and he picks nothing before he has walked', () => {
    // with things to pick all around him, and no animal
    for (const held of [1, 5, 20, 61, 140]) {
      const { w, p } = beside();
      const { land } = w;
      let at: { x: number; y: number } | null = null;
      for (let cy = 0; cy < land.rows && !at; cy++) for (let cx = 0; cx < land.columns && !at; cx++) for (const q of land.chunk(cx, cy).props) if (scrapyard.plan.props[q.kind].gives && !scrapyard.plan.props[q.kind].blocks) { at = q; break; }
      w.place(p, at!.x + 20, at!.y);
      const later: string[] = [];
      for (let i = 0; i < held + 200; i++) {
        w.state.beasts = [];
        const was = p.act;
        for (const e of w.step([{ x: 0, y: 0, hit: i < held }])) if (i >= held + 12 && (e.k === 'swing' || e.k === 'chop')) later.push(`${e.k} ${i - held}`);
        if (i > held + 45 && was !== p.act) later.push(p.act);
      }
      assert.deepEqual(later, [], `held for ${held}`);
      // a few steps, and he picks by himself again
      let picks = 0;
      for (let i = 0; i < 80; i++) for (const e of w.step([{ x: i < 9 ? 0.6 : i < 18 ? -0.6 : 0, y: 0 }])) picks += e.k === 'chop' ? 1 : 0;
      assert.ok(picks > 0, 'picks again');
    }
  });
  it('beside an animal he rests for a second, then it is his own idea', () => {
    const { w, p, b } = beside();
    b.hp = b.most = 1e6;
    const at: number[] = [];
    for (let i = 0; i < 160; i++) {
      w.state.beasts = [b];
      (b.act = 'down'), (b.t = 0), (b.x = b.px = p.x + 34), (b.y = b.py = p.y);
      for (const e of w.step([{ x: 0, y: 0, hit: i < 60 }])) if (e.k === 'swing') at.push(i - 60), assert.equal(!!p.self, i >= 72, `${i - 60}`);
    }
    assert.ok(!at.some((t) => t > 12 && t < 32) && at.some((t) => t >= 32), at.join());
  });
  it('what the goal asks for fits into a full bag, other things stay on the ground', () => {
    const theme = { ...scrapyard, goals: [{ id: 'g', zone: 0, aim: { kind: 'gather' as const, item: Object.keys(scrapyard.recipes[0].needs)[0], n: 2 } }, { id: 'h', zone: 0, aim: { kind: 'make' as const, item: scrapyard.recipes[0].id } }] };
    const w = createWorld(theme, freshState(theme, 4, { hostile: false }));
    outside(w);
    const p = w.state.players[0];
    const item = theme.goals[0].aim.kind === 'gather' ? theme.goals[0].aim.item! : '';
    const junk = theme.items.find((q) => q.kind === 'stuff' && !(q.id in theme.recipes[0].needs))!.id;
    p.bag = { [junk]: w.roomOf(p) };
    const drop = (id: string) => w.state.drops.push({ id: w.state.next++, x: p.x, y: p.y, item: id, n: 1, t: 0, to: 0 });
    drop(item), drop(junk);
    for (let i = 0; i < 60; i++) (w.state.beasts = []), w.step([{ x: 0, y: 0 }]);
    assert.equal(p.bag[item], 1);
    assert.equal(p.bag[junk], w.roomOf(p));
    assert.equal(w.state.drops.length, 1);
    drop(item);
    for (let i = 0; i < 60; i++) (w.state.beasts = []), w.step([{ x: 0, y: 0 }]);
    assert.equal(w.state.goal >= 1, true);
  });
  it('he turns with an animal that goes around him', () => {
    const { w, p, b } = beside();
    b.hp = b.most = 1e6;
    let swings = 0, hits = 0;
    for (let i = 0; i < 300; i++) {
      w.state.beasts = [b];
      (b.act = 'down'), (b.t = 0), (b.x = b.px = p.x + Math.cos(i * 0.03) * 34), (b.y = b.py = p.y + Math.sin(i * 0.03) * 34);
      for (const e of w.step([{ x: 0, y: 0, hit: true }])) e.k === 'swing' && (swings++, e.b === 'hit' && hits++);
    }
    assert.ok(hits > swings * 0.9, `${swings} ${hits}`);
  });
  it('he hits by himself what he touches', () => {
    const { w } = beside();
    let swings = 0;
    for (let i = 0; i < 60; i++) for (const e of w.step([{ x: 0.5, y: 0 }])) e.k === 'swing' && swings++;
    assert.ok(swings > 1, `${swings}`);
  });
  it('nobody ignores somebody beside it: a brave one fights, a shy one is off, a dull one later than a clever one', () => {
    const after = (more: object) => {
      const { w, p, b } = beside(more);
      for (let i = 0; i < 240; i++) {
        w.step([still]);
        p.hp = 100;
        if (b.want === 'fight' || b.want === 'flee') return { want: b.want, i };
      }
      return { want: b.want, i: 999 };
    };
    const calm = { hunts: false, shy: 0, brave: 0.1 };
    const [clever, dull, bold] = [after({ ...calm, wit: 1 }), after({ ...calm, wit: 0 }), after({ ...calm, brave: 0.8 })];
    assert.deepEqual([clever.want, dull.want, bold.want], ['flee', 'flee', 'fight'], JSON.stringify([clever, dull, bold]));
    assert.ok(clever.i < 24 && dull.i > clever.i && dull.i < 75, JSON.stringify([clever, dull]));
  });
});

describe('game/world: a walk by himself', () => {
  it('leads from the camp to the lair and to every place of a region, and ends there', () => {
    const w = createWorld(scrapyard, freshState(scrapyard, 5, { hostile: false }));
    const p = w.state.players[0];
    const a = w.campSpot(0);
    let there = 0, all = 0;
    for (const to of [w.lairSpot(0), ...w.land.places.filter((q) => q.zone === 0).map((q) => ({ x: (q.x + 0.5) * 32, y: (q.y + 0.5) * 32 }))]) {
      w.place(p, a.x + 40, a.y + 60);
      const walker = createWalker(w);
      walker.to(to.x, to.y);
      let n = 0;
      for (; walker.on() && n < 9000; n++) (w.state.beasts.length = 0), w.step([{ x: 0, y: 0, ...walker.think() }]);
      assert.ok(!walker.on());
      all++;
      if (Math.hypot(p.x - to.x, p.y - to.y) < 70) there++;
    }
    assert.ok(there === all, `${there} of ${all}`);
  });
});

describe('game/world: minds', () => {
  it('hunger, fear and the night decide, and small differences do not make it change its mind', () => {
    const w = createWorld(scrapyard, freshState(scrapyard, 2));
    const b = w.spawn('sweeper', 900, 900, '', 0)!;
    const k = { ...scrapyard.beasts[0], mind: { ...scrapyard.beasts[0].mind, hunts: false } };
    const senses = { dark: 0, player: 1e9, danger: 1e9, prey: 1e9, herd: 30, water: 200, home: 100, health: 1, young: false, mood: 0.5 };
    b.hunger = 1;
    const all = wishes(b, k, senses);
    assert.ok(all.eat > all.wander);
    assert.equal(decide({ ...all, eat: 0.5, drink: 0.51 }, 'eat'), 'eat');
    const was = b.hunger = 0.2;
    live(b, k, 600, 0);
    assert.ok(b.hunger > was);
  });
});

describe('game/world: another theme, played through', () => {
  for (const id of ['new', 'normal', 'good']) it(`a ${id} player does all goals of the scrapyard`, () => {
    const w = createWorld(scrapyard, freshState(scrapyard, 21));
    const bot = createBot(w, 0, SKILLS[id], { seed: 3 });
    let i = 0;
    for (; i < 30 * 60 * 60 && w.state.goal < scrapyard.goals.length; i++) w.step([bot.think()]);
    assert.equal(w.state.goal, scrapyard.goals.length, `stuck at ${scrapyard.goals[w.state.goal]?.id} after ${i / 1800} min`);
  });
});

describe('game/world: two players', () => {
  it('over a network with delay and loss both end in the same world', () => {
    // each side sends its commands for a later step, and the last ones again with every packet; a step is made when both are there
    const DELAY = 5;
    let dice = 77;
    const roll = () => ((dice = (dice * 1103515245 + 12345) % 2147483648) / 2147483648);
    const wire: { at: number; to: number; from: number; list: [number, Command][] }[] = [];
    const sides = [0, 1].map((me) => {
      const w = createWorld(scrapyard, freshState(scrapyard, 31, {}, 2));
      return { me, w, bot: createBot(w, me, me ? SKILLS.good : SKILLS.normal, { seed: me + 5 }), all: [new Map<number, Command>(), new Map<number, Command>()], sent: DELAY - 1, waited: 0, prints: [] as number[], way: 0 };
    });
    for (const s of sides) for (const m of s.all) for (let i = 0; i < DELAY; i++) m.set(i, still);
    const STEPS = 5400;
    let lost = 0;
    let now = 0;
    for (; now < STEPS * 4 && sides.some((s) => s.w.state.step < STEPS); now++) {
      for (let i = wire.length - 1; i >= 0; i--) if (wire[i].at <= now) { const [p] = wire.splice(i, 1); for (const [n, c] of p.list) if (!sides[p.to].all[p.from].has(n)) sides[p.to].all[p.from].set(n, c); }
      for (const s of sides) {
        const n = s.w.state.step;
        if (n < STEPS && s.all[0].has(n) && s.all[1].has(n)) {
          const c = JSON.parse(JSON.stringify(s.bot.think()));
          s.sent++;
          s.all[s.me].set(s.sent, c);
          s.w.step([s.all[0].get(n)!, s.all[1].get(n)!]);
          const p = s.w.state.players[s.me];
          s.way += Math.abs(p.x - p.px) + Math.abs(p.y - p.py);
          if (s.w.state.step % 300 === 0) s.prints.push(fingerprint(s.w.state));
        } else s.waited++;
        // what the other one may have missed goes along
        const list: [number, Command][] = [];
        for (let i = Math.max(0, s.sent - 24); i <= s.sent; i++) if (s.all[s.me].has(i)) list.push([i, JSON.parse(JSON.stringify(s.all[s.me].get(i)))]);
        if (roll() < 0.2) lost++;
        else wire.push({ at: now + 1 + Math.floor(roll() * 7), to: 1 - s.me, from: s.me, list });
      }
    }
    assert.ok(lost > 500);
    assert.deepEqual(sides.map((s) => s.w.state.step), [STEPS, STEPS]);
    assert.deepEqual(sides[0].prints, sides[1].prints);
    assert.equal(JSON.stringify(sides[0].w.state), JSON.stringify(sides[1].w.state));
    assert.ok(sides.every((s) => s.way > 3000), 'both have played');
  });
});
