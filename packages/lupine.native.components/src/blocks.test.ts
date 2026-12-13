import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { codeMarks } from './code-block';
import { formatDuration, traceSummary } from './chat';
import { questionError, visibleQuestions } from './questionnaire';
import { filterItems, filterText, matchFilter, newFilter, operatorsOf, type FilterField } from './filters';
import { moveCard } from './kanban';
import { eventsOn, layoutDay, monthWeeks, shiftEvent, weekOf, type CalendarEvent } from './event-calendar';
import { dayOffset, ganttRange, ganttTicks, shiftTask } from './gantt';

describe('codeMarks', () => {
  it('a diff: + and - lines, not the --- and +++ headers', () => {
    assert.deepEqual(codeMarks('--- a/x\n+++ b/x\n a\n-b\n+c', true), [[3, 'del'], [4, 'add']]);
  });
  it('highlighted lines from 1; no diff without diff', () => {
    assert.deepEqual(codeMarks('a\n+b\nc', false, [1, 3]), [[0, 'mark'], [2, 'mark']]);
  });
});

describe('trace', () => {
  it('counts the steps inside, the time of the top ones', () => {
    const s = traceSummary([
      { id: 'a', title: '', status: 'done', duration: 1000, steps: [{ id: 'b', title: '', status: 'failed', duration: 400 }] },
      { id: 'c', title: '', status: 'running' },
    ]);
    assert.deepEqual(s, { count: 3, failed: 1, running: true, duration: 1000 });
  });
  it('durations', () => {
    assert.equal(formatDuration(80), '80 ms');
    assert.equal(formatDuration(2500), '2.5 s');
    assert.equal(formatDuration(125000), '2 m 5 s');
  });
});

describe('questionnaire', () => {
  const qs = [
    { id: 'a', type: 'scale' as const, title: 'A', required: true },
    { id: 'b', type: 'text' as const, title: 'B', when: (x: any) => x.a < 3 },
    { id: 'c', type: 'multiple' as const, title: 'C', min: 2, max: 3 },
  ];
  it('questions that depend on answers', () => {
    assert.deepEqual(visibleQuestions(qs, {}).map((q) => q.id), ['a', 'c']);
    assert.deepEqual(visibleQuestions(qs, { a: 2 }).map((q) => q.id), ['a', 'b', 'c']);
  });
  it('errors: required, at least, at most; empty and not required is fine', () => {
    assert.equal(questionError(qs[0], undefined), 'Required');
    assert.equal(questionError(qs[0], 0), null);
    assert.equal(questionError(qs[1], '  '), null);
    assert.equal(questionError(qs[2], ['x']), 'Choose at least 2');
    assert.equal(questionError(qs[2], ['w', 'x', 'y', 'z']), 'Choose at most 3');
    assert.equal(questionError(qs[2], ['x', 'y']), null);
  });
});

