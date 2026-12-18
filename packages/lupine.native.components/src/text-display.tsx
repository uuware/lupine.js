// Texts that show something: Countdown (and createCountdown), TextEllipsis (cut to some lines, with more / less),
// Highlight (words marked in a text), NoticeBar (a line of news that scrolls, or several that come one after another)
// and Marquee (a line that moves only when it doesn't fit: a title).
import { appState, Child, createMotion, MaybeSignal, onFrame, Repeat, Style, Text, TextStyle, View, ViewStyle } from 'lupine.native.core';
import { Accessor, createEffect, createMemo, createSignal, onCleanup, runWithOwner, untrack } from 'lupine.core';
import * as icons from 'lupine.core/icons';
import { withAlpha } from './color';
import { Tone, toneColors } from './display';
import { tr } from './i18n';
import { Icon, IconName } from './icons';
import { reduceMotion } from './motion';
import { col } from './theme';
import { Color, Str, val } from './ui';

type Box = Style<ViewStyle>;

// ---- countdown

/** a time split into its units; total: all of it in ms */
export interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  ms: number;
  total: number;
}
export const splitTime = (ms: number): CountdownParts => {
  const total = Math.max(0, Math.floor(ms));
  return {
    total,
    days: Math.floor(total / 86400000),
    hours: Math.floor(total / 3600000) % 24,
    minutes: Math.floor(total / 60000) % 60,
    seconds: Math.floor(total / 1000) % 60,
    ms: total % 1000,
  };
};

/** a piece of a formatted time: a number of a unit, or the text between */
export interface TimePiece {
  text: string;
  unit: boolean;
}
const tokens = /\[([^\]]*)\]|D+|H+|m+|s+|S+/g;
const sizes: { [unit: string]: number } = { D: 86400000, H: 3600000, m: 60000, s: 1000 };

/**
 * A time in pieces by a format: D days, H hours, m minutes, s seconds, S tenths (SS hundredths, SSS ms); two letters
 * pad to two digits; [text] is text. A unit that isn't there goes into the next smaller one ('mm:ss' of 2 hours is 120:00).
 */
export const formatTimePieces = (format: string, ms: number): TimePiece[] => {
  const has = (u: string) => format.replace(/\[[^\]]*\]/g, '').includes(u);
  let rest = Math.max(0, Math.floor(ms));
  const value: { [unit: string]: number } = {};
  for (const u of ['D', 'H', 'm', 's'])
    if (has(u)) {
      value[u] = Math.floor(rest / sizes[u]);
      rest -= value[u] * sizes[u];
    }
  const pieces: TimePiece[] = [];
  const text = (s: string) => {
    if (!s) return;
    const last = pieces[pieces.length - 1];
    if (last && !last.unit) last.text += s;
    else pieces.push({ text: s, unit: false });
  };
  let at = 0;
  for (const m of format.matchAll(tokens)) {
    text(format.slice(at, m.index));
    at = m.index! + m[0].length;
    if (m[1] !== undefined) {
      text(m[1]);
      continue;
    }
    const u = m[0][0];
    const n = m[0].length;
    const s = u === 'S' ? String(Math.floor(rest / 10 ** (3 - Math.min(n, 3)))).padStart(Math.min(n, 3), '0') : String(value[u]).padStart(n, '0');
    pieces.push({ text: s, unit: true });
  }
  text(format.slice(at));
  return pieces;
};
/** formatCountdown('HH:mm:ss', 3723000) is '01:02:03'; see formatTimePieces */
export const formatCountdown = (format: string, ms: number) => formatTimePieces(format, ms).map((p) => p.text).join('');

export interface CountdownOptions {
  /** the end: a Date or a time in ms (Date.now()) */
  to?: MaybeSignal<Date | number>;
  /** or how long, in ms */
  ms?: MaybeSignal<number>;
  /** the time left changes with every frame, not every second */
  millisecond?: boolean;
  /** stops it while true */
  paused?: MaybeSignal<boolean>;
  /** it came to 0 (not when it starts at 0) */
  onEnd?: () => void;
}
export interface CountdownControl {
  start(): void;
  pause(): void;
  /** back to the whole time (or to `to` again); it runs unless paused */
  reset(): void;
}
export interface CountdownState extends CountdownControl {
  /** ms left; in seconds (not millisecond) rounded up to whole seconds: 3, 2, 1, then 0 is the end */
  remaining: Accessor<number>;
  parts: Accessor<CountdownParts>;
  running: Accessor<boolean>;
  ended: Accessor<boolean>;
}

