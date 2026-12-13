import { Child, For, Handle, haptics, MaybeSignal, ScrollView, Show, Spinner, Text, View } from 'lupine.native.core';
import { createEffect, createMemo, createSignal, onCleanup, untrack } from 'lupine.core';
import { clamp, Option, Options, toOptions } from './controls';
import { SelectBox } from './inputs';
import { t } from './i18n';
import { openSheet } from './sheet';
import { col, theme } from './theme';
import { ErrorText, Icon, IconButton, Line, Str, val } from './ui';
import * as icons from 'lupine.core/icons';

// ---- wheels

const rowHeight = 36;
const wheelHeight = rowHeight * 5;

/** One column of values that is turned. Several of them belong into <Wheels>. */
export const Wheel = <T,>(p: { options: MaybeSignal<Options<T>>; value: MaybeSignal<T>; onChange: (value: T) => void; width?: number; testID?: string }) => {
  const options = createMemo(() => toOptions(val(p.options)));
  const find = () => options().findIndex((o) => o.value === val(p.value));
  const [index, setIndex] = createSignal(Math.max(0, untrack(find)));
  // only the rows near the middle exist; they change a few at a time
  const first = createMemo(() => Math.max(0, Math.floor(index() / 4) * 4 - 8));
  const shown = createMemo(() => options().slice(first(), first() + 20));
  let scroll: Handle;
  let y = 0;
  let ready = false;
  let sent = false; // it doesn't move by a finger
  const go = (i: number, animated: boolean) => {
    if (Math.abs(y - i * rowHeight) < 0.5) return;
    sent = true;
    scroll.scrollTo({ y: i * rowHeight, animated });
  };
  createEffect(() => {
    const i = find();
    if (i >= 0 && ready) untrack(() => go(i, true));
  });
  return (
    <View style={p.width ? { width: p.width, height: wheelHeight } : { flex: 1, height: wheelHeight }}>
      <ScrollView
        ref={(h) => (scroll = h)} showsIndicator={false} snapInterval={rowHeight} style={{ height: wheelHeight }}
        onSnap={(i) => {
          sent = false;
          const o = options()[i];
          if (o && o.value !== val(p.value)) p.onChange(o.value);
        }}
        onLayout={() => {
          if (ready) return;
          ready = true;
          go(index(), false);
        }}
        onScroll={(s) => {
          y = s.y;
          const i = clamp(Math.round(y / rowHeight), 0, options().length - 1);
          if (i !== index()) {
            setIndex(i);
            if (!sent) haptics('selection');
          }
        }}
      >
        <View style={{ height: () => (options().length + 4) * rowHeight }}>
          <For each={shown}>
            {(o, i) => {
              const at = () => first() + i();
              const away = createMemo(() => Math.min(3, Math.abs(at() - index())));
              return (
                <View
                  testID={p.testID && `${p.testID}-${o.value}`} feedback={false} onPress={() => p.onChange(o.value)}
                  style={{ position: 'absolute', left: 0, right: 0, top: () => (at() + 2) * rowHeight, height: rowHeight, alignItems: 'center', justifyContent: 'center' }}
                >
                  <View transition={120} style={{ opacity: () => [1, 0.5, 0.25, 0.1][away()], scale: () => [1, 0.92, 0.82, 0.7][away()] }}>
                    <Text numberOfLines={1} style={{ fontSize: 20, color: col('text') }}>{o.label}</Text>
                  </View>
                </View>
              );
            }}
          </For>
        </View>
      </ScrollView>
    </View>
  );
};

/** The band behind some wheels. */
export const Wheels = (p: { children?: Child }) => (
  <View style={{ height: wheelHeight, flexDirection: 'row', justifyContent: 'center', paddingHorizontal: 12 }}>
    <View pointerEvents='none' style={{ position: 'absolute', left: 12, right: 12, top: rowHeight * 2, height: rowHeight, borderRadius: 8, backgroundColor: () => theme().c[theme().mode === 'dark' ? 'border' : 'separator'] }} />
    {p.children}
  </View>
);

type FieldProps = { label?: Str; error?: ErrorText; hint?: Str; placeholder?: Str; title?: Str; disabled?: MaybeSignal<boolean>; testID?: string };

