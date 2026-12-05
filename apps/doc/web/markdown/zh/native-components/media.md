---
title: 媒体和文档
---

# 媒体和文档

## 图片

```tsx
import { Image, View } from 'lupine.native.core';
import { openImages, Zoomable } from 'lupine.native.components';

const photos = ['https://example.com/1.jpg', 'https://example.com/2.jpg', 'https://example.com/3.jpg'];

export const Gallery = () => (
  <View style={{ gap: 8 }}>
    <View style={{ flexDirection: 'row', gap: 4 }}>
      {photos.map((src, index) => (
        <Image src={src} onPress={() => openImages({ images: photos, index })} style={{ width: 100, height: 100 }} />
      ))}
    </View>
    <View style={{ width: 240, height: 240, overflow: 'hidden' }}>
      <Zoomable max={4}>
        <Image src={photos[0]} style={{ width: 240, height: 240 }} />
      </Zoomable>
    </View>
  </View>
);
```

`openImages({ images, index?, onIndex?, onLongPress? })` 全屏显示图片：左右滑动切换，双指或双击缩放，向下拉关闭。`Zoomable` 让任何内容可以就地缩放（双指、双击、拖动）；`max`（默认 4）、`onZoom(zoomed)`（例如放大期间让外面的翻页停下来）、`onLongPress`。

<img src="/lupine.js/assets/doc/demo/pictures.png" width="300" alt="openImages, Zoomable">

## Markdown 和 HTML

```tsx
import { Html, Markdown } from 'lupine.native.components/markdown';

const text = `# 你好

- **粗体**和*斜体*
- [一个链接](https://example.com)
- [x] 已完成

| 名称 | 值 |
| --- | --- |
| a | 1 |`;

export const Article = () => (
  <>
    <Markdown text={text} fontSize={16} onLink={(url) => console.log(url)} />
    <Html html='<p>带有<b>粗体</b>的文字</p>' />
  </>
);
```

`Markdown` 用平台的控件显示标题、列表、任务、粗体、斜体、链接、行内代码和代码块、图片、引用和表格。`Html` 只显示构成文字的部分，样式和脚本会被忽略。两者都接受 `fontSize`、`onLink`（默认 `openURL`）、`image(src)`（文中图片的地址）和 `style`。`parseMarkdown` 和 `parseHtml` 返回不带界面的块。

## 二维码和条形码

```tsx
import { Barcode, encodeQR, qrPath, QRCode } from 'lupine.native.components/qrcode';

export const Codes = () => (
  <>
    <QRCode value='https://example.com' size={180} ecLevel='M' radius={0.3} />
    <Barcode value='ABC-12345' height={60} text />
  </>
);

const qr = encodeQR('Hello'); // 自己绘制时用：qr.size、qr.isDark(x, y)
const svgPath = qrPath(qr, 4); // 一条 SVG 路径，四周留 4 个模块的空白
```

`QRCode`：`value`、`size`（不给时和父元素一样宽）、`ecLevel`（`'L'`、`'M'`、`'Q'`、`'H'`）、`margin`（空白区，单位是模块）、`radius`（0 到 0.5：圆角模块）、`color`、`background`。在深色页面上它也保持浅底深码，方便扫码。`Barcode` 是 Code 128：`value`、`height`、`module`（最细条的宽度）、`text`（在下方显示内容）、`color`、`background`。`encodeQR(text, { ecLevel?, minVersion?, maxVersion?, mask?, mode? })` 和 `code128(text)`（条）/ `code128Values(text)`（符号值）是编码器。

扫码见[相机和视频](../native/camera-video)。

<img src="/lupine.js/assets/doc/demo/codes.png" width="300" alt="QRCode, Barcode">

## 视频和地图

```tsx
import { MapView, YouTubePlayer } from 'lupine.native.components';

export const Places = () => (
  <>
    <YouTubePlayer src='https://youtu.be/aqz-KE-bpKQ?t=30' controls />
    <MapView lat={39.9} lng={116.4} zoom={13} height={300} />
  </>
);
```

`YouTubePlayer` 接受 YouTube 地址（watch、youtu.be、shorts、embed；播放列表，`t=` 指定开始时间）或视频 id，以及 `autoplay`、`controls`、`loop`、`muted`；比例为 16:9。`MapView` 显示 `lat`、`lng` 附近的 OpenStreetMap 地图并带标记（`marker={false}` 不要标记），`zoom` 为 1 到 19，`height`（300）。两者都是别的网站的页面：网页上是 iframe，应用里是 `WebView`。`parseYouTube`、`youTubeEmbedUrl` 和 `osmEmbedUrl` 用来生成地址。

网页里的 PDF 和富文本编辑器见 [lupine.web.components](../lupine.web.components/editors)。