/** The time left to an end, as signals: const c = createCountdown({ ms: 60000, onEnd }); c.parts().seconds, c.pause() */
export const createCountdown = (o: CountdownOptions): CountdownState => {
  const full = () => {
    if (o.to === undefined) return val(o.ms ?? 0);
    const to = val(o.to);
    return (typeof to === 'number' ? to : to.getTime()) - Date.now();
  };
  const shown = (ms: number) => (o.millisecond ? ms : Math.ceil(ms / 1000) * 1000);
  let left = Math.max(0, untrack(full));
  let deadline = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopFrames: (() => void) | undefined;
  const [remaining, setRemaining] = createSignal(shown(left));
  const [running, setRunning] = createSignal(false);
  const stopTimer = () => {
    clearTimeout(timer);
    stopFrames?.();
    timer = stopFrames = undefined;
  };
  const tick = () => {
    left = Math.max(0, deadline - Date.now());
    setRemaining(shown(left));
    if (left > 0) {
      // when the second shown changes
      if (!o.millisecond) timer = setTimeout(tick, ((left - 1) % 1000) + 1);
      return;
    }
    stopTimer();
    setRunning(false);
    o.onEnd?.();
  };
  const start = () => {
    if (running() || left <= 0) return;
    // to a time: it goes on to it (the time paused is gone)
    deadline = o.to === undefined ? Date.now() + left : Date.now() + Math.max(0, untrack(full));
    setRunning(true);
    if (o.millisecond) stopFrames = runWithOwner(null, () => onFrame(tick));
    tick();
  };
  const pause = () => {
    if (!running()) return;
    left = Math.max(0, deadline - Date.now());
    stopTimer();
    setRunning(false);
    setRemaining(shown(left));
  };
  const reset = () => {
    stopTimer();
    setRunning(false);
    left = Math.max(0, untrack(full));
    setRemaining(shown(left));
    if (!untrack(() => val(o.paused ?? false))) start();
  };
  onCleanup(stopTimer);
  // again when the end changes
  createEffect(() => {
    if (o.to !== undefined) val(o.to);
    else val(o.ms ?? 0);
    untrack(reset);
  });
  if (o.paused !== undefined)
    createEffect(() => {
      const paused = val(o.paused!);
      untrack(() => (paused ? pause() : start()));
    });
  const parts = createMemo(() => splitTime(remaining()));
  return { remaining, parts, running, ended: () => remaining() <= 0, start, pause, reset };
};

export interface CountdownProps extends CountdownOptions {
  /** 'HH:mm:ss' (default; with millisecond 'HH:mm:ss.SS'), 'mm:ss', 'D [days] HH:mm:ss' ..., or a function */
  format?: string | ((parts: CountdownParts) => string);
  /** each number in a box (a format, not a function) */
  blocks?: boolean;
  /** of the text */
  style?: Style<TextStyle>;
  /** of a box */
  blockStyle?: Box;
  /** of the numbers in the boxes (default white) and of the boxes (default primary) */
  color?: Color;
  blockColor?: Color;
  /** start, pause and reset from outside */
  ref?: (control: CountdownControl) => void;
  testID?: string;
}

/**
 * Counts down to a time or for a while: <Countdown ms={90000} format='mm:ss' onEnd={...} />,
 * <Countdown to={new Date(2027, 0, 1)} format='D [days] HH:mm:ss' blocks />. Blocks: testID-0, testID-1 ... are the pieces.
 */
