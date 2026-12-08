// Effects: numbers and words that change with motion (RollingNumber, RollingText, Typewriter, WordRotate), texts in
// gradients (GradientText, ShinyText), Ripple, Shimmer, AnimatedList, confetti(), Background, CompareSlider and Time.
// All of them stay still (or only fade) when the user asks for less motion (reduceMotion).
import {
  animate,
  Canvas,
  Child,
  Context2D,
  createMotion,
  Easing,
  For,
  gesture,
  Image,
  MaybeSignal,
  measureText,
  onFrame,
  Style,
  Text,
  TextStyle,
  TouchPoint,
  View,
  ViewStyle,
} from 'lupine.native.core';
import { Accessor, blendColor, createEffect, createMemo, createSignal, onCleanup, untrack, withAlpha } from 'lupine.core';
import * as icons from 'lupine.core/icons';
import { formatNumber, relativeRefresh, relativeTime } from './format';
import { t } from './i18n';
import { Icon } from './icons';
import { Burst, FadeIn, Particles, ParticlesHandle, reduceMotion } from './motion';
import { openOverlay } from './overlay';
import { col, theme } from './theme';
import { Color, Str, val } from './ui';

type Box = Style<ViewStyle>;
const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
const num = (v: unknown, fallback: number) => (typeof v === 'number' ? v : fallback);
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

// ---- numbers and words

const digits = range(10);
/**
 * A number whose digits roll to the new value like the wheels of a counter. format: how it is written (default
 * formatNumber: 1,234). Its value as a text is in `${testID}-value`.
 */
export const RollingNumber = (p: { value: MaybeSignal<number>; format?: (value: number) => string; duration?: number; style?: Style<TextStyle>; testID?: string }) => {
  const size = num(p.style?.fontSize, 28);
  const h = num(p.style?.lineHeight, Math.round(size * 1.25));
  const text = createMemo(() => (p.format ?? formatNumber)(val(p.value)));
  const duration = reduceMotion() ? 0 : p.duration ?? 800;
  const look: Style<TextStyle> = { color: col('text'), fontWeight: '600', ...p.style, fontSize: size, lineHeight: h, height: h };
  // places from the right: the ones stay the ones when the number gets longer
  const places = createMemo(() => range(text().length).reverse());
  const Place = (q: { from: number }) => {
    const char = () => text()[text().length - 1 - q.from] ?? '';
    const digit = createMemo(() => (/\d/.test(char()) ? Number(char()) : -1));
    const isDigit = createMemo(() => digit() >= 0);
    return () =>
      isDigit() ? (
        <View style={{ height: h, overflow: 'hidden' }}>
          <View transition={duration} style={{ translateY: () => -Math.max(0, digit()) * h }}>
            {digits.map((d) => <Text style={{ ...look, textAlign: 'center' }}>{String(d)}</Text>)}
          </View>
        </View>
      ) : (
        <Text style={look}>{char}</Text>
      );
  };
  return (
    <View testID={p.testID} style={{ flexDirection: 'row', alignSelf: 'flex-start' }}>
      <For each={places}>{(from) => <Place from={from} />}</For>
      <Text testID={p.testID && `${p.testID}-value`} style={{ position: 'absolute', left: 0, top: 0, opacity: 0, fontSize: 1 }}>{text}</Text>
    </View>
  );
};

