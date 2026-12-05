---
title: Overview
---

# lupine.web.components

Components that need the DOM of a browser: editors for rich text, images and PDF files, and a PDF viewer.

```tsx
import { onMount } from 'lupine.web';
import { HEditor, PdfViewer } from 'lupine.web.components';

export const NotePage = () => {
  let box!: HTMLDivElement;
  let editor: HEditor | undefined;
  onMount(() => (editor = HEditor.getEditor(box, '<p>Hello</p>')));
  return (
    <div>
      <div style={{ height: '400px' }} ref={(el) => (box = el)}></div>
      <button onClick={() => console.log(editor?.getHtml())}>Save</button>
      <PdfViewer src='/manual.pdf' height='500px' />
    </div>
  );
};
```

| Export | |
| --- | --- |
| `HEditor` | rich text (HTML) editor with a toolbar ([Editors](editors)) |
| `IEditor` | image editor: crop, rotate, draw, mosaic, text, stickers, frames |
| `PEditor` | PDF editor: draw, shapes, text, stickers, add and delete pages |
| `PdfViewer` | a PDF in the page (the viewer of the browser) |
| `createDragUtil` `iconHtml` canvas helpers | the parts the editors are made of ([Utilities](utilities)) |

The package depends on `lupine.web`, `lupine.core`, `lupine.native.core` and `lupine.native.components`. It is for web pages only: a native app can't import it.

## Buttons, forms and overlays

They are in [lupine.native.components](../native-components/overview), which draws the same components on iOS, Android, macOS, Windows and in web pages. In a page of lupine.web, import `lupine.native.core/web` (and `lupine.native.core/web/server` for SSR) once, then use them next to HTML:

```tsx
import 'lupine.native.core/web';
import 'lupine.native.core/web/server';
import { ActionSheet, Button, MessageBox, Toast } from 'lupine.native.components';

export const DangerZone = () => {
  const remove = async () => {
    if (!(await MessageBox.confirm({ message: 'Delete the note?', destructive: true }))) return;
    Toast.success('Deleted');
  };
  const share = async () => {
    const index = await ActionSheet.select({ title: 'Share', options: ['Copy link', 'Email'] });
    if (index >= 0) Toast.info(`Chosen: ${index}`);
  };
  return (
    <section>
      <Button title='Share' onPress={share} />
      <Button title='Delete' kind='destructive' onPress={remove} />
    </section>
  );
};
```

| Need | Use (lupine.native.components) |
| --- | --- |
| buttons, check boxes, radio buttons | `Button`, `IconButton`, `Checkbox`, `RadioGroup` ([Basics](../native-components/basics)); `Switch` is in lupine.native.core |
| text fields, selects, a form with rules | `TextField`, `Select`, `createForm` ([Forms](../native-components/forms)) |
| dates, times, colors, wheels | [Pickers](../native-components/pickers) |
| messages, confirmations, sheets, dialogs | `Toast`, `MessageBox`, `ActionSheet`, `Dialog`, `BottomSheet` ([Overlays](../native-components/overlays)) |
| menus, tabs, side menus | [Navigation](../native-components/navigation) |
| tables, paging, lists | [Data](../native-components/data) |
| charts | [Charts](../native-components/charts) |
| video, maps, Markdown | [Media](../native-components/media) |

## The demo page

`lupine.web.components/demo` has every example of lupine.native.components plus the editors of this package (the group "Web pages only"), each with its code:

```tsx
import { bindRouter, PageRouter } from 'lupine.web';
import { DemoPage } from 'lupine.web.components/demo';

const pageRouter = new PageRouter();
pageRouter.use('/admin/demo', DemoPage);
bindRouter(pageRouter);
```

Only a bundle that imports `lupine.web.components/demo` contains the examples. `webExamples` is the group alone, for an `ExampleBrowser` with groups of your own. This site shows it at [/demo](/lupine.js/demo).

<img src="/lupine.js/assets/doc/demo/web-pages-only.png" width="100%" alt="The /demo page with the group Web pages only">

See also: [Editors](editors), [lupine.native.components](../native-components/overview).
