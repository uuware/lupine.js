import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createDeferredOwner,
  createEffect,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  disposeOwner,
  flush,
  onCleanup,
  releaseEffects,
  runWithOwner,
  setServerMode,
  untrack,
} from './signal';

describe('signal', () => {
  it('reads see a write immediately, effects run once in the next microtask', async () => {
    const [count, setCount] = createSignal(0);
    const seen: number[] = [];
    createEffect(() => {
      seen.push(count());
    });
    assert.deepEqual(seen, []);
    await Promise.resolve();
    assert.deepEqual(seen, [0]);
    setCount(1);
    setCount((c) => c + 1);
    setCount(3);
    assert.equal(count(), 3);
    assert.deepEqual(seen, [0]);
    await Promise.resolve();
    assert.deepEqual(seen, [0, 3]);
  });

  it('writing the same value does nothing; equals: false always notifies', () => {
    const [a, setA] = createSignal(1);
    const [b, setB] = createSignal(1, { equals: false });
    let runsA = 0;
    let runsB = 0;
    createRenderEffect(() => {
      a();
      runsA++;
    });
    createRenderEffect(() => {
      b();
      runsB++;
    });
    setA(1);
    setB(1);
    flush();
    assert.equal(runsA, 1);
    assert.equal(runsB, 2);
  });

  it('memo: lazy, cached, and stops propagation when its value is unchanged', () => {
    const [n, setN] = createSignal(1);
    let computed = 0;
    let effects = 0;
    const odd = createMemo(() => {
      computed++;
      return n() % 2 === 1;
    });
    assert.equal(computed, 0);
    createRenderEffect(() => {
      odd();
      effects++;
    });
    assert.equal(odd(), true);
    assert.equal(computed, 1);
    setN(3);
    flush();
    assert.equal(computed, 2);
    assert.equal(effects, 1);
    setN(4);
    flush();
    assert.equal(effects, 2);
  });

  it('memo: equals compares two values, never the missing first one', () => {
    const [n, setN] = createSignal({ x: 1 });
    const compared: [number, number][] = [];
    const memo = createMemo(() => ({ x: n().x }), { equals: (a, b) => (compared.push([a.x, b.x]), a.x === b.x) });
    const first = memo();
    setN({ x: 1 });
    assert.equal(memo(), first);
    setN({ x: 2 });
    assert.equal(memo().x, 2);
    assert.deepEqual(compared, [[1, 1], [1, 2]]);
  });

  it('diamond: no stale or duplicated run', () => {
    const [n, setN] = createSignal(1);
    const double = createMemo(() => n() * 2);
    const triple = createMemo(() => n() * 3);
    const seen: string[] = [];
    createRenderEffect(() => {
      seen.push(`${double()},${triple()}`);
    });
    setN(2);
    flush();
    assert.deepEqual(seen, ['2,3', '4,6']);
  });

  it('dependencies are collected again on every run', () => {
    const [useA, setUseA] = createSignal(true);
    const [a, setA] = createSignal('a');
    const [b, setB] = createSignal('b');
    const seen: string[] = [];
    createRenderEffect(() => {
      seen.push(useA() ? a() : b());
    });
    setB('b2');
    flush();
    assert.deepEqual(seen, ['a']);
    setUseA(false);
    flush();
    setA('a2');
    flush();
    assert.deepEqual(seen, ['a', 'b2']);
  });

  it('untrack does not subscribe', () => {
    const [a, setA] = createSignal(1);
    let runs = 0;
    createRenderEffect(() => {
      untrack(a);
      runs++;
    });
    setA(2);
    flush();
    assert.equal(runs, 1);
  });

  it('onCleanup runs before each re-run and on dispose; nested effects are disposed', () => {
    const [a, setA] = createSignal(1);
    const [b, setB] = createSignal(1);
    const log: string[] = [];
    const stop = createRoot((dispose) => {
      createRenderEffect(() => {
        const v = a();
        log.push(`outer ${v}`);
        onCleanup(() => log.push(`clean ${v}`));
        createRenderEffect(() => {
          log.push(`inner ${v}/${b()}`);
        });
      });
      return dispose;
    });
    setA(2);
    flush();
    setB(2);
    flush();
    stop();
    setA(3);
    setB(3);
    flush();
    assert.deepEqual(log, ['outer 1', 'inner 1/1', 'clean 1', 'outer 2', 'inner 2/1', 'inner 2/2', 'clean 2']);
  });

  it('a parent re-run disposes a child queued in the same flush', () => {
    const [show, setShow] = createSignal(true);
    const [item, setItem] = createSignal<{ name: string } | null>({ name: 'x' });
    const seen: string[] = [];
    createRenderEffect(() => {
      if (show()) {
        createRenderEffect(() => {
          seen.push(item()!.name);
        });
      }
    });
    setItem(null);
    setShow(false);
    flush();
    assert.deepEqual(seen, ['x']);
  });

  it('UI updates run before user effects', () => {
    const [a, setA] = createSignal(1);
    const log: string[] = [];
    createEffect(() => {
      log.push(`user ${a()}`);
    });
    createRenderEffect(() => {
      log.push(`render ${a()}`);
    });
    flush();
    setA(2);
    flush();
    assert.deepEqual(log, ['render 1', 'user 1', 'render 2', 'user 2']);
  });

  it('an error does not stop other effects and is rethrown', () => {
    const [a, setA] = createSignal(1);
    let ok = 0;
    createRenderEffect(() => {
      if (a() === 2) throw new Error('boom');
    });
    createRenderEffect(() => {
      ok = a();
    });
    setA(2);
    assert.throws(() => flush(), /boom/);
    assert.equal(ok, 2);
    setA(3);
    flush();
    assert.equal(ok, 3);
  });

  it('a memo that throws is retried by the next read', () => {
    const [bad, setBad] = createSignal(true);
    const memo = createMemo(() => {
      if (bad()) throw new Error('bad');
      return 'ok';
    });
    assert.throws(memo, /bad/);
    setBad(false);
    assert.equal(memo(), 'ok');
  });

  it('an endless loop is reported instead of hanging', () => {
    const [a, setA] = createSignal(0);
    const stop = createRoot((dispose) => {
      createRenderEffect(() => {
        setA(a() + 1);
      });
      return dispose;
    });
    assert.throws(() => flush(), /infinite loop/);
    stop();
  });

  it('deferred owner: effects wait for mount, and never run if it is disposed first', () => {
    const log: string[] = [];
    const a = createDeferredOwner();
    runWithOwner(a, () => createEffect(() => void log.push('a')));
    const b = createDeferredOwner();
    runWithOwner(b, () => createEffect(() => void log.push('b')));
    flush();
    assert.deepEqual(log, []);
    releaseEffects(a);
    disposeOwner(b);
    releaseEffects(b);
    flush();
    assert.deepEqual(log, ['a']);
  });

  it('server mode: values only, no subscription, no effect', () => {
    setServerMode(true);
    try {
      const [a, setA] = createSignal(1);
      let effects = 0;
      let renders = 0;
      const double = createMemo(() => a() * 2);
      createEffect(() => {
        effects++;
      });
      createRenderEffect(() => {
        a();
        renders++;
      });
      assert.equal(double(), 2);
      setA(5);
      flush();
      assert.equal(double(), 10);
      assert.equal(effects, 0);
      assert.equal(renders, 1);
    } finally {
      setServerMode(false);
    }
  });
});
