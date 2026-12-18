import { Canvas, Child, clipboard, createTween, gesture, MaybeSignal, Style, Text, TouchEvent, View, ViewStyle } from 'lupine.native.core';
import { createMemo, createSignal, onCleanup, untrack } from 'lupine.core';
import { t } from './i18n';
import { col, theme } from './theme';
import { Color, Icon, Str, val } from './ui';
import type { IconName } from './icons';
import * as icons from 'lupine.core/icons';

type Box = Style<ViewStyle>;

export interface Option<T> {
  label: Str;
  value: T;
  icon?: IconName;
  disabled?: boolean;
  /** a second line (cards, lists) */
  description?: Str;
  /** options with the same group are under a header with this text (Select) */
  group?: Str;
}
/** ['a', 'b'] or [{ label, value }] */
export type Options<T> = readonly (T | Option<T>)[];
export const toOptions = <T,>(list: Options<T>): Option<T>[] => list.map((o) => (typeof o === 'object' && o !== null ? (o as Option<T>) : { label: String(o), value: o as T }));

export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
/** To multiples of step from min, without the noise of floating point numbers. */
export const snapTo = (v: number, min: number, max: number, step = 0) => clamp(+(step > 0 ? Math.round((v - min) / step) * step + min : v).toFixed(6), min, max);

const raised = () => (theme().mode === 'dark' ? theme().c.textTertiary : theme().c.bgElevated);
const shadow = '0 1px 4px rgba(0,0,0,0.2)';

export const SegmentedControl = <T extends string | number>(p: { options: Options<T>; value: MaybeSignal<T>; onChange: (value: T) => void; style?: Box; testID?: string }) => {
  const options = toOptions(p.options);
  const index = () => Math.max(0, options.findIndex((o) => o.value === val(p.value)));
  return (
    <View testID={p.testID} style={{ height: 32, borderRadius: 9, padding: 2, backgroundColor: col('separator'), ...p.style }}>
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <View
          transition={180} pointerEvents='none'
          style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: `${100 / options.length}%`, borderRadius: 7, boxShadow: shadow, backgroundColor: raised, translateX: () => `${index() * 100}%` }}
        />
        {options.map((o, i) => (
          <View testID={p.testID && `${p.testID}-${o.value}`} feedback={false} onPress={() => p.onChange(o.value)} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
            <Text numberOfLines={1} style={{ fontSize: 13, color: col('text'), fontWeight: () => (index() === i ? '600' : '400') }}>{o.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
};

export const Stepper = (p: {
  value: MaybeSignal<number>; onChange: (value: number) => void; min?: number; max?: number; step?: number; format?: (value: number) => string; testID?: string;
}) => {
  const { min = -Infinity, max = Infinity, step = 1 } = p;
  const button = (name: 'minus' | 'plus', by: number, off: () => boolean) => (
    <View testID={p.testID && `${p.testID}-${name}`} onPress={() => p.onChange(clamp(+(val(p.value) + by).toFixed(6), min, max))} style={{ width: 44, height: 32, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={name === 'minus' ? icons.minus : icons.plus} size={18} color={() => theme().c[off() ? 'textDisabled' : 'text']} />
    </View>
  );
  return (
    <View testID={p.testID} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Text testID={p.testID && `${p.testID}-value`} style={{ minWidth: 28, fontSize: 17, textAlign: 'right', color: col('textSecondary') }}>{() => (p.format ? p.format(val(p.value)) : String(val(p.value)))}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: 8, backgroundColor: col('separator') }}>
        {button('minus', -step, () => val(p.value) <= min)}
        <View style={{ width: 1, height: 18, backgroundColor: col('textDisabled') }} />
        {button('plus', step, () => val(p.value) >= max)}
      </View>
    </View>
  );
};

type ChipsProps<T> = { options: Options<T>; style?: Box; testID?: string } & (
  | { multiple?: false; value: MaybeSignal<T | null>; onChange: (value: T) => void }
  | { multiple: true; value: MaybeSignal<readonly T[]>; onChange: (value: T[]) => void }
);
/** One or several of a few options. */
export const Chips = <T extends string | number>(p: ChipsProps<T>) => {
  const on = (v: T) => (p.multiple ? val(p.value).includes(v) : val(p.value) === v);
  const press = (v: T) => {
    if (!p.multiple) return p.onChange(v);
    const list = val(p.value);
    p.onChange(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  };
  return (
    <View testID={p.testID} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, ...p.style }}>
      {toOptions(p.options).map((o) => {
        const color = () => theme().c[on(o.value) ? 'onPrimary' : 'text'];
        return (
          <View
            testID={p.testID && `${p.testID}-${o.value}`} onPress={() => press(o.value)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 13, borderRadius: 16, backgroundColor: () => theme().c[on(o.value) ? 'primary' : 'separator'] }}
          >
            {o.icon && <Icon name={o.icon} size={16} color={color} />}
            <Text style={{ fontSize: 14, color, fontWeight: () => (on(o.value) ? '600' : '400') }}>{o.label}</Text>
          </View>
        );
      })}
    </View>
  );
};

const choice = (p: { label?: Str; mark: Child; disabled?: MaybeSignal<boolean>; onPress: () => void; testID?: string; children?: Child }) => (
  <View
    testID={p.testID} onPress={() => !val(p.disabled) && p.onPress()}
    style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, alignSelf: 'flex-start', opacity: () => (val(p.disabled) ? 0.4 : 1) }}
  >
    {p.mark}
    {p.label && <Text style={{ flexShrink: 1, fontSize: 16, color: col('text') }}>{p.label}</Text>}
    {p.children}
  </View>
);