export const Countdown = (p: CountdownProps) => {
  const c = createCountdown(p);
  p.ref?.({ start: c.start, pause: c.pause, reset: c.reset });
  const format = p.format ?? (p.millisecond ? 'HH:mm:ss.SS' : 'HH:mm:ss');
  const textStyle: Style<TextStyle> = { fontSize: 16, color: col('text'), ...p.style };
  if (typeof format === 'function') return <Text testID={p.testID} style={textStyle}>{() => format(c.parts())}</Text>;
  if (!p.blocks) return <Text testID={p.testID} style={textStyle}>{() => formatCountdown(format, c.remaining())}</Text>;
  // the pieces of a format are always the same: only their texts change
  const pieces = createMemo(() => formatTimePieces(format, c.remaining()));
  const fg = p.color ?? '#ffffff';
  const size = (p.style?.fontSize as number) ?? 16;
  return (
    <View testID={p.testID} style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4 }}>
      {untrack(pieces).map((piece, i) =>
        piece.unit ? (
          <View style={{ minWidth: size * 1.75, height: size * 1.75, paddingHorizontal: 4, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: p.blockColor ?? col('primary'), ...p.blockStyle }}>
            <Text testID={p.testID && `${p.testID}-${i}`} style={{ ...textStyle, fontWeight: '600', color: fg }}>{() => pieces()[i]?.text ?? ''}</Text>
          </View>
        ) : (
          <Text testID={p.testID && `${p.testID}-${i}`} style={{ ...textStyle, fontWeight: '600', color: p.blockColor ?? col('primary') }}>{() => pieces()[i]?.text ?? ''}</Text>
        ),
      )}
    </View>
  );
};

// ---- ellipsis

export interface TextEllipsisProps {
  text: Str;
  /** default 2 */
  lines?: number;
  /** the texts of the toggle (default "more", "less") */
  expandText?: Str;
  collapseText?: Str;
  /** open or not from outside (with onToggle); else it keeps that itself */
  expanded?: MaybeSignal<boolean>;
  onToggle?: (expanded: boolean) => void;
  /** where the toggle is, default right */
  toggleAlign?: 'left' | 'right';
  style?: Style<TextStyle>;
  toggleStyle?: Style<TextStyle>;
  testID?: string;
}

/**
 * A text cut to some lines; "more" opens it and "less" cuts it again, only when it is longer:
 * <TextEllipsis text={long} lines={3} />. The whole text and the cut one are laid out unseen to compare their heights.
 */
export const TextEllipsis = (p: TextEllipsisProps) => {
  const lines = p.lines ?? 2;
  const [own, setOwn] = createSignal(false);
  const open = () => (p.expanded === undefined ? own() : val(p.expanded));
  const [full, setFull] = createSignal(0);
  const [cut, setCut] = createSignal(0);
  const longer = () => full() > cut() + 1;
  const toggle = () => {
    const next = !open();
    setOwn(next);
    p.onToggle?.(next);
  };
  const style: Style<TextStyle> = { fontSize: 15, color: col('text'), ...p.style };
  const unseen = (n: number, set: (h: number) => void) => (
    <View pointerEvents='none' style={{ position: 'absolute', left: 0, right: 0, top: 0, opacity: 0 }}>
      <Text numberOfLines={n} style={style} onLayout={(l) => set(l.height)}>{p.text}</Text>
    </View>
  );
  return (
    <View testID={p.testID} style={{ alignSelf: 'stretch' }}>
      <View>
        <Text testID={p.testID && `${p.testID}-text`} numberOfLines={() => (open() ? 0 : lines)} style={style}>{p.text}</Text>
        {unseen(0, setFull)}
        {unseen(lines, setCut)}
      </View>
      {() =>
        longer() ? (
          <Text
            testID={p.testID && `${p.testID}-toggle`} onPress={toggle}
            style={{ alignSelf: p.toggleAlign === 'left' ? 'flex-start' : 'flex-end', paddingVertical: 2, fontSize: (style.fontSize as number) ?? 15, color: col('link'), ...p.toggleStyle }}
          >
            {() => val(open() ? (p.collapseText ?? tr('ln.less', 'less')) : (p.expandText ?? tr('ln.more', 'more')))}
          </Text>
        ) : null
      }
    </View>
  );
};

// ---- highlight

/** a piece of a text: one that matches a word, or one between */
export interface TextMatch {
  text: string;
  match: boolean;
}
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A text in pieces at the words (case-insensitive unless caseSensitive); longer words first ('cat', 'category'). */
export const splitMatches = (text: string, words: string | readonly string[], caseSensitive = false): TextMatch[] => {
  const list = (typeof words === 'string' ? [words] : [...words]).filter((w) => w.length > 0).sort((a, b) => b.length - a.length);
  if (!text) return [];
  if (!list.length) return [{ text, match: false }];
  const re = new RegExp(list.map(escape).join('|'), caseSensitive ? 'g' : 'gi');
  const out: TextMatch[] = [];
  let at = 0;
  for (const m of text.matchAll(re)) {
    if (m.index! > at) out.push({ text: text.slice(at, m.index), match: false });
    out.push({ text: m[0], match: true });
    at = m.index! + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at), match: false });
  return out;
};

