---
title: Media and documents
---

# Media and documents

## Pictures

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

In full size: swipe from one to the next, pinch or double tap to zoom, push down to close.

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

Headings, lists, tasks, bold, italic, links, code, pictures, quotes, tables. Of HTML only what texts consist of; styles and scripts are ignored.

## QR codes, bar codes

```tsx
import { Barcode, encodeQR, QRCode } from 'lupine.native.components/qrcode';

const Codes = () => (
  <>
    <QRCode value='https://example.com' size={180} ecLevel='M' radius={0.3} />
    <Barcode value='ABC-12345' height={60} text />
  </>
);
const matrix = encodeQR('Hello'); // to paint it yourself: matrix.size, matrix.isDark(x, y)
```

To scan codes use [Camera](../native/camera-video).

## Video, maps

```tsx
import { MapView, YouTubePlayer } from 'lupine.native.components';

const Places = () => (
  <>
    <YouTubePlayer src='https://youtu.be/aqz-KE-bpKQ' controls />
    <MapView lat={52.52} lng={13.4} zoom={13} height={300} />
  </>
);
```

`YouTubePlayer` takes an address of YouTube (a video, a list, `?t=` for the start) or the id of a video, and `autoplay controls loop muted`; it is 16:9. `MapView` shows OpenStreetMap with a marker (`marker={false}`: without). Both are web pages: an iframe on the web, a WebView in apps. For PDF files on a web page see [PdfViewer](../lupine.web.components/media).

