# lupine.js

One TypeScript code base for web sites, Node.js back ends and native apps on **iOS, Android, macOS and Windows**. Signals instead of a virtual DOM, the controls of each platform instead of a web view, and no compiler of its own.

- **7.1 KB**: the smallest web page, compressed, with signals, rendering and CSS-in-JS.
- **4 to 6 MB**: a native release build with its JavaScript engine, on every platform. Nothing else to install.
- **Five targets from one Mac**: iOS, Android, macOS, Windows (cross-compiled; run via Wine) and the web. Android and Windows can also be built in Docker on macOS and Linux, or natively on Windows.
- **Server-side rendering built in**: lupine.api renders lupine.web pages; the browser takes over.

The framework is proven on our own apps: a music app with its web site and admin console and some forty games and tools, each for iOS, Android, macOS, Windows and the web, and a video tool for macOS and Windows. Most of them are on Google Play, a part of them on the App Store.

<!-- screenshots macos=lupine-template-fullstack-note:1 windows=lupine-template-responsive-starter:8 web=lupine-template-doc-starter:1 ios=lupine-template-fullstack-note:1,lupine-template-cv-starter:3 android=lupine-template-fullstack-note:8,lupine-template-responsive-starter:11 -->
<table>
  <tr><th>macOS</th><th>Windows</th><th>Web</th></tr>
  <tr><td><a href="docs/screenshots/lupine-template-fullstack-note-macos-1-home.png"><img src="docs/screenshots/lupine-template-fullstack-note-macos-1-home.png" width="253" alt="macOS, fullstack-note"></a></td><td><a href="docs/screenshots/lupine-template-responsive-starter-windows-8-finance.png"><img src="docs/screenshots/lupine-template-responsive-starter-windows-8-finance.png" width="253" alt="Windows, responsive-starter"></a></td><td><a href="docs/screenshots/lupine-template-doc-starter-web-1.png"><img src="docs/screenshots/lupine-template-doc-starter-web-1.png" width="253" alt="Web, doc-starter"></a></td></tr>
  <tr><td align="center"><sub>fullstack-note</sub></td><td align="center"><sub>responsive-starter</sub></td><td align="center"><sub>doc-starter</sub></td></tr>
</table>
<table>
  <tr><th colspan="2">iOS</th><th colspan="2">Android</th></tr>
  <tr><td><a href="docs/screenshots/lupine-template-fullstack-note-ios-1-home.png"><img src="docs/screenshots/lupine-template-fullstack-note-ios-1-home.png" width="183" alt="iOS, fullstack-note"></a></td><td><a href="docs/screenshots/lupine-template-cv-starter-ios-3-chinese.png"><img src="docs/screenshots/lupine-template-cv-starter-ios-3-chinese.png" width="183" alt="iOS, cv-starter"></a></td><td><a href="docs/screenshots/lupine-template-fullstack-note-android-8-components.png"><img src="docs/screenshots/lupine-template-fullstack-note-android-8-components.png" width="183" alt="Android, fullstack-note"></a></td><td><a href="docs/screenshots/lupine-template-responsive-starter-android-11-dark.png"><img src="docs/screenshots/lupine-template-responsive-starter-android-11-dark.png" width="183" alt="Android, responsive-starter"></a></td></tr>
  <tr><td align="center"><sub>fullstack-note</sub></td><td align="center"><sub>cv-starter</sub></td><td align="center"><sub>fullstack-note</sub></td><td align="center"><sub>responsive-starter</sub></td></tr>
</table>
<!-- /screenshots -->

## The same code everywhere

```tsx
import { Button, createSignal, Text, View } from 'lupine.native.core';
import { runApp } from 'lupine.native.core/native';

const App = () => {
  const [count, setCount] = createSignal(0);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <Text style={{ fontSize: 24 }}>{() => `count: ${count()}`}</Text>
      <Button title='Add' onPress={() => setCount(count() + 1)} />
    </View>
  );
};

runApp(App);
```

