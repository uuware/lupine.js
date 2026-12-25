---
title: Routes
---

# Routes

An `ApiRouter` holds routes; a route is a path and one or more handlers. A handler answers and returns `true`, or returns `false` and the next one is asked.

```ts
import { ServerResponse } from 'http';
import { ApiHelper, ApiRouter, IApiBase, ServerRequest, StaticServer } from 'lupine.api';

// a check before the routes of /orders: answers 401, or lets the request go on
const needUser = async (req: ServerRequest, res: ServerResponse) => {
  const user = await findUser(req.locals.cookies().get('_token', ''));
  if (!user) return ApiHelper.sendJson(req, res, { status: 'error', message: 'Not signed in.' }, 401);
  req.locals.user = user;
  return false;
};

const orders = new ApiRouter();
orders.get('/list', async (req, res) => {
  const page = Number(req.locals.query.get('page') || 0);
  return ApiHelper.sendJson(req, res, { status: 'ok', page, user: req.locals.user.id });
});
orders.get('/item/:id', async (req, res) => {
  return ApiHelper.sendJson(req, res, { status: 'ok', id: req.locals.urlParameters.get('id', '') });
});
orders.post('/add', async (req, res) => {
  const data = req.locals.json();
  if (!data || typeof data !== 'object' || Array.isArray(data)) return ApiHelper.sendJson(req, res, { status: 'error' }, 400);
  return ApiHelper.sendJson(req, res, { status: 'ok' });
});

const api = new ApiRouter();
api.use('/orders', needUser, orders); // /api/orders/list, /api/orders/item/7, /api/orders/add

export class RootApi implements IApiBase {
  private router = new ApiRouter();
  constructor() {
    this.router.use('/api', api);
    const staticServer = new StaticServer();
    this.router.use('*', staticServer.processRequest.bind(staticServer));
  }
  getRouter() {
    return this.router;
  }
}
```

`api/src/index.ts` then exports `new ApiModule(new RootApi())` ([Overview](overview)).

## Paths

| Method | Takes |
| --- | --- |
| `get(path, ...handlers)` | GET |
| `post(path, ...handlers)` | POST |
| `use(path, ...handlers)` | every method |
| `ws(path, ...handlers)` | WebSocket requests only ([Realtime](realtime)) |
| `setFilter(handler)` | runs before all routes of the router; `true` ends the request |

- A path matches itself and everything below it: `/orders` takes `/orders` and `/orders/list`. `*` (or `/`) takes all.
- A handler may be another `ApiRouter`; it gets the rest of the path (`/list`). Its filter runs first.
- `/item/:id` needs the part, `/item/:id/?tab` may leave out `tab` and all parts after it. Fixed parts between them must be equal: `/a/:x/edit/:y`.
- The routes are tried in the order they were added. Once a request is inside a sub-router (its path matched) and nothing there answers, it gets a 404 JSON answer: `{ status: 'error', message: "Can't find any matches for path: ..." }`.
- A handler counts as done when it returns `true` or has ended the answer.

## The request

`req` is Node's `IncomingMessage` (`req.method`, `req.headers`) with `req.locals`:

| `req.locals` | |
| --- | --- |
| `url`, `urlWithoutQuery` | the address |
| `query` | `URLSearchParams` |
| `urlParameters` | the parts of the path: `get('id', '')` |
| `body` | the body as a `Buffer` (read before the handlers, at most 5 MB) |
| `json()` | the body parsed as JSON, `undefined` when it isn't JSON |
| `text()` | the body as text (a Promise) |
| `formData()` | `multipart/form-data`: `{ fields, files }` (a Promise) |
| `cookies()` | `get(name, default)` |
| `setCookie(name, value, options)`, `clearCookie(name)` | cookies of the answer |
| `host`, `hostPath` | the host; the app: `appName`, `hosts`, `webPath`, `dataPath`, `apiPath` |
| `uuid` | an id of the request (also in the log lines) |

You may add your own values to `req.locals` (`req.locals.user` above).

Check what was sent: types, lengths, and that an object is not an array. `json()` returns whatever the client sent.

### Uploads

```ts
import fs from 'fs';
import path from 'path';
import { apiCache, ApiHelper, ApiRouter, isSafeFilename, resolveSafePath } from 'lupine.api';

const files = new ApiRouter();
files.post('/upload', async (req, res) => {
  const form = await req.locals.formData(); // throws when the body isn't multipart/form-data
  const file = form.files['file'];
  if (!file || !isSafeFilename(file.filename)) return ApiHelper.sendJson(req, res, { status: 'error' }, 400);
  const target = resolveSafePath(path.join(apiCache.getAppData().dataPath, 'uploads'), file.filename);
  if (!target) return ApiHelper.sendJson(req, res, { status: 'error' }, 400);
  await fs.promises.mkdir(path.dirname(target), { recursive: true });
  await fs.promises.writeFile(target, file.data);
  return ApiHelper.sendJson(req, res, { status: 'ok', size: file.data.length, type: file.mimeType });
});
```

- A file is `{ filename, mimeType, data }`. `formData()` takes files up to 10 MB and only common types (images, PDF, text, CSV, JSON, zip, Word, Excel); others are an error.
- Other limits: `parseFormData(req, req.locals.body!, { maxFileSize, allowedMimeTypes, allowAllMimeTypes })`.
- The server takes bodies up to 5 MB ([The server](app)); larger files go in parts.

