---
title: Configuration
---

# Configuration

## package.json

All settings of an app are in `lupineNative` of its `package.json`; the version number is `version`.

```json
{
  "name": "my-app",
  "version": "1.2.0",
  "lupineNative": {
    "name": "MyApp",
    "title": "My App",
    "id": "com.example.myapp",
    "build": 12,
    "scheme": "myapp",
    "icon": "assets/icon.png",
    "splash": { "image": "assets/logo.png", "backgroundColor": "#1677ff" },
    "permissions": ["camera", "microphone", "location", "notifications"],
    "entry": { "native": "src/index.native.tsx", "test": "src/index.test.tsx", "web": "src/index.web.tsx" },
    "plugins": { "wechat": { "appId": "..." } },
    "modules": "native",
    "window": "1200x800",
    "variants": { "store": { "id": "com.example.myapp.store" } },
    "android": { "signing": "keys/signing.properties" },
    "ios": { "plist": { "UIRequiresFullScreen": true }, "entitlements": {} },
    "macos": { "plist": {}, "files": { "tools": "bin/macos" } },
    "windows": { "files": { "tools": "bin/windows" } }
  }
}
```

| | |
| --- | --- |
| `name` | file name of the program: letters and digits only |
| `title` | the name that is shown, default: `name` |
| `id` | id of the app (bundle id, applicationId) |
| `build` | build number (versionCode, CFBundleVersion), default 1 |
| `scheme` | links `scheme://...` open the app; default: made from `id` |
| `icon` | one square PNG, best with 1024 pixels; what each platform needs is made from it |
| `splash` | while the app starts: `image`, `backgroundColor` |
| `permissions` | see below |
| `entry` | entry files for native, tests and the web |
| `plugins` | [plugins](plugins) and their options |
| `modules` | folder of the app's own [C++ code](cpp-modules) |
| `window` | size of the window on desktops |
| `variants` | for stores or channels, see [Release](release) |
| `android.signing` | signing, see [Release](release) |
| `ios` `macos`: `plist` `entitlements` | added to Info.plist and the entitlements |
| `macos` `windows`: `files` | folders that come with the program, see [Desktops](desktop) |
| `windows.webp` | `true`: WebP from the network can be read on Windows. With `.webp` files in the app the decoder (libwebp) is added anyway; other apps and platforms are not affected |

### permissions

`microphone`, `camera`, `location`, `notifications`, `biometrics`, `motion`, `photos`. Other names are Android permissions (such as `BLUETOOTH_CONNECT`). The usage texts of iOS and macOS have defaults; put your own into `ios.plist`:

```json
"ios": { "plist": { "NSCameraUsageDescription": "To scan codes" } }
```

## Command line

```text
lupine-native <web|macos|ios|android|windows> [options]
```

| | |
| --- | --- |
| `--app=<folder>` | the app, default: the current folder; or the name of one in `apps/`: `apps/<name>/<nativeApp>` (`nativeApp` of its `lupine.json`, default `app`), or `apps/<name>` |
| `--out=<folder>` | default: `<nativeOut>/<app>/<platform>[-<variant>]`; `nativeOut` comes from a `lupine.json` in the folder of the app or above it (that of lupine-build), from the project folder, default `dist/native` |
| `--run` | run it afterwards (phones: install and run) |
| `--install` | Android, iOS: onto a connected phone. A build that is there can be used (it asks, and says when the source is newer); `--rebuild` / `--no-build` without asking. One device: that one; several: it asks, or `--serial`. With `--run` it is started, too |
| `--in=<folder or file>` | with `--install`: another output folder (that of `--out`), or an `.apk` / `.app`; nothing is built (also `--install=<…>`) |
| `--bump` | before the build: the next version, see `lupine-native bump` |
| `--release` | minified, bytecode; `.env.production` instead of `.env.development` |
| `--test` | uses `entry.test` and opens the test interface, see [Testing](testing) |
| `--variant=<name>` | settings of `variants`; `APP_VARIANT` in code |
| `--env=<file>` | the env file of lupine-build whose `NODE_ENV` and `WEB.*` keys get into the bundle; default `.env.production` with `--release`, otherwise `.env.development`, in the folder of the app or above it |
| `--define=NAME=value` | a constant in the code (a string), such as `SUITE` of the tests of `apps/native-demo` |
| `--id=<id>` | another id, to have it beside the released app |
| `--watch` | web: bundle again when sources change |
| `--device` `--team=<id>` `--provision` | iOS devices, team that signs, let Xcode register |
| `--simulator=<name>` | iOS simulator, default: the one that is booted |
| `--serial=<id>` | device: its id (adb, udid) or a part of its name |
| `--abis=<list>` | Android, default `arm64-v8a,x86_64` |
| `--bundle` | Android: an `.aab` (for Google Play) |
| `--llvm-mingw=<folder>` | another llvm-mingw than the one that is downloaded (or the variable `LLVM_MINGW`), for Windows programs on a Mac or Linux |
| `--engine=quickjs` | QuickJS instead of Hermes (iOS, macOS, Windows): smaller, slower JS; or `lupineNative.engine` |
| `--hermes=source` `--hermes=prebuilt` | Hermes built from source and linked into the program (default), or the prebuilt libraries, see [Getting started](started); or `lupineNative.hermes` |
| `--one-file` `--no-one-file` | Windows: the bytecode and the assets in the exe or not; release builds do by default |
| `--jobs=<n>` | parallel compilations, default 8 |

More commands:

```bash
npx lupine-native devices                    # connected phones and tablets: Android and (on a Mac) iOS, with id, name, state
npx lupine-native bump --app=my-site         # for the stores: version 1.1.0 -> 1.1.1, lupineNative.build + 1
npx lupine-native android --app=my-site --release --install   # onto a connected phone
```

The code sees these constants (the same in a page of lupine-build):

| | |
| --- | --- |
| `process.env.NODE_ENV` | `NODE_ENV` of the env file; without one `production` with `--release`, otherwise `development` |
| `APP_VARIANT` | `--variant`, `''` without |
| `APP_VERSION` | `version` of the package.json of the app |
| `APP_BUILD` | `lupineNative.build` |

```ts
if (process.env.NODE_ENV === 'development') console.log('debug build'); // not in the bundle of a production build
```

`webEnv('API_BASE_URL', '')` of `lupine.native.core` reads the keys `WEB.*` (and `<app>.WEB.*`) of the env file, as `webEnv` of `lupine.web`: they are public, and the bundle has them. In the page of a site the server's newer values are taken.

An app that calls the API of your server needs its address, the site doesn't (it calls the server it comes from). Projects of create-lupine have `.env.mobile` for that: it imports `.env` and sets `WEB.API_BASE_URL=https://your-server/`. Build the apps for the stores with it: `npm run native -- android --app=my-app --release --env=.env.mobile`.

## Importing files

Pictures, fonts, audio and video are imported as an address (`asset:/...` on native, a URL on the web); `.svg` and `.txt` are texts.

```tsx
import { Image, Svg } from 'lupine.native.core';
import photo from './photo.jpg';
import logo from './logo.svg';

const Pictures = () => (
  <>
    <Image src={photo} style={{ width: 120, height: 80 }} />
    <Svg markup={logo} style={{ width: 40, height: 40 }} />
  </>
);
```

Kinds: `png jpg webp gif mp3 m4a aac ogg wav mp4 ttf otf bin`.
