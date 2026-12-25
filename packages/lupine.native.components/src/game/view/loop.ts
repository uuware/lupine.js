import { appState, Easing, onFrame } from 'lupine.native.core';
import { Accessor, createEffect, createSignal, onCleanup, untrack } from 'lupine.core';
import { fixedSteps, formatTime } from '../logic/steps';

/**
 * Runs while `running` (always, if not given) and the app is in front. update: the world, `hz` times per second whatever
 * the screen does; frame: before each picture, dt in ms, rest: how far it is to the next update (0 to 1). A canvas that
 * reads tick() is painted each time. speed: 0 stands still, 0.3 is slow motion, 2 twice as fast.
 */
export const createLoop = (o: { running?: Accessor<boolean>; hz?: number; speed?: () => number; update?: (seconds: number) => void; frame?: (dt: number, rest: number) => void }) => {
  const step = 1000 / (o.hz ?? 60);
  const [tick, setTick] = createSignal(0);
  createEffect(() => {
    if (appState() !== 'active' || (o.running && !o.running())) return;
    const steps = fixedSteps(step);
    let last = 0;
    onFrame((now) => {
      const dt = (last ? Math.min(100, now - last) : step) * (o.speed ? untrack(o.speed) : 1);
      last = now;
      const { steps: n, rest } = steps(dt);
      untrack(() => {
        for (let i = 0; i < n; i++) o.update?.(step / 1000);
        o.frame?.(dt, rest);
        setTick((t) => t + 1);
      });
    });
  });
  return { tick };
};

// ---- things on a canvas that move

type Numbers<T> = { [K in keyof T as T[K] extends number ? K : never]?: number };
interface Tween {
  target: any;
  to: any;
  from: any;
  age: number;
  duration: number;
  easing: (t: number) => number;
  done: (finished: boolean) => void;
}

/**
 * Numbers of plain objects that move: await tweens.to(piece, { x: 100 }, { duration: 200 }). Call update(dt) in the frame
 * of a loop with running: tweens.active.
 */
export const createTweens = () => {
  const [active, setActive] = createSignal(false);
  let list: Tween[] = [];
  const end = (t: Tween, finished: boolean) => {
    if (finished) Object.assign(t.target, t.to);
    t.done(finished);
  };
  const keep = (next: Tween[]) => {
    list = next;
    setActive(list.length > 0);
  };
  return {
    active,
    /** true: it came to its end; false: it was stopped */
    to: <T extends object>(target: T, to: Numbers<T>, o: { duration?: number; delay?: number; easing?: (t: number) => number } = {}): Promise<boolean> =>
      new Promise((done) => keep([...list, { target, to, from: null, age: -(o.delay ?? 0), duration: o.duration ?? 200, easing: o.easing ?? Easing.easeOut, done }])),
    /** for steps one after the other: await tweens.wait(300) */
    wait: (ms: number): Promise<boolean> => new Promise((done) => keep([...list, { target: {}, to: {}, from: null, age: 0, duration: ms, easing: Easing.linear, done }])),
    update: (dt: number) => {
      const over: Tween[] = [];
      for (const t of list) {
        t.age += dt;
        if (t.age < 0) continue;
        t.from = t.from || Object.fromEntries(Object.keys(t.to).map((k) => [k, t.target[k]]));
        const f = t.duration > 0 ? Math.min(1, t.age / t.duration) : 1;
        const e = t.easing(f);
        for (const k in t.to) t.target[k] = t.from[k] + (t.to[k] - t.from[k]) * e;
        if (f === 1) over.push(t);
      }
      if (!over.length) return;
      keep(list.filter((t) => !over.includes(t)));
      over.forEach((t) => end(t, true));
    },
    /** everything (or what moves this target) is at its end now */
    finish: (target?: object) => {
      const over = list.filter((t) => !target || t.target === target);
      keep(list.filter((t) => !over.includes(t)));
      over.forEach((t) => end(t, true));
    },
    stop: (target?: object) => {
      const over = list.filter((t) => !target || t.target === target);
      keep(list.filter((t) => !over.includes(t)));
      over.forEach((t) => end(t, false));
    },
  };
};
export type Tweens = ReturnType<typeof createTweens>;

// ---- clock

/** Whole seconds that have been played; it stands still while `running` is false or the app is behind. limit: counts down from there. */
export const createTimer = (o: { running?: Accessor<boolean>; seconds?: number; limit?: number; onEnd?: () => void } = {}) => {
  const [seconds, setSeconds] = createSignal(o.seconds ?? 0);
  let ms = (o.seconds ?? 0) * 1000;
  let ended = false;
  createEffect(() => {
    if (appState() !== 'active' || (o.running && !o.running())) return;
    let last = performance.now();
    const count = () => {
      const now = performance.now();
      ms += now - last;
      last = now;
      setSeconds(Math.floor(ms / 1000));
      if (o.limit !== undefined && ms >= o.limit * 1000 && !ended) {
        ended = true;
        o.onEnd?.();
      }
    };
    const timer = setInterval(() => untrack(count), 200);
    onCleanup(() => {
      clearInterval(timer);
      untrack(count);
    });
  });
  const left = () => Math.max(0, (o.limit ?? 0) - seconds());
  return {
    seconds, left,
    text: () => formatTime(o.limit === undefined ? seconds() : left()),
    reset: (to = 0) => {
      ms = to * 1000;
      ended = false;
      setSeconds(Math.floor(to));
    },
    /** seconds more to play (or less) */
    add: (more: number) => {
      ms = Math.max(0, ms - more * 1000);
      setSeconds(Math.floor(ms / 1000));
    },
  };
};

/** A number that runs to its new value: const shown = countUp(score). */
export const countUp = (value: Accessor<number>, o: { duration?: number } = {}): Accessor<number> => {
  const [shown, setShown] = createSignal(untrack(value));
  createEffect(() => {
    const to = value();
    const from = untrack(shown);
    if (to === from) return;
    let start = 0;
    const stop = onFrame((now) => {
      start = start || now;
      const t = Math.min(1, (now - start) / (o.duration ?? 500));
      setShown(Math.round(from + (to - from) * (1 - (1 - t) ** 3)));
      if (t === 1) stop();
    });
  });
  return shown;
};
