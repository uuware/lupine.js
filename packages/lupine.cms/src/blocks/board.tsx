/** @jsxImportSource lupine.native.core */
// Blocks of records on a board and on a calendar: Board (a column for each option of a select field: a card is moved
// to another column, and the record is saved) and Calendar (the records on their days: an event is dragged to another
// time and saved). Both show the records of a data source (items) and save them as the visitor may (the update rule).

import { Child, createSignal, Text, untrack, View } from 'lupine.native.core';
import { CalendarEvent, CalendarView, col, dayKey, EventCalendar, Kanban, KanbanColumn, KanbanMove, Toast } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { defineBlock } from './registry';
import { num } from './common';
import { isObject, langText } from '../shared/model';
import { navigator } from '../render/nav';
import { cmsData, reloadPages } from '../render/client';
import { cmsText, L } from '../shared/i18n';
import type { BlockArgs } from '../render/args';

const say = (b: BlockArgs, key: string, english: string, params?: { [name: string]: unknown }) => cmsText(key, english, b.ctx.lang, params);
type Rec = { [k: string]: unknown };

/** the records of a value: a list, or a data source ({ items }) */
const recordsOf = (v: unknown): Rec[] => {
  const list = Array.isArray(v) ? v : isObject(v) && Array.isArray((v as any).items) ? (v as any).items : [];
  return list.filter((r: unknown) => isObject(r)) as Rec[];
};
/** '/tasks/{id}' with the values of a record */
const fill = (path: string, r: Rec) => path.replace(/\{(\w+)\}/g, (_, k) => encodeURIComponent(String(r[k] ?? '')));
const textOf = (v: unknown, lang: string): string => (isObject(v) ? langText(v as any, lang) || '' : v === undefined || v === null ? '' : String(v));
/** may the visitor change this field of the collection (the fields of its update rule)? */
const mayChange = (b: BlockArgs, c: string, fields: string[]) => {
  const f = b.ctx.collections()?.[c];
  return !!f?.update && fields.every((x) => !x || f.update!.includes(x));
};
const failed = (b: BlockArgs, a: { code: string; message: string }) =>
  Toast.error(a.code === 'forbidden' ? say(b, 'board.forbidden', 'You may not change it.') : a.message || a.code);

// ---- Board

defineBlock({
  type: 'Board',
  label: L('blocks.board', 'Board'),
  category: 'data',
  icon: icons.kanban,
  fields: [
    { name: 'items', type: 'json', label: L('blocks.data', 'Data'), default: [], bindable: true, hint: L('blocks.boardItemsHint', 'The records: {{ tasks }} (a data source of the page)') },
    { name: 'collection', type: 'collection', label: L('blocks.collection', 'Collection'), default: '', hint: L('blocks.boardCollectionHint', 'Where a moved card is saved') },
    { name: 'field', type: 'plain', label: L('blocks.boardField', 'Column field'), default: 'status', hint: L('blocks.boardFieldHint', 'A select field: a column for each of its options') },
    { name: 'order', type: 'plain', label: L('blocks.boardOrder', 'Order field'), default: '', hint: L('blocks.boardOrderHint', 'A number field for the place in a column (none: not kept)') },
    { name: 'columns', type: 'json', label: L('blocks.boardColumns', 'Columns'), default: [], hint: L('blocks.boardColumnsHint', 'Instead of the options: [{ "id": "todo", "title": "To do", "color": "#888", "limit": 5 }]') },
    { name: 'titleField', type: 'plain', label: L('blocks.titleField', 'Title field'), default: 'title' },
    { name: 'link', type: 'plain', label: L('blocks.boardLink', 'A card goes to'), default: '', hint: L('blocks.boardLinkHint', '/tasks/{id} (the values of the record in { })') },
    { name: 'add', type: 'plain', label: L('blocks.boardAdd', 'The + of a column goes to'), default: '', hint: L('blocks.boardAddHint', '/tasks/new?status={column} (none: no +)') },
    { name: 'columnWidth', type: 'number', label: L('blocks.columnWidth', 'Width of a column'), default: 264, min: 160 },
    { name: 'locked', type: 'plain', label: L('blocks.boardLocked', 'Cards stay in'), default: '', hint: L('blocks.boardLockedHint', 'Columns whose cards may not leave: done') },
  ],
  slots: [{ name: 'card', label: L('blocks.boardCard', 'Each card') }],
  render: (b) => <BoardView b={b} />,
});

