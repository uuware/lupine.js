---
title: Getting started
---

# Getting started

## Create an app

Every template of `create-lupine` is an app for iOS, Android, macOS, Windows and the web, together with its web site:

```bash
npx create-lupine@latest my-app     # asks for a template: fullstack-note, responsive-starter, fullstack-starter, doc-starter, cv-starter
cd my-app
npm install
npx lupine-native doctor            # what is missing on this computer, and how to get it
npm run run-mac                     # the app on this Mac; run-ios, run-android, run-exe
npm run dev                         # the web site with the app
```

The project has these scripts for its app (`--app=my-app` finds `apps/my-app/app`):

| Script | Command |
| --- | --- |
| `run-mac` | `lupine-native macos --run --app=my-app` |
| `run-exe` | `lupine-native windows --run --app=my-app` (on a Mac or Linux: in Wine) |
| `run-ios` | `lupine-native ios --install --run --app=my-app`: onto a connected iPhone |
| `run-android` | `lupine-native android --install --run --app=my-app`: onto a connected phone or a running emulator |
| `build-android` | `lupine-native android --release --app=my-app` |
| `bump` | `lupine-native bump --app=my-app`: the next version, see [Release](release) |
| `icons` | `lupine-native icons --app=my-app`: the icons of the web site from the icon of the app |
| `native` | `lupine-native` itself: `npm run native -- ios --app=my-app --run` (the simulator) |

In the repository of lupine.js the same is `npm run native -- <platform> --app=<name in apps/> ...`, for example `npm run native -- macos --app=native-demo --run`.

## What each platform needs

```bash
npx lupine-native doctor            # all platforms
npx lupine-native doctor android    # one of them
```

A build checks first, too, and says what is missing. Nothing has to be put into the path by hand: the Android SDK, the JDK of Android Studio and Visual Studio are found where they are installed.

| Platform | Needs |
| --- | --- |
| web | Node.js 20+ |
| macOS | a Mac, the command line tools of Xcode, CMake 3.22+, git |
| iOS | a Mac, Xcode (with an iOS simulator), CMake 3.22+, git |
| Android (any computer) | the Android SDK with the NDK 27.1.12297006, a JDK 17+ (Android Studio has one), git. CMake and Ninja of the SDK are enough |
| Windows, on a Mac or Linux | CMake 3.22+, git; the compiler (llvm-mingw) is downloaded with the first build. `--run` opens the `.exe` with Wine (`brew install --cask wine-stable`, `sudo apt install wine`) |
| Windows, on Windows | Visual Studio with "Desktop development with C++" (the Build Tools are enough), CMake 3.22+, git |
| Android and Windows, with Docker | only Node.js and Docker: `npx lupine-native docker android --app=my-app` (or `windows`, `web`) builds in a container that has the SDK, the NDK, a JDK and CMake. The image is made once (about 4 GB); what is built stays in the volume `lupine-native-cache`. A container has no screen: install the apk with `adb install`, open the `.exe` with Wine |

Python is not needed. iOS and macOS can be built on a Mac only.

## The project

```text
apps/my-app/
  app/            the app: package.json (with "lupineNative"), tsconfig.json, src/
  web/            the web site: web/src/index.tsx imports the web version of the app (one bundle)
  api/            the API of the server (routes under /api); only in the fullstack templates
  lupine.json     what lupine-build makes; "nativeApp": "app" and "nativeOut": "dist/native" for lupine-native
```

`app/package.json` (all settings: [Configuration](config)):

```json
{
  "name": "my-app-app",
  "version": "0.1.0",
  "private": true,
  "lupineNative": {
    "name": "MyApp",
    "id": "com.example.myapp",
    "entry": {
      "native": "src/index.native.tsx",
      "test": "src/index.test.tsx",
      "web": "src/index.web.tsx"
    }
  },
  "dependencies": {
    "lupine.native.components": "^1.1.0",
    "lupine.native.core": "^1.1.0"
  }
}
```

create-lupine sets `name` and `id` (`com.example.<project>`); change the id to one of yours before the first release.

The app itself is in `app/src/app.tsx`; the entry files start it:

```tsx
// src/index.native.tsx: iOS, Android, macOS, Windows
import { runApp } from 'lupine.native.core/native';
import { App } from './app';

runApp(App);
```

```tsx dom
// src/index.web.tsx: AppPage is the page of the site (web/src/index.tsx); start is for `lupine-native web`
import { onCleanup, serverRequest, View } from 'lupine.native.core';
import { router } from 'lupine.native.components';
import { runApp } from 'lupine.native.core/web';
import { App } from './app';

// the address bar shows the page of the app (/me), the buttons of the browser go back and forward in it
export const followAddress = () => router.followUrl();

export const AppPage = () => {
  if (!serverRequest()) onCleanup(followAddress());
  return (
    <View style={{ height: '100%' }}>
      <App />
    </View>
  );
};

// the app without the site: lupine-native web starts it in document.body
export const start = (container: HTMLElement) => runApp(AppPage, container);
```

