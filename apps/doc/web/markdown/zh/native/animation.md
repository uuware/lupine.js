---
title: 动画
---

# 动画

## 最简单：transition

视图上的 `transition`（毫秒）让 `opacity`、`translateX`、`translateY`、`scale` 的变化变成动画，由平台执行：

```tsx
import { createSignal, View } from 'lupine.native.core';

const Panel = () => {
  const [open, setOpen] = createSignal(false);
  return <View transition={240} onPress={() => setOpen(!open())} style={{ height: 80, opacity: () => (open() ? 1 : 0.4), translateY: () => (open() ? 0 : 40) }} />;
};
```

## 循环：repeat

视图、文字、图片上的 `repeat` 让 `opacity`、`translateX`、`translateY`、`scale`、`scaleX`、`scaleY` 或 `rotate` 反复变化，只要它还在就一直动。iOS（Core Animation）、Android、鸿蒙和网页（Web Animations）由平台自己运行，每一帧都不经过 JavaScript（鸿蒙上带 `rest` 的除外）；其他平台用 JavaScript 运行。

```tsx
import { createSignal, View } from 'lupine.native.core';

const Loading = () => {
  const [busy, setBusy] = createSignal(true);
  return (
    <View onPress={() => setBusy(!busy())} style={{ flexDirection: 'row', gap: 12 }}>
      {/* 一直转 */}
      <View repeat={() => busy() && { prop: 'rotate', from: 0, to: 360, duration: 1200 }} style={{ width: 30, height: 30, backgroundColor: '#1677ff' }} />
      {/* 三个点依次放大缩小 */}
      {[0, 1, 2].map((i) => (
        <View repeat={{ prop: 'scale', from: 0.6, to: 1, duration: 400, alternate: true, easing: 'easeInOut', offset: -i * 150 }} style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: '#1677ff' }} />
      ))}
    </View>
  );
};
```

| | |
| --- | --- |
| `prop`、`from`、`to` | 位移的单位是点，`rotate` 的单位是度 |
| `duration` | 从 `from` 到 `to` 的毫秒数 |
| `alternate` | 用同样的时间回到 `from`，而不是从 `from` 重新开始 |
| `easing` | `linear`（默认）、`easeIn`、`easeOut`、`easeInOut` |
| `rest` | 每一轮开始前在 `from` 停留的毫秒数（比如一行文字先在开头停一下） |
| `offset` | 毫秒：开始时已经走到哪里（几个部分依次跟上） |

传一个数组可以同时改几个属性；`null` 或 `false` 结束。样式里不要再写同一个属性：运行时由它设置这个属性（iOS、Android 和网页会把位移、旋转加在样式的值上），结束后恢复样式里的值。

一直在动的东西，显示多久就花多久的 CPU。iOS 和鸿蒙几乎不占应用的 CPU。Android 每一步都要重画整个窗口，所以有无限装饰动画的页面会一直占用一部分 CPU（华为实测：十二张卡片上有三条移动的线，占一个核的 34 %）。装饰动画（半秒以上的 `transition` 和 `repeat`）在 Android 上每秒走 30 步；`decorationRate(20)` 改成 20 步（同一页 22 %），`decorationRate(15)` 改成 15 步（19 %）：

```tsx
import { decorationRate } from 'lupine.native.core';

decorationRate(20); // 只对 Android 有效
```

## createMotion

一个会动的 signal：数字、颜色、数字数组，或它们组成的对象。

```tsx
import { createMotion, Easing, View } from 'lupine.native.core';

const Box = () => {
  const x = createMotion(0);
  const look = createMotion({ color: '#1677ff', radius: 8 });
  return (
    <View
      onPress={() => {
        x.spring(x() ? 0 : 120, { damping: 10 });
        look.to({ color: '#e5383b', radius: 40 }, { duration: 400, easing: Easing.easeInOut });
      }}
      style={{ width: 80, height: 80, translateX: x, backgroundColor: () => look().color, borderRadius: () => look().radius }}
    />
  );
};
```

| | |
| --- | --- |
| `x.set(v)` | 立即 |
| `x.to(v, { duration, easing, delay, loop, alternate })` | 按时间 |
| `x.spring(v, { stiffness, damping, mass, velocity })` | 弹簧，保留当前速度 |
| `x.stop()` | |

## 跟随另一个 signal

```tsx
import { createSignal, createSpring, createTween, Text } from 'lupine.native.core';

const Score = () => {
  const [score, setScore] = createSignal(0);
  const shown = createTween(score, { duration: 600 });
  const size = createSpring(() => 20 + score() / 10, { damping: 12 });
  return <Text onPress={() => setScore(score() + 50)} style={{ fontSize: size }}>{() => String(Math.round(shown()))}</Text>;
};
```

## 一次性的动画

```tsx
import { animate, createSignal, Easing, keyframes, parallel, sequence, spring, stagger, View, wait } from 'lupine.native.core';

const Show = () => {
  const [x, setX] = createSignal(0);
  const [scale, setScale] = createSignal(1);
  const run = async () => {
    await animate({ from: 0, to: 200, duration: 500, easing: Easing.easeOut, onUpdate: setX }).finished;
    await sequence([
      () => spring({ from: 1, to: 1.4, damping: 8, onUpdate: setScale }),
      () => wait(200),
      () => parallel([() => animate({ from: 200, to: 0, onUpdate: setX }), () => animate({ from: 1.4, to: 1, onUpdate: setScale })]),
    ]).finished;
    keyframes([0, 30, -30, 0], { duration: 400, onUpdate: setX });
    stagger(80, [() => wait(100), () => wait(100)]);
  };
  return <View onPress={run} style={{ width: 60, height: 60, backgroundColor: '#1677ff', translateX: x, scale }} />;
};
```

- 返回 `{ stop(), finished }`；`finished` 为 `true` 表示到达终点。
- `loop: true` 一直循环，`alternate` 往返。
- 在组件或 effect 里启动的动画随它一起停止。
- `Easing`：`linear ease easeIn easeOut easeInOut back bounce elastic cubicBezier steps`，`Easing.in(...)` 反转。

## 每一帧

一直在动的东西最好用 `repeat`：这里的每一帧都要经过 JavaScript。

```tsx
import { createSignal, onFrame, View } from 'lupine.native.core';

const Wheel = () => {
  const [angle, setAngle] = createSignal(0);
  onFrame((now) => setAngle((now / 10) % 360)); // 组件移除时停止
  return <View style={{ width: 60, height: 60, backgroundColor: '#1677ff', rotate: angle }} />;
};
```

进出场、抖动、数字滚动、彩带、骨架屏等现成组件见 [动效组件](../native-components/motion)。