const BoardView = (p: { b: BlockArgs }): Child => {
  const b = p.b;
  const lang = b.ctx.lang;
  const c = String(untrack(() => b.get('collection')) || '');
  const field = String(untrack(() => b.get('field')) || 'status');
  const order = String(untrack(() => b.get('order')) || '');
  const titleField = String(untrack(() => b.get('titleField')) || 'title');
  const locked = String(untrack(() => b.get('locked')) || '').split(/[\s,]+/).filter(Boolean);
  const id = b.testID || 'board';
  const items = () => recordsOf(b.get('items'));
  // the columns: its own, or the options of the select field
  const heads = (): { id: string; title: string; color?: string; limit?: number }[] => {
    const own = b.get('columns');
    if (Array.isArray(own) && own.length)
      return own.filter(isObject).map((x: any) => ({ id: String(x.id), title: textOf(x.title ?? x.id, lang), color: x.color, limit: Number(x.limit) || undefined }));
    const f = b.ctx.collections()?.[c]?.fields.find((x) => x.name === field);
    return (f?.options || []).map((o) => ({ id: o.value, title: textOf(o.label ?? o.value, lang) }));
  };
  const build = (list: Rec[]): KanbanColumn<Rec>[] => {
    const sorted = order ? [...list].sort((x, y) => (Number(x[order]) || 0) - (Number(y[order]) || 0)) : list;
    return heads().map((h) => ({ ...h, items: sorted.filter((r) => String(r[field] ?? '') === h.id) }));
  };
  // a card that was moved is shown there at once; the data loaded again after it replaces it
  const [moved, setMoved] = createSignal<{ base: Rec[]; cols: KanbanColumn<Rec>[] } | null>(null);
  const columns = () => {
    const list = items();
    const m = moved();
    return m && m.base === list ? m.cols : build(list);
  };
  const may = () => !!c && !b.ctx.editing && mayChange(b, c, [field, order]);
  const save = async (cols: KanbanColumn<Rec>[], move: KanbanMove<Rec>) => {
    setMoved({ base: untrack(items), cols });
    const writes: Promise<{ status: string; code: string; message: string }>[] = [];
    const item = move.item;
    const data: Rec = {};
    if (move.from.column !== move.to.column) data[field] = move.to.column;
    if (order) {
      // the places of the column it went to: 10, 20, 30 … (only those that changed are saved)
      const to = cols.find((x) => x.id === move.to.column)!;
      to.items.forEach((r, i) => {
        const n = (i + 1) * 10;
        if (r === item) data[order] = n;
        else if (Number(r[order]) !== n) writes.push(cmsData('update', { c, id: r.id, data: { [order]: n } }));
      });
    }
    if (Object.keys(data).length) writes.unshift(cmsData('update', { c, id: item.id, data }));
    const answers = await Promise.all(writes);
    const bad = answers.find((a) => a.status !== 'ok');
    if (bad) {
      failed(b, bad);
      setMoved(null);
    }
    reloadPages();
  };
  const card = (r: Rec, column: KanbanColumn<Rec>): Child => {
    if (b.hasSlot('card')) return b.slot('card', { locals: { ...b.ctx.locals, item: r, column: column.id } });
    return (
      <View style={{ padding: 10, gap: 4 }}>
        <Text style={{ fontSize: 14, fontWeight: '500' }} numberOfLines={3}>{textOf(r[titleField], lang) || `#${r.id}`}</Text>
      </View>
    );
  };
  if (b.ctx.editing && !heads().length)
    return (
      <View testID={b.testID} style={{ ...(b.view as object), padding: 12, borderRadius: 10, borderWidth: 1, borderColor: col('separator') }}>
        <Text style={{ fontSize: 12, color: col('textTertiary') }}>{say(b, 'board.needColumns', 'Board: choose a collection and its select field (or write the columns)')}</Text>
      </View>
    );
  const link = () => String(b.get('link') || '');
  const add = () => String(b.get('add') || '');
  return (
    <View style={{ ...(b.view as object) }}>
      <Kanban<Rec>
        columns={columns}
        renderCard={card}
        onChange={(cols, move) => (may() ? void save(cols, move) : failed(b, { code: 'forbidden', message: '' }))}
        canMove={(m) => may() && (m.from.column === m.to.column || !locked.includes(m.from.column))}
        onPressCard={b.ctx.editing ? undefined : (r) => link() && navigator.go(fill(link(), r))}
        onAdd={untrack(add) && !b.ctx.editing ? (column) => navigator.go(add().replace(/\{column\}/g, encodeURIComponent(column.id))) : undefined}
        columnWidth={num(untrack(() => b.get('columnWidth')), 264)}
        testID={id}
      />
    </View>
  );
};