`tsconfig.json` has no `dom`, so the editor marks browser functions as errors; the web entry is the only file that may use them:

```json
{
  "compilerOptions": {
    "target": "es2020",
    "lib": ["es2020"],
    "types": [],
    "jsx": "react-jsx",
    "jsxImportSource": "lupine.native.core",
    "module": "esnext",
    "moduleResolution": "bundler",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true
  },
  "include": ["src"],
  "exclude": ["src/index.web.tsx"]
}
```

## Run

```bash
npx lupine-native macos   --app=my-app --run
npx lupine-native windows --app=my-app --run
npx lupine-native ios     --app=my-app --run       # the booted simulator (or one is started); --simulator=<name>
npx lupine-native android --app=my-app --run       # the connected phone or emulator; --serial=<id> if there are several
npx lupine-native web     --app=my-app --watch     # a static page with the app alone
```

The result is in `<nativeOut>/<name of app/package.json>/<platform>`, such as `dist/native/my-app-app/macos`. What `console.log` writes appears in the terminal (on Android also `adb logcat -s lupine`).

The web site with the app (pages rendered on the server, the API) is `npm run dev`, see [The web and SSR](web-target).

## On devices

```bash
npx lupine-native devices                                    # connected phones and tablets, with id and name
npx lupine-native android --app=my-app --install --run       # build (or take the last build) and install
npx lupine-native ios --app=my-app --install --run --team=ABCDE12345
npx lupine-native ios --app=my-app --device --team=ABCDE12345 --provision   # the first time: Xcode registers the app id and the device
```

- `--install` chooses the device before the build: the only one, `--serial=<id or part of the name>`, or it asks. If a build is there, it asks whether to take it (and says when the source is newer); `--rebuild` and `--no-build` answer beforehand (`--no-build` builds only when there is no build yet).
- iOS signs with the certificates and profiles that are on this Mac (`--team`); without `--team` a device build is unsigned.
- Android: `--abis=arm64-v8a` builds only for phones (default `arm64-v8a,x86_64`, the second one for emulators). If installing fails with `INSTALL_FAILED_UPDATE_INCOMPATIBLE`, the app on the phone is signed with another key: uninstall it first.

## Files for one platform

`name.ios.tsx` comes before `name.native.tsx` (all four native platforms), which comes before `name.tsx`; for the web it is `name.web.tsx`. For small differences use `Platform`:

```tsx
import { Platform } from 'lupine.native.core';

const padding = Platform.OS === 'web' ? 0 : 8; // 'ios' | 'android' | 'macos' | 'windows' | 'web'
const text = Platform.select({ ios: 'iPhone', android: 'Android', default: 'other' });
```

## The JavaScript engine

The first build for a platform compiles Hermes from source: about 10 minutes on four fast cores, only this once. It is kept for all projects of the user, in `~/Library/Caches/lupine-native` on a Mac, `%LOCALAPPDATA%\lupine-native` on Windows, `~/.cache/lupine-native` on Linux (the variable `LUPINE_DEPS` sets another folder). Later builds only link it, which takes seconds. The program runs bytecode only, so debug builds are compiled to bytecode, too; there is no `eval` and no `Intl` (dates, sorting and case follow the language of the system).

`--hermes=prebuilt` (or `"hermes": "prebuilt"` in `lupineNative`) takes the libraries of Meta and Microsoft instead: nothing to wait for, a larger program.

The compiler `hermesc` and the engine have to be of one version, so they are chosen together: a new environment takes the version that went through the tests of all platforms, whose checksums are in lupine.native.core, and writes it to `hermes.json` in that folder; it doesn't change by itself.

```bash
npx lupine-native hermes                           # the version here, the tested and the newest one
npx lupine-native hermes --update                  # the newest stable one
npx lupine-native hermes --update=tested           # the one that went through the tests of all platforms
npx lupine-native hermes --update=260318099.0.9    # this one; or the variable LUPINE_HERMES, for a team
```

Everything that is downloaded is checked by its hash: Hermes from GitHub (`facebook/hermes`), `hermesc` from npm (`hermes-compiler`), llvm-mingw from GitHub (`mstorsjo/llvm-mingw`), the prebuilt libraries from Maven and NuGet (see `bin/deps.js`).

## Windows programs with Wine

On a Mac or Linux `--run` starts the `.exe` with Wine. The first time it makes an environment of its own, `~/.wine-lupine`, and lets fonts of this computer take the place of those of Windows (Segoe UI, Microsoft YaHei), so that Chinese texts can be read; `WINEPREFIX` sets another one. Wine has no Direct2D, web views and videos don't work there: try the program on a real Windows before a release (see [Testing](testing)).
