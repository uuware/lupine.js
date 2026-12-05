---
title: Overview
---

# lupine.web

A site of lupine.web is an entry file that binds a router, and an `index.html` with a few placeholders. The server of lupine.api renders each page into that HTML (SSR); the browser loads the bundle and renders the page again, with events.

```tsx
// web/src/index.tsx
import { baseThemes, bindRouter, bindTheme, createSignal, PageRouter, setDefaultPageTitle, setTitle } from 'lupine.web';

const Home = () => {
  const [count, setCount] = createSignal(0);
  return (
    <main>
      <h1>Home</h1>
      <button onClick={() => setCount(count() + 1)}>{() => `Clicked ${count()} times`}</button>
      <a href='/about'>About</a>
    </main>
  );
};

const About = () => {
  setTitle('About');
  return <h1>About</h1>;
};

bindTheme('light', baseThemes);
setDefaultPageTitle('My site');

const pageRouter = new PageRouter();
pageRouter.use('/', Home);
pageRouter.use('/about', About);
bindRouter(pageRouter);
```

Components run once. `{() => ...}` and other functions in JSX are the places that change when a signal changes; see [Signals](../essentials/signals) and [Rendering](../essentials/rendering). The link to `/about` opens the page without loading the document again.

## index.html

```html
<!DOCTYPE html>
<html data-theme="<!--META-THEME-->">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title><!--META-TITLE--></title>
    <!--META-ENV-START-->
    <!--META-ENV-END-->
    <script defer src="{SUBDIR}/index.js?t={hash}"></script>
  </head>
  <body>
    <div class="lupine-root"></div>
  </body>
</html>
```

| Placeholder | Replaced with | |
| --- | --- | --- |
| `<!--META-THEME-->` | the name of the theme (cookie `theme`, else the default of `bindTheme`) | optional |
| `<!--META-TITLE-->` | the title of the page | required |
| `<!--META-ENV-START-->` `<!--META-ENV-END-->` | meta tags, the styles of the themes and global styles, `<script id="web-env">`, `<script id="web-setting">` | required, after the title |
| `<div class="lupine-root">` | the page is rendered into it | required, after the meta markers |
| `{SUBDIR}` | the folder of the entry (`outdir` of `lupine.json`), empty for `/` | build |
| `{hash}` | a new value for each build, so that browsers load the new bundle | build |

The server refuses a template whose markers are missing or out of order. `{SUBDIR}` and `{hash}` are replaced by `lupine-build` when it copies the file.

## lupine.json

An app lists its web entries in `lupine.json`. Each entry is a bundle with its own `index.html`, served under `outdir`:

```json
{
  "name": "my-site",
  "webEntryPoints": [
    { "index": "web/src/index.tsx", "html": "web/src/index.html", "outdir": "/" },
    { "index": "web/src/admin/index.tsx", "html": "web/src/admin/index.html", "outdir": "/admin" }
  ]
}
```

The server renders an address with the entry of the nearest folder: `/admin/users` with the bundle of `/admin`, everything else with that of `/`. See [Project structure](../guide/project) and [Dev and build](../guide/dev-build).

## How a page starts

1. On the server, lupine.api loads `index.js` once in a sandbox. `bindRouter` registers the router; the server runs it for each address that is not an API route or a static file, and writes the result into `index.html` ([SSR](ssr)).
2. In the browser, `bindRouter` waits for `load`, reads `#web-env` and `#web-setting`, runs the router for the address, and **replaces** the content of `.lupine-root`. Nothing is compared or hydrated, so the page must render the same in both places.
3. From then on, links of the site, `initializePage(url)` and the back / forward buttons run the router again and replace the page ([Routing](routing)).

An entry without `bindRouter` is only made in the browser: the server sends `index.html` as it is. `apps/hello-world` does this with `mountInnerComponent`:

```tsx
import { createSignal, isFrontEnd, mountInnerComponent } from 'lupine.web';

const Hello = () => {
  const [count, setCount] = createSignal(0);
  return <button onClick={() => setCount(count() + 1)}>count: {count}</button>;
};

if (isFrontEnd()) mountInnerComponent('.lupine-root', <Hello />);
```

## One import

`lupine.web` re-exports `lupine.core`, so signals (`createSignal`, `createEffect`, `onMount` ...), `For` / `Show`, `setTitle` / `setMeta`, `t` and the small helpers come from the same import as the router. Native apps import the same names from `lupine.native.core`.

## Components of lupine.native.components in a page

lupine.web and lupine.native render with the same renderer, so the components of [lupine.native.components](../native-components/overview) (buttons, forms, overlays, lists, charts) work in a page, next to HTML elements. Two imports bring the primitives (`View`, `Text` ...) to the page: `lupine.native.core/web` for the browser and `lupine.native.core/web/server` for the page that the server renders.

```tsx
import 'lupine.native.core/web';
import 'lupine.native.core/web/server';
import { Button, Toast } from 'lupine.native.components';

export const SavePage = () => (
  <section>
    <h1>Settings</h1>
    <Button title='Save' kind='primary' onPress={() => Toast.success('Saved')} />
  </section>
);
```

The templates of create-lupine go further: the page of the site is a whole app of lupine.native, the same code that runs on iOS, Android, macOS and Windows.

```tsx
// web/src/index.tsx of the templates
import { bindRouter, PageRouter, setDefaultPageTitle } from 'lupine.web';
import { AppPage } from '../../app/src/index.web';
import 'lupine.native.core/web/server';

setDefaultPageTitle('Lupine Responsive Starter');

const pageRouter = new PageRouter();
pageRouter.use('*', AppPage, { keep: true });
bindRouter(pageRouter);
```

The server renders the page of the address with the app in it, so search engines see the text. `keep: true` makes the app once; when the address changes, the app follows it with its own router and keeps what was typed and where it was scrolled. Pages of the site itself go into `pageRouter` before the app ([Routing](routing#pages-that-stay), [The web and SSR](../native/web-target)).

<img src="/lupine.js/assets/doc/templates/fullstack-starter-web-1.png" width="560" alt="The fullstack-starter template in a browser">

## lupine.api

The server is [lupine.api](../lupine.api/overview): it serves the static files, the API routes of the app and the rendered pages, one process for several apps and domains. A page gets data from the API of the same server, on the server without a network request ([SSR](ssr#data)).

See also: [Routing](routing), [SSR](ssr), [Templates](../guide/templates).
