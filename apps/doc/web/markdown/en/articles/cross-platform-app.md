---
title: 'One codebase, five platforms: native Lupine.js'
published: true
description: iOS, Android, macOS, Windows and web apps from the same TSX.
tags: cross-platform, mobile, desktop
---

# One codebase, five platforms: native Lupine.js

There are two usual ways to "write once, run everywhere": a web page in a shell, or a runtime with a virtual DOM. `lupine.native` is a third one: **the same TSX and signals drive the native controls of each platform**. No web view, no virtual DOM, no compiler of its own.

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

The component function runs once. While one types, only the text of the title and the opacity of the button are written, straight to the `UILabel`, the `TextView` or the DOM element.

## How it works

- JavaScript runs in [Hermes](https://hermesengine.dev), layout is done by [Yoga](https://yogalayout.dev). These are the only foreign parts.
- JS runs on the UI thread: all changes of an event are one layout, nothing arrives late from another thread.
- Each platform has a small host that makes and updates controls; on Windows it paints them.
- On the web, the same components are DOM elements, with SSR.

## More than buttons

Gestures and spring animations, Canvas 2D, WebGL 2 (three.js as it is), Web Audio with low latency, files, WebSocket, camera and barcodes, notifications, location, biometrics, purchases, ads, sign-in … and [components](../native-components/overview): themes, languages, forms, charts, tables.

## Try it

```bash
npx lupine-native macos --run
npx lupine-native ios --run
npx lupine-native android --run
npx lupine-native web
```

Begin with [Native: getting started](../native/started).
