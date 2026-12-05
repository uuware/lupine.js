---
title: Release
---

# Release

```bash
npx lupine-native android --app=apps/my-app --release --bundle      # .aab, Google Play
npx lupine-native android --app=apps/my-app --release --abis=arm64-v8a # .apk
npx lupine-native ios     --app=apps/my-app --release --device --team=ABCDE12345
npx lupine-native macos   --app=apps/my-app --release
npx lupine-native windows --app=apps/my-app --release
npx lupine-native web     --app=apps/my-app --release
```

Increase `lupineNative.build` with each release, and change `version`.

## Signing for Android

`lupineNative.android.signing` names a properties file; its paths are relative to the file. **Don't commit it**:

```ini
storeFile=my-release.keystore
storePassword=...
keyAlias=my-app
keyPassword=...
```

```bash
keytool -genkeypair -v -keystore my-release.keystore -alias my-app -keyalg RSA -keysize 2048 -validity 10000
```

Without it the app is signed with the debug key, which is only for trying it out.

## iOS, macOS

- `--device --team=<id>` signs with the certificates and profiles of this Mac; `--provision` lets Xcode register with Apple.
- App Store: there is an Xcode project in `dist/native/<app>/ios/build-device`; archive and upload with it.
- Usage texts and other entries of Info.plist belong in `lupineNative.ios.plist`, capabilities in `entitlements`.
- Sign and notarize a macOS program with `codesign` and `notarytool` after the build.

## Windows

`--release` puts the bytecode and the app's assets (pictures, fonts, sounds, videos, web pages) into the exe, which reads them from itself and unpacks nothing; with `--no-one-file` they are next to it.

Libraries are not put into it: a program that writes a library and loads it looks like malware to virus scanners. So there may be `hermes.dll` (only with `--hermes=prebuilt`; by default Hermes is linked into the exe), `WebView2Loader.dll` (apps with a `<WebView>`), the dlls of plugins and what `windows.files` names. Zip the folder or give it to an installer. No runtime has to be installed.

The plugin `onnx` brings four dlls of the VC++ runtime (from Microsoft's own package, which may be distributed with programs): a fresh Windows doesn't have them, and `onnxruntime.dll` needs them.

Assets in the exe can't simply be replaced, but they are not encrypted; sign the exe, and the signature breaks when somebody changes it.

## Variants for stores

Settings of a variant replace those of the same name; code sees `APP_VARIANT`:

```json
"lupineNative": {
  "id": "com.example.myapp",
  "plugins": { "wechat": { "appId": "..." } },
  "variants": {
    "googleplay": { "plugins": { "purchases": {} } },
    "demo": { "id": "com.example.myapp.demo", "title": "My App Demo" }
  }
}
```

```bash
npx lupine-native android --app=apps/my-app --release --bundle --variant=googleplay
```

```ts
const payBy = APP_VARIANT === 'googleplay' ? 'store' : 'wechat';
if (process.env.NODE_ENV === 'development') console.log(payBy); // not in release builds
```

`--id=com.example.myapp.test` makes a test app that can be installed beside the released one.
