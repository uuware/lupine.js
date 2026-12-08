---
title: 数据
---

# 数据

## 数据表格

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
  { key: 'name', title: '姓名', sortable: true, flex: 2 },
  { key: 'role', title: '角色', filter: true },
  { key: 'age', title: '年龄', align: 'right', sortable: true, format: (v) => `${v} 岁` },
  { key: 'id', title: '', width: 90, render: (u) => <Button title='编辑' size='small' onPress={() => console.log(u.id)} /> },
];

export const Users = () => {
  const [users] = createSignal<User[]>([{ id: 1, name: 'Ada', role: 'admin', age: 36 }, { id: 2, name: 'Alan', role: 'user', age: 41 }]);
  const [selected, setSelected] = createSignal<ReadonlySet<string | number>>(new Set());
  return <DataTable columns={columns} rows={users} rowKey={(u) => u.id} search pageSize={20} selection='multi' selected={selected} onSelect={setSelected} striped />;
};
```

| `Column` | 说明 |
| --- | --- |
| `key` `title` | 行里的字段和列标题 |
| `width` / `flex` / `minWidth` | 固定宽度，或按比例分剩余宽度（默认 1） |
| `align` | `'left'`、`'center'`、`'right'` |
| `sortable` | 点列标题排序：升序、降序、取消 |
| `filter` | 表格上方的筛选：`true`（出现过的值）或一个列表 |
| `format(value, row)` / `render(row)` | 单元格的文字 / 任意内容 |
| `value(row)` `compare(a, b)` `searchable` | 排序和搜索用的值，不用 `row[key]` 时 |

| `DataTable` 属性 | 说明 |
| --- | --- |
| `columns` `rows` `rowKey` | 列、行（可以是 signal）、行的键（默认 `row.id`） |
| `search` | 表格上方的搜索框 |
| `pageSize` | 每页行数，下方显示分页；0 表示全部 |
| `sort` | 初始排序：`{ key, dir: 'asc' \| 'desc' }` |
| `selection` `selected` `onSelect` | `'single'` 或带复选框的 `'multi'` |
| `onRowPress` | 点击某一行 |
| `remote` | `{ total, onChange(state) }`：行是服务器返回的那一页；`onChange` 收到 `page`、`sort`、`query` 和 `filters` |
| `height` | 行在表头下方滚动，只有可见的行存在（适合几千行） |
| `resizable` | 可以拖动调整列宽 |
| `loading` `empty` `striped` `dense` `toolbar` | 加载圈、没有数据时的文字、斑马纹、更矮的行、搜索框旁的内容 |
| `frozen` | 前 n 列（以及复选框）固定不动，其余的列横向滚动；`scrollRef` 拿到横向滚动的视图（`scrollTo({ x })`） |
| `expand(row)` `expandable(row)` `expanded` | 行下面的展开部分，用行首的箭头打开；哪些行能展开（默认全部）；一开始就展开的行的 key |
| `childRows(row)` `open` | 行下面的子行：树形表格。第一列显示层级和展开按钮；`open` 是一开始就展开的行的 key |

这个入口还导出不带界面的逻辑：`sortRows`、`filterRows`、`pageOf`、`nextSort`、`compareText`（a2 排在 a10 前面）、`cellValue`、`cellText`、`columnWidths`。

<img src="/lupine.js/assets/doc/demo/long.png" width="320" alt="DataTable">

宽表格、可展开的行和树形表格：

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
      { key: 'customer', title: '客户', width: 140 },
      { key: 'total', title: '金额', align: 'right', width: 100, format: (v) => `¥${v.toFixed(2)}` },
      { key: 'id', title: '单号', align: 'right', width: 100 },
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
      { key: 'name', title: '名称', sortable: true, flex: 2 },
      { key: 'size', title: '大小', align: 'right', width: 80, sortable: true, format: (v) => `${v} kB` },
    ]}
  />
);
```

树形表格里，排序在每一层内部进行；搜索时显示匹配的行以及它们上面的各级行。设了 `height` 时，`expand` 的内容最好不改变行高，否则所有行都会被创建。

## 分页、数字、描述列表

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
      <Statistic title='销售额' value={12345.6} decimals={1} prefix='¥ ' trend={12.5} animate={600} />
      <Descriptions title='订单' columns={2} bordered items={[{ label: '编号', value: 'A-17' }, { label: '状态', value: '已发货' }, { label: '备注', value: '放门口', span: 2 }]} />
    </>
  );
};
```

| 名称 | 属性 |
| --- | --- |
| `Paging` | `page`、`pages`（函数）、`onChange`；`compact` 显示为 `3 / 20`；`size`、`sizes` 和 `onSize` 增加每页行数的选择 |
| `Statistic` | `title`、`value`、`decimals`、`prefix`、`suffix`、`trend`（百分比，上升为绿色、下降为红色）、`icon`、`color`、`animate`（数到新值用的毫秒数） |
| `Descriptions` | `items`（`label`，`value`：文字或任意内容，`span`）、`columns`、`title`、`labelWidth`（110）、`bordered` |

## 数字、大小、时间

```tsx
import { formatFileSize, formatNumber, relativeTime, Time } from 'lupine.native.components';

formatNumber(1234567.891); // '1,234,567.891'
formatNumber(1234, { compact: true }); // '1.2K'
formatNumber(1234.5, { separator: '.', point: ',' }); // '1.234,5'
formatFileSize(1572864); // '1.5 MB'
formatFileSize(1500000, { si: true }); // '1.5 MB'
relativeTime(Date.now() - 3 * 60000); // 英文界面是 '3 minutes ago'