export const Checkbox = (p: { value: MaybeSignal<boolean>; onChange: (value: boolean) => void; label?: Str; disabled?: MaybeSignal<boolean>; testID?: string; children?: Child }) => {
  const on = () => val(p.value);
  return choice({
    ...p,
    onPress: () => p.onChange(!on()),
    mark: (
      <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', borderColor: () => theme().c[on() ? 'primary' : 'inputBorder'], backgroundColor: () => theme().c[on() ? 'primary' : 'inputBg'] }}>
        <View transition={120} style={{ opacity: () => (on() ? 1 : 0), scale: () => (on() ? 1 : 0.4) }}><Icon name={icons.check} size={16} color={col('onPrimary')} /></View>
      </View>
    ),
  });
};

export const Radio = (p: { on: MaybeSignal<boolean>; onPress: () => void; label?: Str; disabled?: MaybeSignal<boolean>; testID?: string; children?: Child }) =>
  choice({
    ...p,
    mark: (
      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', borderColor: () => theme().c[val(p.on) ? 'primary' : 'inputBorder'], backgroundColor: col('inputBg') }}>
        <View transition={120} style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: col('primary'), opacity: () => (val(p.on) ? 1 : 0), scale: () => (val(p.on) ? 1 : 0.3) }} />
      </View>
    ),
  });

/** cards: each option is a ChoiceCard (with its description and icon) */
export const RadioGroup = <T extends string | number>(p: { options: Options<T>; value: MaybeSignal<T | null>; onChange: (value: T) => void; horizontal?: boolean; cards?: boolean; testID?: string }) => (
  <View testID={p.testID} style={groupStyle(p)}>
    {toOptions(p.options).map((o) =>
      p.cards ? (
        <RadioCard {...cardOf(o, p.horizontal)} on={() => val(p.value) === o.value} onPress={() => p.onChange(o.value)} testID={p.testID && `${p.testID}-${o.value}`} />
      ) : (
        <Radio label={o.label} disabled={o.disabled} on={() => val(p.value) === o.value} onPress={() => p.onChange(o.value)} testID={p.testID && `${p.testID}-${o.value}`} />
      )
    )}
  </View>
);

const groupStyle = (p: { horizontal?: boolean; cards?: boolean }): Box =>
  p.horizontal ? { flexDirection: 'row', flexWrap: 'wrap', gap: p.cards ? 10 : 18 } : p.cards ? { gap: 10 } : {};
const cardOf = <T,>(o: Option<T>, horizontal?: boolean) => ({ title: o.label, description: o.description, icon: o.icon, disabled: o.disabled, style: horizontal ? { flexGrow: 1, flexBasis: 140 } : undefined });

/** A list of check boxes. min, max: how many may be checked (the others can't be pressed then). cards: ChoiceCards. */
export const CheckboxGroup = <T extends string | number>(p: {
  options: Options<T>; value: MaybeSignal<readonly T[]>; onChange: (value: T[]) => void; horizontal?: boolean; cards?: boolean; min?: number; max?: number; testID?: string;
}) => {
  const options = toOptions(p.options);
  const on = (v: T) => val(p.value).includes(v);
  // in the order of the options
  const toggle = (v: T) => p.onChange(options.map((o) => o.value).filter((x) => (x === v ? !on(v) : on(x))));
  const off = (o: Option<T>) => () => !!o.disabled || (on(o.value) ? val(p.value).length <= (p.min ?? 0) : val(p.value).length >= (p.max ?? Infinity));
  return (
    <View testID={p.testID} style={groupStyle(p)}>
      {options.map((o) =>
        p.cards ? (
          <CheckboxCard {...cardOf(o, p.horizontal)} disabled={off(o)} value={() => on(o.value)} onChange={() => toggle(o.value)} testID={p.testID && `${p.testID}-${o.value}`} />
        ) : (
          <Checkbox label={o.label} disabled={off(o)} value={() => on(o.value)} onChange={() => toggle(o.value)} testID={p.testID && `${p.testID}-${o.value}`} />
        )
      )}
    </View>
  );
};

