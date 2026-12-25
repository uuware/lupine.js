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

## Again and again: repeat

`repeat` on a view, a text or a picture changes `opacity`, `translateX`, `translateY`, `scale`, `scaleX`, `scaleY` or `rotate` again and again, for as long as it is there. iOS (Core Animation), Android, HarmonyOS and the web (Web Animations) run it themselves, with no JavaScript in its frames (on HarmonyOS one with a `rest` is the exception); the other platforms run it in JavaScript.

```tsx
import { createSignal, View } from 'lupine.native.core';

const Loading = () => {
  const [busy, setBusy] = createSignal(true);
  return (
    <View onPress={() => setBusy(!busy())} style={{ flexDirection: 'row', gap: 12 }}>
      {/* turns round */}
      <View repeat={() => busy() && { prop: 'rotate', from: 0, to: 360, duration: 1200 }} style={{ width: 30, height: 30, backgroundColor: '#1677ff' }} />
      {/* three dots that grow and shrink one after the other */}
      {[0, 1, 2].map((i) => (
        <View repeat={{ prop: 'scale', from: 0.6, to: 1, duration: 400, alternate: true, easing: 'easeInOut', offset: -i * 150 }} style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: '#1677ff' }} />
      ))}
    </View>
  );
};
```

| | |
| --- | --- |
| `prop`, `from`, `to` | points for a translation, degrees for `rotate` |
| `duration` | ms from `from` to `to` |
| `alternate` | back to `from` in as many ms, instead of starting at `from` again |
| `easing` | `linear` (the default), `easeIn`, `easeOut`, `easeInOut` |
| `rest` | ms that it rests at `from` before each pass (a line of text that stops at its start) |
| `offset` | ms: how far along it is when it starts (parts that follow each other) |

A list of them changes several properties; `null` or `false` ends it. Leave its property out of the style: while it runs, it sets the property (iOS, Android and the web add a translation or a rotation to the style's); when it ends, the style's value is back.

Something that moves for ever costs for as long as it is shown. iOS and HarmonyOS move it at almost no cost to the app. Android draws the whole window again for every step, so a page with endless decoration keeps a part of a core busy (measured on a Huawei: three lines moving over twelve cards, 34 % of a core). The steps of decoration (a `transition` of half a second or more, and `repeat`) come 30 times a second there; `decorationRate(20)` makes them 20 (22 % on that page), `decorationRate(15)` 15 (19 %):

```tsx
import { decorationRate } from 'lupine.native.core';

decorationRate(20); // Android; nothing elsewhere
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

For something that moves for ever, `repeat` is better: these frames are JavaScript's.

```tsx
import { createSignal, onFrame, View } from 'lupine.native.core';

const Wheel = () => {
  const [angle, setAngle] = createSignal(0);
  onFrame((now) => setAngle((now / 10) % 360)); // stops with the component
  return <View style={{ width: 60, height: 60, backgroundColor: '#1677ff', rotate: angle }} />;
};
```

Presence, shaking, counting, confetti and more are ready-made: [Motion components](../native-components/motion).
