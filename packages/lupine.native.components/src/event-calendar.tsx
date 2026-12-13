// A calendar of events: EventCalendar shows a month (the events of each day), a week or a day (the hours, the events
// as blocks, side by side where they overlap) or a list of the days with events. A press on an empty place asks for a
// new event there, an event is held and dragged to another time (and day), its lower edge drawn to change its end.
// eventsOn, layoutDay, weekOf, monthWeeks and shiftEvent are pure, for the component and its tests.
import { Child, gesture, Handle, MaybeSignal, ScrollView, Style, Text, View, ViewStyle } from 'lupine.native.core';
import { createMemo, createSignal, onCleanup, untrack } from 'lupine.core';
import * as icons from 'lupine.core/icons';
import { withAlpha } from './color';
import { SegmentedControl } from './controls';
import { t, tr } from './i18n';
import { Icon } from './icons';
import { formatDate } from './pickers';
import { col, theme } from './theme';
import { val } from './ui';

export interface CalendarEvent {
  id: string | number;
  title: string;
  start: Date;
  /** after start; an all-day event ends at the start of the day after its last one (or on its last day) */
  end: Date;
  allDay?: boolean;
  /** default the primary color */
  color?: string;
  location?: string;
}
export type CalendarView = 'month' | 'week' | 'day' | 'list';

