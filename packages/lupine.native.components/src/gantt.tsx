// A Gantt chart: the tasks as rows, each a bar on a time line of days, weeks or months; the share done in the bar,
// milestones, groups, arrows from the tasks a task waits for. A bar is held and dragged to other days, its right end
// drawn to change its end. ganttRange, ganttTicks, dayOffset and shiftTask are pure, for the component and its tests.
import { gesture, Handle, MaybeSignal, ScrollView, Style, Svg, Text, View, ViewStyle } from 'lupine.native.core';
import { createEffect, createMemo, createSignal, untrack } from 'lupine.core';
import { withAlpha } from './color';
import { t } from './i18n';
import { col, theme } from './theme';
import { val } from './ui';

export interface GanttTask {
  id: string | number;
  title: string;
  start: Date;
  /** the day after its last day (a task of one day: start + 1 day); a milestone: its day */
  end: Date;
  /** 0 to 1 */
  progress?: number;
  color?: string;
  /** a group of the tasks under it: a thin bar with ends; its title in bold */
  group?: boolean;
  /** a moment, not a time: a diamond */
  milestone?: boolean;
  /** indented under a group (1, 2) */
  level?: number;
  /** the tasks it waits for: arrows from their ends */
  dependsOn?: readonly (string | number)[];
}
export type GanttScale = 'day' | 'week' | 'month';

