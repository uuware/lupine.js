---
title: Data
---

# Data

## Data table

```tsx
import { createSignal } from 'lupine.native.core';
import { Button } from 'lupine.native.components';
import { Column, DataTable } from 'lupine.native.components/table';

interface User {
  id: number;
  name: string;
  role: string;
  age: number;
}
const columns: Column<User>[] = [
  { key: 'name', title: 'Name', sortable: true, flex: 2 },
  { key: 'role', title: 'Role', filter: true },
  { key: 'age', title: 'Age', align: 'right', sortable: true, format: (v) => `${v} y` },
  { key: 'id', title: '', width: 90, render: (u) => <Button title='Edit' size='small' onPress={() => console.log(u.id)} /> },
];

export const Users = () => {
  const [users] = createSignal<User[]>([{ id: 1, name: 'Ada', role: 'admin', age: 36 }, { id: 2, name: 'Alan', role: 'user', age: 41 }]);
  const [selected, setSelected] = createSignal<ReadonlySet<string | number>>(new Set());
  return <DataTable columns={columns} rows={users} rowKey={(u) => u.id} search pageSize={20} selection='multi' selected={selected} onSelect={setSelected} striped />;
};
```

| `Column` | Meaning |
| --- | --- |
| `key` `title` | the field of the row and the heading |
| `width` / `flex` / `minWidth` | a fixed width, or a share of the rest (default 1) |
| `align` | `'left'`, `'center'`, `'right'` |
| `sortable` | a press on the heading sorts: up, down, off |
| `filter` | a choice of values above the table: `true` (those that occur) or a list |
| `format(value, row)` / `render(row)` | the text of a cell / any content |
| `value(row)` `compare(a, b)` `searchable` | what is sorted and searched, if not `row[key]` |

| `DataTable` prop | Meaning |
| --- | --- |
| `columns` `rows` `rowKey` | the columns, the rows (a signal may change them), the key of a row (default `row.id`) |
| `search` | a search field above the table |
| `pageSize` | rows per page, with paging below; 0: all |
| `pageSizes` `jump` `compactPaging` | a choice of rows per page (e.g. `[20, 50, 100]`); a box to go to a page (default off); the paging as `3 / 20` also on a wide screen |
| `onChange(state)` | the page, the sort, the search, the filters and the rows per page after each change (also without `remote`: to keep them) |
| `active` | a function: the key of the row shown as chosen (a list beside the one opened), without check boxes |
| `sort` | the first sort: `{ key, dir: 'asc' \| 'desc' }` |
| `selection` `selected` `onSelect` | `'single'` or `'multi'` with check boxes |
| `onRowPress` | a press on a row |
| `remote` | `{ total, onChange(state) }`: the rows are the page that the server sent; `onChange` gets `page`, `sort`, `query` and `filters` |
| `height` | the rows scroll below the header, and only the visible ones exist (thousands of rows) |
| `resizable` | the widths of the columns can be dragged |
| `loading` `empty` `striped` `dense` `toolbar` | a spinner, the text without rows, stripes, lower rows, content beside the search |
| `frozen` | the first n columns (and the check boxes) stay while the others scroll sideways; `scrollRef` gets the view that scrolls (`scrollTo({ x })`) |
| `expand(row)` `expandable(row)` `expanded` | a part under a row, opened with the arrow at its start; which rows can be opened (default all); the keys of those open at the start |
| `childRows(row)` `open` | rows below rows: a tree. The first column shows the level and a toggle; `open` are the keys of the rows open at the start |

The entry also exports the logic without views: `sortRows`, `filterRows`, `pageOf`, `nextSort`, `compareText` (a2 before a10), `cellValue`, `cellText`, `columnWidths`.

<img src="/lupine.js/assets/doc/demo/long.png" width="320" alt="DataTable">

Wide tables, rows that open, and trees:

```tsx
import { Text } from 'lupine.native.core';
import { DataTable } from 'lupine.native.components/table';

interface Order {
  id: number;
  customer: string;
  total: number;
  items: string[];
}
interface File {
  id: string;
  name: string;
  size: number;
  items?: File[];
}

export const Orders = (p: { orders: Order[] }) => (
  <DataTable<Order>
    rows={p.orders}
    expandable={(o) => o.items.length > 0}
    expand={(o) => o.items.map((item) => <Text>{`· ${item}`}</Text>)}
    columns={[
      { key: 'customer', title: 'Customer', width: 140 },
      { key: 'total', title: 'Total', align: 'right', width: 100, format: (v) => `$${v.toFixed(2)}` },
      { key: 'id', title: 'Number', align: 'right', width: 100 },
    ]}
    frozen={1}
  />
);

export const Files = (p: { files: File[] }) => (
  <DataTable<File>
    rows={p.files}
    childRows={(f) => f.items}
    open={['src']}
    search
    columns={[
      { key: 'name', title: 'Name', sortable: true, flex: 2 },
      { key: 'size', title: 'Size', align: 'right', width: 80, sortable: true, format: (v) => `${v} kB` },
    ]}
  />
);
```

