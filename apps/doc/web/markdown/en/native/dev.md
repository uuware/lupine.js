---
title: Hot reload
---

# Hot reload

`lupine-native dev` builds the app once, installs it and starts it. Then it bundles the app again whenever a source file changes, and the app on the phone, simulator or desktop loads the new code by itself. The whole app starts again with the new code: the JS engine and every view are made new, what the app had in memory is lost (what it has stored stays).

```bash
npm run dev                                                   # the dev server of the site (lupine-build --dev=1)
npx lupine-native dev macos --app=my-app                      # also: windows (wine on a Mac), ios (simulator)
npx lupine-native dev ios --device --team=<team> --app=my-app # an iPhone on USB or the same Wi-Fi
npx lupine-native dev android --app=my-app                    # a phone on USB or an emulator
```

## How it works

- **The dev server of the site.** `lupine-native dev` sends each new build to the server that `lupine-build --dev=1` runs (`HTTP_PORT` of the env file, `/debug/native`), with `DEV_TOKEN` and only from this computer. The server tells the apps over its `/debug` WebSocket and gives them the build. Without `DEV_TOKEN` in the env file nothing is sent. Changes of the server or the API reload web pages, never native apps: they get a new build only when their own bundle has changed.
- **Where the app finds it.** Android: through `adb reverse`, so the phone reaches the port as its own `127.0.0.1`. iOS simulator, macOS, Windows under wine: `127.0.0.1`. An iPhone: every address of this computer, in the local network and through the USB cable (`169.254.x.x`); the app keeps the first that answers (iOS asks once for permission to use the local network). Other addresses: `--host=` (more than one with commas). Another port: `--port=`.
- **A build of its own.** It has the id `<id>.dev` and the name `<name> Dev`, so it stands next to the released app. Some functions work only with the real id (sign-in with a platform account, purchases, push notifications): `--id=<the real id>` replaces the released app on that device.
- **Only in dev builds.** What loads new code is compiled in only with `lupine-native dev` (`LUPINE_DEV` in C++, an extra module before the app in the bundle). Other builds don't have any of it.

## Speed

From saving a file to the app that runs the new code, measured with the demo app (3.5 MB of JavaScript) on an Intel Mac:

| | Hermes (default) | `--engine=quickjs` |
| --- | --- | --- |
| macOS | 1.8 - 2.2 s | 0.5 - 0.7 s |
| iPhone XR (USB) | 2.0 - 2.1 s | 0.6 - 0.7 s |
| Android phone (USB) | 2.1 - 2.3 s | 0.8 - 1.0 s |

With Hermes, most of it is the Hermes compiler on the computer (about 1.5 s for 3.5 MB; its options don't change that): the engine in the app runs bytecode only. esbuild takes about 0.2 s, the way to the app 0.05 - 0.2 s (gzip), starting the app again 0.05 - 0.3 s. Changes are seen at once (the system tells about them).

`--engine=quickjs` is the fastest: the app gets the JavaScript itself and QuickJS reads it (0.2 - 0.3 s on a phone). The released app runs Hermes, though: try it with Hermes before a release. Each engine is a native build of its own, changing it builds again.

## Errors

A build that fails (esbuild, the Hermes compiler) is shown on the screen of the app, over what it shows, until the next build works. An error that the app throws (also while it starts) is shown the same way; a tap closes it. Line numbers refer to `app.js` in the build folder (`dist/native/<app>/<platform>-dev`), the path is in the message.

## What needs a new installation

The native part doesn't change while it runs: a change of `lupineNative` in `package.json`, of a plugin, of C++ or of a file that the app imports as an asset (a picture, a sound) needs `lupine-native dev` again. It says so when the assets have changed.

## Options

| option | |
| --- | --- |
| `--device` | iOS: a device instead of the simulator (with `--team=<id>`); `--serial=<udid or name>` chooses one |
| `--serial=` | Android: which phone or emulator |
| `--id=` | another app id; the released one: replaces the released app |
| `--engine=quickjs` | the fastest reloads (see Speed) |
| `--host=`, `--port=` | where the app finds the dev server |
| `--env=` | another env file (default `.env.development` in the folder of the app or above it) |
