---
title: Layout
---

# Layout

## Pages

```tsx
import { createSignal, Switch } from 'lupine.native.core';
import { IconButton, router, Row, Screen, Section } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

export const Settings = () => {
  const [push, setPush] = createSignal(true);
  return (
    <Screen title='Settings' onBack={router.back} grouped right={<IconButton name={icons.circleHelp} onPress={() => router.push('/help')} />}>
      <Section title='General'>
        <Row label='Language' value='English' icon={icons.languages} onPress={() => router.push('/language')} />
        <Row label='Notifications' icon={icons.bell} iconColor='#e5383b' right={<Switch value={push} onValueChange={setPush} />} />
        <Row label='Website' href='https://example.com' />
      </Section>
      <Section>
        <Row label='Sign out' destructive onPress={() => router.navigate('/')} />
      </Section>
    </Screen>
  );
};
```

`Screen` is a page: a title bar, then content that scrolls. On wide windows the content is a column of at most 960 px in the middle, and when the keyboard opens the focused field scrolls into view.

| `Screen` prop | Meaning |
| --- | --- |
| `title` `onBack` `right` | the title bar: its text, a back button, what is on the right |
| `header` | a header of your own instead of the title bar |
| `padded` | 16 px around the content |
| `grouped` | the grey background for `Section`s |
| `onRefresh` `refreshing` | pull to refresh |

