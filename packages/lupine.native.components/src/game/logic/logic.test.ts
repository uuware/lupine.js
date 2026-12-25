import assert from 'node:assert';
import { describe, it } from 'node:test';
import { approach, clamp, countSolutions, createNearby, createPlay, createPool, createSpring, ease, firstGood, fixedSteps, formatTime, greedyBot, packNumbers, playout, randomBot, replay, Rules, seededRandom, solve, solveDeep, unpackNumbers, winRate } from './index';

// jugs: two of 3 and 5 litres, wanted: 4
type Jugs = { a: number; b: number };
type Pour = 'fillA' | 'fillB' | 'emptyA' | 'emptyB' | 'ab' | 'ba';
const jugs: Rules<Jugs, Pour> = {
  actions: () => ['fillA', 'fillB', 'emptyA', 'emptyB', 'ab', 'ba'],
  apply: (s, what) => {
    const move = (n: number) => ({ a: s.a - n, b: s.b + n });
    const next = what === 'fillA' ? { ...s, a: 3 } : what === 'fillB' ? { ...s, b: 5 } : what === 'emptyA' ? { ...s, a: 0 } : what === 'emptyB' ? { ...s, b: 0 } : what === 'ab' ? move(Math.min(s.a, 5 - s.b)) : move(-Math.min(s.b, 3 - s.a));
    return next.a === s.a && next.b === s.b ? null : next;
  },
  status: (s) => (s.b === 4 ? 'won' : 'playing'),
};
// a slide puzzle of 3 x 3: 0 is the hole
const slide: Rules<number[], number> = {
  actions: (s) => {
    const h = s.indexOf(0);
    return [h % 3 > 0 ? h - 1 : -1, h % 3 < 2 ? h + 1 : -1, h - 3, h + 3].filter((i) => i >= 0 && i < 9);
  },
  apply: (s, i) => {
    const h = s.indexOf(0);
    if (!slide.actions(s).includes(i)) return null;
    const next = s.slice();
    [next[h], next[i]] = [next[i], 0];
    return next;
  },
  status: (s) => (s.every((v, i) => v === (i + 1) % 9) ? 'won' : 'playing'),
};
const far = (s: number[]) => s.reduce((sum, v, i) => (v ? sum + Math.abs(((v - 1) % 3) - (i % 3)) + Math.abs(Math.floor((v - 1) / 3) - Math.floor(i / 3)) : sum), 0);

describe('rules', () => {
  it('play, undo, redo, replay', () => {
    const p = createPlay(jugs, { a: 0, b: 0 });
    assert.ok(p.do('fillB') && !p.do('fillB') && p.do('ba'));
    assert.deepStrictEqual(p.state(), { a: 3, b: 2 });
    assert.ok(p.undo());
    assert.deepStrictEqual(p.state(), { a: 0, b: 5 });
    assert.ok(p.redo() && !p.redo());
    assert.strictEqual(p.moves(), 2);
    const r = JSON.parse(JSON.stringify(p.replay()));
    assert.deepStrictEqual(replay(jugs, r), p.state());
    assert.strictEqual(replay(jugs, { ...r, actions: ['emptyA'] }), null);
    assert.deepStrictEqual(createPlay(jugs, r.start, r.actions).state(), p.state());
    assert.throws(() => createPlay(jugs, r.start, ['emptyA']), /action 1/);
    p.restart();
    assert.strictEqual(p.moves(), 0);
  });
  it('the shortest solution, with and without an estimate', () => {
    const s = solve(jugs, { a: 0, b: 0 });
    assert.strictEqual(s.result, 'solved');
    assert.strictEqual(s.actions.length, 6);
    assert.strictEqual(jugs.status(replay(jugs, { start: { a: 0, b: 0 }, actions: s.actions })!), 'won');
    const random = seededRandom(3);
    for (let k = 0; k < 5; k++) {
      let start = [1, 2, 3, 4, 5, 6, 7, 8, 0];
      for (let i = 0; i < 40; i++) start = slide.apply(start, random.pick(slide.actions(start)))!;
      const plain = solve(slide, start, { key: String });
      const smart = solve(slide, start, { key: String, estimate: far });
      const quick = solve(slide, start, { key: String, estimate: far, greed: 4 });
      assert.strictEqual(smart.actions.length, plain.actions.length);
      assert.ok(smart.states <= plain.states);
      for (const x of [smart, quick]) assert.strictEqual(slide.status(replay(slide, { start, actions: x.actions })!), 'won');
      const deep = solveDeep(slide, start, { key: String });
      assert.ok(deep.result !== 'none');
      if (deep.result === 'solved') assert.strictEqual(slide.status(replay(slide, { start, actions: deep.actions })!), 'won');
    }
    assert.strictEqual(solve(slide, [1, 2, 3, 4, 5, 6, 8, 7, 0], { key: String, most: 500000 }).result, 'none');
    assert.strictEqual(solve(slide, [8, 7, 6, 5, 4, 3, 2, 1, 0], { key: String, most: 100 }).result, 'unknown');
    assert.deepStrictEqual(solve(slide, [1, 2, 3, 4, 5, 6, 7, 8, 0]).actions, []);
  });
  it('counts solutions: queens on a board', () => {
    const queens = (n: number, most: number) =>
      countSolutions<number[]>([], (s) => s.length === n, (s) => Array.from({ length: n }, (_, c) => c).filter((c) => s.every((d, i) => d !== c && Math.abs(d - c) !== s.length - i)).map((c) => [...s, c]), most);
    assert.strictEqual(queens(6, 100), 4);
    assert.strictEqual(queens(6, 2), 2);
    assert.strictEqual(queens(3, 2), 0);
  });
  it('bots: the same numbers each time, a greedy one is better', () => {
    const start = [1, 2, 3, 4, 0, 6, 7, 5, 8];
    const chance = winRate(slide, start, randomBot(), { games: 100, most: 30 });
    assert.strictEqual(chance, winRate(slide, start, randomBot(), { games: 100, most: 30 }));
    const greedy = winRate(slide, start, greedyBot(slide, (s) => -far(s)), { games: 100, most: 30 });
    assert.ok(greedy > chance && greedy > 0.8, `${greedy} ${chance}`);
    const never: Rules<number, number> = { actions: (s) => (s < 3 ? [1] : []), apply: (s, a) => s + a, status: () => 'playing' };
    assert.deepStrictEqual(playout(never, 0, randomBot(), seededRandom(1)), { status: 'stuck', moves: 3, state: 3 });
    assert.strictEqual(playout({ ...never, actions: () => [1] }, 0, randomBot(), seededRandom(1), 9).status, 'endless');
    assert.strictEqual(firstGood(seededRandom(1), (r) => r.int(10), (n) => n === 7), 7);
    assert.strictEqual(firstGood(seededRandom(1), () => null), null);
  });
});

