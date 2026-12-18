---
title: Overview
---

# lupine.native

iOS, Android, macOS, Windows and web apps from the same TSX. State is [signals](../essentials/signals); the user interface is made of the controls of each platform (UIKit, AppKit, Android views, Direct2D and DirectWrite on Windows, the DOM on the web). There is no web view and no virtual DOM.

```tsx
import { createSignal, insets, Text, TextInput, View } from 'lupine.native.core';
import { Button } from 'lupine.native.components';

export const App = () => {
  const [name, setName] = createSignal('');
  const [greetings, setGreetings] = createSignal<string[]>([]);
  return (
    <View style={{ flex: 1, padding: 16, gap: 12, paddingTop: () => insets().top + 16 }}>
      <TextInput value={name} onChangeText={setName} placeholder='Name' />
      <Button title='Greet' kind='primary' disabled={() => !name()} onPress={() => setGreetings([...greetings(), name()])} />
      <Text style={{ fontSize: 16 }}>{() => `${greetings().length}: ${greetings().join(', ')}`}</Text>
    </View>
  );
};
```

The template `fullstack-note` (`npx create-lupine`) on the five platforms, built from one `app/src`:

<table>
  <tr><th>macOS</th><th>Windows</th><th>Web</th></tr>
  <tr>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-note-macos-1-home.png" width="100%" alt="macOS"></td>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-note-windows-17-notes.png" width="100%" alt="Windows"></td>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-note-web-1.png" width="100%" alt="Web"></td>
  </tr>
</table>
<table>
  <tr><th colspan="2">iOS</th><th colspan="2">Android</th></tr>
  <tr>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-note-ios-1-home.png" width="200" alt="iOS"></td>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-note-ios-22-home-dark.png" width="200" alt="iOS, dark"></td>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-note-android-4-chinese.png" width="200" alt="Android, Chinese"></td>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-note-android-8-components.png" width="200" alt="Android, components"></td>
  </tr>
</table>

## What is special

- **No virtual DOM**: a component function runs once and connects signals with properties of controls. An update writes the new value to that one control.
- **No compiler of its own**: plain TSX, bundled by esbuild. A signal is passed as a function: `{count}` or `{() => count() * 2}`, not `{count()}`.
- **The engine is part of the program**: Hermes is built from source and linked in, and the app is bytecode. A release build is 4 to 6 MB. QuickJS-ng can take its place on every platform (`--engine=quickjs`).
- **Synchronous**: JavaScript runs on the UI thread; an event, what it changes and one layout are one step, so fields and gestures are never a step behind.
- **The same everywhere**: components, styles, gestures, canvas and audio behave alike on five platforms; what differs is in [Platforms](platforms).

## Parts

```text
app/src (TSX) --esbuild--> app.js / app.hbc (+ assets)
  lupine.native.components   theme, texts, router, Screen, forms, overlays, lists, charts, games
  lupine.native.plugins      admob, alipay, apple-signin, google-signin, onnx, pdf, purchases, wechat
  lupine.native.core         primitives, platform functions, the lupine-native command
    shells/ios               UIKit
    shells/android           Android views (Kotlin)
    shells/macos             AppKit
    shells/windows           one window, painted with Direct2D and DirectWrite
    shells/web               the DOM; the page that a server renders (SSR)
  lupine.core                signals, the renderer, themes, texts and languages (also used by lupine.web)
```

- iOS, macOS, Android and Windows run the same bytecode; layout is flexbox (Yoga) on them and CSS on the web.
- The code of an app has no DOM: `document`, `window`, `lupine.web` and `lupine.web.components` are errors in a native bundle. Only the entry file for the web may use the DOM.
- Signals and everything else of lupine.core are imported from `lupine.native.core`; they are the same as on the web.
- Native components also work in pages of [lupine.web](../lupine.web/overview), see [The web and SSR](web-target).

## Examples

In `apps/` of the repository; all of them run on iOS, Android, macOS, Windows and the web:

| | |
| --- | --- |
| `lupine-template-*` | the six templates of `npx create-lupine`: `fullstack-note` (tabs, side menu, sign-in, notes on the server), `fullstack-starter`, `responsive-starter`, `doc-starter` (a lupine.press site as an app), `cv-starter`, `cms-starter` (a lupine.cms site as an app). See [Templates](../guide/templates) |
| `native-demo` | everything, chosen in a menu: basics, all of `lupine.native.components`, each platform function, three.js, notes and a whiteboard on the server, the plugins (`--variant=plugins`). The tests of one part: `test <platform> --app=native-demo --define=SUITE=components` (`basics`, `components`, `gallery` (the default), `three`, `notes`, `board`, `plugins`) |
| `native-bench` | measures engines, the framework and drawing on every platform, see its README |

Next: [Getting started](started).
