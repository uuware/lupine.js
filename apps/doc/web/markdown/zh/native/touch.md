---
title: 手势
---

# 手势

简单的点击用 `onPress`、`onLongPress`。其他手势用 `onTouch={gesture({...})}`：

```tsx
import { createMotion, gesture, View } from 'lupine.native.core';

const Draggable = () => {
  const x = createMotion(0);
  const y = createMotion(0);
  let start = { x: 0, y: 0 };
  return (
    <View
      grabTouches
      onTouch={gesture({
        onStart: () => (start = { x: x(), y: y() }),
        onPan: (p) => {
          x.set(start.x + p.dx);
          y.set(start.y + p.dy);
        },
        onEnd: (p) => {
          x.spring(0, { velocity: p.vx });
          y.spring(0, { velocity: p.vy });
        },
      })}
      style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: '#1677ff', translateX: x, translateY: y }}
    />
  );
};
```

| | |
| --- | --- |
| `onStart(p)` | 手指按下，`p.x p.y` 在视图里，`p.pageX p.pageY` 在窗口里 |
| `onPan(p)` | 移动：另有 `dx dy`（从开始）和 `vx vy`（每秒像素） |
| `onEnd(p, cancelled)` | 抬起 |
| `onTap` `onDoubleTap` `onLongPress` | |
| `onPinchStart({ x, y })` `onPinch({ scale, x, y, dx, dy })` `onPinchEnd` | 两指，或触控板缩放（Mac 上的捏合，Web 和 Windows 上的 ctrl + 滚轮）；`scale` 从开始算起 |
| `slop` | 移动多少才算拖动，默认 4 |
| `axis` | `'x'`：竖直方向开始的移动不算 |

- `grabTouches`：外层滚动视图不会接管；`'x'` / `'y'` 表示除非往另一个方向移动。
- `onTouch` 也可以直接接收每个手指的事件：`(e) => e.type, e.point, e.touches`。
- 触摸和鼠标相同；桌面上的鼠标悬停用 `onHover`。
- `onWheel` 接收视图上的鼠标滚轮或触控板双指滑动（桌面和网页）：`(e) => e.dx, e.dy`（像素，按滚动视图移动的方向）和 `e.x, e.y`。这时外面的滚动视图不再收到它们。
- 触控板缩放以 `e.type` 为 `'zoom'`（带 `e.scale`，相对上一次的倍数）和 `'zoomend'` 的事件到达 `onTouch`；`gesture` 把它变成和两指一样的捏合。
- 捏合缩放图片有现成的 `Zoomable` 和 `openImages`，见 [媒体](../native-components/media)。

```tsx
import { createSignal, gesture, Image, View } from 'lupine.native.core';

const Zoom = () => {
  const [scale, setScale] = createSignal(1);
  let from = 1;
  return (
    <View style={{ overflow: 'hidden' }} onTouch={gesture({ onPinch: (p) => setScale(Math.max(1, from * p.scale)), onPinchEnd: () => (from = scale()), onDoubleTap: () => setScale((from = 1)) })}>
      <Image src='https://example.com/a.jpg' style={{ width: '100%', aspectRatio: 1, scale }} />
    </View>
  );
};
```

## 键盘

```tsx
import { onKey, onShortcut, shortcutText } from 'lupine.native.components';

const Editor = () => {
  onShortcut({ 'mod+s': () => console.log('save'), escape: () => console.log('close') });
  onKey((k) => console.log(k.key, k.ctrl, k.shift));
  console.log(shortcutText('mod+shift+s')); // ⇧⌘S, Ctrl+Shift+S
  return null;
};
```
