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

## Button groups

```tsx
import { createSignal, View } from 'lupine.native.core';
import { ButtonGroup, SplitButton } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Editor = () => {
  const [view, setView] = createSignal<string | null>('week');
  return (
    <View style={{ gap: 12 }}>
      <ButtonGroup value={view} onChange={setView} items={[{ key: 'day', title: 'Day' }, { key: 'week', title: 'Week' }, { key: 'month', title: 'Month' }]} />
      <ButtonGroup
        kind='outline'
        size='small'
        items={[
          { key: 'undo', title: 'Undo', icon: icons.undo, onPress: () => {} },
          { key: 'redo', title: 'Redo', icon: icons.redo, disabled: true },
          { key: 'copy', icon: icons.copy, onPress: () => {} },
        ]}
      />
      <SplitButton
        title='Save'
        icon={icons.save}
        onPress={() => console.log('save')}
        items={[{ label: 'Save as…', value: 'as' }, { label: 'Export', value: 'export', disabled: true }]}
        onSelect={(value) => console.log(value)}
      />
    </View>
  );
};
```

| Name | Props |
| --- | --- |
| `ButtonGroup` | buttons joined into one row, only the outer corners are round: `items` (`key`, `title`, `icon`, `disabled`, `onPress`), `value` with `onChange(key)` (one of them is selected: a choice that looks like buttons), `kind` (`'secondary'` default, `'outline'`, `'primary'`), `size`, `block` (the whole width, shared), `vertical`, `style` |
| `SplitButton` | a main action and an arrow beside it that opens a menu of more: `title`, `icon`, `onPress`, `items` (as in `PopupMenu`: `label`, `value`, `icon`, `destructive`, `disabled`), `onSelect(value)`, `kind` (`'primary'` default), `size`, `disabled`, `loading`, `menuWidth`, `style` |

## Toggles

```tsx
import { createSignal, View } from 'lupine.native.core';
import { Toggle, ToggleGroup } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Toolbar = () => {
  const [marks, setMarks] = createSignal<string[]>(['bold']);
  const [align, setAlign] = createSignal<string | null>('left');
  return (
    <View style={{ gap: 12 }}>
      <Toggle icon={icons.star} title='Starred' kind='outline' onChange={(on) => console.log(on)} />
      <ToggleGroup multiple value={marks} onChange={setMarks} items={[{ key: 'bold', icon: icons.bold }, { key: 'italic', icon: icons.italic }, { key: 'underline', icon: icons.underline }]} />
      <ToggleGroup required attached kind='outline' value={align} onChange={setAlign} items={[{ key: 'left', icon: icons.alignLeft }, { key: 'center', icon: icons.alignCenter }, { key: 'right', icon: icons.alignRight }]} />
    </View>
  );
};
```

| Name | Props |
| --- | --- |
| `Toggle` | a button that stays pressed until it is pressed again: `pressed` with `onChange(pressed)`, or `defaultPressed`; `icon`, `title`, `kind` (`'ghost'` default: no line until pressed, `'outline'`), `size`, `disabled`, `style` |
| `ToggleGroup` | toggles of one choice (`value` is a key or `null`) or, with `multiple`, of many (`value` is a list of keys): `items` (`key`, `title`, `icon`, `disabled`), `value` with `onChange`, or `defaultValue`; `required` (one stays pressed), `attached` (joined like a `ButtonGroup`), `gap`, `kind`, `size`. The testID of a toggle is `<testID>-<key>` |

A `ButtonGroup` with `value` looks like buttons and always has one chosen; a `ToggleGroup` is for a toolbar: marks that are on or off.

<img src="/lupine.js/assets/doc/demo/toggle.png" width="300" alt="Toggle, ToggleGroup">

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
import { createSignal, View } from 'lupine.native.core';
import { Avatar, AvatarGroup, Badge, Card, col, EmptyView, Icon, Skeleton, T } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const team = [{ name: 'Ada Lovelace' }, { name: 'Alan Turing' }, { name: 'Grace Hopper' }, { name: 'Linus Torvalds' }, { name: 'Barbara Liskov' }];

