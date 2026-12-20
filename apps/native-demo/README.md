# native-demo

Everything of lupine.native in one app, chosen in a menu at the start, and the web site around it: a page that is the app (one bundle), an API with notes in a database, and the tools of the developer in the browser.

<!-- screenshots macos=3 windows=4 web=/ ios=1,6 android=2,5 -->
<table>
  <tr><th>macOS</th><th>Windows</th><th>Web</th></tr>
  <tr><td><a href="docs/macos-3-controls.png"><img src="docs/macos-3-controls.png" width="253" alt="macOS"></a></td><td><a href="docs/windows-4-canvas.png"><img src="docs/windows-4-canvas.png" width="253" alt="Windows"></a></td><td><a href="docs/web-1.png"><img src="docs/web-1.png" width="253" alt="Web"></a></td></tr>
</table>
<table>
  <tr><th colspan="2">iOS</th><th colspan="2">Android</th></tr>
  <tr><td><a href="docs/ios-1-text.png"><img src="docs/ios-1-text.png" width="183" alt="iOS"></a></td><td><a href="docs/ios-6-gl.png"><img src="docs/ios-6-gl.png" width="183" alt="iOS"></a></td><td><a href="docs/android-2-animated.png"><img src="docs/android-2-animated.png" width="183" alt="Android"></a></td><td><a href="docs/android-5-media.png"><img src="docs/android-5-media.png" width="183" alt="Android"></a></td></tr>
</table>
<!-- /screenshots -->

| Folder | |
| --- | --- |
| `app/` | the app, on iOS, Android, macOS, Windows and the web (`app/package.json`: `lupineNative`) |
| `web/src/index.tsx` | the page of the site: imports the web version of the app (`app/src/index.web.tsx`) as its page with `keep`; `/note/<id>` is a page of the site that the server renders for links |
| `web/src/libs/three.ts` | three.js as a bundle of its own for the 3D part in the browser (see below) |
| `web/src/admin` | `/admin`, in the browser only: database, logs, files, server, releases, settings (`DEV_ADMIN_USER` / `DEV_ADMIN_PASS` of `.env`); `/admin/demo`: the components of lupine.web.components |
| `api/` | `/api/notes` (list, `/add`, `/delete`, `/<id>`), `/api/admin` for `/admin` |
| `lupine.json` | what `npm run dev` builds; `"nativeApp": "app"` gives the build the settings of lupine.native |

Parts of the app:

| Part | Folder | |
| --- | --- | --- |
| Basics | `app/src/basics` | signals, a field, a list, a clock: the same file on every platform |
| Components | `app/src/components` | all of lupine.native.components: forms, pickers, lists, navigation, overlays, charts, motion, games, themes |
| Platform | `app/src/gallery` | the standard components and the functions of the platforms: text, canvas, media, files, network, device, touch, desktop |
| 3D | `app/src/three` | three.js on OpenGL ES / WebGL |
| Notes | `app/src/notes` | notes on the server, through the API of `api/` |
| Whiteboard | `app/src/board` | drawing together, up to 10 people: a WebSocket of the API of `api/` (`api.ws`, `WsRooms`) |
| Plugins | `app/src/plugins` | WeChat, Alipay, Google, purchases, push, AdMob (build with `--variant=plugins`) |

```bash
npm run dev                                                        # native-demo in APPS of .env: http://native-demo.app.localhost:<HTTP_PORT>/
npm run native -- macos --app=native-demo --run                    # also: ios, android, windows
npm run native -- test macos --app=native-demo                     # the tests of the platform part
npm run native -- test ios --app=native-demo --define=SUITE=components   # basics, components, gallery, three, notes, board, plugins
```

The notes of a native app go to `WEB.API_BASE_URL` of the env file (`.env.development`, or `--env=...` of lupine-native), when it is empty to `http://native-demo.app.localhost:11080` (the Android emulator: `10.0.2.2:11080`, which is in `DOMAINS:native-demo` of `.env.sample`); another address can be set on the page. The tests of the notes and of the whiteboard (`SUITE=notes`, `SUITE=board`) need the server.

`/api/check` of the same server (`api/src/service/check-api.ts`) answers the network tests of the platform part: pictures and a video that need a header, a font, and a WebSocket that sends what clients must understand (fragments, pings between them, a close with a reason). Without the server those tests are skipped with a note.

## Large libraries: two ways to load three.js

This only shows how a large third-party package can be handled; use one of the two. three.js (about 700 KB) is only needed by the 3D part, so in the browser it isn't in the bundle of the page: `app/src/three/load.web.ts` loads it when the part is opened, and the part shows which way and how long it took (on iOS, Android, macOS, Windows and in a mini game `bundled.ts` has it in the bundle of the app, as a native app can't load code from the network; a WeChat mini program loads it from its subpackage `three` with `loadSubpackage`, `load.weapp.ts` and `lupineNative.weapp.subpackages`).

| Way | `lupine.json` | Loaded with |
| --- | --- | --- |
| `assets`: the files of the npm package as they are | `copyFiles`: `{node_modules}/three/build/three.module.min.js` and `three.core.min.js` to `web/assets/three/` | `import('/assets/three/three.module.min.js')` |
| `entry`: a bundle of its own, made by lupine-build | `webEntryPoints`: `web/src/libs/three.ts` (`export * from 'three'`) with `"format": "esm"`, `"outdir": "/libs"` | `import('/libs/three.js')` |

Both give the same namespace as `import * as THREE from 'three'`. The files of `assets` need no build and follow the version of the package; an `entry` can export only what is used, add addons (they import `'three'`, which in the browser needs an import map without a bundle), and gets the same build settings as the rest.

