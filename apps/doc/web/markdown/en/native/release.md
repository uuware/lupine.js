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

## Signing for HarmonyOS

HarmonyOS installs only signed packages. Sign one project in DevEco Studio (Project Structure, Signing Configs) or make the files in AppGallery Connect, and keep them together, out of git, in `dist/cert/harmony`:

| | |
| --- | --- |
| `harmony.p12`, `material/` | the key, and what DevEco Studio encrypts its passwords with (it has to lie beside the key): for all apps |
| `debug.cer`, `release.cer` | the two certificates: for all apps |
| `<bundle name>-debug.p7b` | profile for your own phones, whose ids are in it |
| `<bundle name>-release.p7b` | profile for AppGallery and its cloud phones; a phone refuses to install such a package directly (9568322) |
| `sign-debug.json5`, `sign-release.json5` | the `sign-config.json5` of DevEco Studio; paths may be relative to the file, `{id}` is the bundle name: `"profile": "{id}-debug.p7b"` |

```bash
npx lupine-native harmony --app=my-app --signing=debug --id=com.example.test   # for a phone of your own
npx lupine-native harmony --app=my-app --release --bundle                      # .app for AppGallery Connect, sign-release.json5
```

Unlike a keystore of Android, a profile belongs to one bundle name. To try out several apps one test id is enough: `--id` builds each of them with it (they replace each other on the phone). Only an app that goes into the store needs a release profile of its own. `--signing` and `lupineNative.harmony.signing` also take the path of any `sign-config.json5`.

## iOS, macOS

- `--device --team=<id>` signs with the certificates and profiles that are on this Mac; `--provision` lets Xcode register the app id and the device with Apple. The team can also come from the variable `LUPINE_TEAM`.
- Usage texts and other entries of Info.plist belong in `lupineNative.ios.plist` (`macos.plist`), capabilities in `entitlements`. Plugins add their own.
- Info.plist says `ITSAppUsesNonExemptEncryption` false (HTTPS and the encryption of the system are exempt), so App Store Connect doesn't ask about export compliance at each upload. An app with encryption of its own sets it to `true` in `ios.plist`.
- An iOS app gets the privacy manifest `PrivacyInfo.xcprivacy` that the App Store wants, with the reasons for the APIs lupine.native.core uses (UserDefaults for `localStorage`, file timestamps, the time since the start). Plugins add theirs; an app adds more with `lupineNative.ios.privacy`: `{ "NSPrivacyAccessedAPICategoryDiskSpace": ["E174.1"] }`.
- Sign and notarize a macOS program with `codesign` and `notarytool` after the build. Files of `macos.files` that are programs are signed ad hoc by the build.

## The App Store and TestFlight

```bash
npx lupine-native ios --app=my-app --ipa --release --device --team=ABCDE12345 --env=.env.mobile   # archive, .ipa
npx lupine-native ios --app=my-app --upload                                                        # to App Store Connect
```

- `--ipa` archives the app and exports `<nativeOut>/<app>/ios/<name>-<version>-<build>.ipa` for App Store Connect. The first time, add `--provision`: Xcode makes the distribution certificate and the profile for the App Store with the account in Xcode → Settings → Accounts.
- `--upload` uploads the newest `.ipa` of the folder (with `--variant`, the folder of the variant). After some minutes of processing it is in TestFlight.
- Uploading needs an App Store Connect API key, in `dist/cert` of the project (another folder: `--cert=<folder>`; `dist` is not in git):

```
dist/cert/AuthKey_<KEY_ID>.p8   App Store Connect → Users and Access → Integrations → App Store Connect API → Team Keys:
                                +, access App Manager; the key can be downloaded only once
dist/cert/appstore.json         { "keyId": "<KEY_ID>", "issuerId": "<the Issuer ID above the keys>" }
```

Without a key, upload the `.ipa` with Transporter (free in the Mac App Store), or in Xcode (see below): Product → Archive, then Distribute App.

## Xcode and Android Studio

```bash
npx lupine-native ios     --app=my-app --open --release --device --team=ABCDE12345
npx lupine-native android --app=my-app --open --release
```

- The first time `--open` makes the project (the iOS project of CMake, without building it; an Android Studio project in `<nativeOut>/<app>/android/studio`) and opens it; after that it opens it. `--rebuild` makes it again: after a change of `lupineNative` (id, name, version, icons, permissions, plugins) or of `--env` and `--variant`, which the project keeps.
- Before each build in Xcode or Android Studio the JavaScript is bundled again with the same options, so Run and Archive always take the newest code and assets; after a change of the code, build again there.
- The Xcode project is made by CMake: what is changed in Xcode is lost when it is made again; settings belong in `lupineNative`. The app module in Android Studio is the shell in lupine.native.core: a change of its Kotlin or C++ changes the package.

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