const DAY = 86400000;
/** the start of the day of a date (local time) */
export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const two = (n: number) => String(n).padStart(2, '0');
/** 2026-12-13 */
export const dayKey = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const time = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}`;
/** all day, or longer than a day: shown in the row of the whole days */
const wholeDays = (e: CalendarEvent) => !!e.allDay || e.end.getTime() - e.start.getTime() >= DAY;

/** The events on a day (that overlap it), all-day ones first, then by their start. */
export const eventsOn = (events: readonly CalendarEvent[], day: Date) => {
  const from = startOfDay(day).getTime();
  const to = addDays(startOfDay(day), 1).getTime();
  return events
    .filter((e) => e.start.getTime() < to && (e.end.getTime() > from || (e.end.getTime() === e.start.getTime() && e.start.getTime() >= from)))
    .sort((a, b) => Number(wholeDays(b)) - Number(wholeDays(a)) || a.start.getTime() - b.start.getTime() || b.end.getTime() - a.end.getTime());
};

export interface DayBlock {
  event: CalendarEvent;
  /** minutes from midnight */
  start: number;
  end: number;
  /** its column among the events it overlaps, and how many columns they have */
  col: number;
  cols: number;
}
/** The events of a day with a time, placed side by side where they overlap (each group of overlapping ones shares its columns). */
export const layoutDay = (events: readonly CalendarEvent[], day: Date): DayBlock[] => {
  const d0 = startOfDay(day).getTime();
  const d1 = addDays(startOfDay(day), 1).getTime();
  const list = events
    .filter((e) => !wholeDays(e) && e.start.getTime() < d1 && e.end.getTime() > d0)
    .map((e) => ({ event: e, start: (Math.max(e.start.getTime(), d0) - d0) / 60000, end: (Math.min(e.end.getTime(), d1) - d0) / 60000 }))
    .sort((a, b) => a.start - b.start || b.end - a.end);
  const out: DayBlock[] = [];
  let group: DayBlock[] = [];
  let ends: number[] = [];
  let groupEnd = -1;
  const close = () => {
    group.forEach((b) => (b.cols = ends.length));
    group = [];
    ends = [];
  };
  for (const x of list) {
    if (group.length && x.start >= groupEnd) close();
    let c = ends.findIndex((end) => end <= x.start);
    if (c < 0) c = ends.push(x.end) - 1;
    else ends[c] = x.end;
    const b = { ...x, col: c, cols: 1 };
    group.push(b);
    out.push(b);
    groupEnd = Math.max(groupEnd, x.end);
  }
  close();
  return out;
};

/** the 7 days of the week of a date; weekStart 0 is Sunday */
export const weekOf = (d: Date, weekStart: 0 | 1 = 0) => {
  const first = addDays(startOfDay(d), -((d.getDay() - weekStart + 7) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
};
/** the weeks shown for a month (with days of the months before and after) */
export const monthWeeks = (year: number, month: number, weekStart: 0 | 1 = 0) => {
  const before = (new Date(year, month, 1).getDay() - weekStart + 7) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  return Array.from({ length: Math.ceil((before + days) / 7) }, (_, w) => Array.from({ length: 7 }, (_, i) => new Date(year, month, w * 7 + i - before + 1)));
};
/** An event moved by minutes and days (move), or its end moved by minutes (resize; at least step minutes long). */
export const shiftEvent = (e: CalendarEvent, minutes: number, days = 0, mode: 'move' | 'resize' = 'move', step = 15): { start: Date; end: Date } => {
  if (mode === 'resize') return { start: e.start, end: new Date(Math.max(e.start.getTime() + step * 60000, e.end.getTime() + minutes * 60000)) };
  const start = new Date(addDays(e.start, days).getTime() + minutes * 60000);
  return { start, end: new Date(start.getTime() + (e.end.getTime() - e.start.getTime())) };
};

const monthName = (m: number) => t('ln.months', 'January,February,March,April,May,June,July,August,September,October,November,December').split(',')[m];
const weekday = (i: number) => t('ln.weekdaysShort', 'Sun,Mon,Tue,Wed,Thu,Fri,Sat').split(',')[i];

export interface EventCalendarProps {
  events: MaybeSignal<readonly CalendarEvent[]>;
  /** the view shown (with onViewChange), or the first one: defaultView (month) */
  view?: MaybeSignal<CalendarView>;
  defaultView?: CalendarView;
  onViewChange?: (view: CalendarView) => void;
  /** the views to switch between (default all; one: no switch) */
  views?: CalendarView[];
  /** the day shown (with onDateChange), or the first one: defaultDate (today) */
  date?: MaybeSignal<Date>;
  defaultDate?: Date;
  onDateChange?: (date: Date) => void;
  weekStart?: 0 | 1;
  /** the hours of the week and day views (default [0, 24]), the height of one (default 48), the first one shown (default 8) */
  hours?: [number, number];
  hourHeight?: number;
  scrollToHour?: number;
  /** the height of the hours of the week and day views (default 520) */
  height?: number;
  /** minutes a dragged event snaps to (default 15) */
  step?: number;
  onPressEvent?: (event: CalendarEvent) => void;
  /** an empty place was pressed: an hour (on the half hour), or a day (allDay) */
  onPressSlot?: (start: Date, allDay: boolean) => void;
  /** an event was dragged to another time or its end was changed; without it events can't be dragged */
  onChange?: (event: CalendarEvent, change: { start: Date; end: Date }) => void;
  /** the events of a day in the month view (default 3; more: "+2") */
  maxPerDay?: number;
  /** what an event shows in the week and day views (default its title and time) */
  renderEvent?: (event: CalendarEvent) => Child;
  style?: Style<ViewStyle>;
  testID?: string;
}

/**
 * <EventCalendar events={events} onPressSlot={add} onChange={(e, c) => update(e.id, c)} />. testIDs: <testID>-previous,
 * -next, -today, -title, -view-<view>; month: -day-<YYYY-MM-DD>, -more-<YYYY-MM-DD>; week and day: -slot-<YYYY-MM-DD>
 * (a column), -allday-<YYYY-MM-DD>, -now; an event (all views): -event-<id>, its lower edge -event-<id>-end; the list: -empty.
 */
export const EventCalendar = (p: EventCalendarProps) => {
  const id = p.testID ?? 'calendar';
  const weekStart = p.weekStart ?? 0;
  const [h0, h1] = p.hours ?? [0, 24];
  const hourH = p.hourHeight ?? 48;
  const step = p.step ?? 15;
  const views = p.views ?? ['month', 'week', 'day', 'list'];
  const events = () => val(p.events);
  const [ownView, setOwnView] = createSignal<CalendarView>(p.defaultView ?? views[0]);
  const view = () => (p.view !== undefined ? val(p.view) : ownView());
  const setView = (v: CalendarView) => (setOwnView(v), p.onViewChange?.(v));
  const [ownDate, setOwnDate] = createSignal(startOfDay(p.defaultDate ?? new Date()));
  const date = () => (p.date !== undefined ? startOfDay(val(p.date)) : ownDate());
  const setDate = (d: Date) => (setOwnDate(startOfDay(d)), p.onDateChange?.(startOfDay(d)));
  const [now, setNow] = createSignal(new Date());
  const timer = setInterval(() => setNow(new Date()), 60000);
  onCleanup(() => clearInterval(timer));
  const today = () => startOfDay(now());

  const move = (by: number) => {
    const d = date();
    const v = view();
    setDate(v === 'month' || v === 'list' ? new Date(d.getFullYear(), d.getMonth() + by, 1) : addDays(d, v === 'week' ? 7 * by : by));
  };
  const title = () => {
    const d = date();
    switch (view()) {
      case 'week': {
        const w = weekOf(d, weekStart);
        return `${formatDate(w[0])} – ${formatDate(w[6])}`;
      }
      case 'day':
        return `${weekday(d.getDay())}, ${formatDate(d)}`;
      default:
        return t('ln.monthOf', '{month} {y}', { y: d.getFullYear(), month: monthName(d.getMonth()) });
    }
  };
  const viewNames: Record<CalendarView, string> = { month: 'calMonth', week: 'calWeek', day: 'calDay', list: 'calList' };
  const viewWords: Record<CalendarView, string> = { month: 'Month', week: 'Week', day: 'Day', list: 'List' };

  const header = (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <View testID={`${id}-previous`} onPress={() => move(-1)} style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18 }}>
          <Icon name={icons.chevronLeft} size={20} color={col('text')} />
        </View>
        <View testID={`${id}-next`} onPress={() => move(1)} style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18 }}>
          <Icon name={icons.chevronRight} size={20} color={col('text')} />
        </View>
        <Text testID={`${id}-title`} numberOfLines={1} style={{ flex: 1, fontSize: 17, fontWeight: '600', color: col('text'), marginLeft: 4 }}>{title}</Text>
        <View testID={`${id}-today`} onPress={() => setDate(new Date())} style={{ height: 30, paddingHorizontal: 12, borderRadius: 8, justifyContent: 'center', borderWidth: 1, borderColor: () => theme().c.border }}>
          <Text style={{ fontSize: 13, color: col('text') }}>{tr('ln.today', 'Today')}</Text>
        </View>
      </View>
      {views.length > 1 && (
        <SegmentedControl testID={`${id}-view`} options={views.map((v) => ({ value: v, label: t(`ln.${viewNames[v]}`, viewWords[v]) }))} value={view} onChange={setView} />
      )}
    </View>
  );

  const colorOf = (e: CalendarEvent) => e.color ?? theme().c.primary;

  // ---- month

  const monthView = () => {
    const d = date();
    const weeks = monthWeeks(d.getFullYear(), d.getMonth(), weekStart);
    const max = p.maxPerDay ?? 3;
    return (
      <View style={{ borderTopWidth: 1, borderTopColor: () => theme().c.separator }}>
        <View style={{ flexDirection: 'row', height: 26, alignItems: 'center' }}>
          {Array.from({ length: 7 }, (_, i) => <Text style={{ flex: 1, textAlign: 'center', fontSize: 11, color: col('textTertiary') }}>{() => weekday((i + weekStart) % 7)}</Text>)}
        </View>
        {weeks.map((week) => (
          <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: () => theme().c.separator }}>
            {week.map((day, i) => {
              const other = day.getMonth() !== d.getMonth();
              const list = () => eventsOn(events(), day);
              const isToday = () => sameDay(day, today());
              return (
                <View
                  testID={`${id}-day-${dayKey(day)}`} feedback={false}
                  onPress={() => (setDate(day), views.includes('day') ? setView('day') : p.onPressSlot?.(day, true))}
                  style={{ flex: 1, minHeight: 92, paddingVertical: 3, gap: 2, borderLeftWidth: i ? 1 : 0, borderLeftColor: () => theme().c.separator, backgroundColor: () => (other ? theme().c.hover : 'transparent') }}
                >
                  <View style={{ alignSelf: 'center', width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: () => (isToday() ? theme().c.primary : 'transparent') }}>
                    <Text style={{ fontSize: 12, fontWeight: () => (isToday() ? '700' : '400'), color: () => (isToday() ? theme().c.onPrimary : other ? theme().c.textDisabled : theme().c.text) }}>{String(day.getDate())}</Text>
                  </View>
                  {() =>
                    list().slice(0, max).map((e) => {
                      const bar = wholeDays(e);
                      return (
                        <View
                          testID={`${id}-event-${e.id}`} onPress={() => (p.onPressEvent ? p.onPressEvent(e) : (setDate(day), setView('day')))}
                          style={{ flexDirection: 'row', alignItems: 'center', gap: 2, height: 15, marginHorizontal: 2, paddingHorizontal: 2, borderRadius: 3, backgroundColor: () => (bar ? colorOf(e) : withAlpha(colorOf(e), 0.16)) }}
                        >
                          <Text numberOfLines={1} style={{ flex: 1, fontSize: 10, color: () => (bar ? '#ffffff' : theme().c.text) }}>{e.title}</Text>
                        </View>
                      );
                    })
                  }
                  {() =>
                    list().length > max ? (
                      <Text testID={`${id}-more-${dayKey(day)}`} style={{ fontSize: 10, color: col('textSecondary'), paddingHorizontal: 4 }}>{`+${list().length - max}`}</Text>
                    ) : null
                  }
                </View>
              );
            })}
          </View>
        ))}
      </View>
    );
  };

  // ---- week and day: the hours

  const [gridWidth, setGridWidth] = createSignal(0);
  // the event dragged: how far (minutes, days), or its end drawn
  const [drag, setDrag] = createSignal<{ id: CalendarEvent['id']; minutes: number; days: number; mode: 'move' | 'resize' } | null>(null);
  let scroller: Handle | undefined;
  const snap = (minutes: number) => Math.round(minutes / step) * step;
  const blockOf = (b: DayBlock, day: Date, dayIndex: number, count: number, width: () => number) => {
    const e = b.event;
    const mine = () => (drag()?.id === e.id ? drag() : null);
    const editable = !!p.onChange;
    // which one has the finger: the event (held) or its lower edge (the touch reaches the event too)
    let started: 'move' | 'resize' | null = null;
    const pan = (mode: 'move' | 'resize') => (g: { dx: number; dy: number }) => {
      if (started !== mode) return;
      const minutes = snap((g.dy / hourH) * 60);
      const days = mode === 'move' ? Math.max(-dayIndex, Math.min(count - 1 - dayIndex, Math.round(g.dx / Math.max(1, width())))) : 0;
      const d = untrack(drag);
      if (!d || d.minutes !== minutes || d.days !== days) setDrag({ id: e.id, minutes, days, mode });
    };
    const finish = (mode: 'move' | 'resize', cancelled: boolean) => {
      if (started !== mode) return;
      started = null;
      const d = untrack(drag);
      setDrag(null);
      if (!cancelled && d && (d.minutes || d.days)) p.onChange!(e, shiftEvent(e, d.minutes, d.days, d.mode, step));
    };
    const top = () => ((b.start - h0 * 60) / 60) * hourH + (mine()?.mode === 'move' ? (mine()!.minutes / 60) * hourH : 0);
    const height = () => Math.max(18, ((b.end - b.start) / 60) * hourH - 2 + (mine()?.mode === 'resize' ? (mine()!.minutes / 60) * hourH : 0));
    const shown = () => {
      const m = mine();
      return m ? shiftEvent(e, m.minutes, m.days, m.mode, step) : e;
    };
    return (
      <View
        testID={`${id}-event-${e.id}`} grabTouches={() => !!mine()}
        onTouch={gesture({
          slop: 4,
          onLongPress: editable ? () => started !== 'resize' && ((started = 'move'), setDrag({ id: e.id, minutes: 0, days: 0, mode: 'move' })) : undefined,
          onPan: pan('move'),
          onEnd: (_g, cancelled) => finish('move', cancelled),
          onTap: () => started !== 'resize' && p.onPressEvent?.(e),
        })}
        style={{
          position: 'absolute', top, height, zIndex: () => (mine() ? 2 : 1),
          left: () => (b.col * (width() - 4)) / b.cols + 1, width: () => (width() - 4) / b.cols - 2,
          translateX: () => (mine()?.mode === 'move' ? mine()!.days * width() : 0),
          borderRadius: 6, overflow: 'hidden', paddingHorizontal: 4, paddingVertical: 2,
          backgroundColor: () => withAlpha(colorOf(e), mine() ? 0.4 : 0.22), borderLeftWidth: 3, borderLeftColor: () => colorOf(e),
          boxShadow: () => (mine() ? '0 6px 18px rgba(0,0,0,0.3)' : undefined),
        }}
      >
        {p.renderEvent ? (
          p.renderEvent(e)
        ) : (
          <>
            <Text numberOfLines={2} style={{ fontSize: 11, fontWeight: '600', color: col('text') }}>{e.title}</Text>
            <Text numberOfLines={1} style={{ fontSize: 10, color: col('textSecondary') }}>{() => `${time(shown().start)} – ${time(shown().end)}`}</Text>
          </>
        )}
        {editable && (
          <View
            testID={`${id}-event-${e.id}-end`} grabTouches
            onTouch={gesture({ slop: 2, onStart: () => ((started = 'resize'), setDrag({ id: e.id, minutes: 0, days: 0, mode: 'resize' })), onPan: pan('resize'), onEnd: (_g, cancelled) => finish('resize', cancelled) })}
            style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 8 }}
          />
        )}
      </View>
    );
  };

  const hoursView = (days: Date[]) => {
    const count = days.length;
    const colWidth = () => gridWidth() / count;
    const hours = Array.from({ length: h1 - h0 }, (_, i) => h0 + i);
    const allDay = (day: Date) => eventsOn(events(), day).filter(wholeDays);
    const anyAllDay = () => days.some((d) => allDay(d).length > 0);
    return (
      <View style={{ borderTopWidth: 1, borderTopColor: () => theme().c.separator }}>
        {/* the days, and their whole-day events */}
        <View style={{ flexDirection: 'row' }}>
          <View style={{ width: 44 }} />
          {days.map((day) => (
            <View style={{ flex: 1, alignItems: 'center', paddingVertical: 4 }}>
              <Text style={{ fontSize: 11, color: () => (sameDay(day, today()) ? theme().c.primary : theme().c.textTertiary) }}>{() => weekday(day.getDay())}</Text>
              <View style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: () => (sameDay(day, today()) ? theme().c.primary : 'transparent') }}>
                <Text style={{ fontSize: 14, fontWeight: '600', color: () => (sameDay(day, today()) ? theme().c.onPrimary : theme().c.text) }}>{String(day.getDate())}</Text>
              </View>
            </View>
          ))}
        </View>
        {() =>
          anyAllDay() || p.onPressSlot ? (
            <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: () => theme().c.separator }}>
              <View style={{ width: 44, justifyContent: 'center' }}>
                <Text style={{ fontSize: 9, color: col('textTertiary'), textAlign: 'center' }}>{tr('ln.allDay', 'All day')}</Text>
              </View>
              {days.map((day) => (
                <View testID={`${id}-allday-${dayKey(day)}`} feedback={false} onPress={() => p.onPressSlot?.(day, true)} style={{ flex: 1, minHeight: 24, gap: 2, paddingVertical: 2, borderLeftWidth: 1, borderLeftColor: () => theme().c.separator }}>
                  {allDay(day).map((e) => (
                    <View testID={`${id}-event-${e.id}`} onPress={() => p.onPressEvent?.(e)} style={{ height: 18, marginHorizontal: 2, paddingHorizontal: 4, borderRadius: 4, justifyContent: 'center', backgroundColor: () => colorOf(e) }}>
                      <Text numberOfLines={1} style={{ fontSize: 10, color: '#ffffff' }}>{e.title}</Text>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          ) : null
        }
        <ScrollView
          ref={(h) => {
            scroller = h;
            setTimeout(() => scroller?.scrollTo({ y: Math.max(0, ((p.scrollToHour ?? 8) - h0) * hourH - 10), animated: false }), 0);
          }}
          style={{ height: p.height ?? 520, borderTopWidth: 1, borderTopColor: () => theme().c.separator }}
        >
          <View style={{ flexDirection: 'row', height: hours.length * hourH + 8 }}>
            <View style={{ width: 44 }}>
              {hours.map((h, i) => i > 0 && <Text style={{ position: 'absolute', top: i * hourH - 7, right: 6, fontSize: 10, color: col('textTertiary') }}>{`${two(h)}:00`}</Text>)}
            </View>
            <View style={{ flex: 1 }} onLayout={(l) => setGridWidth(l.width)}>
              {hours.map((_, i) => <View pointerEvents='none' style={{ position: 'absolute', left: 0, right: 0, top: i * hourH, height: 1, backgroundColor: () => theme().c.separator }} />)}
              <View style={{ flexDirection: 'row', flex: 1 }}>
                {days.map((day, di) => {
                  const blocks = createMemo(() => layoutDay(events(), day));
                  return (
                    <View style={{ flex: 1, borderLeftWidth: 1, borderLeftColor: () => theme().c.separator }}>
                      {/* the empty places: a press asks for a new event */}
                      <View
                        testID={`${id}-slot-${dayKey(day)}`} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
                        onTouch={gesture({
                          onTap: (pt) => {
                            if (!p.onPressSlot) return;
                            const minutes = Math.floor((h0 * 60 + (pt.y / hourH) * 60) / 30) * 30;
                            p.onPressSlot(new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes), false);
                          },
                        })}
                      />
                      {() => blocks().map((b) => blockOf(b, day, di, count, colWidth))}
                      {() => {
                        const n = now();
                        const m = n.getHours() * 60 + n.getMinutes();
                        return sameDay(day, n) && m >= h0 * 60 && m <= h1 * 60 ? (
                          <View testID={`${id}-now`} pointerEvents='none' style={{ position: 'absolute', left: -4, right: 0, top: ((m - h0 * 60) / 60) * hourH - 1, height: 2, zIndex: 3, backgroundColor: () => theme().c.error }}>
                            <View style={{ position: 'absolute', left: 0, top: -3, width: 8, height: 8, borderRadius: 4, backgroundColor: () => theme().c.error }} />
                          </View>
                        ) : null;
                      }}
                    </View>
                  );
                })}
              </View>
            </View>
          </View>
        </ScrollView>
      </View>
    );
  };

  // ---- list: the days of the month with events

  const listView = () => {
    const d = date();
    const days = Array.from({ length: new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() }, (_, i) => new Date(d.getFullYear(), d.getMonth(), i + 1));
    const withEvents = () => days.map((day) => ({ day, list: eventsOn(events(), day) })).filter((x) => x.list.length);
    return (
      <View style={{ gap: 12 }}>
        {() =>
          withEvents().length ? (
            withEvents().map(({ day, list }) => (
              <View style={{ gap: 6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ fontSize: 13, fontWeight: '600', color: () => (sameDay(day, today()) ? theme().c.primary : theme().c.textSecondary) }}>{() => `${weekday(day.getDay())}, ${formatDate(day)}`}</Text>
                  {sameDay(day, today()) && <Text style={{ fontSize: 12, color: col('primary') }}>{tr('ln.today', 'Today')}</Text>}
                </View>
                <View style={{ borderRadius: 12, overflow: 'hidden', backgroundColor: () => theme().c.bgElevated }}>
                  {list.map((e, i) => (
                    <View testID={`${id}-event-${e.id}`} onPress={() => p.onPressEvent?.(e)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 9, borderTopWidth: i ? 1 : 0, borderTopColor: () => theme().c.separator }}>
                      <View style={{ width: 46 }}>
                        <Text style={{ fontSize: 12, color: col('textSecondary') }}>{wholeDays(e) ? tr('ln.allDay', 'All day') : time(sameDay(e.start, day) ? e.start : startOfDay(day))}</Text>
                        {!wholeDays(e) && <Text style={{ fontSize: 11, color: col('textTertiary') }}>{sameDay(e.end, day) ? time(e.end) : '24:00'}</Text>}
                      </View>
                      <View style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: () => colorOf(e) }} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text numberOfLines={1} style={{ fontSize: 15, color: col('text') }}>{e.title}</Text>
                        {e.location && <Text numberOfLines={1} style={{ fontSize: 12, color: col('textTertiary') }}>{e.location}</Text>}
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            ))
          ) : (
            <View testID={`${id}-empty`} style={{ height: 120, alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <Icon name={icons.calendar} size={28} color={col('textTertiary')} />
              <Text style={{ fontSize: 14, color: col('textTertiary') }}>{tr('ln.noEvents', 'No events')}</Text>
            </View>
          )
        }
      </View>
    );
  };

  return (
    <View testID={id} style={{ gap: 12, ...p.style }}>
      {header}
      {() => {
        const v = view();
        date();
        return untrack(() => (v === 'month' ? monthView() : v === 'list' ? listView() : hoursView(v === 'week' ? weekOf(date(), weekStart) : [date()])));
      }}
    </View>
  );
};