/** A text whose changed letters roll in from below, one after another (a departure board). */
export const RollingText = (p: { text: Str; duration?: number; stagger?: number; style?: Style<TextStyle>; testID?: string }) => {
  const size = num(p.style?.fontSize, 24);
  const h = num(p.style?.lineHeight, Math.round(size * 1.3));
  const chars = createMemo(() => [...val(p.text)]);
  const look: Style<TextStyle> = { color: col('text'), ...p.style, fontSize: size, lineHeight: h, height: h };
  const places = createMemo(() => range(chars().length));
  const Place = (q: { at: number }) => {
    const char = () => chars()[q.at] ?? '';
    const [now, setNow] = createSignal(untrack(char));
    const [old, setOld] = createSignal('');
    const t = createMotion(1);
    createEffect(() => {
      const c = char();
      untrack(() => {
        if (c === now()) return;
        setOld(now());
        setNow(c);
        if (reduceMotion()) return;
        t.set(0);
        t.to(1, { duration: p.duration ?? 380, delay: q.at * (p.stagger ?? 35), easing: Easing.easeOut });
      });
    });
    const shown = (c: string) => (c === ' ' ? ' ' : c);
    return (
      <View style={{ height: h, overflow: 'hidden' }}>
        <View style={{ translateY: () => (1 - t()) * h }}><Text style={look}>{() => shown(now())}</Text></View>
        <View style={{ position: 'absolute', left: 0, top: 0, translateY: () => -t() * h }}><Text style={look}>{() => (t() < 1 ? shown(old()) : '')}</Text></View>
      </View>
    );
  };
  return (
    <View testID={p.testID} style={{ flexDirection: 'row', alignSelf: 'flex-start' }}>
      <For each={places}>{(at) => <Place at={at} />}</For>
      <Text testID={p.testID && `${p.testID}-value`} style={{ position: 'absolute', left: 0, top: 0, opacity: 0, fontSize: 1 }}>{() => chars().join('')}</Text>
    </View>
  );
};

export interface TypewriterProps {
  /** one text, or several in turn */
  texts: MaybeSignal<string | string[]>;
  /** ms for a letter, default 70 */
  speed?: number;
  /** ms to delete a letter, default 35 */
  deleteSpeed?: number;
  /** ms a whole text stays, default 1600 */
  pause?: number;
  /** begin again after the last text (default true when there are several) */
  loop?: boolean;
  /** the character of the caret, or false for none; default '|' */
  caret?: string | false;
  caretColor?: Color;
  /** after the last text (without loop) */
  onDone?: () => void;
  style?: Style<TextStyle>;
  testID?: string;
}
/** Texts typed letter by letter, with a blinking caret; several are typed, deleted and typed in turn. */
export const Typewriter = (p: TypewriterProps) => {
  const [shown, setShown] = createSignal('');
  const [blink, setBlink] = createSignal(true);
  const still = reduceMotion();
  if (p.caret !== false && !still) {
    const timer = setInterval(() => setBlink(!blink()), 530);
    onCleanup(() => clearInterval(timer));
  }
  createEffect(() => {
    const texts = [val(p.texts)].flat();
    const loop = p.loop ?? texts.length > 1;
    const pause = p.pause ?? 1600;
    let timer: ReturnType<typeof setTimeout> | undefined;
    onCleanup(() => clearTimeout(timer));
    let i = 0;
    let n = 0;
    let deleting = false;
    const next = (ms: number) => (timer = setTimeout(step, ms));
    const last = () => i === texts.length - 1 && !loop;
    function step() {
      const chars = [...(texts[i] ?? '')];
      if (still) {
        // whole texts in turn
        setShown(texts[i] ?? '');
        if (last()) return p.onDone?.();
        i = (i + 1) % texts.length;
        return texts.length > 1 && next(pause + chars.length * (p.speed ?? 70));
      }
      if (!deleting) {
        if (n < chars.length) {
          setShown(chars.slice(0, ++n).join(''));
          return next((p.speed ?? 70) * (0.6 + Math.random() * 0.8));
        }
        if (last()) return p.onDone?.();
        deleting = true;
        return next(pause);
      }
      if (n > 0) {
        setShown(chars.slice(0, --n).join(''));
        return next(p.deleteSpeed ?? 35);
      }
      deleting = false;
      i = (i + 1) % texts.length;
      next(300);
    }
    untrack(() => setShown(''));
    next(still ? 0 : 200);
  });
  const caretColor = () => val(p.caretColor ?? theme().c.primary);
  return (
    <Text testID={p.testID} style={{ fontSize: 22, color: col('text'), ...p.style }}>
      {shown}
      {p.caret !== false && <Text style={{ color: () => (blink() ? caretColor() : 'rgba(0,0,0,0)') }}>{p.caret ?? '|'}</Text>}
    </Text>
  );
};