### Cookies

```ts
req.locals.setCookie('_token', token, { expireDays: 90, path: '/', httpOnly: true, secure: isHttpsRequest(req), sameSite: 'lax' });
req.locals.clearCookie('_token');
```

| Option | |
| --- | --- |
| `expireDays` | days until it expires; negative: delete it; without: until the browser closes |
| `path`, `domain` | where it is sent |
| `httpOnly` | scripts of the page can't read it |
| `secure` | https only (`isHttpsRequest(req)` also knows `X-Forwarded-Proto` of a proxy) |
| `sameSite` | `'strict'`, `'lax'`, `'none'` (`'none'` needs `secure`) |

## The answer

| | |
| --- | --- |
| `ApiHelper.sendJson(req, res, data, status?, headers?)` | JSON, returns `true` |
| `ApiHelper.sendHtml(req, res, html, status?, headers?)` | HTML |
| `await ApiHelper.sendFile(req, res, filePath, contentType?)` | a file: ranges, ETag, 304, cached for a day |
| `await ApiHelper.sendVideo(req, res, filePath)` | the same for videos |
| `res.writeHead(...)`, `res.end(...)` | Node's own answer |

`setEnableResponseGzip(true)` gzips JSON and HTML over 512 bytes for clients that accept it (off by default).

Answers of one user should not be cached: `ApiHelper.sendJson(req, res, data, 200, { 'Cache-Control': 'no-store' })`.

## Errors

An error thrown in a handler is logged and answered with 500 and `{ status: 'error', statusCode: 500, message: 'Internal Server Error' }`, without its details. The templates wrap their handlers to answer with their own codes:

```ts
const route =
  (handler: (req: ServerRequest, res: ServerResponse) => Promise<boolean>) =>
  async (req: ServerRequest, res: ServerResponse) => {
    try {
      return await handler(req, res);
    } catch (e: any) {
      logger.error(`${req.method} ${req.locals.urlWithoutQuery}: ${e.message}`);
      if (!res.headersSent) ApiHelper.sendJson(req, res, { status: 'error', code: 'server_error' }, 500);
      return true;
    }
  };

api.post('/notes/add', route(addNote));
```

## Middlewares

In an API, a middleware is a handler that returns `false` (`needUser` above) or the filter of a router. Every request of the server first goes through two middlewares of lupine.api:

- **security headers**: `X-Frame-Options: SAMEORIGIN`, `Content-Security-Policy: frame-ancestors 'self'`, `Referrer-Policy: strict-origin-when-cross-origin`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-DNS-Prefetch-Control: off`, `X-Download-Options: noopen`, `X-XSS-Protection: 0`;
- **CORS**: a page of a host in `DOMAINS:<app>` or `CORS_HOSTS:<app>` may call this app with cookies (its `Origin` is sent back with `Access-Control-Allow-Credentials`), on a dev server also `localhost` and `127.0.0.1`. A name is that host only; its subdomains are `*.example.com`. `/api/admin/*` is never open to another site; a `*` in `DOMAINS:` allows every origin without cookies; `OPTIONS` is answered with 204.

A middleware for the whole server goes into `apps/server/src/index.ts`:

```ts
import { appStart, WebServer } from 'lupine.api/server';

const webServer = new WebServer();
webServer.webListener.addMiddlewareChain(async (req, res, next) => {
  if (req.headers['user-agent']?.includes('BadBot')) {
    res.statusCode = 403;
    res.end();
    return; // answered: the request ends here
  }
  await next();
});
await appStart.start({ /* ... as before */ }, webServer);
```

## Static files and SSR

`StaticServer.processRequest` is the last route of an app:

- `/` and `/index.html`: the page, rendered on the server;
- a file of `<app>_web`: sent with cache headers, ETag, `Last-Modified`, ranges (206) and 304;
- a folder, or a file that doesn't exist: the page of that address, rendered on the server ([SSR](../lupine.web/ssr));
- a path outside of `<app>_web` (`..`, a link that points out): 403.

| Files | `Cache-Control: max-age` |
| --- | --- |
| `html`, `htm`, `json` | 0 |
| `js`, `mjs`, `css`, `woff`, `woff2`, `ttf`, `eot` | one year (the build gives them new names) |
| others | 7 days |

Change it in the API of the app:

```ts
import { bindSkipSsrPaths, bindStaticServerOptions } from 'lupine.api';

bindStaticServerOptions({ maxAge: { png: 2592000 }, etag: true });
bindSkipSsrPaths(['/assets/', '/favicon.ico']); // missing files there: 404, never a page
```

Options of `bindStaticServerOptions`: `maxAge` (seconds, or per extension with `default`), `etag`, `lastModified`, `setHeaders(res, path, stat)`, `serverContentType` (extension to content type), `skipSsrPaths`. `serveStaticFileStream(req, res, realPath, requestPath)` sends a file the same way from your own handler.

During SSR a page loads its data with `props.renderPageFunctions.fetchData('/api/...')`: the request goes to the API inside the same process, with the cookies of the page's request.

## Texts in answers

`langHelper.getLang(key, params?)` returns the text in the language of the cookie `lang` (English when a language lacks it). Add your own texts with `langHelper.addLang({ langName: 'en', langs: { 'shop:sold_out': '{name} is sold out.' } })`.

See also: [Realtime](realtime), [Database](database), [Security](security).
