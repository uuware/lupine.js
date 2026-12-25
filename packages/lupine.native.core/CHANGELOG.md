# Changelog

## 1.1.12 — 2026-12-26

- HarmonyOS: the `repeat` of a view is run by the system, as on iOS: no frames and no JavaScript while something only turns, beats or shines (it was 60 to 120 frames a second in JavaScript). One with a `rest` is still moved in JavaScript.
- `onMotion`: the sensors are switched on and off on a thread of their own (Android: 4 sensors, 5 to 25 ms each, 80 ms of a frame on a slow phone), and stay on for a second after the last listener is gone. What listens again at once, or in every other turn of a game, costs nothing.
- HarmonyOS: timers of 0 ms that set each other (a long job cut into pieces with `setTimeout(…, 0)`) leave the system its turn. The app was frozen until the job was done, and ended by the system after 6 seconds.
- The JavaScript engine is built for speed instead of size: scripts are 10 % faster (JSON, objects and garbage collection 15 %), apps 0.3 MB larger. It is built anew once per platform, about 10 minutes each.
- `lupine-native`: a build whose engine is there no longer waits for another one that is making it for a different platform.
- Android: pixels of a canvas or picture (`getImageData`, textures of a `GL`, `createPicture`) are read and written natively: a texture of 1024 x 640 took 40 ms on a slow phone.
- `lupine-native test android`: only what the tested app writes is read, and a run that is broken off ends the app on the phone (it went on, and its lines were taken for those of the next app).
- `lupine-native test --fast` on several phones at the same time: one run builds the shared shell, the others wait for it.
- Android: a half transparent view (`opacity`, a button that is pressed, a fade) shows its shadow and what lies over its edges, such as a badge on a corner. They were cut off as long as it was not fully opaque.
- Android: in a view with `overflow: 'hidden'` its children are cut at its own edge only. Each child was also cut at the child's edge, so a badge over the corner of a button lost a part although there was room for it.
- Tests: `__lupine.test('', 'profile', hz)` looks at the stack of the JavaScript engine so many times a second, `-ms` tells the functions of the last ms, `0` ends it (Android, iOS, macOS).
- `GL`: `UNPACK_PREMULTIPLY_ALPHA_WEBGL` takes a third of the time for pictures whose pixels are mostly clear or full.
- `GL`: linked programs are kept, as the driver gives them away (Android, HarmonyOS, Windows), in the memory and in the cache folder of the app. A page with a scene is opened without compiling its shaders again: 3 ms instead of 445 for eight programs on a phone, also after the app was started anew. Nothing to do for it; a shader is compiled when its program isn't known, or when `getShaderParameter(shader, COMPILE_STATUS)` is asked for one that is new.
- Canvas: a picture is recorded in 60 % of the time (`ellipse`, paths that are used again, one canvas drawn into another).
- Android: a texture made of a canvas or picture reads its pixels where they are; they were copied three times on the way (2048 x 2048: 50 ms less on a slow phone).
- `loadImage`: a picture is let go when the app has it no more. Its pixels stayed for as long as the app ran, 9 MB for one of 1500 x 1500, until a phone with little memory ended the app. iOS and macOS: the pictures that are kept in case they are asked for again take 64 MB at most, as on Android; their number was limited, not their size.
- Apps with three.js open their scenes faster: while the app is bundled, three's work on the text of its shaders (`#include`, the numbers of lights) and its typed arrays made of ordinary ones are replaced by versions that need a twentieth of the time on engines without a JIT; the shaders are the same to the letter. A version of three that looks different is left as it is.

## 1.1.11 — 2026-12-23

