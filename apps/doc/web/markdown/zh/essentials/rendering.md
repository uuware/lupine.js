---
title: 组件与渲染
---

# 组件与渲染

组件就是返回 JSX 的函数。它只运行一次，可以是 `async` 的。JSX 描述要创建什么；其中的函数就是会更新的地方（见 [Signal](signals)）。渲染器来自 `lupine.core`：在网页上创建 DOM 元素，在应用里创建平台的控件。

网页上，组件使用 HTML 元素：

```tsx
import { VNode } from 'lupine.web';

const Card = (props: { title: string | (() => string); children?: VNode }) => (
  <section class='card'>
    <h3>{props.title}</h3>
    {props.children}
  </section>
);

const Page = () => (
  <Card title='你好'>
    <p>内容</p>
  </Card>
);
```

应用里使用 `lupine.native.core` 的基础组件：

```tsx
import { Child, Text, View } from 'lupine.native.core';

const Card = (props: { title: string | (() => string); children?: Child }) => (
  <View style={{ padding: 12, gap: 8, borderRadius: 8, borderWidth: 1, borderColor: '#d1d1d6' }}>
    <Text style={{ fontSize: 17, fontWeight: '600' }}>{props.title}</Text>
    {props.children}
  </View>
);
```

应用里没有 DOM：没有 `<div>`，没有 `document`，没有 `window`。

## 花括号里能放什么

| 值 | 显示为 |
| --- | --- |
| 字符串、数字 | 文字（网页上会转义） |
| `null` `undefined` `false` | 什么都不显示 |
| JSX、数组 | 节点 |
| 函数 | 它的返回值；跟着它读过的 signal 变化 |
| Promise | 结果到了之后显示结果 |
| `rawHtml(text)`（网页） | 原样的 HTML |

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

> 用户输入的内容绝不要交给 `rawHtml`。

不是 JSX 创建的对象不会显示：把服务器返回的对象直接写成 `{data}` 会报错（“Not an element”），所以 JSON 永远不会变成元素。数据要作为文字显示（`{data.name}`、`{JSON.stringify(data)}`）；不用 JSX 创建节点时，用 `lupine.core/render` 的 `createVNode(type, props)`。

应用里文字要放进 `<Text>`；`<Text>` 里再套一个 `<Text>`，可以让其中一段有自己的颜色、字号或粗细。

## 属性和事件

| | 网页（`lupine.web`） | 应用（`lupine.native.core`） |
| --- | --- | --- |
| 元素 | HTML：`div`、`p`、`input` … | `View`、`Text`、`TextInput`、`Image`、`ScrollView` … |
| 样式 | `css={...}`、`class`、`style`（字符串或对象） | `style={{ ... }}`：一个对象，或对象数组 |
| 事件 | `onClick`、`onInput`、`onKeyDown` …，参数是 DOM 事件 | `onPress`、`onLongPress`、`onChangeText`、`onTouch` … |
| 会变的值 | 任何属性都可以是函数 | 类型为 `MaybeSignal` 的 prop 和每个样式值都可以是函数 |
| 测试 | `id`、选择器 | `testID` |

网页上 `class` 和 `className` 都可以用，`htmlFor` 会变成 `for`。除了 `on...`、`ref`、`css` 和 `key`，每个属性都可以是函数。写成文字的 `on...` 属性（`onclick="..."`）永远不会输出。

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

应用里同样的功能：

```tsx
import { createSignal, View } from 'lupine.native.core';

const Box = () => {
  const [size, setSize] = createSignal(80);
  return <View style={{ width: size, height: size, backgroundColor: '#1677ff' }} onPress={() => setSize(size() + 20)} />;
};
```

样式的写法见[样式](styles)。

## 条件：Show

```tsx
import { createSignal, Show } from 'lupine.web';

const Panel = () => {
  const [open, setOpen] = createSignal(false);
  return (
    <div>
      <button onClick={() => setOpen(!open())}>切换</button>
      <Show when={open} fallback={<p>已关闭</p>}>
        <p>已打开</p>
      </Show>
    </div>
  );
};
```

`when` 是一个函数。内容只在它由真变假或由假变真时切换，所以 `when={() => count() > 0}` 不会因为数字变化而重建内容。每次变为真时，内容都会重新创建。简单情况用 `{() => (open() ? <A /> : <B />)}` 就够了，但它读到的任何 signal 变化时都会重建结果。应用里的 `Show` 完全一样（`import { Show } from 'lupine.native.core'`）。

## 列表：For

```tsx
import { createSignal, For } from 'lupine.web';

const Todos = () => {
  const [todos, setTodos] = createSignal([{ text: '读书' }, { text: '写作' }]);
  return (
    <ul>
      <For each={todos} fallback={<li>什么都没有</li>}>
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

每一项只调用一次行函数。每一项**按身份**（同一个对象）保留自己的行。`index` 是一个函数。见[列表](lists)。

## 异步内容

组件可以是 `async` 的。服务器渲染页面时会等它完成再发送 HTML，所以搜索引擎能看到内容；在屏幕上，它完成后才出现。

```tsx
import { PageProps } from 'lupine.web';

const NewsPage = async (props: PageProps) => {
  const { json } = await props.renderPageFunctions.fetchData(`/api/news/${props.urlParameters['id']}`);
  return <h1>{json.title}</h1>;
};
```

函数也可以返回 Promise；结果到来之前保留旧内容，最后一次的结果胜出：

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

## ref

需要元素本身时，给它 `ref={(el) => ...}`。元素显示出来后、`onMount` 之前调用。`ref` 只对元素有效；写在自己的组件上，它只是一个普通的 prop。

网页上拿到的是 DOM 元素（聚焦、测量、canvas、第三方库）：

```tsx
import { onMount } from 'lupine.web';

const Search = () => {
  let input: HTMLInputElement;
  onMount(() => input.focus());
  return <input ref={(el) => (input = el)} placeholder='搜索' />;
};
```

应用里拿到的是一个 `Handle`，有 `focus()`、`blur()`、`scrollTo({ x, y, animated })`、`measure()` 和 `command(name, value)`：

```tsx
import { Handle, onMount, TextInput } from 'lupine.native.core';

const Search = () => {
  let input: Handle;
  onMount(() => input.focus());
  return <TextInput ref={(h) => (input = h)} placeholder='搜索' />;
};
```

内容由 signal 决定。不要在写完 signal 后马上去读界面（它在微任务里才更新）：从状态推导即可。

## 启动

网站用 `lupine.web` 的 `bindRouter` 启动（见[路由](../lupine.web/routing)）；`mountInnerComponent` 可以把组件放进任意元素：

```tsx
import { mountInnerComponent } from 'lupine.web';

await mountInnerComponent('#widget', <p>你好</p>);
```

应用用 `runApp` 启动：

```tsx
import { runApp } from 'lupine.native.core/native';
import { App } from './app';

runApp(App);
```
