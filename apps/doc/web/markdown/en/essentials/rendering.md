---
title: Components and rendering
---

# Components and rendering

A component is a function that returns JSX. It runs once and may be `async`. JSX describes what is created; the functions in it are the places that are updated (see [Signals](signals)). The renderer is that of `lupine.core`: on the web it makes DOM elements, in apps the controls of the platform.

On the web, components use HTML elements:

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

In apps, the primitives of `lupine.native.core`:

```tsx
import { Child, Text, View } from 'lupine.native.core';

const Card = (props: { title: string | (() => string); children?: Child }) => (
  <View style={{ padding: 12, gap: 8, borderRadius: 8, borderWidth: 1, borderColor: '#d1d1d6' }}>
    <Text style={{ fontSize: 17, fontWeight: '600' }}>{props.title}</Text>
    {props.children}
  </View>
);
```

There is no DOM in an app: no `<div>`, no `document`, no `window`.

## What goes into braces

| Value | Shown |
| --- | --- |
| string, number | text (escaped on the web) |
| `null` `undefined` `false` | nothing |
| JSX, array | nodes |
| function | its result; it follows the signals it reads |
| promise | its result, when it is there |
| `rawHtml(text)` (web) | HTML as it is |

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

An object that JSX didn't make is not shown: `{data}` with an object from a server's answer is an error ("Not an element"), so JSON can never become an element. Show data as text (`{data.name}`, `{JSON.stringify(data)}`); to make a node without JSX, use `createVNode(type, props)` of `lupine.core/render`.

In apps, text goes into `<Text>`; a `<Text>` inside another one gives a part its own color, size or weight.

## Properties and events

| | Web (`lupine.web`) | Apps (`lupine.native.core`) |
| --- | --- | --- |
| elements | HTML: `div`, `p`, `input` ... | `View`, `Text`, `TextInput`, `Image`, `ScrollView` ... |
| styles | `css={...}`, `class`, `style` (string or object) | `style={{ ... }}`: an object, or an array of them |
| events | `onClick`, `onInput`, `onKeyDown` ... with the DOM event | `onPress`, `onLongPress`, `onChangeText`, `onTouch` ... |
| changing values | any attribute may be a function | any prop of type `MaybeSignal` and each style value may be a function |
| tests | `id`, selectors | `testID` |

On the web, `class` and `className` both work and `htmlFor` becomes `for`. Every attribute except `on...`, `ref`, `css` and `key` may be a function. Text in an `on...` attribute (`onclick="..."`) is never written.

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

The same in an app:

```tsx
import { createSignal, View } from 'lupine.native.core';

const Box = () => {
  const [size, setSize] = createSignal(80);
  return <View style={{ width: size, height: size, backgroundColor: '#1677ff' }} onPress={() => setSize(size() + 20)} />;
};
```

Styles are described in [Styles](styles).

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

`when` is a function. The content is switched only when it becomes true or false, so `when={() => count() > 0}` doesn't recreate it while the count changes. The content is created again each time it becomes true. `{() => (open() ? <A /> : <B />)}` is enough for simple cases, but it recreates its result whenever a signal it reads changes. `Show` is the same in apps (`import { Show } from 'lupine.native.core'`).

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

The row function is called once per item. An item keeps its row **by identity** (the same object). `index` is a function. See [Lists](lists).

## Async content

A component may be `async`. When the server renders a page, it waits for it before the HTML is sent, so search engines see its content; on the screen it appears when it is done.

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

To show that something is loading, use signals and `onMount`:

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

## ref

When you need the element itself, give it `ref={(el) => ...}`. It is called when the element is on the screen, before `onMount`. A `ref` belongs on an element; on your own component it is just a prop.

On the web you get the DOM element (focus, measuring, canvases, other libraries):

```tsx
import { onMount } from 'lupine.web';

const Search = () => {
  let input: HTMLInputElement;
  onMount(() => input.focus());
  return <input ref={(el) => (input = el)} placeholder='Search' />;
};
```

In apps you get a `Handle` with `focus()`, `blur()`, `scrollTo({ x, y, animated })`, `measure()` and `command(name, value)`:

```tsx
import { Handle, onMount, TextInput } from 'lupine.native.core';

const Search = () => {
  let input: Handle;
  onMount(() => input.focus());
  return <TextInput ref={(h) => (input = h)} placeholder='Search' />;
};
```

Content follows from signals. Don't read the screen right after writing a signal (it is updated in a microtask): derive from state instead.

## Starting

A web site starts with `bindRouter` of `lupine.web` (see [Routing](../lupine.web/routing)); `mountInnerComponent` puts a component into any element:

```tsx
import { mountInnerComponent } from 'lupine.web';

await mountInnerComponent('#widget', <p>Hello</p>);
```

An app starts with `runApp`:

```tsx
import { runApp } from 'lupine.native.core/native';
import { App } from './app';

runApp(App);
```
