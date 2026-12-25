// Values that change over time, driven by onFrame. Started inside a component or an effect, they stop with it.
import { Accessor, createEffect, createSignal, onCleanup, runWithOwner, untrack } from 'lupine.core';
import { onFrame } from './api';
import { parseColor } from './color';

// ---- easing

export type Easing = (t: number) => number;

const cubicBezier = (x1: number, y1: number, x2: number, y2: number): Easing => {
  const at = (a: number, b: number, t: number) => ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t;
  return (x) => {
    if (x <= 0 || x >= 1) return x <= 0 ? 0 : 1;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 22; i++) {
      const t = (lo + hi) / 2;
      if (at(x1, x2, t) < x) lo = t;
      else hi = t;
    }
    return at(y1, y2, lo);
  };
};

const bounce: Easing = (t) => {
  if (t < 1 / 2.75) return 7.5625 * t * t;
  if (t < 2 / 2.75) return 7.5625 * (t -= 1.5 / 2.75) * t + 0.75;
  if (t < 2.5 / 2.75) return 7.5625 * (t -= 2.25 / 2.75) * t + 0.9375;
  return 7.5625 * (t -= 2.625 / 2.75) * t + 0.984375;
};

/** back, bounce and elastic act at the end; Easing.in(...) turns an easing around. */
export const Easing = {
  linear: (t: number) => t,
  ease: cubicBezier(0.25, 0.1, 0.25, 1),
  easeIn: cubicBezier(0.42, 0, 1, 1),
  easeOut: cubicBezier(0, 0, 0.58, 1),
  easeInOut: cubicBezier(0.42, 0, 0.58, 1),
  back: (t: number) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
  bounce,
  elastic: (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 2 ** (-10 * t) * Math.sin(((t * 10 - 0.75) * Math.PI * 2) / 3) + 1),
  cubicBezier,
  steps: (n: number): Easing => (t) => Math.min(Math.floor(t * n) / n, 1),
  in: (easing: Easing): Easing => (t) => 1 - easing(1 - t),
};

// ---- values

type Simple = number | string | readonly number[];
/** a number, a color, numbers, or an object of these */
export type Animatable = Simple | { readonly [name: string]: Simple };
type Widen<T> = T extends number ? number : T extends string ? string : T extends readonly number[] ? number[] : T extends object ? { [K in keyof T]: Widen<T[K]> } : T;

/** a value -> numbers, and back */
const codec = (like: any): { to: (v: any) => number[]; from: (n: number[]) => any } => {
  if (typeof like === 'number') return { to: (v) => [v], from: (n) => n[0] };
  if (typeof like === 'string')
    return {
      to: (v) => {
        const [rgb, a] = parseColor(v);
        return [rgb >> 16, (rgb >> 8) & 255, rgb & 255, a];
      },
      from: (n) => `rgba(${n.slice(0, 3).map((c) => Math.max(0, Math.min(255, Math.round(c)))).join(',')},${Math.max(0, Math.min(1, +n[3].toFixed(3)))})`,
    };
  if (Array.isArray(like)) return { to: (v) => v, from: (n) => n };
  const keys = Object.keys(like);
  const parts = keys.map((k) => codec(like[k]));
  return {
    to: (v) => keys.flatMap((k, i) => parts[i].to(v[k])),
    from: (n) => {
      const out: any = {};
      let at = 0;
      keys.forEach((k, i) => {
        const size = parts[i].to(like[k]).length;
        out[k] = parts[i].from(n.slice(at, (at += size)));
      });
      return out;
    },
  };
};

const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);

// ---- animations

export interface Animation {
  stop(): void;
  /** true: it came to its end, false: it was stopped */
  finished: Promise<boolean>;
}

interface Common<T> {
  onUpdate?: (value: Widen<T>) => void;
  onDone?: () => void;
}
export interface TimingOptions {
  /** ms, default 300 */
  duration?: number;
  /** default Easing.ease */
  easing?: Easing;
  delay?: number;
  /** true: for ever, a number: so many times */
  loop?: boolean | number;
  /** every second time backwards */
  alternate?: boolean;
}
export interface SpringOptions {
  /** default 170 */
  stiffness?: number;
  /** default 26, which doesn't swing; 10 does */
  damping?: number;
  mass?: number;
  /** per second, at the start */
  velocity?: number;
}

/** step: time since the first frame -> has it come to its end? */
const run = (step: (elapsed: number) => boolean, onDone?: () => void): Animation => {
  let resolve: (ended: boolean) => void;
  const finished = new Promise<boolean>((r) => (resolve = r));
  let start: number | null = null;
  let over = false;
  const end = (ended: boolean) => {
    if (over) return;
    over = true;
    stopFrames();
    resolve(ended);
    if (ended) onDone?.();
  };
  const stopFrames = onFrame((now) => {
    if (start === null) start = now;
    if (step(now - start)) end(true);
  });
  onCleanup(() => end(false));
  return { stop: () => end(false), finished };
};

