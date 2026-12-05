---
title: Utilities
---

# Utilities

The helpers of lupine.web.components (dragging, canvas drawing, icons as HTML), and the small helpers of lupine.core that web pages use. What a bundle doesn't use is left out of it.

## createDragUtil

Dragging with the mouse or a finger, and pinching with two fingers:

```tsx
import { createSignal } from 'lupine.web';
import { createDragUtil } from 'lupine.web.components';

export const Draggable = () => {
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

The element that starts the drag gets `onMouseDown` / `onTouchStart`; an element around it gets the move and end handlers, so the drag goes on when the pointer leaves the small element.

| Member | |
| --- | --- |
| `setOnMoveCallback(fn)` | `fn(clientX, clientY, movedX, movedY, direction)`; `direction` is `'vertical'` or `'horizontal'` after the first move |
| `setOnMoveEndCallback(fn)` | the drag ended |
| `setOnScaleCallback(fn)` | `fn(scale)` while two fingers pinch |
| `getDraggingDom()` | the element that started the drag |
| `getDirection()` | the direction of this drag |

## iconHtml

`iconHtml(icon, size = 20)` is an icon of `lupine.core/icons` as an SVG string, for HTML that is made by hand (the toolbars of the editors). In JSX use `<Icon>` of lupine.web.

```ts
import * as icons from 'lupine.core/icons';
import { iconHtml } from 'lupine.web.components';

button.innerHTML = iconHtml(icons.bold);
```

## Canvas helpers

The drawing code of IEditor and PEditor, for your own canvas tools:

| Export | |
| --- | --- |
| `drawShapePath(ctx, mode, arrowType, color, x0, y0, x1, y1, bgColor?, points?)` | a pencil line, line, circle, rect, triangle, star or arrow between two points |
| `buildBubblePath(ctx, width, height, tailX, tailY, tail)` | a speech bubble |
| `drawHeartPath(ctx, cx, cy, size)` | a heart |
| `applyMosaic(imageData, ...)` | a mosaic brush on image data |
| `flipImageDataVertical(imageData)` | flipped image data |
| `renderTextLayer` `renderStickerLayer` `renderShapeLayer` | draw the layers of the editors |
| `hitShape` `hitText` `hitSticker` `getShapeBoundingBox` ... | hit tests and handles |
| `FONT_OPTIONS` | the fonts of the text tools |

## Helpers of lupine.core

Imported from `lupine.web` in a page (or from `lupine.core` / `lupine.native.core`); they work the same in native apps.

### Dates

```ts
import { DateUtils } from 'lupine.web';

const date = DateUtils.toDate('2030-01-31T12:00:00Z');
DateUtils.toYMD(date, '/'); // 2030/01/31 (local time)
DateUtils.format(date, 'YYYY-MM-DD hh:mm:ss');
DateUtils.add(new Date(), 0, 1); // one month later (changes the date that is passed)
DateUtils.daysInMonth(2028, 1); // 29: the month counts from 0
DateUtils.diffString(new Date(), date); // "2 day(s), 4 hour(s), ..."
```

| Method | |
| --- | --- |
| `toDate(text)` `fromJSONString(text)` | parse |
| `format(date, 'YYYY-MM-DD hh:mm:ss.SSS')` | also `YY`, `M`, `D`, `h`, `S` |
| `toYMD(date, sep)` `toYmdHms(date, sep)` `toJSONString(date)` | text |
| `add(date, years?, months?, days?, hours?, minutes?, seconds?, ms?)` `set(...)` | change a date |
| `diff(end, start)` `diffString(end, start)` | the time between |
| `clearTime(date)` `isLeapYear(year)` `daysInMonth(year, month)` | |

### Files and data

| Export | |
| --- | --- |
| `formatBytes(bytes, decimals = 2)` | `1536` becomes `1.5 KiB` |
| `uploadFile(file, url, options?)` | sends a file (or text, or bytes) in parts; `true`, or the answer that wasn't ok ([Forms](../lupine.web/forms)) |
| `downloadFile(url, onPart, options?)` | gets a file of lupine.api in parts |
| `blobToBase64(blob)` `blobFromBase64(text)` `base64ToUrl(text)` | `data:` URLs and blobs |
| `sanitizeSvgContent(svg)` | an uploaded SVG without scripts and events |
| `encodeHtml(text)` `decodeHtml(text)` | escape for HTML |

### Storage, paths, ids

| Export | |
| --- | --- |
| `SimpleStorage` | key and value strings with typed getters: `get`, `getInt`, `getBoolean`, `getJson`, `getWithPrefix` |
| `getCookie` `setCookie` `clearCookie` | cookies (lupine.web) |
| `pathUtils` | `join`, `dirname`, `filename`, `basename` (without the extension), `extname` |
| `deepMerge(target, ...sources)` `cloneJson(value)` | objects |
| `uniqueIdGenerator(prefix)` | a function that makes ids unique in this process |
| `Base62.toString(n)` `Base62.fromString(text)` | short ids from numbers |
| `promiseTimeout(ms)` | `await promiseTimeout(500)` |
| `camelToHyphens('fontSize')` | `font-size` |
| `new Logger('name')` | `log`, `warn`, `error` with a time and the name; `Logger.setEnabled(false)` silences `log` |

In a page that uses lupine.native.core, `storage` of lupine.native.core keeps values in the browser and in native apps alike ([Files and network](../native/files-network)). Colors (`blendColor`, `withAlpha`, `contrastText`) are on [Themes](../essentials/themes).

See also: [Editors](editors), [lupine.web reference](../lupine.web/reference).
