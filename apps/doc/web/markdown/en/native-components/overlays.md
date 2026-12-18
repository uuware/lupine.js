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
| `MessageBox.confirm({ title?, message, okText?, cancelText?, destructive?, onOk? })` | `true` for OK |
| `MessageBox.prompt({ title?, message?, value?, placeholder?, okText?, cancelText?, secure?, multiline?, required?, maxLength? })` | the text, or `null` |
| `ActionSheet.select({ title?, options: string[], selected?, destructive?, cancelText? })` | the index, or `-1` |
| `ActionSheet.select({ title?, options: { label, value, icon? }[], selected?, destructive?, cancelText? })` | the value, or `null` |

`selected` gets a check mark, `destructive` is shown in red (an index or a value). Texts left out (OK, Cancel) come in the current language. `onOk` of `confirm` is done before the sheet closes: while its promise runs the OK button is a spinner, and when it fails the sheet stays open:

```tsx
const removed = await MessageBox.confirm({ message: 'Delete the file?', destructive: true, onOk: () => api.remove(id) });
```

<img src="/lupine.js/assets/doc/demo/sheet-actionsheet.png" width="220" alt="ActionSheet.select"> <img src="/lupine.js/assets/doc/demo/sheet-confirm.png" width="220" alt="MessageBox.confirm">

## Messages

```tsx
import { Banner, Loading, LoadingBar, showProgress, Toast } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const save = async (upload: (onProgress: (part: number) => void) => Promise<void>) => {
  Toast.success('Saved');
  Toast.show({ kind: 'success', text: 'Sent', action: { label: 'View', onPress: () => {} } });
  Banner.show({ title: 'New message', text: 'Hello', icon: icons.messageCircle, onPress: () => {} });

  await Loading.during(new Promise((done) => setTimeout(done, 1000)), 'Please wait…');
  await LoadingBar.during(fetch('https://example.com/notes'));

  const box = showProgress('photo.jpg');
  await upload((part) => box.set(part)); // 0..1
  box.close();
};
```

| Name | Meaning |
| --- | --- |
| `Toast.info/success/warning/error(text, ms?)` | a short message at the top; one at a time, its time follows the length of the text |
| `Toast.show({ text, kind?, ms?, action? })` | the same with a button: `action` is `{ label, onPress }`; it stays 2 s longer |
| `Banner.show({ title?, text, icon?, ms?, onPress? })` | a notification at the top that goes by itself or when pushed up; returns a function that hides it |
| `Loading.show(text?)` / `Loading.hide()` | a box in the middle that blocks touches; `show` returns a function that hides it |
| `Loading.during(promise, text?)` | the box while the promise runs; returns its result |
| `showProgress(title?)` | a box at the bottom with a percentage while the page can still be used: `set(fraction, title?)`, `close()` |
| `LoadingBar.start()` / `done()` / `fail()` | a thin bar at the top of the window while something loads; it creeps on by itself, `done` fills it, `fail` fills it in red. Also `set(fraction)`, `value()`, `during(promise)` (start, then done or fail; returns the result) |

```tsx
import { createSignal } from 'lupine.native.core';
import { Button, Snackbar, Toast } from 'lupine.native.components';

export const Photos = () => {
  const [items, setItems] = createSignal(['Photo 1', 'Photo 2', 'Photo 3']);
  const remove = (name: string) => {
    const before = items();
    setItems(before.filter((x) => x !== name));
    Snackbar.show(`${name} deleted`, { action: { label: 'Undo', onPress: () => setItems(before) } });
  };
  const failed = () =>
    Snackbar.show('Upload failed', { kind: 'error', closable: true, action: { label: 'Retry', onPress: () => Toast.info('Again') }, onClose: (why) => console.log(why) });
  return (
    <>
      {() => items().map((name) => <Button title={name} onPress={() => remove(name)} />)}
      <Button title='Upload' onPress={failed} />
    </>
  );
};
```

`Snackbar.show(text, options?)` is a note at the bottom with a button, such as "Undo" or "Retry". Several wait for each other and come one after another. Options: `action` (`{ label, onPress }`), `ms` (how long it stays: 4 s, 6 s with an action), `kind` (an icon of `'info'`, `'success'`, `'warning'` or `'error'`), `closable` (an x), `onClose(why)` (`'action'`, `'timeout'` or `'closed'`). It returns `{ close }`.

<img src="/lupine.js/assets/doc/demo/snackbar.png" width="220" alt="Snackbar">

## Asking in place, sharing

