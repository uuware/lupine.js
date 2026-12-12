---
title: "Hot reload for native apps: where the seconds go"
description: "lupine-native dev reloads a native app on a real iPhone or Android phone when a file is saved: in 0.6 - 0.9 s with QuickJS, about 2 s with Hermes. How it works, what has to be thrown away inside a running app, an iPhone that would not connect, and every step measured."
---

# Hot reload on a real phone: I measured every step, and the network was not the problem

![Saving a file, and the app on a real phone runs the new code](/lupine.js/assets/doc/hot-reload/hot-reload.gif)

That is a real Android phone on a USB cable. Each time the file is saved, the app on the phone throws its old code away and runs the new one, **in under a second**. A syntax error shows up on the phone itself, and disappears when it is fixed.

[Lupine.js](https://github.com/uuware/lupine.js) native apps are TypeScript with signals and TSX that drive **real native views** (UIKit, Android Views, AppKit, Win32) through a small C++ runtime with an embedded JavaScript engine (Hermes or QuickJS). One codebase, iOS, Android, macOS and Windows ([the five platforms in depth](https://uuware.github.io/lupine.js/en/articles/lupine-native-5-platforms)). Until this week, every change meant a native build and a new installation: half a minute at best. Now there is one command:

```bash
npx lupine-native dev ios --device --team=<team> --app=my-app   # or: android, macos, windows
```

This article is about how it works, the parts that were harder than expected, and what happened when I measured each step: the slow part was not where I thought.

## A whole reload, not HMR

There are two kinds of "hot reload". **Hot module replacement** swaps one module and keeps the state of the app. A **whole reload** starts the app again with the new code. We chose the second one, at least for now:

- It is **always right**. There are no old closures holding old functions, no signals pointing at components that no longer exist, no "it works after a restart" bugs that hot module replacement brings.
- It is **simple enough to trust**: the JavaScript engine and every view are made new; what the app stored (files, preferences) stays, what it had in memory is gone.
- It is **fast enough**: when a reload takes well under a second, keeping the state matters much less.

## How one reload travels

![How one reload travels](/lupine.js/assets/doc/hot-reload/flow.png)

We did not add a new server, port or relay. A Lupine.js project already runs a dev server for its website (`lupine-build --dev=1`), with a WebSocket that reloads web pages. `lupine-native dev` uses it:

1. The system tells the CLI that a file changed. esbuild bundles the app again, and Hermes compiles it to bytecode.
2. The CLI sends the build to the dev server: `POST /debug/native`, only from localhost and only with the `DEV_TOKEN` of the project.
3. The server tells every connected app over its `/debug` WebSocket: `{ message: "native", version }`. The version is a hash of the bundle, so the same code is never sent twice.
4. The app downloads the build (`GET /debug/native`, gzip) and hands it to the C++ runtime, which reloads.

A nice side effect: **changes of the server or the API reload web pages only**. A native app reacts to one message type, and only when its own bundle has changed.

None of this is in release builds. The loader is compiled in only with `lupine-native dev` (`LUPINE_DEV` in C++, one extra module before the app in the bundle), and the dev build gets its own id (`com.example.app.dev`), so it sits next to the released app on the phone.

## Throwing away a running app, without killing the process

Restarting the process would be easy, but slow, and on a phone the dev tools would lose the connection. So the C++ runtime throws the JavaScript world away and keeps everything else. This was the part with the most surprises:

- **Views.** All views go, also the ones JavaScript created and kept aside without ever showing them.
- **Audio, recordings, child processes.** Each native module gets an `atReload` hook: audio sources are stopped and disconnected, recording ends, child processes are killed. On the Huawei I could watch the AAudio player go from `started` to `stopped`.
- **The engine.** Destroying it runs the finalizers, so every native handle that JavaScript held is released.
- **Things that are already on their way.** This one is subtle. A timer of the old code can fire *after* the reload: it is already queued in the platform's run loop. The same goes for the answer to an async call (a file read, a network request) that the old code started.

The fix for the last one is a small trick. Every id that the runtime hands to the platform (timers, async calls) gets an offset that changes with each reload:

```cpp
// every reload moves the ids of timers and calls to a new range
constexpr int kSpan = 10000000;
base_ = base_ + kSpan < 2000000000 ? base_ + kSpan : kSpan;

host_.setTimer(base_ + id, ms);   // what the platform sees

void Runtime::fireTimer(int timer) {
  if (timer < base_) return;      // of the app before the reload
  engine_->call("__lupineTimer", {double(timer - base_)});
}
```

The new JavaScript still counts its timers from 1, the platform never sees the same id twice, and whatever the old app left behind is dropped. The runtime object itself is never destroyed, so every `this` captured by a pending platform callback stays valid.

## When it breaks, the phone tells you

A failed build (esbuild or the Hermes compiler) and an error thrown by the app (also while it starts) are shown **on the screen of the app**, over what it shows. The page is drawn by the C++ runtime, not by JavaScript, so it also works when the JavaScript is the thing that is broken. A tap closes it, and the next good build makes it disappear.

<img src="/lupine.js/assets/doc/hot-reload/error-macos.png" width="480" alt="An error of the app on macOS, with the stack">

The line numbers refer to `app.js` in the build folder, not to your `.tsx` file yet; source maps are on the list.

## The iPhone that would not connect

Android was easy: `adb reverse` makes the computer's port the phone's own `127.0.0.1`. For an iPhone I used the computer's address in the local network. iOS asks once for permission to use the local network. I tapped **Allow**, and... nothing. The app's WebSocket hung for about a minute, then failed.

- The firewall of the Mac was off.
- `curl` to the same address worked from the Mac.
- The server log showed no request from the phone at all.

A request that hangs for a minute instead of being refused means the packets go nowhere. The iPhone was simply **not on the Mac's Wi-Fi**. But it was on a cable, and the cable is a network: for its developer tools, the Mac and a USB-connected iPhone get link-local addresses on a small Ethernet-over-USB interface (here `169.254.171.123` and `169.254.96.62`).

So now the CLI gives a dev build for an iPhone every address of the computer (Wi-Fi first, the cable after it), and the app **tries them all at once and keeps the first one that answers**:

```ts
const tries = servers.map((url) => new WebSocket(`${url.replace(/^http/, 'ws')}/debug/client`));
tries.forEach((ws, i) => {
  ws.onopen = () => {
    if (!trying) return;
    stop(ws); // close the others
    server = servers[i];
    ws.send(JSON.stringify({ message: 'native-version', key }));
  };
});
// an address that does not answer at all can take a minute to fail
const timer = setTimeout(() => trying && (stop(), retry()), 8000);
```

```text
[lupine-native] dev: com.example.app.dev loads new code from http://192.168.1.80:11080 or http://169.254.171.123:11080
[lupine] lupine-native dev: connected to http://169.254.171.123:11080
```

On the cable or on the same Wi-Fi, it now works without a flag.

## Where do two seconds go?

With everything working, a reload on the iPhone took about 2 seconds. Fine, but I wanted to know where the time went, so every step now logs its own time:

```text
[lupine-native] dev: version 59bc4df46605 (4638 KB; esbuild 203 ms, hermesc 1594 ms; sent in 81 ms) is on the server
[lupine] lupine-native dev: version 59bc4df46605, 4638 KB in 86 ms
[lupine] lupine-native dev: the app is loaded again (the old one gone in 5 ms, the new one started in 42 ms)
```

I measured the demo app (3.5 MB of JavaScript, three.js included) on an Intel Mac, a Mac app, an iPhone XR and a Huawei Android phone, both on USB:

![One reload, step by step](/lupine.js/assets/doc/hot-reload/chart.png)

What I learned:

**The network is not the problem.** Sending 4.6 MB of bytecode up to the dev server and down to the phone takes 0.01 - 0.2 s. The dev server now gzips each build once (30 ms for 3.5 MB of JavaScript, which becomes a quarter of it), and the platforms' HTTP clients (NSURLSession, HttpURLConnection, WinHTTP) unpack it without being asked. That saves 50 - 70 ms on USB, more on Wi-Fi. Nice, but small.

**esbuild's watch mode was hiding up to 0.7 s.** It polls the file system instead of asking the system, and a file that had not changed recently was seen 0.4 - 0.7 s after it was saved. Now the CLI watches the folders of the sources with `fs.watch` (FSEvents, inotify) and calls `rebuild()` itself: **45 - 100 ms** every time. When the bundle has not changed (you saved a file the app does not use), the compiler does not run at all.

**The compiler is three quarters of it.** `hermesc` needs 1.5 - 1.6 s for 3.5 MB on this Mac, and no option changes that:

| hermesc options | time |
|---|---|
| `-Og -g` (what dev used) | 1.49 s |
| `-O0 -g` | 1.45 s |
| `-O0 -g0` | 1.42 s |
| `-Og -g -lazy` | 1.49 s |

It is parsing and generating code for the whole bundle, on one thread. And it cannot move to the phone: the Hermes in the app is the *lean* VM, which runs bytecode and has no compiler.

**QuickJS reads JavaScript itself.** lupine.native can also embed QuickJS instead of Hermes. With `--engine=quickjs`, the dev build sends the JavaScript as it is, and QuickJS parses it on the device: 0.2 s on the Mac and the iPhone, 0.3 s on the Huawei. That is the fastest way:

| | Hermes (default) | `--engine=quickjs` |
|---|---|---|
| macOS | 1.9 - 2.2 s | 0.6 - 0.7 s |
| iPhone XR (USB) | 2.0 - 2.1 s | 0.6 - 0.7 s |
| Android phone (USB) | 2.1 - 2.3 s | 0.8 - 1.0 s |

(Compiling to QuickJS bytecode on the Mac first is not worth it: `qjsbc` takes 0.25 s, more than the phone saves.)

The catch: a released app runs Hermes. QuickJS during the day is fine for layouts, styles and logic, but try the app with Hermes before a release.

## A small Node.js surprise

One more bug that the measurements found. When the dev server restarts, it loses the build that it kept in memory, so the CLI watches the server and sends the newest build again. That only worked sometimes. The reason, in Node 22:

```js
const ws = new WebSocket('ws://127.0.0.1:11999'); // nothing listens there
ws.onerror = () => console.log('error'); // printed
ws.onclose = () => console.log('close'); // never printed
```

A refused connection gives `error`, but no `close`, so a watcher that reconnects in `onclose` stops for good the first time the server is not there yet. Now both events lead to one reconnect.

## Try it

```bash
npm run dev                                            # the dev server of your project
npx lupine-native dev macos --app=my-app               # a Mac app; also windows (wine on a Mac), ios (simulator)
npx lupine-native dev android --app=my-app             # a phone on USB or an emulator
npx lupine-native dev ios --device --team=<team> --app=my-app --engine=quickjs   # the fastest
```

New pictures or sounds, a new plugin or a change of C++ still need `lupine-native dev` again (it tells you when the assets have changed). Everything is in the [hot reload docs](https://uuware.github.io/lupine.js/en/native/dev).

What is next: source maps for the error page, hot module replacement that keeps the state, and maybe a dev build of Hermes that compiles on the device (as React Native does), so that Hermes gets the speed of QuickJS too.

- **GitHub**: [https://github.com/uuware/lupine.js](https://github.com/uuware/lupine.js)
- **Docs**: [https://uuware.github.io/lupine.js/](https://uuware.github.io/lupine.js/)

If you have built hot reload for something native, I would like to hear what was hard for you.
