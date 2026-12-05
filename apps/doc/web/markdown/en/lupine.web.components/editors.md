---
title: Editors
---

# Editors

Three complete editors to put into an app:

- **HEditor**: rich text (HTML).
- **IEditor**: pictures: crop, rotate, draw, shapes, text, stickers.
- **PEditor**: PDF: draw, shapes, text, add and remove pages.

There are also complete apps: [image editor](../articles/lupine-image-editor), [PDF editor](../articles/lupine-pdf-editor).

They go into an element that has a size. PEditor loads pdf.js 4.10 (cdnjs) and pdf-lib (unpkg) the first time, checked by their SRI hashes; a page with a Content-Security-Policy allows these hosts in script-src and blob: in worker-src (the pdf.js worker):

```tsx
import { onCleanup, onMount } from 'lupine.web';
import { HEditor, IEditor, PEditor } from 'lupine.web.components';

const TextEditor = () => {
  let box: HTMLDivElement;
  let editor: HEditor | undefined;
  onMount(() => void (editor = HEditor.getEditor(box, '<p>Hello</p>')));
  return (
    <div>
      <div style='height: 500px' ref={(el) => (box = el)}></div>
      <button class='button-base' onClick={() => console.log(editor?.getHtml())}>
        Save
      </button>
    </div>
  );
};

const ImageEditor = () => {
  let box: HTMLDivElement;
  onMount(() => void IEditor.getEditor(box));
  return <div style='height: 600px' ref={(el) => (box = el)}></div>;
};

const PdfEditor = () => {
  let box: HTMLDivElement;
  onMount(() => {
    const editor = new PEditor(box, { pdfUrl: '/manual.pdf' });
    onCleanup(() => editor.destroy());
  });
  return <div style='height: 600px' ref={(el) => (box = el)}></div>;
};
```

HEditor shows and edits HTML without what could run: `getEditor`, `setHtml` and `pasteHTML` drop scripts, frames, forms, svg, `on*` attributes and `javascript:` links (`cleanEditorHtml`), and its frame is sandboxed, so a text that someone else saved runs nothing for the person who edits it. The link dialog refuses `javascript:` links. This protects the editor only: a page that shows a saved text still cleans it first, and so does the server that stores it, since a request can send any HTML.
