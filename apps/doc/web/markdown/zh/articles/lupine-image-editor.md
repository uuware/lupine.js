---
title: Lupine 图片编辑器
description: 在浏览器里运行的图片编辑器，用 lupine.js 和 lupine.web.components 的 IEditor 开发。
---

# Lupine 图片编辑器

一个在浏览器里运行的图片编辑器：裁剪、旋转、绘图、添加文字和贴纸、撤销。它是用 lupine.js 开发的开源示例应用，编辑器本身是 `lupine.web.components` 的 `IEditor`，你也可以把它放进自己的页面。

- 在线演示：[uuware.github.io/lupine-image-editor](https://uuware.github.io/lupine-image-editor/)
- 源代码：[github.com/uuware/lupine-image-editor](https://github.com/uuware/lupine-image-editor)

## 功能

### 画布

从电脑打开一张图片，或者从纯色、透明的空白画布开始。所有操作都在浏览器里完成，图片不会上传到任何地方。

### 裁剪、缩放、旋转

![旋转图片](/lupine.js/assets/ieditor-rotate.png)

- 拖动裁剪框，自由裁剪或按固定比例裁剪。
- 旋转和翻转。
- 调整尺寸。

### 绘图和形状

![在图片上绘图](/lupine.js/assets/ieditor-draw.png)

- 铅笔，用于手绘和手写批注。
- 直线、箭头、矩形、圆形和椭圆。
- 线条的粗细、颜色和透明度。

### 文字和贴纸

![在图片上添加文字](/lupine.js/assets/ieditor-text.png)

- 多行文字，可设置颜色、背景和大小；点哪里就写在哪里。
- 贴纸：表情和标签，也可以用来遮盖截图的某些部分。

### 撤销和重做

每一步都可以撤销和重做。

## 把编辑器放进自己的页面

这个应用的编辑器是 `IEditor`。它和富文本编辑器 `HEditor`、PDF 编辑器 `PEditor`、`PdfViewer` 一起在 `lupine.web.components` 里：见 [编辑器](../lupine.web.components/editors)。本站的演示页（顶部导航的 Demo）可以看到它们。

## 本地运行

```bash
git clone https://github.com/uuware/lupine-image-editor.git
cd lupine-image-editor
npm install
npm run dev
```

另见：[Lupine PDF 编辑器](lupine-pdf-editor)、[lupine.web.components](../lupine.web.components/overview)。
