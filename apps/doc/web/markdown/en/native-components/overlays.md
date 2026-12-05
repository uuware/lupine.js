---
title: Overlays
---

# Overlays

`<OverlayHost />` has to be the last thing of the app.

## Messages and questions

```tsx
import { ActionSheet, Banner, Button, Loading, MessageBox, Toast } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const run = async () => {
  Toast.success('Saved');
  Banner.show({ title: 'New message', text: 'Hello', icon: icons.chat, onPress: () => {} });

  if (await MessageBox.confirm({ title: 'Delete', message: 'This can’t be undone', destructive: true })) {
    await Loading.during(new Promise((done) => setTimeout(done, 1000)), 'Please wait…');
  }
  const choice = await ActionSheet.select({
    title: 'Sort by',
    selected: 'date',
    options: [{ label: 'Date', value: 'date' }, { label: 'Name', value: 'name' }],
  }); // null if cancelled
  await MessageBox.alert({ message: String(choice) });
};
const Page = () => <Button title='Run' onPress={run} />;
```

With texts as `options` the result is the index (`-1` if cancelled), and a question with an input field is `MessageBox.prompt`:

```tsx
const index = await ActionSheet.select({ title: 'Photo', options: ['Take a photo', 'Choose one', 'Delete'], destructive: 2 });
const name = await MessageBox.prompt({ title: 'Name', value: 'Ann', placeholder: 'Your name', required: true }); // null if cancelled
```

While something takes a while, e.g. an upload, `showProgress` shows a box at the bottom; the page can still be used:

```tsx
const box = showProgress('photo.jpg');
await uploadFile(file, '/api/upload', { onProgress: (part) => box.set(part) }); // 0..1
box.close();
```

In a page of lupine.web (no `OverlayHost`) they make one of their own over the page, so a site can use them, too.

## Panels

Opened and closed by a signal:

```tsx
import { createSignal, View } from 'lupine.native.core';
import { BottomSheet, Button, Dialog, DragSheet, SideMenu, SlidePanel, T } from 'lupine.native.components';

const Page = () => {
  const [open, setOpen] = createSignal('');
  const close = () => setOpen('');
  return (
    <View style={{ flex: 1 }}>
      <Button title='Sheet' onPress={() => setOpen('sheet')} />
      <BottomSheet visible={() => open() === 'sheet'} onClose={close}>
        <View style={{ padding: 20 }}><T>...</T></View>
      </BottomSheet>
      <SlidePanel visible={() => open() === 'panel'} onClose={close} title='Settings'><T>...</T></SlidePanel>
      <SideMenu visible={() => open() === 'menu'} onClose={close}><T>...</T></SideMenu>
      <Dialog visible={() => open() === 'dialog'} onClose={close} title='Rate' buttons={[{ title: 'OK', kind: 'primary', onPress: close }]}>
        <T>...</T>
      </Dialog>
      <DragSheet heights={[0.15, 0.5, 0.9]} at={0} onChange={(index) => console.log(index)}><T>Drag to one of these heights</T></DragSheet>
    </View>
  );
};
```

## Menus, hints, tours

```tsx
import { View } from 'lupine.native.core';
import { Button, PopupMenu, startTour, T, Tooltip, TourTarget } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const Page = () => (
  <View>
    <PopupMenu items={[{ label: 'Edit', value: 'edit', icon: icons.edit }, { label: 'Delete', value: 'delete', destructive: true }]} onSelect={(value) => console.log(value)}>
      <T>⋯</T>
    </PopupMenu>
    <Tooltip text='Shown while it is held' placement='top'><T>?</T></Tooltip>
    <TourTarget id='save'><Button title='Save' /></TourTarget>
    <Button title='Tour' onPress={() => startTour([{ target: 'save', title: 'Save', text: 'Saves your work' }, { text: 'That’s all' }])} />
  </View>
);
```

## Windows

```tsx
import { Button, openWindow, T } from 'lupine.native.components';

const Page = () => <Button title='Window' onPress={() => openWindow({ title: 'Tools', x: 40, y: 80, width: 300, height: 200, resizable: true, content: (close) => <T>...</T> })} />;
```

## An overlay of your own

```tsx
import { View } from 'lupine.native.core';
import { openOverlay } from 'lupine.native.components';

const show = () =>
  openOverlay((remove) => <View onPress={remove} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)' }} />);
```
