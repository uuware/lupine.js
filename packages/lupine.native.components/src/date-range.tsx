// Two dates, a start and an end: RangeCalendar (a month: the first tap is the start, the second the end, the days
// between are marked) and DateRangePicker (a field that opens it in a sheet), with presets (Today, Last 7 days ...).
import { For, MaybeSignal, ScrollView, Text, View } from 'lupine.native.core';
import { createEffect, createMemo, createSignal, untrack } from 'lupine.core';
import * as icons from 'lupine.core/icons';
import { t, tr } from './i18n';
import { SelectBox } from './inputs';
import { formatDate } from './pickers';
import { openSheet } from './sheet';
import { col, theme } from './theme';
import { ErrorText, IconButton, Str, val } from './ui';

/** a start and an end, days at midnight; while a range is chosen the end is still null */
export interface DateRange {
  start: Date | null;
  end: Date | null;
}
/** a range with both ends */
export type FullRange = { start: Date; end: Date };

// ---- days

const dayOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const dayNumber = (d: Date) => dayOf(d).getTime();
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const daysIn = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
const count = (n: number) => Array.from({ length: n }, (_, i) => i);
// the same texts as Calendar
const monthName = (m: number) => t('ln.months', 'January,February,March,April,May,June,July,August,September,October,November,December').split(',')[m];

/** The range after a tap on a day: the first tap is the start, the second the end (an earlier day: they change places), the next one starts again. */
export const pickRange = (range: DateRange | null | undefined, d: Date): DateRange => {
  const day = dayOf(d);
  if (!range?.start || range.end) return { start: day, end: null };
  const start = dayOf(range.start);
  return day < start ? { start: day, end: start } : { start, end: day };
};

/** What a day is in a range: single is a start without an end yet, or a range of one day. */
export type RangeDay = 'start' | 'end' | 'single' | 'between' | 'none';
export const rangeDay = (range: DateRange | null | undefined, d: Date): RangeDay => {
  if (!range?.start) return 'none';
  const day = dayNumber(d);
  const start = dayNumber(range.start);
  const end = range.end ? dayNumber(range.end) : start;
  if (start === end) return day === start ? 'single' : 'none';
  if (day === start) return 'start';
  if (day === end) return 'end';
  return day > start && day < end ? 'between' : 'none';
};

/** the day of d is before that of min or after that of max (their times of day don't count) */
export const outsideDays = (d: Date, min?: Date | null, max?: Date | null) => (!!min && dayNumber(d) < dayNumber(min)) || (!!max && dayNumber(d) > dayNumber(max));

/** a range moved inside min and max (by day) */
export const clampRange = (r: FullRange, min?: Date, max?: Date): FullRange => {
  const fit = (d: Date) => (min && dayNumber(d) < dayNumber(min) ? dayOf(min) : max && dayNumber(d) > dayNumber(max) ? dayOf(max) : d);
  return { start: fit(r.start), end: fit(r.end) };
};

export const sameRange = (a: DateRange | null | undefined, b: DateRange | null | undefined) =>
  (a?.start ? dayNumber(a.start) : null) === (b?.start ? dayNumber(b.start) : null) && (a?.end ? dayNumber(a.end) : null) === (b?.end ? dayNumber(b.end) : null);

/** The ranges of the presets, from a day (today). */
export const presetRanges = {
  today: (now: Date): FullRange => ({ start: dayOf(now), end: dayOf(now) }),
  yesterday: (now: Date): FullRange => ({ start: addDays(now, -1), end: addDays(now, -1) }),
  last7Days: (now: Date): FullRange => ({ start: addDays(now, -6), end: dayOf(now) }),
  last30Days: (now: Date): FullRange => ({ start: addDays(now, -29), end: dayOf(now) }),
  thisMonth: (now: Date): FullRange => ({ start: new Date(now.getFullYear(), now.getMonth(), 1), end: new Date(now.getFullYear(), now.getMonth() + 1, 0) }),
  lastMonth: (now: Date): FullRange => ({ start: new Date(now.getFullYear(), now.getMonth() - 1, 1), end: new Date(now.getFullYear(), now.getMonth(), 0) }),
};

