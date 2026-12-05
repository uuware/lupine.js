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

```tsx
import { createSignal, onFrame, View } from 'lupine.native.core';

const Wheel = () => {
  const [angle, setAngle] = createSignal(0);
  onFrame((now) => setAngle((now / 10) % 360)); // 组件移除时停止
  return <View style={{ width: 60, height: 60, backgroundColor: '#1677ff', rotate: angle }} />;
};
```

进出场、抖动、数字滚动、彩带、骨架屏等现成组件见 [动效组件](../native-components/motion)。
