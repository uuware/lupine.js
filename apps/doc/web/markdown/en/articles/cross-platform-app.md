---
title: Signals, styles and components
description: What web pages and apps of lupine.js share (signals, styles, more than 100 components) and how one component runs on iOS, Android, macOS, Windows and the web.
---

# Signals, styles and components for every platform

lupine.js writes web sites and apps in the same TSX. This article is about what they share: signals for state, styles in JavaScript, and a library of more than 100 components that look and behave the same on iOS, Android, macOS, Windows and the web. How the native side works inside, with sizes and measurements, is in the next article, [Lupine.js Native: five platforms in depth](lupine-native-5-platforms).

## From a web view to native controls

The first version of lupine.js made apps the usual way: the web page in a shell. Desktop apps were Electron, phone apps were Capacitor, and both showed the page in a web view. It worked, but every app carried a browser (Electron) or depended on the system's web view, started slowly, used a lot of memory, and its controls were web controls in a native frame.

lupine.js 1.x replaces the shell with `lupine.native`: the same TSX and signals drive the controls of each platform directly, UIKit on iOS, AppKit on macOS, Android views, and its own Direct2D drawing on Windows. There is no web view. A release build, with its JavaScript engine, is 4 to 6 MB, input and gestures are handled on the UI thread without a bridge, and the web version is still there for the browser. The sizes, the engines and the measurements: [the next article](lupine-native-5-platforms). An app that went this way, from Capacitor and Electron to native: [Lupine Notes & Tools](lupine-notes-and-tools).

## Signals

```tsx
import { createMemo, createSignal } from 'lupine.web';

export const Counter = () => {
  const [count, setCount] = createSignal(0);
  const double = createMemo(() => count() * 2);
  return (
    <div>
      <p>count: {count}, double: {double}</p>
      <button onClick={() => setCount(count() + 1)}>Add</button>
    </div>
  );
};
```

The component function runs once. `{count}` passes the signal itself, so the text that shows it is connected to it: a click changes that one text, nothing is rendered again and nothing is compared. `{count()}` would be the value at the start, shown once. There is no compiler that rewrites your code; a function where something should follow a signal is the whole rule.

Signals live in `lupine.core`, which `lupine.web` and `lupine.native.core` both re-export. The same `createSignal`, `createMemo`, `createEffect`, `For` and `Show` work in a web page and in an app; a store of signals can be shared by both. More: [Signals](../essentials/signals), [Components and rendering](../essentials/rendering).

## Styles

A web page has CSS, an app has style objects. lupine.js keeps both in JavaScript, next to the component.

On the web, the `css` prop is CSS-in-JS with nested selectors. The element gets a unique class name, and when the server renders the page the styles are part of the HTML:

```tsx
import { CssProps } from 'lupine.web';

const Card = (p: { title: string }) => {
  const css: CssProps = {
    padding: '20px',
    borderRadius: '8px',
    backgroundColor: 'var(--secondary-bg-color)',
    '.&-title': { color: 'var(--primary-accent-color)' }, // & : the unique class name
    '&:hover': { opacity: 0.9 },
    '@media (max-width: 480px)': { padding: '12px' },
  };
  return (
    <div css={css}>
      <h2 class='&-title'>{p.title}</h2>
    </div>
  );
};
```

In an app, `style` is an object of properties (flexbox layout, numbers in density-independent pixels). Any value may be a function, so a style follows signals; `media()` gives values for narrow and wide windows; `col()` is a color of the theme:

```tsx
import { media, Text, View } from 'lupine.native.core';
import { col } from 'lupine.native.components';

const Card = (p: { title: string }) => (
  <View style={{ padding: 20, borderRadius: 8, backgroundColor: col('bgElevated'), flexDirection: media({ base: 'column', mobileAbove: 'row' }) }}>
    <Text style={{ fontSize: 18, color: col('primary') }}>{p.title}</Text>
  </View>
);
```

| | Web (`lupine.web`) | Apps (`lupine.native.core`) |
| --- | --- | --- |
| how | the `css` prop, nested selectors | `style`, an object of properties |
| changing values | `class={() => ...}`, `style={() => ...}` | any value may be a function |
| wide and narrow | `@media` in the `css` object | `media({ base, mobileAbove, ... })` |
| colors of the theme | CSS variables: `var(--primary-color)` | `col('text')` |

The colors of the themes are the same on both sides: a site has them as CSS variables, an app as `col()`, and a theme chosen in one is the theme of the other. More: [Styles](../essentials/styles), [Themes](../essentials/themes).