/** A button above the calendar that chooses a range. */
export interface RangePreset {
  label: Str;
  range: () => FullRange;
}
/** Today, Yesterday, Last 7 days, Last 30 days, This month, Last month */
export const defaultRangePresets = (): RangePreset[] => [
  { label: tr('ln.today', 'Today'), range: () => presetRanges.today(new Date()) },
  { label: tr('ln.yesterday', 'Yesterday'), range: () => presetRanges.yesterday(new Date()) },
  { label: tr('ln.last7Days', 'Last 7 days'), range: () => presetRanges.last7Days(new Date()) },
  { label: tr('ln.last30Days', 'Last 30 days'), range: () => presetRanges.last30Days(new Date()) },
  { label: tr('ln.thisMonth', 'This month'), range: () => presetRanges.thisMonth(new Date()) },
  { label: tr('ln.lastMonth', 'Last month'), range: () => presetRanges.lastMonth(new Date()) },
];

// ---- the calendar

export interface RangeCalendarProps {
  value: MaybeSignal<DateRange | null>;
  /** after each tap: first the start (end null), then both */
  onChange: (range: DateRange) => void;
  min?: Date;
  max?: Date;
  /** days that can't be tapped (a range may go over them) */
  disabledDate?: (d: Date) => boolean;
  /** 0 is Sunday */
  weekStart?: 0 | 1;
  /** buttons above the month: true for Today, Last 7 days ..., or your own */
  presets?: boolean | readonly RangePreset[];
  testID?: string;
}

