---
title: 媒体与文档
---

# 媒体与文档

## 图片查看

```tsx
import { Image, View } from 'lupine.native.core';
import { openImages, Zoomable } from 'lupine.native.components';

const photos = ['https://example.com/1.jpg', 'https://example.com/2.jpg'];
const Gallery = () => (
  <View style={{ flexDirection: 'row', gap: 4 }}>
    {photos.map((src, index) => (
      <Image src={src} onPress={() => openImages({ images: photos, index })} style={{ width: 100, height: 100 }} />
    ))}
    <View style={{ width: 200, height: 200 }}>
      <Zoomable max={4}>
        <Image src={photos[0]} style={{ width: 200, height: 200 }} />
      </Zoomable>
    </View>
  </View>
);
```

全屏查看：左右滑动、双指或双击缩放、向下拖关闭。

## Markdown, HTML

```tsx
import { Html, Markdown } from 'lupine.native.components/markdown';

const Article = () => (
  <>
    <Markdown text={'# Hello\n\n- **bold**\n- [link](https://example.com)\n- [x] done'} fontSize={16} onLink={(url) => console.log(url)} />
    <Html html='<p>Text with <b>bold</b> parts</p>' />
  </>
);
```

标题、列表、任务、粗斜体、链接、代码、图片、引用、表格。HTML 只取文字的结构，样式和脚本会忽略。

## 二维码、条形码

```tsx
import { Barcode, encodeQR, QRCode } from 'lupine.native.components/qrcode';

const Codes = () => (
  <>
    <QRCode value='https://example.com' size={180} ecLevel='M' radius={0.3} />
    <Barcode value='ABC-12345' height={60} text />
  </>
);
const matrix = encodeQR('Hello'); // 自己绘制时：matrix.size, matrix.isDark(x, y)
```

扫码用 [Camera](../native/camera-video)。

## 视频、地图

```tsx
import { MapView, YouTubePlayer } from 'lupine.native.components';

const Places = () => (
  <>
    <YouTubePlayer src='https://youtu.be/aqz-KE-bpKQ' controls />
    <MapView lat={52.52} lng={13.4} zoom={13} height={300} />
  </>
);
```

`YouTubePlayer` 接受 YouTube 的地址（视频、播放列表，`?t=` 是开始的时间）或视频的 id，还有 `autoplay controls loop muted`；比例是 16:9。`MapView` 显示 OpenStreetMap 和一个标记（`marker={false}`：不要标记）。两个都是网页：web 上是 iframe，应用里是 WebView。网页里显示 PDF 见 [PdfViewer](../lupine.web.components/media)。

