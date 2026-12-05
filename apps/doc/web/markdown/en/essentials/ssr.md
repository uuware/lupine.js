---
title: SSR (server-side rendering)
---

# SSR (server-side rendering)

Server-side rendering is built into `lupine.api` and `lupine.web`: for every URL that isn't a static file, the server runs your front-end code and answers with complete HTML.

## What happens

1. No API and no static file matches the request, so `StaticServer` calls `serverSideRenderPage`.
2. The server runs the page router in a context of its own, waits for async components and gets HTML.
3. The HTML also contains the current theme and the styles of the components (no flash of unstyled content), title and meta tags, the environment variables that start with `WEB.`, and the settings of `WebConfig`.
4. When the script has been loaded, the browser renders the same route again, **replaces** the content of `.lupine-root` and binds the events. Nothing is compared or hydrated.

## Signals on the server

- Signals are read once; nothing subscribes. Writes are visible but don't change HTML that has been made.
- `createMemo` computes on each read; `createEffect` and `onMount` **don't run**.
- So data that should be in the HTML is loaded by async components; what only the browser needs (`localStorage`, the size of the window, what belongs to the signed-in user) goes into `onMount`.
- Variables and signals at the top of a module are shared by **all users**: no data of a single user there.

```tsx
import { createSignal, onMount, PageProps, setMeta, setTitle } from 'lupine.web';

export const ProductPage = async (props: PageProps) => {
  const [visits, setVisits] = createSignal(0);
  // onMount before the first await
  onMount(() => {
    const n = Number(localStorage.getItem('visits') || 0) + 1;
    localStorage.setItem('visits', String(n));
    setVisits(n);
  });
  // runs on the server and in the browser
  const { json } = await props.renderPageFunctions.fetchData(`/api/products/${props.urlParameters['id']}`);
  setTitle(json.name);
  setMeta('og:title', json.name);
  setMeta('og:image', json.image);
  return (
    <div>
      <h1>{json.name}</h1>
      <p>{() => (visits() ? `You have seen this ${visits()} times` : '')}</p>
    </div>
  );
};
```

## fetchData

`props.renderPageFunctions.fetchData(url, body?)` works on both sides and answers with `{ json }` (`{ text }` if it isn't JSON). On the server it is part of the framework: it calls your API inside of the process, with the cookies of the request. For the browser, the app binds its own:

```ts
import { bindRenderPageFunctions, webEnv } from 'lupine.web';

const baseUrl = (url?: string) => webEnv('API_BASE_URL', '') + (url || '/');
const fetchData = async (url: string, body?: string | object) => {
  const res = await fetch(baseUrl(url), body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) });
  const text = await res.text();
  try {
    return { json: JSON.parse(text) };
  } catch {
    return { text };
  }
};
bindRenderPageFunctions({ fetchData, baseUrl }); // index.tsx
```

With `fetch` itself, the server needs a complete address.

Where there are no props, use `getRenderPageProps()`:

```tsx
import { getRenderPageProps, isFrontEnd } from 'lupine.web';

const Where = () => {
  const { url, query } = getRenderPageProps();
  return <p>{`${url} ${query['page'] || ''} ${isFrontEnd() ? 'browser' : 'server'}`}</p>;
};
```

## Environment variables

Variables of `.env` that start with `WEB.` reach the front end, all others stay on the server:

```ini
WEB.API_BASE_URL=https://api.example.com
WEB.SITE_NAME=My App
SECRET_KEY=...
```

```ts
import { webEnv } from 'lupine.web';

const base = webEnv('API_BASE_URL', '');
const debug = webEnv('DEBUG', false); // the type of the default value
```

## WebConfig: settings without a new release

The server puts the settings into `<script id="web-setting">` of the first page; a shell without SSR gets them from the API that you bind. Therefore it is asynchronous.

```tsx
import { bindWebConfigApi, WebConfig } from 'lupine.web';

bindWebConfigApi('/api/admin/web-config'); // index.tsx

const PosterList = async () => {
  const rows = await WebConfig.get('poster_max_rows', 10);
  return <p>{rows}</p>;
};
```