describe('small things', () => {
  it('packs numbers', () => {
    const random = seededRandom(9);
    for (let k = 0; k < 200; k++) {
      const list = Array.from({ length: random.int(60) }, () => (random.chance(0.4) ? 0 : random.int(random.pick([4, 60, 100, 5000, 2 ** 30]))));
      assert.deepStrictEqual(unpackNumbers(packNumbers(list)), list);
    }
    assert.ok(packNumbers(new Array(500).fill(3)).length < 6);
    assert.strictEqual(packNumbers([]), '');
    assert.throws(() => packNumbers([-1]));
    for (const bad of ['*', '_', 'A_', '5', 'A_9zzzz']) assert.throws(() => unpackNumbers(bad), undefined, bad);
  });
  it('finds what is near', () => {
    const near = createNearby<{ x: number; y: number; id: number }>(50);
    const random = seededRandom(4);
    const all = Array.from({ length: 500 }, (_, id) => ({ id, x: random() * 2000 - 1000, y: random() * 2000 - 1000 }));
    for (let round = 0; round < 2; round++) {
      near.clear();
      all.forEach(near.add);
      for (let k = 0; k < 50; k++) {
        const [x, y, r] = [random() * 2000 - 1000, random() * 2000 - 1000, random() * 200];
        const found: number[] = [];
        near.each(x, y, r, (i) => void found.push(i.id));
        assert.deepStrictEqual(found.sort((a, b) => a - b), all.filter((i) => Math.hypot(i.x - x, i.y - y) <= r).map((i) => i.id));
      }
    }
    let n = 0;
    near.each(0, 0, 1000, () => ++n === 3);
    assert.strictEqual(n, 3);
    const pool = createPool(() => ({ n: 0 }), (i) => (i.n = 0));
    const one = pool.take();
    one.n = 5;
    pool.drop(one);
    assert.strictEqual(pool.take(), one);
    assert.strictEqual(one.n, 0);
  });
  it('easing, springs, steps, times', () => {
    for (const [name, f] of Object.entries(ease)) {
      assert.ok(Math.abs(f(0)) < 1e-9, name);
      if (name !== 'hop') assert.ok(Math.abs(f(1) - 1) < 1e-9, name);
    }
    assert.strictEqual(ease.hop(0.5), 1);
    assert.strictEqual(clamp(9, 0, 5), 5);
    assert.ok(Math.abs(approach(approach(0, 1, 5, 0.1), 1, 5, 0.1) - approach(0, 1, 5, 0.2)) < 1e-12);
    const s = createSpring();
    let most = 0;
    for (let i = 0; i < 240; i++) most = Math.max(most, s.update(1, 1 / 60));
    assert.ok(most > 1.05 && Math.abs(s.x - 1) < 0.01);
    createSpring().update(1, 5);
    const steps = fixedSteps(10, 4);
    assert.deepStrictEqual(steps(25), { steps: 2, rest: 0.5 });
    assert.strictEqual(steps(1000).steps, 4);
    assert.strictEqual(formatTime(3665), '1:01:05');
  });
});