export const Seen = (p: { at: number }) => <Time date={p.at} style={{ fontSize: 13 }} />;
```

| 名称 | 说明 |
| --- | --- |
| `formatNumber(n, { decimals?, maxDecimals?, compact?, separator?, point? })` | 每三位分组（`separator`，默认 `','`；`''` 表示不分组），小数点 `point`（`'.'`），`decimals`（默认按数字本身，最多 3 位），`maxDecimals`（最多几位小数，去掉末尾的 0：12345.678 取 2 位是 12,345.68），`compact`（1.2K、3.4M、5B、6T） |
| `formatFileSize(bytes, { decimals?, si? })` | 1.5 KB、1.4 MB；1 KB 是 1024 字节，加 `si` 时是 1000 |
| `relativeTime(date, { now?, words? })` | “刚刚”（45 秒以内）、“3 分钟前”、“2 天后”，用应用的当前语言；`words` 表示用本包的文字，而不用 `Intl.RelativeTimeFormat` |
| `Time` | 显示这段文字的 `Text`，会自己保持更新：`date`（`Date`、毫秒数或文字）、`words`、`style` |

`relativeParts(ms)` 和 `relativeWords(value, unit)` 是 `relativeTime` 的组成部分。

## 树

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

`Tree` 的节点可以展开、收起和选中（`selected`、`onSelect`）。给了 `checked` 和 `onCheck` 就带复选框：`checked` 保存叶子节点的键，分组显示为全选、未选或部分选中。`load(node)` 返回还没有子节点的节点的子节点（`canLoad(node)` 说明哪些可能有）。`CheckMark` 是单独的复选框（`state`：`'on'`、`'off'`、`'part'`；`round`）。

## 时间线

```tsx
import { Timeline } from 'lupine.native.components';

export const Delivery = () => (
  <>
    <Timeline items={[{ title: '已下单', time: '9:00' }, { title: '已发货', status: 'active', text: '运输中' }, { title: '送达', status: 'pending' }]} />
    <Timeline horizontal numbers items={[{ title: '购物车' }, { title: '支付', status: 'active' }, { title: '完成', status: 'pending' }]} />
  </>
);
```

每项：`title`、`time`、`text`、`status`（默认 `'done'`，还有 `'active'`、`'pending'`、`'error'`）、`color`、`icon`、`content`，以及横向时用于定位的 `percent`。`numbers` 在圆点里显示序号，`timeWidth` 在左边留出一列显示时间。

## 折叠和轮播

```tsx
import { createSignal, Image } from 'lupine.native.core';
import { Accordion, Button, Carousel, Collapse, T } from 'lupine.native.components';

const slides = [{ pic: 'https://example.com/1.jpg' }, { pic: 'https://example.com/2.jpg' }];

export const More = () => {
  const [open, setOpen] = createSignal(false);
  return (
    <>
      <Accordion items={[{ title: '问题', content: () => <T>回答</T> }, { title: '另一个', content: () => <T>...</T> }]} />
      <Button title='更多' onPress={() => setOpen(!open())} />
      <Collapse open={open}><T>展开的内容</T></Collapse>
      <Carousel data={slides} renderItem={(s) => <Image src={s.pic} style={{ width: '100%', height: '100%' }} />} height={160} gap={8} autoplay loop dots />
    </>
  );
};
```

| 名称 | 属性 |
| --- | --- |
| `Accordion` | `items`（`title`、`content`）、`multiple`、`open`（序号）、`onChange` |
| `Collapse` | `open`；子元素在第一次显示时创建 |
| `Carousel` | `slides`（子元素）或 `data` 加 `renderItem`；`height` 或 `aspectRatio`、`gap`、`autoplay`、`interval`、`paused`、`loop`、`dots`、`dotColor`、`arrows`、`index`、`onChange`、`scrollEnabled` |
| `Pager` | `pages`（子元素）和 `height`：可以滑动的页，带圆点 |

<img src="/lupine.js/assets/doc/demo/carousel-demo.png" width="300" alt="Carousel"> <img src="/lupine.js/assets/doc/demo/folding.png" width="300" alt="Accordion, Collapse">

## 长列表

```tsx
import { View } from 'lupine.native.core';
import { InfiniteList, SortList, Swipeable, T, VirtualList } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const rows = Array.from({ length: 5000 }, (_, i) => ({ id: i, text: `第 ${i} 行` }));
const load = async (page: number) => rows.slice(page * 20, page * 20 + 20);

export const Lists = () => (
  <>
    <VirtualList items={rows} estimatedHeight={44} style={{ height: 300 }}>
      {(row) => <T style={{ padding: 12 }}>{row.text}</T>}
    </VirtualList>
    <InfiniteList load={load} pageSize={20} pullToRefresh style={{ height: 300 }}>
      {(row) => <T style={{ padding: 12 }}>{row.text}</T>}
    </InfiniteList>
    <Swipeable right={[{ label: '删除', icon: icons.trash, color: '#ff3b30', onPress: () => {} }]}>
      <T style={{ padding: 12 }}>向左滑动</T>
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

`VirtualList`（任意高度的行，只有屏幕附近的行存在；`sticky` 行、`onEnd`、`scrollToIndex`）、`SectionList`（标题吸顶的分组）、`InfiniteList`（接近末尾时加载下一页）、`Swipeable`（行的 `left` 和 `right` 两侧的操作）和 `SortList`（用拖动把手排序的行）的详细说明见[列表](../native/lists)。