export interface ChoiceCardProps {
  title: Str;
  description?: Str;
  icon?: IconName;
  disabled?: MaybeSignal<boolean>;
  style?: Box;
  testID?: string;
  children?: Child;
}
/** A bordered card that is chosen (its border and background in the primary color), with a mark in the corner. */
export const ChoiceCard = (p: ChoiceCardProps & { on: MaybeSignal<boolean>; onPress: () => void; mark?: 'check' | 'radio' | 'none' }) => {
  const on = () => val(p.on);
  const mark = p.mark ?? 'check';
  return (
    <View
      testID={p.testID} onPress={() => !val(p.disabled) && p.onPress()}
      style={{
        flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, borderRadius: 12, borderWidth: 1.5,
        borderColor: () => theme().c[on() ? 'primary' : 'border'], backgroundColor: () => theme().c[on() ? 'primaryBg' : 'bgElevated'], opacity: () => (val(p.disabled) ? 0.45 : 1), ...p.style,
      }}
    >
      {p.icon && (
        <View style={{ width: 36, height: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: () => theme().c[on() ? 'primary' : 'separator'] }}>
          <Icon name={p.icon} size={20} color={() => theme().c[on() ? 'onPrimary' : 'textSecondary']} />
        </View>
      )}
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={{ fontSize: 16, fontWeight: '600', color: col('text') }}>{p.title}</Text>
        {p.description && <Text style={{ fontSize: 13, color: col('textSecondary') }}>{p.description}</Text>}
        {p.children}
      </View>
      {mark !== 'none' && (
        <View
          style={{
            width: 20, height: 20, borderRadius: mark === 'radio' ? 10 : 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center',
            borderColor: () => theme().c[on() ? 'primary' : 'inputBorder'], backgroundColor: () => theme().c[on() ? 'primary' : 'inputBg'],
          }}
        >
          <View transition={120} style={{ opacity: () => (on() ? 1 : 0), scale: () => (on() ? 1 : 0.4) }}>
            {mark === 'radio' ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: col('onPrimary') }} /> : <Icon name={icons.check} size={14} color={col('onPrimary')} />}
          </View>
        </View>
      )}
    </View>
  );
};
export const CheckboxCard = (p: ChoiceCardProps & { value: MaybeSignal<boolean>; onChange: (value: boolean) => void }) => <ChoiceCard {...p} on={p.value} onPress={() => p.onChange(!val(p.value))} />;
export const RadioCard = (p: ChoiceCardProps & { on: MaybeSignal<boolean>; onPress: () => void }) => <ChoiceCard {...p} mark='radio' />;

// ---- sliders

const thumb = 26;

/** What a finger on a track means: 0..1. A page is scrolled by one that starts on it. */
export const trackGesture = (p: { width: () => number; onStart?: () => void; onMove: (at: number) => void; onEnd?: () => void }) => {
  const at = (x: number) => clamp((x - thumb / 2) / Math.max(1, p.width() - thumb), 0, 1);
  return gesture({ axis: 'x', onStart: p.onStart, onPan: (f) => p.onMove(at(f.x)), onTap: (f) => p.onMove(at(f.x)), onEnd: p.onEnd });
};
export const trackThumb = (p: { at: () => number; width: () => number; color?: Color }) => (
  <View
    pointerEvents='none'
    style={{ position: 'absolute', top: 7, left: 0, width: thumb, height: thumb, borderRadius: thumb / 2, backgroundColor: '#ffffff', boxShadow: '0 1px 5px rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center', translateX: () => p.at() * Math.max(0, p.width() - thumb) }}
  >
    {p.color && <View style={{ width: thumb - 8, height: thumb - 8, borderRadius: thumb / 2, backgroundColor: p.color }} />}
  </View>
);

/** Values under a track: [0, 50, 100] (their text is format's), or { value, label } (without a label only a tick). */
export type SliderMarks = readonly (number | { value: number; label?: Str })[];
export interface SliderLook {
  marks?: SliderMarks;
  /** a small tick at every step (up to 100 of them) */
  ticks?: boolean;
  /** the value above the thumb: while it is moved (true), or always */
  bubble?: boolean | 'always';
  format?: (value: number) => string;
}

