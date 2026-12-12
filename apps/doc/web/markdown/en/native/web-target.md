---
title: The web and SSR
---

# The web and SSR

## Build

The web version of an app is normally the site of lupine.api (`npm run dev`): the page imports the app, renders it on the server and starts it in the browser, see "The app as the page of a site" below.

<img src="/lupine.js/assets/doc/templates/responsive-starter-web-1.png" width="560" alt="The template responsive-starter in a browser">

The template `responsive-starter` in a browser: in a wide window the tabs are a side menu, as on desktops.

`lupine-native web` makes a static page without a server, for a site that is only files and for measurements:

```bash
npx lupine-native web --app=apps/my-app --release
```

`<nativeOut>/<name of package.json>/web` has `index.html` (made by it, with the title of the app; with `lupineNative.icon` also icons and a manifest), `app.js` and `assets`, ready for any static server or as a file. `--watch` bundles again while you work.

- Layout is CSS flexbox and components are DOM elements; text can be selected, inputs are native.
- `runApp(App, element)` puts the app into a part of a page; the function that it returns removes it.

## SSR

```tsx dom
import { renderToString } from 'lupine.native.core/web/server';
import { App } from './app';

const { html, css } = await renderToString(App);
const page = `<!doctype html><style>${css}</style><body>${html}<script src="/app.js"></script></body>`;
```

`renderToString` waits for async components, so data that a component gets while it is created is in the page. Effects and `onMount` don't run. (In a site of lupine.web the page renders the app, see below.) In the browser `runApp` renders the app again and binds the events (there is no hydration), so the page must look the same before and after:

- **Widths by css.** A style value `media({ base: 'column', mobileAbove: 'row' })` has the breakpoints of the web pages (`MediaQueryMaxWidth` of lupine.core: `mobileAbove` is wider than 767px, as `isWide()`, then `tabletAbove`, `desktopAbove`). On native platforms and in the browser it follows the window; in the page of the server it is a css rule (`@media`), so the right value shows before any script runs. `isWide()` and `windowInfo()` can only guess on the server (the width of a phone). `NavBar`, `Pages side` and `Columns` of lupine.native.components work this way.
- **Data, two ways.** Most apps get it in `onMount`: the page of the server is without it, and the browser fills it in. For a better first page get it while rendering, in an async component; the server waits for it:

```tsx dom
import { fetchData, Text } from 'lupine.native.core';

const Note = async (p: { id: string }) => {
  const data = await fetchData<{ note: { text: string } }>(`/api/notes/${p.id}`);
  return <Text>{data?.note.text ?? 'No such note'}</Text>;
};
```

  While the server renders the page, `fetchData` calls the API of the app directly (no network, the cookies of the request); in the browser it is `fetch` to the same server; elsewhere pass the whole address.
- **No user data in variables of modules.** The server renders every request with the same code, so modules and their signals are shared by all of them. What belongs to a request is in `serverRequest()`: its address (`url`), its cookies, the languages of the browser, and `data` for values of this request. The router, the theme and the language of lupine.native.components read it there.
- **Side effects** (timers, subscriptions, the DOM, storage) only in `onMount` or effects.

## In a site of lupine.web

lupine.web and lupine.native render with the same renderer (that of `lupine.core/render`), so native components are ordinary components of a page, and html elements can be inside them. Two imports bring the primitives (View, Text ...) to the page: `lupine.native.core/web` for the browser, `lupine.native.core/web/server` for the page that the server renders (one bundle has both). Without them the console says which one is missing.

```tsx web
import 'lupine.native.core/web';
import 'lupine.native.core/web/server';
import { Text, View } from 'lupine.native.core';
import { Chart } from './chart'; // a component made with lupine.native.core

export const SalesPage = () => (
  <section>
    <h2>Sales</h2>
    <View style={{ height: 300 }}>
      <Chart />
      <Text>
        By month, <a href='/sales/2026'>2026</a>
      </Text>
    </View>
  </section>
);
```

- The server renders them with the page, with the css they need (the base styles and the rules of `media()`) before them; the browser renders the page again, as every page of lupine.web.
- The `ref` of a primitive is its handle (`measure()`, `focus()`, `scrollTo()`), of an html element the element.
- Text directly in a `View` works only on the web: native platforms need `<Text>`.
- A whole app without a site: `runApp(App, element)` of `lupine.native.core/web`, as `lupine-native web` does.

## The app as the page of a site

A site of lupine.api (`npm run dev`) can have the app as its page: `AppPage` of `app/src/index.web.tsx` is a page of the router with `keep: true`. lupine.web makes it once, and it stays. When the address changes (a page of the app, the back button of the browser), the app is not rendered again; `followAddress()` (`router.followUrl()` of lupine.native.components) moves it to the page of the address (real paths, `/me`; a static page of `lupine-native web` keeps its address). What was typed, the places of the scroll views and the pages that are open stay as they were.

```tsx web
// app/src/index.web.tsx
import { onCleanup, serverRequest, View } from 'lupine.native.core';
import { router } from 'lupine.native.components';
import { App } from './app';

export const followAddress = () => router.followUrl();

// the app as a page of the site; in the browser it follows the address
export const AppPage = () => {
  if (!serverRequest()) onCleanup(followAddress());
  return (
    <View style={{ height: '100%' }}>
      <App />
    </View>
  );
};
```

```tsx web
// web/src/index.tsx of apps/my-app ("nativeApp": "app" in lupine.json): the page and the app are one bundle
import { bindRouter, PageRouter } from 'lupine.web';
import { AppPage } from '../../app/src/index.web';
import 'lupine.native.core/web/server';

const pageRouter = new PageRouter();
pageRouter.use('*', AppPage, { keep: true });
bindRouter(pageRouter);
```

