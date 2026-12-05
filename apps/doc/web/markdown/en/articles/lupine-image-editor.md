---
title: Lupine Image Editor
description: An image editor in the browser, made with lupine.js and the IEditor of lupine.web.components.
---

# Lupine Image Editor

An image editor that runs in the browser: crop, rotate, draw, add text and stickers, undo. It is an open-source example app made with lupine.js, and its editor is `IEditor` of `lupine.web.components`, which you can put into a page of your own.

- Live demo: [uuware.github.io/lupine-image-editor](https://uuware.github.io/lupine-image-editor/)
- Source: [github.com/uuware/lupine-image-editor](https://github.com/uuware/lupine-image-editor)

## What it does

### The canvas

Open a picture from the computer, or start with an empty canvas in a color or transparent. Everything happens in the browser; the picture is not uploaded anywhere.

### Crop, scale, rotate

![Rotating a picture](/lupine.js/assets/ieditor-rotate.png)

- Crop freely or in a fixed ratio by dragging the frame.
- Rotate and flip.
- Change the size.

### Drawing and shapes

![Drawing on a picture](/lupine.js/assets/ieditor-draw.png)

- A pencil for drawing and notes by hand.
- Lines, arrows, rectangles, circles and ellipses.
- Width, color and opacity of the stroke.

### Text and stickers

![Text on a picture](/lupine.js/assets/ieditor-text.png)

- Text with several lines, with color, background and size; click where it should go.
- Stickers: emojis and labels, also to cover parts of a screenshot.

### Undo and redo

Every step can be undone and done again.

## The editor in your own page

The editor of the app is `IEditor`. It is in `lupine.web.components` together with the rich text editor `HEditor`, the PDF editor `PEditor` and the `PdfViewer`: see [Editors](../lupine.web.components/editors). The Demo page of this site (Demo in the top navigation) shows them.

## Run it

```bash
git clone https://github.com/uuware/lupine-image-editor.git
cd lupine-image-editor
npm install
npm run dev
```

See also: [Lupine PDF Editor](lupine-pdf-editor), [lupine.web.components](../lupine.web.components/overview).
