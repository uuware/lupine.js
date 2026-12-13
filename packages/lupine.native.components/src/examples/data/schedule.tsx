import { createSignal, View } from 'lupine.native.core';
import { CalendarEvent, dayKey, EventCalendar, eventsOn, Gantt, GanttScale, GanttTask, ganttRange, ganttTicks, layoutDay, SegmentedControl, shiftEvent, shiftTask, startOfDay, T, weekOf } from '../../index';
import type { Example } from '../types';

// ---- EventCalendar: the events of this week, wherever today is

const at = (day: number, h: number, m = 0) => {
  const d = startOfDay(new Date());
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + day, h, m);
};
const two = (n: number) => String(n).padStart(2, '0');
const hm = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}`;
const startEvents = (): CalendarEvent[] => [
  { id: 'standup', title: 'Stand-up', start: at(0, 9), end: at(0, 9, 30), color: '#1677ff' },
  { id: 'review', title: 'Design review', start: at(0, 9, 15), end: at(0, 11), color: '#7048e8', location: 'Room 2' },
  { id: 'lunch', title: 'Lunch with Ada', start: at(0, 12, 30), end: at(0, 13, 30), color: '#e8590c', location: 'Café' },
  { id: 'focus', title: 'Focus time', start: at(1, 14), end: at(1, 17), color: '#00a86b' },
  { id: 'conf', title: 'Conference', start: at(2, 0), end: at(4, 0), allDay: true, color: '#d6336c' },
  { id: 'gym', title: 'Gym', start: at(-1, 18), end: at(-1, 19, 30), color: '#f59f00' },
  { id: 'call', title: 'Call with the team in Tokyo', start: at(3, 8), end: at(3, 9), color: '#0c8599' },
];
const Calendars = () => {
  const [events, setEvents] = createSignal(startEvents());
  const [last, setLast] = createSignal('');
  let next = 1;
  return (
    <>
      <EventCalendar
        testID='cal' events={events} weekStart={1} height={420}
        onPressEvent={(e) => setLast(`open: ${e.title}`)}
        onPressSlot={(start, allDay) => {
          const id = `new${next++}`;
          const end = allDay ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1) : new Date(start.getTime() + 3600000);
          setEvents([...events(), { id, title: 'New event', start, end, allDay }]);
          setLast(`new: ${allDay ? dayKey(start) : hm(start)}`);
        }}
        onChange={(e, c) => {
          setEvents(events().map((x) => (x.id === e.id ? { ...x, ...c } : x)));
          setLast(`${e.title}: ${hm(c.start)} – ${hm(c.end)}${dayKey(c.start) !== dayKey(e.start) ? ` (${dayKey(c.start)})` : ''}`);
        }}
      />
      <T testID='cal-last' kind='caption'>{() => last() || 'Week and day: press an empty hour for a new event, hold an event to move it, draw its lower edge.'}</T>
    </>
  );
};

// ---- Gantt: a small project around today

const day = (n: number) => at(n, 0);
const startTasks = (): GanttTask[] => [
  { id: 'plan', title: 'Planning', start: day(-6), end: day(2), group: true },
  { id: 'research', title: 'Research', start: day(-6), end: day(-2), progress: 1, level: 1, color: '#7048e8' },
  { id: 'spec', title: 'Write the spec', start: day(-2), end: day(2), progress: 0.6, level: 1, color: '#7048e8', dependsOn: ['research'] },
  { id: 'build', title: 'Build', start: day(2), end: day(14), group: true },
  { id: 'ui', title: 'Screens', start: day(2), end: day(9), progress: 0.2, level: 1, color: '#1677ff', dependsOn: ['spec'] },
  { id: 'api', title: 'Server', start: day(3), end: day(10), progress: 0.1, level: 1, color: '#0c8599', dependsOn: ['spec'] },
  { id: 'test', title: 'Testing', start: day(9), end: day(14), level: 1, color: '#e8590c', dependsOn: ['ui', 'api'] },
  { id: 'launch', title: 'Launch', start: day(15), end: day(15), milestone: true, color: '#d6336c', dependsOn: ['test'] },
];
const Gantts = () => {
  const [tasks, setTasks] = createSignal(startTasks());
  const [scale, setScale] = createSignal<GanttScale>('day');
  const [last, setLast] = createSignal('');
  return (
    <>
      <SegmentedControl testID='gantt-scale' options={[{ value: 'day', label: 'Days' }, { value: 'week', label: 'Weeks' }, { value: 'month', label: 'Months' }]} value={scale} onChange={setScale} />
      <Gantt
        testID='gantt' tasks={tasks} scale={scale}
        onPressTask={(task) => setLast(`open: ${task.title}`)}
        onChange={(task, c) => {
          setTasks(tasks().map((x) => (x.id === task.id ? { ...x, ...c } : x)));
          setLast(`${task.title}: ${dayKey(c.start)} – ${dayKey(new Date(c.end.getTime() - 1))}`);
        }}
      />
      <T testID='gantt-last' kind='caption'>{() => last() || 'Hold a bar and drag it to other days; draw its right end to change its end.'}</T>
      <View style={{ height: 4 }} />
    </>
  );
};

export const dataSchedule: Example[] = [
  {
    id: 'eventcalendar', title: 'EventCalendar', render: Calendars,
    test: async (t) => {
      const ev = (id: string, s: [number, number, number], e: [number, number, number]): CalendarEvent => ({ id, title: id, start: at(...s), end: at(...e) });
      const blocks = layoutDay([ev('a', [0, 9, 0], [0, 10, 0]), ev('b', [0, 9, 30], [0, 11, 0]), ev('c', [0, 10, 0], [0, 10, 30]), ev('d', [0, 12, 0], [0, 13, 0])], at(0, 0));
      t.check('layoutDay: side by side', blocks.map((b) => `${b.event.id}${b.col}/${b.cols}`).join(' '), 'a0/2 b1/2 c0/2 d0/1');
      t.check('eventsOn: all day first', eventsOn(startEvents(), at(2, 0)).map((e) => e.id).join(), 'conf');
      t.check('shiftEvent: a day later, an hour earlier', hm(shiftEvent(startEvents()[2], -60, 1).start), '11:30');
      t.check('weekOf: from Monday', weekOf(at(0, 0), 1)[0].getDay(), 1);
      const today = dayKey(at(0, 0));
      t.check('EventCalendar: the month', t.exists(`cal-day-${today}`), true);
      t.check('EventCalendar: events of a day', t.exists('cal-event-standup'), true);
      await t.shot('data-eventcalendar-month');
      await t.click(`cal-day-${today}`, 300);
      t.check('EventCalendar: a day opens it', t.exists(`cal-slot-${today}`), true);
      await t.click('cal-view-week', 300);
      t.check('EventCalendar: the week', t.exists(`cal-slot-${dayKey(weekOf(at(0, 0), 1)[6])}`), true);
      t.check('EventCalendar: side by side', Number(t.act('cal-event-standup', 'width')) < Number(t.act(`cal-slot-${today}`, 'width')) * 0.6, true);
      t.check('EventCalendar: the row of whole days', t.exists('cal-event-conf') || !weekOf(at(0, 0), 1).some((d) => dayKey(d) === dayKey(at(2, 0))), true);
      // a press at 15:00
      t.touch(`cal-slot-${today}`, 'start', 10, 15 * 48 + 10);
      t.touch(`cal-slot-${today}`, 'end', 10, 15 * 48 + 10);
      await t.sleep(200);
      t.check('EventCalendar: a new event', t.text('cal-last'), 'new: 15:00');
      // hold lunch and drag it an hour down
      t.touch('cal-event-lunch', 'start', 10, 10);
      await t.sleep(650);
      for (let i = 1; i <= 6; i++) {
        await t.sleep(30);
        t.touch('cal-event-lunch', 'move', 10, 10 + i * 8);
      }
      await t.shot('data-eventcalendar', 200);
      t.touch('cal-event-lunch', 'end', 10, 58);
      await t.sleep(300);
      t.check('EventCalendar: moved', t.text('cal-last'), 'Lunch with Ada: 13:30 – 14:30');
      // its lower edge: half an hour longer
      await t.drag('cal-event-standup-end', [4, 4], [4, 28], { steps: 4 });
      await t.sleep(300);
      t.check('EventCalendar: longer', t.text('cal-last'), 'Stand-up: 09:00 – 10:00');
      t.touch('cal-event-review', 'start', 10, 10);
      t.touch('cal-event-review', 'end', 10, 10);
      await t.sleep(200);
      t.check('EventCalendar: a press', t.text('cal-last'), 'open: Design review');
      await t.click('cal-view-day', 300);
      const title = t.text('cal-title');
      await t.click('cal-next', 300);
      t.check('EventCalendar: the next day', t.text('cal-title') !== title, true);
      await t.click('cal-today', 300);
      t.check('EventCalendar: today', t.text('cal-title'), title);
      await t.click('cal-view-list', 300);
      t.check('EventCalendar: the list', t.exists('cal-event-lunch'), true);
      await t.shot('data-eventcalendar-list');
      await t.click('cal-next', 200);
      await t.click('cal-next', 300);
      t.check('EventCalendar: nothing in two months', t.exists('cal-empty'), true);
      await t.click('cal-today', 200);
      await t.click('cal-view-month', 300);
    },
  },

  {
    id: 'gantt', title: 'Gantt', render: Gantts,
    test: async (t) => {
      const [from, to] = ganttRange(startTasks(), 'day');
      t.check('ganttRange: 2 days around', [dayKey(from), dayKey(to)].join(' '), `${dayKey(day(-8))} ${dayKey(day(18))}`);
      t.check('ganttTicks: a day each', ganttTicks(from, to, 'day')[1].length, 26);
      t.check('ganttTicks: weeks from Monday', ganttTicks(...ganttRange(startTasks(), 'week'), 'week')[1].every((tk) => tk.days === 7), true);
      t.check('shiftTask: at least a day', dayKey(shiftTask(startTasks()[1], -9, 'resize').end), dayKey(day(-5)));
      t.check('Gantt: titles', t.exists('gantt-title-spec') && t.exists('gantt-title-launch'), true);
      t.check('Gantt: progress', Math.round(Number(t.act('gantt-bar-spec-progress', 'width')) / Number(t.act('gantt-bar-spec', 'width')) * 10), 6);
      t.check('Gantt: today', t.exists('gantt-today'), true);
      await t.shot('data-gantt');
      // the right end of Screens: two days longer
      await t.drag('gantt-bar-ui-end', [5, 10], [5 + 72, 10], { steps: 6 });
      await t.sleep(300);
      t.check('Gantt: longer', t.text('gantt-last'), `Screens: ${dayKey(day(2))} – ${dayKey(day(10))}`);
      // hold Server, three days later
      await t.drag('gantt-bar-api', [20, 10], [20 + 108, 10], { hold: 650, steps: 6 });
      await t.sleep(300);
      t.check('Gantt: moved', t.text('gantt-last'), `Server: ${dayKey(day(6))} – ${dayKey(day(12))}`);
      t.touch('gantt-bar-research', 'start', 10, 10);
      t.touch('gantt-bar-research', 'end', 10, 10);
      await t.sleep(200);
      t.check('Gantt: a press', t.text('gantt-last'), 'open: Research');
      await t.click('gantt-scale-week', 400);
      t.check('Gantt: weeks', Number(t.act('gantt-bar-research', 'width')), (w: number) => Math.abs(w - 4 * 14) < 2);
      await t.shot('data-gantt-weeks');
      await t.click('gantt-scale-month', 400);
      t.check('Gantt: months', Number(t.act('gantt-bar-research', 'width')), (w: number) => Math.abs(w - 4 * 4) < 2);
      await t.click('gantt-scale-day', 300);
    },
  },
];
