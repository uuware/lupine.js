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
    <Screen title='Settings' onBack={router.back} grouped right={<IconButton name={icons.help} onPress={() => router.push('/help')} />}>
      <Section title='General'>
        <Row label='Language' value='English' icon={icons.language} onPress={() => router.push('/language')} />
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

`Header` is the title bar alone (`title`, `onBack`, `left`, `right`). `Section` groups rows on a card (`title` above it), with lines between them. `Row` props: `label`, `value` (grey, on the right), `icon` with `iconColor`, `right` (a switch, a badge), `onPress`, `href`, `chevron` (shown by default when the row can be pressed), `destructive`, and children below the label (a slider). `Line` is a separator.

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
