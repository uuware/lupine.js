# lupine.native.plugins

The SDKs of other makers for [lupine.native.core](https://www.npmjs.com/package/lupine.native.core) apps, one import path each. Only the plugins named in the app's `package.json` are built into it, with their native code and settings:

```json
"lupineNative": { "plugins": { "wechat": { "appId": "wx..." }, "admob": { "androidAppId": "...", "iosAppId": "..." } } }
```

| Import | What | Platforms |
| --- | --- | --- |
| `lupine.native.plugins/wechat` | WeChat: login, payment, sharing, customer service | Android, iOS |
| `lupine.native.plugins/alipay` | Alipay app payment | Android, iOS |
| `lupine.native.plugins/apple-signin` | Sign in with Apple | iOS, macOS |
| `lupine.native.plugins/google-signin` | Sign in with Google | Android, iOS, macOS, web |
| `lupine.native.plugins/purchases` | in-app purchases and subscriptions (RevenueCat) | Android, iOS |
| `lupine.native.plugins/push` | push notifications (APNs, Firebase Cloud Messaging, Push Kit) | Android, iOS, HarmonyOS |
| `lupine.native.plugins/admob` | AdMob banners, interstitial and rewarded ads, consent | Android, iOS |
| `lupine.native.plugins/pdf` | pages of PDF files as pictures | Android, iOS, macOS |
| `lupine.native.plugins/onnx` | ONNX models on the device (ONNX Runtime), in a worker too | Android, iOS, macOS, Windows, web |

Where a plugin isn't there, `available()` is false and nothing breaks. Different plugins for different stores: `variants` in `package.json` and `--variant=<name>`.

[Documentation](https://uuware.github.io/lupine.js/en/native/plugins). MIT for this code; the SDKs have the licenses of their makers.
