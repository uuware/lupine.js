---
title: Introducing lupine.js
description: One TypeScript code base for web sites, Node.js back ends and native apps.
---

# Introducing lupine.js

lupine.js is one TypeScript code base for web sites, Node.js back ends and native apps on iOS, Android, macOS and Windows. State is kept in signals instead of a virtual DOM, apps use the controls of each platform instead of a web view, and there is no compiler of its own: TSX is bundled by esbuild.

![lupine.js](/lupine.js/assets/og-image.png)

## A page

```tsx
import { createSignal, CssProps } from 'lupine.web';

export const Counter = () => {
  const [count, setCount] = createSignal(0);
  const css: CssProps = {
    padding: '24px',
    button: { padding: '8px 16px', '&:hover': { opacity: 0.8 } },
  };
  return (
    <div css={css}>
      <h1>Hello</h1>
      <button onClick={() => setCount(count() + 1)}>count: {count}</button>
    </div>
  );
};
```

The component function runs once. `{count}` connects the signal with the one text node that shows it; a click writes the new number there and nothing else is rendered again. The `css` object becomes a style for a class of this element, with nesting (`button`, `&:hover`) and media queries.

## An app

```tsx
import { createSignal, Text, View } from 'lupine.native.core';
import { Button } from 'lupine.native.components';

export const App = () => {
  const [count, setCount] = createSignal(0);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <Text style={{ fontSize: 24 }}>{() => `count: ${count()}`}</Text>
      <Button title='Add' kind='primary' onPress={() => setCount(count() + 1)} />
    </View>
  );
};
```

The same signals, the same TSX. `View` is a `UIView` on iOS, an Android view, an `NSView` on macOS, a painted box on Windows and a `div` on the web.

## The packages

| Package | |
| --- | --- |
| `lupine.core` | signals, rendering, themes, languages, icons: shared by the web and the apps |
| `lupine.web` | web front ends: TSX, the page router, CSS-in-JS, server-side rendering together with lupine.api |
| `lupine.web.components` | web editors: rich text, images, PDF |
| `lupine.native.core` | the native primitives, the platform functions (files, network, audio, camera ...), the `lupine-native` command |
| `lupine.native.components` | components for all five platforms, also in web pages: forms, pickers, overlays, lists, charts, media, games |
| `lupine.native.plugins` | ads, purchases, sign-in with Apple and Google, payments, ONNX, PDF |
| `lupine.api` | the back end: several apps and domains in one server, routes, static files, rendering of pages, databases, sessions, an admin console, WebSocket rooms, the build |
| `lupine.press` | documentation sites from Markdown, as a web site or as an app (this site) |
| `create-lupine` | `npx create-lupine my-app`: a new project from a template |

## What it aims at

- **Small**: the smallest web page is 6.5 KB compressed, with signals, rendering and CSS-in-JS. A native release build is 4 to 6 MB with its JavaScript engine (Hermes).
- **Few dependencies**: Hermes and Yoga (the flexbox layout) in the apps, esbuild for the build, a few libraries on the server.
- **Server-side rendering built in**: lupine.api renders the first page with its styles, theme and meta tags; the browser then takes over.
- **Five targets from one Mac**: iOS, Android, macOS, Windows (cross-compiled) and the web.
- **Tested in use**: our own apps, a music app with its web site and admin console and some forty games and tools, are made with it, each for iOS, Android, macOS, Windows and the web.

## Start

```bash
npx create-lupine@latest my-app
cd my-app
npm install
npm run dev                                   # the site, http://localhost:11080
npm run native -- macos --app=my-app --run    # the app: ios, android, windows, web
```

| Template | |
| --- | --- |
| `doc-starter` | documentation from Markdown: sidebar, languages, themes |
| `cv-starter` | a CV from Markdown in several languages |
| `responsive-starter-tabs`, `responsive-starter-sidemenu` | an app with tabs or a side menu: notes on the device, finance, tools, settings |
| `fullstack-note` | an app with sign-in and notes kept on the server |
| `fullstack-starter` | an app with accounts, an API with a database and an admin site |

Every template is an app for the five platforms and a web site with its server.

<img src="/lupine.js/assets/doc/templates/fullstack-note-macos-1-home.png" width="100%" alt="fullstack-note on macOS">

<img src="/lupine.js/assets/doc/templates/fullstack-note-ios-1-home.png" width="200" alt="fullstack-note on iOS"> <img src="/lupine.js/assets/doc/templates/responsive-starter-android-8-finance.png" width="200" alt="responsive-starter on Android"> <img src="/lupine.js/assets/doc/templates/cv-starter-ios-3-chinese.png" width="200" alt="cv-starter on iOS">

## Read on

- [Quick start](../guide/quick-start) and [Templates](../guide/templates)
- [Signals](../essentials/signals), the base of everything
- [lupine.web](../lupine.web/overview), [native apps](../native/overview), [lupine.api](../lupine.api/overview)
- The source: [github.com/uuware/lupine.js](https://github.com/uuware/lupine.js)
