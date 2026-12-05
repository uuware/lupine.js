---
title: Buttons and display
---

# Buttons and display

## Buttons

```tsx
import { createSignal, View } from 'lupine.native.core';
import { Button, IconButton } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Buttons = () => {
  const [busy, setBusy] = createSignal(false);
  const [playing, setPlaying] = createSignal(false);
  return (
    <View style={{ gap: 8 }}>
      <Button title='Save' kind='primary' icon={icons.check} loading={busy} onPress={() => setBusy(true)} />
      <Button title='Cancel' kind='outline' size='small' />
      <Button title='Delete' kind='destructive' block disabled={busy} />
      <Button title='Play' selected={playing} icon={() => (playing() ? icons.pause : icons.play)} onPress={() => setPlaying(!playing())} />
      <Button title='Help' kind='ghost' href='/help' />
      <IconButton name={icons.settings} onPress={() => {}} />
    </View>
  );
};
```

| `Button` prop | Meaning |
| --- | --- |
| `title` `icon` | text and icon (both may be functions) |
| `kind` | `'primary'`, `'secondary'` (default), `'outline'`, `'ghost'`, `'destructive'` |
| `size` | `'small'`, `'medium'` (default), `'large'` |
| `onPress` `href` | what a press does; `href` makes it a link (a path of the app, or an address that opens outside) |
| `loading` `disabled` | it can't be pressed and is faded |
| `selected` | it stays pressed: a toggle |
| `block` | as wide as its parent |

`IconButton`: `name`, `onPress`, `size` (of the icon, default 22), `color`, `selected`.

<img src="/lupine.js/assets/doc/demo/buttons.png" width="320" alt="Button, IconButton">

## Floating buttons

```tsx
import { View } from 'lupine.native.core';
import { Fab, FloatingIconMenu } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Photos = () => (
  <View style={{ flex: 1 }}>
    {/* ...the page... */}
    <Fab icon={icons.plus} label='New' onPress={() => {}} />
    <FloatingIconMenu
      at={{ left: 20, bottom: 20 }}
      items={[
        { key: 'photo', icon: icons.camera, label: 'Photo', onPress: () => {} },
        { key: 'file', icon: icons.file, label: 'File', onPress: () => {} },
      ]}
    />
  </View>
);
```

Both go last in the page, so they lie over it. `Fab`: `icon`, `label` (a wide button), `onPress`, `at` (`{ top, left, right, bottom }`, default bottom right), `size` (56), `color`, `visible`. `FloatingIconMenu` opens into its `items` (`key`, `icon`, `label`, `onPress`, `color`) in a `direction` (`'up'` default, `'down'`, `'left'`, `'right'`); `icon` is that of the main button.

## Text and icons

```tsx
import { Icon, T } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Texts = () => (
  <>
    <T kind='title'>Title</T>
    <T kind='secondary' numberOfLines={2}>A description that is cut after two lines.</T>
    <T href='https://example.com'>A link</T>
    <Icon name={icons.star} size={20} fill color='#f2a600' />
  </>
);
```

`T` is a `Text` in the colors of the theme: `kind` is `'title'`, `'subtitle'`, `'body'` (default), `'secondary'` or `'caption'`; also `style`, `numberOfLines`, `href`, `onPress`. `Icon`: `name` (an icon of `lupine.core/icons`, see [Icons](../essentials/icons)), `size` (22), `color` (the text color), `fill`.

## Cards, badges, empty pages

```tsx
import { Avatar, Badge, Card, EmptyView, Skeleton, T } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const People = () => (
  <>
    <Card onPress={() => {}} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
      <Avatar name='Ada Lovelace' size={44} />
      <T kind='subtitle' style={{ flex: 1 }}>Ada</T>
      <Badge count={3} />
    </Card>
    <Skeleton width='60%' height={16} />
    <EmptyView icon={icons.folder} title='No files' action='New' onAction={() => {}} />
  </>
);
```

| Name | Props |
| --- | --- |
| `Card` | `onPress`, `style`: a raised box with padding |
| `Avatar` | `name` (the initials are shown), `size` (40) |
| `Badge` | `count` (99+ above 99), `style` |
| `Skeleton` | `width`, `height`, `radius`: a pulsing placeholder while data loads |
| `EmptyView` | `icon`, `title` (default "Nothing here"), `action` with `onAction` |

## Progress and ratings

```tsx
import { createSignal, Spinner } from 'lupine.native.core';
import { Progress, ProgressRing, Stars, T } from 'lupine.native.components';

export const Loading = () => {
  const [value] = createSignal(0.4); // 0 to 1
  return (
    <>
      <Progress value={value} height={6} />
      <ProgressRing value={value} size={64}>
        <T kind='caption'>{() => `${Math.round(value() * 100)}%`}</T>
      </ProgressRing>
      <Stars value={3.5} />
      <Spinner />
    </>
  );
};
```

`Progress`: `value` (0 to 1), `color`, `height` (6). `ProgressRing`: `value`, `size` (64), `width` (6), `color`, `trackColor`, children in the middle. `Stars` shows parts of stars (`value`, `max` 5, `size`, `color`); with `onChange` it is an input, see [Forms](forms). `Spinner` is a primitive of lupine.native.core.

## Copy

```tsx
import { CopyButton } from 'lupine.native.components';

export const Code = () => <CopyButton text='ABC-123' label='Copy' />;
```

`CopyButton` puts `text` on the clipboard and shows "Copied" for a moment; without `label` it is only an icon (`size`, `color`).