export interface HighlightProps {
  text: Str;
  /** a word or several (may be a signal: a search) */
  words: MaybeSignal<string | readonly string[]>;
  caseSensitive?: boolean;
  /** of the marks: the color (default primary) and a background */
  color?: Color;
  backgroundColor?: Color;
  /** more of the marks (default fontWeight 600) */
  markStyle?: Style<TextStyle>;
  /** of the whole text */
  style?: Style<TextStyle>;
  numberOfLines?: number;
  /** a mark was pressed: its text */
  onPressMark?: (text: string) => void;
  testID?: string;
}

/** A text with the words in it marked: <Highlight text='Signals make it fast' words={['signal', 'fast']} /> */
export const Highlight = (p: HighlightProps) => {
  const pieces = () => splitMatches(val(p.text), val(p.words), p.caseSensitive);
  const mark: Style<TextStyle> = { color: p.color ?? col('primary'), fontWeight: '600', ...(p.backgroundColor ? { backgroundColor: p.backgroundColor } : null), ...p.markStyle };
  return (
    <Text testID={p.testID} numberOfLines={p.numberOfLines} style={{ fontSize: 15, color: col('text'), ...p.style }}>
      {/* a <Text> around the pieces: a text of parts that change; with onPressMark the rest of it does nothing when pressed */}
      <Text onPress={p.onPressMark ? () => {} : undefined}>
        {() => pieces().map((x) => (x.match ? <Text style={mark} onPress={p.onPressMark && (() => p.onPressMark!(x.text))}>{x.text}</Text> : x.text))}
      </Text>
    </Text>
  );
};

// ---- notice bar

export interface NoticeBarProps {
  text?: Str;
  /** several messages, each one coming from below after `interval` */
  items?: MaybeSignal<readonly string[]>;
  /** default a megaphone; false: none */
  icon?: IconName | false;
  /** default warning; see Tag */
  tone?: MaybeSignal<Tone>;
  color?: Color;
  background?: Color;
  /** a long text: 'auto' scrolls it when it is longer than the bar (default), true always, false cuts it with … */
  scrollable?: boolean | 'auto';
  /** all of the text on several lines (it doesn't scroll) */
  wrap?: boolean;
  /** px per second, default 50 */
  speed?: number;
  /** ms before it scrolls, default 1000 */
  delay?: number;
  /** again and again (default), or once */
  loop?: boolean;
  /** ms that each of the items is shown, default 3000 */
  interval?: number;
  /** an x; it hides itself unless visible is given */
  closable?: boolean;
  onClose?: () => void;
  visible?: MaybeSignal<boolean>;
  /** a chevron at the right */
  link?: boolean;
  /** the index of the item shown (0 without items) */
  onPress?: (index: number) => void;
  /** anything at the right, before the x */
  right?: Child;
  style?: Box;
  testID?: string;
}

/** The text moves left when it is wider than its box: first from where it is, then again and again from the right. */
const Scrolling = (p: { text: Str; style: Style<TextStyle>; always: boolean; speed: number; delay: number; loop: boolean; testID?: string }) => {
  const [box, setBox] = createSignal(0);
  const [width, setWidth] = createSignal(0);
  const [height, setHeight] = createSignal(0);
  const [x, setX] = createSignal(0);
  const moving = () => width() > 0 && (p.always || (box() > 0 && width() > box() + 1));
  createEffect(() => {
    setX(0);
    if (!moving()) return;
    const w = width();
    const round = box() + w;
    let first = 0;
    const stop = untrack(() =>
      onFrame((now) => {
        first ||= now;
        const gone = ((now - first - p.delay) * p.speed) / 1000;
        if (gone <= 0) return;
        if (gone < w) setX(-gone);
        else if (!p.loop) {
          setX(0);
          stop();
        } else setX(box() - ((gone - w) % round));
      }),
    );
    onCleanup(stop);
  });
  return (
    <View onLayout={(l) => setBox(l.width)} style={{ flex: 1, height: () => height() || 20, overflow: 'hidden' }}>
      {/* wide, so that the text is on one line in its own width */}
      <View style={{ position: 'absolute', left: 0, top: 0, width: 8000, flexDirection: 'row', translateX: x }}>
        <Text testID={p.testID} numberOfLines={1} onLayout={(l) => (setWidth(l.width), setHeight(l.height))} style={p.style}>{p.text}</Text>
      </View>
    </View>
  );
};

