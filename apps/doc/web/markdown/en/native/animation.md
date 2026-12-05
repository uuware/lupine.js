---
title: Animation
---

# Animation

## The simplest: transition

`transition` (milliseconds) on a view animates changes of `opacity`, `translateX`, `translateY` and `scale`; the platform does it:

```tsx
import { createSignal, View } from 'lupine.native.core';

const Panel = () => {
  const [open, setOpen] = createSignal(false);
  return <View transition={240} onPress={() => setOpen(!open())} style={{ height: 80, opacity: () => (open() ? 1 : 0.4), translateY: () => (open() ? 0 : 40) }} />;
};
```

## createMotion

A signal that moves: a number, a color, numbers, or an object of these.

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
| `x.set(v)` | at once |
| `x.to(v, { duration, easing, delay, loop, alternate })` | in time |
| `x.spring(v, { stiffness, damping, mass, velocity })` | on a spring; it keeps its speed |
| `x.stop()` | |

## Following a signal

```tsx
import { createSignal, createSpring, createTween, Text } from 'lupine.native.core';

const Score = () => {
  const [score, setScore] = createSignal(0);
  const shown = createTween(score, { duration: 600 });
  const size = createSpring(() => 20 + score() / 10, { damping: 12 });
  return <Text onPress={() => setScore(score() + 50)} style={{ fontSize: size }}>{() => String(Math.round(shown()))}</Text>;
};
```

## Animations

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

- They answer with `{ stop(), finished }`; `finished` is `true` at the end.
- `loop: true` goes on for ever, `alternate` back and forth.
- What is started in a component or an effect stops with it.
- `Easing`: `linear ease easeIn easeOut easeInOut back bounce elastic cubicBezier steps`; `Easing.in(...)` turns one around.

## Every frame

```tsx
import { createSignal, onFrame, View } from 'lupine.native.core';

const Wheel = () => {
  const [angle, setAngle] = createSignal(0);
  onFrame((now) => setAngle((now / 10) % 360)); // stops with the component
  return <View style={{ width: 60, height: 60, backgroundColor: '#1677ff', rotate: angle }} />;
};
```

Presence, shaking, counting, confetti and more are ready-made: [Motion components](../native-components/motion).