describe('filters', () => {
  const fields: FilterField[] = [
    { key: 'name', label: 'Name', type: 'text' },
    { key: 'n', label: 'N', type: 'number' },
    { key: 's', label: 'S', type: 'select', options: [{ label: 'Open', value: 'o' }, { label: 'Closed', value: 'c' }] },
    { key: 'tags', label: 'Tags', type: 'multiselect', options: ['a', 'b', 'c'] },
    { key: 'd', label: 'D', type: 'date' },
    { key: 'ok', label: 'OK', type: 'boolean' },
  ];
  const rows = [
    { name: 'Alpha', n: 1, s: 'o', tags: ['a'], d: '2026-01-05', ok: true },
    { name: 'beta', n: 5, s: 'c', tags: ['b', 'c'], d: '2026-02-10', ok: false },
    { name: 'Gamma', n: 9, s: 'o', tags: [], d: '', ok: true },
  ];
  const names = (fs: Parameters<typeof filterItems>[1]) => filterItems(rows, fs, fields).map((r) => r.name).join(' ');
  it('text without case; numbers; between in any order and with an open side', () => {
    assert.equal(names([{ id: '1', field: 'name', operator: 'contains', value: 'A' }]), 'Alpha beta Gamma');
    assert.equal(names([{ id: '1', field: 'name', operator: 'startsWith', value: 'b' }]), 'beta');
    assert.equal(names([{ id: '1', field: 'n', operator: 'gt', value: 4 }]), 'beta Gamma');
    assert.equal(names([{ id: '1', field: 'n', operator: 'between', value: [9, 5] }]), 'beta Gamma');
    assert.equal(names([{ id: '1', field: 'n', operator: 'between', value: [undefined, 5] }]), 'Alpha beta');
  });
  it('select, multiselect, empty, dates, booleans; all conditions together', () => {
    assert.equal(names([{ id: '1', field: 's', operator: 'isNot', value: 'o' }]), 'beta');
    assert.equal(names([{ id: '1', field: 'tags', operator: 'anyOf', value: ['c', 'a'] }]), 'Alpha beta');
    assert.equal(names([{ id: '1', field: 'tags', operator: 'empty' }]), 'Gamma');
    assert.equal(names([{ id: '1', field: 'd', operator: 'before', value: '2026-02-01' }]), 'Alpha');
    assert.equal(names([{ id: '1', field: 'ok', operator: 'is', value: false }]), 'beta');
    assert.equal(names([{ id: '1', field: 's', operator: 'is', value: 'o' }, { id: '2', field: 'n', operator: 'lt', value: 5 }]), 'Alpha');
  });
  it('a condition without a value, or of a field not known, filters nothing', () => {
    assert.equal(names([{ id: '1', field: 'name', operator: 'contains', value: '' }]), 'Alpha beta Gamma');
    assert.equal(names([{ id: '1', field: 'nope', operator: 'is', value: 'x' }]), 'Alpha beta Gamma');
    assert.equal(matchFilter(undefined, { id: '1', field: 'n', operator: 'notEmpty' }, 'number'), false);
  });
  it('the text of a chip, the operators, a new one', () => {
    assert.equal(filterText({ id: '1', field: 's', operator: 'anyOf', value: ['o', 'c'] }, fields[2]), 'Open, Closed');
    assert.equal(filterText({ id: '1', field: 'tags', operator: 'anyOf', value: ['a', 'b', 'c'] }, fields[3]), 'a, b +1');
    assert.equal(filterText({ id: '1', field: 'n', operator: 'between', value: [2, undefined] }, fields[1]), '2 – …');
    assert.equal(filterText({ id: '1', field: 'name', operator: 'empty' }, fields[0]), '');
    assert.equal(operatorsOf('boolean').join(), 'is');
    const f = newFilter(fields[3]);
    assert.deepEqual([f.field, f.operator, f.value], ['tags', 'anyOf', []]);
  });
});

describe('moveCard', () => {
  const cols = [{ id: 'a', title: 'A', items: [1, 2, 3] }, { id: 'b', title: 'B', items: [4] }];
  it('to another column and in its own; the other columns stay the same objects', () => {
    const moved = moveCard(cols, { column: 'a', index: 1 }, { column: 'b', index: 0 });
    assert.deepEqual(moved.map((c) => c.items), [[1, 3], [2, 4]]);
    assert.deepEqual(moveCard(cols, { column: 'a', index: 0 }, { column: 'a', index: 2 })[0].items, [2, 3, 1]);
    assert.equal(moveCard(cols, { column: 'a', index: 0 }, { column: 'a', index: 1 })[1], cols[1]);
    assert.deepEqual(moveCard(cols, { column: 'a', index: 9 }, { column: 'b', index: 0 }).map((c) => c.items), [[1, 2, 3], [4]]);
  });
});

