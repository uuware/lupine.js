---
title: Lists
---

# Lists

## Rows are kept by identity

`For` makes a row for each item and calls the row function once. When the list changes, the rows of objects that are still there are kept and moved; only new ones are created and missing ones removed. No trees are compared, so what one change costs doesn't depend on the length of the list.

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
    <For each={books}>{(book) => <BookRow book={book} onRemove={() => remove(book)} />}</For>
  </div>
);
const BookRow = (props: { book: Book; onRemove: () => void }) => (
  <div class='row-box'>
    <span>{props.book.name}</span>
    <button onClick={props.onRemove}>Remove</button>
  </div>
);
```

> If each change makes new objects (`each={() => books().map((b) => ({ ...b }))}`), every row is recreated. Derive lists with `filter`, `slice` or a sorted copy: they keep the objects.

## Changing one row

If what changes in a row is a signal, only that place is updated:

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
            <button onClick={() => setEditing(true)}>Edit</button>
          </>
        }
      >
        <input class='input-base' {...field.input} />
        <button onClick={save}>Save</button>
      </Show>
    </div>
  );
};
```

If the data lives in the list, replace that one item by a new object; only its row is recreated:

```tsx
const rename = (book: Book, name: string) => setBooks(books().map((b) => (b === book ? { ...b, name } : b)));
```

Fields that change often (selected, progress) can be signals inside the items:

```tsx
const newTask = (name: string) => {
  const [progress, setProgress] = createSignal(0);
  return { name, progress, setProgress };
};
const tasks = [newTask('a.zip'), newTask('b.zip')];
const Tasks = () => <For each={tasks}>{(t) => <p>{() => `${t.name}: ${t.progress()}%`}</p>}</For>;

tasks[0].setProgress(50); // updates this one text
```

## Searching, paging, loading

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
    setPage(0); // another search starts with its first page
  });
  return (
    <div>
      <input class='input-base' {...query.input} />
      <For each={shown} fallback={<p>Nothing found</p>}>
        {(u) => <p>{u.name}</p>}
      </For>
      <Paging page={() => page() + 1} pages={() => Math.max(1, Math.ceil(found().length / pageSize))} onChange={(p) => setPage(p - 1)} />
    </div>
  );
};
```

For long lists in native apps see [Native: lists](../native/lists).
