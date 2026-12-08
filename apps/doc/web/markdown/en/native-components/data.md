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
| `Paging` | `page`, `pages` (functions), `onChange`; `compact` shows `3 / 20`; `size`, `sizes` and `onSize` add a choice of rows per page |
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
