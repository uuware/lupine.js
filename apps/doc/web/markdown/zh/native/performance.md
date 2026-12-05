---
title: 性能
---

# 性能

- **更新很便宜**：一次 signal 写入只改一个控件属性。不需要 memo 组件，也没有重新渲染。
- **JS 在 UI 线程**：一帧 16 毫秒（120 Hz 屏幕 8 毫秒）。耗时的计算放进 [C++ 模块](cpp-modules)（`native.call` 在自己的线程），或用 `setTimeout` 分段。
- **动画**：能用 `transition` 就用它，由平台执行；逐帧的值只改 `translateX/Y`、`scale`、`rotate`、`opacity`，它们不引起布局。
- **列表**：长列表用 `List`（等高最快）或 `VirtualList`；更新时保留没有变化的对象。
- **样式**：`style={{ color: () => ... }}` 比 `style={() => ({...})}` 少写其他属性；公共样式放常量。
- **画布**：不变的部分画到 `createOffscreen` 上；一帧里上千个图形也没问题，文字最贵；用 `measureText` 的缓存。
- **图片**：给出实际需要的大小；列表里用缩略图。
- **memo**：昂贵的派生值用 `createMemo`，它只在依赖变化时计算。
- **清理**：定时器、`onFrame`、事件用 `onCleanup`；页面返回时会移除，忘记清理的会继续运行。

## 测量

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

用发布版在真机上测量：调试版的字节码没有经过优化和压缩，模拟器也没有真实的 GPU。`apps/native-bench` 在每个平台上测量引擎、框架和绘制。
