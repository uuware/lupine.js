import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createPace, due, inSteps } from './pace';

/** a device that needs `ms(part)` for a picture, for some seconds; the parts that were asked for */
const run = (pace: ReturnType<typeof createPace>, ms: (part: number) => number, o: { js?: number; seconds?: number; density?: number } = {}) => {
  const parts: number[] = [];
  let part = 1, now = 1000;
  const after = pace.watch(o.density ?? 3, (p) => parts.push((part = p)));
  for (const end = now + (o.seconds ?? 30) * 1000; now < end; now += ms(part)) after(now, o.js ?? 3);
  return parts;
};

describe('pace', () => {
  it('a device that keeps up draws all pixels', () => assert.deepEqual(run(createPace(), () => 16.7), []));
  it('a slow graphics card gets fewer, only as many steps as it needs', () => {
    assert.deepEqual(run(createPace(), (p) => Math.max(16.7, 30 * p * p)), [0.82]);
    assert.deepEqual(run(createPace(), (p) => Math.max(16.7, 26 * p * p + 5)), [0.82, 0.68]);
  });
  it('far too slow: at once as few as should be enough, within two seconds', () => {
    assert.deepEqual(run(createPace(), (p) => Math.max(16.7, 44 * p * p), { seconds: 2 }), [0.68]);
    assert.deepEqual(run(createPace(), (p) => 120 * p * p, { seconds: 3 }), [0.56]);
  });
  it('never too coarse', () => assert.deepEqual(run(createPace(), (p) => 120 * p * p, { density: 1.6 }), [0.82]));
  it('a step that does not help is taken back, and no other one comes', () => assert.deepEqual(run(createPace(), () => 33.3), [0.68, 1]));
  it('slow because of JavaScript: nothing changes', () => assert.deepEqual(run(createPace(), () => 40, { js: 34 }), []));
  it('the next view begins where the last one was', () => {
    const pace = createPace();
    run(pace, (p) => Math.max(16.7, 30 * p * p));
    assert.deepEqual(run(pace, (p) => Math.max(16.7, 30 * p * p)), [0.82]);
  });
  it('a few long pictures are no reason', () => {
    let n = 0;
    assert.deepEqual(run(createPace(), () => (++n % 40 ? 16.7 : 200)), []);
  });
  it('at most so many pictures, whatever the screen shows', () => {
    const drawn = (hz: number, fps?: number) => {
      let [n, last] = [0, 0];
      for (let i = 1; i <= hz * 10; i++) {
        const now = (i * 1000) / hz;
        if (last && !due(now - last, fps)) continue;
        last = now;
        n++;
      }
      return Math.round(n / 10);
    };
    assert.deepEqual([60, 90, 120].map((hz) => drawn(hz, 30)), [30, 30, 30]);
    assert.deepEqual([60, 120].map((hz) => drawn(hz)), [60, 120]);
  });
});

describe('inSteps', () => {
  const steps = (dt: number) => {
    const list: number[] = [];
    inSteps(dt, (d) => list.push(d));
    return list;
  };
  it('one step for a usual picture', () => assert.deepEqual([steps(1 / 60), steps(1 / 30), steps(0)], [[1 / 60], [1 / 30], [0]]));
  it('several for a long one, none longer than 35 ms', () => {
    assert.deepEqual(steps(0.1).length, 3);
    assert.ok(Math.abs(steps(0.1).reduce((a, b) => a + b) - 0.1) < 1e-12 && Math.max(...steps(0.1)) <= 0.035);
  });
  it('says how many steps follow for the same picture', () => {
    const list: number[] = [];
    inSteps(0.1, (_, more) => list.push(more));
    assert.deepEqual(list, [2, 1, 0]);
  });
  it('a stiff spring comes to rest at 10 pictures in a second', () => {
    let [x, v] = [1, 0];
    for (let i = 0; i < 100; i++) inSteps(0.1, (d) => ((v += (-x * 900 - v * 17) * d), (x += v * d)));
    assert.ok(Math.abs(x) < 0.001);
  });
});
