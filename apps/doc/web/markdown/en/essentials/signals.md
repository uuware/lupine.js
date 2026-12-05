---
title: Signals
---

# Signals

State is a **signal**: a value that remembers who has read it. When it changes, only the texts, properties and list rows that read it are updated. A component function runs **once**; there is no virtual DOM and no re-rendering of components.

On the web:

```tsx
import { createSignal } from 'lupine.web';

const Counter = () => {
  const [count, setCount] = createSignal(0);
  return (
    <div>
      <p>Clicks: {count}</p>
      <button onClick={() => setCount(count() + 1)}>Add one</button>
    </div>
  );
};
```

In an app:

```tsx
import { Button, createSignal, Text, View } from 'lupine.native.core';

const Counter = () => {
  const [count, setCount] = createSignal(0);
  return (
    <View style={{ padding: 16, gap: 8 }}>
      <Text>{() => `Clicks: ${count()}`}</Text>
      <Button title='Add one' onPress={() => setCount(count() + 1)} />
    </View>
  );
};
```

The signals are those of `lupine.core`, the same code on both. Import them from `lupine.web` on the web and from `lupine.native.core` in apps.

## createSignal

- `count()` reads; `setCount(1)` or `setCount((c) => c + 1)` writes.
- A write is visible to reads **at once**; the screen is updated in the next microtask, so several writes are one update. `flush()` updates it now.
- Nothing happens if the value is the same (`Object.is`). Objects and arrays have to be new ones: `setList([...list(), item])`.
- To store a function, write `setFn(() => fn)`, because a function is taken as an updater.
- It can be called anywhere: in a component, at the top of a module, in an event handler. A signal at the top of a module is global state.

```tsx
// always notify: the value is changed in place
const [cells, setCells] = createSignal(new Uint8Array(81), { equals: false });

// your own idea of "equal"
const [point, setPoint] = createSignal({ x: 0, y: 0 }, { equals: (a, b) => a.x === b.x && a.y === b.y });
```

## Pass a function, not its value

There is no compiler. A place in JSX follows its signals only if you give it a **function**. `{count()}` is read once, when it is created, and never changes.

```tsx
const Examples = () => (
  <div>
    <p>{count}</p> {/* follows */}
    <p>{() => count() * 2}</p> {/* follows */}
    <p>{count()}</p> {/* read once */}
    <p class={() => (on() ? 'active' : '')}>...</p>
    <button disabled={() => count() > 9}>...</button>
    {() => (user() ? <b>{user()!.name}</b> : <i>signed out</i>)}
  </div>
);
```

The same in apps, for props and for single style values:

```tsx
<Text style={{ color: () => (on() ? 'red' : 'gray'), fontSize: 16 }}>{count}</Text>
<TextInput value={name} onChangeText={setName} editable={() => !busy()} />
```

For the same reason, `if (count() > 3) return ...` at the top of a component decides only once. Use `{() => ...}` or [`Show`](rendering).

Props of your own components work alike: pass a function (`title={() => name()}`) if it may change, and let the child put that function into its JSX.

## createMemo

A cached derived value: computed on the first read, and again only after something it read has changed.

```tsx
import { createMemo, createSignal } from 'lupine.web';

const [items, setItems] = createSignal([{ price: 3, count: 2 }]);
const total = createMemo(() => items().reduce((sum, i) => sum + i.price * i.count, 0));

const Total = () => <p>Total: {total}</p>;
```

Cheap ones don't need it; a plain function is enough: `const double = () => count() * 2`.

## createEffect

Runs after the screen is updated, and again after any signal it read has changed. It keeps the outside world in step: timers, storage, canvases, other libraries. It doesn't run while a page is rendered on the server.

```tsx
import { createEffect, createSignal, onCleanup, untrack } from 'lupine.web';

const Clock = (props: { running: () => boolean }) => {
  const [seconds, setSeconds] = createSignal(0);
  createEffect(() => {
    if (!props.running()) return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    onCleanup(() => clearInterval(timer)); // before it runs again, and when the component is removed
  });
  createEffect(() => {
    if (seconds() === 10) console.log('running:', untrack(props.running)); // read, but don't follow
  });
  return <p>{seconds}</p>;
};
```

What a memo or a function can compute shouldn't be written into another signal by an effect.

## onMount and onCleanup

- `onMount(fn)`: runs once, when the component is on the screen. Load data, measure, listen to global events here. It doesn't run on the server.
- `onCleanup(fn)`: runs when the component is removed (inside an effect: before it runs again).

```tsx
import { createSignal, onCleanup, onMount } from 'lupine.web';

const WindowWidth = () => {
  const [width, setWidth] = createSignal(0);
  onMount(() => {
    const update = () => setWidth(window.innerWidth);
    update();
    window.addEventListener('resize', update);
    onCleanup(() => window.removeEventListener('resize', update));
  });
  return <p>{() => `${width()} px`}</p>;
};
```

Apps have no `window`; the size of the window is a signal already:

```tsx
import { Text, windowInfo } from 'lupine.native.core';

const WindowWidth = () => <Text>{() => `${windowInfo().width} px`}</Text>;
```

## Async components and scope

`createEffect`, `createMemo`, `onMount` and `onCleanup` belong to the component that calls them and are disposed with it. In an async component, call them **before the first `await`**: after it they don't know whom they belong to.

When a request comes back, the component may be gone:

```tsx
const Name = (props: { id: number }) => {
  const [name, setName] = createSignal('…');
  let gone = false;
  onCleanup(() => (gone = true));
  onMount(async () => {
    const value = await loadName(props.id);
    if (!gone) setName(value);
  });
  return <b>{name}</b>;
};
```

For code that manages its own life (effects outside of components): `createRoot((dispose) => { ... })` makes a scope; `dispose()` ends everything in it.

## Global state

No context, no store library: a module that exports signals and the functions that change them.

```ts
// cart.ts
import { createMemo, createSignal } from 'lupine.web'; // or 'lupine.native.core'

export interface Item {
  id: number;
  name: string;
  price: number;
}
const [items, setItems] = createSignal<Item[]>([]);
export const cart = items;
export const total = createMemo(() => items().reduce((sum, i) => sum + i.price, 0));
export const addToCart = (item: Item) => void setItems([...items(), item]);
export const removeFromCart = (id: number) => void setItems(items().filter((i) => i.id !== id));
```

> When pages are rendered on the server (lupine.web pages, and the web version of an app on its site), a signal at the top of a module is shared by **all users** of that server. Keep the data of one user in components, or write it in `onMount`, which runs only in the browser.

## In short

| What you want | How |
| --- | --- |
| a text that changes | `{name}`, `{() => ...}` |
| a property that changes | `class={() => ...}`, `value={name}`, `style={{ color: () => ... }}` |
| a condition | `<Show when={on}>` or `{() => on() && <A />}` |
| a list | `<For each={items}>{(item) => ...}</For>` |
| a derived value | a function, or `createMemo` |
| once, when it is on the screen | `onMount` |
| when something changes | `createEffect` |
| when it is removed | `onCleanup` |
| read without following | `untrack(fn)` |
| update the screen now | `flush()` |