const DAY = 86400000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** whole days from a to b (local days: a change of the clock doesn't count) */
export const dayOffset = (from: Date, d: Date) => Math.round((startOfDay(d).getTime() - startOfDay(from).getTime()) / DAY) + (d.getTime() - startOfDay(d).getTime()) / DAY;
/** the first and the last day to show: the tasks with some days around them (a whole week or month for those scales) */
export const ganttRange = (tasks: readonly GanttTask[], scale: GanttScale = 'day', pad = 2): [Date, Date] => {
  if (!tasks.length) {
    const d = startOfDay(new Date());
    return [addDays(d, -pad), addDays(d, 14)];
  }
  const a = Math.min(...tasks.map((x) => x.start.getTime()));
  const b = Math.max(...tasks.map((x) => x.end.getTime()));
  let from = addDays(new Date(a), -pad);
  let to = addDays(startOfDay(new Date(b)), pad + 1);
  if (scale === 'week') {
    from = addDays(from, -((from.getDay() + 6) % 7));
    to = addDays(to, (8 - to.getDay()) % 7);
  } else if (scale === 'month') {
    from = new Date(from.getFullYear(), from.getMonth(), 1);
    to = new Date(to.getFullYear(), to.getMonth() + 1, 1);
  }
  return [from, to];
};
/** the width of a day for a scale */
export const dayWidthOf = (scale: GanttScale) => (scale === 'day' ? 36 : scale === 'week' ? 14 : 4);

export interface GanttTick {
  /** days from the first day */
  at: number;
  /** days it covers */
  days: number;
  label: string;
}
const monthName = (m: number, short = true) => {
  const name = t('ln.months', 'January,February,March,April,May,June,July,August,September,October,November,December').split(',')[m];
  return short && /^[A-Z]/.test(name) ? name.slice(0, 3) : name;
};
/** The two rows of the header: [above (months, or years), below (days, weeks from Monday, or months)]. */
export const ganttTicks = (from: Date, to: Date, scale: GanttScale): [GanttTick[], GanttTick[]] => {
  const top: GanttTick[] = [];
  const bottom: GanttTick[] = [];
  const total = dayOffset(from, to);
  const push = (list: GanttTick[], start: Date, end: Date, label: string) => {
    const at = Math.max(0, dayOffset(from, start));
    const days = Math.min(total, dayOffset(from, end)) - at;
    if (days > 0) list.push({ at, days, label });
  };
  if (scale === 'month') {
    for (let y = from.getFullYear(); y <= to.getFullYear(); y++) push(top, new Date(y, 0, 1), new Date(y + 1, 0, 1), String(y));
  } else {
    for (let d = new Date(from.getFullYear(), from.getMonth(), 1); d < to; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
      push(top, d, new Date(d.getFullYear(), d.getMonth() + 1, 1), t('ln.monthOf', '{month} {y}', { y: d.getFullYear(), month: monthName(d.getMonth(), false) }));
    }
  }
  if (scale === 'day') for (let i = 0; i < total; i++) bottom.push({ at: i, days: 1, label: String(addDays(from, i).getDate()) });
  else if (scale === 'week') {
    for (let d = addDays(from, -((from.getDay() + 6) % 7)); d < to; d = addDays(d, 7)) push(bottom, d, addDays(d, 7), String(d.getDate()));
  } else {
    for (let d = new Date(from.getFullYear(), from.getMonth(), 1); d < to; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) push(bottom, d, new Date(d.getFullYear(), d.getMonth() + 1, 1), monthName(d.getMonth()));
  }
  return [top, bottom];
};
/** A task moved by days (move), or its end moved (resize; at least one day long). */
export const shiftTask = (task: GanttTask, days: number, mode: 'move' | 'resize' = 'move'): { start: Date; end: Date } =>
  mode === 'move'
    ? { start: addDays(task.start, days), end: addDays(task.end, days) }
    : { start: task.start, end: addDays(task.end, Math.max(days, -(dayOffset(task.start, task.end) - 1))) };

export interface GanttProps {
  tasks: MaybeSignal<readonly GanttTask[]>;
  /** days (default), weeks or months */
  scale?: MaybeSignal<GanttScale>;
  /** the first and the last day shown (default from the tasks) */
  range?: MaybeSignal<[Date, Date] | undefined>;
  /** a task was dragged to other days, or its end was changed; without it bars can't be dragged */
  onChange?: (task: GanttTask, change: { start: Date; end: Date }) => void;
  onPressTask?: (task: GanttTask) => void;
  /** the width of the titles (default 128), the height of a row (default 40) */
  labelWidth?: number;
  rowHeight?: number;
  /** a line at today (default true) */
  today?: boolean;
  style?: Style<ViewStyle>;
  testID?: string;
}

/**
 * <Gantt tasks={tasks} scale='week' onChange={(task, c) => update(task.id, c)} />. testIDs: <testID>-title-<id> (the
 * title of a row), -bar-<id>, -bar-<id>-end (its right end), -bar-<id>-progress, -today, -scroll.
 */
export const Gantt = (p: GanttProps) => {
  const id = p.testID ?? 'gantt';
  const rowH = p.rowHeight ?? 40;
  const labelW = p.labelWidth ?? 128;
  const tasks = () => val(p.tasks);
  const scale = () => val(p.scale ?? 'day');
  const range = createMemo(() => val(p.range) ?? ganttRange(tasks(), scale()));
  const dayW = () => dayWidthOf(scale());
  const total = () => dayOffset(range()[0], range()[1]);
  const ticks = createMemo(() => ganttTicks(range()[0], range()[1], scale()));
  const x = (d: Date) => dayOffset(range()[0], d) * dayW();
  const [drag, setDrag] = createSignal<{ id: GanttTask['id']; days: number; mode: 'move' | 'resize' } | null>(null);
  const shown = (task: GanttTask) => {
    const d = drag();
    return d && d.id === task.id ? shiftTask(task, d.days, d.mode) : task;
  };
  let scroller: Handle | undefined;
  const headerH = 48;
  // how far the time line is scrolled: the months above stay in sight
  const [scrollX, setScrollX] = createSignal(0);
  const now = startOfDay(new Date());
  // today near the left, when it is shown (again for another scale)
  const toToday = () => {
    const at = x(now);
    if (at > 0 && at < total() * dayW()) scroller?.scrollTo({ x: Math.max(0, at - 3 * dayW()), animated: false });
    else scroller?.scrollTo({ x: 0, animated: false });
  };
  createEffect(() => {
    scale();
    setTimeout(() => untrack(toToday), 0);
  });

  // the arrows from the end of what a task waits for to its start
  const arrows = () => {
    const list = tasks();
    const row = new Map(list.map((task, i) => [task.id, i] as const));
    const paths: string[] = [];
    list.forEach((task, i) => {
      for (const dep of task.dependsOn ?? []) {
        const j = row.get(dep);
        if (j === undefined) continue;
        const a = shown(list[j]);
        const b = shown(task);
        const x1 = x(list[j].milestone ? a.start : a.end) + (list[j].milestone ? 7 : 0);
        const y1 = j * rowH + rowH / 2;
        const x2 = x(b.start) - (task.milestone ? 7 : 0);
        const y2 = i * rowH + rowH / 2;
        const mid = Math.max(x1 + 6, Math.min(x2 - 6, x1 + 10));
        const path = mid <= x2 - 6
          ? `M${x1} ${y1}H${mid}V${y2}H${x2 - 1}`
          : `M${x1} ${y1}H${x1 + 8}V${y1 + (y2 > y1 ? rowH / 2 : -rowH / 2)}H${x2 - 10}V${y2}H${x2 - 1}`;
        paths.push(`<path d="${path}" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M${x2 - 6} ${y2 - 4}L${x2} ${y2}L${x2 - 6} ${y2 + 4}Z" fill="currentColor"/>`);
      }
    });
    const w = total() * dayW();
    const h = list.length * rowH;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${paths.join('')}</svg>`;
  };

  const bar = (task: GanttTask) => {
    const color = () => task.color ?? theme().c.primary;
    const mine = () => drag()?.id === task.id;
    const editable = !!p.onChange && !task.group;
    let started: 'move' | 'resize' | null = null;
    const pan = (mode: 'move' | 'resize') => (g: { dx: number }) => {
      if (started !== mode) return;
      const days = Math.round(g.dx / dayW());
      if (untrack(drag)?.days !== days) setDrag({ id: task.id, days, mode });
    };
    const finish = (mode: 'move' | 'resize', cancelled: boolean) => {
      if (started !== mode) return;
      started = null;
      const d = untrack(drag);
      setDrag(null);
      if (!cancelled && d && d.days) p.onChange!(task, shiftTask(task, d.days, d.mode));
    };
    const left = () => x(shown(task).start);
    const width = () => Math.max(dayW() / 2, x(shown(task).end) - left());
    const touch = gesture({
      slop: 4,
      onLongPress: editable ? () => started !== 'resize' && ((started = 'move'), setDrag({ id: task.id, days: 0, mode: 'move' })) : undefined,
      onPan: pan('move'),
      onEnd: (_g, cancelled) => finish('move', cancelled),
      onTap: () => started !== 'resize' && p.onPressTask?.(task),
    });
    if (task.milestone) {
      return (
        <View
          testID={`${id}-bar-${task.id}`} grabTouches={mine} onTouch={touch}
          style={{ position: 'absolute', top: rowH / 2 - 9, left: () => left() - 9, width: 18, height: 18, alignItems: 'center', justifyContent: 'center' }}
        >
          <View style={{ width: 13, height: 13, rotate: 45, borderRadius: 2, backgroundColor: color, boxShadow: () => (mine() ? '0 4px 12px rgba(0,0,0,0.3)' : undefined) }} />
        </View>
      );
    }
    if (task.group) {
      return (
        <View testID={`${id}-bar-${task.id}`} onPress={() => p.onPressTask?.(task)} style={{ position: 'absolute', top: rowH / 2 - 4, left, width, height: 8 }}>
          <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 5, backgroundColor: () => theme().c.textSecondary, borderRadius: 1 }} />
          <View style={{ position: 'absolute', left: 0, top: 0, width: 4, height: 9, backgroundColor: () => theme().c.textSecondary }} />
          <View style={{ position: 'absolute', right: 0, top: 0, width: 4, height: 9, backgroundColor: () => theme().c.textSecondary }} />
        </View>
      );
    }
    const progress = Math.max(0, Math.min(1, task.progress ?? 0));
    return (
      <View
        testID={`${id}-bar-${task.id}`} grabTouches={mine} onTouch={touch}
        style={{
          position: 'absolute', top: 8, height: rowH - 16, left, width, borderRadius: 6, overflow: 'hidden', zIndex: () => (mine() ? 2 : 1),
          backgroundColor: () => withAlpha(color(), 0.3), borderWidth: () => (mine() ? 1 : 0), borderColor: color,
          boxShadow: () => (mine() ? '0 6px 16px rgba(0,0,0,0.3)' : undefined),
        }}
      >
        {progress > 0 && <View testID={`${id}-bar-${task.id}-progress`} style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: () => width() * progress, backgroundColor: color }} />}
        <Text numberOfLines={1} style={{ position: 'absolute', left: 6, right: 10, top: 0, bottom: 0, lineHeight: rowH - 16, fontSize: 11, fontWeight: '600', color: () => (progress > 0.45 ? '#ffffff' : theme().c.text) }}>
          {() => (width() > 60 ? (progress ? `${Math.round(progress * 100)}%` : '') : '')}
        </Text>
        {editable && (
          <View
            testID={`${id}-bar-${task.id}-end`} grabTouches='x'
            onTouch={gesture({ slop: 2, onStart: () => ((started = 'resize'), setDrag({ id: task.id, days: 0, mode: 'resize' })), onPan: pan('resize'), onEnd: (_g, cancelled) => finish('resize', cancelled) })}
            style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 10, alignItems: 'center', justifyContent: 'center' }}
          >
            <View style={{ width: 2, height: 10, borderRadius: 1, backgroundColor: () => withAlpha(theme().c.text, 0.5) }} />
          </View>
        )}
      </View>
    );
  };

  return (
    <View testID={id} style={{ flexDirection: 'row', borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: () => theme().c.separator, ...p.style }}>
      {/* the titles */}
      <View style={{ width: labelW, borderRightWidth: 1, borderRightColor: () => theme().c.separator, backgroundColor: () => theme().c.bgElevated }}>
        <View style={{ height: headerH, justifyContent: 'flex-end', paddingHorizontal: 10, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: () => theme().c.separator }}>
          <Text style={{ fontSize: 11, color: col('textTertiary') }}>{() => t('ln.tasksN', '{n} tasks', { n: tasks().filter((x) => !x.group).length })}</Text>
        </View>
        {() =>
          tasks().map((task) => (
            <View
              testID={`${id}-title-${task.id}`} onPress={() => p.onPressTask?.(task)}
              style={{ height: rowH, flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 10 + (task.level ?? 0) * 12, paddingRight: 8, borderBottomWidth: 1, borderBottomColor: () => theme().c.separator }}
            >
              {!task.group && <View style={{ width: 6, height: 6, borderRadius: task.milestone ? 1 : 3, rotate: task.milestone ? 45 : 0, backgroundColor: () => task.color ?? theme().c.primary }} />}
              <Text numberOfLines={1} style={{ flex: 1, fontSize: 13, fontWeight: task.group ? '700' : '400', color: col('text') }}>{task.title}</Text>
            </View>
          ))
        }
      </View>
      {/* the time line */}
      <ScrollView
        testID={`${id}-scroll`} horizontal style={{ flex: 1 }} onScroll={(e) => setScrollX(e.x)}
        ref={(h) => {
          scroller = h;
          setTimeout(toToday, 0);
        }}
      >
        <View style={{ width: () => total() * dayW() }}>
          <View style={{ height: headerH, borderBottomWidth: 1, borderBottomColor: () => theme().c.separator }}>
            {() =>
              ticks()[0].map((tk) => (
                <View style={{ position: 'absolute', top: 0, height: 22, left: tk.at * dayW(), width: tk.days * dayW(), justifyContent: 'center', borderLeftWidth: tk.at ? 1 : 0, borderLeftColor: () => theme().c.separator }}>
                  <Text
                    numberOfLines={1}
                    style={{ position: 'absolute', top: 4, width: 110, left: () => Math.max(6, Math.min(scrollX() - tk.at * dayW() + 6, tk.days * dayW() - 110)), fontSize: 11, fontWeight: '600', color: col('textSecondary') }}
                  >
                    {tk.label}
                  </Text>
                </View>
              ))
            }
            {() =>
              ticks()[1].map((tk) => {
                const d = addDays(range()[0], tk.at);
                const weekend = scale() === 'day' && (d.getDay() === 0 || d.getDay() === 6);
                const isToday = scale() === 'day' && d.getTime() === now.getTime();
                return (
                  <View style={{ position: 'absolute', top: 22, height: headerH - 22, left: tk.at * dayW(), width: tk.days * dayW(), alignItems: scale() === 'day' ? 'center' : 'flex-start', paddingHorizontal: scale() === 'day' ? 0 : 4, justifyContent: 'center', borderLeftWidth: 1, borderLeftColor: () => theme().c.separator }}>
                    <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: isToday ? '700' : '400', color: () => (isToday ? theme().c.primary : weekend ? theme().c.textTertiary : theme().c.textSecondary) }}>{tk.label}</Text>
                  </View>
                );
              })
            }
          </View>
          <View style={{ height: () => tasks().length * rowH }}>
            {/* weekends, the lines of the rows, today */}
            {() =>
              scale() === 'day'
                ? ticks()[1].filter((tk) => [0, 6].includes(addDays(range()[0], tk.at).getDay())).map((tk) => (
                    <View pointerEvents='none' style={{ position: 'absolute', top: 0, bottom: 0, left: tk.at * dayW(), width: dayW(), backgroundColor: () => theme().c.hover }} />
                  ))
                : null
            }
            {() => tasks().map((_, i) => <View pointerEvents='none' style={{ position: 'absolute', left: 0, right: 0, top: (i + 1) * rowH - 1, height: 1, backgroundColor: () => theme().c.separator }} />)}
            {() =>
              p.today !== false && now >= range()[0] && now < range()[1] ? (
                <View testID={`${id}-today`} pointerEvents='none' style={{ position: 'absolute', top: 0, bottom: 0, left: x(now) + (scale() === 'day' ? dayW() / 2 : 0) - 1, width: 2, backgroundColor: () => withAlpha(theme().c.error, 0.7) }} />
              ) : null
            }
            <Svg markup={arrows} color={() => theme().c.textTertiary} style={{ position: 'absolute', left: 0, top: 0, width: () => total() * dayW(), height: () => tasks().length * rowH }} />
            {() => tasks().map((task, i) => <View style={{ position: 'absolute', left: 0, right: 0, top: i * rowH, height: rowH }}>{bar(task)}</View>)}
          </View>
        </View>
      </ScrollView>
    </View>
  );
};
