---
title: Canvas, SVG, icons
---

# Canvas, SVG, icons

## Canvas

The interface is a subset of `CanvasRenderingContext2D`. It is painted again when its size or a signal that `draw` has read changes:

```tsx
import { Canvas, createSignal, onFrame } from 'lupine.native.core';

const Wave = () => {
  const [time, setTime] = createSignal(0);
  onFrame(setTime);
  return (
    <Canvas
      style={{ height: 120 }}
      draw={(ctx, { width, height }) => {
        const gradient = ctx.createLinearGradient(0, 0, width, 0);
        gradient.addColorStop(0, '#1677ff');
        gradient.addColorStop(1, '#e5383b');
        ctx.strokeStyle = gradient;
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let x = 0; x <= width; x += 4) ctx.lineTo(x, height / 2 + Math.sin(x / 20 + time() / 200) * height * 0.3);
        ctx.stroke();
      }}
    />
  );
};
```

- Coordinates are density independent pixels, so there is no scale of the screen to think of; the canvas is empty before each painting.
- There are: paths (`arc`, `arcTo`, `ellipse`, `roundRect`, curves), `Path2D` (`createPath(d)`), linear and radial gradients, `fillText` / `strokeText` / `measureText`, `drawImage`, transformations, clipping, shadows, `setLineDash`, `globalAlpha`, `globalCompositeOperation`, `imageSmoothingEnabled`, `createImageData` / `getImageData` / `putImageData`.
- There are no `filter`, no patterns and no conic gradients.
- Touches: `onTouch`, as on a View.

## Pictures and offscreen canvases

```tsx
import { Canvas, CanvasImage, createOffscreen, createSignal, loadImage, paintPng } from 'lupine.native.core';

const [image, setImage] = createSignal<CanvasImage | null>(null);
loadImage(sprites).then(setImage); // import sprites from './sprites.png'

// painted once, used often
const background = createOffscreen(300, 200);
background.context.fillStyle = '#eef4ff';
background.context.fillRect(0, 0, 300, 200);

const Scene = () => (
  <Canvas
    style={{ width: 300, height: 200 }}
    draw={(ctx) => {
      ctx.drawImage(background, 0, 0);
      const picture = image();
      if (picture) ctx.drawImage(picture, 0, 0, 32, 32, 100, 80, 64, 64);
    }}
  />
);

// the bytes of a PNG file
const save = () => paintPng(300, 200, 2, (ctx) => ctx.fillRect(0, 0, 100, 100));
```

`createImage({ width, height, data })` makes a picture of pixels (from a decoder or filter of your own). `paintPixels(width, height, paint)` gives the RGBA bytes of a painting instead of a PNG.

## Pictures as pixels

`decodeImage` gives the pixels of a picture file (JPEG, PNG, WebP, HEIC: what the system knows), turned as the camera was held; `encodeImage` makes a file of pixels. Nothing of them is kept, so files of any size work:

```ts
import { createImage, decodeImage, encodeImage, files } from 'lupine.native.core';

const thumbnail = async (photo: string) => {
  const image = await decodeImage(photo, { max: 400 }); // not larger than 400 on its longer side
  const jpeg = await encodeImage(image, 'image/jpeg', 0.8); // png; webp on Android and some browsers
  await files.write(`${files.cache}/thumb.jpg`, jpeg);
  return createImage(image); // for ctx.drawImage
};
```

## Svg

```tsx
import { Svg } from 'lupine.native.core';

const Heart = () => <Svg color='#e5383b' markup='<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20z"/></svg>' style={{ width: 48, height: 48 }} />;
```

Shapes, groups, `use`, text and gradients; no style sheets, filters or masks. On a canvas: `drawSvg(ctx, markup, width, height)`.

## Icons

`Icon` of `lupine.native.components` shows line icons of 24 × 24. Each icon of `lupine.core/icons` is an export of its own, so an app has only those that it uses:

```tsx
import { Icon } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

// one of the app's own: { name: path data } (svgToPath of lupine.native.core makes path data from svg)
const rocket = { rocket: 'M12 3C16 6 17 10 17 14L12 18L7 14C7 10 8 6 12 3Z' };
const Icons = () => (
  <>
    <Icon name={icons.home} size={24} />
    <Icon name={rocket} color='#1677ff' />
    <Icon name={icons.heart} fill color='#e5383b' />
  </>
);
```

- Props such as `icon` of `Button`, `Row` and `NavItem` take an icon the same way: `icon={icons.home}`.
- The controls bring their own icons (the arrow of `Header`, the check of `Checkbox` ...). `addIcons({ check: 'M…' })` puts another one in place of that name everywhere, in the controls too.
- A name alone (`name='home'`) is one that `addIcons` has; one that is not there shows nothing and is named once in the console.
- Built in: `back close menu home settings user search bell grid plus minus check edit trash info help lock heart image camera file folder clock volume sun moon star calendar share copy eye refresh filter sort more ...`: the files of `packages/lupine.core/icons` (`npm run icons` makes `src/icon-set.ts` of them).
