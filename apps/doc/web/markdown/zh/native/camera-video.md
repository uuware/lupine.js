---
title: 相机、视频、网页
---

# 相机、视频、网页

## Camera

取景、拍照、录像、扫码。需要 `permissions` 里的 `camera`（录像的声音要 `microphone`）。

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
      <Text onPress={() => setFront(!front())}>切换</Text>
      <Text onPress={async () => console.log(await camera.takePhoto())}>拍照</Text>
      <Text>{code}</Text>
    </View>
  );
};
```

`startVideo()` 开始，`stopVideo()` 返回文件路径。`onBarcode` 在画面里有码时反复调用；Windows 没有扫码。只需要一张照片时用 `pickImages({ camera: true })`。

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

`muted`、`loop`、`headers`（需要登录的地址）、`onLoad({ width, height, duration })`、`onProgress({ position, duration })`（秒；播放时每秒几次，跳转后也会调用）、`onBuffering(waiting)`、`onEnd`、`onError`。命令：`seek`（秒）和 `fullscreen`（`true` / `false`）。lupine.native.components 的 `VideoPlayer` 用这些做成了带控制栏的播放器（[媒体](../native-components/media)）。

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

在网页上，用 `html` 给出的页面在沙箱里运行，和你的网站（cookie、存储）隔开，与应用里一样。

视图打开的任何页面都能发消息，包括从其中的链接跳过去的页面。显示外部网页时，请写明哪些页面可以发（`onMessage` 也会得到消息的来源）：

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

其他页面的消息会被丢弃，不知道来自哪个页面的也一样（2020 年以前的 Android WebView：`origin` 是 `''`）。用 `html` 给出的页面，来源是 `'null'`（Android 上是 `https://localhost`）。

`src` 显示网址。Windows 需要系统的 WebView2。