/** Several wheels in a sheet. */
export const Picker = <T extends string | number>(
  p: FieldProps & { columns: (Options<T> | ((values: T[]) => Options<T>))[]; value: MaybeSignal<readonly T[]>; onChange: (value: T[]) => void; separator?: string }
) => {
  const columns = (values: readonly T[]) => p.columns.map((c) => toOptions(typeof c === 'function' ? c([...values]) : c));
  const label = (o: Option<T>[], v: T) => val(o.find((x) => x.value === v)?.label ?? '');
  const open = async () => {
    // a value that its column doesn't have is replaced by the first one
    const fix = (values: readonly T[]) => columns(values).reduce<T[]>((list, o, i) => [...list, o.some((x) => x.value === values[i]) ? values[i] : o[0]?.value], []);
    const [values, setValues] = createSignal(fix(val(p.value)));
    const result = await openSheet({
      title: p.title ?? p.label,
      testID: p.testID && `${p.testID}-sheet`,
      done: values,
      render: () => (
        <Wheels>
          {p.columns.map((_, i) => (
            <Wheel options={createMemo(() => columns(values())[i])} value={() => values()[i]} onChange={(v) => setValues(fix(values().map((x, j) => (i === j ? v : x))))} testID={p.testID && `${p.testID}-${i}`} />
          ))}
        </Wheels>
      ),
    });
    if (result) p.onChange(result);
  };
  const text = () => {
    const values = val(p.value);
    return values.length ? columns(values).map((o, i) => label(o, values[i])).filter(Boolean).join(p.separator ?? ' ') : '';
  };
  return <SelectBox {...p} text={text} onPress={open} />;
};

// ---- dates

export type DateMode = 'date' | 'time' | 'datetime';
export interface DateLimits {
  min?: Date;
  max?: Date;
  minuteStep?: number;
}

const two = (n: number) => String(n).padStart(2, '0');
const monthName = (m: number, short = false) => {
  const name = t('ln.months', 'January,February,March,April,May,June,July,August,September,October,November,December').split(',')[m];
  return short && /^[A-Z]/.test(name) ? name.slice(0, 3) : name;
};
const range = (from: number, to: number, step = 1) => Array.from({ length: Math.max(0, Math.floor((to - from) / step) + 1) }, (_, i) => from + i * step);
const daysIn = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
const dayOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export const formatDate = (d: Date, mode: DateMode = 'date') =>
  [
    mode !== 'time' && t('ln.date', '{month} {d}, {y}', { y: d.getFullYear(), month: monthName(d.getMonth(), true), d: d.getDate() }),
    mode !== 'date' && `${two(d.getHours())}:${two(d.getMinutes())}`,
  ].filter(Boolean).join(' ');

/** Wheels for a date, a time, or both. */
export const DateWheels = (p: { value: MaybeSignal<Date>; onChange: (value: Date) => void; mode?: DateMode; testID?: string } & DateLimits) => {
  const { mode = 'date', minuteStep = 1 } = p;
  const d = () => val(p.value);
  const set = (y: number, m: number, day: number, h: number, min: number) => {
    let next = new Date(y, m, Math.min(day, daysIn(y, m)), h, min);
    if (p.min && next < p.min) next = p.min;
    if (p.max && next > p.max) next = p.max;
    p.onChange(next);
  };
  const year = createMemo(() => d().getFullYear());
  const month = createMemo(() => d().getMonth());
  const day = createMemo(() => d().getDate());
  const hour = createMemo(() => d().getHours());
  const minute = createMemo(() => d().getMinutes());
  const now = new Date().getFullYear();
  const years = range(p.min?.getFullYear() ?? now - 100, p.max?.getFullYear() ?? now + 50).map((y) => ({ value: y, label: () => (t('ln.date', '{month} {d}, {y}').startsWith('{y}') ? `${y}${t('ln.date', '{month} {d}, {y}')[3]}` : String(y)) }));
  const months = range(0, 11).map((m) => ({ value: m, label: () => monthName(m, mode === 'datetime') }));
  const days = createMemo(() => range(1, daysIn(year(), month())));
  const hours = range(0, 23).map((h) => ({ value: h, label: two(h) }));
  const minutes = range(0, 59, minuteStep).map((m) => ({ value: m, label: two(m) }));
  const id = (name: string) => p.testID && `${p.testID}-${name}`;
  const wide = mode === 'date';
  const columns: { [name: string]: () => Child } = {
    y: () => <Wheel width={wide ? 96 : 76} options={years} value={year} onChange={(v) => set(v, month(), day(), hour(), minute())} testID={id('y')} />,
    month: () => <Wheel width={wide ? 120 : 62} options={months} value={month} onChange={(v) => set(year(), v, day(), hour(), minute())} testID={id('m')} />,
    d: () => <Wheel width={wide ? 72 : 48} options={days} value={day} onChange={(v) => set(year(), month(), v, hour(), minute())} testID={id('d')} />,
  };
  return (
    <Wheels>
      {mode !== 'time' && (() => t('ln.date', '{month} {d}, {y}').match(/\w+(?=\})/g)!.map((name) => columns[name]()))}
      {mode !== 'date' && [
        <Wheel width={mode === 'time' ? 80 : 50} options={hours} value={hour} onChange={(v) => set(year(), month(), day(), v, minute())} testID={id('h')} />,
        <Wheel width={mode === 'time' ? 80 : 50} options={minutes} value={minute} onChange={(v) => set(year(), month(), day(), hour(), v)} testID={id('min')} />,
      ]}
    </Wheels>
  );
};