In a tree, sorting is within each level, and a search shows the rows that match with the rows above them. With `height`, the parts of `expand` should keep the rows of one height, or all rows are made.

## Paging, numbers, descriptions

```tsx
import { createSignal } from 'lupine.native.core';
import { Descriptions, Paging, Statistic } from 'lupine.native.components';

export const Report = () => {
  const [page, setPage] = createSignal(1);
  const [size, setSize] = createSignal(20);
  const total = 480;
  return (
    <>
      <Paging page={page} pages={() => Math.ceil(total / size())} onChange={setPage} size={size} sizes={[10, 20, 50]} onSize={(n) => (setSize(n), setPage(1))} />
      <Statistic title='Sales' value={12345.6} decimals={1} prefix='€ ' trend={12.5} animate={600} />
      <Descriptions title='Order' columns={2} bordered items={[{ label: 'Number', value: 'A-17' }, { label: 'State', value: 'Sent' }, { label: 'Note', value: 'At the door', span: 2 }]} />
    </>
  );
};
```

| Name | Props |
| --- | --- |
| `Paging` | `page`, `pages` (functions), `onChange`; `compact` shows `3 / 20`; `size`, `sizes` and `onSize` add a choice of rows per page; `jump` adds a box to go to a page (default off) |
| `Statistic` | `title`, `value`, `decimals`, `prefix`, `suffix`, `trend` (percent, green up or red down), `icon`, `color`, `animate` (ms to count to a new value) |
| `Descriptions` | `items` (`label`, `value`: a text or any content, `span`), `columns`, `title`, `labelWidth` (110), `bordered` |

## Numbers, sizes, times

```tsx
import { formatFileSize, formatNumber, relativeTime, Time } from 'lupine.native.components';

formatNumber(1234567.891); // '1,234,567.891'
formatNumber(1234, { compact: true }); // '1.2K'
formatNumber(1234.5, { separator: '.', point: ',' }); // '1.234,5'
formatFileSize(1572864); // '1.5 MB'
formatFileSize(1500000, { si: true }); // '1.5 MB'
relativeTime(Date.now() - 3 * 60000); // '3 minutes ago'

export const Seen = (p: { at: number }) => <Time date={p.at} style={{ fontSize: 13 }} />;
```

| Name | Meaning |
| --- | --- |
| `formatNumber(n, { decimals?, maxDecimals?, compact?, separator?, point? })` | groups of three digits (`separator`, default `','`; `''` for none), `point` (`'.'`), `decimals` (default as the number has them, at most 3), `maxDecimals` (at most so many, without zeros at the end: 12345.678 with 2 is 12,345.68), `compact` (1.2K, 3.4M, 5B, 6T) |
| `formatFileSize(bytes, { decimals?, si? })` | 1.5 KB, 1.4 MB; 1 KB is 1024 bytes, with `si` 1000 |
| `relativeTime(date, { now?, words? })` | "just now" (under 45 seconds), "3 minutes ago", "in 2 days", in the language of the app; `words` uses the texts of the package instead of `Intl.RelativeTimeFormat` |
| `Time` | that text in a `Text` that keeps itself up to date: `date` (a `Date`, ms or a text), `words`, `style` |

`relativeParts(ms)` and `relativeWords(value, unit)` are the parts of `relativeTime`.

## Trees

```tsx
import { createSignal } from 'lupine.native.core';
import { Tree, TreeNode } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const files: TreeNode[] = [{ key: 'src', label: 'src', icon: icons.folder, items: [{ key: 'app', label: 'app.tsx' }, { key: 'main', label: 'main.ts' }] }];

export const Files = () => {
  const [checked, setChecked] = createSignal<ReadonlySet<string>>(new Set());
  return <Tree items={files} open={['src']} checked={checked} onCheck={setChecked} onSelect={(node) => console.log(node.key)} />;
};
```

`Tree` nodes open and close and can be selected (`selected`, `onSelect`). With `checked` and `onCheck` they have check boxes: `checked` holds the keys of the leaves, a group shows on, off or partly. `load(node)` returns the children of a node that has none yet (`canLoad(node)` says which can have some). `CheckMark` is its check box alone (`state`: `'on'`, `'off'`, `'part'`; `round`).

