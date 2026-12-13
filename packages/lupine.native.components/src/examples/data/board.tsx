import { createSignal, Text, View } from 'lupine.native.core';
import { Avatar, Button, col, Filter, FilterField, filterItems, Filters, filterText, Kanban, KanbanColumn, matchFilter, moveCard, SortGrid, T, Tag, theme } from '../../index';
import type { Example } from '../types';

// ---- Kanban

interface Task { id: number; title: string; tag: string; tone: 'info' | 'success' | 'warning' | 'error' | 'primary'; who: string }
const tasks = (titles: [string, string, Task['tone'], string][], from: number): Task[] => titles.map(([title, tag, tone, who], i) => ({ id: from + i, title, tag, tone, who }));
const startBoard = (): KanbanColumn<Task>[] => [
  { id: 'todo', title: 'To do', color: '#8e8e93', items: tasks([['Write the release notes', 'Docs', 'info', 'Ada Park'], ['Icons for the settings page', 'Design', 'primary', 'Ben Ito'], ['Crash when the list is empty', 'Bug', 'error', 'Cleo Ruiz'], ['Translate the new texts', 'Docs', 'info', 'Dan Wu']], 1) },
  { id: 'doing', title: 'In progress', color: '#1677ff', limit: 3, items: tasks([['Dark theme of the charts', 'Design', 'primary', 'Ben Ito'], ['Faster start on Android', 'Perf', 'warning', 'Eve Kim']], 10) },
  { id: 'done', title: 'Done', color: '#34c759', items: tasks([['Sign in with a passkey', 'Feature', 'success', 'Ada Park']], 20) },
];
const Card = (task: Task) => (
  <View style={{ gap: 8 }}>
    <Text style={{ fontSize: 14, color: col('text') }}>{task.title}</Text>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Tag size='small' label={task.tag} tone={task.tone} />
      <Avatar size={22} name={task.who} color='auto' />
    </View>
  </View>
);
const Boards = () => {
  const [board, setBoard] = createSignal(startBoard());
  const [last, setLast] = createSignal('');
  const [handle, setHandle] = createSignal(false);
  let next = 100;
  const name = (id: string) => board().find((c) => c.id === id)?.title ?? id;
  return (
    <>
      {() => (
        <Kanban<Task>
          testID='board' columns={board} renderCard={Card} strict handle={handle()} columnWidth={240}
          onChange={(c, m) => (setBoard(c), setLast(`${m.item.title} → ${name(m.to.column)} ${m.to.index + 1}`))}
          canMove={(m) => m.from.column !== 'done' || m.to.column === 'done'}
          onPressCard={(t) => setLast(`open: ${t.title}`)}
          onAdd={(c) => setBoard(board().map((x) => (x.id === c.id ? { ...x, items: [...x.items, { id: next, title: `New task ${next++ - 99}`, tag: 'New', tone: 'primary', who: 'Ada Park' }] } : x)))}
        />
      )}
      <T testID='board-last' kind='caption'>{() => last() || 'Hold a card, then drag it to another place.'}</T>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Button testID='board-handle' size='small' title={() => (handle() ? 'Drag after holding' : 'Drag by a grip')} onPress={() => setHandle(!handle())} />
        <Button testID='board-reset' size='small' kind='ghost' title='Start again' onPress={() => (setBoard(startBoard()), setLast(''))} />
      </View>
      <T kind='caption' style={{ color: col('textTertiary') }}>"In progress" takes 3 cards (strict); what is done stays done; the + adds a card.</T>
    </>
  );
};

// ---- SortGrid

const apps = [
  { name: 'Mail', color: '#1677ff' }, { name: 'Music', color: '#ff2d55' }, { name: 'Maps', color: '#34c759' }, { name: 'Photos', color: '#ff9500' },
  { name: 'Notes', color: '#f59f00' }, { name: 'Clock', color: '#5e5ce6' }, { name: 'Wallet', color: '#00a86b' }, { name: 'Books', color: '#e8590c' },
];
const Grids = () => {
  const [list, setList] = createSignal(apps);
  return (
    <>
      <SortGrid testID='apps' items={list} onChange={setList} columns={4} gap={12} itemHeight={86}>
        {(app) => (
          <View style={{ alignItems: 'center', gap: 6 }}>
            <View style={{ width: 56, height: 56, borderRadius: 14, backgroundColor: app.color, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 22, fontWeight: '700', color: '#ffffff' }}>{app.name[0]}</Text>
            </View>
            <Text numberOfLines={1} style={{ fontSize: 12, color: col('text') }}>{app.name}</Text>
          </View>
        )}
      </SortGrid>
      <T testID='apps-order' kind='caption'>{() => list().map((a) => a.name).join(' ')}</T>
      <T kind='caption' style={{ color: col('textTertiary') }}>Hold an icon, then drag it: the others make room.</T>
    </>
  );
};

