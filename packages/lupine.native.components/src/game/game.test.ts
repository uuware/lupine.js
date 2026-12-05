import assert from 'node:assert';
import { describe, it } from 'node:test';
import { installServices } from 'lupine.native.core/services';
import { around4, findPath, fits, flipShape, flood, hexBoard, hexDisc, hexDistance, hexNeighbours, hitTop, inArea, inPolygon, parseShape, rotateShape, shapeSize, shapeVariants, squareBoard } from './board';
import { createHistory } from './history';
import { createTweens, fixedSteps, formatTime } from './loop';
import { hashText, seededRandom } from './random';
import { frameAt } from './sprites';
import { bestResult, createProgress, createScore, createStore } from './store';
import { matchLanguage } from '../i18n';

const memory = new Map<string, string>();
installServices({ getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string | null) => void (v === null ? memory.delete(k) : memory.set(k, v)), on: () => () => {} } as any);

describe('random', () => {
  it('the same for the same seed', () => {
    const list = (seed: number | string) => Array.from({ length: 5 }, seededRandom(seed));
    assert.deepEqual(list(1), list(1));
    assert.notDeepEqual(list(1), list(2));
    assert.deepEqual(list('level 7'), list(hashText('level 7')));
    const r = seededRandom(3);
    r();
    const go = seededRandom(r.state());
    assert.equal(r(), go());
  });
  it('ranges', () => {
    const r = seededRandom(5);
    for (let i = 0; i < 500; i++) {
      const [a, b] = [r.int(6), r.between(2, 4)];
      assert.ok(a >= 0 && a < 6 && b >= 2 && b <= 4);
    }
    assert.deepEqual(r.shuffle([1, 2, 3, 4, 5]).sort(), [1, 2, 3, 4, 5]);
    const counts = [0, 0, 0];
    for (let i = 0; i < 3000; i++) counts[r.int(3)]++;
    assert.ok(counts.every((n) => n > 850 && n < 1150), counts.join());
  });
});

describe('squares', () => {
  const b = squareBoard({ cols: 4, rows: 3, width: 220, height: 200, gap: 4, padding: 10 });
  it('cells and pixels', () => {
    assert.equal(b.size, 47);
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 3; r++) {
        const m = b.center(c, r);
        assert.deepEqual(b.at(m.x, m.y), { c, r });
        assert.deepEqual(b.ofIndex(b.index(c, r)), { c, r });
        const p = b.cell(c, r);
        assert.deepEqual(b.snap(p.x + 20, p.y - 20), { c, r });
      }
    assert.equal(b.at(1, 1), null);
    assert.deepEqual(b.snap(-30, 12).c, -1);
  });
  it('search', () => {
    const map = ['..#.', '.##.', '....'];
    const next = (p: { c: number; r: number }) => around4.map((d) => ({ c: p.c + d.c, r: p.r + d.r })).filter((q) => map[q.r]?.[q.c] === '.');
    const key = (p: { c: number; r: number }) => `${p.c},${p.r}`;
    assert.equal(flood({ c: 0, r: 0 }, next, key).length, 9);
    const path = findPath({ c: 1, r: 0 }, (p) => p.c === 3 && p.r === 0, next, key)!;
    assert.equal(path.length, 9);
    assert.equal(findPath({ c: 0, r: 0 }, (p) => p.c === 2 && p.r === 0, next, key), null);
  });
  it('shapes', () => {
    const l = parseShape('#.\n#.\n##');
    assert.deepEqual(shapeSize(l), { cols: 2, rows: 3 });
    assert.deepEqual(shapeSize(rotateShape(l)), { cols: 3, rows: 2 });
    assert.equal(shapeVariants(l).length, 8);
    assert.equal(shapeVariants(l, false).length, 4);
    assert.equal(shapeVariants(parseShape('##\n##')).length, 1);
    assert.deepEqual(flipShape(flipShape(l)), l);
    assert.ok(fits(l, { c: 2, r: 0 }, b.inside) && !fits(l, { c: 3, r: 0 }, b.inside));
  });
});

describe('hexagons', () => {
  it('geometry', () => {
    const cells = hexDisc(2);
    assert.equal(cells.length, 19);
    for (const flat of [false, true]) {
      const h = hexBoard({ cells, width: 300, height: 260, flat });
      for (const c of cells) {
        const m = h.center(c);
        assert.deepEqual(h.at(m.x, m.y), c);
        assert.ok(h.corners(c).every((p) => p.x > -0.01 && p.x < 300.01 && p.y > -0.01 && p.y < 260.01));
        assert.deepEqual(h.at(m.x + h.size * 0.4, m.y - h.size * 0.4), c);
      }
      assert.equal(h.at(1, 1), null);
    }
    assert.equal(hexDistance({ q: 0, r: 0 }, { q: 2, r: -1 }), 2);
    assert.ok(hexNeighbours({ q: 1, r: 1 }).every((n) => hexDistance(n, { q: 1, r: 1 }) === 1));
  });
  it('what is at a point', () => {
    assert.ok(inPolygon({ x: 1, y: 1 }, [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 0, y: 4 }]));
    assert.ok(!inPolygon({ x: 3, y: 3 }, [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 0, y: 4 }]));
    assert.ok(inArea({ x: -2, y: 0 }, { x: 0, y: 0, w: 4, h: 4 }, 3) && !inArea({ x: 4, y: 0 }, { x: 0, y: 0, w: 4, h: 4 }));
    assert.equal(hitTop([1, 2, 3], (n) => n < 3), 2);
  });
});

