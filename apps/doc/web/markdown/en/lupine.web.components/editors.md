---
title: Editors
---

# Editors

Three editors and a viewer. Each editor fills an element that has a size; create it in `onMount`, when the element is in the page (never on the server).

```tsx
import { onCleanup, onMount } from 'lupine.web';
import { HEditor, IEditor, PEditor } from 'lupine.web.components';

export const TextEditor = (props: { html: string; onSave: (html: string) => void }) => {
  let box!: HTMLDivElement;
  let editor: HEditor | undefined;
  onMount(() => (editor = HEditor.getEditor(box, props.html)));
  return (
    <div>
      <div style={{ height: '400px' }} ref={(el) => (box = el)}></div>
      <button onClick={() => editor && props.onSave(editor.getHtml())}>Save</button>
    </div>
  );
};

export const ImageEditor = () => {
  let box!: HTMLDivElement;
  onMount(() => IEditor.getEditor(box, { imageSrc: '/photos/cat.jpg' }));
  return <div style={{ height: '600px' }} ref={(el) => (box = el)}></div>;
};

export const PdfEditor = () => {
  let box!: HTMLDivElement;
  onMount(() => {
    const editor = new PEditor(box, { pdfUrl: '/manual.pdf' });
    onCleanup(() => editor.destroy());
  });
  return <div style={{ height: '600px' }} ref={(el) => (box = el)}></div>;
};
```

All of them are in the [/demo](/lupine.js/demo) page under "Web pages only".

## HEditor: rich text

<img src="/lupine.js/assets/doc/demo/heditor.png" width="560" alt="HEditor with its toolbar">

`HEditor.getEditor(element, html?, buttons?, lang?)` makes the editor in the element (or a selector), or returns the one that is there already. The text is edited in a sandboxed frame.

| Method | |
| --- | --- |
| `getHtml()` | the HTML of the text |
| `setHtml(html)` | replaces the text |
| `pasteHTML(html)` | inserts HTML at the caret |
| `reset(html?)` | starts again with this text |
| `execCommand(command, args?)` | a command of the browser's editing (`bold`, `insertImage` ...) |
| `HEditor.getEditorById(id)` | the editor of an element by its `_eid` attribute |

The toolbar has these buttons; pass the ids as `buttons` to show only some, in that order:

| Group | Button ids |
| --- | --- |
| font | `fontsize` |
| basic | `bold` `italic` `underline` `strikethrough` `left` `center` `right` `justify` `ol` `ul` `indent` `outdent` `removeformat` |
| color | `textColor` `backColor` |
| image | `image` |
| link | `link` `unlink` |
| html | `html` (edit the source) |
| undo | `undo` `redo` |

```tsx
HEditor.getEditor(box, '<p>Short note</p>', ['bold', 'italic', 'ul', 'link', 'undo', 'redo']);
```

Settings for all editors, called once before they are made:

| | |
| --- | --- |
| `HEditor.setLang(HEditorLangCn)` | the texts of the toolbar (`HEditorLangEn` is the default), or your own `{ key: text }` |
| `HEditor.setIconColor(color)` | the color of the toolbar icons |
| `HEditor.setPickupImageHook(hook)` | what the image button does: `hook(callback)` chooses or uploads an image and calls `callback(url)` |
| `HEditor.addPlugin(name, plugin)` | a group of buttons of your own (`HEditorPluginProps`) |

```tsx
import { uploadFile } from 'lupine.web';
import { HEditor } from 'lupine.web.components';

HEditor.setPickupImageHook((done) => {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (file && (await uploadFile(file, `/api/images?name=${encodeURIComponent(file.name)}`)) === true) done(`/images/${file.name}`);
  };
  input.click();
});
```

Without a hook the image button shows a message.

**Safety.** `getEditor`, `setHtml`, `reset` and `pasteHTML` remove scripts, frames, forms, SVG, `on...` attributes and `javascript:` links (`cleanEditorHtml(html)`), and the frame runs no scripts. A text that someone else saved runs nothing for the person who edits it. This protects the editor only: a page that shows saved HTML cleans it too, and so does the server that stores it, since a request can send any HTML. `isSafeEditorUrl(url)` is the check of links.

## IEditor: images

<img src="/lupine.js/assets/ieditor-text.png" width="560" alt="IEditor with a text bubble">

`IEditor.getEditor(element, { imageSrc? })` makes an image editor that fills the element. Without `imageSrc` it starts with an empty canvas; the user can open a file with the upload button or paste an image.

The toolbar: undo / redo, open an image, download (PNG, JPEG or WebP), zoom, rotate and flip, resize, pan, select and copy a part, crop, draw, mosaic, eraser, text, stickers, color adjustments, rounded corners, frames.

| Method | |
| --- | --- |
| `loadImageFromUrl(src)` | opens an image |
| `undo()` `redo()` | |

The result is saved with the download button. Some choices are shown with `ActionSheet` of lupine.native.components, so the page imports `lupine.native.core/web`.

## PEditor: PDF

<img src="/lupine.js/assets/peditor-text.png" width="560" alt="PEditor with page thumbnails and a text bubble">

`new PEditor(element, { pdfUrl?, pdfArrayBuffer? })` opens a PDF, or a new A4 page without one. Call `destroy()` when the page goes (in `onCleanup`).

- Draw (pencil, line, circle, rectangle, triangle, star, arrows), text and bubbles, stickers, colors.
- Pages: thumbnails on the side; go to, move, insert a blank page, delete; open another PDF.
- `undo()` / `redo()` (also Ctrl+Z / Ctrl+Y); the download button saves `edited.pdf`.

PEditor loads pdf.js 4.10 (cdnjs) and pdf-lib 1.17 (unpkg) the first time, checked against their SRI hashes. A page with a Content-Security-Policy allows these hosts in `script-src` and `blob:` in `worker-src`. `loadPdfScripts()` loads them ahead of time.

## PdfViewer

```tsx
import { PdfViewer } from 'lupine.web.components';

export const Manual = () => <PdfViewer src='/manual.pdf' height='600px' />;
```

| Prop | Default | |
| --- | --- | --- |
| `src` | | a url or a `File`; a file is always shown as a PDF |
| `width` | `'100%'` | |
| `height` | `'600px'` | |
| `class` | `'pdf-viewer'` | |
| `style` | | |

It shows the PDF with the viewer of the browser, in a frame. Without `src` it shows an empty box.

See also: [Utilities](utilities), [Overview](overview).
