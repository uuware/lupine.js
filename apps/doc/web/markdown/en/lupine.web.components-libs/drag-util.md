---
title: createDragUtil
---

# createDragUtil

Dragging with mouse and finger, and pinching:

```tsx
import { createSignal } from 'lupine.web';
import { createDragUtil } from 'lupine.web.components';

const Draggable = () => {
  const [at, setAt] = createSignal({ x: 0, y: 0 });
  const drag = createDragUtil();
  drag.setOnMoveCallback((_clientX, _clientY, movedX, movedY) => setAt({ x: movedX, y: movedY }));
  drag.setOnMoveEndCallback(() => setAt({ x: 0, y: 0 }));
  return (
    <div onMouseMove={drag.onMouseMove} onMouseUp={drag.onMouseUp} onTouchMove={drag.onTouchMove} onTouchEnd={drag.onTouchEnd}>
      <div
        onMouseDown={drag.onMouseDown}
        onTouchStart={drag.onTouchStart}
        style={() => ({ transform: `translate(${at().x}px, ${at().y}px)`, width: '80px', cursor: 'move' })}
      >
        Drag me
      </div>
    </div>
  );
};
```
