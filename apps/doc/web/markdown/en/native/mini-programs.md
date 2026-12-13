---
title: Mini programs and mini games
---

# Mini programs and mini games

The same app also runs inside WeChat and Douyin:

| | `weapp` | `douyin` | `minigame` |
| --- | --- | --- | --- |
| What | WeChat mini program | Douyin mini program | WeChat mini game |
| UI | the components of the mini program (Skyline), laid out by WeChat | the same project, with Douyin's file types | everything painted on one canvas by lupine (as on Windows) |
| DevTools | WeChat DevTools | Douyin DevTools | WeChat DevTools |
| Main package | 2 MB | 2 MB | 4 MB (more: a subpackage) |

A mini program shows the nodes of the app with templates of the mini program, so text, inputs and scrolling are WeChat's own. A mini game has no components: it draws the app as a game does, which suits apps that are mostly canvas and GL.

## Build

```bash
npx lupine-native weapp --app=apps/my-app --appid=wx0000000000000000 --open
npx lupine-native douyin --app=apps/my-app --appid=tt0000000000000000 --open
npx lupine-native minigame --app=apps/my-app --appid=wx0000000000000000 --open
```

The project is in `<nativeOut>/<name of package.json>/weapp` (`douyin`, `minigame`). `--open` opens it in the DevTools; for WeChat the DevTools need the service port (Settings → Security → Service port).

- `--preview` (WeChat): a QR code for WeChat on a phone. `--run`: straight into the WeChat of the phone that is logged in to the DevTools.
- `--renderer=webview`: the old renderer instead of Skyline, to see how the app looks where WeChat falls back to it.
- `--vconsole`: the console on the phone.
- `--release`: minified, without test code.

The AppID can also be in `package.json`, but it is better passed on the command line, so it stays out of the repository:

```json
"lupineNative": {
  "weapp": { "orientation": "portrait", "locationReason": "Shows the weather where you are" },
  "douyin": {},
  "minigame": {}
}
```

- `orientation`: `portrait`, `landscape` or `auto` (default: the `orientation` of the app).
- `locationReason`: the sentence WeChat shows before it gives the location (at most 30 characters).

## Assets that don't fit

A main package has at most 2 MB. With `--remote-assets=<address>` (or `remoteAssets` in `lupineNative.weapp` / `.douyin`) the biggest files of `assets/` go to a server until the package fits; they are in `<project>-remote`. The app reads them as before: the first time they are downloaded into the files of the mini program and kept there; files that are no longer in the app are removed.

```bash
npx lupine-native weapp --app=apps/my-app --remote-assets=https://example.com/api/mini/v1/assets/my-app --upload-assets --token-file=../secrets/assets-token
```

`--upload-assets` sends the files that the server doesn't have yet. The key is the first line of `--token-file`, or `LUPINE_ASSETS_TOKEN`; never put it on the command line. The server has four addresses, all under the address of the assets:

| | |
| --- | --- |
| `GET <address>/<file>` | the file, for everyone (cache it long, allow Range) |
| `POST <address>/list` | `{ accessToken }` → `{ status: 'ok', files: [{ name, size, sha256 }] }` |
| `POST <address>/upload` | JSON `{ accessToken, name, index, total, size, sha256 }`, an empty line, then up to 500 KB of the file; the last part completes it |
| `POST <address>/remove` | `{ accessToken, names }` |

For a release, add the server to the download domains of the mini program in its admin page.

A mini game puts `assets/` in a subpackage when the game is larger than 4 MB.

## Code that doesn't fit

A large library that is needed only on some pages can be a subpackage of a WeChat mini program: it is loaded the first time it is needed and doesn't count for the 2 MB of the main package.

```json
"lupineNative": {
  "weapp": { "subpackages": { "three": "src/three/package.weapp.ts" } }
}
```

```ts
// src/three/package.weapp.ts: what the subpackage exports
export * from 'three';
```

```ts
// src/three/load.weapp.ts (a mini program); load.ts imports three directly on the other platforms
import { loadSubpackage } from 'lupine.native.core';

export const loadThree = () => loadSubpackage<typeof import('three')>('three');
```

The entry is bundled on its own into `<name>/index.js`. It must not import the app's modules: they would be a second copy, with their own state. `loadSubpackage` fails on other platforms and in Douyin. `apps/native-demo` loads three.js like this; on a phone a scene of 300 meshes draws at 60 frames per second.

## WebAssembly

WeChat loads WebAssembly only from a `.wasm` file in the package, not from bytes. lupine-native gives the app a `WebAssembly` that does this: `fetch('asset:/…')` reads a file of the app, and `WebAssembly.instantiateStreaming` and `WebAssembly.instantiate` take that reply (or the `asset:/` address) and load the file. The glue that wasm-bindgen writes works as it is:

```ts
// a .weapp.ts variant: the same wasm as on the web
import init, { Detector } from './wasm/detector.js';
import file from './wasm/detector_bg.wasm'; // asset:/assets/detector_bg-….wasm

const ready = init({ module_or_path: file });
```

The file must be in the package, not on the asset server. There are no workers: the code runs on the logic thread of the app.

## Tests

```bash
npx lupine-native test weapp --app=apps/my-app
npx lupine-native test weapp --app=apps/my-app --device --appid=wx0000000000000000
npx lupine-native test douyin --app=apps/my-app
npx lupine-native test minigame --app=apps/my-app --appid=wx0000000000000000
```

The tests of the app (`__lupine.test`, see [Testing](testing)) run in the simulator of the DevTools (WeChat: `npm i -D miniprogram-automator`). `--device` runs them in WeChat on the phone of the account that is logged in to the DevTools: the test version sends its console to this computer on port 9431. With a phone on USB and `adb` this goes through `adb reverse`, otherwise the phone needs to reach the computer in the local network. `SHOT` lines are screenshots (`adb` on Android). `--define=PART=gl,features` runs only some groups of the demo.

The simulators lack some things that phones have (video, Skyline canvases, motion), so test on a phone before a release.

## What is different

- **No `measure()` right away.** Layout is in another thread: `measure()` and `onLayout` come a little later than on other platforms.
- **One page.** The app has its own router on one page of the mini program; while the app has an `onBack`, the back button and gesture go to it (WeChat); without one, WeChat closes the app, as Android does.
- **Links**: `openURL` can't open other apps or sites; it copies the link. `tel:` calls (WeChat's own dialog) and `geo:<lat>,<lng>?q=…(<name>)` opens the map of the mini program (WeChat wants GCJ-02 coordinates in China).
- **Sharing** can't open a share sheet: `share()` fills in what the share menu (··· at the top right) sends and tells the user to tap it. A shared link opens the app with `onURL`. Mini games share at once.
- **Not available** (the call fails with "not available in a mini program"): `speak`, volume, store ratings, notifications, WebP encoding, `OfflineAudioContext`, web views on personal accounts.
- **Text**: WeChat on Android has no full ICU: `normalize()` and `localeCompare()` don't follow the locale. Skyline canvases on phones don't use fonts loaded with `loadFont` (text of components does).
- **WebGL** (WebGL 2 on phones) has no multisampling and no `getUniform`, and doesn't report errors of shaders; the simulator of the DevTools has none. The answers of `getParameter` and `getVertexAttrib` that Skyline gets wrong are corrected, and what it sometimes forgets when another GL view comes or changes its size is bound again.
- **Douyin** has no Web Audio and drops some file types from the package (`.json`, `.txt`, `.bin`, …); lupine-native renames them, the app reads them under their own names.
