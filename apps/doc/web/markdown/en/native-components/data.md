---
title: Data
---

# Data

For long lists, groups, pull to refresh and sorting see [Lists](../native/lists).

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
  { key: 'age', title: 'Age', align: 'right', sortable: true, format: (v) => `${v}` },
  { key: 'id', title: '', width: 90, render: (u) => <Button title='Edit' size='small' onPress={() => console.log(u.id)} /> },
];
const Users = () => {
  const [users] = createSignal<User[]>([{ id: 1, name: 'Ada', role: 'admin', age: 36 }]);
  const [selected, setSelected] = createSignal<ReadonlySet<string | number>>(new Set());
  return <DataTable columns={columns} rows={users} rowKey={(u) => u.id} search pageSize={20} selection='multi' selected={selected} onSelect={setSelected} striped />;
};
```

With `remote` the server does the paging (`onChange` gets page, sort, search and filters); with `height` the rows scroll below the header and only visible ones exist; `resizable`: the widths of columns.

## Paging, numbers, descriptions

```tsx
import { createSignal } from 'lupine.native.core';
import { Descriptions, Paging, Statistic } from 'lupine.native.components';

const Show = () => {
  const [page, setPage] = createSignal(1);
  const [size, setSize] = createSignal(20);
  const total = 480;
  const [sales] = createSignal(12345.6);
  return (
    <>
      <Paging page={page} pages={() => 20} onChange={setPage} />
      <Paging page={page} pages={() => Math.ceil(total / size())} onChange={setPage} size={size} sizes={[10, 20, 50]} onSize={(n) => (setSize(n), setPage(1))} />
      <Statistic title='Sales' value={sales} decimals={1} prefix='€ ' trend={12.5} animate={600} />
      <Descriptions title='Order' columns={2} items={[{ label: 'Number', value: 'A-17' }, { label: 'State', value: 'Sent' }]} />
    </>
  );
};
```

With `size`, `sizes` and `onSize`, how many are on a page can be chosen (`20 / page`, a sheet with the sizes).

## Trees

```tsx
import { createSignal } from 'lupine.native.core';
import { Tree } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const Files = () => {
  const [checked, setChecked] = createSignal<ReadonlySet<string>>(new Set());
  return (
    <Tree
      items={[{ key: 'src', label: 'src', icon: icons.folder, items: [{ key: 'app', label: 'app.tsx' }] }]}
      open={['src']}
      checked={checked}
      onCheck={setChecked}
      onSelect={(node) => console.log(node.key)}
    />
  );
};
```

## Timelines and folding

```tsx
import { createSignal } from 'lupine.native.core';
import { Accordion, Button, Carousel, Collapse, T, Timeline } from 'lupine.native.components';

const Show = () => {
  const [open, setOpen] = createSignal(false);
  return (
    <>
      <Timeline items={[{ title: 'Order', time: '9:00' }, { title: 'Sent', status: 'active' }, { title: 'Arrives', status: 'pending' }]} />
      <Accordion items={[{ title: 'Question', content: () => <T>Answer</T> }]} />
      <Button title='More' onPress={() => setOpen(!open())} />
      <Collapse open={open}><T>...</T></Collapse>
      <Carousel slides={[<T>1</T>, <T>2</T>]} height={120} autoplay loop dots />
    </>
  );
};
```

A `Carousel` can also take `data` and `renderItem` (the data may change), and like a banner have a gap between the pages, a dot in a color of its own, and wait while a signal says so:

```tsx
<Carousel
  data={slides} renderItem={(s) => <Image src={s.pic} style={{ height: 150, borderRadius: 8 }} />}
  height={160} gap={8} autoplay interval={4000} paused={editing} dotColor={col('error')} arrows={false} style={{ borderRadius: 8 }}
  index={page} onChange={setPage}
/>
```