/** Asks for a date; null: cancelled. */
export const pickDate = (p: { value?: Date | null; mode?: DateMode; title?: Str; testID?: string } & DateLimits = {}) => {
  const step = (p.minuteStep || 1) * 60000;
  let start = new Date(Math.floor((p.value ?? new Date()).getTime() / step) * step);
  if (p.min && start < p.min) start = p.min;
  if (p.max && start > p.max) start = p.max;
  const [value, setValue] = createSignal(start);
  return openSheet<Date>({ title: p.title, testID: p.testID, done: value, render: () => <DateWheels {...p} value={value} onChange={setValue} /> });
};

const dateField = (mode: DateMode) => (p: FieldProps & { value: MaybeSignal<Date | null>; onChange: (value: Date) => void } & DateLimits) => {
  const open = async () => {
    const d = await pickDate({ min: p.min, max: p.max, minuteStep: p.minuteStep, mode, value: val(p.value), title: p.title ?? p.label, testID: p.testID && `${p.testID}-sheet` });
    if (d) p.onChange(d);
  };
  return <SelectBox {...p} icon={mode === 'time' ? icons.clock : icons.calendar} text={() => (val(p.value) ? formatDate(val(p.value)!, mode) : '')} onPress={open} />;
};
export const DatePicker = /* @__PURE__ */ dateField('date');
export const TimePicker = /* @__PURE__ */ dateField('time');
export const DateTimePicker = /* @__PURE__ */ dateField('datetime');

/** What a day of a Calendar shows besides its number. */
export interface DayMark {
  /** dots under the number: their colors (up to 3), or so many in the primary color */
  dots?: number | readonly string[];
  /** a short text at the top right (a count, "new") */
  badge?: string;
  /** default the error color */
  badgeColor?: string;
  /** the color of the number (a holiday) */
  color?: string;
  /** behind the number, when it isn't chosen */
  background?: string;
  /** it can't be chosen */
  disabled?: boolean;
}

/**
 * A month. weekStart: 0 is Sunday. marks: dots, a badge, colors of a day, or that it can't be chosen (read again when
 * the signals it reads change); marked: days with a dot (the same, shorter); disabledDate: days that can't be chosen.
 * onMonthChange: another month is shown (month 0 is January).
 */
