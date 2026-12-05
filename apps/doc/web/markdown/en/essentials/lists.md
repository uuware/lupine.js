---
title: Lists
---

# Lists

`For` makes a row for each item and calls the row function once per item. It is the same on the web and in apps.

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
    <button onClick={sort}>Sort</button>
    <For each={books} fallback={<p>No books</p>}>
      {(book) => (
        <div class='row-box'>
          <span>{book.name}</span>
          <button onClick={() => remove(book)}>Remove</button>
        </div>
      )}
    </For>
  </div>
);
```

In an app:

```tsx
import { For, ScrollView, Text, View } from 'lupine.native.core';

const BookList = () => (
  <ScrollView style={{ flex: 1 }}>
    <For each={books} fallback={<Text>No books</Text>}>
      {(book) => (
        <View style={{ flexDirection: 'row', padding: 12 }} onPress={() => remove(book)}>
          <Text style={{ flex: 1 }}>{book.name}</Text>
        </View>
      )}
    </For>
  </ScrollView>
);
```

| Prop | Meaning |
| --- | --- |
| `each` | the items: an array, or a function (a signal) that returns one |
| `children` | `(item, index) => row`; `index` is a function |
| `fallback` | shown when there are no items |

## Rows are kept by identity

When the list changes, the rows of objects that are still there are kept and moved; only new ones are created and missing ones removed. No trees are compared, so what a change costs doesn't depend on the length of the list, and focus and typed text in the kept rows survive.

> If each change makes new objects (`each={() => books().map((b) => ({ ...b }))}`), every row is recreated. Derive lists with `filter`, `slice` or a sorted copy: they keep the objects.

## Changing one row

If the data lives in the list, replace that one item by a new object; only its row is recreated:

```tsx
const rename = (book: Book, name: string) => setBooks(books().map((b) => (b === book ? { ...b, name } : b)));
```

Fields that change often (selected, progress) can be signals inside the items; then only that place is updated and the row stays:

```tsx
const newTask = (name: string) => {
  const [progress, setProgress] = createSignal(0);
  return { name, progress, setProgress };
};
const tasks = [newTask('a.zip'), newTask('b.zip')];
const Tasks = () => <For each={tasks}>{(t) => <p>{() => `${t.name}: ${t.progress()}%`}</p>}</For>;

tasks[0].setProgress(50); // updates this one text
```

A row with its own state (editing or not) is a component with signals of its own:

```tsx
import { createSignal, Show } from 'lupine.web';

const EditableRow = (props: { book: Book; onSave: (name: string) => void }) => {
  const [editing, setEditing] = createSignal(false);
  const [name, setName] = createSignal(props.book.name);
  return (
    <div class='row-box'>
      <Show when={editing} fallback={<span onClick={() => setEditing(true)}>{name}</span>}>
        <input value={name} onInput={(e: any) => setName(e.target.value)} />
        <button onClick={() => (setEditing(false), props.onSave(name()))}>Save</button>
      </Show>
    </div>
  );
};
```

## Searching and paging

Derive what is shown with memos; the rows of the items that stay are kept:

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
      <input value={query} onInput={(e: any) => (setQuery(e.target.value), setPage(0))} placeholder='Search' />
      <For each={shown} fallback={<p>Nothing found</p>}>
        {(u) => <p>{u.name}</p>}
      </For>
      <Paging page={() => page() + 1} pages={() => Math.max(1, Math.ceil(found().length / pageSize))} onChange={(p) => setPage(p - 1)} />
    </div>
  );
};
```

`Paging` comes from `lupine.native.components`, whose components also work in web pages.

## Long lists in apps

`For` creates a row for every item. For thousands of rows, use a list that creates only the visible ones:

| Component | Package | For |
| --- | --- | --- |
| `List` | `lupine.native.core` | rows of one height (`itemHeight`) |
| `VirtualList` | `lupine.native.components` | rows of any height, measured; sticky rows, `onEnd` |
| `InfiniteList` | `lupine.native.components` | loads page after page (`load(page)`, `pageSize`), pull to refresh |
| `SectionList` | `lupine.native.components` | groups with headers |

```tsx
import { List, Text } from 'lupine.native.core';

const Contacts = (props: { contacts: () => { id: number; name: string }[] }) => (
  <List items={props.contacts} itemHeight={48} style={{ flex: 1 }} empty={<Text>No contacts</Text>}>
    {(c) => <Text style={{ padding: 12 }}>{c.name}</Text>}
  </List>
);
```

See [Native: lists](../native/lists) and [Native components: data](../native-components/data).