/** The track of MarkSlider and RangeSlider. from, to: its filled part (0..1); onMove: start is the first of a touch. */
const SliderTrack = (p: SliderLook & {
  min: number; max: number; step: number; values: () => readonly number[]; from: () => number; to: () => number; color?: Color; disabled?: MaybeSignal<boolean>;
  onMove: (at: number, start: boolean) => void; onEnd?: () => void; testID?: string;
}) => {
  const [width, setWidth] = createSignal(0);
  const [moving, setMoving] = createSignal(false);
  const at = (v: number) => (v - p.min) / (p.max - p.min || 1);
  const text = (v: number) => (p.format || String)(v);
  const marks = (p.marks || []).map((m) => (typeof m === 'number' ? { value: m, label: text(m) as Str } : m));
  const ticks = p.ticks && p.step > 0 && (p.max - p.min) / p.step <= 100 ? Array.from({ length: Math.round((p.max - p.min) / p.step) + 1 }, (_, i) => +(p.min + i * p.step).toFixed(6)) : [];
  const dots = [...new Set([...ticks, ...marks.map((m) => m.value)])];
  const filled = (v: number) => at(v) >= p.from() - 1e-9 && at(v) <= p.to() + 1e-9;
  const thumbX = (v: number) => thumb / 2 + at(v) * Math.max(0, width() - thumb);
  let start = false;
  const touch = trackGesture({
    width,
    onStart: () => (start = true),
    onMove: (to) => {
      setMoving(true);
      p.onMove(to, start);
      start = false;
    },
    onEnd: () => {
      setMoving(false);
      p.onEnd?.();
    },
  });
  const count = untrack(p.values).length;
  return (
    <View style={{ paddingTop: p.bubble ? 30 : 0, opacity: () => (val(p.disabled) ? 0.5 : 1) }}>
      {p.bubble &&
        Array.from({ length: count }, (_, i) => (
          <View
            pointerEvents='none' testID={p.testID && `${p.testID}-bubble-${i}`}
            style={{ position: 'absolute', top: 0, left: 0, width: 64, height: 26, alignItems: 'center', opacity: () => (p.bubble === 'always' || moving() ? 1 : 0), translateX: () => thumbX(p.values()[i]) - 32 }}
          >
            <View style={{ height: 24, minWidth: 28, paddingHorizontal: 7, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: col('text') }}>
              <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '600', color: col('bg') }}>{() => text(p.values()[i])}</Text>
            </View>
          </View>
        ))}
      <View testID={p.testID} grabTouches='x' onLayout={(l) => setWidth(l.width)} style={{ height: 40, justifyContent: 'center' }} onTouch={(e) => !val(p.disabled) && touch(e)}>
        <View pointerEvents='none' style={{ height: 4, marginHorizontal: thumb / 2, borderRadius: 2, backgroundColor: col('border') }}>
          <View style={{ position: 'absolute', top: 0, bottom: 0, borderRadius: 2, backgroundColor: p.color ?? col('primary'), left: () => `${p.from() * 100}%`, width: () => `${(p.to() - p.from()) * 100}%` }} />
          {dots.map((v) => (
            <View style={{ position: 'absolute', top: -1, left: `${at(v) * 100}%`, width: 6, height: 6, marginLeft: -3, borderRadius: 3, backgroundColor: () => (filled(v) ? val(p.color ?? theme().c.primary) : theme().c.textTertiary) }} />
          ))}
        </View>
        {Array.from({ length: count }, (_, i) => trackThumb({ at: () => at(p.values()[i]), width }))}
      </View>
      {marks.some((m) => m.label) && (
        <View pointerEvents='none' style={{ height: 18, marginHorizontal: thumb / 2 }}>
          {marks.map(
            (m) =>
              m.label && (
                <View style={{ position: 'absolute', top: 0, left: `${at(m.value) * 100}%`, width: 64, marginLeft: -32, alignItems: 'center' }}>
                  <Text numberOfLines={1} testID={p.testID && `${p.testID}-mark-${m.value}`} style={{ fontSize: 12, color: col('textSecondary') }}>{m.label}</Text>
                </View>
              )
          )}
        </View>
      )}
    </View>
  );
};