// ---- Filters

interface Row { title: string; status: string; labels: string[]; points: number; due: string; urgent: boolean }
const statuses = [{ label: 'To do', value: 'todo' }, { label: 'In progress', value: 'doing' }, { label: 'Review', value: 'review' }, { label: 'Done', value: 'done' }];
const labels = ['bug', 'docs', 'design', 'perf', 'feature'];
const titles = ['Sign in with a passkey', 'Crash on an empty list', 'Dark charts', 'Release notes', 'Faster start', 'New icons', 'Translate the texts', 'Offline mode', 'Search in settings', 'Export as CSV', 'Smaller bundle', 'Sound settings'];
export const rows: Row[] = titles.map((title, i) => ({
  title, status: statuses[i % 4].value, labels: [labels[i % 5], ...(i % 3 === 0 ? [labels[(i + 2) % 5]] : [])],
  points: [1, 2, 3, 5, 8, 13][i % 6], due: `2026-12-${String(1 + ((i * 5) % 28)).padStart(2, '0')}`, urgent: i % 4 === 1,
}));
export const fields: FilterField[] = [
  { key: 'title', label: 'Title', type: 'text' },
  { key: 'status', label: 'Status', type: 'select', options: statuses },
  { key: 'labels', label: 'Labels', type: 'multiselect', options: labels },
  { key: 'points', label: 'Points', type: 'number' },
  { key: 'due', label: 'Due', type: 'date' },
  { key: 'urgent', label: 'Urgent', type: 'boolean' },
];
const FilterDemo = () => {
  const [filters, setFilters] = createSignal<Filter[]>([{ id: 'f1', field: 'status', operator: 'anyOf', value: ['todo', 'doing'] }]);
  const shown = () => filterItems(rows, filters(), fields);
  return (
    <>
      <Filters testID='flt' fields={fields} value={filters} onChange={setFilters} />
      <T testID='flt-count' kind='caption'>{() => `${shown().length} of ${rows.length}`}</T>
      <View style={{ borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: col('separator') }}>
        {() =>
          shown().map((r, i) => (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 40, borderTopWidth: i ? 1 : 0, borderTopColor: () => theme().c.separator }}>
              <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, color: col('text') }}>{r.title}</Text>
              {r.urgent && <Tag size='small' tone='error' label='urgent' style={{ alignSelf: 'center' }} />}
              <Text style={{ width: 70, fontSize: 12, color: col('textSecondary') }}>{statuses.find((s) => s.value === r.status)!.label}</Text>
              <Text style={{ width: 24, textAlign: 'right', fontSize: 12, color: col('textTertiary') }}>{String(r.points)}</Text>
            </View>
          ))
        }
      </View>
    </>
  );
};

/** where a view is on the screen */
const at = (t: Parameters<NonNullable<Example['test']>>[0], id: string) => ({ x: Number(t.act(id, 'screenX')), y: Number(t.act(id, 'screenY')), h: Number(t.act(id, 'height')) });

export const dataBoard: Example[] = [
  {
    id: 'kanban', title: 'Kanban', render: Boards,
    test: async (t) => {
      const c0 = [{ id: 'a', title: 'A', items: [1, 2, 3] }, { id: 'b', title: 'B', items: [4] }];
      t.check('moveCard: to another column', JSON.stringify(moveCard(c0, { column: 'a', index: 0 }, { column: 'b', index: 1 }).map((c) => c.items)), '[[2,3],[4,1]]');
      t.check('moveCard: in its column', JSON.stringify(moveCard(c0, { column: 'a', index: 0 }, { column: 'a', index: 2 })[0].items), '[2,3,1]');
      t.check('Kanban: counts', t.text('board-col-doing-count'), '2/3');
      t.touch('board-card-todo-1', 'start', 30, 20);
      t.touch('board-card-todo-1', 'end', 30, 20);
      await t.sleep(200);
      t.check('Kanban: a press opens a card', t.text('board-last'), 'open: Icons for the settings page');
      // hold the first card, drag it below the cards in progress
      const card = at(t, 'board-card-todo-0');
      const below = at(t, 'board-card-doing-1');
      const to: [number, number] = [40 + below.x - card.x, 20 + below.y + below.h + 20 - card.y];
      t.touch('board-card-todo-0', 'start', 40, 20);
      await t.sleep(650);
      for (let i = 1; i <= 6; i++) {
        await t.sleep(30);
        t.touch('board-card-todo-0', 'move', 40 + (to[0] - 40) * (i / 6), 20 + (to[1] - 20) * (i / 6));
      }
      await t.sleep(100);
      t.check('Kanban: the ghost', t.exists('board-ghost'), true);
      t.check('Kanban: where it would go', t.exists('board-drop'), true);
      await t.shot('data-kanban', 300);
      t.touch('board-card-todo-0', 'end', ...to);
      await t.sleep(300);
      t.check('Kanban: moved', t.text('board-last'), 'Write the release notes → In progress 3');
      t.check('Kanban: the column is full', t.text('board-col-doing-count'), '3/3');
      t.check('Kanban: one less to do', t.text('board-col-todo-count'), '3');
      // a full column takes no more (strict)
      await t.drag('board-card-todo-0', [40, 20], to, { hold: 650 });
      await t.sleep(200);
      t.check('Kanban: strict limit', t.text('board-col-doing-count'), '3/3');
      // by a grip, at once
      await t.click('board-handle', 300);
      t.check('Kanban: grips', t.exists('board-card-todo-0-grip'), true);
      const a = at(t, 'board-card-todo-0');
      const b = at(t, 'board-card-todo-2');
      await t.drag('board-card-todo-0-grip', [14, 14], [14, 14 + b.y + b.h - 4 - a.y], { steps: 8 });
      await t.sleep(300);
      t.check('Kanban: by the grip, to the end of its column', t.text('board-last'), (v: string) => v.endsWith('→ To do 3'));
      await t.click('board-col-todo-add', 200);
      t.check('Kanban: +', t.text('board-col-todo-count'), '4');
      await t.click('board-reset', 200);
      await t.click('board-handle', 200);
    },
  },
];

