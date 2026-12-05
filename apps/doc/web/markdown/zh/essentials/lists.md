---
title: 列表
---

# 列表

`For` 为每一项创建一行，每一项只调用一次行函数。网页和应用里用法相同。

```tsx
import { createSignal, For } from 'lupine.web';

interface Book {
  id: number;
  name: string;
}
const [books, setBooks] = createSignal<Book[]>([
  { id: 1, name: '沙丘' },
  { id: 2, name: '爱玛' },
]);

const add = (name: string) => setBooks([...books(), { id: Date.now(), name }]);
const remove = (book: Book) => setBooks(books().filter((b) => b !== book));
const sort = () => setBooks([...books()].sort((a, b) => a.name.localeCompare(b.name)));

const BookList = () => (
  <div>
    <button onClick={sort}>排序</button>
    <For each={books} fallback={<p>没有书</p>}>
      {(book) => (
        <div class='row-box'>
          <span>{book.name}</span>
          <button onClick={() => remove(book)}>删除</button>
        </div>
      )}
    </For>
  </div>
);
```

应用里：

```tsx
import { For, ScrollView, Text, View } from 'lupine.native.core';

const BookList = () => (
  <ScrollView style={{ flex: 1 }}>
    <For each={books} fallback={<Text>没有书</Text>}>
      {(book) => (
        <View style={{ flexDirection: 'row', padding: 12 }} onPress={() => remove(book)}>
          <Text style={{ flex: 1 }}>{book.name}</Text>
        </View>
      )}
    </For>
  </ScrollView>
);
```

| Prop | 含义 |
| --- | --- |
| `each` | 数据：一个数组，或返回数组的函数（signal） |
| `children` | `(item, index) => 行`；`index` 是一个函数 |
| `fallback` | 没有数据时显示 |

## 行按身份保留

列表变化时，仍然存在的对象保留并移动它们的行；只创建新增的、移除消失的。不比较任何树，所以一次改动的开销和列表长度无关，保留下来的行里的焦点和已输入的文字也都还在。

> 如果每次都生成新对象（`each={() => books().map((b) => ({ ...b }))}`），每一行都会重建。用 `filter`、`slice` 或排序后的副本来派生列表：它们保留原来的对象。

## 修改一行

数据在列表里时，用一个新对象替换那一项；只有它那一行会重建：

```tsx
const rename = (book: Book, name: string) => setBooks(books().map((b) => (b === book ? { ...b, name } : b)));
```

经常变化的字段（选中、进度）可以做成项里的 signal；这样只更新那一处，行本身不动：

```tsx
const newTask = (name: string) => {
  const [progress, setProgress] = createSignal(0);
  return { name, progress, setProgress };
};
const tasks = [newTask('a.zip'), newTask('b.zip')];
const Tasks = () => <For each={tasks}>{(t) => <p>{() => `${t.name}: ${t.progress()}%`}</p>}</For>;

tasks[0].setProgress(50); // 只更新这一处文字
```

有自己状态（是否在编辑）的行，就做成一个有自己 signal 的组件：

```tsx
import { createSignal, Show } from 'lupine.web';

const EditableRow = (props: { book: Book; onSave: (name: string) => void }) => {
  const [editing, setEditing] = createSignal(false);
  const [name, setName] = createSignal(props.book.name);
  return (
    <div class='row-box'>
      <Show when={editing} fallback={<span onClick={() => setEditing(true)}>{name}</span>}>
        <input value={name} onInput={(e: any) => setName(e.target.value)} />
        <button onClick={() => (setEditing(false), props.onSave(name()))}>保存</button>
      </Show>
    </div>
  );
};
```

## 搜索和分页

用 memo 派生要显示的内容；保留下来的项，它们的行也保留：

```tsx
import { createMemo, createSignal, For } from 'lupine.web';
import { Paging } from 'lupine.native.components';

const pageSize = 20;

const Users = (props: { users: () => { id: number; name: string }[] }) => {
  const [query, setQuery] = createSignal('');
  const [page, setPage] = createSignal(0);
  const found = createMemo(() => props.users().filter((u) => u.name.includes(query())));
  const shown = createMemo(() => found().slice(page() * pageSize, (page() + 1) * pageSize));
  return (
    <div>
      <input value={query} onInput={(e: any) => (setQuery(e.target.value), setPage(0))} placeholder='搜索' />
      <For each={shown} fallback={<p>没有找到</p>}>
        {(u) => <p>{u.name}</p>}
      </For>
      <Paging page={() => page() + 1} pages={() => Math.max(1, Math.ceil(found().length / pageSize))} onChange={(p) => setPage(p - 1)} />
    </div>
  );
};
```

`Paging` 来自 `lupine.native.components`，它的组件在网页里也能用。

## 应用里的长列表

`For` 会为每一项创建一行。有成千上万行时，用只创建可见行的列表：

| 组件 | 包 | 用途 |
| --- | --- | --- |
| `List` | `lupine.native.core` | 行高固定（`itemHeight`） |
| `VirtualList` | `lupine.native.components` | 行高任意，自动测量；吸顶行、`onEnd` |
| `InfiniteList` | `lupine.native.components` | 一页一页加载（`load(page)`、`pageSize`），下拉刷新 |
| `SectionList` | `lupine.native.components` | 带标题的分组 |

```tsx
import { List, Text } from 'lupine.native.core';

const Contacts = (props: { contacts: () => { id: number; name: string }[] }) => (
  <List items={props.contacts} itemHeight={48} style={{ flex: 1 }} empty={<Text>没有联系人</Text>}>
    {(c) => <Text style={{ padding: 12 }}>{c.name}</Text>}
  </List>
);
```

见[原生应用：列表](../native/lists)和[原生组件：数据](../native-components/data)。
