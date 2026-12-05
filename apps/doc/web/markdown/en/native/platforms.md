---
title: Platforms
---

# Platforms

| | iOS | Android | macOS | Windows | Web |
| --- | --- | --- | --- | --- | --- |
| From version | 15.1 | 7.0 (24) | 11 | 10 | modern browsers |
| UI | UIKit | Android widgets | AppKit | painted; fields are the system's | DOM |
| JS engine | Hermes | Hermes | Hermes | Hermes | the browser |
| WebGL 2 | yes | yes | yes | yes (OpenGL 3.3) | yes |
| Camera, photos, videos | yes | yes | yes | yes | yes (HTTPS) |
| Barcodes | yes | yes | yes | no | depends on the browser |
| Location | yes | yes | yes | yes | yes |
| Motion | yes | yes | no | no | browsers of phones |
| Biometrics | yes | yes | yes | Windows Hello | no |
| Notifications | yes | yes | yes | while it runs | while it runs |
| Haptics | yes | yes | ignored | ignored | vibration (some) |
| Brightness, volume | yes | yes | no | no | no |
| Pickers, share, print | yes | yes | yes | yes (share: copies, or shows the file) | yes |
| `desktop`, `startProcess` | | | yes | yes | |
| SSR | | | | | yes |
| WebView | yes | yes | yes | needs WebView2 | `iframe` |

## All platforms

- No DOM, `Blob`, `XMLHttpRequest`; packages of npm work if they don't need them.
- Styles are [those of the documentation](style): no `borderStyle: dashed`, no 3D transformations, no scaling of one axis.
- Shadows, gradients and corners are everywhere; details (how a blur fades) differ a little.
- Each platform renders text in its own way, so widths differ a little: don't rely on where lines break.
- Controls of the system (`Button`, `Switch`, `Slider`) look as they do there; for one look use `lupine.native.components`.

## Windows

One window paints the whole tree of views; only the focused field, WebView and video are windows of the system. Therefore painted buttons, switches and the like have no UI Automation (screen readers) yet. No runtime is needed.

## Android

For the back button see [Navigation](navigation). Notifications aren't exact; plain HTTP works in debug builds only.

## Web

Sound needs a user's action first; clipboard, camera and location need HTTPS; `secureStorage` is `localStorage`.
