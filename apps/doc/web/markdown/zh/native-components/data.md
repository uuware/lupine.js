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
| `pageSizes` `jump` `compactPaging` | 可选的每页行数（如 `[20, 50, 100]`）；跳到某一页的输入框（默认不显示）；宽屏上也把分页显示为 `3 / 20` |
| `onChange(state)` | 每次变化后的页码、排序、搜索、筛选和每页行数（不用 `remote` 时也有：用来保存它们） |
| `active` | 一个函数：显示为选中的那一行的 key（旁边打开了它的列表），不用复选框 |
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
| `Paging` | `page`、`pages`（函数）、`onChange`；`compact` 显示为 `3 / 20`；`size`、`sizes` 和 `onSize` 增加每页行数的选择；`jump` 增加跳到某一页的输入框（默认不显示） |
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

## 筛选

```tsx
import { createSignal } from 'lupine.native.core';
import { Filter, FilterField, filterItems, Filters, T } from 'lupine.native.components';

interface Task { title: string; status: string; labels: string[]; points: number; due: string; urgent: boolean }

const fields: FilterField[] = [
  { key: 'title', label: '标题', type: 'text' },
  { key: 'status', label: '状态', type: 'select', options: [{ label: '待办', value: 'todo' }, { label: '完成', value: 'done' }] },
  { key: 'labels', label: '标签', type: 'multiselect', options: ['bug', 'docs', 'design'] },
  { key: 'points', label: '点数', type: 'number' },
  { key: 'due', label: '截止日期', type: 'date' },
  { key: 'urgent', label: '紧急', type: 'boolean' },
];

export const Tasks = (p: { rows: Task[] }) => {
  const [filters, setFilters] = createSignal<Filter[]>([{ id: 'f1', field: 'status', operator: 'is', value: 'todo' }]);
  const shown = () => filterItems(p.rows, filters(), fields);
  return (
    <>
      <Filters fields={fields} value={filters} onChange={setFilters} />
      <T>{() => `${shown().length} / ${p.rows.length} 条`}</T>
    </>
  );
};
```

`Filters` 把条件显示成小标签（字段 · 运算符 · 值，一个 ×）；点一个标签，在底部面板里修改它（运算符和值），“+ 筛选”选择一个字段并添加一个条件，“全部清除”删除所有条件。属性：`fields`、`value`、`onChange(filters)`、`addText`。`FilterField` 是 `{ key, label, type, options?, icon? }`；`Filter` 是 `{ id, field, operator, value }`。每种类型的运算符（`operatorsOf(type)`）：

| 类型 | 运算符 | 值 |
| --- | --- | --- |
| `text` | `contains`、`notContains`、`is`、`isNot`、`startsWith`、`endsWith`、`empty`、`notEmpty` | 一段文字（不区分大小写） |
| `number` | `eq`、`ne`、`gt`、`gte`、`lt`、`lte`、`between`、`empty`、`notEmpty` | 一个数字，between 时是 `[from, to]`（可以有一边不限） |
| `select` | `is`、`isNot`、`anyOf`、`noneOf`、`empty`、`notEmpty` | 一个选项，anyOf 和 noneOf 时是一个列表 |
| `multiselect` | `anyOf`、`noneOf`、`empty`、`notEmpty` | 一个列表；行里的这个字段也是列表 |
| `date` | `is`、`before`、`after`、`between`、`empty`、`notEmpty` | `'YYYY-MM-DD'`，或 `[from, to]` |
| `boolean` | `is` | `true` 或 `false` |

`filterItems(items, filters, fields, get?)` 返回满足所有条件的行（`get(item, key)` 读取一个字段，默认 `item[key]`）；`matchFilter(value, filter, type)` 检查一个值，`filterText(filter, field)` 是小标签上的文字，`newFilter(field)` 新建一个条件。还没有值的条件不筛掉任何行。由服务器筛选时，把这些条件原样发过去。

<img src="/lupine.js/assets/doc/demo/filters.png" width="300" alt="Filters">

## 看板

```tsx
import { createSignal, Text } from 'lupine.native.core';
import { Kanban, KanbanColumn } from 'lupine.native.components';

interface Card { id: number; title: string }

export const Board = () => {
  const [board, setBoard] = createSignal<KanbanColumn<Card>[]>([
    { id: 'todo', title: '待办', items: [{ id: 1, title: '写说明' }, { id: 2, title: '新图标' }] },
    { id: 'doing', title: '进行中', color: '#1677ff', limit: 3, items: [{ id: 3, title: '深色图表' }] },
    { id: 'done', title: '完成', color: '#34c759', items: [] },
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

并排的几列卡片，可以横向滚动。按住一张卡片（半秒）后，可以把它拖到本列的另一个位置或另一列；拖动时会显示它将放到哪里，拖到看板左右边缘时看板会滚动。`onChange(columns, move)` 收到新的列和 `{ item, from: { column, index }, to }`。属性：`columns`（`id`、`title`、`items`、`color`、`limit`：数量超过它时显示为红色）、`renderCard(item, column)`、`onChange`、`canMove(move)`（能不能放到那里）、`strict`（满了的列不再接收卡片）、`onPressCard`、`onAdd(column)`（列标题里的一个 +）、`columnWidth`（264）、`handle`（卡片侧边的把手，按住就能直接拖：在上下滚动的页面里更好用）。`moveCard(columns, from, to)` 只做移动本身。

<img src="/lupine.js/assets/doc/demo/kanban.png" width="300" alt="Kanban">

## 日程日历

```tsx
import { createSignal } from 'lupine.native.core';
import { CalendarEvent, EventCalendar } from 'lupine.native.components';

