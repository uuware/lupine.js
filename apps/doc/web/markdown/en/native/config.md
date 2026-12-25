---
title: Configuration
---

# Configuration

## package.json of the app

All settings of an app are in `lupineNative` of its `package.json`; its version number is `version`.

```json
{
  "name": "my-app-app",
  "version": "1.2.0",
  "lupineNative": {
    "name": "MyApp",
    "title": "My App",
    "id": "com.example.myapp",
    "build": 12,
    "entry": { "native": "src/index.native.tsx", "test": "src/index.test.tsx", "web": "src/index.web.tsx" },
    "scheme": "myapp",
    "icon": "assets/icon.png",
    "splash": { "image": "assets/logo.png", "backgroundColor": "#1677ff" },
    "orientation": "portrait",
    "window": "1200x800",
    "permissions": ["camera", "microphone", "location", "notifications"],
    "plugins": { "wechat": { "appId": "wx0000000000000000" } },
    "modules": "native",
    "variants": { "demo": { "id": "com.example.myapp.demo", "title": "My App Demo" } },
    "android": { "signing": "../keys/android.properties" },
    "ios": { "plist": { "NSCameraUsageDescription": "To scan codes" }, "entitlements": {} },
    "macos": { "plist": {}, "entitlements": {}, "files": { "tools": "bin/macos" } },
    "windows": { "files": { "tools": "bin/windows" }, "webp": true }
  }
}
```

| Key | Default | Meaning |
| --- | --- | --- |
| `name` | `LupineApp` | file name of the program: letters and digits |
| `title` | `name` | the name that is shown under the icon and in the title bar |
| `id` | `com.example.lupine` | bundle id (Apple), applicationId (Android) |
| `build` | 1 | build number: versionCode, CFBundleVersion; `lupine-native bump` raises it |
| `entry` | | entry files: `native` (iOS, Android, macOS, Windows), `test` (for `--test`), `web` |
| `scheme` | made from `id` | links `scheme://...` open the app, see `onURL` in [Navigation](navigation) |
| `icon` | | one square PNG, best 1024 pixels; the icons of every platform are made from it |
| `splash` | | while the app starts: `image`, `backgroundColor` |
| `orientation` | both | `portrait` or `landscape` on phones; an iPad can always turn |
| `window` | | first size of the window on desktops, such as `"1200x800"` |
| `permissions` | | see below |
| `httpHosts` | | domains (with their subdomains) that have no `https`, such as `["old.example.com"]`: to any other a released app speaks only `https` (Android, iOS, macOS) |
| `plugins` | | [plugins](plugins) and their options |
| `modules` | | folder of the app's own [C++ code](cpp-modules) |
| `engine` | `hermes` | `quickjs`: QuickJS instead (iOS, macOS, Windows) |
| `hermes` | `source` | `prebuilt`: the libraries of Meta and Microsoft, see [Getting started](started) |
| `variants` | | settings for one store or edition, chosen with `--variant`, see [Release](release) |
| `env` | | keys of the env file that the app has too though they don't start with `WEB.`, such as `["CMS_PACK_KEY"]` (see below) |
| `android.signing` | | properties file with the release key, see [Release](release) |
| `harmony.signing` | `dist/cert/harmony/sign-release.json5` | the `sign-config.json5` of DevEco Studio, see [Release](release) |
| `ios`, `macos`: `plist`, `entitlements` | | added to Info.plist and to the entitlements |
| `ios.privacy` | | more reasons for the privacy manifest: `{ "<category>": ["<reason>"] }` (see [Release](release)) |
| `macos`, `windows`: `files` | | `{ "folder": "source folder" }`: folders that come with the program, see [Desktops](desktop) |
| `windows.webp` | | `true`: WebP pictures from the network can be shown on Windows. With `.webp` files in the app the decoder is added anyway |

### permissions

| Name | Android | iOS, macOS |
| --- | --- | --- |
| `microphone` | `RECORD_AUDIO` | usage text (always there) |
| `camera` | `CAMERA` | usage text (always there) |
| `photos` | | saving to the photo library (always there) |
| `location` | `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION` | usage text |
| `notifications` | `POST_NOTIFICATIONS`, `RECEIVE_BOOT_COMPLETED` | |
| `backgroundAudio` | `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK`, `WAKE_LOCK` and a service | `UIBackgroundModes`: `audio` |
| `biometrics` | `USE_BIOMETRIC` | Face ID usage text |
| `motion` | | usage text |

Any other name is an Android permission, such as `BLUETOOTH_CONNECT`. The usage texts have English defaults ("MyApp uses your location."); put your own into `ios.plist` / `macos.plist`. A permission is asked for at run time with `requestPermission` (see [The device](device)).

## lupine.json of the project

`lupine-native` reads three keys of the `lupine.json` in the folder of the app or above it (the file of lupine-build):

| Key | Meaning |
| --- | --- |
| `nativeApp` | folder of the app inside the project, default `app`: `--app=my-app` finds `apps/my-app/app` |
| `nativeOut` | where the builds go, default `dist/native` |
| `markdownEntryPoints` | `{ indir, outdir }`: the Markdown of a lupine.press site is built before the bundle (the `doc-starter` template, `lupine.press/native`) |

## The command

```text
lupine-native <web|macos|ios|android|windows> [options]
```

