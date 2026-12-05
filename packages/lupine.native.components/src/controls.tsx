import { Canvas, Child, clipboard, createTween, gesture, MaybeSignal, Style, Text, View, ViewStyle } from 'lupine.native.core';
import { createMemo, createSignal, onCleanup } from 'lupine.core';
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

export const RadioGroup = <T extends string | number>(p: { options: Options<T>; value: MaybeSignal<T | null>; onChange: (value: T) => void; horizontal?: boolean; testID?: string }) => (
  <View testID={p.testID} style={p.horizontal ? { flexDirection: 'row', flexWrap: 'wrap', gap: 18 } : {}}>
    {toOptions(p.options).map((o) => (
      <Radio label={o.label} disabled={o.disabled} on={() => val(p.value) === o.value} onPress={() => p.onChange(o.value)} testID={p.testID && `${p.testID}-${o.value}`} />
    ))}
  </View>
);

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

export type Range = readonly [number, number];
/** Two thumbs. */
export const RangeSlider = (p: {
  value: MaybeSignal<Range>; onChange: (value: [number, number]) => void; min?: number; max?: number; step?: number;
  /** what stays between the thumbs */
  minDistance?: number; format?: (value: number) => string; onEnd?: () => void; testID?: string;
}) => {
  const { min = 0, max = 100, step = 0, minDistance = 0 } = p;
  const [width, setWidth] = createSignal(0);
  const at = (i: 0 | 1) => () => (val(p.value)[i] - min) / (max - min);
  let active: 0 | 1 | null = null;
  const move = (to: number) => {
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
      {p.format && (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {([0, 1] as const).map((i) => <Text style={{ fontSize: 13, color: col('textSecondary') }}>{text(i)}</Text>)}
        </View>
      )}
      <View
        testID={p.testID} grabTouches='x' onLayout={(l) => setWidth(l.width)} style={{ height: 40, justifyContent: 'center' }}
        onTouch={trackGesture({ width, onStart: () => (active = null), onMove: move, onEnd: p.onEnd })}
      >
        <View pointerEvents='none' style={{ height: 4, marginHorizontal: thumb / 2, borderRadius: 2, backgroundColor: col('border') }}>
          <View style={{ position: 'absolute', top: 0, bottom: 0, borderRadius: 2, backgroundColor: col('primary'), left: () => `${at(0)() * 100}%`, width: () => `${(at(1)() - at(0)()) * 100}%` }} />
        </View>
        {trackThumb({ at: at(0), width })}
        {trackThumb({ at: at(1), width })}
      </View>
    </View>
  );
};

// ---- display

/** value: 0..1 */
export const Progress = (p: { value: MaybeSignal<number>; color?: Color; height?: number; style?: Box; testID?: string }) => {
  const height = p.height ?? 6;
  return (
    <View testID={p.testID} style={{ height, borderRadius: height / 2, overflow: 'hidden', backgroundColor: col('separator'), ...p.style }}>
      <View transition={250} style={{ width: '100%', height, borderRadius: height / 2, backgroundColor: p.color ?? col('primary'), translateX: () => `${(clamp(val(p.value), 0, 1) - 1) * 100}%` }} />
    </View>
  );
};

/** value: 0..1; the children are in the middle */
export const ProgressRing = (p: { value: MaybeSignal<number>; size?: number; width?: number; color?: Color; trackColor?: Color; style?: Box; testID?: string; children?: Child }) => {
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
      {p.children}
    </View>
  );
};

/** A rating; parts of a star are shown. With onChange it can be pressed: value a signal (you keep it), or a number to start from. */
export const Stars = (p: { value: MaybeSignal<number>; max?: number; size?: number; color?: string; onChange?: (value: number) => void; testID?: string }) => {
  const { max = 5, size = 22, color = '#f5a623' } = p;
  // a number (not a signal) with onChange: the stars keep what was pressed themselves
  const fixed = typeof p.value !== 'function';
  const [own, setOwn] = createSignal(fixed ? Number(p.value) || 0 : 0);
  const value = () => (fixed ? own() : val(p.value));
  const press = p.onChange && ((v: number) => (fixed && setOwn(v), p.onChange!(v)));
  return (
    <View testID={p.testID} style={{ flexDirection: 'row', gap: 3 }}>
      {Array.from({ length: max }, (_, i) => (
        <View testID={p.testID && `${p.testID}-${i + 1}`} onPress={press && (() => press(i + 1))} style={{ width: size, height: size }}>
          <Icon name={icons.star} size={size} fill color={col('border')} />
          <View style={{ position: 'absolute', top: 0, left: 0, height: size, overflow: 'hidden', width: () => clamp(value() - i, 0, 1) * size }}>
            <Icon name={icons.star} size={size} fill color={color} />
          </View>
        </View>
      ))}
    </View>
  );
};

/** What is shown where something is being loaded. */
export const Skeleton = (p: { width?: number | `${number}%`; height?: number; radius?: number; style?: Box }) => {
  const [on, setOn] = createSignal(false);
  const timer = setInterval(() => setOn(!on()), 750);
  onCleanup(() => clearInterval(timer));
  return <View transition={700} style={{ width: p.width ?? '100%', height: p.height ?? 14, borderRadius: p.radius ?? 6, backgroundColor: col('border'), opacity: () => (on() ? 0.9 : 0.35), ...p.style }} />;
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

