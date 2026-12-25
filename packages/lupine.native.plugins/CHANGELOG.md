# Changelog

## 1.0.4 — 2026-12-24

- `admob` on Android: the end of a `BannerAd` is no longer cut off. Android puts the ad in the middle of its view, which was higher than the ad (100), so a banner of 61 lost its last 19. The view is now as high as the ad.
- `onnx`: `session.cancel()` ends the runs that were asked for until now, when their result isn't needed any more; their promises fail with an error that ends with "cancelled".

## 1.0.3 — 2026-12-21

- New `lupine.native.plugins/push`: push notifications with `Push.token`, `Push.device`, `Push.onToken` and `Push.stop`.
- iOS uses APNs; Android uses Firebase Cloud Messaging without Google's Gradle plugin (it reads the options of `google-services.json`) and shows notifications also while the app is in front; HarmonyOS uses Push Kit (`clientId`).
- A tapped notification reaches the app through `onNotification`.
- `GoogleSignIn.signInWithBrowser` takes a `nonce` for your server to check, and compares the whole `state`.
- `AppleSignIn.signIn({ nonce })` and `GoogleSignIn.signIn({ …, nonce })`: a random text of your server that the token then has.
- `GoogleSignIn.signInWithBrowser`: the token has only the hash of `nonce` (`s256.` and its SHA-256), so a token that another app catches is of no use without the nonce.
- Purchases on HarmonyOS: `signed` (JWS) and `purchaseToken` for your server, `finish: 'manual'`, `finish(p)` and `unfinished()`.
- A tapped push that the app has shown itself on Android has the `source` `push`.

## 1.0.2 — 2026-12-12

- HarmonyOS support for the WeChat, Alipay, purchases, PDF and ONNX plugins.

## 1.0.1 — 2026-12-06

- First 1.x release: plugins for lupine.native.core apps, one import path each: `wechat`, `alipay`, `apple-signin`, `google-signin`, `purchases`, `admob`, `pdf` and `onnx`.
- Only the plugins named in the app's `package.json` (`lupineNative.plugins`) are built into it. Where a plugin isn't there, `available()` is false and nothing breaks.

Earlier versions: see the git history.
