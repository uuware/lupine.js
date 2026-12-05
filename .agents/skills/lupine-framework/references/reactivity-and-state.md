# Signals and state

The same signals on the web and in native apps. Import them from `lupine.web` (web) or `lupine.native.core` (native); both pass on `lupine.core`. Documentation: https://uuware.github.io/lupine.js/en/essentials/signals, https://uuware.github.io/lupine.js/en/essentials/list, https://uuware.github.io/lupine.js/en/essentials/forms.

## A component

```tsx
import { createEffect, createMemo, createSignal, CssProps, onCleanup } from 'lupine.web';

export const Score = () => {
  const [score, setScore] = createSignal(0);
  const label = createMemo(() => (score() > 9 ? 'high' : 'low'));

  createEffect(() => {
    // after the component is in the page, and whenever score changes
    const timer = setTimeout(() => setScore(0), 5000);
    onCleanup(() => clearTimeout(timer));
  });

  const css: CssProps = {
    '.&-score': { fontSize: '18px', fontWeight: 'bold' },
    '.&-score.high': { color: 'var(--primary-accent-color)' },
  };

  return (
    <div css={css}>
      <div class={() => `&-score ${label()}`}>Score: {score}</div>
      <button onClick={() => setScore((s) => s + 1)}>Add</button>
      <button disabled={() => score() === 0} onClick={() => setScore(0)}>Reset</button>
      {() => (score() > 20 ? <p>Well done</p> : null)}
    </div>
  );
};
```

- The function runs **once**. Only the places that read a signal are updated; focus, caret, scroll position and the state of children are kept.
- Pass a function: `{score}` and `{() => score() + 1}` are updated, `{score()}` is read once. The same for attributes, props and style values.
- A write is visible to reads at once; the page follows in the next microtask. `flush()` updates it now (tests, measuring).
- `untrack(fn)` reads without subscribing. `batch` isn't needed: writes of one event are one update.

## Lifecycle

| | |
| --- | --- |
| `createMemo(fn)` | a derived value, computed when its signals change |
| `createEffect(fn)` | runs after mounting and again when what it read changes; not on the server |
| `onMount(fn)` | once, when the component is shown; not on the server |
| `onCleanup(fn)` | when the component (or the effect) is removed |

In an **async component** call them before the first `await`; after it there is no owner.

## Global state

A signal at the top of a module is shared by everything that imports it:

```ts
import { createSignal } from 'lupine.web';

export const [cartCount, setCartCount] = createSignal(0);
```

On a web server such a module is shared by **all users**: nothing of one user goes there (load it in the browser, in `onMount`).

## Elements (web)

```tsx
import { onMount } from 'lupine.web';

const Search = () => {
  let input: HTMLInputElement;
  onMount(() => input.focus());
  return <input ref={(el) => (input = el)} />;
};
```

`ref` is called before `onMount`. Use it for focus, measuring, canvases and libraries; never `document.querySelector` to find your own elements (class names with `&` are generated). In native apps `ref` gives a handle with `focus()`, `measure()`, `scrollTo()`.

## Lists and conditions

```tsx
import { createSignal, For, onMount, Show } from 'lupine.web';
import { createField } from 'lupine.web';

const ItemsPage = () => {
  const query = createField('');
  const [items, setItems] = createSignal<Item[] | null>(null);
  const load = async () => setItems(await fetchItems(query()));
  onMount(() => void load());

  return (
    <div>
      <input {...query.input} />
      <button onClick={load}>Search</button>
      <Show when={() => items() !== null} fallback={<div>Loading...</div>}>
        <For each={() => items()!}>{(item) => <ItemRow item={item} />}</For>
      </Show>
    </div>
  );
};
```

- `For` keeps a row as long as its item (the same object) is in the array. Update with a new array that keeps the unchanged objects: `setItems(items().map((x) => (x.id === id ? { ...x, done: true } : x)))`.
- What changes inside a row is best a signal of its own, or that one object is replaced.
- Hundreds of rows on the web: page them; in native apps use `List` / `VirtualList`.

## Forms (web)

`createField(initial)` of `lupine.web` is a signal for a form element: `<input {...title.input} />`, `<input type='checkbox' {...on.check} />`, read `title()`, write `title.set('x')`. Native apps: `TextInput value={v} onChangeText={setV}` or `createForm` of `lupine.native.components`.