export const People = () => {
  const [unread, setUnread] = createSignal(3);
  return (
    <>
      <Card onPress={() => setUnread(0)} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <Avatar name='Ada Lovelace' src='https://example.com/ada.jpg' color='auto' status='online' />
        <T kind='subtitle' style={{ flex: 1 }}>Ada</T>
        <Badge count={unread} />
      </Card>
      <View style={{ flexDirection: 'row', gap: 18 }}>
        <Badge count={120}><Icon name={icons.mail} size={28} /></Badge>
        <Badge dot><Icon name={icons.messageCircle} size={28} /></Badge>
        <Badge text='new' color={col('success')}><Icon name={icons.gift} size={28} /></Badge>
        <Avatar icon={icons.user} size='lg' shape='square' />
      </View>
      <AvatarGroup items={team.map((x) => ({ ...x, color: 'auto' as const }))} max={4} onMore={() => {}} />
      <Skeleton width='60%' height={16} />
      <EmptyView icon={icons.folder} title='No files' action='New' onAction={() => {}} />
    </>
  );
};
```

| Name | Props |
| --- | --- |
| `Card` | `onPress`, `style`: a raised box with padding; with a cover, a title or actions it has parts (see [Cards with parts](#cards-with-parts)) |
| `Badge` | `count` (above `max`, default 99, it is "99+"; 0 shows nothing unless `showZero`), `text` (a short text instead of a number), `dot`, `status`, `color` (default the error color), `visible`, `style` |
| `Avatar` | `name` (the initials), `src` (a picture; the initials while it loads and when it fails), `icon` (instead of the initials), `size` (`'sm'` 32, `'md'` 40, `'lg'` 56, `'xl'` 72, or a number), `shape` (`'circle'`, `'square'`), `color` (`'auto'`: one of 8 colors chosen by the name), `textColor`, `status`, `ring`, `onPress` |
| `AvatarGroup` | `items` (props of `Avatar`) over each other; after `max` (4) a "+3" that calls `onMore`; `size`, `shape` |
| `Skeleton` | `width`, `height`, `radius`, `circle` (round, 40 wide by default), `animation` (`'pulse'` default, `'shimmer'`, `'none'`): a placeholder while data loads; ready-made shapes in [Loading](#loading) |
| `EmptyView` | `icon`, `title` (default "Nothing here"), `action` with `onAction` |

A `Badge` with children sits on their top right corner; `offset` (`[right, top]`) moves it from there. Without children it is a mark of its own, in a row or a list. `status` (`UserStatus`) is `'online'` (green), `'busy'` (red), `'away'` (orange) or `'offline'` (grey): a dot with a ring, on a `Badge` or at the bottom right of an `Avatar`. `ring` gives an `Avatar` a ring of the background color, as in a group.

<img src="/lupine.js/assets/doc/demo/display.png" width="320" alt="Avatar, AvatarGroup, Tag">

## Cards with parts

```tsx
import { createSignal } from 'lupine.native.core';
import { Avatar, Button, Card, IconButton, T, Tag } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Trips = () => {
  const [liked, setLiked] = createSignal(false);
  return (
    <>
      <Card
        cover='https://example.com/lisbon.jpg'
        title='Lisbon in spring'
        subtitle='3 days · 2 people'
        avatar={<Avatar name='Ada Lovelace' color='auto' />}
        extra={<IconButton name={icons.ellipsis} size={20} />}
        actions={[
          <Button size='small' kind='ghost' icon={icons.heart} selected={liked} title='Like' onPress={() => setLiked(!liked())} />,
          <Button size='small' kind='primary' title='Book' />,
        ]}
      >
        <T kind='secondary'>Trams up the hills and the river at sunset.</T>
      </Card>
      <Card icon={icons.bell} title='Notifications' subtitle='No body, only actions' actions={<Button size='small' title='Settings' />} />
      <Card title='Only a title' extra={<Tag tone='success' label='New' />}>
        <T>And some text under it.</T>
      </Card>
    </>
  );
};
```

With only children a `Card` is one box with padding. With any of these props it has parts, from the top:

| Prop | Meaning |
| --- | --- |
| `cover` | a picture at the top: its address (`coverHeight` high, default 160), or anything (a `Picture`, a `Carousel`) |
| `title` `subtitle` | the header |
| `avatar` / `icon` | left of the title: an `Avatar` or anything / an icon in a circle |
| `extra` | right of the title: a button, a tag, a menu |
| children | the body, under the header |
| `actions` | at the bottom on the right, under a line: buttons |
| `onPress` `style` `bodyStyle` | a press on the card; the style of the card and of its body |

<img src="/lupine.js/assets/doc/demo/card-parts.png" width="320" alt="Card with a cover, a title, an avatar and actions">

## Tags and alerts

```tsx
import { createSignal, View } from 'lupine.native.core';
import { Alert, Tag, Toast } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Order = () => {
  const [tags, setTags] = createSignal(['design', 'web']);
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Tag label='Paid' tone='success' icon={icons.circleCheck} />
        <Tag label='Pending' tone='warning' />
        <Tag label='HOT' tone='error' kind='solid' size='small' round />
        <Tag label='Beta' tone='#7048e8' kind='outline' />
        {() => tags().map((name) => <Tag label={name} tone='primary' onClose={() => setTags(tags().filter((x) => x !== name))} />)}
      </View>
      <Alert kind='info' text='A new version is ready.' action={{ label: 'Update', onPress: () => Toast.info('Update') }} />
      <Alert kind='warning' title='No connection' text='Changes are kept and sent later.' bar />
      <Alert kind='error' title='Payment failed' text='The card was declined.' closable />
    </View>
  );
};
```

| Name | Props |
| --- | --- |
| `Tag` | a small label that shows something (a state, a category): `label`, `tone`, `kind` (`'soft'` default, `'solid'`, `'outline'`), `size` (`'small'`, `'medium'`), `icon`, `round`, `onClose` (an x), `onPress`, children |
| `Alert` | a note in the page: `kind` (`'info'` default, `'success'`, `'warning'`, `'error'`, each with its icon), `title`, `text`, `icon` (another one, or `false`), `action`, `closable` with `onClose`, `visible`, `bar`, `color`, children below the text |

To choose, use `Chips` ([Forms](forms)), not tags. An `Alert` stays in the page; a `Banner` comes from the top and a `Toast` goes away by itself ([Overlays](overlays)). Its `action` is `{ label, onPress }` (a button at the right) or anything; `closable` adds an x, and it hides itself unless `visible` is given; `bar` draws a line of the color at the left instead of a border.

A `Tone` is `'default'`, `'primary'`, `'success'`, `'info'`, `'warning'`, `'error'` or any color. `toneColors(tone)` returns its `[strong color, light background]` in the current theme, for controls of your own.

## Icon tiles and markers

```tsx
import { View } from 'lupine.native.core';
import { IconTile, Marker } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Run = () => (
  <View style={{ gap: 12 }}>
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <IconTile icon={icons.shield} tone='success' />
      <IconTile icon={icons.zap} tone='warning' variant='solid' shape='circle' />
      <IconTile icon={icons.sparkles} tone='#7048e8' variant='gradient' size='large' />
    </View>
    <Marker kind='divider' text='Today' />
    <Marker status='success' text='Tests passed' meta='2.4 s' />
    <Marker status='running' text='Building' />
    <Marker status='error' text='Upload failed' meta='12:03' onPress={() => console.log('details')} />
  </View>
);
```

| Name | Props |
| --- | --- |
| `IconTile` | an icon on a tile of color, at the start of a row, for a feature or a figure: `icon`, `tone` (default `'primary'`), `variant` (`'soft'` default, `'solid'`, `'outline'`, `'gradient'`), `size` (`'small'` 32, `'medium'` 44, `'large'` 56, `'xlarge'` 72 or a number), `shape` (`'rounded'` default, `'circle'`, `'square'`), `onPress` |
| `Marker` | a line of state in a log or a run (an icon, the text, `meta` on the right): `text`, `status` (`'neutral'` default, `'info'`, `'success'`, `'warning'`, `'error'`, `'running'` (it turns), `'pending'`), `icon` (another one), `meta`, `onPress`; with `kind='divider'` the text sits between two lines |

<img src="/lupine.js/assets/doc/demo/icontile.png" width="300" alt="IconTile"> <img src="/lupine.js/assets/doc/demo/marker.png" width="300" alt="Marker">

## Countdowns and texts

```tsx
import { createSignal, View } from 'lupine.native.core';
import { Button, Countdown, createCountdown, Highlight, Marquee, NoticeBar, TextEllipsis } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const News = (p: { title: string; article: string }) => {
  const [query] = createSignal('signal fast');
  const code = createCountdown({ ms: 30000, paused: true }); // the button can be pressed again after 30 s
  return (
    <>
      <NoticeBar text='The shop is closed from December 30 to January 3. Orders made in that time are sent on January 4.' closable />
      <NoticeBar tone='primary' icon={icons.bell} items={['Ada ordered 2 books', 'Alan left a review']} onPress={(index) => console.log(index)} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#16243a' }}>
        <Marquee text={p.title} fade='#16243a' style={{ flex: 1 }} textStyle={{ color: '#ffffff' }} />
      </View>
      <Countdown to={new Date(2027, 0, 1)} format='D [days] HH:mm:ss' blocks />
      <Countdown ms={90000} format='mm:ss' onEnd={() => console.log('time is up')} />
      <Button
        title={() => (code.running() ? `Send again in ${code.parts().seconds} s` : 'Send code')}
        disabled={code.running}
        onPress={() => (code.reset(), code.start())}
      />
      <TextEllipsis text={p.article} lines={3} />
      <Highlight text={p.article} words={() => query().split(/\s+/)} />
    </>
  );
};
```

| Name | Props |
| --- | --- |
| `Countdown` | the time left to `to` (a `Date` or a time in ms) or for `ms`: `format`, `blocks` (each number in a box: `blockColor`, `blockStyle`, `color`), `millisecond` (it changes with every frame), `paused`, `onEnd`, `ref` (`start`, `pause`, `reset`), `style` |
| `createCountdown(options)` | the same as signals: `remaining()` (ms), `parts()` (`days`, `hours`, `minutes`, `seconds`, `ms`), `running()`, `ended()`, and `start()`, `pause()`, `reset()` |
| `TextEllipsis` | `text` cut to `lines` (2), with "more" and "less" only when it is longer: `expandText`, `collapseText`, `toggleAlign` (`'right'` default), `expanded` with `onToggle`, `style`, `toggleStyle` |
| `Highlight` | `text` with `words` marked (a word, a list, or a signal: a search): `caseSensitive`, `color`, `backgroundColor`, `markStyle`, `numberOfLines`, `onPressMark(word)` |
| `NoticeBar` | a bar with a notice: `text`, or `items` that come one after another (`interval` 3000 ms); `tone` (default `'warning'`), `icon` (or `false`), `color`, `background`, `wrap`, `scrollable`, `speed`, `delay`, `loop`, `closable`, `onClose`, `visible`, `link` (a chevron), `onPress(index)`, `right` |
| `Marquee` | one line that moves left only when it doesn't fit: `text`, `speed` (30 points a second), `pause` (1800 ms at its start before each pass), `gap` (twice the font size), `fade` (the color behind it, `#rrggbb`: the edges fade into it), `running` (`false` stops it at its start), `textStyle`, `style` (the box) |

