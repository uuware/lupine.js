import {
  animate,
  Canvas,
  Child,
  Context2D,
  createMotion,
  deviceInfo,
  createTween,
  Easing,
  keyframes,
  MaybeSignal,
  measureText,
  onFrame,
  Show,
  Style,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from 'lupine.native.core';
import { Accessor, createEffect, createSignal, onCleanup, untrack } from 'lupine.core';
import { col, theme } from './theme';
import { Color, Str, val } from './ui';

type Box = Style<ViewStyle>;

let still: boolean | undefined;
/**
 * The user asks for less motion (the system's setting "reduce motion", animations off; read once): effects that move
 * only for their looks stay still or only fade.
 */
export const reduceMotion = (): boolean =>
  (still ??= (() => {
    try {
      return deviceInfo().reduceMotion;
    } catch {
      return false;
    }
  })());

/** How something looks that is not (or no longer) there. */
export interface Away {
  opacity?: number;
  translateX?: number;
  translateY?: number;
  scale?: number;
  rotate?: number;
}

/** Children that come and go: from how they look before and after to how they are. */
export const Presence = (p: { when: Accessor<any>; from?: Away; to?: Away; duration?: number; delay?: number; style?: Box; children?: Child }) => {
  const duration = p.duration ?? 220;
  const from: Away = p.from ?? { opacity: 0, scale: 0.92 };
  const to: Away = p.to ?? from;
  const [there, setThere] = createSignal(false);
  const [shown, setShown] = createSignal(false);
  createEffect(() => {
    const on = !!p.when();
    if (on) setThere(true);
    else setShown(false);
    const timer = setTimeout(() => (on ? setShown(true) : setThere(false)), on ? 30 + (p.delay ?? 0) : duration);
    onCleanup(() => clearTimeout(timer));
  });
  const value = (name: keyof Away, rest: number) => (from[name] === undefined && to[name] === undefined ? undefined : () => (shown() ? rest : (untrack(() => !!p.when()) ? from : to)[name] ?? rest));
  return (
    <Show when={there}>
      <View transition={duration} style={{ ...p.style, opacity: value('opacity', 1), translateX: value('translateX', 0), translateY: value('translateY', 0), scale: value('scale', 1), rotate: value('rotate', 0) }}>{p.children}</View>
    </Show>
  );
};

/** Children that appear softly; from where: 'bottom' and so on, by `distance`. */
export const FadeIn = (p: { from?: 'top' | 'bottom' | 'left' | 'right'; distance?: number; duration?: number; delay?: number; style?: Box; children?: Child }) => {
  const d = reduceMotion() ? 0 : p.distance ?? 24;
  const away = { top: { translateY: -d }, bottom: { translateY: d }, left: { translateX: -d }, right: { translateX: d } };
  return <Presence when={() => true} from={{ opacity: 0, ...(p.from && away[p.from]) }} duration={p.duration ?? 400} delay={p.delay} style={p.style}>{p.children}</Presence>;
};

/** Runs an animation while something is on. */
const whileOn = (on: MaybeSignal<boolean> | undefined, start: () => void, rest: () => void) =>
  createEffect(() => {
    if ((on === undefined || val(on)) && !reduceMotion()) {
      untrack(start);
      onCleanup(rest);
    }
  });

export const Pulse = (p: { on?: MaybeSignal<boolean>; scale?: number; duration?: number; style?: Box; children?: Child }) => {
  const s = createMotion(1);
  whileOn(p.on, () => animate({ from: 1, to: p.scale ?? 1.08, duration: p.duration ?? 600, easing: Easing.easeInOut, loop: true, alternate: true, onUpdate: s.set }), () => s.to(1, { duration: 120 }));
  return <View style={{ ...p.style, scale: s }}>{p.children}</View>;
};

export const Spin = (p: { on?: MaybeSignal<boolean>; duration?: number; style?: Box; children?: Child }) => {
  const r = createMotion(0);
  whileOn(p.on, () => animate({ from: r(), to: r() + 360, duration: p.duration ?? 1200, easing: Easing.linear, loop: true, onUpdate: r.set }), () => r.stop());
  return <View style={{ ...p.style, rotate: r }}>{p.children}</View>;
};

/** Shakes each time `trigger` changes. */
export const Shake = (p: { trigger: Accessor<unknown>; distance?: number; duration?: number; style?: Box; children?: Child }) => {
  const x = createMotion(0);
  let last = untrack(p.trigger);
  createEffect(() => {
    const now = p.trigger();
    if (now === last) return;
    last = now;
    if (reduceMotion()) return;
    const d = p.distance ?? 10;
    untrack(() => keyframes([0, -d, d, -d * 0.7, d * 0.7, -d * 0.3, 0], { duration: p.duration ?? 420, easing: Easing.easeInOut, onUpdate: x.set }));
  });
  return <View style={{ ...p.style, translateX: x }}>{p.children}</View>;
};

/** A number that runs to its value. */
export const CountUp = (p: { value: Accessor<number>; from?: number; duration?: number; format?: (value: number) => string; style?: Style<TextStyle>; testID?: string }) => {
  const [target, setTarget] = createSignal(p.from ?? untrack(p.value));
  createEffect(() => void setTarget(p.value()));
  const shown = createTween(target, { duration: reduceMotion() ? 0 : p.duration ?? 900, easing: Easing.easeOut });
  return <Text testID={p.testID} style={{ color: col('text'), ...p.style }}>{() => (p.format ? p.format(shown()) : String(Math.round(shown())))}</Text>;
};

// ---- text

/** Letters that jump one after another. */
export const TextWave = (p: { text: string; duration?: number; height?: number; style?: Style<TextStyle> }) => {
  const letters = [...p.text];
  const [time, setTime] = createSignal(0);
  const round = p.duration ?? 1400;
  if (!reduceMotion()) onFrame((now) => setTime(now));
  const size = (p.style?.fontSize as number) ?? 20;
  const jump = (i: number) => {
    const t = (((time() - i * 70) % round) + round) % round;
    return t < 420 ? -Math.sin((t / 420) * Math.PI) * size * (p.height ?? 0.5) : 0;
  };
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingTop: size * (p.height ?? 0.5) }}>
      {letters.map((c, i) => <View style={{ translateY: () => jump(i) }}><Text style={{ fontSize: size, color: col('primary'), ...p.style }}>{c === ' ' ? ' ' : c}</Text></View>)}
    </View>
  );
};

