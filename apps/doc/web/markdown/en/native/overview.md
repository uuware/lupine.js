---
title: Overview
---

# lupine.native

iOS, Android, macOS, Windows and web apps from the same TSX. State is [signals](../essentials/signals), the user interface is made of the controls of each platform.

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

## What is special

- **No virtual DOM**: a component function runs once and connects signals with properties of controls. An update writes a new value to that one control.
- **No compiler of its own**: plain TSX, bundled by esbuild. That is why you write `{count}` and not `{count()}`.
- **Small**: Hermes (the JavaScript engine) and Yoga (flexbox layout) are the only foreign parts.
- **Synchronous**: JS runs on the UI thread; all changes of an event are one layout, so fields and gestures are never a step behind.
- **The same everywhere**: components, styles, gestures, canvas and audio behave alike on five platforms; what differs is in [Platforms](platforms).

## Parts

```text
TSX --esbuild--> app.js (+ assets)
  lupine.native.components   themes, texts, router, overlays, forms, charts, games
  lupine.core                signal
  lupine.native.core         renderer, standard components, platform functions
    shells/ios         UIKit
    shells/macos       AppKit
    shells/android     Android widgets
    shells/windows     one window, painted by itself
    shells/web      DOM, SSR
```

- iOS, macOS, Android and Windows run the same Hermes bytecode; the engine is linked into the program.
- The code of an app has no DOM: `document`, `window`, `lupine.web` and `lupine.web.components` are errors in a native bundle. Only the entry file for the web may use the DOM.
- Signals are imported from `lupine.native.core`; they are the same as on the web.

## Examples

In `apps` of the repository; the starter and the demo run on iOS, Android, macOS, Windows and the web:

| | |
| --- | --- |
| `lupine-template-fullstack-note` | tabs, a side menu, pages, themes, languages, sign-in and notes on the server: a template of create-lupine (`fullstack-note`) |
| `native-demo` | everything, chosen in a menu: basics, all of `lupine.native.components`, each platform function, three.js, the plugins (`--variant=plugins`). The tests of a part: `test <platform> --app=apps/native-demo --define=SUITE=components` (basics, components, gallery (the default), three, plugins) |
| `native-bench` | measures engines, the framework and drawing on every platform, see its README |