```bash
npx lupine-native ios     --app=apps/my-app --run
npx lupine-native android --app=apps/my-app --run
npx lupine-native macos   --app=apps/my-app --run
npx lupine-native windows --app=apps/my-app --run
npx lupine-native web     --app=apps/my-app --watch
```

A component function runs once. `count` is connected to the one text that shows it; nothing else is rendered again. On the web the same app is drawn with the DOM; a web site made with lupine.web is written the same way, with HTML elements and `css={...}`.

## Packages

```mermaid
%%{init: {"flowchart": {"padding": 7, "nodeSpacing": 24, "rankSpacing": 40}}}%%
flowchart LR
  core["<b style='font-size:20px'>lupine.core</b><br/><span style='font-size:16px;color:#888'>signals</span>"]
  web["<b style='font-size:20px'>lupine.web</b><br/><span style='font-size:16px;color:#888'>DOM, SSR, router, CSS-in-JS</span>"]
  native["<b style='font-size:20px'>lupine.native.core</b><br/><span style='font-size:16px;color:#888'>renderer, controls, gestures, canvas, GL, audio, files</span>"]
  wc["<b style='font-size:20px'>lupine.web.components</b><br/><span style='font-size:16px;color:#888'>components for the web</span>"]
  api["<b style='font-size:20px'>lupine.api</b><br/><span style='font-size:16px;color:#888'>back end, admin, databases</span>"]
  press["<b style='font-size:20px'>lupine.press</b><br/><span style='font-size:16px;color:#888'>documentation sites</span>"]
  nc["<b style='font-size:20px'>lupine.native.components</b><br/><span style='font-size:16px;color:#888'>themes, navigation, forms, charts, games</span>"]
  plugins["<b style='font-size:20px'>lupine.native.plugins</b><br/><span style='font-size:16px;color:#888'>payments, sign-in, ads, PDF, ONNX</span>"]
  cms["<b style='font-size:20px'>lupine.cms</b><br/><span style='font-size:16px;color:#888'>sites made in a designer</span>"]
  subgraph shells["<b style='font-size:20px'>shells</b>"]
    direction TB
    ios["<b style='font-size:20px'>iOS</b><br/><span style='font-size:16px;color:#888'>UIKit</span>"]
    android["<b style='font-size:20px'>Android</b><br/><span style='font-size:16px;color:#888'>views</span>"]
    macos["<b style='font-size:20px'>macOS</b><br/><span style='font-size:16px;color:#888'>AppKit</span>"]
    windows["<b style='font-size:20px'>Windows</b><br/><span style='font-size:16px;color:#888'>Direct2D</span>"]
    browser["<b style='font-size:20px'>web</b><br/><span style='font-size:16px;color:#888'>DOM</span>"]
  end
  core --> web
  core --> native
  web --> wc
  web --> api
  web --> press
  native --> nc
  native --> plugins
  nc --> cms
  api --> cms
  native --> shells
```

| Package | |
| --- | --- |
| [lupine.core](packages/lupine.core) | signals and plain helpers, shared by all; `lupine.web` and `lupine.native.core` pass it on |
| [lupine.web](packages/lupine.web) | web front ends: TSX, router, CSS-in-JS, themes, SSR |
| [lupine.web.components](packages/lupine.web.components) | components for web pages, editors for HTML, images and PDF |
| [lupine.api](packages/lupine.api) | the Node.js back end: several apps and domains, API router, databases, SSR, admin console, `lupine-build` |
| [lupine.press](packages/lupine.press) | documentation sites from Markdown |
| [lupine.native.core](packages/lupine.native.core) | native apps: renderer, standard components, platform functions, the `lupine-native` tool |
| [lupine.native.components](packages/lupine.native.components) | themes, navigation, overlays, forms, pickers, charts, games |
| [lupine.native.plugins](packages/lupine.native.plugins) | WeChat, Alipay, Apple and Google sign-in, purchases, AdMob, PDF, ONNX |
| [lupine.cms](packages/lupine.cms) | a CMS: pages, data and flows made in a designer; the site (SSR) and the apps show the same pages |
| [create-lupine](packages/create-lupine) | `npx create-lupine`: a new project from a template |

## How lupine.native works