describe('event calendar', () => {
  const ev = (id: string, s: [number, number], e: [number, number], allDay = false): CalendarEvent => ({ id, title: id, start: new Date(2026, 2, 10, ...s), end: new Date(2026, 2, 10, ...e), allDay });
  it('layoutDay: overlapping events side by side, each group its own columns', () => {
    const b = layoutDay([ev('a', [9, 0], [10, 0]), ev('b', [9, 30], [11, 0]), ev('c', [10, 0], [10, 30]), ev('d', [12, 0], [13, 0]), ev('x', [0, 0], [24, 0], true)], new Date(2026, 2, 10));
    assert.deepEqual(b.map((x) => `${x.event.id}${x.col}/${x.cols}`), ['a0/2', 'b1/2', 'c0/2', 'd0/1']);
    assert.deepEqual([b[0].start, b[0].end], [540, 600]);
  });
  it('layoutDay: an event over midnight is cut at the day', () => {
    const late: CalendarEvent = { id: 'n', title: 'n', start: new Date(2026, 2, 9, 22), end: new Date(2026, 2, 10, 2) };
    assert.deepEqual(layoutDay([late], new Date(2026, 2, 10)).map((x) => [x.start, x.end]), [[0, 120]]);
  });
  it('eventsOn: all-day first, then by start; weeks; months', () => {
    assert.deepEqual(eventsOn([ev('b', [9, 0], [10, 0]), ev('x', [0, 0], [24, 0], true), ev('a', [8, 0], [9, 0])], new Date(2026, 2, 10)).map((e) => e.id), ['x', 'a', 'b']);
    assert.equal(eventsOn([ev('a', [8, 0], [9, 0])], new Date(2026, 2, 11)).length, 0);
    assert.deepEqual(weekOf(new Date(2026, 2, 10), 1).map((d) => d.getDate()), [9, 10, 11, 12, 13, 14, 15]);
    const m = monthWeeks(2026, 2, 0);
    assert.equal(m[0][0].getDate(), 1);
    assert.equal(m.length, 5);
  });
  it('shiftEvent: moved keeps its length; resized at least a step', () => {
    const e = ev('a', [9, 0], [10, 0]);
    const moved = shiftEvent(e, 30, 1);
    assert.deepEqual([moved.start.getDate(), moved.start.getHours(), moved.start.getMinutes(), moved.end.getHours()], [11, 9, 30, 10]);
    assert.equal(shiftEvent(e, -120, 0, 'resize').end.getMinutes(), 15);
  });
});

describe('gantt', () => {
  const tasks = [
    { id: 'a', title: 'a', start: new Date(2026, 0, 28), end: new Date(2026, 1, 2) },
    { id: 'b', title: 'b', start: new Date(2026, 1, 2), end: new Date(2026, 1, 10), dependsOn: ['a'] },
  ];
  it('ganttRange: some days around; whole weeks from Monday; whole months', () => {
    const [a, b] = ganttRange(tasks, 'day');
    assert.deepEqual([a.getMonth(), a.getDate(), b.getMonth(), b.getDate()], [0, 26, 1, 13]);
    const [w0, w1] = ganttRange(tasks, 'week');
    assert.deepEqual([w0.getDay(), w1.getDay()], [1, 1]);
    const [m0, m1] = ganttRange(tasks, 'month');
    assert.deepEqual([m0.getMonth(), m0.getDate(), m1.getMonth(), m1.getDate()], [0, 1, 2, 1]);
  });
  it('ganttTicks: months above, days below; a tick cut at the edges', () => {
    const [top, bottom] = ganttTicks(new Date(2026, 0, 26), new Date(2026, 1, 13), 'day');
    assert.deepEqual(top.map((x) => [x.at, x.days]), [[0, 6], [6, 12]]);
    assert.equal(bottom.length, 18);
    assert.equal(bottom[6].label, '1');
  });
  it('dayOffset and shiftTask', () => {
    assert.equal(dayOffset(new Date(2026, 0, 1), new Date(2026, 0, 3, 12)), 2.5);
    assert.equal(shiftTask(tasks[0], 3).start.getDate(), 31);
    assert.equal(shiftTask(tasks[0], -10, 'resize').end.getDate(), 29);
  });
});
