---
title: Overlays
---

# Overlays

Sheets, dialogs, messages and menus lie over the pages. In an app they are shown by `<OverlayHost />`, the last child of the root (see [Overview](overview)). In a page of lupine.web without an `OverlayHost` the first one makes its own layer over the page.

## Questions

```tsx
import { ActionSheet, Button, MessageBox, Toast } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const run = async () => {
  if (await MessageBox.confirm({ title: 'Delete', message: 'This can’t be undone', okText: 'Delete', destructive: true })) Toast.success('Deleted');

  const sort = await ActionSheet.select({
    title: 'Sort by',
    selected: 'date',
    options: [{ label: 'Date', value: 'date', icon: icons.calendar }, { label: 'Name', value: 'name' }],
  }); // the value, or null

  const index = await ActionSheet.select({ title: 'Photo', options: ['Take a photo', 'Choose one', 'Delete'], destructive: 2 }); // the index, or -1

  const name = await MessageBox.prompt({ title: 'Name', value: 'Ann', placeholder: 'Your name', required: true }); // the text, or null
  await MessageBox.alert({ message: `${sort} ${index} ${name}` });
};

export const Page = () => <Button title='Ask' onPress={run} />;
```

They are sheets from the bottom, in the same style on every platform.

| Name | Answers |
| --- | --- |
| `MessageBox.alert({ message, okText? })` | when it is closed |
| `MessageBox.confirm({ title?, message, okText?, cancelText?, destructive? })` | `true` for OK |
| `MessageBox.prompt({ title?, message?, value?, placeholder?, okText?, cancelText?, secure?, multiline?, required?, maxLength? })` | the text, or `null` |
| `ActionSheet.select({ title?, options: string[], selected?, destructive?, cancelText? })` | the index, or `-1` |
| `ActionSheet.select({ title?, options: { label, value, icon? }[], selected?, destructive?, cancelText? })` | the value, or `null` |

`selected` gets a check mark, `destructive` is shown in red (an index or a value). Texts left out (OK, Cancel) come in the current language.

<img src="/lupine.js/assets/doc/demo/sheet-actionsheet.png" width="220" alt="ActionSheet.select"> <img src="/lupine.js/assets/doc/demo/sheet-confirm.png" width="220" alt="MessageBox.confirm">

## Messages

```tsx
import { Banner, Loading, showProgress, Toast } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const save = async (upload: (onProgress: (part: number) => void) => Promise<void>) => {
  Toast.success('Saved');
  Banner.show({ title: 'New message', text: 'Hello', icon: icons.chat, onPress: () => {} });

  await Loading.during(new Promise((done) => setTimeout(done, 1000)), 'Please wait…');

  const box = showProgress('photo.jpg');
  await upload((part) => box.set(part)); // 0..1
  box.close();
};
```

| Name | Meaning |
| --- | --- |
| `Toast.info/success/warning/error(text, ms?)` | a short message at the top; one at a time, its time follows the length of the text |
| `Banner.show({ title?, text, icon?, ms?, onPress? })` | a notification at the top that goes by itself or when pushed up; returns a function that hides it |
| `Loading.show(text?)` / `Loading.hide()` | a box in the middle that blocks touches; `show` returns a function that hides it |
| `Loading.during(promise, text?)` | the box while the promise runs; returns its result |
| `showProgress(title?)` | a box at the bottom with a percentage while the page can still be used: `set(fraction, title?)`, `close()` |

## Panels

Panels are opened and closed by a signal:

```tsx
import { createSignal, View } from 'lupine.native.core';
import { BottomSheet, Button, Dialog, SideMenu, SlidePanel, T } from 'lupine.native.components';

export const Panels = () => {
  const [open, setOpen] = createSignal('');
  const close = () => setOpen('');
  return (
    <View style={{ flex: 1, gap: 8 }}>
      <Button title='Sheet' onPress={() => setOpen('sheet')} />
      <Button title='Dialog' onPress={() => setOpen('dialog')} />
      <BottomSheet visible={() => open() === 'sheet'} onClose={close}>
        <View style={{ padding: 20 }}><T>Drag me down</T></View>
      </BottomSheet>
      <SlidePanel visible={() => open() === 'panel'} onClose={close} title='Settings'><T>...</T></SlidePanel>
      <SideMenu visible={() => open() === 'menu'} onClose={close}><T>...</T></SideMenu>
      <Dialog visible={() => open() === 'dialog'} onClose={close} title='Rate' buttons={[{ title: 'OK', kind: 'primary', onPress: close }, { title: 'Later', onPress: close }]}>
        <T>How do you like it?</T>
      </Dialog>
    </View>
  );
};
```