/** One thumb on a track drawn here (not the platform's Slider), with marks, ticks and a bubble with the value. */
export const MarkSlider = (p: SliderLook & {
  value: MaybeSignal<number>; onChange: (value: number) => void; min?: number; max?: number; step?: number; color?: Color; disabled?: MaybeSignal<boolean>; onEnd?: () => void; testID?: string;
}) => {
  const { min = 0, max = 100, step = 0 } = p;
  return (
    <SliderTrack
      {...p} min={min} max={max} step={step} values={() => [val(p.value)]} from={() => 0} to={() => (val(p.value) - min) / (max - min || 1)}
      onMove={(to) => {
        const v = snapTo(min + to * (max - min), min, max, step);
        if (v !== val(p.value)) p.onChange(v);
      }}
    />
  );
};

export type Range = readonly [number, number];
/** Two thumbs. With format (and no bubble) both values are above the track. */
export const RangeSlider = (p: SliderLook & {
  value: MaybeSignal<Range>; onChange: (value: [number, number]) => void; min?: number; max?: number; step?: number;
  /** what stays between the thumbs */
  minDistance?: number; color?: Color; disabled?: MaybeSignal<boolean>; onEnd?: () => void; testID?: string;
}) => {
  const { min = 0, max = 100, step = 0, minDistance = 0 } = p;
  const at = (i: 0 | 1) => () => (val(p.value)[i] - min) / (max - min || 1);
  let active: 0 | 1 | null = null;
  const move = (to: number, start: boolean) => {
    if (start) active = null;
    const [a, b] = val(p.value);
    const v = snapTo(min + to * (max - min), min, max, step);
    if (active === null) {
      if (v === a && v === b) return;
      active = v < a ? 0 : v > b ? 1 : v - a <= b - v && a !== b ? 0 : 1; // the nearer one
    }
    const next: [number, number] = active === 0 ? [clamp(v, min, b - minDistance), b] : [a, clamp(v, a + minDistance, max)];
    if (next[0] !== a || next[1] !== b) p.onChange(next);
  };
  const text = (i: 0 | 1) => () => (p.format || String)(val(p.value)[i]);
  return (
    <View style={{ gap: 2 }}>
      {p.format && !p.bubble && (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {([0, 1] as const).map((i) => <Text style={{ fontSize: 13, color: col('textSecondary') }}>{text(i)}</Text>)}
        </View>
      )}
      <SliderTrack {...p} min={min} max={max} step={step} values={() => val(p.value)} from={at(0)} to={at(1)} onMove={move} />
    </View>
  );
};

/**
 * The track of something that plays (a recording, a piece): thin, filled up to where it is, with a small knob. Under the
 * finger it grows (a thicker track, a bigger knob) and follows the finger without moving the thing itself; it goes there
 * when the finger is let go (onSeek), or not at all when the touch is taken away (the page scrolls). value: 0..1.
 * onMove: where the finger is (0..1), null when it is let go: to show the time there meanwhile.
 */
export const SeekBar = (p: {
  value: MaybeSignal<number>;
  onSeek: (value: number) => void;
  onMove?: (value: number | null) => void;
  /** the filled part; the rest of the track; the knob (default: the filled part's color) */
  color?: Color;
  trackColor?: Color;
  knobColor?: Color;
  /** the glow of the knob (a color); default a soft shadow */
  glow?: Color;
  /** the track's thickness at rest and under the finger (3, 8) */
  thin?: number;
  thick?: number;
  /** the knob at rest (0: none) and under the finger (10, 16) */
  knob?: number;
  knobActive?: number;
  /** the height that takes the finger (24) */
  height?: number;
  disabled?: MaybeSignal<boolean>;
  testID?: string;
  style?: ViewStyle;
}) => {
  const [drag, setDrag] = createSignal<number | null>(null);
  const [width, setWidth] = createSignal(0);
  const { thin = 3, thick = 8, knob = 10, knobActive = 16, height = 24 } = p;
  const part = () => clamp(drag() ?? val(p.value), 0, 1);
  const at = (x: number) => clamp(x / Math.max(1, width()), 0, 1);
  const moved = (v: number | null) => {
    setDrag(v);
    p.onMove?.(v);
  };
  const touch = (e: TouchEvent) => {
    if (val(p.disabled) && untrack(drag) === null) return;
    if (e.type === 'start' || e.type === 'move') return moved(at(e.point.x));
    if (e.type !== 'end' && e.type !== 'cancel') return;
    const to = untrack(drag);
    moved(null);
    if (e.type === 'end' && to !== null) p.onSeek(to);
  };
  const active = () => drag() !== null;
  const size = () => (active() ? knobActive : knob);
  const color = () => val(p.color ?? theme().c.primary);
  // following the finger: at once; the value of the thing: a short slide
  const slide = () => (active() ? 0 : 100);
  return (
    <View
      testID={p.testID} grabTouches='x' feedback={false} onLayout={(l) => setWidth(l.width)} onTouch={touch}
      style={{ height, justifyContent: 'center', opacity: () => (val(p.disabled) ? 0.5 : 1), ...p.style }}
    >
      <View pointerEvents='none' style={{ height: () => (active() ? thick : thin), borderRadius: thick / 2, backgroundColor: () => val(p.trackColor ?? theme().c.border), overflow: 'hidden' }}>
        <View transition={slide} style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width, backgroundColor: color, translateX: () => (part() - 1) * width() }} />
      </View>
      <View
        pointerEvents='none' transition={slide}
        style={{
          position: 'absolute', left: 0, top: () => height / 2 - size() / 2, width: size, height: size, borderRadius: () => size() / 2, opacity: () => (size() > 0 ? 1 : 0),
          backgroundColor: () => val(p.knobColor ?? p.color ?? theme().c.primary),
          boxShadow: () => (p.glow ? `0 0 ${active() ? 8 : 4}px ${val(p.glow)}` : '0 1px 3px rgba(0,0,0,0.3)'), translateX: () => part() * width() - size() / 2,
        }}
      />
    </View>
  );
};