describe('history', () => {
  it('undo and redo', () => {
    const h = createHistory(0);
    h.set(1);
    h.set(2);
    h.replace(20);
    assert.deepEqual([h(), h.moves(), h.undo(), h(), h.canRedo(), h.redo(), h()], [20, 2, true, 1, true, true, 20]);
    h.undo();
    h.set(5);
    assert.deepEqual([h.canRedo(), h.undo(), h.undo(), h.undo(), h()], [false, true, true, false, 0]);
    const other = createHistory(9);
    h.set(3);
    other.load(JSON.parse(JSON.stringify(h.save())));
    assert.deepEqual([other(), other.undo(), other()], [3, true, 0]);
    const short = createHistory(0, 2);
    for (let i = 1; i < 9; i++) short.set(i);
    assert.equal(short.moves(), 2);
  });
});

describe('time', () => {
  it('fixed steps', () => {
    const steps = fixedSteps(10);
    assert.deepEqual([steps(25).steps, steps(4).steps, steps(1).steps, steps(5000).steps], [2, 0, 1, 8]);
  });
  it('tweens', async () => {
    const t = createTweens();
    const a = { x: 0, y: 5, name: 'a' };
    const done = t.to(a, { x: 100 }, { duration: 100, easing: (f) => f });
    const later = t.to(a, { y: 0 }, { duration: 50, delay: 100 });
    assert.equal(t.active(), true);
    t.update(50);
    assert.deepEqual([a.x, a.y], [50, 5]);
    t.update(60);
    assert.equal(a.x, 100);
    assert.equal(await done, true);
    t.finish();
    assert.deepEqual([a.y, t.active(), await later], [0, false, true]);
    const stopped = t.to(a, { x: 0 });
    t.stop(a);
    assert.deepEqual([await stopped, a.x], [false, 100]);
  });
  it('texts', () => {
    assert.deepEqual([0, 65, 3665, -3].map(formatTime), ['0:00', '1:05', '1:01:05', '0:00']);
    assert.deepEqual([frameAt(0, 4, 10), frameAt(450, 4, 10), frameAt(450, 4, 10, true)], [0, 0, 3]);
  });
});

describe('store', () => {
  it('progress', () => {
    const store = createStore('test');
    const p = createProgress(store);
    assert.ok(p.isOpen('easy', 1) && !p.isOpen('easy', 2));
    assert.equal(p.save('easy', 1, { time: 30, moves: 12 }), true);
    assert.equal(p.save('easy', 1, { time: 40, moves: 10 }), true);
    assert.equal(p.save('easy', 1, { time: 45 }), false);
    assert.deepEqual(p.best('easy', 1), { time: 30, moves: 10 });
    p.save('easy', 4, {});
    assert.deepEqual([p.isOpen('easy', 5), p.isOpen('easy', 6), p.count('easy', 10), p.next('easy', 10), p.isOpen('hard', 2)], [true, false, 2, 2, false]);
    assert.deepEqual(bestResult({ score: 5 }, { score: 3, stars: 2 }), { score: 5, stars: 2 });
    assert.equal(createProgress(createStore('test')).count('easy', 10), 2);
  });
  it('score, flags', () => {
    const store = createStore('s');
    const s = createScore(store);
    s.add(10);
    s.set(4);
    assert.deepEqual([s.score(), s.best()], [4, 10]);
    const [on, setOn] = store.flag('-x');
    setOn(false);
    assert.deepEqual([on(), createStore('s').flag('-x')[0]()], [false, false]);
    memory.set('s-bad', '{');
    assert.equal(store.getJson('-bad', 7), 7);
  });
});

it('languages', () => {
  const codes = ['en', 'zh-Hans', 'zh-Hant', 'pt-BR', 'pt-PT', 'fil', 'no'];
  assert.deepEqual(['zh-TW', 'zh_CN', 'zh', 'pt-AO', 'pt-BR', 'tl', 'nb-NO', 'en-GB', 'xx'].map((l) => matchLanguage(l, codes)), ['zh-Hant', 'zh-Hans', 'zh-Hans', 'pt-PT', 'pt-BR', 'fil', 'no', 'en', undefined]);
  assert.equal(matchLanguage('zh-TW', ['en', 'zh-CN']), 'zh-CN');
});
