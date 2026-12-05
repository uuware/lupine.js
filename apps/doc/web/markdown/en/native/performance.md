---
title: Performance
---

# Performance

- **Updates are cheap**: a write to a signal changes one property of a control. There is nothing to memoize and nothing renders again.
- **JS runs on the UI thread**: a frame has 16 ms (8 ms at 120 Hz). Long computations belong in a [C++ module](cpp-modules) (`native.call` has threads of its own), or in pieces with `setTimeout`.
- **Animation**: prefer `transition`, which the platform does. Values of each frame should be `translateX/Y`, `scale`, `rotate` or `opacity`: they don't cause layout.
- **Lists**: for long ones use `List` (one height, fastest) or `VirtualList`; keep objects that haven't changed.
- **Styles**: `style={{ color: () => ... }}` writes less than `style={() => ({...})}`; keep common styles in constants.
- **Canvas**: paint what doesn't change to `createOffscreen`. Thousands of shapes in a frame are fine; text costs most.
- **Pictures**: use the size that is needed, and thumbnails in lists.
- **Memos**: `createMemo` for expensive derived values: it computes only when something has changed.
- **Cleaning up**: timers, `onFrame` and events need `onCleanup`; a page is removed when one goes back, but what isn't cleaned up goes on.

## Measuring

```tsx
import { createSignal, onFrame, Text } from 'lupine.native.core';

const Fps = () => {
  const [fps, setFps] = createSignal(0);
  let frames = 0;
  let since = performance.now();
  onFrame((now) => {
    frames++;
    if (now - since < 1000) return;
    setFps(Math.round((frames * 1000) / (now - since)));
    frames = 0;
    since = now;
  });
  return <Text>{() => `${fps()} fps`}</Text>;
};
```

Measure release builds on devices: debug bytecode is compiled without optimizations and isn't minified, and simulators have no real GPU. `apps/native-bench` measures the engine, the framework and drawing on every platform.
