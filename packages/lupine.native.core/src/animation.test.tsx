import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRoot, createSignal, flush } from 'lupine.core';
import { animate, createMotion, createSpring, createTween, Easing, keyframes, parallel, repeatText, repeatValue, sequence, spring, stagger, wait } from './animation';

let frames = new Map<number, (now: number) => void>();
let next = 1;
let now = 0;
Object.assign(globalThis, {
  requestAnimationFrame: (fn: any) => (frames.set(next, fn), next++),
  cancelAnimationFrame: (id: number) => frames.delete(id),
});
const frame = (ms: number) => {
  now += ms;
  const list = frames;
  frames = new Map();
  list.forEach((fn) => fn(now));
  flush();
};
const frameList = (n: number, ms = 16) => {
  for (let i = 0; i < n; i++) frame(ms);
};
const settle = () => new Promise((done) => setImmediate(done));
beforeEach(() => frames.clear());

describe('easing', () => {
  it('starts at 0 and ends at 1', () => {
    for (const name of ['linear', 'ease', 'easeIn', 'easeOut', 'easeInOut', 'back', 'bounce', 'elastic'] as const) {
      assert.ok(Math.abs(Easing[name](0)) < 1e-6, name);
      assert.ok(Math.abs(Easing[name](1) - 1) < 1e-6, name);
    }
    assert.ok(Easing.easeIn(0.3) < 0.3 && Easing.easeOut(0.3) > 0.3);
    assert.ok(Math.abs(Easing.cubicBezier(0.25, 0.1, 0.25, 1)(0.5) - 0.8024) < 0.001);
    assert.equal(Easing.steps(4)(0.3), 0.25);
    assert.ok(Easing.back(0.8) > 1 && Easing.in(Easing.back)(0.2) < 0);
  });
});

describe('animate', () => {
  it('goes from one value to another', async () => {
    const seen: number[] = [];
    let done = 0;
    const a = animate({ from: 0, to: 100, duration: 100, easing: Easing.linear, onUpdate: (v) => seen.push(v), onDone: () => done++ });
    frame(16);
    frame(50);
    frame(60);
    assert.deepEqual(seen, [0, 50, 100]);
    assert.equal(done, 1);
    assert.equal(await a.finished, true);
    assert.equal(frames.size, 0);
  });
  it('waits, repeats and goes back', () => {
    let v = -1;
    animate({ from: 0, to: 10, duration: 100, delay: 50, loop: 2, alternate: true, easing: Easing.linear, onUpdate: (x) => (v = x) });
    frame(16);
    frame(40);
    assert.equal(v, -1);
    frame(60);
    assert.equal(v, 5);
    frame(100);
    assert.equal(v, 5);
    frame(25);
    assert.equal(v, 2.5);
    frame(100);
    assert.equal(v, 0);
    assert.equal(frames.size, 0);
  });
  it('colors, lists and objects', () => {
    const seen: any[] = [];
    const common = { duration: 100, easing: Easing.linear, onUpdate: (v: any) => seen.push(v) };
    animate({ from: '#000000', to: 'rgba(200,100,50,0.5)', ...common });
    animate({ from: [0, 10], to: [10, 0], ...common });
    animate({ from: { x: 0, c: '#000' }, to: { x: 8, c: '#fff' }, ...common });
    frame(1);
    seen.length = 0;
    frame(50);
    assert.deepEqual(seen, ['rgba(100,50,25,0.75)', [5, 5], { x: 4, c: 'rgba(128,128,128,1)' }]);
  });
  it('stops, also with its owner', async () => {
    let v = 0;
    const a = animate({ from: 0, to: 1, onUpdate: (x) => (v = x) });
    frameList(3);
    a.stop();
    assert.equal(await a.finished, false);
    const at = v;
    frameList(30);
    assert.equal(v, at);
    createRoot((dispose) => {
      animate({ from: 0, to: 1, loop: true });
      dispose();
    });
    assert.equal(frames.size, 0);
  });
  it('keyframes', () => {
    let v = 0;
    keyframes([0, 100, 50], { duration: 100, times: [0, 0.2, 1], easing: Easing.linear, onUpdate: (x) => (v = x) });
    frame(1);
    frame(10);
    assert.equal(v, 50);
    frame(50);
    assert.equal(v, 75);
    frame(50);
    assert.equal(v, 50);
  });
});