| Name | Meaning |
| --- | --- |
| `BottomSheet` | content in a sheet from the bottom; drag its head down or touch the dimmed page to close. Also `head`, `color`, `maxWidth`, `maxHeight` |
| `Dialog` | a sheet with a `title`, any content and `buttons` (`title`, `kind`, `disabled`, `onPress`) |
| `SlidePanel` | a page that slides in from the right, with a title bar (`title`) and a scrolling body |
| `SideMenu` | a drawer from the left |

All of them take `visible` (a function), `onClose` and `testID`; the back button of Android closes them. For a sheet that answers with a value use `openSheet` ([Pickers](pickers)).

```tsx
import { createSignal, View } from 'lupine.native.core';
import { DragSheet, T } from 'lupine.native.components';

export const MapPage = () => {
  const [at, setAt] = createSignal(0);
  return (
    <View style={{ flex: 1 }}>
      {/* ...the map... */}
      <DragSheet heights={[0.15, 0.5, 0.9]} at={at} onChange={setAt}>
        <T>Drag me to one of three heights</T>
      </DragSheet>
    </View>
  );
};
```

`DragSheet` is a sheet in front of the page (its last child) that rests at one of `heights` (parts of the page's height); `at` is the index, `mask` dims the page, `head` replaces the handle, and the content may scroll.

<img src="/lupine.js/assets/doc/demo/sheet-dragsheet.png" width="220" alt="DragSheet"> <img src="/lupine.js/assets/doc/demo/sheet-dialog.png" width="220" alt="Dialog">

## Menus, hints, tours

```tsx
import { View } from 'lupine.native.core';
import { Button, Icon, PopupMenu, startTour, T, Tooltip, TourTarget } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Toolbar = () => (
  <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
    <PopupMenu items={[{ label: 'Edit', value: 'edit', icon: icons.edit }, { label: 'Delete', value: 'delete', destructive: true }]} onSelect={(value) => console.log(value)}>
      <Icon name={icons.more} />
    </PopupMenu>
    <Tooltip text='Shown while it is held' placement='bottom'>
      <Icon name={icons.help} />
    </Tooltip>
    <TourTarget id='save'>
      <Button title='Save' />
    </TourTarget>
    <Button title='Tour' onPress={() => startTour([{ target: 'save', title: 'Save', text: 'Saves your work' }, { text: 'That’s all' }])} />
  </View>
);
```

| Name | Meaning |
| --- | --- |
| `PopupMenu` | a menu next to its children when they are pressed: `items` (`label`, `value`, `icon`, `destructive`, `disabled`, `selected`), `onSelect`, `placement` (`'top'`, `'bottom'`, `'left'`, `'right'`), `align`, `width` |
| `showPopup(rect, items, options?)` | the same menu at a rectangle of the window; the value, or `null` |
| `Tooltip` | a hint while the children are held (`trigger='press'`: pressed), and when the mouse rests on them; `text`, `placement`, `ms` |
| `TourTarget` / `startTour(steps)` | cards that point at targets one after another: `target` (the `id` of a `TourTarget`; without it the card is in the middle), `title`, `text`, `placement`, `before` (e.g. scroll there); `true` when the tour went to the end |

## Windows

```tsx
import { Button, openWindow, T } from 'lupine.native.components';

export const Tools = () => (
  <Button title='Window' onPress={() => openWindow({ title: 'Tools', x: 40, y: 80, width: 300, height: 200, content: (close) => <T onPress={close}>Close me</T> })} />
);
```

`openWindow` opens a window over the pages that is moved by its title and resized at its corner; the last one touched is in front. Options: `title`, `content(close)`, `footer`, `x`, `y`, `width`, `height`, `minWidth`, `minHeight`, `resizable` (default true), `onClose`. It returns a function that closes it. `FloatingWindow` (`visible` and the same options, children as content) shows one while a signal says so.

## An overlay of your own

```tsx
import { View } from 'lupine.native.core';
import { col, openOverlay } from 'lupine.native.components';

export const dim = () =>
  openOverlay((remove) => <View onPress={remove} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: col('mask') }} />);
```

`openOverlay(render)` puts anything over everything else and returns the function that removes it. `openSoft((shown, close) => ...)` does the same with a `shown()` signal for a fade in and out. `placeNear(anchor, size, area, placement)` computes where a box next to a rectangle fits.