- `speak`: `voice`, and `onStart` and `onRange` (the word that is spoken now: iOS, macOS, Android 8+, Windows, most browsers). New `pauseSpeaking`, `resumeSpeaking`, and `voices()`: the voices of the device with name, language and quality.
- iOS and macOS: `rate` is how many times as fast, as on the other platforms (measured with the voices of the system); 1.2 was about 1.6 times as fast before, 2 four times.
- New `mediaControls`: what plays or is spoken on the lock screen, in the notification of Android and on the keys of a headset, and the app goes on in the background. It needs the new permission `backgroundAudio` in `lupineNative.permissions`: `UIBackgroundModes` audio on iOS, a foreground service (`mediaPlayback`; Google Play asks for a declaration) on Android, a long task on HarmonyOS. Apps without it stay as they are.
- `stopSpeaking` on Android also ends what waited for the engine to start; its promises were never done before.
- Android: a message of a `WebView` that has just been taken away no longer ends the app, nor does a page whose process Android has stopped. A page that wants to open another app (`intent://`, a scheme of its own) stays where it is; it became an error page.
- Android: `mediaControls` keeps an app that only speaks awake on phones that save power (Huawei): the sound belongs to the speech engine, so the phone put the app to sleep a few seconds after the screen went off, and it stopped after one or two sentences.
- iOS and macOS: `clipboard.get` also gives a link that was copied as an address alone; on iOS it no longer comes back empty after the user has allowed it, and the app isn't frozen while iOS asks.
- Android: `windowInfo()` and `insets()` are right from the first line of the app on; they were 0 until the first layout, so what a first page measured once while it was built (`isWide`, the width of a tile) was wrong.
- `minHeight`, `maxHeight`, `minWidth` and `maxWidth` in percent are parts of the parent, as on the web. They were parts of the parent's parent: a content with `minHeight: '100%'` in a `ScrollView` under a header was too high by the header, so what is centered in it stood too low and its end was off the screen.
- iOS: a `GL` without `alpha` (the default) and a stage with a `background` show 60 pictures per second instead of 40 (an iPhone with 60 Hz). macOS: the time that a frame takes no longer adds to the wait for the next.
- New `lupineNative.httpHosts`: domains that have no https; a released app may load pages from these over http, from any other only over https (Android, iOS, macOS).
- Android: music no longer crackles on phones whose sound device asks for its samples at the last moment (every 5 ms, with 10 ms held ready): the engine now delivers 512 frames at a time, keeps 32 ms ready, and more after each time that it was late.
- The sound engine needs about half as much of a slow core (40 notes with a reverb of 3 seconds: 23 % instead of 42 %): sources with a steady speed, reverb, panner, compressor. What is heard is the same.
- Android: a `TextInput` with a `lineHeight` keeps its text when its `fontSize` is set; it was emptied, also when the page was made, and `onChangeText('')` was called.
- `share` answers what became of it: `'shared'` (an app was chosen, or it was copied), `'dismissed'` (closed, nothing chosen) or `'unknown'` (the system doesn't tell: desktops, HarmonyOS, the share dialogs of some makers). On Android it now answers when the dialog is closed, as on iOS.
- Android 12 and later: the app tells the system how long a picture may take and how long it took, so the processor runs as fast as the pictures need. A game on a phone with 120 Hz shows about 105 pictures per second instead of 60 to 75. Nothing to do in the app but to build it again.
- Android 10 and older: the app draws behind the system bars there too, `insets()` has their sizes, and their icons are dark on a light page. The bars were white with white icons before.
- Android 10 and later: no veil behind the three buttons at the bottom. `statusBar(text, buttons)`: the color of these buttons, for a page that is dark or light down to the edge (Android 8 and later).
- HarmonyOS 6 and later (API 20): the app asks for up to 120 pictures per second. A game that stayed at 60 on a phone with a fast screen shows 90 there now; the system decides what it gives.
- Android and mini programs: a loop of `requestAnimationFrame` or `onFrame` that was stopped and started again between two pictures made every picture run once more from then on, so a game computed and drew the same picture twice or three times. Now a picture is made once.
- `lupine-native install` shows an Android phone by its brand and the name it is sold under, with its model.

## 1.1.10 — 2026-12-21

- Plugins can bring a single-value entitlement (such as `aps-environment` for push on iOS); the app's own value wins.
- Plugins can add metadata to the HarmonyOS module (`client_id`). You can also set it with `lupineNative.harmony.clientId`.
- `openURL` never opens `javascript:`, `vbscript:`, `data:`, `file:` or a path of the computer (an address from content: a member's markdown, a page of the CMS); on the web a `javascript:` address ran in the page. On Windows and macOS only `http(s)`, `mailto`, `tel`, `sms` and the schemes of `allowLinkSchemes` open. The `href` of a `Text` and the `src` of a view on the web are checked the same way. New `linkOf(url)`.
- Values of `media()` on the server: a value or a name that would end its css rule or the `<style>` (from content: a page of a CMS, a record) is left out; before, it could put a script into the page. The class of such a rule is its hash, and nothing is kept between pages.
- New `keptSecret(key)`: a token that the app keeps between its starts, in `secureStorage`; whether there is one is known at once. A text that an older version kept in `storage` moves over.
- `openURL(url, { content: true })` and `linkOf(url, os, true)`: an address from content opens only `http(s)`, `mailto`, `tel`, `sms` and the schemes of `allowLinkSchemes`, on phones too.
- Web: a `WebView` with `html` runs in a sandbox, apart from the site.
- Packs: an entry that would need more memory than its bytes can hold (or over 128 MB) is refused when the pack is opened; on Windows no entry can name another drive.
- The CMake option `LUPINE_TESTING` is off unless asked for (`lupine-native` always said it).
- `fetch` follows redirects itself, on all platforms alike: `Authorization` and `Cookie` don't go on to another site, `https` never to `http`; `redirect: 'manual' | 'error'`. Header names and values, methods and addresses (`http`, `https`) are checked. An answer may have 256 MB (`maxBytes`).
- `files.download` writes the file as it comes; a download that breaks off leaves no file.
- `crypto.getRandomValues` and `crypto.randomUUID` with the random numbers of the system.
- `WebView`: `onMessage(text, { origin, mainFrame })` says which page has sent a message; `origins` lets only those through. Android apps with a `WebView` get `androidx.webkit` for it.
- `onNotification`: `source` (`local`, `push` or `unknown`). On Android and HarmonyOS another app can make up a tap: it is `unknown`. Data that isn't JSON doesn't throw.
- `openURL` answers whether the address was one that may be opened.
- Sound files that say impossible things of themselves (1 Hz, 384 MHz, hours of silence) are refused instead of using up the memory.
- `WebSocket`: names of protocols are checked; on Android a frame that says it is huge closes the connection instead of ending the app.
- Windows: messages of other programs are checked before they are read; a `WebView` gets only the files in `assets/`.
- HarmonyOS: `WebSocket`; `headers` of `Video` (API 23) and of an `Image` that changes them; fields without padding of their own, readable in dark mode, with `placeholderColor`, and no `onChangeText` for what the app has set; a page shorter than its `ScrollView` is at the top; `haptics` doesn't fail when they are turned off.
- A new environment takes the tested version of Hermes, whose files are checked with checksums of this package (`lupine-native hermes --update`: the newest). The Docker image checks Android's tools.
- Tests on a phone (mini games, mini programs): the runner takes only what has the key of the run, and listens to this computer only when the phone is on USB.
- **Upgrade:** a desktop app that opens another app's scheme calls `allowLinkSchemes('thatscheme')` once.

## 1.1.9 — 2026-12-20

- New `Html` component: markup as it is on the web, and its scripts run. On the server it renders an empty box; in the native apps it is a `View`. The boxes around it keep the size the app gave them, even if its scripts force other styles on its parents.
- `serverRequest().userAgent`.
- Packs (`.lcp`): many named entries in one compressed file, optionally encrypted with a key, read one entry at a time in C++. API: `packs.read`, `check`, `sha256`, `extract`, `forget` and `key`, from an `asset:/` path or a file.
- The splash screen can stay until the first page is ready (`splash.keep` and `splash.done`; at most 10 seconds).
- `lupineNative.env`: keys of the env file that the native app gets too (never a web page or a mini program).
- Web: a child without its own width is at most as wide as its row, as on the native platforms. A text alone in a row now wraps at the row's width.
- Mini programs: `mini.login` returns the login code of WeChat or Douyin for your server to exchange.
- `lupine-native windows --release` also writes `<name>-windows.zip` when the program needs files next to it.
- `lupine-native test` on an iPhone installs over the app (permissions stay) and starts it with `--lupine-fresh`, which clears its data (test builds only).
- HarmonyOS: an `Image` can show a file path.
- The bundled miniz uses its own symbol names, so a native module that brings miniz too can link beside it.
- esbuild ^0.28.2 (the older version had a security advisory).

## 1.1.8 — 2026-12-19

- New `repeat` prop on `View`, `Text` and `Image`: a change that repeats while the view is shown (translate, opacity, scale, rotate; alternate, easing, rest, offset). The platform runs it without JavaScript per frame (Core Animation on iOS, Web Animations on the web).
- New `decorationRate(n)`: how often Android draws long transitions and repeats (default 30 per second).
- Android: a transition of something that can't be seen (hidden, scrolled away, app in the background) finishes at once. Long transitions (500 ms or more) step together at about 30 frames per second.
- Android: a box inside a scroll view skips drawing children more than a screen away; an opaque view and its shadow draw in one pass.
- New `onWheel` on `View` and `Canvas`: mouse wheel or two-finger trackpad scroll on macOS, Windows and the web, with `{ dx, dy, x, y }`.
- A right click reaches touch handlers as a touch of type `'secondary'`, and `gesture()` treats it as a long press (for context menus).
- New `heading` prop on `Text` (1 to 6): an `<h1>` to `<h6>` on the web.
- `lupine-native harmony --release --bundle` builds the `.app` that AppGallery Connect takes, signed with the app's release certificate and profile (`--signing` or `lupineNative.harmony.signing`).
- `lupine-native` sets up `adb reverse` when the app's server runs on this computer (also `*.localhost`), for install, run and test on Android.
- iOS apps ask for local network access (`NSLocalNetworkUsageDescription`), so requests to servers on the local network work.
- Web: a page that limits the app's width with `--ln-max-width` gets a layout for that width.
- Mini programs: the tab bar shows, the header sits in the row of the capsule button, `tel:` and `geo:` links work, and a canvas with a fixed size paints at once.

## 1.1.7 — 2026-12-13

- `gesture()` has pinch events (`onPinchStart` and zoom): two fingers, ctrl + wheel and Safari gestures on the web, magnify on macOS, ctrl + wheel on Windows.
- macOS text fields report when they get focus.
- Mini programs: a long text wraps inside a column instead of running out of it.
- esbuild is now a dependency of lupine.native.core (the package lists what its own code needs).

## 1.1.6 — 2026-12-13

- Web: fix the style of icons when other styles of the view apply to them.

## 1.1.5 — 2026-12-12

- HarmonyOS shell (`lupine-native harmony`): ArkUI views driven by the C++ runtime with QuickJS; web views, audio, GL views, gestures, 3D transforms, device info, network, secure storage, biometrics, screenshots, crash reports.
- Mini programs and mini games for WeChat (Skyline) and Douyin (`lupine-native minigame` too): WebSocket, pictures, video, fonts, location, `share()`, code subpackages, assets on a server, WebAssembly.
- Hot reload: `lupine-native dev <platform>` builds and starts the app once, then rebuilds on every change; the app loads the new build from the dev server and restarts. Build and app errors show on the app screen. Works over USB or the local network.
- `--engine=quickjs` for the fastest reloads.
- `--aot` (experimental): compile the JavaScript to machine code with Static Hermes.
- Stack traces show `app.js:line:column` instead of folders of your computer.
- New props and events: `onContentSize` on text inputs; `onLoad`, `onProgress` and `onBuffering` on video, with `seek` and `fullscreen` commands; `scaleX`, `scaleY`, `rotateX`, `rotateY` and `textGradient` styles; `reduceMotion` in the device info; `escapeUsed()`; gradient lines on the canvas.
- `lupine-native --no-build` builds when there is no build yet, and prints the path, size and age of the build it uses.

## 1.1.4 — 2026-12-06

- Android can run on QuickJS-ng (`--engine=quickjs`) instead of Hermes.
- New `lupine-native <ios|android> --open`: the project in Xcode or Android Studio; the JavaScript is bundled again before each build there.
- New `lupine-native ios --ipa --release --device --team=<id>` (archive and `.ipa` for the App Store) and `--upload` (to App Store Connect / TestFlight with an API key).
- The iOS privacy manifest lists the reasons for the APIs lupine.native.core uses.

## 1.1.3 — 2026-12-06

- macOS: a box shadow has the shape of the rounded box; no second, offset shadow.
- `lupine-native` install asks "1) use it / 2) build again" for an existing build.
- Android logs show only the current run of the app.

## 1.1.2 — 2026-12-06

- Web: sharing a file downloads it on a computer and opens the share sheet on a phone.

## 1.1.1 — 2026-12-06

- First 1.x release: signals, the renderer and the standard components for native apps on iOS, Android, macOS, Windows and the web, without a virtual DOM.
- The shells for iOS, Android, macOS and Windows, with Hermes and GL.
- The `lupine-native` command: devices, install, bump, test, icons.

Earlier versions: see the git history.