// ---- Calendar

/** a value of a date field (2026-12-18: a whole day) or of a datetime field */
const dateOf = (v: unknown): { date: Date; day: boolean } | null => {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const s = String(v);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return { date: new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])), day: true };
  const t = Date.parse(s.includes(' ') && !s.includes('T') ? s.replace(' ', 'T') : s);
  return Number.isFinite(t) ? { date: new Date(t), day: false } : null;
};

defineBlock({
  type: 'Calendar',
  label: L('blocks.calendar', 'Calendar'),
  category: 'data',
  icon: icons.calendar,
  fields: [
    { name: 'items', type: 'json', label: L('blocks.data', 'Data'), default: [], bindable: true, hint: L('blocks.calendarItemsHint', 'The records: {{ events }} (a data source of the page)') },
    { name: 'collection', type: 'collection', label: L('blocks.collection', 'Collection'), default: '', hint: L('blocks.calendarCollectionHint', 'Where a dragged event is saved (none: they are not dragged)') },
    { name: 'start', type: 'plain', label: L('blocks.calendarStart', 'Start field'), default: 'start', hint: L('blocks.calendarStartHint', 'A date (a whole day) or a datetime') },
    { name: 'end', type: 'plain', label: L('blocks.calendarEnd', 'End field'), default: '', hint: L('blocks.calendarEndHint', 'None: an hour (a day for a date)') },
    { name: 'titleField', type: 'plain', label: L('blocks.titleField', 'Title field'), default: 'title' },
    { name: 'colorField', type: 'plain', label: L('blocks.calendarColor', 'Color field'), default: '' },
    { name: 'placeField', type: 'plain', label: L('blocks.calendarPlace', 'Place field'), default: '' },
    {
      name: 'view', type: 'select', label: L('blocks.calendarView', 'First view'), default: 'month',
      options: [
        { value: 'month', label: L('blocks.calendarMonth', 'Month') },
        { value: 'week', label: L('blocks.calendarWeek', 'Week') },
        { value: 'day', label: L('blocks.calendarDay', 'Day') },
        { value: 'list', label: L('blocks.calendarList', 'List') },
      ],
    },
    { name: 'views', type: 'plain', label: L('blocks.calendarViews', 'Views'), default: 'month,week,day,list' },
    { name: 'weekStart', type: 'select', label: L('blocks.weekStart', 'Weeks start on'), default: 1, options: [{ value: 1, label: L('blocks.monday', 'Monday') }, { value: 0, label: L('blocks.sunday', 'Sunday') }] },
    { name: 'link', type: 'plain', label: L('blocks.calendarLink', 'An event goes to'), default: '', hint: L('blocks.boardLinkHint', '/tasks/{id} (the values of the record in { })') },
    { name: 'add', type: 'plain', label: L('blocks.calendarAdd', 'An empty day goes to'), default: '', hint: L('blocks.calendarAddHint', '/events/new?start={date} (none: nothing)') },
    { name: 'height', type: 'number', label: L('blocks.height', 'Height'), default: 520, min: 200 },
  ],
  render: (b) => {
    const lang = b.ctx.lang;
    const c = String(untrack(() => b.get('collection')) || '');
    const startF = String(untrack(() => b.get('start')) || 'start');
    const endF = String(untrack(() => b.get('end')) || '');
    const titleF = String(untrack(() => b.get('titleField')) || 'title');
    const colorF = String(untrack(() => b.get('colorField')) || '');
    const placeF = String(untrack(() => b.get('placeField')) || '');
    const views = String(untrack(() => b.get('views')) || 'month').split(/[\s,]+/).filter((v) => ['month', 'week', 'day', 'list'].includes(v)) as CalendarView[];
    const first = String(untrack(() => b.get('view')) || 'month') as CalendarView;
    const byId = new Map<string, Rec>();
    const events = (): CalendarEvent[] => {
      byId.clear();
      const out: CalendarEvent[] = [];
      for (const r of recordsOf(b.get('items'))) {
        const s = dateOf(r[startF]);
        if (!s) continue;
        const e = endF ? dateOf(r[endF]) : null;
        const end = e ? (e.day ? new Date(e.date.getFullYear(), e.date.getMonth(), e.date.getDate() + 1) : e.date) : new Date(s.date.getTime() + (s.day ? 86400000 : 3600000));
        byId.set(String(r.id), r);
        out.push({
          id: String(r.id), title: textOf(r[titleF], lang) || `#${r.id}`, start: s.date, end: end > s.date ? end : new Date(s.date.getTime() + 1800000), allDay: s.day,
          ...(colorF && typeof r[colorF] === 'string' && r[colorF] ? { color: r[colorF] as string } : {}),
          ...(placeF && r[placeF] ? { location: textOf(r[placeF], lang) } : {}),
        });
      }
      return out;
    };
    const may = !!c && !b.ctx.editing && mayChange(b, c, [startF, endF]);
    // the dragged event at its new time until the data has been loaded again
    const [moved, setMoved] = createSignal<{ base: unknown; list: CalendarEvent[] } | null>(null);
    const shown = () => {
      const base = b.get('items');
      const m = moved();
      return m && m.base === base ? m.list : events();
    };
    const write = (old: unknown, d: Date, day: boolean, isEnd: boolean) => {
      if (day) return dayKey(isEnd ? new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1) : d);
      void old;
      return d.toISOString();
    };
    const change = async (e: CalendarEvent, to: { start: Date; end: Date }) => {
      const r = byId.get(String(e.id));
      if (!r) return;
      setMoved({ base: untrack(() => b.get('items')), list: untrack(shown).map((x) => (x.id === e.id ? { ...x, ...to } : x)) });
      const data: Rec = { [startF]: write(r[startF], to.start, !!e.allDay, false) };
      if (endF) data[endF] = write(r[endF], to.end, !!e.allDay, true);
      const a = await cmsData('update', { c, id: r.id, data });
      if (a.status !== 'ok') {
        failed(b, a);
        setMoved(null);
      }
      reloadPages();
    };
    const link = String(untrack(() => b.get('link')) || '');
    const add = String(untrack(() => b.get('add')) || '');
    return (
      <View style={{ ...(b.view as object) }}>
        <EventCalendar
          events={shown}
          defaultView={views.includes(first) ? first : views[0] || 'month'}
          views={views.length ? views : ['month']}
          weekStart={Number(untrack(() => b.get('weekStart'))) === 0 ? 0 : 1}
          height={num(untrack(() => b.get('height')), 520)}
          onPressEvent={b.ctx.editing || !link ? undefined : (e) => { const r = byId.get(String(e.id)); if (r) navigator.go(fill(link, r)); }}
          onPressSlot={b.ctx.editing || !add ? undefined : (start, allDay) => navigator.go(add.replace(/\{date\}/g, allDay ? dayKey(start) : encodeURIComponent(start.toISOString())))}
          onChange={may ? (e, to) => void change(e, to) : undefined}
          testID={b.testID || 'calendar'}
        />
      </View>
    );
  },
});