## Components

`lupine.native.components` has the parts an app is made of, for all five platforms:

| Group | For example |
| --- | --- |
| [Layout](../native-components/layout) | `Screen`, `Header`, `Section`, `Card`, `Grid`, `Columns`, `Splitter`, `DrawerLayout` |
| [Buttons and display](../native-components/basics) | `Button`, `IconButton`, `Badge`, `Avatar`, `Statistic`, `Progress`, `Steps`, `EmptyView` |
| [Forms](../native-components/forms) | `TextField`, `PasswordField`, `Select`, `Checkbox`, `RadioGroup`, `SegmentedControl`, `RangeSlider`, `TagInput`, `createForm` |
| [Pickers](../native-components/pickers) | `DatePicker`, `TimePicker`, `Calendar`, `Wheels`, `ColorPicker`, `Cascader` |
| [Navigation](../native-components/navigation) | `Pages` and `router`, `NavBar` (a tab bar on phones, a column on wide windows), `Tabs`, `SideMenu`, `MenuBar`, `Tree` |
| [Overlays](../native-components/overlays) | `ActionSheet`, `MessageBox`, `Dialog`, `BottomSheet`, `Toast`, `Tooltip`, `PopupMenu` |
| [Data](../native-components/data) | `SortList`, `VirtualList`, `InfiniteList`, `Swipeable`, `DataTable`, `Accordion`, `Timeline` |
| [Charts](../native-components/charts) | line, area, bar, column, pie, donut, radar, scatter, heat map, gauge |
| [Media](../native-components/media) | `Markdown`, `Html`, pictures with zoom, video, maps, `QRCode`, `Barcode` |
| [Motion](../native-components/motion) | `FadeIn`, `Presence`, `Shake`, `Pulse`, `Particles`, `Carousel` |
| [Games](../native-components/game) | a game loop, scores, sounds, boards, joystick and D-pad |

<img src="/lupine.js/assets/doc/demo/buttons.png" width="200" alt="Buttons"> <img src="/lupine.js/assets/doc/demo/form.png" width="200" alt="A form"> <img src="/lupine.js/assets/doc/demo/calendar.png" width="200" alt="Calendar">

<img src="/lupine.js/assets/doc/demo/sheet-actionsheet.png" width="160" alt="ActionSheet"> <img src="/lupine.js/assets/doc/demo/column.png" width="200" alt="Column chart"> <img src="/lupine.js/assets/doc/demo/gauge.png" width="200" alt="Gauge">

Every component can be tried on the [/demo](/lupine.js/demo) page of this site, which is itself the web version of the examples app.

## How one component runs on five platforms

- **Built from primitives only.** The components are written against the primitives of `lupine.native.core`: `View`, `Text`, `TextInput`, `Image`, `ScrollView`, `Canvas` and a few more. Each platform has a small shell that makes these primitives out of its own controls: `UIView` and `UILabel` on iOS, `NSView` on macOS, Android views, Direct2D drawing on Windows, DOM elements in the browser. A component is written once; of all its files, seven ask `Platform.OS` for small differences (the keyboard of iOS, the menu bar of macOS).
- **One layout model.** Styles are objects with flexbox: Yoga lays them out in the apps, the browser's CSS flexbox on the web. The same numbers give the same page.
- **Colors and texts are functions.** `col('text')` and `tr('nav.home', 'Home')` are read where they are used, so a new theme or a new language changes those properties, without rendering anything again.
- **One renderer.** `lupine.web` and `lupine.native.core` share the renderer of `lupine.core`, so the components are also ordinary components of a web page, with HTML around them, and the server can render them:

```tsx
import 'lupine.native.core/web';
import { Button, Toast } from 'lupine.native.components';

export const ContactPage = () => (
  <div class='contact'>
    <h1>Contact</h1>
    <Button title='Send' kind='primary' onPress={() => Toast.success('Sent')} />
  </div>
);
```

- **Tested on each platform.** A `testID` names a control; the tests of an app press and type into the real controls of iOS, Android, macOS, Windows and the browser, and take the pictures you see in these pages.

## Try it

```bash
npx create-lupine@latest my-app     # choose a template
cd my-app
npm install
npm run dev                         # the web site
npm run run-mac                     # or run-ios, run-android, run-exe
```

See [Templates](../guide/templates) and [Native: getting started](../native/started). Next: [Lupine.js Native: five platforms in depth](lupine-native-5-platforms).
