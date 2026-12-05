---
title: 数据
---

# 数据

长列表、分组、下拉刷新、排序见 [列表](../native/lists)。

## 数据表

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
  { key: 'name', title: '名字', sortable: true, flex: 2 },
  { key: 'role', title: '角色', filter: true },
  { key: 'age', title: '年龄', align: 'right', sortable: true, format: (v) => `${v}` },
  { key: 'id', title: '', width: 90, render: (u) => <Button title='编辑' size='small' onPress={() => console.log(u.id)} /> },
];
const Users = () => {
  const [users] = createSignal<User[]>([{ id: 1, name: 'Ada', role: 'admin', age: 36 }]);
  const [selected, setSelected] = createSignal<ReadonlySet<string | number>>(new Set());
  return <DataTable columns={columns} rows={users} rowKey={(u) => u.id} search pageSize={20} selection='multi' selected={selected} onSelect={setSelected} striped />;
};
```

`remote` 由服务器分页（`onChange` 给出页、排序、搜索和筛选）；`height` 让行在表头下滚动，只创建可见的行；`resizable` 可以调列宽。

## 分页、统计、说明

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
      <Statistic title='销售额' value={sales} decimals={1} prefix='€ ' trend={12.5} animate={600} />
      <Descriptions title='订单' columns={2} items={[{ label: '编号', value: 'A-17' }, { label: '状态', value: '已发货' }]} />
    </>
  );
};
```

给了 `size`、`sizes` 和 `onSize`，就可以选每页多少条（`20 条/页`，点开是一张选项表）。

## 树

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

## 时间轴与折叠

```tsx
import { createSignal } from 'lupine.native.core';
import { Accordion, Button, Carousel, Collapse, T, Timeline } from 'lupine.native.components';

const Show = () => {
  const [open, setOpen] = createSignal(false);
  return (
    <>
      <Timeline items={[{ title: '下单', time: '9:00' }, { title: '发货', status: 'active' }, { title: '送达', status: 'pending' }]} />
      <Accordion items={[{ title: '问题', content: () => <T>回答</T> }]} />
      <Button title='更多' onPress={() => setOpen(!open())} />
      <Collapse open={open}><T>...</T></Collapse>
      <Carousel slides={[<T>1</T>, <T>2</T>]} height={120} autoplay loop dots />
    </>
  );
};
```

`Carousel` 也可以用 `data` 加 `renderItem`（数据可以变）。像横幅那样，页与页之间可以有间隔，点可以用自己的颜色，signal 为真时自动播放会等着：

```tsx
<Carousel
  data={slides} renderItem={(s) => <Image src={s.pic} style={{ height: 150, borderRadius: 8 }} />}
  height={160} gap={8} autoplay interval={4000} paused={editing} dotColor={col('error')} arrows={false} style={{ borderRadius: 8 }}
  index={page} onChange={setPage}
/>
```