```tsx
import { Button, Popconfirm, ShareSheet } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const targets = [
  { key: 'message', label: 'Message', icon: icons.messageCircle, color: '#34c759' },
  { key: 'mail', label: 'Mail', icon: icons.mail, color: '#1677ff' },
  { key: 'print', label: 'Print', icon: icons.printer, color: '#8e8e93' },
];

export const Note = (p: { remove: () => Promise<void> }) => (
  <>
    <Popconfirm title='Delete the note?' message='It can’t be brought back.' okText='Delete' destructive onConfirm={p.remove}>
      <Button title='Delete' kind='destructive' icon={icons.trash} />
    </Popconfirm>
    <Button
      title='Share'
      icon={icons.share}
      onPress={async () => console.log(await ShareSheet.open({ title: 'Share this note', targets, content: { url: 'https://example.com/notes/42' } }))}
    />
  </>
);
```

`Popconfirm` asks before something is done, in a small bubble next to its children; on narrow windows (phones) it is the sheet of `MessageBox.confirm` instead (`sheet`: `'auto'` default, `true`, `false`). Props: `title`, `message`, `okText`, `cancelText`, `destructive` (OK in red), `icon` (default a warning sign; `null`: none), `onConfirm` (a promise: the button is a spinner until it is done, and a failure keeps it open), `onCancel`, `placement`, `disabled`, `width`.

`ShareSheet.open(options)` shows targets to share to in a sheet from the bottom and answers with the `key` of the chosen one, or `null`. Options: `title`, `text` (a line under it), `targets` (`key`, `label`, `icon`, `color` of its round icon; a list of lists for several rows, each scrolling sideways), `content` (`{ text?, url?, title?, file? }`), `copy` and `system` (default true with `content`: Copy link, and More for the share dialog of the system; the sheet does those itself), `cancelText`.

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
import { Button, ContextMenu, Icon, Popover, PopupMenu, startTour, T, Tooltip, TourTarget } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Toolbar = () => (
  <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
    <PopupMenu items={[{ label: 'Edit', value: 'edit', icon: icons.pencil }, { label: 'Delete', value: 'delete', destructive: true }]} onSelect={(value) => console.log(value)}>
      <Icon name={icons.ellipsis} />
    </PopupMenu>
    <ContextMenu items={[{ label: 'Copy', value: 'copy', icon: icons.copy }, { label: 'Delete', value: 'delete', icon: icons.trash, destructive: true }]} onSelect={(value) => console.log(value)}>
      <T>Hold me, or right click</T>
    </ContextMenu>
    <Popover title='Share' content={(close) => <Button title='Copy the link' icon={icons.copy} onPress={close} />}>
      <Icon name={icons.share} />
    </Popover>
    <Tooltip text='Shown while it is held' placement='bottom'>
      <Icon name={icons.circleHelp} />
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
| `ContextMenu` | the same menu for a long press (a right click on desktops and the web) on its children, such as a row of a list: `items`, `onSelect`, `onOpen`, `width`, `disabled` |
| `Popover` | anything in a bubble next to its children: `content(close)`, `title`, `trigger` (`'press'` default, `'longPress'`, `'hover'`), `placement`, `align`, `width`, `arrow` (default true), `onClose`; `open` with `onOpenChange` shows it by a signal |
| `showPopover(rect, content, options?)` | the bubble at a rectangle of the window; returns the function that closes it. The options (`PopoverOptions`) are those of `Popover`, and `mask: false` (nothing over the page that closes it when pressed) |
| `Tooltip` | a hint while the children are held (`trigger='press'`: pressed), and when the mouse rests on them; `text`, `placement`, `ms` |
| `TourTarget` / `startTour(steps)` | cards that point at targets one after another: `target` (the `id` of a `TourTarget`; without it the card is in the middle), `title`, `text`, `placement`, `before` (e.g. scroll there); `true` when the tour went to the end |

## Windows

```tsx
import { Button, openWindow, T } from 'lupine.native.components';

export const Tools = () => (
  <Button title='Window' onPress={() => openWindow({ title: 'Tools', x: 40, y: 80, width: 300, height: 200, content: (close) => <T onPress={close}>Close me</T> })} />
);
```

`openWindow` opens a window over the pages that is moved by its title and resized at its corner; the last one touched is in front. Options: `title`, `content(close)`, `footer`, `x`, `y`, `width`, `height`, `minWidth`, `minHeight`, `resizable` (default true), `modal` (the pages behind it are dimmed and can't be touched), `onClose`. It returns a function that closes it. `FloatingWindow` (`visible` and the same options, children as content) shows one while a signal says so.

## An overlay of your own

```tsx
import { View } from 'lupine.native.core';
import { col, openOverlay } from 'lupine.native.components';

export const dim = () =>
  openOverlay((remove) => <View onPress={remove} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: col('mask') }} />);
```

`openOverlay(render)` puts anything over everything else and returns the function that removes it. `openSoft((shown, close) => ...)` does the same with a `shown()` signal for a fade in and out. `placeNear(anchor, size, area, placement)` computes where a box next to a rectangle fits.
