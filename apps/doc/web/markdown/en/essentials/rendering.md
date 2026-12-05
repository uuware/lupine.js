---
title: Components and rendering
---

# Components and rendering

A component is a function that returns JSX. It runs once and may be `async`. JSX describes what is created; the functions in it are the places that are updated (see [Signals](signals)).

```tsx
import { VNode } from 'lupine.web';

const Card = (props: { title: string | (() => string); children?: VNode }) => (
  <section class='card'>
    <h3>{props.title}</h3>
    {props.children}
  </section>
);

const Page = () => (
  <Card title='Hello'>
    <p>Content</p>
  </Card>
);
```

## What goes into braces

| Value | Shown |
| --- | --- |
| string, number | escaped text |
| `null` `undefined` `false` | nothing |
| JSX, array | nodes |
| function | its result; it follows the signals it reads |
| `rawHtml(text)` | HTML as it is |

```tsx
import { createSignal, rawHtml } from 'lupine.web';

const Article = (props: { html: string }) => {
  const [text, setText] = createSignal('<b>');
  return (
    <div>
      <p>{text}</p> {/* shows the three characters <b> */}
      <div>{rawHtml(props.html)}</div> {/* trusted content only */}
    </div>
  );
};
```

> Never use `rawHtml` for what users have typed.

An object that JSX didn't make is not shown: `{data}` with an object of a server's answer is an error ("Not an element"), so JSON can never become an element. Show data as text (`{data.name}`, `{JSON.stringify(data)}`); to make a node without JSX, use `createVNode(type, props)` of `lupine.core/render`.

## Attributes

- `class` and `className` both work; `htmlFor` becomes `for`.
- `style` is a string or an object; pass a function if it changes.
- Every attribute except `on...`, `ref`, `css` and `key` may be a function.
- Events are functions such as `onClick`, `onInput`, `onKeyDown`; they get the native event. Text in an `on...` attribute (`onclick="..."`) is never written, on the server or in the browser.

```tsx
const Box = () => {
  const [size, setSize] = createSignal(80);
  return (
    <div
      class={() => (size() > 120 ? 'box large' : 'box')}
      style={() => ({ width: `${size()}px`, height: `${size()}px` })}
      title={() => `${size()} px`}
      onClick={() => setSize(size() + 20)}
    ></div>
  );
};
```

## Conditions: Show

```tsx
import { createSignal, Show } from 'lupine.web';

const Panel = () => {
  const [open, setOpen] = createSignal(false);
  return (
    <div>
      <button onClick={() => setOpen(!open())}>Toggle</button>
      <Show when={open} fallback={<p>Closed</p>}>
        <p>Open</p>
      </Show>
    </div>
  );
};
```

`when` is a function. The content is switched only when it becomes true or false, so `when={() => count() > 0}` doesn't recreate it while the count changes. The content is created again each time it becomes true. `{() => (open() ? <A /> : <B />)}` is enough for simple cases, but it recreates its result whenever a signal it reads changes.

## Lists: For

```tsx
import { createSignal, For } from 'lupine.web';

const Todos = () => {
  const [todos, setTodos] = createSignal([{ text: 'Read' }, { text: 'Write' }]);
  return (
    <ul>
      <For each={todos} fallback={<li>Nothing here</li>}>
        {(todo, index) => (
          <li>
            {() => index() + 1}. {todo.text}
            <button onClick={() => setTodos(todos().filter((t) => t !== todo))}>×</button>
          </li>
        )}
      </For>
    </ul>
  );
};
```

The row function is called once per item. An item keeps its row **by identity** (the same object): moving, adding and removing don't recreate the others, so focus and typed text survive. `index` is a function. See [Lists](list) for more.

## Async content

A component may be `async`. The server waits for it before the HTML is sent, so search engines see its content; in the browser it appears when it is done.

```tsx
import { PageProps } from 'lupine.web';

const NewsPage = async (props: PageProps) => {
  const { json } = await props.renderPageFunctions.fetchData(`/api/news/${props.urlParameters['id']}`);
  return <h1>{json.title}</h1>;
};
```

A function may return a promise as well; the old content stays until it is there, and the latest one wins:

```tsx
const User = () => {
  const [id, setId] = createSignal(1);
  const view = async (id: number) => <p>{(await loadUser(id)).name}</p>;
  return (
    <div>
      <button onClick={() => setId(id() + 1)}>Next</button>
      {() => view(id())}
    </div>
  );
};
```

To show that something is being loaded, use signals and `onMount`:

```tsx
const List = () => {
  const [rows, setRows] = createSignal<{ name: string }[] | null>(null);
  onMount(async () => void setRows(await loadList()));
  return (
    <Show when={() => rows() !== null} fallback={<p>Loading…</p>}>
      <For each={() => rows()!}>{(row) => <p>{row.name}</p>}</For>
    </Show>
  );
};
```

## Elements: ref

When you need the element itself (focus, measuring, canvases, third party libraries), give it `ref={(el) => ...}`. It is called when the element is in the page, before `onMount`. A `ref` belongs on an element; on your own component it is just a prop.

```tsx
import { onMount } from 'lupine.web';

const Search = () => {
  let input: HTMLInputElement;
  onMount(() => input.focus());
  return <input ref={(el) => (input = el)} placeholder='Search' />;
};
```

Content follows from signals. Don't read the DOM right after writing a signal (the page is updated in a microtask): derive from state instead.

## Mounting by hand

`mountInnerComponent` puts a component into any element; what was there is cleaned up:

```tsx
import { mountInnerComponent } from 'lupine.web';

await mountInnerComponent('#widget', <p>Hello</p>);
```
