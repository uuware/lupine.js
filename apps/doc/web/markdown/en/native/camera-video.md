---
title: Camera, video, web pages
---

# Camera, video, web pages

## Camera

A viewfinder with photos, videos and barcodes. It needs `camera` in `permissions` (and `microphone` for the sound of videos).

```tsx
import { Camera, CameraHandle, createSignal, Text, View } from 'lupine.native.core';

const Scanner = () => {
  let camera: CameraHandle;
  const [code, setCode] = createSignal('');
  const [front, setFront] = createSignal(false);
  return (
    <View style={{ flex: 1 }}>
      <Camera
        style={{ flex: 1 }}
        facing={() => (front() ? 'front' : 'back')}
        torch={false}
        ref={(c) => (camera = c)}
        onBarcode={(b) => setCode(`${b.format}: ${b.text}`)}
        onError={(message) => console.log(message)}
      />
      <Text onPress={() => setFront(!front())}>Switch</Text>
      <Text onPress={async () => console.log(await camera.takePhoto())}>Photo</Text>
      <Text>{code}</Text>
    </View>
  );
};
```

`startVideo()` starts, `stopVideo()` answers with the path. `onBarcode` is called again and again while a code is in the picture; there are no barcodes on Windows. For just a photo, `pickImages({ camera: true })` is enough.

## Video

```tsx
import { createSignal, Handle, Text, Video, View } from 'lupine.native.core';

const Movie = () => {
  const [paused, setPaused] = createSignal(false);
  let video: Handle;
  return (
    <View>
      <Video src='https://example.com/a.mp4' paused={paused} controls resizeMode='contain' ref={(h) => (video = h)} onEnd={() => setPaused(true)} style={{ width: '100%', aspectRatio: 16 / 9 }} />
      <Text onPress={() => video.command('seek', 30)}>00:30</Text>
    </View>
  );
};
```

`muted`, `loop`, `headers` (for addresses that need a session), `onLoad({ width, height, duration })`, `onProgress({ position, duration })` (seconds, a few times a second while it plays, and after a seek), `onBuffering(waiting)`, `onEnd`, `onError`. Commands: `seek` (seconds) and `fullscreen` (`true` / `false`). With these `VideoPlayer` of lupine.native.components makes a player with its own controls ([Media](../native-components/media)).

## WebView

```tsx
import { Handle, WebView } from 'lupine.native.core';

const page = `<button onclick="lupine.postMessage('clicked')">Click</button>`;
const Page = () => {
  let view: Handle;
  return (
    <WebView
      html={page}
      ref={(h) => (view = h)}
      onMessage={(text) => {
        console.log(text);
        view.command('eval', 'document.body.style.background = "#eef"');
      }}
      style={{ flex: 1 }}
    />
  );
};
```

On the web a page given as `html` runs in a sandbox, apart from your site (its cookies, its storage), as in the apps.

Any page that the view gets to can send messages, also one that a link in it leads to. When it shows pages of the web, name those that may (`onMessage` also gets where a message comes from):

```tsx
import { WebView } from 'lupine.native.core';

export const Pay = () => (
  <WebView
    src='https://pay.example.com/checkout'
    origins={['https://pay.example.com']}
    onMessage={(text, { origin, mainFrame }) => console.log(text, origin, mainFrame)}
    style={{ flex: 1 }}
  />
);
```

Messages of other pages are dropped, and so are those whose page isn't known (an Android WebView of before 2020: `origin` is `''`). A page given as `html` has the origin `'null'` (Android: `https://localhost`).

`src` shows an address. On Windows it needs WebView2 of the system.