/** One item after another, from below. */
const Cycling = (p: { items: MaybeSignal<readonly string[]>; style: Style<TextStyle>; interval: number; index: Accessor<number>; setIndex: (i: number) => void; testID?: string }) => {
  const [height, setHeight] = createSignal(0);
  const y = createMotion(0);
  const list = () => val(p.items);
  createEffect(() => {
    const n = list().length;
    if (untrack(p.index) >= n) p.setIndex(0);
    if (n < 2) return;
    const timer = setInterval(() => {
      y.to(-(untrack(height) || 20), { duration: 400 }).finished.then((ended) => {
        if (!ended) return;
        p.setIndex((untrack(p.index) + 1) % untrack(list).length);
        y.set(0);
      });
    }, p.interval);
    onCleanup(() => clearInterval(timer));
  });
  const item = (by: number) => () => {
    const all = list();
    return all.length ? all[(p.index() + by) % all.length] : '';
  };
  return (
    <View style={{ flex: 1, height: () => height() || 20, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, translateY: y }}>
        <Text testID={p.testID} numberOfLines={1} onLayout={(l) => setHeight(l.height)} style={p.style}>{item(0)}</Text>
        <Text numberOfLines={1} style={p.style}>{item(1)}</Text>
      </View>
    </View>
  );
};

/**
 * A bar with a notice: <NoticeBar text='...' closable /> scrolls a long text; <NoticeBar items={[...]} /> shows one
 * after another; wrap shows all of it. testIDs: testID, testID-text (the text, or the item shown), testID-close.
 */
export const NoticeBar = (p: NoticeBarProps) => {
  const [closed, setClosed] = createSignal(false);
  const shown = () => (p.visible === undefined ? !closed() : val(p.visible));
  const colors = () => toneColors(val(p.tone ?? 'warning'));
  const fg = () => (p.color ? val(p.color) : colors()[0]);
  const [index, setIndex] = createSignal(0);
  const style: Style<TextStyle> = { fontSize: 14, color: fg };
  const id = p.testID && `${p.testID}-text`;
  const scrollable = p.scrollable ?? 'auto';
  const body = () => {
    if (p.items !== undefined) return <Cycling items={p.items} style={style} interval={p.interval ?? 3000} index={index} setIndex={setIndex} testID={id} />;
    if (p.wrap) return <Text testID={id} style={{ ...style, flex: 1, paddingVertical: 2 }}>{p.text}</Text>;
    if (scrollable === false) return <Text testID={id} numberOfLines={1} style={{ ...style, flex: 1 }}>{p.text}</Text>;
    return <Scrolling text={p.text ?? ''} style={style} always={scrollable === true} speed={p.speed ?? 50} delay={p.delay ?? 1000} loop={p.loop ?? true} testID={id} />;
  };
  return () =>
    shown() ? (
      <View
        testID={p.testID} onPress={p.onPress && (() => p.onPress!(index()))}
        style={{ flexDirection: 'row', alignItems: p.wrap ? 'flex-start' : 'center', gap: 8, minHeight: 40, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: () => (p.background ? val(p.background) : colors()[1]), ...p.style }}
      >
        {p.icon !== false && <Icon name={p.icon || icons.megaphone} size={18} color={fg} />}
        {body()}
        {p.right}
        {p.link && <Icon name={icons.chevronRight} size={16} color={fg} />}
        {p.closable && (
          <View
            testID={p.testID && `${p.testID}-close`}
            onPress={() => {
              setClosed(true);
              p.onClose?.();
            }}
            style={{ padding: 2 }}
          >
            <Icon name={icons.x} size={16} color={fg} />
          </View>
        )}
      </View>
    ) : null;
};


// ---- marquee