export const Agenda = () => {
  const [events, setEvents] = createSignal<CalendarEvent[]>([
    { id: 1, title: '站会', start: new Date(2026, 11, 14, 9), end: new Date(2026, 11, 14, 9, 30) },
    { id: 2, title: '大会', start: new Date(2026, 11, 16), end: new Date(2026, 11, 18), allDay: true, color: '#d6336c' },
  ]);
  return (
    <EventCalendar
      events={events} weekStart={1}
      onPressEvent={(e) => console.log(e.title)}
      onPressSlot={(start, allDay) => setEvents([...events(), { id: Date.now(), title: '新日程', start, end: new Date(start.getTime() + 3600000), allDay }])}
      onChange={(e, change) => setEvents(events().map((x) => (x.id === e.id ? { ...x, ...change } : x)))}
    />
  );
};
```

四种视图：月（每天的日程，放不下的显示为 `+2`；点一天会打开那一天）、周和日（按小时排列，时间重叠的日程并排显示为方块，有一行放全天的日程，一条线表示现在）以及列表（本月有日程的日子）。在周视图和日视图里，点一个空的时段会调用 `onPressSlot(start, false)`（按半小时；在全天那一行 `allDay` 为 true），按住一个日程可以拖到别的时间或别的日子，拖它的下边可以改变结束时间；两者都对齐到 `step` 分钟（15），最后调用 `onChange(event, { start, end })`。没有 `onChange` 时什么都不能拖。

属性：`events`（`id`、`title`、`start`、`end`、`allDay`、`color`、`location`）、`view` 加 `onViewChange` 或 `defaultView`、`views`（可以选择哪些视图）、`date` 加 `onDateChange` 或 `defaultDate`、`weekStart`、`hours`（`[0, 24]`）、`hourHeight`（48）、`scrollToHour`（8）、`height`（520，小时部分的高度）、`step`、`maxPerDay`（3）、`renderEvent`、`onPressEvent`、`onPressSlot`、`onChange`。`eventsOn(events, day)`、`layoutDay(events, day)`（一天里的方块：分钟、所在列、列数）、`weekOf(date, weekStart)`、`monthWeeks(year, month, weekStart)` 和 `shiftEvent(event, minutes, days, mode)` 是它的组成部分。要选择一个日期，请用 `Calendar`（[选择器](pickers)）。

<img src="/lupine.js/assets/doc/demo/eventcalendar.png" width="300" alt="EventCalendar">

## 甘特图

```tsx
import { createSignal } from 'lupine.native.core';
import { Gantt, GanttTask } from 'lupine.native.components';

export const Project = () => {
  const [tasks, setTasks] = createSignal<GanttTask[]>([
    { id: 'plan', title: '规划', start: new Date(2026, 11, 1), end: new Date(2026, 11, 8), group: true },
    { id: 'spec', title: '需求', start: new Date(2026, 11, 1), end: new Date(2026, 11, 8), progress: 0.6, level: 1 },
    { id: 'build', title: '开发', start: new Date(2026, 11, 8), end: new Date(2026, 11, 20), progress: 0.2, level: 1, dependsOn: ['spec'] },
    { id: 'launch', title: '发布', start: new Date(2026, 11, 21), end: new Date(2026, 11, 21), milestone: true, dependsOn: ['build'] },
  ]);
  return <Gantt tasks={tasks} scale='day' onChange={(task, change) => setTasks(tasks().map((x) => (x.id === task.id ? { ...x, ...change } : x)))} />;
};
```

左边的标题固定不动，时间轴横向滚动（一开始滚到今天）；表头是月和日（或从星期一开始的周，或年和月）。任务是一根横条，里面显示完成的比例；`milestone` 是一个菱形，`group` 是两端带标记的细条，`level` 让标题缩进；箭头从 `dependsOn` 里每个任务的末尾指过来。按住一根横条可以拖到别的日子，拖它的右端可以改变结束日期；然后调用 `onChange(task, { start, end })`。属性：`tasks`（`id`、`title`、`start`、`end`（最后一天的下一天）、`progress`、`color`、`group`、`milestone`、`level`、`dependsOn`）、`scale`（`'day'`、`'week'`、`'month'`）、`range`（`[first, last]`，默认是所有任务的范围，前后再留几天）、`onChange`、`onPressTask`、`labelWidth`（128）、`rowHeight`（40）、`today`（一条线，默认 true）。`ganttRange`、`ganttTicks`、`dayOffset` 和 `shiftTask` 是它的组成部分。

<img src="/lupine.js/assets/doc/demo/gantt.png" width="300" alt="Gantt">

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

`SortGrid` 给网格里的格子重新排序：按住一个格子（`hold={false}` 时不用按住）拖动，其他格子会让出位置。`<SortGrid items={apps} columns={4} gap={12} itemHeight={86} onChange={setApps}>{(app) => <AppIcon app={app} />}</SortGrid>`；没有 `itemHeight` 时格子是正方形。

<img src="/lupine.js/assets/doc/demo/sortgrid.png" width="300" alt="SortGrid">