/** Words that take turns: <Text>Apps for </Text><WordRotate words={['iOS', 'Android', 'the web']} />. */
export const WordRotate = (p: { words: MaybeSignal<string[]>; interval?: number; effect?: 'fade' | 'slide' | 'zoom' | 'flip'; duration?: number; style?: Style<TextStyle>; testID?: string }) => {
  const size = num(p.style?.fontSize, 22);
  const h = Math.round(size * 1.3);
  const [index, setIndex] = createSignal(0);
  const [before, setBefore] = createSignal(-1);
  const t = createMotion(1);
  const word = (i: number) => {
    const list = val(p.words);
    return i < 0 || !list.length ? '' : list[i % list.length];
  };
  const timer = setInterval(() => {
    if (val(p.words).length < 2) return;
    setBefore(index());
    setIndex((index() + 1) % val(p.words).length);
    t.set(0);
    t.to(1, { duration: p.duration ?? 450, easing: Easing.easeOut });
  }, p.interval ?? 2200);
  onCleanup(() => clearInterval(timer));
  const effect = reduceMotion() ? 'fade' : p.effect ?? 'slide';
  /** 1: there, 0: away; coming: from below, going: up */
  const look = (v: () => number, coming: boolean): Box =>
    effect === 'slide'
      ? { opacity: v, translateY: () => (1 - v()) * h * 0.8 * (coming ? 1 : -1) }
      : effect === 'zoom'
        ? { opacity: v, scale: () => (coming ? 0.5 + v() * 0.5 : 1 + (1 - v()) * 0.4) }
        : effect === 'flip'
          ? // turns over on its horizontal axis: the new word comes up from behind
            { opacity: () => (v() > 0.05 ? 1 : 0), rotateX: () => (1 - v()) * (coming ? -90 : 90) }
          : { opacity: v };
  const textLook: Style<TextStyle> = { fontSize: size, lineHeight: h, fontWeight: '700', color: col('primary'), ...p.style };
  return (
    <View testID={p.testID} style={{ alignSelf: 'flex-start', overflow: effect === 'slide' ? 'hidden' : 'visible' }}>
      <View style={look(t, true)}><Text testID={p.testID && `${p.testID}-word`} style={textLook}>{() => word(index())}</Text></View>
      {/* as wide as the widest word: nothing beside it moves, and the word going away isn't cut */}
      <View style={{ height: 0, overflow: 'hidden' }}>{() => val(p.words).map((w) => <Text style={textLook}>{w}</Text>)}</View>
      <View style={{ position: 'absolute', left: 0, top: 0, ...look(() => 1 - t(), false) }}><Text style={textLook}>{() => (t() < 1 ? word(before()) : '')}</Text></View>
    </View>
  );
};

// ---- texts in gradients

interface GradientTextBase {
  text: Str;
  /** default 32 */
  size?: number;
  weight?: number;
  /** a family of fonts; default that of the platform */
  family?: string;
  style?: Style<TextStyle>;
  testID?: string;
}
/** 0..1, over and over in `ms` (always 0 with less motion) */
const cycle = (ms: number | false | undefined): Accessor<number> => {
  const [phase, setPhase] = createSignal(0);
  if (ms && !reduceMotion()) onFrame((now) => setPhase((now % ms) / ms));
  return phase;
};
const weightOf = (w?: number) => String(w ?? 700) as TextStyle['fontWeight'];
/** the colors around a circle: the color at t (0..1, the end is the start again) */
const around = (list: string[], t: number) => {
  const n = list.length;
  if (n < 2) return list[0] ?? '#000000';
  const at = (((t % 1) + 1) % 1) * n;
  const i = Math.floor(at);
  return blendColor(list[i % n], list[(i + 1) % n], at - i);
};

