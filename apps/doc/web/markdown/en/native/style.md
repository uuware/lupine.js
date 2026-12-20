---
title: Styles and layout
---

# Styles and layout

A style is an object, and each value may be a function. There are no style sheets and nothing is inherited: keep common styles in constants and merge them with `...`.

```tsx
import { createSignal, Text, TextStyle, View, ViewStyle } from 'lupine.native.core';

const card: ViewStyle = { padding: 12, borderRadius: 12, backgroundColor: '#ffffff', boxShadow: '0 2px 8px rgba(0,0,0,0.15)' };
const title: TextStyle = { fontSize: 18, fontWeight: '700' };

const Card = () => {
  const [on, setOn] = createSignal(false);
  return (
    <View style={{ ...card, opacity: () => (on() ? 1 : 0.6) }} onPress={() => setOn(!on())}>
      <Text style={[title, { color: '#333333' }]}>Title</Text>
    </View>
  );
};
```

## Layout

Flexbox, **from top to bottom** by default. Numbers are density independent pixels.

- Sizes: `width height minWidth maxWidth minHeight maxHeight`: numbers, `'50%'` or `'auto'`; `aspectRatio`.
- Direction: `flexDirection flexWrap justifyContent alignItems alignSelf gap`.
- Growing: `flex flexGrow flexShrink flexBasis`. `flex: 1` takes the space that is left.
- Nothing shrinks by itself (`flexShrink: 0`), but a child without a width of its own is at most as wide as its row: a text alone in a row wraps at the row's width, on every platform. Next to other children, give the text `flex: 1` so it wraps in the space they leave.
- Space: `margin padding`, also with `Top Right Bottom Left Horizontal Vertical`.
- `position: 'absolute'` with `top right bottom left`; `display: 'none'` hides.

```tsx
import { Text, View } from 'lupine.native.core';

const Row = () => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }}>
    <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#1677ff' }} />
    <Text style={{ flex: 1 }} numberOfLines={1}>takes what is between</Text>
    <Text>12:30</Text>
    <View style={{ position: 'absolute', right: 8, top: 8, width: 8, height: 8, borderRadius: 4, backgroundColor: 'red' }} />
  </View>
);
```

## Look

| | |
| --- | --- |
| `backgroundColor` | `#rgb #rrggbb #rrggbbaa rgb() rgba()` and some names |
| `backgroundImage` | `linear-gradient(135deg, #fff 0%, #000 100%)` |
| `borderWidth borderColor borderRadius` | each corner and side may differ |
| `boxShadow` | `0 2px 6px rgba(0,0,0,0.3)` |
| `opacity` `overflow: 'hidden'` `zIndex` | |
| `translateX translateY scale rotate` | the layout doesn't change; translations may be `'100%'`, rotation is in degrees |
| `scaleX scaleY rotateX rotateY` | along one axis (`scaleX: -1` mirrors), and turned in 3D with a little perspective (a card that flips) |

A border on one side only (`borderBottomWidth`, `borderBottomColor`) is drawn as a line inside the view, so it doesn't change the layout. What isn't supported (`borderStyle`, `filter`, `perspective`) is an error of TypeScript.

## Wide and narrow

```tsx
import { media, View } from 'lupine.native.core';
import { Columns, Grid, screenSize, ShowWhen } from 'lupine.native.components';

const Page = () => (
  <View style={{ padding: media({ base: 12, mobileAbove: 24 }) }}>
    <Grid minWidth={160} gap={12}>
      <View />
      <View />
      <View />
    </Grid>
    <Columns flex={[2, 1]} gap={16}>
      <View />
      <View />
    </Columns>
    <ShowWhen wide>
      <View />
    </ShowWhen>
    {() => (screenSize() === 'phone' ? <View /> : null)}
  </View>
);
```

`media({ base, mobileAbove, tabletAbove, desktopAbove })` is a style value by the width of the window, with the breakpoints of the web pages (`MediaQueryMaxWidth` of lupine.core: wider than 767, 991 and 1399 pixels); its values may be functions such as `col('text')`. It follows the window, and in a page that a server renders it is css (`@media`), right before any script runs. Prefer it to `windowInfo().width`, `isWide()`, `screenSize()` and `ShowWhen`, which the server can only guess (see [SSR](web-target)). `Columns` uses it unless it gets `wide`; `Grid` measures its width, so the server's page may have other columns.

## Themes

Don't write colors down; use the theme of `lupine.native.components`: `col('text')` is a function, so it follows the theme. See [Themes](../native-components/overview).

```tsx
import { Text, View } from 'lupine.native.core';
import { col } from 'lupine.native.components';

const Panel = () => (
  <View style={{ backgroundColor: col('bgElevated') }}>
    <Text style={{ color: col('text') }}>...</Text>
  </View>
);
```
