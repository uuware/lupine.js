---
title: Overview
---

# lupine.api

A back end for Node.js (20 or later). One server runs several apps: the domain of a request selects the app, and each app has its own API, web files, data folder and database. Pages of [lupine.web](../lupine.web/overview) are rendered on the server ([SSR](../lupine.web/ssr)).

The API of an app is `api/src/index.ts`, which exports an `ApiModule`:

```ts
import { ApiHelper, ApiModule, ApiRouter, IApiBase, StaticServer } from 'lupine.api';

class RootApi implements IApiBase {
  private router = new ApiRouter();

  constructor() {
    this.router.get('/api/hello', async (req, res) => {
      const name = req.locals.query.get('name') || 'world';
      return ApiHelper.sendJson(req, res, { status: 'ok', message: `Hello, ${name}` });
    });
    // last: a file of the web folder, otherwise the page rendered on the server
    const staticServer = new StaticServer();
    this.router.use('*', staticServer.processRequest.bind(staticServer));
  }

  getRouter() {
    return this.router;
  }
}

export const apiModule = new ApiModule(new RootApi());
```

`lupine.json` of the app names it (`"apiEntryPoint": "api/src/index.ts"`). An app without `apiEntryPoint` gets an API that only serves its files and renders its pages.

## One server, several apps

`.env` lists the apps and their domains:

```text
APPS=shop,blog
DOMAINS:shop=shop.example.com,127.0.0.1
DOMAINS:blog=blog.example.com
```

For every request the server looks at the `Host` header (without the port, in lower case):

1. an app that lists the host exactly;
2. an app that lists a parent domain: `www.shop.example.com` goes to the app of `shop.example.com`;
3. the first app whose `DOMAINS:` line is empty or `*`.

No app found: 404. The names in `APPS` are the folders in `apps/`.

## The way of a request

```text
request
  limits        too many requests: 503; a body over 5 MB: 403
  middlewares   security headers, CORS (OPTIONS is answered here)
  /debug        the dev endpoints (only with DEV_TOKEN, see below)
  the app of the host: its ApiModule
    maintenance   503 while the maintenance mode of the admin console is on
    ApiRouter     the routes in order; a handler that returns true has answered
    StaticServer  a file of <app>_web, otherwise SSR of the page
  nothing answered: 404 (JSON)
```

The details are in [Routes](routes).

## Processes

```text
server-loader.js       starts the server, restarts it when asked (admin console) or after a crash,
                       stops it on SIGINT / SIGTERM
  index.js (primary)   keeps what all workers share: settings (config.json), temporary values,
                       WebSocket rooms, failed logins; writes the log files
    worker 1 .. N      HTTP and HTTPS, the API bundles of the apps, SSR
```

- N is the number of CPU cores, 1 when `NODE_ENV=development`. A worker that dies is replaced.
- The server and the APIs are separate bundles: `dist/server_root/server/index.js` (from `apps/server`, built with `lupine.api/server`) and one `index.js` per app in `<app>_api` (built with `lupine.api`). A new API bundle is loaded without a restart: by `npm run dev` after a change, or by "refresh cache" on the Release page of the admin console. A new server bundle needs a restart.
- Run the server through the loader (`npm run start-production`). Without it the server can't restart itself.

### The dev token

`DEV_TOKEN` in `.env` is a random string (create-lupine fills one in). The server keeps only its SHA-256. `lupine-build --dev=1` sends it to the running server to reload the APIs and the pages after a build (`/debug/refresh`) and to stop it (`/debug/shutdown`).

- No `DEV_TOKEN`: the `/debug` endpoints are off.
- In development (`NODE_ENV=development`) they take requests from this computer only; `DEV_ALLOW_REMOTE_DEBUG=true` allows others.
- In production they are refused, except `/debug/restart` with `DEV_ALLOW_DEBUG_RESTART=true`.

## Imports

| Import | For |
| --- | --- |
| `lupine.api` | the API of an app: `ApiModule`, `ApiRouter`, `ApiHelper`, `StaticServer`, `MiniWebSocket`, `WsRooms`, `apiCache`, `apiStorage`, `CryptoUtils`, `Logger`, `AdminApi` ... |
| `lupine.api/server` | the server entry (`apps/server/src/index.ts`): `appStart`, `loadEnv`, `getAppDbConfig` ... |
| `lupine.api/server-loader` | the loader (`apps/server/src/server-loader.ts`) |
| `lupine.api/admin` | the pages of the admin console, in a web entry of the app |
| `lupine-build` (bin) | dev server, build, `--release`, `--deploy` ([Deploy](deploy)) |

See also: [The server](app), [Routes](routes), [SSR](../lupine.web/ssr).