/**
 * Text in a gradient: <GradientText text='Lupine' colors={['#1677ff', '#ff2d55']} />. move: the colors flow along it,
 * once in so many ms. A Text with textGradient: it wraps and can be selected like any text.
 */
export const GradientText = (p: GradientTextBase & { colors?: MaybeSignal<string[]>; angle?: number; move?: number | false }) => {
  const phase = cycle(p.move);
  const colors = () => val(p.colors ?? [theme().c.primary, '#a855f7', '#ff2d55']);
  const gradient = () => {
    const list = colors();
    const angle = p.angle ?? 90;
    if (!p.move || list.length < 2) return `linear-gradient(${angle}deg, ${list.join(', ')})`;
    // flowing: the colors at 7 places along the line, moved by the phase (it goes round without a seam)
    const shift = phase();
    const stops = Array.from({ length: 7 }, (_, i) => `${around(list, i / 6 / 2 - shift)} ${Math.round((i / 6) * 100)}%`);
    return `linear-gradient(${angle}deg, ${stops.join(', ')})`;
  };
  return (
    <Text testID={p.testID} style={{ fontSize: p.size ?? 32, fontWeight: weightOf(p.weight), fontFamily: p.family, color: () => colors()[0], textGradient: gradient, ...p.style }}>
      {p.text}
    </Text>
  );
};

/** Text with a light that runs over it, once in `duration` ms (a Text with textGradient). */
export const ShinyText = (p: GradientTextBase & { color?: Color; shine?: Color; duration?: number }) => {
  const phase = cycle(p.duration ?? 2600);
  const base = () => val(p.color ?? theme().c.textTertiary);
  const gradient = () => {
    if (reduceMotion()) return undefined;
    const shine = val(p.shine ?? (theme().mode === 'dark' ? '#ffffff' : theme().c.text));
    // a band of 30 % that crosses it; a third of the time it waits outside
    const x = -30 + phase() * 1.5 * 160;
    const at = (v: number) => `${Math.round(Math.max(0, Math.min(100, v)))}%`;
    return `linear-gradient(100deg, ${base()} 0%, ${base()} ${at(x - 15)}, ${shine} ${at(x)}, ${base()} ${at(x + 15)}, ${base()} 100%)`;
  };
  return (
    <Text testID={p.testID} style={{ fontSize: p.size ?? 32, fontWeight: weightOf(p.weight), fontFamily: p.family, color: base, textGradient: gradient, ...p.style }}>
      {p.text}
    </Text>
  );
};

// ---- touches and light

/**
 * A pressable area with the ripple of Android: a circle grows from where it is touched, cut by the corners of the area
 * (borderRadius in style).
 */
