---
title: 画布、SVG、图标
---

# 画布、SVG、图标

## Canvas

接口是 `CanvasRenderingContext2D` 的子集。大小变化、或 `draw` 读过的 signal 变化时重新绘制：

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

- 坐标是与密度无关的像素，不需要乘屏幕倍数；每次绘制前画布是空的。
- 有：路径（`arc`、`arcTo`、`ellipse`、`roundRect`、曲线）、`Path2D`（`createPath(d)`）、线性和径向渐变、`fillText` / `strokeText` / `measureText`、`drawImage`、变换、裁剪、阴影、`setLineDash`、`globalAlpha`、`globalCompositeOperation`、`imageSmoothingEnabled`、`createImageData` / `getImageData` / `putImageData`。
- 没有：`filter`、图案填充、锥形渐变。
- 触摸用 `onTouch`，和 View 一样。

## 图片与离屏画布

```tsx
import { Canvas, CanvasImage, createOffscreen, createSignal, loadImage, paintPng } from 'lupine.native.core';

const [image, setImage] = createSignal<CanvasImage | null>(null);
loadImage(sprites).then(setImage); // import sprites from './sprites.png'

// 画一次，重复使用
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

// 导出 PNG 文件的内容
const save = () => paintPng(300, 200, 2, (ctx) => ctx.fillRect(0, 0, 100, 100));
```

`createImage({ width, height, data })` 由像素生成图片（解码、滤镜等自己处理）。`paintPixels(width, height, paint)` 返回绘制结果的 RGBA 字节，而不是 PNG。

## 图片的像素

`decodeImage` 读出图片文件（JPEG、PNG、WebP、HEIC：系统认识的格式）的像素，并按拍照时的方向转正；`encodeImage` 把像素编码成文件。它们不保留任何东西，所以多大的文件都可以：

```ts
import { createImage, decodeImage, encodeImage, files } from 'lupine.native.core';

const thumbnail = async (photo: string) => {
  const image = await decodeImage(photo, { max: 400 }); // 长边不超过 400
  const jpeg = await encodeImage(image, 'image/jpeg', 0.8); // 也可以 png；webp 只在 Android 和部分浏览器上可用
  await files.write(`${files.cache}/thumb.jpg`, jpeg);
  return createImage(image); // 用于 ctx.drawImage
};
```

## Svg

```tsx
import { Svg } from 'lupine.native.core';

const Heart = () => <Svg color='#e5383b' markup='<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20z"/></svg>' style={{ width: 48, height: 48 }} />;
```

支持形状、分组、`use`、文字、渐变；不支持样式表、滤镜、蒙版。在画布里用 `drawSvg(ctx, markup, width, height)`。

## 图标

`lupine.native.components` 的 `Icon` 显示 24 × 24 的线条图标。`lupine.core/icons` 里每个图标单独导出，所以应用里只有它用到的图标：

```tsx
import { Icon } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

// 应用自己的图标：{ 名字: 路径数据 }（lupine.native.core 的 svgToPath 可以从 svg 生成路径数据）
const rocket = { rocket: 'M12 3C16 6 17 10 17 14L12 18L7 14C7 10 8 6 12 3Z' };
const Icons = () => (
  <>
    <Icon name={icons.home} size={24} />
    <Icon name={rocket} color='#1677ff' />
    <Icon name={icons.heart} fill color='#e5383b' />
  </>
);
```

- `Button`、`Row`、`NavItem` 等的 `icon` 也一样传图标：`icon={icons.home}`。
- 组件自带用到的图标（`Header` 的返回箭头、`Checkbox` 的勾……）。`addIcons({ check: 'M…' })` 在所有地方（包括组件里）把这个名字换成另一个图标。
- 只写名字（`name='home'`）时用的是 `addIcons` 注册过的；没注册的名字不显示，并在控制台提示一次。
- 内置：`back close menu home settings user search bell grid plus minus check edit trash info help lock heart image camera file folder clock volume sun moon star calendar share copy eye refresh filter sort more ...`：即 `packages/lupine.core/icons` 里的文件（`npm run icons` 用它们生成 `src/icon-set.ts`）。
