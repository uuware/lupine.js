---
title: Standard components
---

# Standard components

Imported from `lupine.native.core`, available on all five platforms. Nearly every property is a value or a function (which follows signals). For components on top of these (buttons in the look of the theme, forms, pages, sheets) see [Native components](../native-components/overview).

| Component | |
| --- | --- |
| `View` `ScrollView` `List` | boxes, scrolling, long lists |
| `Text` `TextInput` | text, fields and text areas |
| `Button` `Switch` `Slider` `Spinner` | controls of the system |
| `Image` `Icon` `Svg` `Canvas` `GL` | pictures, path icons, SVG, 2D drawing, WebGL 2 |
| `Video` `Camera` `WebView` | media and web pages |

## Properties of all

| | |
| --- | --- |
| `style` | [style](style) |
| `transition` | milliseconds: changes of opacity, translation and scale are animated |
| `ref` | `focus()` `blur()` `scrollTo()` `measure()` `command()` |
| `onLayout` | `{ x, y, width, height }`, when the place or size changes |
| `testID` | a name for tests (`data-testid` on the web) |
| `href` | `View` and `Text`: on the web an `<a href>` (crawlers, a new tab); a click is still `onPress`. Nothing elsewhere |

## View

```tsx
import { createSignal, Text, View } from 'lupine.native.core';

const Box = () => {
  const [on, setOn] = createSignal(false);
  return (
    <View
      onPress={() => setOn(!on())}
      onLongPress={() => setOn(false)}
      style={{ padding: 16, borderRadius: 12, backgroundColor: () => (on() ? '#1677ff' : '#eeeeee') }}
    >
      <Text style={{ color: () => (on() ? '#ffffff' : '#222222') }}>{() => (on() ? 'on' : 'off')}</Text>
    </View>
  );
};
```

| | |
| --- | --- |
| `onPress` `onLongPress` | tap, long press |
| `feedback={false}` | it doesn't look pressed |
| `onTouch` `grabTouches` | [gestures](touch) |
| `pointerEvents` | `'none'`: no touches, also inside; `'box-none'`: only not for itself |
| `catchTouches` | touches don't reach the page behind |
| `onHover` | the mouse comes or goes (desktops, web) |

## Text

Text has to be inside `Text`. See [Text and inputs](text).

```tsx
import { Text } from 'lupine.native.core';

const Terms = () => (
  <Text style={{ fontSize: 15 }} numberOfLines={2}>
    I agree to the <Text style={{ color: '#1677ff', textDecorationLine: 'underline' }} onPress={() => console.log('terms')}>terms</Text>
  </Text>
);
```

## Controls

```tsx
import { Button, createSignal, Icon, Slider, Spinner, Switch, View } from 'lupine.native.core';

const Controls = () => {
  const [on, setOn] = createSignal(true);
  const [volume, setVolume] = createSignal(0.5);
  return (
    <View style={{ gap: 12 }}>
      <Button title={() => (on() ? 'Stop' : 'Start')} onPress={() => setOn(!on())} />
      <Switch value={on} onValueChange={setOn} />
      <Slider value={volume} min={0} max={1} step={0.05} onValueChange={setVolume} />
      <Spinner size='large' style={{ color: '#1677ff' }} />
      <Icon path='M12 2L2 22h20Z' fill style={{ width: 24, height: 24, color: '#e5383b' }} />
    </View>
  );
};
```

`Button` is the one of the system; a button in the look of the theme is `Button` of `lupine.native.components`. `Icon` paints path data of 24 × 24 in its `color` (`fill`, `strokeWidth`); icons by name are `Icon` of `lupine.native.components`, see [Canvas, SVG, icons](canvas).

## ScrollView

```tsx
import { createSignal, ScrollView, Text, View } from 'lupine.native.core';

const Pages = () => {
  const [page, setPage] = createSignal(0);
  const [busy, setBusy] = createSignal(false);
  const refresh = async () => {
    setBusy(true);
    await new Promise((done) => setTimeout(done, 1000));
    setBusy(false);
  };
  return (
    <View style={{ flex: 1 }}>
      <ScrollView horizontal paging page={page} onPage={setPage} style={{ height: 160 }}>
        {['1', '2', '3'].map((n) => (
          <View style={{ width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }}>
            <Text>{n}</Text>
          </View>
        ))}
      </ScrollView>
      <ScrollView style={{ flex: 1 }} refreshing={busy} onRefresh={refresh} onScroll={(p) => console.log(p.y)}>
        <Text style={{ height: 2000 }}>...</Text>
      </ScrollView>
    </View>
  );
};
```

- It needs a bounded size, such as `flex: 1`.
- `paging` stops at pages; `snapInterval` with `onSnap` at distances; `scrollEnabled`, `showsIndicator`.
- `scrollTo({ y: 0, animated: true })` of its `ref`.
- For long lists see [Lists](lists).

## Image

```tsx
import { Image } from 'lupine.native.core';

const Photo = () => (
  <Image
    src='https://example.com/photo.jpg'
    headers={{ Authorization: 'Bearer ...' }}
    resizeMode='cover'
    onLoad={(p) => console.log(p.width, p.height)}
    onError={(message) => console.log(message)}
    style={{ width: '100%', aspectRatio: 1.5, borderRadius: 12 }}
  />
);
```

`src`: `http(s)`, `data:`, an imported file or a path. It needs a size, or a width and an `aspectRatio`. `tintColor` paints it in one color.

## Conditions and lists

`Show`, `For` and functions in JSX are the same as on the web, see [Rendering](../essentials/rendering):

```tsx
import { createSignal, For, Show, Text, View } from 'lupine.native.core';

const Todos = () => {
  const [items, setItems] = createSignal([{ text: 'A' }, { text: 'B' }]);
  return (
    <View>
      <For each={items}>
        {(item, index) => <Text onPress={() => setItems(items().filter((i) => i !== item))}>{() => `${index() + 1}. ${item.text}`}</Text>}
      </For>
      <Show when={() => !items().length}>
        <Text>All done</Text>
      </Show>
    </View>
  );
};
```

## More

| | |
| --- | --- |
| `Canvas` `Svg` `Icon` | [Canvas, SVG, icons](canvas) |
| `GL` | [WebGL and three.js](gl) |
| `Video` `WebView` `Camera` | [Camera, video, web pages](camera-video) |
| `List` | [long lists](lists) |
| `nativeView` | [views of plugins](write-plugin) |

## The window

```tsx
import { insets, View, windowInfo } from 'lupine.native.core';

const Page = () => (
  <View style={{ flex: 1, paddingTop: () => insets().top, paddingBottom: () => insets().bottom, flexDirection: () => (windowInfo().width > 768 ? 'row' : 'column') }} />
);
```

`insets()` is what status bar, notch and keyboard cover; `windowInfo()` has `width height insets dark`. Both follow changes.