| Option | Meaning |
| --- | --- |
| `--app=<folder or name>` | the app: a folder with a `package.json` that has `lupineNative`, or a project (`apps/<name>`, its `nativeApp`); default the current folder |
| `--out=<folder>` | default `<nativeOut>/<name of package.json>/<platform>[-<variant>]` |
| `--run` | run it afterwards; iOS: in the simulator; Android, iOS `--device`: install and start |
| `--release` | minified and optimized; `.env.production` instead of `.env.development` |
| `--env=<file>` | the env file whose `NODE_ENV` and `WEB.*` keys go into the bundle (see below) |
| `--variant=<name>` | the settings of `lupineNative.variants.<name>`; `APP_VARIANT` in the code |
| `--define=NAME=value` | a constant of the bundle (a string), such as `SUITE` of the tests of `native-demo` |
| `--id=<id>` | another app id, to install it next to the released app |
| `--bump` | the next version right before the build, as `lupine-native bump` |
| `--install` | Android, iOS: onto a connected device; `--rebuild`, `--no-build` (built only when there is none), `--in=<folder, .apk or .app>` (nothing is built) |
| `--serial=<id>` | the device: its id (adb, udid) or a part of its name |
| `--device` `--team=<id>` `--provision` | iOS: a build for devices, the team that signs, let Xcode register the app id and the device |
| `--simulator=<name or udid>` | iOS: default the one that is booted |
| `--abis=<list>` | Android, default `arm64-v8a,x86_64` |
| `--bundle` | Android: an `.aab` for Google Play instead of an `.apk` |
| `--one-file`, `--no-one-file` | Windows: the bytecode and the assets inside the `.exe`; release builds do it by default |
| `--llvm-mingw=<folder>` | Windows on a Mac or Linux: another llvm-mingw than the downloaded one (or the variable `LLVM_MINGW`) |
| `--engine=quickjs` | QuickJS-ng instead of Hermes |
| `--hermes=source\|prebuilt` | Hermes built here and linked into the program (default), or the prebuilt libraries |
| `--aot` | experimental: the JavaScript compiled to machine code (Static Hermes) instead of bytecode, see [JavaScript as machine code](../articles/js-machine-code) |
| `--watch` | web: bundle again when a source changes |
| `--test` | the `test` entry and the test functions of the shell, see [Testing](testing) |
| `--jobs=<n>` | parallel compilations, default 8 |

More commands:

| Command | |
| --- | --- |
| `lupine-native test <macos\|ios\|android\|windows> --app=...` | builds the test entry, runs it, shows the result, see [Testing](testing) |
| `lupine-native bump --app=...` | `version` 1.1.0 → 1.1.1 and `lupineNative.build` + 1 |
| `lupine-native icons --app=... [--out=<folder>]` | favicons, touch icons and `site.webmanifest` of the web site from `lupineNative.icon`, into `web/assets`; it prints the `<link>` tags for `web/src/index.html` |
| `lupine-native devices` | connected phones and tablets (Android, and iOS on a Mac) |
| `lupine-native doctor [platform]` | what is missing on this computer |
| `lupine-native docker <android\|windows\|web> ...` | the same build in a container |
| `lupine-native hermes [--update[=version\|tested]]` | the version of Hermes, see [Getting started](started) |

## Env files and constants

The bundle gets these constants (lupine-build gives the same to a page):

| Constant | Value |
| --- | --- |
| `process.env.NODE_ENV` | `NODE_ENV` of the env file; without one `production` with `--release`, otherwise `development` |
| `APP_VARIANT` | `--variant`, `''` without |
| `APP_VERSION` | `version` of the app's `package.json` |
| `APP_BUILD` | `lupineNative.build` (a number) |

```ts
declare const APP_VERSION: string;
if (process.env.NODE_ENV === 'development') console.log('debug build', APP_VERSION); // left out of production bundles
```

The env file is `--env=<file>`, otherwise `.env.production` with `--release` and `.env.development` without, looked for in the folder of the app and above it. Its format is that of lupine-build (`KEY=value`, `#!import .env`). Keys that start with `WEB.` (and `<name in lupine.json>.WEB.`, for one app) go into the bundle; `webEnv` reads them:

```ts
import { webEnv } from 'lupine.native.core';

const base = webEnv('API_BASE_URL', ''); // WEB.API_BASE_URL; webEnv('API_PORT', 80) is a number
```

They are public: everybody who has the app can read them. Secrets belong into the server's `.env` without `WEB.`. In a page of a site the server sends its own `WEB.*` values, which take the place of those in the bundle.

`lupineNative.env` lists keys that the app needs but the server keeps from browsers, such as `CMS_PACK_KEY` (the key of the pages packs of lupine.cms): native builds have them as `webEnv('CMS_PACK_KEY')` (`KEY:<name in lupine.json>` before `KEY`), web pages and mini programs never. They are in the app all the same: whoever takes the app apart can find them.

An app that calls the API of your server needs its address; the web site doesn't (it calls the server it comes from). Projects of create-lupine have `.env.mobile` for that: it imports `.env` and sets `WEB.API_BASE_URL=https://your-server/`. Build the store versions with it:

```bash
npx lupine-native android --app=my-app --release --env=.env.mobile
```

## Importing files

Pictures, sounds, videos, fonts and other binary files are imported as an address (`asset:/...` on native platforms, a URL next to the page on the web); text files are imported as a string.

```tsx
import { Image, Svg } from 'lupine.native.core';
import photo from './photo.jpg';
import logo from './logo.svg';

export const Pictures = () => (
  <>
    <Image src={photo} style={{ width: 120, height: 80 }} />
    <Svg markup={logo} style={{ width: 40, height: 40 }} />
  </>
);
```

| As | Extensions |
| --- | --- |
| address | `png jpg jpeg webp gif mp3 m4a aac ogg wav mp4 ttf otf wasm bin onnx` |
| text | `svg txt vjs html md` |

Bundled files can be read (`files.read('asset:/...')`) but not written.
