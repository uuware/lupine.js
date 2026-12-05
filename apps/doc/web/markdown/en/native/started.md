---
title: Getting started
---

# Getting started

## What each platform needs

Ask what is missing on this computer, and how to get it:

```bash
npx lupine-native doctor            # all platforms
npx lupine-native doctor android    # one of them
```

A build asks first, too, and says what is missing. Nothing has to be put into the path by hand: the Android SDK, the JDK of Android Studio and Visual Studio are found where they are installed.

| | |
| --- | --- |
| web | Node.js 20+ |
| macOS | a Mac, the command line tools of Xcode, CMake 3.22+, git |
| iOS | a Mac, Xcode, CMake 3.22+, git |
| Android (any computer) | Android SDK with the NDK 27.1.12297006, JDK 17+, git. CMake and Ninja of the SDK are enough |
| Windows, on a Mac or Linux | CMake 3.22+, git; the compiler (llvm-mingw, a program of this computer) is downloaded with the first build. On a Mac this is the easiest way: no virtual machine, no Docker; `--run` opens the `.exe` with Wine |
| Android and Windows, with Docker | only Node.js and Docker ([Docker Desktop](https://www.docker.com/products/docker-desktop), or another one such as OrbStack or Colima): `npx lupine-native docker android --app=...` (or `windows`) builds in a container that has the SDK, the NDK, a JDK and CMake. The image is made once (about 4 GB); what is built stays in the volume `lupine-native-cache`: the first build takes about 20 minutes, the next ones about as long as without Docker (20 seconds for an app). A container has no screen: install the apk with `adb install`, open the `.exe` with Wine |
| Windows, on Windows | Visual Studio with C++ (the Build Tools are enough), CMake 3.22+, git |

Tested: on a Mac all five; on Windows 11 with Visual Studio Build Tools 2022 the Windows and the Android version (from a new installation of Node, git, CMake, the Build Tools, JDK 17 and the Android SDK). On Linux (Docker, Debian 12) Android and Windows. Python is not needed.

## Create an app

`create-lupine` makes a project from a template. Every template is an app for iOS, Android, macOS, Windows and the web, with its site:

```bash
npx create-lupine@latest my-app     # fullstack-note, responsive-starter, fullstack-starter, doc-starter or cv-starter
cd my-app
npm install
npx lupine-native doctor            # what is missing, and how to get it
npm run native -- macos --app=my-app --run
```

Or in the repository, copy a template (`apps/native-demo` shows everything else):

```bash
git clone https://github.com/uuware/lupine.js.git
cd lupine.js
npm install
cp -R apps/lupine-template-fullstack-note apps/my-app     # or apps/lupine-template-responsive-starter, without a backend
```

The project has the app in `app/` and what the server needs next to it, as every app of the repository:

| Folder | |
| --- | --- |
| `app/` | the app: `package.json` with `lupineNative`, `src/`, `tsconfig.json` |
| `web/` | the page of the web site; `web/src/index.tsx` imports the web version of the app, so both are one bundle |
| `api/` | the API of the app on the server (routes under `/api`); without it the server is the default one of lupine-build (the web files and the pages rendered on the server) |
| `lupine.json` | what `npm run dev` builds: the page with the app, the API. `"nativeApp": "app"` gives the build what lupine.native needs: `.web.tsx` first, the loaders of files, the constants |

In a copy change the name in `lupine.json` (`"name"`) and `apps/my-app/app/package.json` (create-lupine does it itself; all settings are in [Configuration](config)):

```json
{
  "name": "my-app",
  "version": "1.0.0",
  "private": true,
  "lupineNative": {
    "name": "MyApp",
    "title": "My App",
    "id": "com.example.myapp",
    "entry": {
      "native": "src/index.native.tsx",
      "test": "src/index.test.tsx",
      "web": "src/index.web.tsx"
    }
  },
  "dependencies": {
    "lupine.native.components": "^1.0.0",
    "lupine.native.core": "^1.0.0"
  }
}
```

The app itself is in `app/src/app.tsx`; the entries start it:

```tsx
// src/index.native.tsx
import { runApp } from 'lupine.native.core/native';
import { App } from './app';

runApp(App);
```

```tsx dom
// src/index.web.tsx: AppPage is the page of the site (web/src/index.tsx); lupine-native web calls start
import { onCleanup, serverRequest, View } from 'lupine.native.core';
import { router } from 'lupine.native.components';
import { runApp } from 'lupine.native.core/web';
import { App } from './app';

export const followAddress = () => router.followUrl(); // the address bar follows the pages of the app

export const AppPage = () => {
  if (!serverRequest()) onCleanup(followAddress());
  return (
    <View style={{ height: '100%' }}>
      <App />
    </View>
  );
};

export const start = (container: HTMLElement) => {
  const stop = followAddress();
  const dispose = runApp(App, container);
  return () => (dispose(), stop());
};
```

There is no `dom` in `tsconfig.json`, so the editor marks browser functions as errors:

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

In the root of the repository it is `npm run native -- ...`, in a project of your own `npx lupine-native ...`, with the same arguments:

```bash
npm run native -- web     --app=apps/my-app --watch
npm run native -- macos   --app=apps/my-app --run
npm run native -- ios     --app=apps/my-app --run
npm run native -- android --app=apps/my-app --run
npm run native -- windows --app=apps/my-app --run
```

The result is in `dist/native/<app>/<platform>`.

The site with the app (the page, the API): `my-app` in `APPS` of `.env` and `DOMAINS:my-app=my-app.app.localhost`, then `npm run dev` and http://my-app.app.localhost:11080/. The address bar follows the pages of the app (`/me`), and the server renders the pages of `web/src/index.tsx`. `web` above makes a static page of the app alone, where the address bar stays the same.

### The JS engine

The first build for a platform compiles Hermes from source (about 10 minutes on four fast cores, half an hour in a small virtual machine; only this once; it needs no more than is listed above). It is kept for all projects of the user: in `~/Library/Caches/lupine-native` on a Mac, `%LOCALAPPDATA%\lupine-native` on Windows, `~/.cache/lupine-native` on Linux (`LUPINE_DEPS` is another folder; in this repository it is `lupine.native.core/.deps`). It is linked into the program; later builds only link, which takes seconds. The program has no compiler for scripts and runs bytecode only, so debug builds are compiled to bytecode, too; there is no `eval` and no `Intl` (dates, sorting and case follow the language of the system).

`--hermes=prebuilt` takes the libraries of Meta and Microsoft instead: nothing to wait for, a larger program.

The compiler `hermesc` and the engine have to be of one version, so they are chosen together: a new environment takes the **newest stable one** (a tag `hermes-v…` that is there for all platforms, not a branch), which is written to `hermes.json` in that folder and doesn't change by itself. The build says which one it is, and which one went through the tests of all platforms here. What others have doesn't matter, the bytecode and the engine are in the same program.

```bash
npx lupine-native hermes                           # the version here, the tested and the newest one
npx lupine-native hermes --update                  # the newest stable one
npx lupine-native hermes --update=tested           # the one that went through the tests: if the newest doesn't build
npx lupine-native hermes --update=260318099.0.9    # this one; or the environment variable LUPINE_HERMES, for a team
```

| for | from |
| --- | --- |
| source (all four platforms) | GitHub `facebook/hermes`, tag `hermes-v…`, checked by the hash of the commit |
| `hermesc` (macOS, Linux, Windows) | npm `hermes-compiler`, sha512 |
| llvm-mingw (Windows programs on a Mac or Linux) | GitHub `mstorsjo/llvm-mingw`, sha256 |
| `prebuilt`: iOS, macOS / Android | Maven `hermes-ios`, sha256 / `hermes-android` |
| `prebuilt`: Windows | NuGet `Microsoft.JavaScript.Hermes`: Microsoft has version numbers of its own, chosen by the version of the bytecode, see `bin/deps.js` |

## Windows programs with Wine

On a Mac or Linux `--run` starts it with Wine. The first time it makes an environment of its own, `~/.wine-lupine`, and lets fonts of this computer take the place of those of Windows (Segoe UI, Microsoft YaHei), so that Chinese texts can be read; `WINEPREFIX` sets another one. Real Windows needs none of this.

## On devices

```bash
# iPhone: udid or name of the device, the team at Apple
npm run native -- ios --app=apps/my-app --run --device --team=ABCDE12345 --serial=<udid>
# the first time: lets Xcode register the app id and the device
npm run native -- ios --app=apps/my-app --device --team=ABCDE12345 --provision
# Android: a name of adb devices
npm run native -- android --app=apps/my-app --run --serial=<id> --abis=arm64-v8a
```

What `console.log` writes is in the terminal (on Android: `adb logcat -s lupine`).

## Files for one platform

`name.ios.tsx` comes before `name.native.tsx`, which comes before `name.tsx`; for the web it is `name.web.tsx`. For small differences use `Platform`:

```tsx
import { Platform } from 'lupine.native.core';

const padding = Platform.OS === 'web' ? 0 : 8;
const text = Platform.select({ ios: 'iPhone', android: 'Android', default: 'other' });
```