`Header` is the title bar alone (`title`, `onBack`, `left`, `right`). `Section` groups rows on a card (`title` above it), with lines between them. `Row` props: `label`, `value` (grey, on the right), `icon` with `iconColor`, `right` (a switch, a badge), `onPress`, `href`, `chevron` (shown by default when the row can be pressed), `destructive`, and children below the label (a slider). `Line` is a separator (see [Dividers](#dividers)).

`href` makes a row a link: a path of the app opens its page (`router.push`), an address with a scheme (`https:`, `mailto:`) opens outside; on the web it is an `<a href>`, so a middle click opens a new tab. `T` and `Button` take `href` too.

<img src="/lupine.js/assets/doc/demo/screen-rows.png" width="240" alt="Screen, Section, Row">

## Wide and narrow

```tsx
import { Card, Columns, Grid, isWide, screenSize, ShowWhen, T } from 'lupine.native.components';

export const Dashboard = () => (
  <>
    <Grid minWidth={160} gap={12}>
      {['Sales', 'Orders', 'Visits'].map((name) => <Card><T>{name}</T></Card>)}
    </Grid>
    <Columns flex={[2, 1]} gap={16}>
      <Card><T>Main</T></Card>
      <Card><T>Beside it on wide windows, below it on phones</T></Card>
    </Columns>
    <ShowWhen wide fallback={<T>narrow</T>}>
      <T>wide</T>
    </ShowWhen>
    <T>{() => `${screenSize()} ${isWide()}`}</T>
  </>
);
```

| Name | Meaning |
| --- | --- |
| `Grid` | cells of one width: as many columns as fit `minWidth` (default 160), or a fixed `columns`; `gap` |
| `Columns` | children side by side on wide windows, stacked on phones; `flex` are their shares, `gap`, `wide` (a function of your own instead of the CSS breakpoint) |
| `ShowWhen` | children when `wide`, `narrow`, or the width is between `from` and `to`; else `fallback` |
| `screenSize()` | `'phone'` (up to 767 px), `'tablet'` (up to 991 px) or `'desktop'`: the breakpoints of lupine.web pages |
| `isWide()` | wider than 767 px |

`Columns` (and `NavBar`, `Pages side`) choose by CSS media queries on the web, so a page that the server renders is right at once. `isWide()`, `screenSize()` and `ShowWhen` read the window size.

## Two panes

```tsx
import { Splitter, T } from 'lupine.native.components';

export const Mail = () => (
  <Splitter size='30%' min={160} minOther={240} onChange={(size) => console.log(size)} first={<T>Folders</T>} second={<T>Messages</T>} style={{ flex: 1 }} />
);
```

The bar between the panes is dragged. `size` is pixels or a percentage of the first pane (default `'50%'`), `vertical` stacks the panes, `min`, `max` and `minOther` limit it, and `onChange` gets the size after a drag, in the same unit.

## A drawer

```tsx
import { createSignal } from 'lupine.native.core';
import { Button, DrawerLayout, T } from 'lupine.native.components';

export const WithDrawer = () => {
  const [open, setOpen] = createSignal(false);
  return (
    <DrawerLayout open={open} onChange={setOpen} kind='push' width={280} drawer={<T>Menu</T>}>
      <Button title='Menu' onPress={() => setOpen(true)} />
    </DrawerLayout>
  );
};
```

On wide windows the drawer stays beside the page (`permanent`, default `isWide`); on phones it slides over the page (`kind='over'`, the default) or pushes it aside (`'push'`). It can be dragged from the edge, a touch on the dimmed page or the back button closes it. `side='right'` puts it on the right.

<img src="/lupine.js/assets/doc/templates/responsive-starter-ios-14-drawer.png" width="220" alt="A drawer in the responsive-starter template">

## Headers that move

```tsx
import { Image, View } from 'lupine.native.core';
import { Header, ParallaxHeader, router, ScrollHideHeader, T } from 'lupine.native.components';

export const Article = () => (
  <ParallaxHeader title='Hello' height={240} onBack={router.back} background={<Image src='https://example.com/cover.jpg' style={{ width: '100%', height: '100%' }} />}>
    <T style={{ padding: 16 }}>...</T>
  </ParallaxHeader>
);

export const Feed = () => (
  <ScrollHideHeader header={<Header title='Feed' />}>
    <View style={{ height: 2000 }} />
  </ScrollHideHeader>
);
```

`ParallaxHeader` (`background`, `height` default 240, `title`, `onBack`, `right`, `foreground`): the picture moves slower than the page, grows when pulled down and turns into a title bar when scrolled away. `ScrollHideHeader` (`header`, `headerHeight`, and the props of a `ScrollView`) hides the header while you scroll down and shows it again when you scroll up.

## Dividers

```tsx
import { View } from 'lupine.native.core';
import { col, Divider, Line, T } from 'lupine.native.components';

export const Parts = () => (
  <>
    <Divider />
    <Divider text='or' />
    <Divider text='Details' align='left' dashed />
    <Divider thickness={2} color={col('primary')} />
    <View style={{ flexDirection: 'row', alignItems: 'center', height: 24 }}>
      <T href='/docs'>Docs</T>
      <Divider vertical />
      <T href='/source'>Source</T>
    </View>
    <Line dashed />
  </>
);
```

| Name | Props |
| --- | --- |
| `Divider` | a line between parts, with space around it: `text` (or children) in the line, `align` (`'center'` default, `'left'`, `'right'`), `vertical` (as high as its row), `dashed`, `color`, `thickness`, `spacing` (12 above and below, 8 beside a vertical one), `style`, `textStyle` |
| `Line` | the line alone, without space: `vertical`, `dashed`, `color` (default the separator color), `thickness` (1), `style` |

## Columns of different heights

```tsx
import { createSignal, View } from 'lupine.native.core';
import { Masonry, T } from 'lupine.native.components';

export const Notes = () => {
  const [notes] = createSignal([{ text: 'Short' }, { text: 'A longer note that takes several lines' }, { text: 'Middle' }]);
  return (
    <>
      <Masonry items={notes} columns={2} gap={8} render={(note) => <T style={{ padding: 10 }}>{note.text}</T>} />
      <Masonry minWidth={100}>
        <View style={{ height: 60 }} />
        <View style={{ height: 120 }} />
        <View style={{ height: 80 }} />
      </Masonry>
    </>
  );
};
```

`Masonry` puts each item into the shortest column (a waterfall). The items are measured, so they may have any height. Props: `items` with `render(item, index)`, or children; `columns` (a number or a signal), or as many as fit `minWidth` (150); `gap` (10); `style`. The items of `items` tell themselves apart, so no two may be equal.

<img src="/lupine.js/assets/doc/demo/masonry.png" width="300" alt="Masonry">

## Edges that fade, headers that stick

```tsx
import { col, ScrollShadow, Sticky, StickyScrollView, T } from 'lupine.native.components';

export const Lists = () => (
  <>
    <ScrollShadow style={{ height: 180 }}>
      {Array.from({ length: 20 }, (_, i) => <T style={{ padding: 8 }}>{`Row ${i + 1}`}</T>)}
    </ScrollShadow>
    <StickyScrollView style={{ height: 300 }}>
      <T>Each header stays at the top until the next one pushes it away.</T>
      <Sticky style={{ padding: 8, backgroundColor: col('primaryBg') }}><T>Fruit</T></Sticky>
      <T>Apple</T>
      <T>Banana</T>
      <Sticky style={{ padding: 8, backgroundColor: col('primaryBg') }}><T>Bread</T></Sticky>
      <T>Rye</T>
    </StickyScrollView>
  </>
);
```

`ScrollShadow` is a `ScrollView` whose edges fade where there is more to scroll to: top and bottom, or left and right with `horizontal`. `size` is the length of the fade (28), `color` what is behind it (default the background of the theme; on a card `col('bgElevated')`). Like a `ScrollView`, it needs a height.

`StickyScrollView` is a `ScrollView` in which its `Sticky` children (those directly in it) stay at the top while you scroll past them, until the next one pushes them away. The one that sticks is drawn a second time over the top, so what is in it is made twice. A `Sticky` has the background of the theme; `style` changes it.

## A table of contents

```tsx
import { ScrollView, View } from 'lupine.native.core';
import { Anchor, AnchorTarget, createAnchor, T } from 'lupine.native.components';

const parts = [
  { id: 'intro', title: 'Intro' },
  { id: 'usage', title: 'Usage' },
  { id: 'props', title: 'Props', level: 1 },
];

export const Guide = () => {
  const anchor = createAnchor({ onChange: (id) => console.log(id) });
  return (
    <View style={{ flex: 1, flexDirection: 'row' }}>
      <Anchor anchor={anchor} items={parts} style={{ width: 120 }} />
      <ScrollView {...anchor.scroll} style={{ flex: 1 }}>
        {parts.map((part) => (
          <AnchorTarget anchor={anchor} id={part.id} style={{ padding: 12 }}>
            <T kind='subtitle'>{part.title}</T>
            <T>...</T>
          </AnchorTarget>
        ))}
      </ScrollView>
    </View>
  );
};
```

| Name | Meaning |
| --- | --- |
| `createAnchor({ offset?, onChange? })` | connects a `ScrollView` (`{...anchor.scroll}`: `ref`, `onScroll`, `onLayout`) with its parts: `active()` (the id of the part shown), `scrollTo(id, animated?)`, `measure()` (after the parts changed their layout). `offset`: px from the top where a part counts as reached (a header over the page) |
| `AnchorTarget` | a part of the page, anywhere in that scroll view: `anchor`, `id`, `style` |
| `Anchor` | the links: `anchor`, `items` (`id`, `title`, `level` 0 to 2: further in), `horizontal` (a row that scrolls instead of a column with a line on the left), `style` |

A press on a link scrolls to its part. While you scroll, the part at the top is marked; at the end of the page, the last one.

## What fits in a row

```tsx
import { Avatar, col, OverflowList, Tag } from 'lupine.native.components';

const tags = ['design', 'web', 'mobile', 'native', 'signals', 'themes', 'charts'];
const people = ['Ada Lovelace', 'Alan Turing', 'Grace Hopper', 'Linus Torvalds', 'Barbara Liskov'];

export const Labels = () => (
  <>
    <OverflowList items={tags} render={(tag) => <Tag label={tag} />} onMore={(hidden) => console.log(hidden)} />
    <OverflowList items={people} gap={4} render={(name) => <Avatar name={name} color='auto' size='sm' ring />} more={(n) => <Avatar name={`+ ${n}`} size='sm' ring color={col('separator')} />} />
  </>
);
```

`OverflowList` shows as many `items` as fit in its width and a "+N" pill for the rest, and follows changes of the width. Props: `items`, `render(item, index)`, `gap` (6), `more(hidden)` (another end instead of the pill), `onMore(items)` (a press on it gets the hidden items), `style`. Each item is made twice: once hidden, to measure it.

## The keyboard

`Screen` scrolls the focused field above the keyboard. For a page of your own use `KeyboardScrollView`: a `ScrollView` that does the same.

```tsx
import { KeyboardScrollView, TextField } from 'lupine.native.components';

export const Notes = () => (
  <KeyboardScrollView style={{ flex: 1 }}>
    <TextField label='Note' multiline />
  </KeyboardScrollView>
);
```

See also: [Navigation](navigation) for tabs and the router, [Styles](../native/style) for `media()` and flexbox.
