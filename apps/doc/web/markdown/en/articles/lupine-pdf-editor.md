---
title: Lupine PDF Editor
description: Read and annotate PDF files in the browser, made with lupine.js and the PEditor of lupine.web.components.
---

# Lupine PDF Editor

Ticking a box, signing, or marking a sentence in a PDF shouldn't need a large desktop program. Lupine PDF Editor opens a PDF in the browser and lets you draw, write and stamp on it. It is an open-source example app made with lupine.js; its editor is `PEditor` of `lupine.web.components`, which you can put into a page of your own.

![Lupine PDF Editor](/lupine.js/assets/peditor-cover.png)

- Live demo: [uuware.github.io/lupine-pdf-editor](https://uuware.github.io/lupine-pdf-editor/)
- Source: [github.com/uuware/lupine-pdf-editor](https://github.com/uuware/lupine-pdf-editor)

## What it does

### Reading

The PDF is opened in the browser and not uploaded anywhere. The pages scroll one after the other and can be zoomed.

### Drawing and shapes

![Drawing on a PDF](/lupine.js/assets/peditor-draw.png)

- A pencil for marks and handwriting.
- Lines, arrows, rectangles, circles and ellipses.
- Width, color and opacity of the stroke.

### Text and stickers

![Text on a PDF](/lupine.js/assets/peditor-text.png)

- Text with several lines, placed by clicking and moved by dragging, with color, size and background: for filling in forms and adding remarks.
- Stickers and labels, for example as simple stamps.

### Undo and redo

Every step can be undone and done again.

## The editor in your own page

The editor of the app is `PEditor`. It is in `lupine.web.components` together with `PdfViewer` (only reading), the image editor `IEditor` and the rich text editor `HEditor`: see [Editors](../lupine.web.components/editors). The Demo page of this site (Demo in the top navigation) shows them.

## Run it

```bash
git clone https://github.com/uuware/lupine-pdf-editor.git
cd lupine-pdf-editor
npm install
npm run dev
```

See also: [Lupine Image Editor](lupine-image-editor), [lupine.web.components](../lupine.web.components/overview).