A `Countdown` starts at once unless `paused`. Its `format` (default `'HH:mm:ss'`) has `D` days, `H` hours, `m` minutes, `s` seconds and `S` tenths (`SS` hundredths, `SSS` ms); two letters pad to two digits and `[text]` is text. A unit that isn't in the format goes into the next smaller one: `'mm:ss'` of two hours is `120:00`. `format` may also be a function that gets the parts and returns the text. `formatCountdown('HH:mm:ss', 3723000)` is `'01:02:03'`.

A long text in a `NoticeBar` scrolls when it is wider than the bar (`scrollable`: `'auto'` default, `true` always, `false` cuts it with …), at `speed` px per second (50) after `delay` ms (1000), again and again unless `loop={false}`. `wrap` shows all of it on several lines.

A `Marquee` is a title that doesn't fit, such as the name of a song in a header: it rests at its start, moves to its end, and its start comes right behind it again after `gap`. A text that fits stays still. The text doesn't make the box wider, so in a row give it `flex: 1` (or a width). While `running` is `false` (its page isn't on screen, say) and while the app is in the background it stands at its start; with the system's "reduce motion" it doesn't move. The platform moves it (`repeat`), with no JavaScript in its frames.

## Progress and ratings

```tsx
import { createSignal, Spinner } from 'lupine.native.core';
import { Progress, ProgressRing, Stars, T } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Status = () => {
  const [value] = createSignal(0.4); // 0 to 1
  return (
    <>
      <Progress value={value} />
      <Progress value={value} striped animated />
      <Progress value={value} showValue='inside' />
      <Progress value={value} steps={5} showValue format={(v) => `${Math.round(v * 5)} / 5`} />
      <ProgressRing value={value} showValue />
      <ProgressRing value={value} size={80}>
        <T kind='caption'>Uploading</T>
      </ProgressRing>
      <Stars value={3.5} />
      <Stars value={4} icon={icons.heart} color='#ff2d55' />
      <Spinner />
    </>
  );
};
```

| Name | Props |
| --- | --- |
| `Progress` | a bar: `value` (0 to 1), `color`, `trackColor`, `height` (6; 10 striped, 18 with the value inside), `striped` (slanted stripes; `animated`: they move), `showValue` (the percent after the bar, or `'inside'`: on the filled part), `format(value)` (that text), `steps` (so many segments, those up to the value filled), `style` |
| `ProgressRing` | a ring: `value`, `size` (64), `width` (6), `color`, `trackColor`, `showValue` (the percent in the middle), `format`, children in the middle instead |
| `Stars` | parts of stars: `value`, `max` (5), `size` (22), `color`, `emptyColor`, `icon` (another shape, such as `icons.heart`); with `onChange` it is an input (`allowHalf`, `readonly`), see [Forms](forms) |

`Spinner` is a primitive of lupine.native.core; more kinds of spinners are below.

## Loading

```tsx
import { createSignal } from 'lupine.native.core';
import { Card, col, LoadingOverlay, LoadingSpinner, SkeletonPreset, T } from 'lupine.native.components';

export const Orders = () => {
  const [busy, setBusy] = createSignal(true);
  return (
    <>
      <LoadingSpinner kind='dots' size='large' color={col('success')} />
      <LoadingOverlay loading={busy} text='Loading…'>
        <Card><T>12 new orders</T></Card>
      </LoadingOverlay>
      <SkeletonPreset kind='avatar' lines={2} animation='shimmer' loading={busy}>
        <T>Ada Lovelace wrote the first program.</T>
      </SkeletonPreset>
      <SkeletonPreset kind='list' rows={3} />
    </>
  );
};
```

| Name | Props |
| --- | --- |
| `LoadingSpinner` | `kind` (`'ring'` default, `'dots'`, `'bars'`, `'pulse'`, or `'native'`: the `Spinner` of the platform), `size` (`'small'`, `'medium'`, `'large'` or a number), `color` (default the primary color), `speed` (ms of one round), `style` |
| `LoadingOverlay` | its children, covered with a spinner and a `text` while `loading`; nothing in it can be pressed then. Also `kind`, `size`, `style` |
| `SkeletonPreset` | skeletons in the shape of what comes: `kind` (`'avatar'`, `'list'`, `'card'`, `'paragraph'` default), `rows` (of a list), `lines`, `animation`; with `loading` the children come when it is false |

A thin bar at the top of the window while a page loads is `LoadingBar` ([Overlays](overlays)); `Shimmer` puts the light of `animation='shimmer'` over anything ([Motion](motion)).

## Results

```tsx
import { Button, Result } from 'lupine.native.components';

export const Paid = () => (
  <Result
    status='success'
    title='Payment done'
    text='A receipt has been sent to your mail.'
    actions={[<Button kind='primary' title='Back home' />, <Button title='Details' />]}
  />
);

export const NotFound = () => <Result status='404' text='The page doesn’t exist, or it was moved.' />;
```

`Result` is the end of something on a whole page: a big icon, a `title`, a `text`, `actions` (buttons) and `extra` (details below them). `status` is `'success'`, `'error'`, `'info'` (default), `'warning'`, or `'403'`, `'404'`, `'500'`: those show the number and a title of their own, in the current language. `icon` replaces the icon.

## Copy

```tsx
import { CopyButton } from 'lupine.native.components';

export const Code = () => <CopyButton text='ABC-123' label='Copy' />;
```

`CopyButton` puts `text` on the clipboard and shows "Copied" for a moment; without `label` it is only an icon (`size`, `color`).
