---
title: Introduction
---

# What is lupine.js?

lupine.js is one TypeScript code base for web sites, Node.js back ends and native apps on iOS, Android, macOS and Windows. You write components in TSX; state is [signals](../essentials/signals).

A web page with `lupine.web`:

```tsx
import { createSignal } from 'lupine.web';

export const Counter = () => {
  const [count, setCount] = createSignal(0);
  return (
    <div>
      <p>count: {count}</p>
      <button onClick={() => setCount(count() + 1)}>Add</button>
    </div>
  );
};
```

The same in a native app with `lupine.native.core`:

```tsx
import { Button, createSignal, Text, View } from 'lupine.native.core';

export const Counter = () => {
  const [count, setCount] = createSignal(0);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <Text style={{ fontSize: 24 }}>{() => `count: ${count()}`}</Text>
      <Button title='Add' onPress={() => setCount(count() + 1)} />
    </View>
  );
};
```

The component function runs once. `count` is connected to the one text that shows it; a click changes that text and nothing else.

## Why it is built this way

- **No virtual DOM.** There is no tree to compare. A signal knows the places that read it (a text, an attribute, a list row) and writes the new value there.
- **No compiler of its own.** Plain TSX, bundled by esbuild. That is why you write `{count}` (a function, followed) and not `{count()}` (a value, read once).
- **The controls of each platform.** A native app uses UIKit on iOS, AppKit on macOS, Android views, and its own Direct2D drawing on Windows. There is no web view. The JavaScript engine (Hermes, or QuickJS) is linked into the program.
- **Small.** The smallest web page with signals, rendering and CSS-in-JS is 7.1 KB compressed. A native release build, with its JavaScript engine, is 4 to 6 MB on every platform.
- **Server-side rendering built in.** `lupine.api` renders `lupine.web` pages on the server, so search engines and the first paint get the full HTML; the browser then takes over.
- **Five targets from one Mac.** iOS, Android, macOS, Windows (cross-compiled, run with Wine) and the web. Android and Windows also build in Docker, or on Windows itself.

## The packages

```text
lupine.core                      signals, renderer, themes, texts, icons
├─ lupine.web                    DOM, router, CSS-in-JS, SSR
│  ├─ lupine.web.components      editors for web pages
│  ├─ lupine.api                 back end: SSR, databases, admin console
│  └─ lupine.press               documentation sites from Markdown
└─ lupine.native.core            View, Text ..., platform functions, the lupine-native tool, shells
   ├─ lupine.native.components   components for five platforms (also in web pages)
   ├─ lupine.native.plugins      payments, sign-in, ads, PDF, ONNX
   └─ lupine.cms                 sites made in a designer, for the web and the apps (with lupine.api)
```

| Package | What it is |
| --- | --- |
| `lupine.core` | What all of them share: signals, the renderer (`Show`, `For`), themes (`defaultThemes`, `deriveTheme`), texts in several languages (`t`, `addTexts`), icons (`lupine.core/icons`), page meta, small helpers. `lupine.web` and `lupine.native.core` re-export all of it, so an app imports from those |
| `lupine.web` | Web front ends: TSX on the DOM, `PageRouter`, CSS-in-JS (`css` prop), themes as CSS variables, SSR together with `lupine.api` |
| `lupine.web.components` | Web-only parts: rich text, image and PDF editors, a PDF viewer, canvas and drag helpers |
| `lupine.native.core` | Native apps: primitives (`View`, `Text`, `TextInput`, `Image`, `ScrollView`, `List`, `Canvas`, `GL` ...), platform functions (storage, files, network, audio, camera, notifications ...), the `lupine-native` command, the shells for iOS, Android, macOS, Windows and the web |
| `lupine.native.components` | Components for all five platforms: themes, texts, router, `Screen`, forms, pickers, overlays (`ActionSheet`, `MessageBox`, `Toast`), lists, charts, media, games. They also work in `lupine.web` pages |
| `lupine.native.plugins` | Optional plugins: AdMob, Alipay, Apple and Google sign-in, ONNX, PDF, purchases, WeChat |
| `lupine.api` | The Node.js back end: several apps and domains in one server, API routes, static files, SSR, databases, sessions, an admin console, realtime rooms, and `lupine-build` |
| `lupine.press` | Documentation sites from Markdown, for the web and as an app (this site is one) |
| `lupine.cms` | A CMS: pages made in a visual designer in the admin of `lupine.api`, rendered by lupine.native on the web (SSR) and in the apps; data (collections, forms), flows, export and import of a whole site |
| `create-lupine` | `npx create-lupine`: a new project from a template |

## Which package for what

| You are writing | Import from |
| --- | --- |
| a page or component of a web site | `lupine.web`; components of `lupine.native.components` work there too; editors from `lupine.web.components` |
| a screen of an app (iOS, Android, macOS, Windows, web) | `lupine.native.core` and `lupine.native.components`. No `document`, `window` or `lupine.web` in that code |
| the API of a site | `lupine.api` |
| a documentation site | `lupine.press` |
| a site whose pages, data and flows are made in a designer | `lupine.cms` |

Signals are the same everywhere: import them from `lupine.web` on the web and from `lupine.native.core` in apps. You don't add `lupine.core` to an app yourself.

Every template of `create-lupine` combines them: the app in `app/` (lupine.native), the page of the site in `web/` (lupine.web, which shows the web version of the app), and an API in `api/` (lupine.api). See [Templates](templates).

## Next

- [Quick start](quick-start): a project running in a few minutes
- [Signals](../essentials/signals) and [Components and rendering](../essentials/rendering)
- [lupine.web](../lupine.web/overview), [native apps](../native/overview), [the back end](../lupine.api/overview)