const timing = (o: TimingOptions & { onDone?: () => void }, update: (t: number) => void): Animation => {
  const { duration = 300, delay = 0, loop, alternate } = o;
  const times = loop === true ? Infinity : loop || 1;
  return run((elapsed) => {
    if (elapsed < delay) return false;
    const rounds = duration > 0 ? (elapsed - delay) / duration : times;
    const over = rounds >= times;
    const round = over ? times - 1 : Math.floor(rounds);
    const t = over ? 1 : rounds - round;
    update(alternate && round % 2 ? 1 - t : t);
    return over;
  }, o.onDone);
};

/** animate({ from: 0, to: 100, duration: 400, onUpdate: setX }) */
export const animate = <T extends Animatable>(o: { from: T; to: T } & TimingOptions & Common<T>): Animation => {
  const c = codec(o.from);
  const [a, b] = [c.to(o.from), c.to(o.to)];
  const easing = o.easing || Easing.ease;
  return timing(o, (t) => o.onUpdate?.(c.from(mix(a, b, easing(t)))));
};

/** Through several values: keyframes([0, 100, 50], { duration: 600, onUpdate }). times: 0..1 for each, easing: of each part. */
export const keyframes = <T extends Animatable>(list: readonly T[], o: TimingOptions & Common<T> & { times?: number[] }): Animation => {
  const c = codec(list[0]);
  const values = list.map(c.to);
  const times = o.times || list.map((_, i) => i / (list.length - 1));
  const easing = o.easing || Easing.ease;
  return timing(o, (t) => {
    let i = 0;
    while (i < values.length - 2 && t >= times[i + 1]) i++;
    const part = Math.max(0, Math.min(1, (t - times[i]) / (times[i + 1] - times[i] || 1)));
    o.onUpdate?.(c.from(mix(values[i], values[i + 1], easing(part))));
  });
};

type SpringRun = { onStep?: (speed: number[]) => void; speed?: number[] };
const springs = <T extends Animatable>(o: { from: T; to: T } & SpringOptions & Common<T> & SpringRun): Animation => {
  const { stiffness = 170, damping = 26, mass = 1 } = o;
  const c = codec(o.from);
  const n = [...c.to(o.from)];
  const to = c.to(o.to);
  const v = o.speed || n.map(() => o.velocity || 0);
  const near = n.map((x, i) => Math.max(Math.abs(to[i] - x), Math.abs(v[i]) / 10, 1e-6) / 1000);
  let last = 0;
  let rest = 0;
  return run((elapsed) => {
    // small equal steps, so that it doesn't depend on the frame rate
    rest += Math.min(elapsed - last, 64);
    last = elapsed;
    for (; rest >= 4; rest -= 4)
      for (let i = 0; i < n.length; i++) {
        v[i] += ((stiffness * (to[i] - n[i]) - damping * v[i]) / mass) * 0.004;
        n[i] += v[i] * 0.004;
      }
    const over = n.every((x, i) => Math.abs(to[i] - x) < near[i] && Math.abs(v[i]) < near[i] * 20);
    o.onStep?.(v);
    o.onUpdate?.(c.from(over ? to : [...n]));
    return over;
  }, o.onDone);
};
/** Like a weight on a spring: spring({ from: 0, to: 100, damping: 12, onUpdate: setX }) */
export const spring = <T extends Animatable>(o: { from: T; to: T } & SpringOptions & Common<T>): Animation => springs(o);

// ---- several animations

export const wait = (ms: number): Animation => run((elapsed) => elapsed >= ms);

/** One after the other: sequence([() => animate(...), () => wait(100), () => spring(...)]) */
export const sequence = (steps: (() => Animation)[]): Animation => {
  let current: Animation | null = null;
  let stopped = false;
  const stop = () => {
    stopped = true;
    current?.stop();
  };
  onCleanup(stop);
  const next = (i: number): Promise<boolean> => {
    if (stopped) return Promise.resolve(false);
    if (i === steps.length) return Promise.resolve(true);
    current = steps[i]();
    return current.finished.then((ended) => ended && next(i + 1));
  };
  return { stop, finished: next(0) };
};

/** At the same time. */
export const parallel = (steps: (() => Animation)[]): Animation => {
  const list = steps.map((start) => start());
  return { stop: () => list.forEach((a) => a.stop()), finished: Promise.all(list.map((a) => a.finished)).then((r) => r.every(Boolean)) };
};

/** Each one `ms` later than the one before. */
export const stagger = (ms: number, steps: (() => Animation)[]): Animation => parallel(steps.map((start, i) => () => (i ? sequence([() => wait(i * ms), start]) : start())));

// ---- signals