// ---- display

const percent =(v: number) => `${Math.round(clamp(v, 0, 1) * 100)}%`;

/** Slanted stripes over a bar of `height`; animated: they move (the platform moves them: drawn once, a little wider) */
const Stripes = (p: { animated?: boolean; height: number }) => {
  const w = Math.max(8, p.height);
  return (
    <Canvas
      repeat={p.animated ? { prop: 'translateX', from: 0, to: 2 * w, duration: 900 } : null}
      style={{ position: 'absolute', top: 0, left: -2 * w, right: 0, bottom: 0 }}
      draw={(ctx, { width, height }) => {
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        for (let x = 0; x < width + w; x += 2 * w) {
          ctx.beginPath();
          ctx.moveTo(x, height);
          ctx.lineTo(x + w, 0);
          ctx.lineTo(x + 2 * w, 0);
          ctx.lineTo(x + w, height);
          ctx.closePath();
          ctx.fill();
        }
      }}
    />
  );
};

/**
 * A bar; value: 0..1. striped (animated: the stripes move), showValue: the percent after the bar, or 'inside' (on the
 * filled part, a higher bar), format: its text. steps: so many segments, those up to the value filled.
 */
export const Progress = (p: {
  value: MaybeSignal<number>; color?: Color; trackColor?: Color; height?: number; striped?: boolean; animated?: boolean; showValue?: boolean | 'inside'; format?: (value: number) => string; steps?: number; style?: Box; testID?: string;
}) => {
  const inside = p.showValue === 'inside';
  const height = p.height ?? (inside ? 18 : p.striped ? 10 : 6);
  const v = () => clamp(val(p.value), 0, 1);
  const label = () => (p.format || percent)(v());
  const value = p.showValue && <Text testID={p.testID && `${p.testID}-text`} numberOfLines={1} style={inside ? { fontSize: 11, fontWeight: '600', color: col('onPrimary') } : { minWidth: 40, textAlign: 'right', fontSize: 13, color: col('textSecondary') }}>{label}</Text>;
  const bar = p.steps ? (
    <View testID={p.testID} style={{ flexDirection: 'row', gap: 4, height, ...(p.showValue ? { flex: 1 } : p.style) }}>
      {Array.from({ length: p.steps }, (_, i) => (
        <View transition={200} style={{ flex: 1, borderRadius: height / 2, backgroundColor: () => (i < Math.round(v() * p.steps!) ? val(p.color ?? theme().c.primary) : val(p.trackColor ?? theme().c.separator)) }} />
      ))}
    </View>
  ) : (
    <View testID={p.testID} style={{ height, borderRadius: height / 2, overflow: 'hidden', backgroundColor: p.trackColor ?? col('separator'), ...(p.showValue && !inside ? { flex: 1 } : p.style) }}>
      <View
        transition={250}
        style={{ width: '100%', height, borderRadius: height / 2, overflow: 'hidden', flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', paddingRight: 7, backgroundColor: p.color ?? col('primary'), translateX: () => `${(v() - 1) * 100}%` }}
      >
        {p.striped && <Stripes animated={p.animated} height={height} />}
        {inside && value}
      </View>
    </View>
  );
  return p.showValue && !inside ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, ...p.style }}>{bar}{value}</View> : bar;
};

