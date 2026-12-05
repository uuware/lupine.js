---
title: 工具
---

# 工具

lupine.web.components 的工具（拖动、画布绘制、HTML 形式的图标），以及网页常用的 lupine.core 小工具。包里没有用到的部分不会打包进去。

## createDragUtil

用鼠标或手指拖动，以及双指缩放：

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
        拖我
      </div>
    </div>
  );
};
```

开始拖动的元素绑定 `onMouseDown` / `onTouchStart`；外层元素绑定移动和结束的处理函数，这样指针离开小元素后拖动仍然继续。

| 成员 | |
| --- | --- |
| `setOnMoveCallback(fn)` | `fn(clientX, clientY, movedX, movedY, direction)`；第一次移动后 `direction` 为 `'vertical'` 或 `'horizontal'` |
| `setOnMoveEndCallback(fn)` | 拖动结束 |
| `setOnScaleCallback(fn)` | 双指缩放时调用 `fn(scale)` |
| `getDraggingDom()` | 开始拖动的元素 |
| `getDirection()` | 本次拖动的方向 |

## iconHtml

`iconHtml(icon, size = 20)` 把 `lupine.core/icons` 中的图标变成 SVG 字符串，用于手写的 HTML（例如编辑器的工具栏）。在 JSX 中请用 lupine.web 的 `<Icon>`。

```ts
import * as icons from 'lupine.core/icons';
import { iconHtml } from 'lupine.web.components';

button.innerHTML = iconHtml(icons.bold);
```

## 画布工具

IEditor 和 PEditor 的绘图代码，可以用来做自己的画布工具：

| 导出 | |
| --- | --- |
| `drawShapePath(ctx, mode, arrowType, color, x0, y0, x1, y1, bgColor?, points?)` | 在两点之间画铅笔线、直线、圆、矩形、三角形、星形或箭头 |
| `buildBubblePath(ctx, width, height, tailX, tailY, tail)` | 对话气泡 |
| `drawHeartPath(ctx, cx, cy, size)` | 心形 |
| `applyMosaic(imageData, ...)` | 在图像数据上用马赛克笔刷 |
| `flipImageDataVertical(imageData)` | 上下翻转的图像数据 |
| `renderTextLayer` `renderStickerLayer` `renderShapeLayer` | 绘制编辑器的图层 |
| `hitShape` `hitText` `hitSticker` `getShapeBoundingBox` ... | 命中测试和控制点 |
| `FONT_OPTIONS` | 文字工具的字体列表 |

## lupine.core 的小工具

在网页中从 `lupine.web` 导入（也可以从 `lupine.core` / `lupine.native.core` 导入），在原生应用中用法相同。

### 日期

```ts
import { DateUtils } from 'lupine.web';

const date = DateUtils.toDate('2030-01-31T12:00:00Z');
DateUtils.toYMD(date, '/'); // 2030/01/31（本地时间）
DateUtils.format(date, 'YYYY-MM-DD hh:mm:ss');
DateUtils.add(new Date(), 0, 1); // 一个月后（会修改传入的日期）
DateUtils.daysInMonth(2028, 1); // 29：月份从 0 开始
DateUtils.diffString(new Date(), date); // "2 day(s), 4 hour(s), ..."
```

| 方法 | |
| --- | --- |
| `toDate(text)` `fromJSONString(text)` | 解析 |
| `format(date, 'YYYY-MM-DD hh:mm:ss.SSS')` | 还支持 `YY`、`M`、`D`、`h`、`S` |
| `toYMD(date, sep)` `toYmdHms(date, sep)` `toJSONString(date)` | 转成文字 |
| `add(date, years?, months?, days?, hours?, minutes?, seconds?, ms?)` `set(...)` | 修改日期 |
| `diff(end, start)` `diffString(end, start)` | 两个时间的差 |
| `clearTime(date)` `isLeapYear(year)` `daysInMonth(year, month)` | |

### 文件与数据

| 导出 | |
| --- | --- |
| `formatBytes(bytes, decimals = 2)` | `1536` 变成 `1.5 KiB` |
| `uploadFile(file, url, options?)` | 分块发送文件（或文字、字节）；返回 `true`，或者不是 ok 的回答（[表单](../lupine.web/forms)） |
| `downloadFile(url, onPart, options?)` | 分块获取 lupine.api 上的文件 |
| `blobToBase64(blob)` `blobFromBase64(text)` `base64ToUrl(text)` | `data:` URL 与 Blob 互转 |
| `sanitizeSvgContent(svg)` | 去掉上传的 SVG 中的脚本和事件 |
| `encodeHtml(text)` `decodeHtml(text)` | HTML 转义 |

### 存储、路径、id

| 导出 | |
| --- | --- |
| `SimpleStorage` | 字符串键值，带类型化的读取方法：`get`、`getInt`、`getBoolean`、`getJson`、`getWithPrefix` |
| `getCookie` `setCookie` `clearCookie` | Cookie（lupine.web） |
| `pathUtils` | `join`、`dirname`、`filename`、`basename`（不含扩展名）、`extname` |
| `deepMerge(target, ...sources)` `cloneJson(value)` | 对象 |
| `uniqueIdGenerator(prefix)` | 返回一个函数，生成在本进程内唯一的 id |
| `Base62.toString(n)` `Base62.fromString(text)` | 由数字生成短 id |
| `promiseTimeout(ms)` | `await promiseTimeout(500)` |
| `camelToHyphens('fontSize')` | `font-size` |
| `new Logger('name')` | `log`、`warn`、`error`，带时间和名字；`Logger.setEnabled(false)` 关闭 `log` |

使用 lupine.native.core 的页面可以用它的 `storage`，在浏览器和原生应用中保存数据的方式相同（[文件与网络](../native/files-network)）。颜色函数（`blendColor`、`withAlpha`、`contrastText`）见 [主题](../essentials/themes)。

另见：[编辑器](editors)、[lupine.web 参考](../lupine.web/reference)。