export interface Motion<T> {
  (): T;
  /** at once */
  set(value: T): void;
  to(value: T, options?: TimingOptions): Animation;
  /** keeps the speed that it has */
  spring(value: T, options?: SpringOptions): Animation;
  stop(): void;
}

/** A signal that can move: const x = createMotion(0); x.to(100); x.spring(0); style={{ translateX: x }} */
export const createMotion = <T extends Animatable>(initial: T): Motion<Widen<T>> => {
  const [value, setValue] = createSignal<any>(initial);
  let running: Animation | null = null;
  let speed: number[] | undefined;
  const stop = () => {
    running?.stop();
    running = null;
    speed = undefined;
  };
  onCleanup(stop);
  return Object.assign(value, {
    stop,
    set: (v: any) => {
      stop();
      setValue(v);
    },
    // not part of what it was started in: it goes on when an effect runs again
    to: (v: any, o?: TimingOptions) => {
      stop();
      return (running = runWithOwner(null, () => animate({ ...o, from: value(), to: v, onUpdate: setValue })));
    },
    spring: (v: any, o: SpringOptions = {}) => {
      const was = o.velocity === undefined ? speed : undefined;
      stop();
      return (running = runWithOwner(null, () => springs({ ...o, from: value(), to: v, speed: was, onStep: (now) => (speed = now), onUpdate: setValue })));
    },
  }) as any;
};

/** Follows a signal in time. */
export const createTween = <T extends Animatable>(target: Accessor<T>, o?: TimingOptions): Accessor<Widen<T>> => follow(target, (m, v) => m.to(v, o));
/** Follows a signal like something on a spring. */
export const createSpring = <T extends Animatable>(target: Accessor<T>, o?: SpringOptions): Accessor<Widen<T>> => follow(target, (m, v) => m.spring(v, o));

const follow = <T extends Animatable>(target: Accessor<T>, go: (m: Motion<any>, v: T) => void): Accessor<any> => {
  let last = untrack(target);
  const motion = createMotion(last);
  createEffect(() => {
    const v = target();
    if (v === last) return;
    last = v;
    untrack(() => go(motion, v));
  });
  return motion;
};

// ---- repeats

/**
 * A change that repeats for as long as the view is there: the `repeat` of a View, Text or Image. iOS (Core Animation),
 * Android (in the steps of decoration, see decorationRate), HarmonyOS (without `rest`) and the web (Web Animations) run
 * it themselves, with no JavaScript in its frames; elsewhere it is a frame loop in JavaScript. Best leave its property out
 * of the style: iOS, Android, HarmonyOS and the web add a translation or a rotation to that of the style (a scale: multiplied, on iOS added to what
 * the style has more than 1), and when it ends the style's is there again; elsewhere it replaces it, and then it is the
 * default.
 * { prop: 'rotate', from: 0, to: 360, duration: 1200 } spins; { prop: 'scale', from: 1, to: 1.1, duration: 600,
 * alternate: true, easing: 'easeInOut' } beats.
 */
export interface Repeat {
  /** translateX / translateY in points, rotate in degrees */
  prop: 'opacity' | 'translateX' | 'translateY' | 'scale' | 'scaleX' | 'scaleY' | 'rotate';
  from: number;
  to: number;
  /** ms from `from` to `to` */
  duration: number;
  /** back to `from` in as many ms, instead of starting at `from` again */
  alternate?: boolean;
  /** default linear */
  easing?: 'linear' | 'easeIn' | 'easeOut' | 'easeInOut';
  /** ms that it rests at `from` before each pass (a line of text that stops at its start) */
  rest?: number;
  /** ms: it is this far along when it starts (parts of one thing that follow each other: dots of a spinner) */
  offset?: number;
}

/** The value of a repeat `elapsed` ms after it started. */
export const repeatValue = (l: Repeat, elapsed: number): number => {
  const ms = Math.max(1, l.duration);
  const rest = Math.max(0, l.rest ?? 0);
  const round = rest + (l.alternate ? 2 : 1) * ms;
  const at = (((elapsed + (l.offset ?? 0)) % round) + round) % round;
  if (at < rest) return l.from;
  let t = (at - rest) / ms;
  if (t > 1) t = 2 - t;
  return l.from + (l.to - l.from) * Easing[l.easing ?? 'linear'](t);
};

/** As the hosts get them: prop,from,to,ms,alternate,easing,offset,rest; ... */
export const repeatText = (list: readonly Repeat[]): string =>
  list
    .map((l) => {
      const ms = Math.max(1, l.duration);
      const rest = Math.max(0, l.rest ?? 0);
      const round = rest + (l.alternate ? 2 : 1) * ms;
      // within one round, never below 0
      const offset = ((((l.offset ?? 0) % round) + round) % round);
      return [l.prop, l.from, l.to, ms, l.alternate ? 1 : 0, l.easing ?? 'linear', Math.round(offset), Math.round(rest)].join(',');
    })
    .join(';');
