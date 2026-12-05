---
title: Buttons and display
---

# Buttons and display

## Buttons

```tsx
import { createSignal, View } from 'lupine.native.core';
import { Button, Fab, FloatingIconMenu, IconButton } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const Buttons = () => {
  const [busy, setBusy] = createSignal(false);
  return (
    <View style={{ gap: 8, flex: 1 }}>
      <Button title='Save' kind='primary' icon={icons.check} loading={busy} onPress={() => setBusy(true)} />
      <Button title='Cancel' kind='outline' size='small' />
      <Button title='Delete' kind='destructive' block disabled={busy} />
      <IconButton name={icons.settings} onPress={() => {}} />
      <Fab icon={icons.plus} label='New' onPress={() => {}} />
      <FloatingIconMenu at={{ left: 20, bottom: 20 }} items={[{ key: 'photo', icon: icons.camera, label: 'Photo', onPress: () => {} }]} />
    </View>
  );
};
```

`kind`: `primary secondary outline ghost destructive`; `size`: `small medium large`. `Fab` and `FloatingIconMenu` are the last child of a page.

`selected` keeps a button pressed, for a toggle: `<Button title='Play' selected={playing} icon={() => (playing() ? icons.pause : icons.play)} onPress={() => setPlaying(!playing())} />` (`IconButton` has it, too). `href` makes it a link: a path of the app opens its page (`router.push`), an address with a scheme opens the browser (`openURL`); on the web it is an `<a href>`, so a click with a modifier key opens a new tab. `Row` and `T` take `href`, too.

## Texts and icons

```tsx
import { Icon, T } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const Texts = () => (
  <>
    <T kind='title'>Title</T>
    <T kind='secondary' numberOfLines={2}>Description</T>
    <Icon name={icons.star} size={20} fill color='#f2a600' />
  </>
);
```

`kind`: `title subtitle body secondary caption`. The icons are those of `lupine.core/icons` (see [Icons](../native/canvas)).

## Cards, badges, nothing

```tsx
import { Avatar, Badge, Card, EmptyView, Skeleton, Stars, T } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const Show = () => (
  <>
    <Card onPress={() => {}} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
      <Avatar name='Ada Lovelace' size={44} />
      <T kind='subtitle'>Ada</T>
      <Badge count={3} />
    </Card>
    <Skeleton width='60%' height={16} />
    <Stars value={3.5} />
    <EmptyView icon={icons.folder} title='No files' action='New' onAction={() => {}} />
  </>
);
```

## Progress

```tsx
import { createSignal, Spinner } from 'lupine.native.core';
import { Progress, ProgressRing, T } from 'lupine.native.components';

const Loading = () => {
  const [value] = createSignal(0.4); // 0 to 1
  return (
    <>
      <Progress value={value} height={6} />
      <ProgressRing value={value} size={64}>
        <T kind='caption'>{() => `${Math.round(value() * 100)}%`}</T>
      </ProgressRing>
      <Spinner />
    </>
  );
};
```

## Copy

```tsx
import { CopyButton } from 'lupine.native.components';

const Code = () => <CopyButton text='ABC-123' label='Copy' />;
```