/** A month where two taps choose a range: <RangeCalendar value={range} onChange={setRange} presets />. It shows the month of the start when the range changes. */
export const RangeCalendar = (p: RangeCalendarProps) => {
  const weekStart = p.weekStart ?? 0;
  // the month of the start, or of today (inside min and max)
  let first = untrack(() => val(p.value))?.start ?? new Date();
  if (p.min && outsideDays(first, p.min)) first = p.min;
  if (p.max && outsideDays(first, null, p.max)) first = p.max;
  const [shown, setShown] = createSignal({ y: first.getFullYear(), m: first.getMonth() });
  const move = (by: number) => {
    const d = new Date(shown().y, shown().m + by, 1);
    setShown({ y: d.getFullYear(), m: d.getMonth() });
  };
  const inShown = (d: Date | null | undefined) => !!d && d.getFullYear() === untrack(shown).y && d.getMonth() === untrack(shown).m;
  // a range from outside (a preset): its month
  createEffect(() => {
    const r = val(p.value);
    if (!r?.start || inShown(r.start) || inShown(r.end)) return;
    setShown({ y: r.start.getFullYear(), m: r.start.getMonth() });
  });
  const today = dayNumber(new Date());
  const weeks = createMemo(() => {
    const { y, m } = shown();
    const before = (new Date(y, m, 1).getDay() - weekStart + 7) % 7;
    return count(Math.ceil((before + daysIn(y, m)) / 7)).map((w) => count(7).map((i) => new Date(y, m, w * 7 + i - before + 1)));
  });
  const presets = p.presets === true ? defaultRangePresets() : p.presets || [];
  const id = (name: string | number) => p.testID && `${p.testID}-${name}`;
  const band = () => theme().c.primaryBg;
  return (
    <View testID={p.testID} style={{ gap: 4 }}>
      {presets.length > 0 && (
        <ScrollView horizontal showsIndicator={false} style={{ height: 36 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 }}>
            {presets.map((preset, i) => {
              const on = () => sameRange(val(p.value), clampRange(preset.range(), p.min, p.max));
              return (
                <View
                  testID={id(`preset-${i}`)} onPress={() => p.onChange(clampRange(preset.range(), p.min, p.max))}
                  style={{ height: 30, paddingHorizontal: 12, borderRadius: 15, justifyContent: 'center', borderWidth: 1, borderColor: () => theme().c[on() ? 'primary' : 'border'], backgroundColor: () => theme().c[on() ? 'primaryBg' : 'buttonBg'] }}
                >
                  <Text numberOfLines={1} style={{ fontSize: 14, color: () => theme().c[on() ? 'primary' : 'text'] }}>{preset.label}</Text>
                </View>
              );
            })}
          </View>
        </ScrollView>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <IconButton name={icons.chevronLeft} size={20} onPress={() => move(-1)} testID={id('previous')} />
        <Text testID={id('title')} style={{ fontSize: 16, fontWeight: '600', color: col('text') }}>{() => t('ln.monthOf', '{month} {y}', { y: shown().y, month: monthName(shown().m) })}</Text>
        <IconButton name={icons.chevronRight} size={20} onPress={() => move(1)} testID={id('next')} />
      </View>
      <View style={{ flexDirection: 'row', height: 24, alignItems: 'center' }}>
        {count(7).map((i) => <Text style={{ flex: 1, textAlign: 'center', fontSize: 12, color: col('textTertiary') }}>{() => t('ln.weekdays', 'S,M,T,W,T,F,S').split(',')[(i + weekStart) % 7]}</Text>)}
      </View>
      <For each={weeks}>
        {(week) => (
          <View style={{ flexDirection: 'row' }}>
            {week.map((d) => {
              // the days of the months before and after are only shown
              const other = d.getMonth() !== untrack(shown).m;
              const off = other || outsideDays(d, p.min, p.max) || !!p.disabledDate?.(d);
              const state = () => (other ? 'none' : rangeDay(val(p.value), d));
              const end = () => state() === 'start' || state() === 'end' || state() === 'single';
              return (
                <View testID={other ? undefined : id(d.getDate())} feedback={false} onPress={() => !off && p.onChange(pickRange(val(p.value), d))} style={{ flex: 1, height: 40, alignItems: 'center', justifyContent: 'center' }}>
                  <View pointerEvents='none' style={{ position: 'absolute', left: 0, right: 0, top: 2, bottom: 2, flexDirection: 'row' }}>
                    <View style={{ flex: 1, backgroundColor: () => (state() === 'between' || state() === 'end' ? band() : 'transparent') }} />
                    <View style={{ flex: 1, backgroundColor: () => (state() === 'between' || state() === 'start' ? band() : 'transparent') }} />
                  </View>
                  <View
                    style={{
                      width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', borderWidth: 1,
                      borderColor: () => (d.getTime() === today && state() === 'none' && !other ? theme().c.primary : 'transparent'), backgroundColor: () => (end() ? theme().c.primary : 'transparent'),
                    }}
                  >
                    <Text style={{ fontSize: 16, fontWeight: () => (end() ? '600' : '400'), color: () => theme().c[end() ? 'onPrimary' : off ? 'textDisabled' : 'text'] }}>{d.getDate()}</Text>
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

// ---- the field

export interface DateRangePickerProps {
  value: MaybeSignal<DateRange | null>;
  /** when Done is pressed: a range of one day if only the start was tapped */
  onChange: (range: FullRange) => void;
  label?: Str;
  error?: ErrorText;
  hint?: Str;
  placeholder?: Str;
  /** of the sheet (default the label) */
  title?: Str;
  disabled?: MaybeSignal<boolean>;
  min?: Date;
  max?: Date;
  disabledDate?: (d: Date) => boolean;
  weekStart?: 0 | 1;
  presets?: boolean | readonly RangePreset[];
  /** a day as text (default formatDate: "Mar 5, 2026") */
  format?: (d: Date) => string;
  /** between the two days, default ' – ' */
  separator?: string;
  testID?: string;
}

/** A field that shows a range and opens a calendar in a sheet: <DateRangePicker label='Stay' value={range} onChange={setRange} presets /> */
export const DateRangePicker = (p: DateRangePickerProps) => {
  const format = p.format ?? ((d: Date) => formatDate(d));
  const separator = p.separator ?? ' – ';
  const open = async () => {
    const [draft, setDraft] = createSignal<DateRange | null>(val(p.value));
    const sheet = p.testID && `${p.testID}-sheet`;
    const result = await openSheet<DateRange | null>({
      title: p.title ?? p.label,
      testID: sheet,
      done: () => {
        const r = draft();
        return r?.start ? { start: r.start, end: r.end ?? r.start } : null;
      },
      render: () => (
        <View style={{ paddingHorizontal: 12, gap: 6 }}>
          <Text testID={sheet && `${sheet}-value`} numberOfLines={1} style={{ textAlign: 'center', fontSize: 15, color: col('textSecondary') }}>
            {() => {
              const r = draft();
              return `${r?.start ? format(r.start) : t('ln.startDate', 'Start date')}${separator}${r?.end ? format(r.end) : t('ln.endDate', 'End date')}`;
            }}
          </Text>
          <RangeCalendar value={draft} onChange={setDraft} min={p.min} max={p.max} disabledDate={p.disabledDate} weekStart={p.weekStart} presets={p.presets} testID={p.testID && `${p.testID}-calendar`} />
        </View>
      ),
    });
    if (result?.start && result.end) p.onChange({ start: result.start, end: result.end });
  };
  const text = () => {
    const r = val(p.value);
    return r?.start ? `${format(r.start)}${separator}${r.end ? format(r.end) : ''}` : '';
  };
  return <SelectBox label={p.label} error={p.error} hint={p.hint} placeholder={p.placeholder} disabled={p.disabled} icon={icons.calendar} text={text} onPress={open} testID={p.testID} />;
};