export const Ripple = (p: { onPress?: () => void; onLongPress?: () => void; color?: Color; duration?: number; disabled?: MaybeSignal<boolean>; style?: Box; testID?: string; children?: Child }) => {
  interface Wave {
    x: number;
    y: number;
    r: number;
    released: Accessor<boolean>;
    release: () => void;
  }
  const [waves, setWaves] = createSignal<readonly Wave[]>([]);
  const [box, setBox] = createSignal({ width: 0, height: 0 });
  let current: Wave | null = null;
  const duration = p.duration ?? 450;
  const off = () => (p.disabled === undefined ? false : val(p.disabled));
  const start = (pt: TouchPoint) => {
    current?.release();
    const { width, height } = untrack(box);
    const r = Math.max(Math.hypot(pt.x, pt.y), Math.hypot(width - pt.x, pt.y), Math.hypot(pt.x, height - pt.y), Math.hypot(width - pt.x, height - pt.y));
    const [released, setReleased] = createSignal(false);
    const wave: Wave = { x: pt.x, y: pt.y, r, released, release: () => setReleased(true) };
    current = wave;
    setWaves([...untrack(waves), wave]);
  };
  const end = () => {
    current?.release();
    current = null;
  };
  const WaveView = ({ wave: w }: { wave: Wave }) => {
    const still = reduceMotion();
    const grow = createMotion(still ? 1 : 0.15);
    const fade = createMotion(still ? 0 : 1);
    if (!still) grow.to(1, { duration, easing: Easing.easeOut });
    else fade.to(1, { duration: 120 });
    createEffect(() => {
      if (!w.released()) return;
      untrack(() => fade.to(0, { duration: 350, delay: still ? 80 : 60 }).finished.then(() => setWaves(waves().filter((x) => x !== w))));
    });
    const color = () => val(p.color ?? theme().c.text);
    return (
      <View
        style={{
          position: 'absolute', left: w.x - w.r, top: w.y - w.r, width: w.r * 2, height: w.r * 2, borderRadius: w.r,
          backgroundColor: color, scale: grow, opacity: () => fade() * (theme().mode === 'dark' ? 0.22 : 0.14),
        }}
      />
    );
  };
  return (
    <View
      testID={p.testID} feedback={false}
      onLayout={(l) => setBox({ width: l.width, height: l.height })}
      onTouch={(e) => {
        if (off()) return;
        if (e.type === 'start' && e.touches.length === 1) start(e.point);
        else if (e.type === 'end' || e.type === 'cancel') end();
      }}
      onPress={() => !off() && p.onPress?.()}
      onLongPress={p.onLongPress && (() => !off() && p.onLongPress!())}
      style={{ overflow: 'hidden', ...p.style }}
    >
      {p.children}
      <View pointerEvents='none' style={fill}>
        <For each={waves}>{(w) => <WaveView wave={w} />}</For>
      </View>
    </View>
  );
};

