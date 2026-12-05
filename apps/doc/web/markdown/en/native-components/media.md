---
title: Media and documents
---

# Media and documents

## Pictures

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

`openImages({ images, index?, onIndex?, onLongPress? })` shows pictures in full size: swipe from one to the next, pinch or double tap to zoom, pull down to close. `Zoomable` makes anything zoomable where it is (pinch, double tap, move); `max` (default 4), `onZoom(zoomed)` (e.g. to stop a pager around it meanwhile), `onLongPress`.

<img src="/lupine.js/assets/doc/demo/pictures.png" width="300" alt="openImages, Zoomable">

## Markdown and HTML

```tsx
import { Html, Markdown } from 'lupine.native.components/markdown';

const text = `# Hello

- **bold** and *italic*
- [a link](https://example.com)
- [x] done

| Name | Value |
| --- | --- |
| a | 1 |`;

export const Article = () => (
  <>
    <Markdown text={text} fontSize={16} onLink={(url) => console.log(url)} />
    <Html html='<p>Text with <b>bold</b> parts</p>' />
  </>
);
```

`Markdown` shows headings, lists, tasks, bold, italic, links, inline code and code blocks, pictures, quotes and tables with the controls of the platform. `Html` shows what texts are made of; styles and scripts are ignored. Both take `fontSize`, `onLink` (default: `openURL`), `image(src)` (the address of a picture in the text) and `style`. `parseMarkdown` and `parseHtml` return the blocks without views.

## QR codes and bar codes

```tsx
import { Barcode, encodeQR, qrPath, QRCode } from 'lupine.native.components/qrcode';

export const Codes = () => (
  <>
    <QRCode value='https://example.com' size={180} ecLevel='M' radius={0.3} />
    <Barcode value='ABC-12345' height={60} text />
  </>
);

const qr = encodeQR('Hello'); // to paint it yourself: qr.size, qr.isDark(x, y)
const svgPath = qrPath(qr, 4); // one SVG path, with a quiet zone of 4 modules
```

`QRCode`: `value`, `size` (without it as wide as its parent), `ecLevel` (`'L'`, `'M'`, `'Q'`, `'H'`), `margin` (quiet zone, in modules), `radius` (0 to 0.5: round modules), `color`, `background`. It stays dark on light on dark pages, as scanners want. `Barcode` is Code 128: `value`, `height`, `module` (width of the thinnest bar), `text` (the value below), `color`, `background`. `encodeQR(text, { ecLevel?, minVersion?, maxVersion?, mask?, mode? })` and `code128(text)` (bars) / `code128Values(text)` (symbol values) are the encoders.

To scan codes see [Camera and video](../native/camera-video).

<img src="/lupine.js/assets/doc/demo/codes.png" width="300" alt="QRCode, Barcode">

## Video and maps

```tsx
import { MapView, YouTubePlayer } from 'lupine.native.components';

export const Places = () => (
  <>
    <YouTubePlayer src='https://youtu.be/aqz-KE-bpKQ?t=30' controls />
    <MapView lat={52.52} lng={13.4} zoom={13} height={300} />
  </>
);
```

`YouTubePlayer` takes an address of YouTube (watch, youtu.be, shorts, embed; a list, `t=` for the start) or the id of a video, and `autoplay`, `controls`, `loop`, `muted`; it is 16:9. `MapView` shows OpenStreetMap around `lat` and `lng` with a marker (`marker={false}` without), `zoom` 1 to 19, `height` (300). Both are pages of other sites: an iframe on the web, a `WebView` in apps. `parseYouTube`, `youTubeEmbedUrl` and `osmEmbedUrl` build the addresses.

For PDF files and rich text editors in web pages see [lupine.web.components](../lupine.web.components/editors).
