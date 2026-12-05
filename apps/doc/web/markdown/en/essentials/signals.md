---
title: Signals
---

# Signals

State in Lupine.js is a **signal**: a value that remembers who has read it. When it changes, only the texts, attributes and list rows that read it are updated. A component function runs **once**; there is no virtual DOM and no re-rendering of components.

The web (`lupine.web`) and native apps (`lupine.native.core`) share the same signal code, so this page applies to both.

## createSignal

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

- `count()` reads; `setCount(1)` or `setCount((c) => c + 1)` writes.
- A write is visible to reads **at once**; the page is updated in the next microtask, so several writes are one update. `flush()` updates it now.
- Nothing happens if the value is the same (`Object.is`). Objects and arrays have to be new ones: `setList([...list(), item])`.
- To store a function, write `setFn(() => fn)`, because a function is taken as an updater.
- It can be called anywhere: in a component, at the top of a module, in an event handler. A signal at the top of a module is global state.

```tsx
// always notify: the value may be changed in place
const [cells, setCells] = createSignal(new Uint8Array(81), { equals: false });

// your own idea of "equal"
const [point, setPoint] = createSignal({ x: 0, y: 0 }, { equals: (a, b) => a.x === b.x && a.y === b.y });
```

> On a server, a signal at the top of a module is shared by all users. Keep the data of one user in components, or write it in `onMount` only.

## No compiler: pass a function, not its value

A place in JSX follows its signals if you give it a **function**. `{count()}` is read once, when it is created, and never changes.

```tsx
const Examples = () => (
  <div>
    <p>{count}</p> {/* follows */}
    <p>{() => count() * 2}</p> {/* follows */}
    <p>{count()}</p> {/* read once */}
    <p class={() => (on() ? 'active' : '')}>...</p>
    <p style={() => ({ color: on() ? 'red' : 'gray' })}>...</p>
    <button disabled={() => count() > 9}>...</button>
    {() => (user() ? <b>{user()!.name}</b> : <i>signed out</i>)}
  </div>
);
```

For the same reason, `if (count() > 3) return ...` at the top of a component decides only once. Use `{() => ...}` or [`Show`](rendering).

Props work alike: pass a function (`title={() => name()}`) if it may change, and let the child put that function into its JSX.

## createMemo

A cached derived value: computed on the first read, and again only after something it read has changed.

```tsx
import { createMemo, createSignal } from 'lupine.web';

const [items, setItems] = createSignal([{ price: 3, count: 2 }]);
const total = createMemo(() => items().reduce((sum, i) => sum + i.price * i.count, 0));

const Total = () => <p>Total: {total}</p>;
```

Cheap ones don't need it, a plain function is enough: `const double = () => count() * 2`.

## createEffect

Runs after the page is updated, and again after any signal it read has changed. It is for keeping the outside world in step: timers, `localStorage`, canvases, third party libraries. It doesn't run in SSR.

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

What can be computed by a memo or a function shouldn't be written to another signal by an effect.

## onMount and onCleanup

- `onMount(fn)`: runs once, in the browser, when the component is in the page. This is the place to load data, measure elements or listen to global events. It doesn't run in SSR.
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
import { createMemo, createSignal } from 'lupine.web';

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

## In short

| What you want | How |
| --- | --- |
| a text that changes | `{name}` `{() => ...}` |
| an attribute that changes | `class={() => ...}` `value={name}` |
| a condition | `<Show when={on}>` or `{() => on() && <A />}` |
| a list | `<For each={items}>{(item) => ...}</For>` |
| a derived value | a function, or `createMemo` |
| once, when it is in the page | `onMount` |
| when something changes | `createEffect` |
| when it is removed | `onCleanup` |
| read without following | `untrack(fn)` |
| an element | `ref={(el) => ...}` |