## Timelines

```tsx
import { Timeline } from 'lupine.native.components';

export const Delivery = () => (
  <>
    <Timeline items={[{ title: 'Ordered', time: '9:00' }, { title: 'Sent', status: 'active', text: 'On its way' }, { title: 'Arrives', status: 'pending' }]} />
    <Timeline horizontal numbers items={[{ title: 'Cart' }, { title: 'Pay', status: 'active' }, { title: 'Done', status: 'pending' }]} />
  </>
);
```

Items: `title`, `time`, `text`, `status` (`'done'` default, `'active'`, `'pending'`, `'error'`), `color`, `icon`, `content`, and `percent` for the place on a horizontal line. `numbers` puts numbers into the dots, `timeWidth` a column for the time on the left.

## Folding and slides

```tsx
import { createSignal, Image } from 'lupine.native.core';
import { Accordion, Button, Carousel, Collapse, T } from 'lupine.native.components';

const slides = [{ pic: 'https://example.com/1.jpg' }, { pic: 'https://example.com/2.jpg' }];

export const More = () => {
  const [open, setOpen] = createSignal(false);
  return (
    <>
      <Accordion items={[{ title: 'Question', content: () => <T>Answer</T> }, { title: 'Another', content: () => <T>...</T> }]} />
      <Button title='More' onPress={() => setOpen(!open())} />
      <Collapse open={open}><T>Unfolded</T></Collapse>
      <Carousel data={slides} renderItem={(s) => <Image src={s.pic} style={{ width: '100%', height: '100%' }} />} height={160} gap={8} autoplay loop dots />
    </>
  );
};
```

| Name | Props |
| --- | --- |
| `Accordion` | `items` (`title`, `content`), `multiple`, `open` (indexes), `onChange` |
| `Collapse` | `open`; the children are created when first shown |
| `Carousel` | `slides` (children) or `data` with `renderItem`; `height` or `aspectRatio`, `gap`, `autoplay`, `interval`, `paused`, `loop`, `dots`, `dotColor`, `arrows`, `index`, `onChange`, `scrollEnabled` |
| `Pager` | `pages` (children) and `height`: pages to swipe, with dots |

<img src="/lupine.js/assets/doc/demo/carousel-demo.png" width="300" alt="Carousel"> <img src="/lupine.js/assets/doc/demo/folding.png" width="300" alt="Accordion, Collapse">

## Filters

```tsx
import { createSignal } from 'lupine.native.core';
import { Filter, FilterField, filterItems, Filters, T } from 'lupine.native.components';

interface Task { title: string; status: string; labels: string[]; points: number; due: string; urgent: boolean }

const fields: FilterField[] = [
  { key: 'title', label: 'Title', type: 'text' },
  { key: 'status', label: 'Status', type: 'select', options: [{ label: 'To do', value: 'todo' }, { label: 'Done', value: 'done' }] },
  { key: 'labels', label: 'Labels', type: 'multiselect', options: ['bug', 'docs', 'design'] },
  { key: 'points', label: 'Points', type: 'number' },
  { key: 'due', label: 'Due', type: 'date' },
  { key: 'urgent', label: 'Urgent', type: 'boolean' },
];

export const Tasks = (p: { rows: Task[] }) => {
  const [filters, setFilters] = createSignal<Filter[]>([{ id: 'f1', field: 'status', operator: 'is', value: 'todo' }]);
  const shown = () => filterItems(p.rows, filters(), fields);
  return (
    <>
      <Filters fields={fields} value={filters} onChange={setFilters} />
      <T>{() => `${shown().length} of ${p.rows.length}`}</T>
    </>
  );
};
```

`Filters` shows the conditions as chips (field · operator · value, an x); a press changes one in a sheet (its operator and value), `+ Filter` chooses a field and adds one, `Clear all` removes them. Props: `fields`, `value`, `onChange(filters)`, `addText`. A `FilterField` is `{ key, label, type, options?, icon? }`; a `Filter` is `{ id, field, operator, value }`. The operators of each type (`operatorsOf(type)`):