export interface MarqueeProps {
  text: Str;
  /** points a second, default 30 */
  speed?: number;
  /** ms that it rests at its start before each pass, default 1800 */
  pause?: number;
  /** the space between its end and its start that comes again, default twice the font size */
  gap?: number;
  /** the color behind it (#rrggbb): the edges fade into it where the text goes out of the box */
  fade?: Color;
  /** false stops it at its start (its page is not on screen, ...). It also stops while the app is in the background. */
  running?: MaybeSignal<boolean>;
  /** the text: font, color, ... */
  textStyle?: Style<TextStyle>;
  /** the box. The text doesn't make it wider: in a row give it flex: 1 (or a width) */
  style?: Box;
  testID?: string;
}

/**
 * A line of text that moves left only when it doesn't fit in its box: it rests at its start, goes on to its end, and
 * its start comes right behind it again, after a gap. A text that fits stays still. testIDs: testID (the box),
 * testID-text.
 */
export const Marquee = (p: MarqueeProps) => {
  const textStyle: Style<TextStyle> = { fontSize: 15, color: col('text'), ...p.textStyle };
  const [box, setBox] = createSignal(0);
  const [width, setWidth] = createSignal(0);
  const [height, setHeight] = createSignal(0);
  const gap = () => p.gap ?? Math.round(2 * (Number(val(textStyle.fontSize as MaybeSignal<number>)) || 15));
  const moves = () => box() > 0 && width() > box() + 0.5;
  const FADE = 12;
  const speed = () => p.speed ?? 30;
  // the platform moves it, with no JavaScript in its frames: it rests at its start, goes left by its width and the gap
  // (where the start that came behind is: the same picture), and rests there again
  const pass = createMemo((): Repeat | null => {
    val(p.text); // a new text starts at its start
    if (!moves() || (p.running !== undefined && !val(p.running)) || appState() !== 'active' || reduceMotion()) return null;
    const round = width() + gap();
    return { prop: 'translateX', from: 0, to: -round, duration: (round / speed()) * 1000, rest: p.pause ?? 1800 };
  });
  // the left edge while text goes under it: in and out as the text moves FADE points, at the times of the passes
  const [under, setUnder] = createSignal(false);
  const ramp = () => Math.round((FADE / speed()) * 1000);
  createEffect(() => {
    const r = pass();
    setUnder(false);
    if (!r || !p.fade) return;
    const start = Date.now();
    const rest = r.rest ?? 0;
    const round = rest + r.duration;
    const out = round - untrack(ramp);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const next = () => {
      const at = (Date.now() - start) % round;
      const inside = at >= rest && at < out;
      setUnder(inside);
      timer = setTimeout(next, Math.max(16, inside ? out - at : at < rest ? rest - at : round - at + rest));
    };
    next();
    onCleanup(() => clearTimeout(timer));
  });
  const edge = (side: 'left' | 'right') => (
      <View
        pointerEvents='none'
        transition={side === 'left' ? ramp : undefined}
        style={{
          position: 'absolute', top: 0, bottom: 0, width: FADE, [side]: 0, display: () => (moves() ? 'flex' : 'none'),
          // the left edge only while text goes under it: at rest the first letter is all there
          opacity: side === 'left' ? () => (under() ? 1 : 0) : 1,
          backgroundImage: () => `linear-gradient(${side === 'left' ? 90 : 270}deg, ${val(p.fade!)} 0%, ${withAlpha(val(p.fade!), 0)} 100%)`,
        }}
      />
  );
  return (
    <View testID={p.testID} onLayout={(l) => setBox(l.width)} style={{ height: () => height() || 20, overflow: 'hidden', ...p.style }}>
      {/* wide, so that the text is on one line in its whole width (in the box it would be cut short) */}
      <View repeat={pass} style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 8000, flexDirection: 'row', alignItems: 'center' }}>
        <Text testID={p.testID && `${p.testID}-text`} numberOfLines={1} onLayout={(l) => (setWidth(l.width), setHeight(l.height))} style={textStyle}>{p.text}</Text>
        <Text numberOfLines={1} style={{ ...textStyle, marginLeft: gap, display: () => (moves() ? 'flex' : 'none') }}>{p.text}</Text>
      </View>
      {p.fade && edge('left')}
      {p.fade && edge('right')}
    </View>
  );
};
