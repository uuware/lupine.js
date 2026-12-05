---
name: lupine-framework
description: >-
  How to write code for Lupine.js: web sites with lupine.web (TSX, signals, router, CSS-in-JS, SSR), Node back ends
  with lupine.api, and native apps for iOS, Android, macOS, Windows and the web with lupine.native. Use it when writing,
  changing or reviewing pages, components, routes, styles, API handlers or native screens of a Lupine.js project, or
  when building, testing or running native apps with the lupine-native tool.
---

# Lupine.js

One TypeScript code base for web sites, Node.js back ends and native apps. State is **signals**; a component function runs **once**; there is no virtual DOM, no compiler of its own and no React hooks.

## Which package

| Writing | Import from | Never in that code |
| --- | --- | --- |
| a web page or web component | `lupine.web` (signals, `CssProps`, router, SSR, `Icon`, `Redirect`, themes), `lupine.web.components` (editors, PDF viewer), components of `lupine.native.components` (they work in web pages) | `lupine.native.*` (except as in references/native-apps.md, "native components in a web page") |
| a native screen (iOS, Android, macOS, Windows, web) | `lupine.native.core` (signals, View, Text, platform functions), `lupine.native.components` (themes, router, forms, overlays) | `document`, `window`, `localStorage`, `lupine.web`, `lupine.web.components`: there is no DOM. Only `src/index.web.tsx` may use the DOM |
| a back end | `lupine.api` | DOM, browser APIs |

Signals come from the framework package (`lupine.web` or `lupine.native.core`); both pass on all of `lupine.core`. Don't add `lupine.core` to an app.

## The rules that matter most

1. **State is a signal**: `const [count, setCount] = createSignal(0)`. Plain variables don't update the page.
2. **Pass a function, not its result**: `{count}` or `{() => count() + 1}` is updated; `{count()}` is read once and never again. The same for props and styles: `class={() => (on() ? 'a' : 'b')}`, `style={{ opacity: () => (on() ? 1 : 0.5) }}`.
3. **A component runs once**: no re-rendering, no dependency arrays. Derived values: `createMemo`. Side effects: `createEffect` (not on the server). Once, when shown: `onMount`. When removed: `onCleanup`. In an async component call them before the first `await`.
4. **Lists and conditions**: `<For each={items}>{(item) => ...}</For>` keeps rows by identity; `<Show when={on} fallback={...}>`.
5. **Look before you change**: read the file and the code around it first; change the smallest part that does the job; don't rewrite what you weren't asked to touch.

## Web specifics (lupine.web)

- Styles: `css={...}` with `&` for the component's own class names (`class='&-title'`), theme variables instead of fixed colors. → references/styling-and-themes.md
- Pages: `PageRouter`, parameters `/:id`, optional `/?opt`, frames; links are `<a href>`, from code `initializePage(path)`. → references/navigation-and-routing.md
- **SSR**: pages are rendered on the server first. At the top of a module use `bindAppGlobalStyle`, not `bindGlobalStyle`; while rendering don't touch `window`, `document` or `localStorage` (check `isFrontEnd()` or do it in `onMount`).
- Phones in the browser: `ActionSheet.select`, `MessageBox`, `Toast` of lupine.native.components instead of `alert`/`confirm`. → references/mobile-interactions.md
- Icons: references/icon-handling.md

## Native specifics (lupine.native)

- Components: `View`, `Text`, `TextInput`, `ScrollView`, `List`, `Image`, `Canvas`, `GL`; styles are objects (flexbox, top to bottom), each value may be a function; `onPress`, `gesture(...)`.
- Colors from the theme: `col('text')`; pages: `router` with `Pages`, `Screen`; messages: `Toast`, `ActionSheet`; put `<OverlayHost />` last.
- Build, run, test: `npx lupine-native <ios|android|macos|windows|web> --app=<dir> --run`, `npx lupine-native test <platform> --app=<dir>`, `npx lupine-native doctor`.
→ references/native-apps.md

## Back end (lupine.api)

API modules and routers, databases, SSR of the web pages, the admin console; writing routes are POST and check the session. → references/backend-api.md

## References

| Topic | File |
| --- | --- |
| Signals, lifecycle, lists, forms, refs (web and native) | [reactivity-and-state.md](./references/reactivity-and-state.md) |
| CSS-in-JS, `&` classes, themes and dark mode (web) | [styling-and-themes.md](./references/styling-and-themes.md) |
| Router, parameters, SSR, environment and settings (web) | [navigation-and-routing.md](./references/navigation-and-routing.md) |
| action sheets, dialogs, sliding pages, the back button (web on phones) | [mobile-interactions.md](./references/mobile-interactions.md) |
| Icons (web, admin) | [icon-handling.md](./references/icon-handling.md) |
| Native apps: components, styles, navigation, platform functions, tests, the CLI | [native-apps.md](./references/native-apps.md) |
| Back end: apps, API routers, databases, security | [backend-api.md](./references/backend-api.md) |

Documentation: https://uuware.github.io/lupine.js/ (its Markdown is in `apps/doc/web/markdown/en` of the lupine.js repository).
