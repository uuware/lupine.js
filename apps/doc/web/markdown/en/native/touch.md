---
title: Touch and gestures
---

# Touch and gestures

For taps there are `onPress` and `onLongPress`; for everything else `onTouch={gesture({...})}`:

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
| `onStart(p)` | a finger comes down; `p.x p.y` in the view, `p.pageX p.pageY` in the window |
| `onPan(p)` | it moves; also `dx dy` (since the start) and `vx vy` (pixels per second) |
| `onEnd(p, cancelled)` | it is lifted |
| `onTap` `onDoubleTap` `onLongPress` | |
| `onPinchStart({ x, y })` `onPinch({ scale, x, y, dx, dy })` `onPinchEnd` | two fingers, or zooming on a trackpad (pinching on a Mac, ctrl + the wheel on the web and Windows); `scale` is since the start |
| `slop` | movement before it is a pan, default 4 |
| `axis` | `'x'`: what starts up or down isn't a pan |

- `grabTouches`: scroll views around it don't take over; `'x'` or `'y'`: unless it moves the other way.
- `onTouch` may also get the events of each finger: `(e) => e.type, e.point, e.touches`.
- Mouse and fingers are the same; for a hovering mouse on desktops there is `onHover`.
- `onWheel` gets a mouse wheel or two fingers on a trackpad over the view (desktops and the web): `(e) => e.dx, e.dy` (pixels, as a scroll view would move) and `e.x, e.y`. The scroll views around it don't get them then.
- A trackpad zoom comes to `onTouch` as `e.type` `'zoom'` (with `e.scale`, the factor since the last one) and `'zoomend'`; `gesture` turns it into the same pinch as two fingers.
- Zoomable pictures are there already: `Zoomable` and `openImages`, see [Media](../native-components/media).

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

## Keyboard

```tsx
import { onKey, onShortcut, shortcutText } from 'lupine.native.components';

const Editor = () => {
  onShortcut({ 'mod+s': () => console.log('save'), escape: () => console.log('close') });
  onKey((k) => console.log(k.key, k.ctrl, k.shift));
  console.log(shortcutText('mod+shift+s')); // ⇧⌘S, Ctrl+Shift+S
  return null;
};
```