export const listsGrid: Example[] = [
  {
    id: 'sortgrid', title: 'SortGrid', render: Grids,
    test: async (t) => {
      const w = Number(t.act('apps-0', 'width'));
      await t.drag('apps-0', [20, 20], [20 + 2 * (w + 12), 20], { hold: 650, steps: 8 });
      await t.sleep(400);
      t.check('SortGrid: to the third place', t.text('apps-order'), 'Music Maps Mail Photos Notes Clock Wallet Books');
      await t.drag('apps-7', [20, 20], [20 - 3 * (w + 12), 20 - 98], { hold: 650, steps: 8 });
      await t.sleep(400);
      t.check('SortGrid: to the first row', t.text('apps-order'), 'Books Music Maps Mail Photos Notes Clock Wallet');
      await t.shot('lists-sortgrid');
    },
  },
];

export const dataFilters: Example[] = [
  {
    id: 'filters', title: 'Filters', render: FilterDemo,
    test: async (t) => {
      const f = (field: string, operator: Filter['operator'], value?: unknown): Filter => ({ id: 'x', field, operator, value });
      t.check('matchFilter: contains', matchFilter('Dark charts', f('title', 'contains', 'CHART'), 'text'), true);
      t.check('matchFilter: between', matchFilter(5, f('points', 'between', [8, 3]), 'number'), true);
      t.check('matchFilter: an open side', matchFilter(50, f('points', 'between', [8, undefined]), 'number'), true);
      t.check('matchFilter: none of', matchFilter(['bug', 'docs'], f('labels', 'noneOf', ['docs']), 'multiselect'), false);
      t.check('matchFilter: before', matchFilter('2026-12-01', f('due', 'before', '2026-12-02'), 'date'), true);
      t.check('matchFilter: empty', matchFilter([], f('labels', 'empty'), 'multiselect'), true);
      t.check('filterText', filterText(f('labels', 'anyOf', ['bug', 'docs', 'perf']), fields[2]), 'bug, docs +1');
      t.check('Filters: the first', t.text('flt-count'), '6 of 12');
      t.check('Filters: its chip', t.text('flt-f1-value'), 'To do, In progress');
      // points ≥ 5
      await t.click('flt-add', 500);
      await t.click('flt-field-points', 600);
      await t.click('flt-edit-op-gte', 100);
      await t.type('flt-edit-value', '5');
      await t.click('flt-edit-sheet-done', 500);
      t.check('Filters: a second', t.text('flt-count'), '3 of 12');
      // urgent: yes
      await t.click('flt-add', 500);
      await t.click('flt-field-urgent', 600);
      await t.click('flt-edit-sheet-done', 500);
      t.check('Filters: a third', t.text('flt-count'), '2 of 12');
      await t.shot('data-filters');
      // change the first: status is not done
      await t.click('flt-f1', 600);
      await t.click('flt-edit-op-isNot', 100);
      await t.click('flt-edit-value-done', 100);
      await t.click('flt-edit-sheet-done', 500);
      t.check('Filters: changed', t.text('flt-f1-value'), 'Done');
      t.check('Filters: changed, counted', t.text('flt-count'), '2 of 12');
      await t.click('flt-f1-remove', 200);
      t.check('Filters: removed', t.exists('flt-f1'), false);
      await t.click('flt-clear', 200);
      t.check('Filters: all cleared', t.text('flt-count'), '12 of 12');
    },
  },
];