/** value: 0..1; the children are in the middle, or with showValue the percent (format: its text) */
export const ProgressRing = (p: {
  value: MaybeSignal<number>; size?: number; width?: number; color?: Color; trackColor?: Color; showValue?: boolean; format?: (value: number) => string; style?: Box; testID?: string; children?: Child;
}) => {
  const { size = 64, width = 6 } = p;
  const shown = createTween(() => clamp(val(p.value), 0, 1), { duration: 350 });
  return (
    <View testID={p.testID} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', ...p.style }}>
      <Canvas
        style={{ position: 'absolute', top: 0, left: 0, width: size, height: size }}
        draw={(ctx) => {
          ctx.lineWidth = width;
          ctx.lineCap = 'round';
          const arc = (color: string, part: number) => {
            ctx.strokeStyle = color;
            ctx.beginPath();
            ctx.arc(size / 2, size / 2, (size - width) / 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * part);
            ctx.stroke();
          };
          arc(val(p.trackColor) ?? theme().c.separator, 1);
          if (shown() > 0) arc(val(p.color) ?? theme().c.primary, shown());
        }}
      />
      {p.children ??
        (p.showValue && (
          <Text testID={p.testID && `${p.testID}-text`} numberOfLines={1} style={{ fontSize: Math.max(10, Math.round(size * 0.22)), fontWeight: '600', color: col('text') }}>
            {() => (p.format || percent)(clamp(val(p.value), 0, 1))}
          </Text>
        ))}
    </View>
  );
};

/** The rating at x in a row of stars (size wide, gap between them): whole stars, or halves; from min to max. */
export const starsAt = (x: number, size: number, gap: number, max: number, half = false, min = 0) => {
  const unit = size + gap;
  const at = x / unit;
  const star = Math.floor(at);
  // in the gap after a star: that star
  const inStar = Math.min(1, ((at - star) * unit) / size);
  const v = half ? star + (inStar <= 0.5 ? 0.5 : 1) : star + 1;
  return clamp(x <= 0 ? min : v, min, max);
};

/**
 * A rating; parts of a star are shown. With onChange it can be pressed, or a finger (a mouse) put on a star and moved
 * along them: value a signal (you keep it), or a number to start from. allowHalf: the left half of a star is half of
 * it. icon: another shape (icons.heart); readonly: not pressed.
 */
export const Stars = (p: {
  value: MaybeSignal<number>; max?: number; size?: number; color?: string; emptyColor?: Color; icon?: IconName; allowHalf?: boolean; readonly?: boolean; onChange?: (value: number) => void; testID?: string;
}) => {
  const { max = 5, size = 22, color = '#f5a623', icon = icons.star } = p;
  // a number (not a signal) with onChange: the stars keep what was pressed themselves
  const fixed = typeof p.value !== 'function';
  const [own, setOwn] = createSignal(fixed ? Number(p.value) || 0 : 0);
  const value = () => (fixed ? own() : val(p.value));
  const set = !p.readonly && p.onChange ? (v: number) => v !== value() && (fixed && setOwn(v), p.onChange!(v)) : undefined;
  // a drag along the stars sets them as it goes; the press at its end is not another one
  let dragged = false;
  const press = set && ((v: number) => (dragged ? (dragged = false) : set(v)));
  const gap = 3;
  const touch =
    set &&
    gesture({
      axis: 'x',
      slop: 3,
      onStart: () => (dragged = false),
      onPan: (g) => {
        dragged = true;
        set(starsAt(g.x, size, gap, max, p.allowHalf, p.allowHalf ? 0.5 : 1));
      },
      // a press elsewhere comes later: forget the drag then
      onEnd: () => setTimeout(() => (dragged = false), 0),
    });
  return (
    <View testID={p.testID} grabTouches={set ? 'x' : undefined} onTouch={touch} style={{ flexDirection: 'row', gap }}>
      {Array.from({ length: max }, (_, i) => (
        <View testID={p.testID && `${p.testID}-${i + 1}`} feedback={!p.allowHalf} onPress={press && (() => press(i + 1))} style={{ width: size, height: size }}>
          <Icon name={icon} size={size} fill color={p.emptyColor ?? col('border')} />
          <View pointerEvents='none' style={{ position: 'absolute', top: 0, left: 0, height: size, overflow: 'hidden', width: () => clamp(value() - i, 0, 1) * size }}>
            <Icon name={icon} size={size} fill color={color} />
          </View>
          {press && p.allowHalf && <View testID={p.testID && `${p.testID}-${i + 0.5}`} feedback={false} onPress={() => press(i + 0.5)} style={{ position: 'absolute', top: 0, left: 0, width: size / 2, height: size }} />}
        </View>
      ))}
    </View>
  );
};

