---
title: Signal 响应式
---

# Signal 响应式

Lupine.js 的状态是 **signal**：一个值，加上“谁读过它”的记录。值改变时，只更新读过它的那几处文字、属性或列表行；组件函数**只运行一次**，没有虚拟 DOM，没有整个组件的重新渲染。

Web（`lupine.web`）和原生（`lupine.native.core`）用的是同一份 signal 代码，这一页的内容两边都适用。

## createSignal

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

- `count()` 读，`setCount(1)` 或 `setCount((c) => c + 1)` 写。
- 写入后**立即**能读到新值；页面在下一个微任务里一起更新，所以连续写几个 signal 只更新一次。需要马上更新时调用 `flush()`。
- 值没有变（`Object.is`）时什么也不会发生。对象和数组要换一个新的：`setList([...list(), item])`。
- 想保存一个函数时，用 `setFn(() => fn)`，因为函数会被当成更新器。
- 可以在任何地方调用：组件里、模块顶层、事件里。模块顶层的 signal 就是全局状态。

```tsx
// 总是通知：值可以原地修改
const [cells, setCells] = createSignal(new Uint8Array(81), { equals: false });

// 自定义“相等”
const [point, setPoint] = createSignal({ x: 0, y: 0 }, { equals: (a, b) => a.x === b.x && a.y === b.y });
```

> 服务器会同时服务很多用户，模块顶层的 signal 会被所有用户共用。用户自己的数据放在组件里，或只在 `onMount` 里写入。

## 没有编译器：传函数，不要传值

JSX 里放的是**函数**，这个位置才会跟着更新。`{count()}` 在创建时读一次，以后不再变。

```tsx
const Examples = () => (
  <div>
    <p>{count}</p> {/* 跟随 */}
    <p>{() => count() * 2}</p> {/* 跟随 */}
    <p>{count()}</p> {/* 只读一次 */}
    <p class={() => (on() ? 'active' : '')}>...</p>
    <p style={() => ({ color: on() ? 'red' : 'gray' })}>...</p>
    <button disabled={() => count() > 9}>...</button>
    {() => (user() ? <b>{user()!.name}</b> : <i>未登录</i>)}
  </div>
);
```

同样的道理，函数组件的顶层不要用 `if (count() > 3) return ...` 决定显示什么——它只判断一次。用 `{() => ...}` 或 [`Show`](rendering)。

传给子组件的 props 也一样：要会变的就传函数 `title={() => name()}`，子组件里照样把函数放进 JSX。

## createMemo

缓存的派生值：第一次读时计算，之后只有它读过的 signal 变了才重新计算。

```tsx
import { createMemo, createSignal } from 'lupine.web';

const [items, setItems] = createSignal([{ price: 3, count: 2 }]);
const total = createMemo(() => items().reduce((sum, i) => sum + i.price * i.count, 0));

const Total = () => <p>合计：{total}</p>;
```

便宜的计算不需要 memo，写成普通函数就行：`const double = () => count() * 2`。

## createEffect

页面更新之后运行，它读过的任何 signal 变化后再运行。用于和外面的世界同步：定时器、`localStorage`、画布、第三方库。SSR 时不运行。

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
    if (seconds() === 10) console.log('running:', untrack(props.running)); // untrack：读，但不跟随
  });
  return <p>{seconds}</p>;
};
```

能用 `createMemo` 或函数算出来的，不要用 effect 写到另一个 signal。

## onMount 与 onCleanup

- `onMount(fn)`：组件进入页面后在浏览器里运行一次。加载数据、读取元素尺寸、绑定全局事件都放这里。SSR 时不运行。
- `onCleanup(fn)`：组件被移除时运行（在 effect 里则是再次运行前）。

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

## 异步组件与作用域

`createEffect`、`createMemo`、`onMount`、`onCleanup` 属于调用它们的组件，组件移除时自动清理。异步组件里要在**第一个 `await` 之前**调用；`await` 之后它们不知道自己属于谁。

不确定什么时候回来的请求，回来后组件可能已经不在了：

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

只用于自己管理生命周期的代码（页面之外的 effect）：`createRoot((dispose) => { ... })` 建一个作用域，调用 `dispose()` 时全部清理。

## 全局状态

不需要 context 或 store 库：一个模块导出 signal 和修改它的函数。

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

## 规则小结

| 想做的事 | 写法 |
| --- | --- |
| 会变的文字 | `{name}` `{() => ...}` |
| 会变的属性 | `class={() => ...}` `value={name}` |
| 条件 | `<Show when={on}>` 或 `{() => on() && <A />}` |
| 列表 | `<For each={items}>{(item) => ...}</For>` |
| 派生值 | 函数，或 `createMemo` |
| 进入页面后做一次 | `onMount` |
| 变化时做 | `createEffect` |
| 移除时做 | `onCleanup` |
| 读但不跟随 | `untrack(fn)` |
| 元素 | `ref={(el) => ...}` |