| Type | Operators | Value |
| --- | --- | --- |
| `text` | `contains`, `notContains`, `is`, `isNot`, `startsWith`, `endsWith`, `empty`, `notEmpty` | a text (without case) |
| `number` | `eq`, `ne`, `gt`, `gte`, `lt`, `lte`, `between`, `empty`, `notEmpty` | a number, `[from, to]` for between (a side may be open) |
| `select` | `is`, `isNot`, `anyOf`, `noneOf`, `empty`, `notEmpty` | an option, a list for anyOf and noneOf |
| `multiselect` | `anyOf`, `noneOf`, `empty`, `notEmpty` | a list; the field of a row is a list too |
| `date` | `is`, `before`, `after`, `between`, `empty`, `notEmpty` | `'YYYY-MM-DD'`, or `[from, to]` |
| `boolean` | `is` | `true` or `false` |

`filterItems(items, filters, fields, get?)` returns the rows that match all of them (`get(item, key)` reads a field, default `item[key]`); `matchFilter(value, filter, type)` tests one value, `filterText(filter, field)` is the text of a chip, `newFilter(field)` a new one. A condition without its value filters nothing. For a server, send the filters as they are.

<img src="/lupine.js/assets/doc/demo/filters.png" width="300" alt="Filters">

## Kanban boards

```tsx
import { createSignal, Text } from 'lupine.native.core';
import { Kanban, KanbanColumn } from 'lupine.native.components';

interface Card { id: number; title: string }

export const Board = () => {
  const [board, setBoard] = createSignal<KanbanColumn<Card>[]>([
    { id: 'todo', title: 'To do', items: [{ id: 1, title: 'Write the notes' }, { id: 2, title: 'New icons' }] },
    { id: 'doing', title: 'In progress', color: '#1677ff', limit: 3, items: [{ id: 3, title: 'Dark charts' }] },
    { id: 'done', title: 'Done', color: '#34c759', items: [] },
  ]);
  return (
    <Kanban
      columns={board} strict renderCard={(card) => <Text>{card.title}</Text>}
      onChange={(columns, move) => setBoard(columns)}
      canMove={(m) => m.from.column !== 'done'}
      onPressCard={(card) => console.log(card.id)}
    />
  );
};
```

Columns of cards, side by side, that scroll sideways. A card is held (half a second) and dragged to another place in its column or to another column; where it would go is shown, and the board scrolls at its left and right edges. `onChange(columns, move)` gets the new columns and `{ item, from: { column, index }, to }`. Props: `columns` (`id`, `title`, `items`, `color`, `limit`: the count turns red above it), `renderCard(item, column)`, `onChange`, `canMove(move)` (may it go there?), `strict` (a full column takes no more), `onPressCard`, `onAdd(column)` (a + in its header), `columnWidth` (264), `handle` (a grip at the side drags at once: better in a page that scrolls up and down). `moveCard(columns, from, to)` is the move alone.

<img src="/lupine.js/assets/doc/demo/kanban.png" width="300" alt="Kanban">

## Event calendars

```tsx
import { createSignal } from 'lupine.native.core';
import { CalendarEvent, EventCalendar } from 'lupine.native.components';

export const Agenda = () => {
  const [events, setEvents] = createSignal<CalendarEvent[]>([
    { id: 1, title: 'Stand-up', start: new Date(2026, 11, 14, 9), end: new Date(2026, 11, 14, 9, 30) },
    { id: 2, title: 'Conference', start: new Date(2026, 11, 16), end: new Date(2026, 11, 18), allDay: true, color: '#d6336c' },
  ]);
  return (
    <EventCalendar
      events={events} weekStart={1}
      onPressEvent={(e) => console.log(e.title)}
      onPressSlot={(start, allDay) => setEvents([...events(), { id: Date.now(), title: 'New', start, end: new Date(start.getTime() + 3600000), allDay }])}
      onChange={(e, change) => setEvents(events().map((x) => (x.id === e.id ? { ...x, ...change } : x)))}
    />
  );
};
```

Four views: a month (the events of each day, `+2` for more; a press on a day opens it), a week and a day (the hours, the events as blocks side by side where they overlap, a row for the whole days, a line at now) and a list (the days of the month with events). In the week and day views a press on an empty hour calls `onPressSlot(start, false)` (on the half hour; on the row of the whole days `allDay` is true), an event is held and dragged to another time or day, and its lower edge is drawn to change its end; both snap to `step` minutes (15) and end in `onChange(event, { start, end })`. Without `onChange` nothing can be dragged.

Props: `events` (`id`, `title`, `start`, `end`, `allDay`, `color`, `location`), `view` with `onViewChange` or `defaultView`, `views` (which can be chosen), `date` with `onDateChange` or `defaultDate`, `weekStart`, `hours` (`[0, 24]`), `hourHeight` (48), `scrollToHour` (8), `height` (520, of the hours), `step`, `maxPerDay` (3), `renderEvent`, `onPressEvent`, `onPressSlot`, `onChange`. `eventsOn(events, day)`, `layoutDay(events, day)` (the blocks of a day: minutes, column, columns), `weekOf(date, weekStart)`, `monthWeeks(year, month, weekStart)` and `shiftEvent(event, minutes, days, mode)` are the parts. To choose a day, use `Calendar` ([Pickers](pickers)).

