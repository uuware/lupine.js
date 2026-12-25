# Changelog

## 1.0.3 — 2026-12-21

- New `lupine.native.plugins/push`: push notifications with `Push.token`, `Push.device`, `Push.onToken` and `Push.stop`.
- iOS uses APNs; Android uses Firebase Cloud Messaging without Google's Gradle plugin (it reads the options of `google-services.json`) and shows notifications also while the app is in front; HarmonyOS uses Push Kit (`clientId`).
- A tapped notification reaches the app through `onNotification`.
- `GoogleSignIn.signInWithBrowser` takes a `nonce` for your server to check, and compares the whole `state`.

## 1.0.2 — 2026-12-12

- HarmonyOS support for the WeChat, Alipay, purchases, PDF and ONNX plugins.

## 1.0.1 — 2026-12-06

- First 1.x release: plugins for lupine.native.core apps, one import path each: `wechat`, `alipay`, `apple-signin`, `google-signin`, `purchases`, `admob`, `pdf` and `onnx`.
- Only the plugins named in the app's `package.json` (`lupineNative.plugins`) are built into it. Where a plugin isn't there, `available()` is false and nothing breaks.

Earlier versions: see the git history.