/** A band of light that moves over what is in it, again and again: for skeletons and things that load. */
export const Shimmer = (p: { on?: MaybeSignal<boolean>; duration?: number; color?: Color; style?: Box; testID?: string; children?: Child }) => {
  const [width, setWidth] = createSignal(0);
  const x = createMotion(0);
  const on = () => p.on === undefined || val(p.on);
  createEffect(() => {
    if (!on() || !width() || reduceMotion()) return;
    untrack(() => animate({ from: 0, to: 1, duration: p.duration ?? 1500, easing: Easing.easeInOut, loop: true, onUpdate: x.set }));
  });
  const band = () => Math.max(80, width() * 0.6);
  const color = () => val(p.color ?? (theme().mode === 'dark' ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.75)'));
  return (
    <View testID={p.testID} onLayout={(l) => setWidth(l.width)} style={{ overflow: 'hidden', ...p.style }}>
      {p.children}
      <View
        pointerEvents='none'
        style={{
          position: 'absolute', top: 0, bottom: 0, left: 0, width: band, opacity: () => (on() && !reduceMotion() ? 1 : 0),
          translateX: () => -band() + x() * (width() + band()),
          backgroundImage: () => `linear-gradient(90deg, rgba(255,255,255,0) 0%, ${color()} 50%, rgba(255,255,255,0) 100%)`,
        }}
      />
    </View>
  );
};

// ---- lists

export interface AnimatedListProps<T> {
  /** the items (a signal: items added later come in too); or children instead */
  each?: Accessor<readonly T[]> | readonly T[];
  /** a row for each item; or the rows themselves */
  children: ((item: T, index: Accessor<number>) => Child) | Child;
  /** ms between two items that come at the same time, default 70 */
  stagger?: number;
  from?: 'top' | 'bottom' | 'left' | 'right';
  distance?: number;
  duration?: number;
  style?: Box;
  testID?: string;
}
/** Rows that come in one after another (FadeIn, each a little later): <AnimatedList each={items}>{(item) => …}</AnimatedList>. */
export const AnimatedList = <T,>(p: AnimatedListProps<T>) => {
  const stagger = p.stagger ?? 70;
  // the items made at about the same time (the first ones, a page loaded) come in one after another
  let batch = -1;
  let inBatch = 0;
  const delay = () => {
    const now = Date.now();
    if (now - batch > 40) [batch, inBatch] = [now, 0];
    return inBatch++ * stagger;
  };
  const wrap = (c: Child) => <FadeIn from={p.from ?? 'bottom'} distance={p.distance ?? 16} duration={p.duration ?? 350} delay={delay()}>{c}</FadeIn>;
  const rows = p.each
    ? <For each={p.each}>{(item: T, i: Accessor<number>) => wrap((p.children as (item: T, index: Accessor<number>) => Child)(item, i))}</For>
    : [p.children].flat().map((c) => wrap(c as Child));
  return <View testID={p.testID} style={{ gap: 8, ...p.style }}>{rows}</View>;
};

// ---- confetti

/**
 * Confetti over everything, at once: confetti(); confetti({ kind: 'cannons' }); confetti({ kind: 'rain', duration: 3000 }).
 * Burst options (colors, count, shapes …) as in Particles. Returns a function that takes it away. Nothing with less motion.
 */
export const confetti = (o: Burst & { kind?: 'burst' | 'cannons' | 'rain'; duration?: number; rate?: number } = {}): (() => void) => {
  if (reduceMotion()) return () => {};
  const { kind = 'burst', duration = 2500, rate = 70, ...burst } = o;
  return openOverlay((done) => {
    const [raining, setRaining] = createSignal(kind === 'rain' ? rate : 0);
    const stopRain = setTimeout(() => setRaining(0), duration);
    const gone = setTimeout(done, (kind === 'rain' ? duration : 0) + (burst.life?.[1] ?? 2600) + 2500);
    onCleanup(() => (clearTimeout(stopRain), clearTimeout(gone)));
    const ready = (h: ParticlesHandle) => {
      if (kind === 'burst') h.burst({ y: 0.45, count: 120, speed: [300, 950], ...burst });
      else if (kind === 'cannons') {
        h.burst({ x: 0, y: 0.95, angle: -62, spread: 25, count: 80, speed: [700, 1300], ...burst });
        h.burst({ x: 1, y: 0.95, angle: -118, spread: 25, count: 80, speed: [700, 1300], ...burst });
      }
    };
    const rain: Burst = kind === 'rain' ? { angle: 90, spread: 25, speed: [80, 260], gravity: 260, drag: 0.7, life: [4000, 6000], ...burst } : {};
    return <Particles ref={ready} rate={raining} {...rain} />;
  });
};

// ---- backgrounds

export interface BackgroundProps {
  /** dots (default), grid, linear and radial (gradients), aurora (soft colors that move slowly) */
  kind?: 'dots' | 'grid' | 'linear' | 'radial' | 'aurora';
  /** of the dots and lines; default the color of borders */
  color?: Color;
  /** of the gradients and the aurora */
  colors?: MaybeSignal<string[]>;
  /** between dots and lines, default 20 */
  gap?: number;
  /** of a dot, default 1.5 */
  size?: number;
  /** of a linear gradient, as in CSS (180: from the top down) */
  angle?: number;
  /** dots and lines fade towards the edges */
  fade?: boolean;
  style?: Box;
  testID?: string;
  children?: Child;
}
/** What is drawn behind content (a canvas, cheap): <Background kind='dots' fade style={{ height: 200 }}>…</Background>. */
export const Background = (p: BackgroundProps) => {
  const kind = p.kind ?? 'dots';
  const colors = () => {
    const primary = theme().c.primary;
    const fallback = kind === 'aurora' ? ['#22d3a6', '#3b82f6', '#a855f7', '#ec4899'] : kind === 'radial' ? [withAlpha(primary, 0.35), withAlpha(primary, 0)] : [withAlpha(primary, 0.3), withAlpha('#a855f7', 0.08)];
    return val(p.colors ?? fallback);
  };
  const phase = cycle(kind === 'aurora' ? 24000 : false);
  const draw = (ctx: Context2D, s: { width: number; height: number }) => {
    const { width: w, height: h } = s;
    const gap = p.gap ?? 20;
    if (kind === 'dots' || kind === 'grid') {
      ctx.fillStyle = ctx.strokeStyle = val(p.color ?? theme().c.border);
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (kind === 'dots') {
        const r = p.size ?? 1.5;
        for (let y = gap / 2; y < h; y += gap)
          for (let x = gap / 2; x < w; x += gap) {
            ctx.moveTo(x + r, y);
            ctx.arc(x, y, r, 0, Math.PI * 2);
          }
        ctx.fill();
      } else {
        for (let x = 0.5; x < w; x += gap) (ctx.moveTo(x, 0), ctx.lineTo(x, h));
        for (let y = 0.5; y < h; y += gap) (ctx.moveTo(0, y), ctx.lineTo(w, y));
        ctx.stroke();
      }
      // fade: lighter towards the edges, a gradient that takes them away (destination-out)
      if (p.fade) {
        const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(0.3, 'rgba(0,0,0,0)');
        g.addColorStop(1, 'rgba(0,0,0,1)');
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.globalAlpha = 1;
    } else if (kind === 'radial') {
      const list = colors();
      const g = ctx.createRadialGradient(w / 2, h * 0.35, 0, w / 2, h * 0.35, Math.hypot(w, h) * 0.6);
      list.forEach((c, i) => g.addColorStop(list.length > 1 ? i / (list.length - 1) : 0, c));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    } else if (kind === 'aurora') {
      const t = phase() * Math.PI * 2;
      const list = colors();
      const r = Math.max(w, h) * 0.6;
      list.forEach((c, i) => {
        // each color drifts on a circle of its own
        const a = t * (i % 2 ? 1 : -1) + (i * Math.PI * 2) / list.length;
        const x = w * (0.5 + 0.35 * Math.cos(a + i));
        const y = h * (0.5 + 0.3 * Math.sin(a * 1.3 + i * 2));
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, withAlpha(c, 0.55));
        g.addColorStop(1, withAlpha(c, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      });
    }
  };
  const linear = kind === 'linear';
  return (
    <View
      testID={p.testID}
      style={{
        overflow: 'hidden', ...(linear ? { backgroundImage: () => `linear-gradient(${p.angle ?? 180}deg, ${colors().join(', ')})` } : null), ...p.style,
      }}
    >
      {!linear && (
        <View pointerEvents='none' style={fill}>
          <Canvas style={{ flex: 1 }} draw={(ctx, s) => (phase(), draw(ctx, s))} />
        </View>
      )}
      {p.children}
    </View>
  );
};

// ---- before and after

export interface CompareSliderProps {
  /** pictures (an address) or anything else: before on the left (top), after on the right (bottom) */
  before: string | Child;
  after: string | Child;
  /** where the line is, 0..1 (default 0.5); a signal: it follows */
  value?: MaybeSignal<number>;
  onChange?: (value: number) => void;
  /** the line goes across, before is above it */
  vertical?: boolean;
  /** words in the corners, default Before and After; false: none */
  labels?: [Str, Str] | false;
  /** of the whole, default 4 / 3 (without a height) */
  aspectRatio?: number;
  style?: Box;
  testID?: string;
}
/** Two pictures one over the other, and a line to drag between them: what changed. */
export const CompareSlider = (p: CompareSliderProps) => {
  const vertical = !!p.vertical;
  const [box, setBox] = createSignal({ width: 0, height: 0 });
  const [at, setAt] = createSignal(untrack(() => val(p.value ?? 0.5)));
  createEffect(() => p.value !== undefined && setAt(val(p.value)));
  const move = (pt: TouchPoint) => {
    const b = untrack(box);
    const v = Math.min(1, Math.max(0, vertical ? pt.y / (b.height || 1) : pt.x / (b.width || 1)));
    setAt(v);
    p.onChange?.(v);
  };
  const layer = (c: string | Child) => (typeof c === 'string' ? <Image src={c} resizeMode='cover' style={{ width: '100%', height: '100%' }} /> : c);
  const split = () => at() * (vertical ? box().height : box().width);
  const label = (text: Str, end: boolean) => (
    <View pointerEvents='none' style={{ position: 'absolute', ...(vertical ? { left: 10, ...(end ? { bottom: 10 } : { top: 10 }) } : { top: 10, ...(end ? { right: 10 } : { left: 10 }) }), paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: 'rgba(0,0,0,0.45)' }}>
      <Text style={{ fontSize: 12, fontWeight: '600', color: '#ffffff' }}>{text}</Text>
    </View>
  );
  const labels = p.labels === false ? null : p.labels ?? [() => t('ln.before', 'Before'), () => t('ln.after', 'After')];
  const knob = 34;
  return (
    <View
      testID={p.testID} feedback={false} grabTouches={vertical ? 'y' : 'x'}
      onLayout={(l) => setBox({ width: l.width, height: l.height })}
      onTouch={gesture({ slop: 2, axis: vertical ? 'y' : 'x', onTap: move, onPan: move })}
      style={{ overflow: 'hidden', borderRadius: 10, backgroundColor: col('hover'), ...(p.style?.height === undefined ? { aspectRatio: p.aspectRatio ?? 4 / 3 } : null), ...p.style }}
    >
      <View pointerEvents='none' style={fill}>{layer(p.after)}</View>
      <View pointerEvents='none' style={{ position: 'absolute', left: 0, top: 0, overflow: 'hidden', ...(vertical ? { right: 0, height: split } : { bottom: 0, width: split }) }}>
        <View style={{ position: 'absolute', left: 0, top: 0, width: () => box().width, height: () => box().height }}>{layer(p.before)}</View>
      </View>
      {labels && label(labels[0], false)}
      {labels && label(labels[1], true)}
      <View
        pointerEvents='none' testID={p.testID && `${p.testID}-line`}
        style={{ position: 'absolute', backgroundColor: '#ffffff', ...(vertical ? { left: 0, right: 0, height: 2, top: () => split() - 1 } : { top: 0, bottom: 0, width: 2, left: () => split() - 1 }) }}
      />
      <View
        pointerEvents='none'
        style={{
          position: 'absolute', width: knob, height: knob, borderRadius: knob / 2, backgroundColor: '#ffffff', boxShadow: '0 1px 4px rgba(0,0,0,0.35)',
          flexDirection: vertical ? 'column' : 'row', alignItems: 'center', justifyContent: 'center',
          ...(vertical ? { left: () => box().width / 2 - knob / 2, top: () => split() - knob / 2 } : { top: () => box().height / 2 - knob / 2, left: () => split() - knob / 2 }),
        }}
      >
        <Icon name={vertical ? icons.chevronUp : icons.chevronLeft} size={13} color='#333333' strokeWidth='bold' />
        <Icon name={vertical ? icons.chevronDown : icons.chevronRight} size={13} color='#333333' strokeWidth='bold' />
      </View>
    </View>
  );
};

// ---- time

/** '3 minutes ago', 'in 2 days' (relativeTime), and it keeps itself up to date. words: never Intl (see relativeTime). */
export const Time = (p: { date: MaybeSignal<Date | number | string>; words?: boolean; style?: Style<TextStyle>; testID?: string }) => {
  const [now, setNow] = createSignal(Date.now());
  createEffect(() => {
    const d = val(p.date);
    const time = d instanceof Date ? d.getTime() : typeof d === 'number' ? d : Date.parse(d);
    const timer = setTimeout(() => setNow(Date.now()), relativeRefresh(time - now()));
    onCleanup(() => clearTimeout(timer));
  });
  return <Text testID={p.testID} style={{ fontSize: 14, color: col('textSecondary'), ...p.style }}>{() => relativeTime(val(p.date), { now: now(), words: p.words })}</Text>;
};