/**
 * What is shown where something is being loaded. animation: pulse (the default), shimmer (a light that passes), or
 * none; circle: a round one of width (or height) 40.
 */
export const Skeleton = (p: { width?: number | `${number}%`; height?: number; radius?: number; circle?: boolean; animation?: 'pulse' | 'shimmer' | 'none'; style?: Box }) => {
  const animation = p.animation ?? 'pulse';
  const side = p.circle ? (typeof p.width === 'number' ? p.width : p.height ?? 40) : 0;
  const size: Box = p.circle ? { width: side, height: side, borderRadius: side / 2 } : { width: p.width ?? '100%', height: p.height ?? 14, borderRadius: p.radius ?? 6 };
  if (animation === 'shimmer') {
    const [width, setWidth] = createSignal(0);
    return (
      <View onLayout={(l) => setWidth(l.width)} style={{ ...size, overflow: 'hidden', backgroundColor: col('border'), opacity: 0.7, ...p.style }}>
        <View
          pointerEvents='none'
          // a light 60 % wide, from just before the start to just after the end (the platform moves it)
          repeat={() => width() > 0 && { prop: 'translateX', from: -0.6 * width(), to: 1.02 * width(), duration: 1300 }}
          style={{
            position: 'absolute', top: 0, bottom: 0, left: 0, width: '60%', opacity: () => (width() > 0 ? 1 : 0),
            backgroundImage: () => (theme().mode === 'dark' ? 'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.14) 50%, rgba(255,255,255,0) 100%)' : 'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.75) 50%, rgba(255,255,255,0) 100%)'),
          }}
        />
      </View>
    );
  }
  return (
    <View
      repeat={animation === 'pulse' ? { prop: 'opacity', from: 0.35, to: 0.9, duration: 750, alternate: true, easing: 'easeInOut' } : null}
      style={{ ...size, backgroundColor: col('border'), opacity: animation === 'none' ? 0.6 : 0.35, ...p.style }}
    />
  );
};

/**
 * Skeletons in the shape of what comes: avatar (a circle and two lines), list (rows of them), card (a picture, a title
 * and lines), paragraph (lines). While loading is true (or without it); then the children.
 */
export const SkeletonPreset = (p: { kind?: 'avatar' | 'list' | 'card' | 'paragraph'; rows?: number; lines?: number; animation?: 'pulse' | 'shimmer' | 'none'; loading?: MaybeSignal<boolean>; style?: Box; testID?: string; children?: Child }) => {
  const a = p.animation;
  const lines = (n: number) => Array.from({ length: n }, (_, i) => <Skeleton animation={a} width={i === n - 1 && n > 1 ? '60%' : '100%'} />);
  const avatar = () => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Skeleton animation={a} circle width={44} />
      <View style={{ flex: 1, gap: 9 }}>
        <Skeleton animation={a} width='40%' />
        <Skeleton animation={a} width='75%' height={12} />
      </View>
    </View>
  );
  const kind = p.kind ?? 'paragraph';
  const body = () => (
    <View testID={p.testID} style={{ gap: 12, ...p.style }}>
      {kind === 'avatar' && [avatar(), p.lines ? lines(p.lines) : null]}
      {kind === 'list' && Array.from({ length: p.rows ?? 3 }, avatar)}
      {kind === 'card' && (
        <View style={{ gap: 12, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: col('separator') }}>
          <Skeleton animation={a} height={120} radius={8} />
          <Skeleton animation={a} width='50%' height={18} />
          {lines(p.lines ?? 2)}
        </View>
      )}
      {kind === 'paragraph' && lines(p.lines ?? 3)}
    </View>
  );
  return p.loading === undefined ? body() : <>{() => (val(p.loading) ? body() : p.children)}</>;
};

/** Copies a text and says so for a moment. Without a label it is only an icon. */
export const CopyButton = (p: { text: Str; label?: Str; size?: number; color?: Color; testID?: string }) => {
  const [done, setDone] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));
  const copy = async () => {
    await clipboard.set(val(p.text));
    setDone(true);
    clearTimeout(timer);
    timer = setTimeout(() => setDone(false), 1500);
  };
  const color = createMemo(() => (done() ? theme().c.success : val(p.color) ?? theme().c.primary));
  return (
    <View testID={p.testID} onPress={copy} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, padding: 6, alignSelf: 'flex-start' }}>
      <Icon name={() => (done() ? icons.check : icons.copy)} size={p.size ?? 18} color={color} />
      {p.label && <Text style={{ fontSize: 15, color }}>{() => (done() ? t('ln.copied', 'Copied') : val(p.label!))}</Text>}
    </View>
  );
};

