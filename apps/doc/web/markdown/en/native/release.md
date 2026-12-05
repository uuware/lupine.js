---
title: Release
---

# Release

```bash
npx lupine-native bump    --app=my-app                                         # 1.1.0 -> 1.1.1, build + 1
npx lupine-native android --app=my-app --release --bundle --env=.env.mobile    # .aab for Google Play
npx lupine-native android --app=my-app --release --env=.env.mobile             # .apk, other stores
npx lupine-native ios     --app=my-app --release --device --team=ABCDE12345 --env=.env.mobile
npx lupine-native macos   --app=my-app --release --env=.env.mobile
npx lupine-native windows --app=my-app --release --env=.env.mobile
```

- `--release` minifies the bundle, compiles it with optimizations and leaves out what `process.env.NODE_ENV === 'development'` guards.
- Stores want a higher build number for each upload: `lupine-native bump` raises the last number of `version` and `lupineNative.build` in the app's `package.json`, and changes nothing else in the file. `--bump` does the same right before a build. The code sees both as `APP_VERSION` and `APP_BUILD`.
- An app that calls your server needs its address: `WEB.API_BASE_URL` in `.env.mobile` (see [Configuration](config)); without `--env` a release build takes `.env.production`.
- The icons and the splash screen of every platform come from `lupineNative.icon` and `splash`. `lupine-native icons` makes the icons of the web site from the same picture.
- The web site (the page with the app and its API) is released with lupine-build: `npm run release` makes a folder for the server, see [Deploy](../lupine.api/deploy).

## Signing for Android

`lupineNative.android.signing` names a properties file (relative to the app's folder); the paths in it are relative to that file. Keep it and the keystore out of git:

```ini
storeFile=my-release.keystore
storePassword=...
keyAlias=my-app
keyPassword=...
```

```bash
keytool -genkeypair -v -keystore my-release.keystore -alias my-app -keyalg RSA -keysize 2048 -validity 10000
```

Without it a release build is signed with the debug key, which is only for trying it out. With Google Play App Signing this key is the upload key. Release builds refuse plain `http://` and `ws://`; debug builds allow them, for the server on your computer.

## iOS, macOS

- `--device --team=<id>` signs with the certificates and profiles that are on this Mac; `--provision` lets Xcode register the app id and the device with Apple.
- For the App Store, the build folder `<nativeOut>/<app>/ios/build-device` has the Xcode project that CMake made; archive and upload with Xcode.
- Usage texts and other entries of Info.plist belong in `lupineNative.ios.plist` (`macos.plist`), capabilities in `entitlements`. Plugins add their own.
- Sign and notarize a macOS program with `codesign` and `notarytool` after the build. Files of `macos.files` that are programs are signed ad hoc by the build.

## Windows

A release build puts the bytecode and the app's assets (pictures, fonts, sounds, videos, web pages) into the `.exe`, which reads them from itself and unpacks nothing; with `--no-one-file` they stay next to it.

Libraries are never put into it, because a program that writes a library and loads it looks like malware to virus scanners. So next to the `.exe` there may be `hermes.dll` (only with `--hermes=prebuilt`), `WebView2Loader.dll` (apps with a `WebView`), the libraries of plugins (`onnx` brings `onnxruntime.dll` and the VC++ runtime, which a fresh Windows doesn't have) and the folders of `windows.files`. Zip the folder or give it to an installer; no runtime has to be installed. Sign the `.exe`: the assets in it are not encrypted, but the signature breaks when somebody changes them.

## Variants for stores

Settings of a variant replace those of the same name; the code sees `APP_VARIANT`:

```json
"lupineNative": {
  "id": "com.example.myapp",
  "plugins": { "wechat": { "appId": "wx0000000000000000" } },
  "variants": {
    "googleplay": { "plugins": { "purchases": {} } },
    "demo": { "id": "com.example.myapp.demo", "title": "My App Demo" }
  }
}
```

```bash
npx lupine-native android --app=my-app --release --bundle --variant=googleplay
```

```ts
declare const APP_VARIANT: string;
const payBy = APP_VARIANT === 'googleplay' ? 'store' : 'wechat';
```

A variant is built into its own folder (`android-googleplay`). `--id=com.example.myapp.beta` makes an app that can be installed beside the released one.

## Before an upload

- `lupine-native test <platform>` on each platform, see [Testing](testing); a real Windows for the Windows version.
- Try the release build on a device: `npx lupine-native android --app=my-app --release --install --run`.
- Remove test ad units and test keys; check that `.env.mobile` has the address of your server.
