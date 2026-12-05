---
title: 列表渲染与编辑
---

# 列表渲染与编辑

## 按身份保留行

`For` 为每个元素创建一行，行函数只调用一次。列表变化时，同一个对象的行被保留并移动，只有新增的行会创建、消失的行会移除。没有比较两棵树的过程，修改一行的开销与列表长度无关。

```tsx
import { createSignal, For } from 'lupine.web';

interface Book {
  id: number;
  name: string;
}
const [books, setBooks] = createSignal<Book[]>([
  { id: 1, name: 'Dune' },
  { id: 2, name: 'Emma' },
]);

const add = (name: string) => setBooks([...books(), { id: Date.now(), name }]);
const remove = (book: Book) => setBooks(books().filter((b) => b !== book));
const sort = () => setBooks([...books()].sort((a, b) => a.name.localeCompare(b.name)));

const BookList = () => (
  <div>
    <button onClick={sort}>排序</button>
    <For each={books}>{(book) => <BookRow book={book} onRemove={() => remove(book)} />}</For>
  </div>
);
const BookRow = (props: { book: Book; onRemove: () => void }) => (
  <div class='row-box'>
    <span>{props.book.name}</span>
    <button onClick={props.onRemove}>删除</button>
  </div>
);
```

> 每次都 `map` 出新对象（例如 `each={() => books().map((b) => ({ ...b }))}`）会让所有行重建。派生列表用 `filter`、`slice`、`sort` 的副本，它们保留原来的对象。

## 修改一行

让一行里会变的东西是 signal，修改就只更新这一处：

```tsx
import { createField, createSignal, Show } from 'lupine.web';

const EditableRow = (props: { name: string; onSave: (name: string) => void }) => {
  const [editing, setEditing] = createSignal(false);
  const [name, setName] = createSignal(props.name);
  const field = createField(props.name);
  const save = () => {
    setName(field());
    setEditing(false);
    props.onSave(field());
  };
  return (
    <div class='row-box'>
      <Show
        when={editing}
        fallback={
          <>
            <span>{name}</span>
            <button onClick={() => setEditing(true)}>编辑</button>
          </>
        }
      >
        <input class='input-base' {...field.input} />
        <button onClick={save}>保存</button>
      </Show>
    </div>
  );
};
```

如果数据放在列表里，也可以用新对象替换那一个元素，只有这一行会重建：

```tsx
const rename = (book: Book, name: string) => setBooks(books().map((b) => (b === book ? { ...b, name } : b)));
```

频繁变化的字段（选中、进度）可以在元素里直接放 signal：

```tsx
const newTask = (name: string) => {
  const [progress, setProgress] = createSignal(0);
  return { name, progress, setProgress };
};
const tasks = [newTask('a.zip'), newTask('b.zip')];
const Tasks = () => <For each={tasks}>{(t) => <p>{() => `${t.name}: ${t.progress()}%`}</p>}</For>;

tasks[0].setProgress(50); // 只更新这一处文字
```

## 查询、分页与加载

```tsx
import { createEffect, createField, createMemo, createSignal, For } from 'lupine.web';
import { Paging } from 'lupine.native.components';

const pageSize = 20;

const Users = (props: { users: () => { id: number; name: string }[] }) => {
  const query = createField('');
  const [page, setPage] = createSignal(0);
  const found = createMemo(() => props.users().filter((u) => u.name.includes(query())));
  const shown = createMemo(() => found().slice(page() * pageSize, (page() + 1) * pageSize));
  createEffect(() => {
    query();
    setPage(0); // 条件变了，回到第一页
  });
  return (
    <div>
      <input class='input-base' {...query.input} />
      <For each={shown} fallback={<p>没有找到</p>}>
        {(u) => <p>{u.name}</p>}
      </For>
      <Paging page={() => page() + 1} pages={() => Math.max(1, Math.ceil(found().length / pageSize))} onChange={(p) => setPage(p - 1)} />
    </div>
  );
};
```

原生应用的长列表见 [原生：列表](../native/lists)。
