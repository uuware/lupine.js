---
title: 'One code base, five platforms'
description: iOS, Android, macOS, Windows and web apps from the same TSX.
---

# One code base, five platforms: native lupine.js

There are two usual ways to write an app once for every platform: a web page in a shell, or a runtime with a virtual DOM that drives native views. `lupine.native` is a third one: **the same TSX and signals drive the native controls of each platform directly**. No web view, no virtual DOM, no compiler of its own.

## What it looks like

```tsx
import { createSignal, Platform, Text, TextInput, View } from 'lupine.native.core';
import { Button } from 'lupine.native.components';

export const App = () => {
  const [name, setName] = createSignal('');
  return (
    <View style={{ flex: 1, padding: 24, gap: 12, justifyContent: 'center' }}>
      <Text style={{ fontSize: 24, fontWeight: '700' }}>{() => `Hello ${name() || Platform.OS}`}</Text>
      <TextInput value={name} onChangeText={setName} placeholder='Your name' />
      <Button title='Clear' kind='primary' disabled={() => !name()} onPress={() => setName('')} />
    </View>
  );
};
```

The component function runs once. While you type, only the text of the title and the state of the button are written, straight to the `UILabel`, the Android `TextView` or the DOM element.

<img src="/lupine.js/assets/doc/templates/fullstack-note-macos-1-home.png" width="100%" alt="fullstack-note on macOS">

<img src="/lupine.js/assets/doc/templates/fullstack-note-windows-17-notes.png" width="49%" alt="fullstack-note on Windows"> <img src="/lupine.js/assets/doc/templates/fullstack-note-web-1.png" width="49%" alt="fullstack-note on the web">

<img src="/lupine.js/assets/doc/templates/fullstack-note-ios-1-home.png" width="200" alt="fullstack-note on iOS"> <img src="/lupine.js/assets/doc/templates/fullstack-note-ios-22-home-dark.png" width="200" alt="fullstack-note on iOS, dark"> <img src="/lupine.js/assets/doc/templates/fullstack-note-android-4-chinese.png" width="200" alt="fullstack-note on Android, Chinese"> <img src="/lupine.js/assets/doc/templates/fullstack-note-android-8-components.png" width="200" alt="fullstack-note on Android, components">

The same app, the template `fullstack-note`, on macOS, Windows, the web, iOS and Android.

## How it works

- JavaScript runs in [Hermes](https://hermesengine.dev), layout is done by [Yoga](https://yogalayout.dev). These are the only foreign parts; the engine is linked into the program, so a release build is 4 to 6 MB.
- JS runs on the UI thread: all changes of an event are one layout, nothing arrives late from another thread.
- Each platform has a small shell that makes and updates the controls: UIKit on iOS, AppKit on macOS, Android widgets, and on Windows one window that paints them itself.
- On the web the same components are DOM elements, and the server can render the first page.

## More than buttons

Gestures and spring animations, Canvas 2D, WebGL 2 (three.js as it is), audio with low latency, files, WebSocket, camera and barcodes, notifications, location, biometrics; plugins for purchases, ads and sign-in; and [components](../native-components/overview) for all five platforms: themes, languages, forms, pickers, overlays, charts, tables, games.

## Try it

```bash
npx create-lupine@latest my-app               # choose a template
cd my-app
npm install
npm run native -- macos   --app=my-app --run
npm run native -- ios     --app=my-app --run
npm run native -- android --app=my-app --run
npm run native -- windows --app=my-app --run
npm run dev                                   # the web site
```

`npx lupine-native doctor` tells which tools (Xcode, Android Studio ...) are missing. Begin with [Native: getting started](../native/started).