- **No virtual DOM, no compiler of its own, no web view.** A signal is connected to the property of the control that shows it.
- **JavaScript runs on the UI thread**: an event, all that it changes and one layout (Yoga) are one step, so fields and gestures don't lag behind.
- **The engine is part of the program**: Hermes is built from source once and linked in; the app is bytecode, made when you build. No dll next to the exe, no framework in the app. **QuickJS is the other choice** (`--engine=quickjs`): a sixth to a third smaller, shorter pauses, slower scripts.
- **Tested on the platforms**: each app has tests that run in the real app (`lupine-native test ios`, on phones, in Wine or a Windows machine), with screenshots.

## What you need

Very little, and the build fetches the rest itself (checked by hash):

| On | Install | Then you can build |
| --- | --- | --- |
| any computer | Node.js 20 | web and back end |
| a Mac | Xcode (with git), CMake | iOS, macOS **and Windows**: the compiler for Windows (llvm-mingw, a Mac program) is downloaded with the first build, and [Wine](https://www.winehq.org) opens the `.exe` right there (`--run`). No virtual machine, no Docker |
| any computer | Android Studio (SDK, NDK, JDK), git | Android |
| Windows | Visual Studio Build Tools, CMake, git | Windows and Android |
| macOS or Linux with Docker ([Docker Desktop](https://www.docker.com/products/docker-desktop), or another Docker such as OrbStack or Colima) | nothing besides Node.js | Android and Windows: `npx lupine-native docker android --app=...` builds in a container that has the SDK, the NDK, the JDK and CMake, nothing goes onto your computer. The first time about 20 minutes (the image, about 4 GB, and the engine), then as fast as without it (20 seconds for an app) |

```bash
npx lupine-native doctor                                # what is missing here, and the command that installs it
npx lupine-native windows --app=apps/my-app --run       # on a Mac: build the .exe and open it with Wine
npx lupine-native docker android --app=apps/my-app      # Android without installing its tools
```

The first build for a platform builds Hermes (the newest stable version), about 10 minutes, once for all your projects; `--hermes=prebuilt` does without. Tested on macOS, on Windows 11 and on Linux (Docker). More in the [documentation](https://uuware.github.io/lupine.js/).

## Measured

> Everything below, except phones, is from one laptop of 2020: a MacBook Pro with an Intel Core i7-1068NG7 (2.3 GHz, 4 cores, Intel Iris Plus) and 32 GB, with Windows 11 in a virtual machine (Parallels) on it, and Wine 9. A newer computer, or Windows on one of its own, is a good deal faster: compare the columns, not the absolute numbers.

<!-- bench -->

### Size

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/bench/size-dark.svg"><img alt="A small app, release build (MB)" src="docs/bench/size-light.svg" width="820"></picture>

### Drawing on Windows

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/bench/windows-drawing-dark.svg"><img alt="Frames per second, six scenes (more is better)" src="docs/bench/windows-drawing-light.svg" width="820"></picture>

| ms to paint a frame | list | fade | move | canvas | still | gl |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Windows, Direct2D (default) | 6.2 | 8.9 | 2.4 | 19.7 | 1.1 | 3.7 |
| Windows, software | 49.9 | 79.6 | 267.7 | 10.6 | 15.7 | 13.5 |
| Wine, software | 6.7 | 12.8 | 34.5 | 2.0 | 2.3 | 2.6 |

### JavaScript engines

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/bench/engines-dark.svg"><img alt="The engine alone on Windows, ms (less is better)" src="docs/bench/engines-light.svg" width="820"></picture>

|  | Hermes from source | Hermes prebuilt | QuickJS |
| --- | ---: | ---: | ---: |
| Windows: all of it, ms | 1301 | 1201 | 1955 |
| Windows: longest step while 400 000 objects live, ms | 7.1 | 6.1 | 1.5 |
| macOS: all of it, ms | 592 | 605 | 843 |
| macOS: longest step, ms | 3.2 | 0.7 | 0.4 |
| web, Chromium (V8 with its JIT): all of it, ms | 132 |  |  |

### The framework on devices

The iPhone XR is a phone of 2018 (A12), the REDMI Note 15 Pro an Android phone of 2025 (MediaTek MT6878, Android 16), the Huawei nova 7 one of 2020 (Kirin 985, Android 12), all with release builds; macOS the laptop above, Windows a virtual machine on it (Parallels, 4 cores, 20 GB), Chromium runs without a window on the laptop. The iPhone XR, the Huawei and Chromium stop at 60 frames per second, the REDMI at 120. The platforms do different work, too: iOS, Android and macOS make a view of the system for each element, Windows draws them (only text fields are controls of Windows), the browser makes DOM elements. Compare a platform with itself.

|  | iPhone XR | REDMI Note 15 Pro | Huawei nova 7 | macOS | Windows (VM) | Chromium (web) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| create 1000 rows, ms | 182.5 | 329.7 | 282.1 | 410.3 | 129.6 | 19.8 |
| change 100 of 1000 rows, ms | 15.6 | 6.9 | 8.6 | 5.1 | 2.2 | 0.7 |
| swap two of 1000 rows, ms | 12.7 | 11.1 | 24.2 | 15.7 | 6.1 | 2.3 |
| remove 1000 rows, ms | 20.5 | 19.6 | 42.0 | 141.6 | 25.6 | 6.1 |
| one signal, 10000 effects, ms | 14.1 | 22.8 | 25.9 | 19.7 | 44.0 | 2.1 |
| list, frames per second | 60 | 120 | 60 | 42 | 58 | 60 |
| fade, frames per second | 60 | 120 | 60 | 56 | 50 | 60 |
| move, frames per second | 60 | 120 | 60 | 56 | 56 | 60 |
| canvas, frames per second | 60 | 119 | 60 | 55 | 33 | 60 |
| still, frames per second | 60 | 120 | 60 | 56 | 60 | 60 |
| gl, frames per second | 60 | 120 | 60 | 56 | 29 | 60 |

### On the web

|  | KB | KB compressed |
| --- | ---: | ---: |
| apps/hello-world: the smallest page, a counter | 16.8 | 7.2 |
| lupine.web: signals, TSX, rendering | 16.6 | 7.1 |
| lupine.web, with a button of lupine.web.components | 16.9 | 7.2 |
| lupine.native as a web page | 36.1 | 14.2 |
| lupine.native as a web page, with a button | 46.6 | 18.4 |
| lupine.native as a web page, with a pie chart | 55.9 | 22.7 |
| a lupine.web page that contains a button of lupine.native | 48.2 | 18.9 |

### JavaScript compiled to machine code (--aot, experimental)

`--aot` compiles the JavaScript of the app to machine code with Static Hermes (JavaScript → C → the C compiler of the platform) and links it into the program; the engine stays the same Hermes. It is not for speed: an app of views and signals spends its time in the native views, not in JavaScript, and the program grows. It is an option when the JavaScript must be protected as well as possible, with no bytecode in the package to take apart, only machine code of the platform, and the whole app as one binary. More in [JavaScript as machine code](https://uuware.github.io/lupine.js/en/articles/js-machine-code).

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/bench/aot-size-dark.svg"><img alt="A small app, release build (MB)" src="docs/bench/aot-size-light.svg" width="820"></picture>

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/bench/aot-speed-dark.svg"><img alt="Huawei nova 7, ms (less is better)" src="docs/bench/aot-speed-light.svg" width="820"></picture>

| time with machine code | macOS | Windows (VM) | Huawei nova 7 | iPhone XR |
| --- | ---: | ---: | ---: | ---: |
| js: loops | -34 % | -33 % | -58 % | -39 % |
| js: strings (regular expressions) | +44 % | +34 % | +28 % | +32 % |
| js: all of it | +3 % | -2 % | -1 % | -4 % |
| ui: create 1000 rows | -3 % | -11 % | -6 % | -4 % |
| ui: remove 1000 rows | 0 % | -2 % | +7 % | +5 % |

<!-- /bench -->

What is measured and how, and the scripts to do it yourself: [apps/native-bench](apps/native-bench/README.md).

## Get started

**A web site or web app** (lupine.web with lupine.api):

```bash
npx create-lupine@latest my-app                 # choose a template
cd my-app && npm install
npm run dev                                     # the site, http://localhost:11080
npm run native -- macos --app=my-app --run      # the app: ios, android, windows, web
```

Every template is an app for the web, iOS, Android, macOS and Windows from one code base, with its site and server.

HTTPS on your computer (https://localhost:11083) needs a local certificate, for example with [mkcert](https://github.com/FiloSottile/mkcert). `npx create-lupine --update-version` brings the lupine packages of a project up to date.

**A native app**:

```bash
git clone https://github.com/uuware/lupine.js.git && cd lupine.js && npm install
npx lupine-native doctor                      # what is missing, and how to get it
cp -R apps/lupine-template-fullstack-note apps/my-app    # or another template; npx create-lupine does the same outside
npm run native -- macos --app=apps/my-app --run
```

Documentation: [English](https://uuware.github.io/lupine.js/), [中文](https://uuware.github.io/lupine.js/zh/).

## Templates and examples

| | | |
| --- | --- | --- |
| [native-demo](apps/native-demo) | everything of lupine.native in one app: components, platform functions, three.js, plugins | |
| [Responsive Starter](apps/lupine-template-responsive-starter) | an app with tabs or a side menu: notes kept on the device, finance, tools, settings (5 platforms) | [demo](https://uuware.github.io/lupine-template-responsive-starter/) |
| [Full-stack Starter](apps/lupine-template-fullstack-starter) | an app with accounts and its API with a database (5 platforms), an admin site | |
| [Full-stack Notes](apps/lupine-template-fullstack-note) | an app with tabs, a side menu, settings, sign-in and notes on the server (5 platforms) | |
| [CMS Starter](apps/lupine-template-cms-starter) | a site made in a designer (lupine.cms) with data and flows; the same pages as an app (5 platforms) | [demo](https://uuware.github.io/lupine-template-cms-starter/) |
| [Doc Starter](apps/lupine-template-doc-starter) | documentation from Markdown (5 platforms), for GitHub Pages | [demo](https://uuware.github.io/lupine-template-doc-starter/) |
| [CV Starter](apps/lupine-template-cv-starter) | a CV from Markdown (5 platforms), for GitHub Pages | [demo](https://uuware.github.io/lupine-template-cv-starter/) |
| [web components](https://uuware.github.io/lupine.js/demo) | all components of lupine.web.components | [demo](https://uuware.github.io/lupine.js/demo) |
| [Image Editor](https://github.com/uuware/lupine-image-editor) | drawing, shapes, text, stickers, cropping in the browser | [demo](https://uuware.github.io/lupine-image-editor/) |
| [PDF Editor](https://github.com/uuware/lupine-pdf-editor) | drawing, text and pages of PDF files in the browser | [demo](https://uuware.github.io/lupine-pdf-editor/) |
| [Notes and Tools](https://github.com/uuware/lupine-notes-and-tools) | a workspace for notes and small tools | [demo](https://uuware.github.io/lupine-notes-and-tools/) |

## lupine.cms: sites and apps made in the browser

[lupine.cms](packages/lupine.cms) makes a site in a designer in the browser: pages of blocks, data in collections with rules, and business logic in flows on the server. The server renders the pages, so search engines see the text, and the same pages are the apps for iOS, Android, macOS and Windows. Change a page at `/admin` and publish: the site and the apps already installed show it, with no store update. An AI agent can make pages, collections and flows too, through the MCP server of the site.

<a href="https://github.com/uuware/lupine-cms-examples"><img src="https://raw.githubusercontent.com/uuware/lupine-cms-examples/main/docs/en/apps-grid.png" width="640" alt="Eight apps made in the designer of lupine.cms"></a>

- [lupine-cms-examples](https://github.com/uuware/lupine-cms-examples): eight apps without a line of page code (a coffee shop with live orders, a Q&A forum, bookings that are never booked twice, a money book, team tasks, a card gallery, invoices and books), all on one server: `npm install && npm run setup && npm run dev`.
- [CMS Starter](https://github.com/uuware/lupine-template-cms-starter): the template to start from, with a blog, docs, news, events with signups and a contact form (`npx create-lupine@latest my-site`, choose cms-starter; [demo](https://uuware.github.io/lupine-template-cms-starter/)).
- [The docs of lupine.cms](https://uuware.github.io/lupine.js/en/cms/overview), and the articles [design a page in the browser, get the web site and the apps](https://uuware.github.io/lupine.js/en/articles/lupine-cms), [eight apps, no page code](https://uuware.github.io/lupine.js/en/articles/lupine-cms-apps) and [business logic without a backend](https://uuware.github.io/lupine.js/en/articles/lupine-cms-logic).

## With an AI assistant

[`.agents/skills/lupine-framework`](.agents/skills/lupine-framework/SKILL.md) is a skill with what models don't know about lupine.js: signals instead of hooks, `{count}` instead of `{count()}`, CSS-in-JS with `&`, the rules of SSR, native apps without a DOM, the back end and the `lupine-native` commands. Every new project gets it. Assistants that load skills from `.agents/skills` use it by themselves (for Claude Code, link the folder into `.claude/skills`); otherwise ask the assistant to read `SKILL.md` first.

## Standing on the shoulders of

Lupine.js is greatly inspired by [React](https://react.dev/) and [Preact](https://preactjs.com/), and borrows from them and uses some of their code (the JSX types come from Preact). Its signals are modelled on [SolidJS](https://www.solidjs.com/). The API of the back end follows [Express](https://expressjs.com/). Everything is bundled with [esbuild](https://esbuild.github.io/). Lupine.native draws with the controls of each platform (UIKit, AppKit, Android views, Direct2D and DirectWrite on Windows) and is built on:

| What | Used for | License |
| --- | --- | --- |
| [Hermes](https://github.com/facebook/hermes) (Meta; with Boost.Context) | **the JavaScript engine (default)** on iOS, Android, macOS and Windows; `--hermes=prebuilt`: the builds of Meta and Microsoft | MIT |
| [QuickJS-ng](https://github.com/quickjs-ng/quickjs) (Fabrice Bellard, Charlie Gordon, the QuickJS-ng contributors) | **the other JavaScript engine (optional)**: `--engine=quickjs`, on every native platform; the smallest programs and the shortest pauses of the garbage collector, slower scripts ([measured](#measured)) | MIT |
| [libwebp](https://chromium.googlesource.com/webm/libwebp) (Google) | reads WebP on Windows, in apps with such pictures | BSD 3-Clause |
| [Yoga](https://github.com/facebook/yoga) and JSI, from [React Native](https://github.com/facebook/react-native) | flexbox layout; C++ interface of Hermes | MIT |
| [miniaudio](https://github.com/mackron/miniaudio) | audio devices, wav / mp3 / flac decoders (the Web Audio mixer is our own) | public domain or MIT-0 |
| [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) (Microsoft) | only for apps that use `<WebView>` on Windows (no other component needs it) | BSD-style |
| [fbjni](https://github.com/facebookincubator/fbjni), SoLoader, AndroidX SwipeRefreshLayout | what the prebuilt Hermes needs on Android; pull to refresh | Apache 2.0 |

The optional plugins wrap the SDKs of their makers: WeChat, Alipay, Google, Apple, RevenueCat and AdMob. Lupine.native.components contains the QR code generator of [Project Nayuki](https://www.nayuki.io/page/qr-code-generator-library) (MIT), and Lupine.press uses [marked](https://marked.js.org/) and [gray-matter](https://github.com/jonschlinkert/gray-matter).

The optional plugins wrap the SDKs of their makers: WeChat, Alipay, Google, Apple, RevenueCat and AdMob. Lupine.native.components contains the QR code generator of [Project Nayuki](https://www.nayuki.io/page/qr-code-generator-library) (MIT), and Lupine.press uses [marked](https://marked.js.org/) and [gray-matter](https://github.com/jonschlinkert/gray-matter).

Many thanks to all of them.

## License

MIT