Without `keep`, lupine.web makes the app again each time the browser goes back or forward: what was typed and the places of the scroll views are gone, and the app loads its data again.

`keep` only matters on the web: iOS, Android, macOS and Windows have no PageRouter, and `runApp` makes the app once. Pages of the site itself, and filters such as a sign-in check, go into the same router before the app; while one of them is shown, the app is hidden, and the places of the history of the browser that belong to them are theirs. When a link of lupine.web (`<a href='/'>` in a page of the site) or the back button shows the app again, lupine.web tells it (the event `lupine-kept` on `window`), and `router.followUrl()` opens the page of the address:

```tsx web
const pageRouter = new PageRouter();
pageRouter.use('/note/:id', NotePage); // a page of the site itself, rendered on the server; <a href='/'> back to the app
pageRouter.use('*', AppPage, { keep: true });
```

An app that follows the address by itself (a hash, its own router) listens to `lupine-kept` too, as `apps/native-demo` does with its `#part`.

On the server the app is rendered for the request (see SSR above):

| | from |
| --- | --- |
| the page (a tab, pages over it) | the address; one that the app doesn't know: `notFound`, status 404 |
| the theme | the cookie `theme` (`AppKeys.theme` of lupine.core); `system` by the cookie `color-scheme`, which the browser writes; otherwise light |
| the language | the cookie `lang` (`AppKeys.lang`), else what the browser asks for (`Accept-Language`), else the first of `setLanguages` |
| the title, meta tags | `setTitle('...')`, `setMeta('og:title', '...')` of lupine.native.core (or `title` of a route); in the browser they change `document.title` and the meta tags; `setTitle` on macOS and Windows: the title of the window |
| the status code | `setStatus(404)` of lupine.native.core; the router does it for `notFound` |

On the web `storage` keeps `AppKeys` in cookies, with the names that lupine.web uses, so the server knows them. The browser renders the page, and the app in it, again. All templates and `apps/native-demo` (with `/note/:id`) have the app with `keep`.

## A static page in a folder (GitHub Pages)

A page without the server (`lupine-native web`, or a webEntryPoint of lupine-build with its own `index.html`) can follow the address, too, with `paths: true`. `base` is its folder: the paths of the app stay without it (`/me` is `/my-project/me` in the address bar).

```tsx web
// web/src/my-project/index.tsx: the page for https://<user>.github.io/my-project/
import { router } from 'lupine.native.components';
import { runApp } from 'lupine.native.core/web';
import { App } from '../../../app/src/app';

router.followUrl({ paths: true, base: '/my-project' });
runApp(App, document.querySelector<HTMLElement>('.lupine-root') || document.body);
```

GitHub Pages answers an address that it doesn't have with `404.html`; the one of the templates sends it to the page as `/my-project/?redirect=/my-project/me`, and `followUrl` opens that page. The templates of `npx create-lupine` have such a page (`web/src/github-pj-name`, `npm run build`, `npm run cp-docs`).

## Components only for the web (editors)

An app that is only for the web can use components that work with the DOM, such as the editors of lupine.web.components (`IEditor`, `PEditor`, `HEditor`). The page around them (header, menu, settings) is made with lupine.native.components as on the other platforms. [lupine-image-editor](https://github.com/uuware/lupine-image-editor) and [lupine-pdf-editor](https://github.com/uuware/lupine-pdf-editor) are made this way.

```tsx web
/** @jsxImportSource lupine.web */
// app/src/pages/editor.tsx: the one file with html elements, so it has the JSX of lupine.web
import { createEffect, onMount } from 'lupine.core';
import { webThemeVars } from 'lupine.web';
import { theme } from 'lupine.native.components';
import { IEditor } from 'lupine.web.components';

export const EditorView = () => {
  let box: HTMLElement | undefined;
  let container!: HTMLElement;
  // the colors of the theme of the app as the CSS variables that the editor reads
  const colors = () => {
    const vars = webThemeVars(theme());
    if (box) for (const [name, value] of Object.entries(vars)) box.style.setProperty(name, String(value));
  };
  createEffect(colors);
  onMount(() => {
    colors();
    IEditor.getEditor(container);
  });
  return (
    <div style={{ width: '100%', height: '100%', position: 'relative', isolation: 'isolate' }} ref={(el: HTMLElement) => (box = el)}>
      <div style={{ width: '100%', height: '100%' }} ref={(el: HTMLElement) => (container = el)}></div>
    </div>
  );
};
```

- **The JSX of one file.** The app has the JSX of lupine.native.core (`jsxImportSource` in `app/tsconfig.json`). `/** @jsxImportSource lupine.web */` at the top gives one file the JSX of lupine.web, with html elements and `css`. The other files stay as they are, and the editor is an ordinary component in them: `<View style={{ flex: 1 }}><EditorView /></View>`. The `lib` of `app/tsconfig.json` needs `"dom"`.
- **`isolation: 'isolate'`.** Such components often put things over themselves with `position: absolute` and a `z-index` (the zoom bar of `IEditor`). Without a stacking context of their own, these would be over the drawer and the pages that slide in (`SideMenu`, `Pages`).
- **The colors of the theme.** Components of lupine.web read CSS variables (`--primary-bg-color`, `--primary-color` ...). An app of lupine.native.components has none: its colors are in `theme()`. `webThemeVars(theme)` of lupine.web makes the variables from a theme, and the effect sets them again when the theme changes (light and dark in the menu, `setThemePref`).
- Such an app is only for the web: iOS, Android, macOS and Windows have no DOM.
