---
title: 组件与渲染
---

# 组件与渲染

组件是返回 JSX 的函数，只运行一次，也可以是 `async` 函数。JSX 描述要创建什么；其中的函数就是会更新的位置（见 [Signal](signals)）。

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
    <p>内容</p>
  </Card>
);
```

## 什么可以放进花括号

| 值 | 显示 |
| --- | --- |
| 字符串、数字 | 转义后的文字 |
| `null` `undefined` `false` | 什么也没有 |
| JSX、数组 | 节点 |
| 函数 | 它的结果，并跟随它读过的 signal |
| `rawHtml(text)` | 不转义的 HTML |

```tsx
import { createSignal, rawHtml } from 'lupine.web';

const Article = (props: { html: string }) => {
  const [text, setText] = createSignal('<b>');
  return (
    <div>
      <p>{text}</p> {/* 显示 <b> 这三个字符 */}
      <div>{rawHtml(props.html)}</div> {/* 只用于可信的内容 */}
    </div>
  );
};
```

> 用户输入的内容永远不要用 `rawHtml`。

不是 JSX 生成的对象不会被渲染：把服务器返回的对象直接写成 `{data}` 会报错（"Not an element"），所以 JSON 永远变不成元素。数据请当文字显示（`{data.name}`、`{JSON.stringify(data)}`）；不用 JSX 创建节点时，用 `lupine.core/render` 的 `createVNode(type, props)`。

## 属性

- `class` 和 `className` 都可以；`htmlFor` 变成 `for`。
- `style` 可以是字符串或对象；会变时传函数。
- 除 `on...`、`ref`、`css`、`key` 外，任何属性都可以是函数。
- 事件是 `onClick`、`onInput`、`onKeyDown` 这样的函数，参数是原生事件。`on...` 属性里的文字（`onclick="..."`）在服务器和浏览器里都不会写出。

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

## 条件：Show

```tsx
import { createSignal, Show } from 'lupine.web';

const Panel = () => {
  const [open, setOpen] = createSignal(false);
  return (
    <div>
      <button onClick={() => setOpen(!open())}>开关</button>
      <Show when={open} fallback={<p>已关闭</p>}>
        <p>已打开</p>
      </Show>
    </div>
  );
};
```

`when` 是函数。只有“真 / 假”改变时才切换，所以 `when={() => count() > 0}` 在计数变化时不会重建内容。内容每次变为真时重新创建。简单的情况用 `{() => (open() ? <A /> : <B />)}` 就够了，但它读的 signal 每次变化都会重建。

## 列表：For

```tsx
import { createSignal, For } from 'lupine.web';

const Todos = () => {
  const [todos, setTodos] = createSignal([{ text: 'Read' }, { text: 'Write' }]);
  return (
    <ul>
      <For each={todos} fallback={<li>没有内容</li>}>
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

每个元素的行函数只调用一次；元素**按身份**（同一个对象）保留它的行，移动、增加、删除都不会重建其他行，焦点和输入内容不丢。`index` 是函数。更多见 [列表](list)。

## 异步内容

组件可以是 `async`。在服务器上会等它完成再输出 HTML，搜索引擎能看到内容；在浏览器里，它完成后才出现。

```tsx
import { PageProps } from 'lupine.web';

const NewsPage = async (props: PageProps) => {
  const { json } = await props.renderPageFunctions.fetchData(`/api/news/${props.urlParameters['id']}`);
  return <h1>{json.title}</h1>;
};
```

函数也可以返回 Promise，加载期间保留旧内容；后来的结果优先：

```tsx
const User = () => {
  const [id, setId] = createSignal(1);
  const view = async (id: number) => <p>{(await loadUser(id)).name}</p>;
  return (
    <div>
      <button onClick={() => setId(id() + 1)}>下一个</button>
      {() => view(id())}
    </div>
  );
};
```

要显示“加载中”，用 signal 和 `onMount`：

```tsx
const List = () => {
  const [rows, setRows] = createSignal<{ name: string }[] | null>(null);
  onMount(async () => void setRows(await loadList()));
  return (
    <Show when={() => rows() !== null} fallback={<p>加载中…</p>}>
      <For each={() => rows()!}>{(row) => <p>{row.name}</p>}</For>
    </Show>
  );
};
```

## 元素：ref

需要元素本身时（焦点、测量、画布、第三方库），给它 `ref={(el) => ...}`。元素进入页面后调用，早于 `onMount`。`ref` 只能放在元素上；放在自己的组件上只是一个普通 prop。

```tsx
import { onMount } from 'lupine.web';

const Search = () => {
  let input: HTMLInputElement;
  onMount(() => input.focus());
  return <input ref={(el) => (input = el)} placeholder='搜索' />;
};
```

内容由 signal 决定；不要在写 signal 之后去读 DOM（页面在微任务里才更新），从状态推导即可。

## 替换整个区域

在没有路由的页面里放进一个组件，用 `mountInnerComponent`；它会清理原来的内容：

```tsx
import { mountInnerComponent } from 'lupine.web';

await mountInnerComponent('#widget', <p>Hello</p>);
```