export const Calendar = (p: {
  value: MaybeSignal<Date | null>;
  onChange: (value: Date) => void;
  min?: Date;
  max?: Date;
  weekStart?: 0 | 1;
  marked?: (d: Date) => boolean;
  marks?: (d: Date) => DayMark | null | undefined | false;
  disabledDate?: (d: Date) => boolean;
  onMonthChange?: (year: number, month: number) => void;
  testID?: string;
}) => {
  const weekStart = p.weekStart ?? 0;
  const first = untrack(() => val(p.value)) ?? new Date();
  const [shown, setShown] = createSignal({ y: first.getFullYear(), m: first.getMonth() });
  const move = (by: number) => {
    const d = new Date(shown().y, shown().m + by, 1);
    setShown({ y: d.getFullYear(), m: d.getMonth() });
    p.onMonthChange?.(d.getFullYear(), d.getMonth());
  };
  const today = dayOf(new Date());
  const weeks = createMemo(() => {
    const { y, m } = shown();
    const before = (new Date(y, m, 1).getDay() - weekStart + 7) % 7;
    return range(0, Math.ceil((before + daysIn(y, m)) / 7) - 1).map((w) => range(0, 6).map((i) => new Date(y, m, w * 7 + i - before + 1)));
  });
  const id = (name: string | number) => p.testID && `${p.testID}-${name}`;
  return (
    <View testID={p.testID} style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <IconButton name={icons.chevronLeft} size={20} onPress={() => move(-1)} testID={id('previous')} />
        <Text testID={id('title')} style={{ fontSize: 16, fontWeight: '600', color: col('text') }}>{() => t('ln.monthOf', '{month} {y}', { y: shown().y, month: monthName(shown().m) })}</Text>
        <IconButton name={icons.chevronRight} size={20} onPress={() => move(1)} testID={id('next')} />
      </View>
      <View style={{ flexDirection: 'row', height: 24, alignItems: 'center' }}>
        {range(0, 6).map((i) => <Text style={{ flex: 1, textAlign: 'center', fontSize: 12, color: col('textTertiary') }}>{() => t('ln.weekdays', 'S,M,T,W,T,F,S').split(',')[(i + weekStart) % 7]}</Text>)}
      </View>
      <For each={weeks}>
        {(week) => (
          <View style={{ flexDirection: 'row' }}>
            {week.map((d) => {
              const other = d.getMonth() !== untrack(shown).m;
              const mark = createMemo(() => (p.marks && p.marks(d)) || null);
              const off = () => (!!p.min && d.getTime() < dayOf(p.min)) || (!!p.max && d > p.max) || !!p.disabledDate?.(d) || !!mark()?.disabled;
              const on = () => !!val(p.value) && dayOf(val(p.value)!) === d.getTime();
              const dots = () => {
                const m = mark()?.dots;
                return (typeof m === 'number' ? Array.from({ length: Math.min(3, m) }, () => '') : (m || []).slice(0, 3)).map((c) => (on() ? theme().c.onPrimary : c || theme().c.primary));
              };
              return (
                <View testID={other ? undefined : id(d.getDate())} feedback={false} onPress={() => !off() && p.onChange(d)} style={{ flex: 1, height: 40, alignItems: 'center', justifyContent: 'center' }}>
                  <View
                    style={{
                      width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', borderWidth: 1,
                      borderColor: () => (d.getTime() === today && !on() ? theme().c.primary : 'transparent'),
                      backgroundColor: () => (on() ? theme().c.primary : (!other && mark()?.background) || 'transparent'),
                    }}
                  >
                    <Text style={{ fontSize: 16, fontWeight: () => (on() ? '600' : '400'), color: () => (on() ? theme().c.onPrimary : other || off() ? theme().c.textDisabled : mark()?.color ?? theme().c.text) }}>{d.getDate()}</Text>
                    {p.marked && <View style={{ position: 'absolute', bottom: 3, width: 5, height: 5, borderRadius: 3, opacity: () => (p.marked!(d) ? 1 : 0), backgroundColor: () => theme().c[on() ? 'onPrimary' : 'primary'] }} />}
                    {p.marks && !other && (
                      <View pointerEvents='none' style={{ position: 'absolute', bottom: 3, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 2 }}>
                        {() => dots().map((c) => <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: c }} />)}
                      </View>
                    )}
                    {/* at the top right of the day (not of the cell, which may be wide); a longer one goes to the right */}
                    {p.marks && !other && (() => mark()?.badge ? (
                      <View pointerEvents='none' testID={id(`badge-${d.getDate()}`)} style={{ position: 'absolute', top: -3, left: 26, minWidth: 15, height: 15, paddingHorizontal: 3, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: mark()?.badgeColor ?? theme().c.error }}>
                        <Text numberOfLines={1} style={{ fontSize: 9, fontWeight: '700', color: '#ffffff' }}>{mark()!.badge}</Text>
                      </View>
                    ) : null)}
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </For>
    </View>
  );
};

// ---- months, quarters, years

export type PeriodKind = 'month' | 'quarter' | 'year';

/** A month (March 2026), a quarter (Q1 2026) or a year of a date. */
export const formatPeriod = (d: Date, kind: PeriodKind) =>
  kind === 'year'
    ? String(d.getFullYear())
    : kind === 'quarter'
      ? t('ln.quarterOf', 'Q{q} {y}', { y: d.getFullYear(), q: Math.floor(d.getMonth() / 3) + 1 })
      : t('ln.monthOf', '{month} {y}', { y: d.getFullYear(), month: monthName(d.getMonth()) });

/** the first day of the month, quarter or year of a date, and of the next one */
export const periodOf = (d: Date, kind: PeriodKind): [Date, Date] => {
  const y = d.getFullYear();
  const m = kind === 'year' ? 0 : kind === 'quarter' ? Math.floor(d.getMonth() / 3) * 3 : d.getMonth();
  const months = kind === 'year' ? 12 : kind === 'quarter' ? 3 : 1;
  return [new Date(y, m, 1), new Date(y, m + months, 1)];
};

/**
 * The months of a year (12), its quarters (4), or years (12 at a time) to choose one; onChange gets its first day.
 * min, max: periods that end before or start after them can't be chosen.
 */
export const PeriodGrid = (p: { kind: PeriodKind; value: MaybeSignal<Date | null>; onChange: (value: Date) => void; min?: Date; max?: Date; testID?: string }) => {
  const kind = p.kind;
  const startYear = (untrack(() => val(p.value)) ?? new Date()).getFullYear();
  const [year, setYear] = createSignal(kind === 'year' ? Math.floor(startYear / 12) * 12 : startYear);
  const step = kind === 'year' ? 12 : 1;
  const cells = createMemo(() =>
    kind === 'year' ? range(0, 11).map((i) => new Date(year() + i, 0, 1)) : kind === 'quarter' ? range(0, 3).map((q) => new Date(year(), q * 3, 1)) : range(0, 11).map((m) => new Date(year(), m, 1))
  );
  const same = (a: Date | null, b: Date) => !!a && periodOf(a, kind)[0].getTime() === b.getTime();
  const off = (d: Date) => {
    const [from, to] = periodOf(d, kind);
    return (!!p.min && to <= p.min) || (!!p.max && from > p.max);
  };
  const now = new Date();
  const label = (d: Date) => (kind === 'year' ? String(d.getFullYear()) : kind === 'quarter' ? t('ln.quarter', 'Q{q}', { q: d.getMonth() / 3 + 1 }) : monthName(d.getMonth(), true));
  const key = (d: Date) => (kind === 'year' ? d.getFullYear() : kind === 'quarter' ? `q${d.getMonth() / 3 + 1}` : d.getMonth() + 1);
  const id = (name: string | number) => p.testID && `${p.testID}-${name}`;
  const columns = kind === 'quarter' ? 4 : 3;
  return (
    <View testID={p.testID} style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <IconButton name={icons.chevronLeft} size={20} onPress={() => setYear(year() - step)} testID={id('previous')} />
        <Text testID={id('title')} style={{ fontSize: 16, fontWeight: '600', color: col('text') }}>{() => (kind === 'year' ? `${year()} – ${year() + 11}` : String(year()))}</Text>
        <IconButton name={icons.chevronRight} size={20} onPress={() => setYear(year() + step)} testID={id('next')} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        <For each={cells}>
          {(d) => {
            const on = () => same(val(p.value), d);
            const current = same(now, d);
            return (
              <View testID={id(key(d))} feedback={false} onPress={() => !off(d) && p.onChange(d)} style={{ width: `${100 / columns}%`, height: 52, alignItems: 'center', justifyContent: 'center' }}>
                <View
                  style={{
                    height: 36, minWidth: 64, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center',
                    borderColor: () => (current && !on() ? theme().c.primary : 'transparent'), backgroundColor: () => (on() ? theme().c.primary : 'transparent'),
                  }}
                >
                  <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: () => (on() ? '600' : '400'), color: () => theme().c[on() ? 'onPrimary' : off(d) ? 'textDisabled' : 'text'] }}>{() => label(d)}</Text>
                </View>
              </View>
            );
          }}
        </For>
      </View>
    </View>
  );
};
export const MonthGrid = (p: Omit<Parameters<typeof PeriodGrid>[0], 'kind'>) => <PeriodGrid {...p} kind='month' />;
export const QuarterGrid = (p: Omit<Parameters<typeof PeriodGrid>[0], 'kind'>) => <PeriodGrid {...p} kind='quarter' />;
export const YearGrid = (p: Omit<Parameters<typeof PeriodGrid>[0], 'kind'>) => <PeriodGrid {...p} kind='year' />;

const periodField = (kind: PeriodKind) => (p: FieldProps & { value: MaybeSignal<Date | null>; onChange: (value: Date) => void; min?: Date; max?: Date }) => {
  const open = async () => {
    const d = await openSheet<Date>({
      title: p.title ?? p.label,
      testID: p.testID && `${p.testID}-sheet`,
      render: (close) => (
        <View style={{ paddingHorizontal: 12 }}>
          <PeriodGrid kind={kind} value={val(p.value)} onChange={close} min={p.min} max={p.max} testID={p.testID && `${p.testID}-grid`} />
        </View>
      ),
    });
    if (d) p.onChange(d);
  };
  return <SelectBox {...p} icon={icons.calendar} text={() => (val(p.value) ? formatPeriod(val(p.value)!, kind) : '')} onPress={open} />;
};
/** A field for a month, in a sheet. */
export const MonthPicker = /* @__PURE__ */ periodField('month');
export const QuarterPicker = /* @__PURE__ */ periodField('quarter');
export const YearPicker = /* @__PURE__ */ periodField('year');

// ---- levels

export interface CascaderOption<T> {
  label: Str;
  value: T;
  children?: CascaderOption<T>[];
}

/** A value on several levels (province, city, district). load: the children of an option that has none; [] is the end. */
export const Cascader = <T extends string | number>(
  p: FieldProps & { options: CascaderOption<T>[]; value: MaybeSignal<readonly T[]>; onChange: (path: T[]) => void; load?: (path: T[]) => Promise<CascaderOption<T>[]>; separator?: string }
) => {
  const loaded: { [path: string]: CascaderOption<T>[] } = {};
  const children = (o: CascaderOption<T>, path: readonly T[]) => o.children ?? loaded[path.join('\n')];
  /** the options along a path, and the lists on each level */
  const resolve = (path: readonly T[]) => {
    const picked: CascaderOption<T>[] = [];
    const lists = [p.options];
    path.forEach((v, i) => {
      const o = lists[i]?.find((x) => x.value === v);
      if (!o) return;
      picked.push(o);
      const next = children(o, path.slice(0, i + 1));
      if (next?.length) lists.push(next);
    });
    return { picked, lists };
  };
  const labels = (path: readonly T[]) => resolve(path).picked.map((o) => val(o.label));

  const open = async () => {
    const result = await openSheet<T[]>({
      title: p.title ?? p.label,
      testID: p.testID && `${p.testID}-sheet`,
      render: (close) => {
        const [path, setPath] = createSignal<readonly T[]>(val(p.value));
        const [level, setLevel] = createSignal(Math.max(0, resolve(path()).lists.length - 1));
        const [busy, setBusy] = createSignal(false);
        let gone = false;
        onCleanup(() => (gone = true));
        const pick = async (o: CascaderOption<T>) => {
          const next = [...path().slice(0, level()), o.value];
          setPath(next);
          if (!children(o, next) && p.load) {
            setBusy(true);
            try {
              loaded[next.join('\n')] = await p.load(next);
            } finally {
              setBusy(false);
            }
            if (gone || path() !== next) return;
          }
          if (children(o, next)?.length) setLevel(next.length);
          else close(next);
        };
        const list = createMemo(() => resolve(path()).lists[level()] || []);
        const tabs = createMemo(() => [...labels(path().slice(0, Math.max(level(), path().length))), t('ln.choose', 'Choose')].slice(0, resolve(path()).lists.length));
        return (
          <View style={{ height: 380 }}>
            <View style={{ flexDirection: 'row', gap: 20, height: 40, paddingHorizontal: 18 }}>
              {() =>
                tabs().map((label, i) => (
                  <View feedback={false} onPress={() => setLevel(i)} testID={p.testID && `${p.testID}-level-${i}`} style={{ height: 40, justifyContent: 'center', flexShrink: 1 }}>
                    <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: () => (level() === i ? '600' : '400'), color: () => theme().c[level() === i ? 'primary' : 'text'] }}>{label}</Text>
                    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 2, borderRadius: 1, backgroundColor: () => (level() === i ? theme().c.primary : 'transparent') }} />
                  </View>
                ))
              }
            </View>
            <Line />
            <Show when={() => !busy()} fallback={<View style={{ padding: 40, alignItems: 'center' }}><Spinner /></View>}>
              <ScrollView style={{ flex: 1 }}>
                <For each={list}>
                  {(o) => {
                    const on = () => path()[level()] === o.value;
                    return (
                      <View testID={p.testID && `${p.testID}-${o.value}`} onPress={() => pick(o)} style={{ height: 46, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18 }}>
                        <Text numberOfLines={1} style={{ flex: 1, fontSize: 17, color: () => theme().c[on() ? 'primary' : 'text'] }}>{o.label}</Text>
                        <Show when={on}><Icon name={icons.check} size={18} color={col('primary')} /></Show>
                      </View>
                    );
                  }}
                </For>
              </ScrollView>
            </Show>
          </View>
        );
      },
    });
    if (result) p.onChange(result);
  };
  return <SelectBox {...p} text={() => labels(val(p.value)).join(p.separator ?? ' / ')} onPress={open} />;
};

