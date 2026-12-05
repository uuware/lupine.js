---
title: Lupine PDF 编辑器
description: 在浏览器里阅读和批注 PDF，用 lupine.js 和 lupine.web.components 的 PEditor 开发。
---

# Lupine PDF 编辑器

在 PDF 里打个勾、签个名、标出一句话，不应该非得打开一个庞大的桌面软件。Lupine PDF 编辑器在浏览器里打开 PDF，可以在上面绘图、写字、盖章。它是用 lupine.js 开发的开源示例应用；编辑器本身是 `lupine.web.components` 的 `PEditor`，你也可以把它放进自己的页面。

![Lupine PDF 编辑器](/lupine.js/assets/peditor-cover.png)

- 在线演示：[uuware.github.io/lupine-pdf-editor](https://uuware.github.io/lupine-pdf-editor/)
- 源代码：[github.com/uuware/lupine-pdf-editor](https://github.com/uuware/lupine-pdf-editor)

## 功能

### 阅读

PDF 在浏览器里打开，不会上传到任何地方。页面依次滚动，可以缩放。

### 绘图和形状

![在 PDF 上绘图](/lupine.js/assets/peditor-draw.png)

- 铅笔，用于标记和手写。
- 直线、箭头、矩形、圆形和椭圆。
- 线条的粗细、颜色和透明度。

### 文字和贴纸

![在 PDF 上添加文字](/lupine.js/assets/peditor-text.png)

- 多行文字，点击放置、拖动移动，可设置颜色、大小和背景：用来填表和写备注。
- 贴纸和标签，例如当作简单的印章。

### 撤销和重做

每一步都可以撤销和重做。

## 把编辑器放进自己的页面

这个应用的编辑器是 `PEditor`。它和 `PdfViewer`（只读）、图片编辑器 `IEditor`、富文本编辑器 `HEditor` 一起在 `lupine.web.components` 里：见 [编辑器](../lupine.web.components/editors)。本站的演示页（顶部导航的 Demo）可以看到它们。

## 本地运行

```bash
git clone https://github.com/uuware/lupine-pdf-editor.git
cd lupine-pdf-editor
npm install
npm run dev
```

另见：[Lupine 图片编辑器](lupine-image-editor)、[lupine.web.components](../lupine.web.components/overview)。
