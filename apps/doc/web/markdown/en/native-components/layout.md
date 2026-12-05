---
title: Layout
---

# Layout

## Pages

```tsx
import { createSignal, Switch } from 'lupine.native.core';
import { IconButton, router, Row, Screen, Section } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const Settings = () => {
  const [push, setPush] = createSignal(true);
  return (
    <Screen title='Settings' onBack={router.back} grouped right={<IconButton name={icons.help} onPress={() => {}} />}>
      <Section title='General'>
        <Row label='Language' value='English' icon={icons.language} onPress={() => router.push('/language')} />
        <Row label='Notifications' icon={icons.bell} iconColor='#e5383b' right={<Switch value={push} onValueChange={setPush} />} />
      </Section>
      <Section>
        <Row label='Sign out' destructive onPress={() => {}} />
      </Section>
    </Screen>
  );
};
```

`Screen` has a title bar and content that scrolls; in wide windows the content is a column in the middle, and it scrolls to the field when the keyboard comes. `padded` adds space, `grouped` has the background for sections, `onRefresh` is pull to refresh.

## Wide and narrow

```tsx
import { View } from 'lupine.native.core';
import { Card, Columns, Grid, isWide, screenSize, ShowWhen, T } from 'lupine.native.components';

const Page = () => (
  <>
    <Grid minWidth={160} gap={12}>
      {['A', 'B', 'C'].map((name) => <Card><T>{name}</T></Card>)}
    </Grid>
    <Columns flex={[2, 1]} gap={16}>
      <Card><T>Main</T></Card>
      <Card><T>Beside it, or below in narrow windows</T></Card>
    </Columns>
    <ShowWhen wide fallback={<T>narrow</T>}><T>wide</T></ShowWhen>
    <T>{() => `${screenSize()} ${isWide()}`}</T>
  </>
);
```

| | |
| --- | --- |
| `Grid` | cells of one width: as many columns as fit (`minWidth`), or `columns` |
| `Columns` | beside each other in wide windows, otherwise below |
| `screenSize()` | `phone` (≤ 767) `tablet` (≤ 991) `desktop`: `MediaQueryMaxWidth` of lupine.core, the breakpoints of the web pages |
| `isWide()` | wider than 767 (`MediaQueryMaxWidth.MobileMax`) |
| `Splitter` `DrawerLayout` | [Navigation](navigation) |

## Headers that move

```tsx
import { Image, Text, View } from 'lupine.native.core';
import { Header, ParallaxHeader, router, ScrollHideHeader, T } from 'lupine.native.components';

const Article = () => (
  <ParallaxHeader title='Hello' height={240} onBack={router.back} background={<Image src='https://example.com/cover.jpg' style={{ width: '100%', height: '100%' }} />}>
    <T style={{ padding: 16 }}>...</T>
  </ParallaxHeader>
);
const Feed = () => (
  <ScrollHideHeader header={<Header title='Feed' />}>
    <View style={{ height: 2000 }}><Text>...</Text></View>
  </ScrollHideHeader>
);
```

`ParallaxHeader`: the picture moves slower, grows when pulled, and shrinks to a title bar. `ScrollHideHeader` goes away while one scrolls down and comes back while one scrolls up.