/** A text whose glow goes from one color to another. */
export const TextGlow = (p: { text: Str; size?: number; weight?: number; color?: Color; glow?: [string, string]; duration?: number }) => {
  const size = p.size ?? 30;
  const glow = p.glow ?? ['#ff005e', '#00d4ff'];
  const font = `${p.weight ?? 600} ${size}px sans-serif`;
  const width = () => Math.ceil(measureText(val(p.text), font).width + size * 1.4);
  const height = Math.ceil(size * 2.2);
  const [second, setSecond] = createSignal(false);
  const duration = p.duration ?? 1500;
  const timer = reduceMotion() ? undefined : setInterval(() => setSecond(!second()), duration);
  onCleanup(() => clearInterval(timer));
  const layer = (i: number) => (
    <Canvas
      transition={duration} style={{ position: 'absolute', left: 0, top: 0, width, height, opacity: () => (i && !second() ? 0 : 1) }}
      draw={(ctx, s) => {
        ctx.font = font;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.shadowBlur = size / 2;
        ctx.shadowColor = glow[i];
        ctx.fillStyle = val(p.color) ?? (theme().mode === 'dark' ? '#ffffff' : theme().c.text);
        for (let n = 0; n < 2; n++) ctx.fillText(val(p.text), s.width / 2, s.height / 2);
      }}
    />
  );
  return <View style={{ width, height, alignSelf: 'center' }}>{layer(0)}{layer(1)}</View>;
};

/** A text on a pill that breathes. */
export const TextScale = (p: { text: Str; color?: Color; background?: Color; scale?: number; duration?: number; style?: Style<TextStyle> }) => (
  <Pulse scale={p.scale ?? 0.8} duration={p.duration ?? 750} style={{ alignSelf: 'center', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 24, backgroundColor: p.background ?? col('primaryBg') }}>
    <Text style={{ fontSize: 22, fontWeight: '600', color: p.color ?? col('primary'), ...p.style }}>{p.text}</Text>
  </Pulse>
);

// ---- particles

export type Shape = 'square' | 'circle' | 'star' | 'ribbon' | ((ctx: Context2D, size: number) => void);
export interface Burst {
  /** where, 0..1 of the view */
  x?: number;
  y?: number;
  count?: number;
  colors?: string[];
  shapes?: Shape[];
  /** px */
  size?: [number, number];
  /** px per second */
  speed?: [number, number];
  /** degrees; -90 is up */
  angle?: number;
  spread?: number;
  /** px per second, each second */
  gravity?: number;
  /** how much of its speed is left after a second */
  drag?: number;
  /** turns per second, at most */
  spin?: number;
  /** ms */
  life?: [number, number];
}
export interface ParticlesHandle {
  burst(options?: Burst): void;
}

const confettiLook: Required<Burst> = {
  x: 0.5, y: 0.4, count: 80, colors: ['#ff2d55', '#ff9500', '#ffcc00', '#34c759', '#1e88e5', '#8e24aa'], shapes: ['square', 'ribbon', 'circle'], size: [6, 11], speed: [250, 750], angle: -90, spread: 70, gravity: 900, drag: 0.35, spin: 2, life: [1500, 2600],
};
export const starPath = (ctx: Context2D, r: number) => {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const d = i % 2 ? r * 0.45 : r;
    if (i) ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
    else ctx.moveTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  ctx.closePath();
};
const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
const between = ([a, b]: [number, number]) => a + Math.random() * (b - a);