describe('spring', () => {
  it('comes to rest, whatever the frame rate', () => {
    const at = (ms: number) => {
      const seen: number[] = [];
      spring({ from: 0, to: 100, onUpdate: (v) => seen.push(v) });
      frameList(Math.ceil(2000 / ms), ms);
      return seen;
    };
    const a = at(16);
    const b = at(8);
    assert.equal(a[a.length - 1], 100);
    assert.ok(Math.abs(a[10] - b[20]) < 0.01);
  });
  it('swings with little damping', () => {
    let max = 0;
    spring({ from: 0, to: 100, damping: 8, onUpdate: (v) => (max = Math.max(max, v)) });
    frameList(200);
    assert.ok(max > 110, String(max));
    assert.equal(frames.size, 0);
  });
});

describe('several', () => {
  it('sequence, parallel, stagger', async () => {
    const log: string[] = [];
    const step = (name: string) => () => animate({ from: 0, to: 1, duration: 30, onDone: () => log.push(name) });
    const a = sequence([step('a'), () => wait(30), () => parallel([step('b'), step('c')]), step('d')]);
    for (let i = 0; i < 40; i++) {
      frame(10);
      await settle();
    }
    assert.equal(log.join(''), 'abcd');
    assert.equal(await a.finished, true);
    const s = stagger(50, [step('1'), step('2'), step('3')]);
    for (let i = 0; i < 5; i++) {
      frame(10);
      await settle();
    }
    assert.equal(log.join(''), 'abcd1');
    s.stop();
    assert.equal(await s.finished, false);
    assert.equal(frames.size, 0);
  });
});

describe('signals', () => {
  it('a motion moves, springs on and stops with its owner', () => {
    createRoot((dispose) => {
      const x = createMotion(0);
      x.to(10, { duration: 100, easing: Easing.linear });
      frame(1);
      frame(50);
      assert.equal(x(), 5);
      x.spring(100, { damping: 5 });
      frameList(5);
      const before = x();
      x.spring(before); // keeps its speed
      frameList(2);
      assert.ok(x() > before);
      x.set(3);
      frameList(5);
      assert.equal(x(), 3);
      x.to(5);
      dispose();
      assert.equal(frames.size, 0);
    });
  });
  it('tween and spring follow a signal', () => {
    createRoot((dispose) => {
      const [v, setV] = createSignal(0);
      const a = createTween(v, { duration: 100, easing: Easing.linear });
      const b = createSpring(v);
      flush();
      setV(10);
      flush();
      frame(1);
      frame(50);
      assert.equal(a(), 5);
      setV(20);
      setV(10); // what it is on its way to
      flush();
      frameList(200);
      assert.equal(a(), 10);
      assert.equal(b(), 10);
      assert.equal(frames.size, 0);
      dispose();
    });
  });
});

describe('repeat', () => {
  it('repeatValue: from to, again (or back), with a rest at the start and an offset', () => {
    const r = { prop: 'translateX', from: 0, to: 100, duration: 1000 } as const;
    assert.equal(repeatValue(r, 0), 0);
    assert.equal(repeatValue(r, 500), 50);
    assert.equal(repeatValue(r, 1000), 0);
    assert.equal(repeatValue({ ...r, alternate: true }, 1000), 100);
    assert.equal(repeatValue({ ...r, alternate: true }, 1500), 50);
    assert.equal(repeatValue({ ...r, rest: 500 }, 300), 0);
    assert.equal(repeatValue({ ...r, rest: 500 }, 1000), 50);
    assert.equal(repeatValue({ ...r, offset: 250 }, 0), 25);
    assert.equal(repeatValue({ ...r, offset: -250 }, 0), 75);
    assert.ok(Math.abs(repeatValue({ ...r, easing: 'easeInOut' }, 250) - 100 * Easing.easeInOut(0.25)) < 1e-9);
  });

  it('repeatText: as the hosts get it, the offset within one round', () => {
    assert.equal(repeatText([{ prop: 'rotate', from: 0, to: 360, duration: 1200 }]), 'rotate,0,360,1200,0,linear,0,0');
    assert.equal(
      repeatText([{ prop: 'scale', from: 1, to: 1.1, duration: 300, alternate: true, easing: 'easeInOut', offset: -100, rest: 400 }, { prop: 'opacity', from: 1, to: 0, duration: 10 }]),
      'scale,1,1.1,300,1,easeInOut,900,400;opacity,1,0,10,0,linear,0,0',
    );
  });
});