<img src="/lupine.js/assets/doc/demo/eventcalendar.png" width="300" alt="EventCalendar">

## Gantt charts

```tsx
import { createSignal } from 'lupine.native.core';
import { Gantt, GanttTask } from 'lupine.native.components';

export const Project = () => {
  const [tasks, setTasks] = createSignal<GanttTask[]>([
    { id: 'plan', title: 'Planning', start: new Date(2026, 11, 1), end: new Date(2026, 11, 8), group: true },
    { id: 'spec', title: 'Spec', start: new Date(2026, 11, 1), end: new Date(2026, 11, 8), progress: 0.6, level: 1 },
    { id: 'build', title: 'Build', start: new Date(2026, 11, 8), end: new Date(2026, 11, 20), progress: 0.2, level: 1, dependsOn: ['spec'] },
    { id: 'launch', title: 'Launch', start: new Date(2026, 11, 21), end: new Date(2026, 11, 21), milestone: true, dependsOn: ['build'] },
  ]);
  return <Gantt tasks={tasks} scale='day' onChange={(task, change) => setTasks(tasks().map((x) => (x.id === task.id ? { ...x, ...change } : x)))} />;
};
```

The titles stay at the left while the time line scrolls sideways (to today at first); the header has the months and the days (or weeks from Monday, or months and years). A task is a bar with the share done in it; a `milestone` is a diamond, a `group` a thin bar with ends, `level` indents its title; arrows go from the end of each task of `dependsOn`. A bar is held and dragged to other days, its right end is drawn to change its end; then `onChange(task, { start, end })`. Props: `tasks` (`id`, `title`, `start`, `end` (the day after the last one), `progress`, `color`, `group`, `milestone`, `level`, `dependsOn`), `scale` (`'day'`, `'week'`, `'month'`), `range` (`[first, last]`, default the tasks with some days around), `onChange`, `onPressTask`, `labelWidth` (128), `rowHeight` (40), `today` (a line, default true). `ganttRange`, `ganttTicks`, `dayOffset` and `shiftTask` are the parts.

<img src="/lupine.js/assets/doc/demo/gantt.png" width="300" alt="Gantt">

## Long lists

```tsx
import { View } from 'lupine.native.core';
import { InfiniteList, SortList, Swipeable, T, VirtualList } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const rows = Array.from({ length: 5000 }, (_, i) => ({ id: i, text: `Row ${i}` }));
const load = async (page: number) => rows.slice(page * 20, page * 20 + 20);

export const Lists = () => (
  <>
    <VirtualList items={rows} estimatedHeight={44} style={{ height: 300 }}>
      {(row) => <T style={{ padding: 12 }}>{row.text}</T>}
    </VirtualList>
    <InfiniteList load={load} pageSize={20} pullToRefresh style={{ height: 300 }}>
      {(row) => <T style={{ padding: 12 }}>{row.text}</T>}
    </InfiniteList>
    <Swipeable right={[{ label: 'Delete', icon: icons.trash, color: '#ff3b30', onPress: () => {} }]}>
      <T style={{ padding: 12 }}>Swipe me to the left</T>
    </Swipeable>
    <SortList items={['A', 'B', 'C']} onChange={(list) => console.log(list)} itemHeight={44}>
      {(item, handle) => (
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingLeft: 12 }}>
          <T style={{ flex: 1 }}>{item}</T>
          {handle}
        </View>
      )}
    </SortList>
  </>
);
```

`VirtualList` (rows of any height, only those near the screen exist; `sticky` rows, `onEnd`, `scrollToIndex`), `SectionList` (groups with sticky titles), `InfiniteList` (loads the next page near the end), `Swipeable` (actions on the `left` and `right` of a row) and `SortList` (rows dragged into order by a handle) are explained in [Lists](../native/lists).

`SortGrid` puts cells of a grid into another order: a cell is held (with `hold={false}` at once) and dragged, the others make room. `<SortGrid items={apps} columns={4} gap={12} itemHeight={86} onChange={setApps}>{(app) => <AppIcon app={app} />}</SortGrid>`; without `itemHeight` the cells are squares.

<img src="/lupine.js/assets/doc/demo/sortgrid.png" width="300" alt="SortGrid">
