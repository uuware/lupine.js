---
title: Signal
---

# Signal

状态就是 **signal**：一个值，并且记得谁读过它。值改变时，只更新读过它的那几处文字、属性和列表行。组件函数**只运行一次**；没有虚拟 DOM，也没有组件的重新渲染。

网页：

```tsx
import { createSignal } from 'lupine.web';

const Counter = () => {
  const [count, setCount] = createSignal(0);
  return (
    <div>
      <p>点击次数：{count}</p>
      <button onClick={() => setCount(count() + 1)}>加一</button>
    </div>
  );
};
```

应用：

```tsx
import { Button, createSignal, Text, View } from 'lupine.native.core';

const Counter = () => {
  const [count, setCount] = createSignal(0);
  return (
    <View style={{ padding: 16, gap: 8 }}>
      <Text>{() => `点击次数：${count()}`}</Text>
      <Button title='加一' onPress={() => setCount(count() + 1)} />
    </View>
  );
};
```

两边用的都是 `lupine.core` 的 signal，同一份代码。网页从 `lupine.web` 导入，应用从 `lupine.native.core` 导入。

## createSignal

- `count()` 读，`setCount(1)` 或 `setCount((c) => c + 1)` 写。
- 写入后**马上**就能读到新值；界面在下一个微任务里更新，所以连续写几次只更新一次。`flush()` 立即更新。
- 值没有变（`Object.is`）时什么也不发生。对象和数组要换成新的：`setList([...list(), item])`。
- 要存一个函数时写 `setFn(() => fn)`，因为传入的函数会被当作更新函数。
- 在哪里都能调用：组件里、模块顶层、事件处理函数里。模块顶层的 signal 就是全局状态。

```tsx
// 每次写入都通知：值是原地修改的
const [cells, setCells] = createSignal(new Uint8Array(81), { equals: false });

// 自己定义什么叫“相等”
const [point, setPoint] = createSignal({ x: 0, y: 0 }, { equals: (a, b) => a.x === b.x && a.y === b.y });
```

## 传函数，不传值

没有编译器。JSX 里的某处只有拿到一个**函数**时才会跟着 signal 变化。`{count()}` 只在创建时读一次，之后不会再变。

```tsx
const Examples = () => (
  <div>
    <p>{count}</p> {/* 跟着变 */}
    <p>{() => count() * 2}</p> {/* 跟着变 */}
    <p>{count()}</p> {/* 只读一次 */}
    <p class={() => (on() ? 'active' : '')}>...</p>
    <button disabled={() => count() > 9}>...</button>
    {() => (user() ? <b>{user()!.name}</b> : <i>未登录</i>)}
  </div>
);
```

应用里也一样，对属性和单个样式值都适用：

```tsx
<Text style={{ color: () => (on() ? 'red' : 'gray'), fontSize: 16 }}>{count}</Text>
<TextInput value={name} onChangeText={setName} editable={() => !busy()} />
```

同样的道理，组件开头的 `if (count() > 3) return ...` 只会判断一次。要用 `{() => ...}` 或 [`Show`](rendering)。

自己组件的 props 也一样：可能变化的就传函数（`title={() => name()}`），由子组件把这个函数放进它的 JSX。

## createMemo

带缓存的派生值：第一次读时计算，之后只有它读过的东西变了才重新计算。

```tsx
import { createMemo, createSignal } from 'lupine.web';

const [items, setItems] = createSignal([{ price: 3, count: 2 }]);
const total = createMemo(() => items().reduce((sum, i) => sum + i.price * i.count, 0));

const Total = () => <p>合计：{total}</p>;
```

计算量小的不需要它，普通函数就够了：`const double = () => count() * 2`。

## createEffect

在界面更新之后运行，之后它读过的任何 signal 变化时再运行。用来让外部世界保持同步：定时器、存储、canvas、其他库。服务器渲染页面时它不运行。

```tsx
import { createEffect, createSignal, onCleanup, untrack } from 'lupine.web';

const Clock = (props: { running: () => boolean }) => {
  const [seconds, setSeconds] = createSignal(0);
  createEffect(() => {
    if (!props.running()) return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    onCleanup(() => clearInterval(timer)); // 再次运行之前，以及组件移除时
  });
  createEffect(() => {
    if (seconds() === 10) console.log('running:', untrack(props.running)); // 读取，但不跟踪
  });
  return <p>{seconds}</p>;
};
```

能用 memo 或函数算出来的值，不要用 effect 写进另一个 signal。

## onMount 和 onCleanup

- `onMount(fn)`：组件显示出来后运行一次。在这里加载数据、测量尺寸、监听全局事件。服务器上不运行。
- `onCleanup(fn)`：组件移除时运行（在 effect 里：下一次运行之前）。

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

应用里没有 `window`；窗口尺寸本身就是一个 signal：

```tsx
import { Text, windowInfo } from 'lupine.native.core';

const WindowWidth = () => <Text>{() => `${windowInfo().width} px`}</Text>;
```

## 异步组件与作用域

`createEffect`、`createMemo`、`onMount` 和 `onCleanup` 属于调用它们的组件，随组件一起销毁。在异步组件里，要在**第一个 `await` 之前**调用它们：`await` 之后它们就不知道自己属于谁了。

请求返回时，组件可能已经不在了：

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

自己管理生命周期的代码（组件之外的 effect）：`createRoot((dispose) => { ... })` 创建一个作用域，`dispose()` 结束其中的一切。

## 全局状态

不需要 context，也不需要状态管理库：一个模块导出 signal 和修改它们的函数即可。

```ts
// cart.ts
import { createMemo, createSignal } from 'lupine.web'; // 或 'lupine.native.core'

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

> 页面在服务器上渲染时（lupine.web 的页面，以及网站上应用的网页版），模块顶层的 signal 由这台服务器的**所有用户**共享。某个用户自己的数据放在组件里，或者在只在浏览器里运行的 `onMount` 中写入。

## 速查

| 想要 | 做法 |
| --- | --- |
| 会变的文字 | `{name}`、`{() => ...}` |
| 会变的属性 | `class={() => ...}`、`value={name}`、`style={{ color: () => ... }}` |
| 条件 | `<Show when={on}>` 或 `{() => on() && <A />}` |
| 列表 | `<For each={items}>{(item) => ...}</For>` |
| 派生值 | 普通函数，或 `createMemo` |
| 显示出来时运行一次 | `onMount` |
| 某个值变化时 | `createEffect` |
| 移除时 | `onCleanup` |
| 读取但不跟踪 | `untrack(fn)` |
| 立即更新界面 | `flush()` |