/**
 * Confetti and the like over a page (its last child): <Particles ref={(h) => (p = h)} />, p.burst({ count: 120 }).
 * trigger: a burst each time it changes; rate: so many each second all the time (snow: angle 90, speed [20, 60], gravity 0).
 * Nothing moves when the user asks for less motion (reduceMotion).
 */
export const Particles = (p: Burst & { ref?: (handle: ParticlesHandle) => void; trigger?: Accessor<unknown>; rate?: MaybeSignal<number>; style?: Box }) => {
  interface Particle {
    x: number; y: number; vx: number; vy: number; r: number; spin: number; flip: number; size: number; color: string; shape: Shape; age: number; life: number; o: Required<Burst>;
  }
  const [size, setSize] = createSignal({ width: 0, height: 0 });
  const [tick, setTick] = createSignal(0);
  let list: Particle[] = [];
  let stop: (() => void) | null = null;
  let last = 0;
  let owed = 0;
  const common = () => ({ ...confettiLook, ...Object.fromEntries(Object.entries(p).filter(([k, v]) => v !== undefined && k !== 'rate')) }) as Required<Burst>;
  const rate = () => (reduceMotion() ? 0 : val(p.rate ?? 0));
  const add = (o: Required<Burst>, n: number) => {
    for (let i = 0; i < n; i++) {
      const a = ((o.angle + (Math.random() - 0.5) * 2 * o.spread) * Math.PI) / 180;
      const v = between(o.speed);
      list.push({
        x: o.x * size().width, y: o.y * size().height, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: Math.random() * 6, spin: (Math.random() - 0.5) * 2 * o.spin * Math.PI * 2, flip: Math.random() * 6,
        size: between(o.size), color: pick(o.colors), shape: pick(o.shapes), age: 0, life: between(o.life), o,
      });
    }
  };
  const step = (now: number) => {
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    const r = untrack(rate);
    if (r) {
      const o = common();
      for (owed += r * dt; owed >= 1; owed--) add({ ...o, x: p.x ?? Math.random(), y: p.y ?? -0.02 }, 1);
    }
    for (const q of list) {
      const keep = q.o.drag ** dt;
      q.vx *= keep;
      q.vy = q.vy * keep + q.o.gravity * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.r += q.spin * dt;
      q.flip += dt * 8;
      q.age += dt * 1000;
    }
    const { height } = untrack(size);
    list = list.filter((q) => q.age < q.life && q.y < height + 40);
    setTick(tick() + 1);
    if (!list.length && !r) {
      stop?.();
      stop = null;
    }
  };
  const run = () => {
    if (stop) return;
    last = 0;
    stop = onFrame(step);
  };
  onCleanup(() => stop?.());
  // bursts before the view has its size (made and burst at once)
  const waiting: (Burst | undefined)[] = [];
  const burst = (o?: Burst) => {
    if (reduceMotion()) return;
    if (!untrack(size).width) return void waiting.push(o);
    const all = { ...common(), ...o } as Required<Burst>;
    add(all, all.count);
    run();
  };
  p.ref?.({ burst });
  createEffect(() => {
    if (rate()) untrack(run);
  });
  if (p.trigger) {
    let seen = untrack(p.trigger);
    createEffect(() => {
      const now = p.trigger!();
      if (now !== seen) untrack(() => burst());
      seen = now;
    });
  }
  return (
    <View pointerEvents='none' style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, ...p.style }}>
      <Canvas
        style={{ flex: 1 }}
        onLayout={(l) => {
          setSize({ width: l.width, height: l.height });
          if (l.width && waiting.length) waiting.splice(0).forEach((o) => burst(o));
        }}
        draw={(ctx) => {
          tick();
          for (const q of list) {
            ctx.save();
            ctx.globalAlpha = Math.min(1, (q.life - q.age) / 400);
            ctx.translate(q.x, q.y);
            ctx.rotate(q.r);
            ctx.fillStyle = q.color;
            const s = q.size;
            if (typeof q.shape === 'function') q.shape(ctx, s);
            else if (q.shape === 'circle') {
              ctx.beginPath();
              ctx.arc(0, 0, s / 2, 0, Math.PI * 2);
              ctx.fill();
            } else if (q.shape === 'star') {
              starPath(ctx, s * 0.7);
              ctx.fill();
            } else {
              ctx.scale(1, Math.cos(q.flip) || 0.01); // it flutters
              if (q.shape === 'ribbon') ctx.fillRect(-s * 0.9, -s / 5, s * 1.8, s * 0.4);
              else ctx.fillRect(-s / 2, -s / 2, s, s);
            }
            ctx.restore();
          }
        }}
      />
    </View>
  );
};
