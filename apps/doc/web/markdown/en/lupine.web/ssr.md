---
title: SSR
---

# Server-side rendering

For every address that is not an API route or a static file, the server of lupine.api runs the router of the page and answers with complete HTML: the content, the title and meta tags, the styles and the theme. Search engines and the first paint get the page without waiting for scripts.

```tsx
import { createSignal, onMount, PageProps, setMeta, setTitle } from 'lupine.web';

export const ProductPage = async (props: PageProps) => {
  const [visits, setVisits] = createSignal(0);
  // the browser only; before the first await
  onMount(() => {
    const n = Number(localStorage.getItem('visits') || 0) + 1;
    localStorage.setItem('visits', String(n));
    setVisits(n);
  });

  // the server and the browser: the server waits, so the data is in the HTML
  const { json } = await props.renderPageFunctions.fetchData(`/api/products/${props.urlParameters['id']}`);
  setTitle(json.name);
  setMeta('og:title', json.name);

  return (
    <article>
      <h1>{json.name}</h1>
      <p>{json.summary}</p>
      <p>{() => (visits() ? `You have seen this ${visits()} times` : '')}</p>
    </article>
  );
};
```

## What happens

1. lupine.api loads the bundle of the entry (`index.js`) once, in a sandbox, and finds the router of `bindRouter`. An entry without `bindRouter` is sent as it is and made in the browser.
2. For a request it runs the router with the address, waits for async pages and components, and makes the HTML.
3. It writes the theme, the title, the meta tags, the CSS (all themes, global styles, the `css` props), the public environment (`#web-env`) and the web settings (`#web-setting`) into `index.html`, and the page into `.lupine-root`.
4. The browser loads the bundle, runs the router for the same address and **replaces** what is in `.lupine-root`, now with events and signals. Nothing is compared or hydrated.

So the page must render the same on both sides. A part that differs (the size of the window, `localStorage`) flashes when the browser replaces it.

## What runs where

| Code | Server | Browser |
| --- | --- | --- |
| the body of a component, `await` in async components | yes | yes |
| signals | read once, nothing follows them | follow changes |
| `createMemo` | computed on each read | cached |
| `createEffect`, `onMount` | no | yes |
| event handlers (`onClick` ...) | no | yes |
| `bindDomLoadedEvent(fn)` | no | once, after `load`, before the first page is rendered |
| code at the top of a module | once, when the server loads the bundle | once |

- `isFrontEnd()` is true in the browser.
- The server renders all requests with the same loaded bundle: variables and signals at the top of a module are shared by **all users**. Keep data of a user in the component, or in the request context below.
- `onMount` and `createEffect` must be called before the first `await` of an async component.

## Data

`props.renderPageFunctions.fetchData(url, body?)` works on both sides and answers `{ json }` (or `{ text }` if the answer isn't JSON). On the server it calls the API of the same app inside the process, without a network request, with the cookies of the request. With a body it is a POST.

In the browser, the app binds its own `fetchData`, once in the entry file:

```ts
import { bindRenderPageFunctions, JsonObject } from 'lupine.web';

const baseUrl = (url?: string) => url || '';
const fetchData = async (url: string, body?: string | JsonObject) => {
  const response = await fetch(baseUrl(url), {
    method: body ? 'POST' : 'GET',
    credentials: 'include',
    body: body ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });
  const text = await response.text();
  try {
    return { json: JSON.parse(text) };
  } catch {
    return { text };
  }
};

bindRenderPageFunctions({ fetchData, baseUrl });
```

The fullstack template has a complete one in `web/src/services/fetch-data.ts` (raw responses, headers, files). `fetch` itself on the server needs a complete address; `fetchData` doesn't.

Pages that use lupine.native.core can use its `fetchData(url, body?)` instead: on the server it calls the API in the process, in the browser it is `fetch` to the same server, and it returns the JSON (or `undefined`).

Where no props are given, `getRenderPageProps()` returns `url`, `query`, `urlParameters` and `renderPageFunctions` of the page that is being rendered.

## Cookies and the request

| Function | |
| --- | --- |
| `getEitherCookie(name)` | a cookie: of the request on the server, of `document.cookie` in the browser |
| `getServerCookie(name)` | a cookie of the request (server) |
| `getCookie(name)` `setCookie(name, value, days?)` `clearCookie(name)` | the browser |
| `getRequestContext()` | the data of this request: `pageTitle`, `metaData`, `themeName`, `statusCode`, `devData` for your own values |

The server keeps the request context per request (AsyncLocalStorage), so it is safe while many requests are rendered at once. In the browser there is one, renewed for each page.

```tsx
import { getEitherCookie, getRequestContext, isFrontEnd } from 'lupine.web';

const Greeting = () => {
  const name = getEitherCookie('name');
  return <p>{name ? `Welcome back, ${name}` : 'Welcome'}</p>;
};

const Gone = () => {
  if (!isFrontEnd()) getRequestContext().statusCode = 410;
  return <h1>This page was removed</h1>;
};
```

## Title and meta tags

`setTitle(text)` and `setMeta(name, content)` called while rendering go into the HTML that the server sends: `<title>` and the `<meta>` tags at `<!--META-ENV-START-->`. Values are escaped. `setDefaultPageTitle(text)` is the title of pages that set none. See [Routing](routing).

## Themes and languages in the first HTML

The theme is a cookie (`theme`), so the server knows it: it writes the name into `<html data-theme="<!--META-THEME-->">` and the CSS variables of all themes into a `<style>`. The page has its colors before any script runs, and changing the theme later is only a new `data-theme`.

```ts
import { baseThemes, bindTheme, updateTheme } from 'lupine.web';

bindTheme('light', baseThemes); // the entry file
updateTheme('dark'); // in the browser: sets the attribute and the cookie
```

The language of `t()` (lupine.core) works the same way: on the server it is the cookie `lang`, else the `Accept-Language` of the browser; `setLang(code)` in the browser writes the cookie. The page arrives in the user's language. See [Themes](../essentials/themes) and [Languages](../essentials/languages).

## Environment and settings

| | Comes from | Read with |
| --- | --- | --- |
| public environment | the variables of `.env` that start with `WEB.` (or `<app>.WEB.` for one app); the others stay on the server | `webEnv(name, default)` |
| web settings | the settings of the app on the server whose names start with `WEB.`; they can be changed while the server runs | `await WebConfig.get(name, default)` |

```ini
WEB.API_BASE_URL=https://api.example.com
WEB.SITE_NAME=My site
DB_PASSWORD=...
```

```tsx
import { webEnv, WebConfig } from 'lupine.web';

const Footer = async () => {
  const site = webEnv('SITE_NAME', 'My site');
  const rows = await WebConfig.get('pageLimit', 10); // the type of the default decides: number
  return <footer>{`${site}, ${rows} per page`}</footer>;
};
```

Both are in the HTML of the first page (`#web-env`, `#web-setting`), so they work the same on the server and in the browser. A page without SSR gets the settings from an API: `bindWebConfigApi('/api/admin/web-config')`.

## Pages only for the browser

- An entry without `bindRouter` (`apps/hello-world`) is never rendered on the server.
- A page can return an empty node on the server and render in the browser: `if (typeof document === 'undefined') return <div></div>;`. The admin pages do this.
- For one part, render a placeholder and fill it in `onMount`.

See also: [Routing](routing), [lupine.api](../lupine.api/overview), [The web and SSR of native apps](../native/web-target).
