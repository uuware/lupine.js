# Back end (lupine.api)

A Node.js server for several apps: the domain chooses the app with its API module, web files and data. It also renders the web pages (SSR) and has an admin console. Documentation: https://uuware.github.io/lupine.js/en/lupine.api/index and https://uuware.github.io/lupine.js/en/essentials/ssr.

## A project

```text
.env, .env.development, .env.production   APPS, DOMAINS:<app>, ports, DB_TYPE, WEB.* for the front end
apps/server/                               starts the server (from the template, usually unchanged)
apps/my-app/lupine.json                    webEntryPoints, apiEntryPoint, copyFiles
apps/my-app/web/src/index.tsx              front end (lupine.web)
apps/my-app/api/src/index.ts               export const apiModule = new ApiModule(new RootApi())
```

```bash
npm run dev     # lupine-build --dev=1, then the server: http://localhost:11080, rebuilds on change
npm run build   # production build into dist/server_root: <app>_web, <app>_api, <app>_data (data isn't touched)
npm run release # lupine-build ... --release=dist/release/<name>: a folder for the server (dist/server_root, .env files,
                # certificates, package.json); what is there already is kept; --set=KEY=VALUE changes its .env
```

To a running server (its Release page endpoints; it only sends, the server is restarted by hand on its Release page):
`lupine-build --env=.env.production --deploy=https://<domain of the app> --app=<app> [--parts=web,api,server,env]`, or one
file: `--put=<file> --to=web:/path` (web, data, log; `--overwrite`). The key: `RELEASE_TOKEN` or `--token-file=` (a token of
its Tokens page, or `<DEV_ADMIN_USER>:<password>`), never on the command line.

A new app: `npx create-lupine --add-app <name>` (from a template, with scripts `<name>:run-mac` ...), then its name in `APPS`
and a `DOMAINS:<name>=...` line of `.env` (by hand).

## The API module

```ts
import { ApiHelper, ApiModule, ApiRouter, IApiBase, StaticServer } from 'lupine.api';

class RootApi implements IApiBase {
  private router = new ApiRouter();
  constructor() {
    this.router.use('/api', new Api().getRouter());
    // last: static files, otherwise the page is rendered by SSR
    const staticServer = new StaticServer();
    this.router.use('*', staticServer.processRequest.bind(staticServer));
  }
  getRouter() {
    return this.router;
  }
}
export const apiModule = new ApiModule(new RootApi());
```

- `router.get`, `router.post`, `router.use` (all methods); paths like the page router: `/:id` required, `/?id` optional.
- A handler returns `true` when it has answered; `false` asks the next one. A handler may be another router; several handlers run in order (`use('/orders', checkUser, orders)`), so a check can stop the request.
- `setFilter(fn)` runs before all routes of a router.

## Requests and answers

| | |
| --- | --- |
| `req.locals.json()` `text()` `formData()` | the body |
| `req.locals.query` | `URLSearchParams` |
| `req.locals.urlParameters.get('id', '')` | parameters of the path |
| `req.locals.cookies().get(name, '')`, `setCookie`, `clearCookie` | cookies |
| `ApiHelper.sendJson(req, res, data, status?)` | JSON; also `sendHtml`, `sendFile` |

Answers of the templates are `{ status: 'ok' | 'error', message, ... }`; texts for users come from `langHelper.getLang('shared:...')`.

## Rules for handlers

- **What changes data is POST** and checks the user on the server first (in the templates `getUserFromCookie(req, res, ...)`, and its role for admin functions). Checks in the front end only decide what is shown.
- Check what was sent: types, lengths, and that an object isn't an array; skip keys like `__proto__` before copying keys into an object.
- SQL only with parameters (`?`), never with typed text in the string.
- File names from users: `isSafeFilename`, `resolveSafePath` (files stay inside the app's data folder). URLs the server fetches for users: `validateTargetUrl`.
- No secrets in the front end: only `.env` variables that start with `WEB.` reach it.

## Databases

SQLite, MySQL, SQL Server and Oracle, chosen by `DB_TYPE` (also per app: `DB_TYPE:<app>`). `$__` becomes the table prefix.

```ts
import { apiCache, ApiHelper, ApiRouter } from 'lupine.api';

const notes = new ApiRouter();
notes.get('/list', async (req, res) => {
  const rows = await apiCache.getDb().select('SELECT id, title FROM $__note WHERE title LIKE ? ORDER BY id DESC', ['%a%']);
  ApiHelper.sendJson(req, res, rows);
  return true;
});
notes.post('/add', async (req, res) => {
  const { title } = req.locals.json() as { title: string };
  await apiCache.getDb().transaction(async (trx) => {
    await trx.insertObject('$__note', { title });
  });
  ApiHelper.sendJson(req, res, { status: 'ok' });
  return true;
});
```

New tables go into the install scripts of the app (`api/resources/install.sqlite.sql`, `install.mysql.sql`, ...).

## SSR and settings

- Every URL that no API and no file answers is rendered by the front end's `PageRouter` on the server (references/navigation-and-routing.md). Async page components load their data with `props.renderPageFunctions.fetchData(url)`, which on the server calls the API inside the process with the request's cookies.
- `apiStorage.setWeb(key, value)` + `apiStorage.save()` store settings that the front end reads with `WebConfig.get(key, default)`, without a new release.
- `apiStorage.setTemp(key, value, ttlSeconds = 3600)` / `getTemp(key)` (undefined when none or expired) / `getTempWithPrefix(prefix)`: strings for all workers, in memory of the primary process, never saved; at most `TEMP_MAX_ENTRIES` (10000) per app, the oldest go.

## WebSockets

- `router.ws(path, ...handlers)` gets only upgrade requests; filters run on the way (refuse with an HTTP answer), functions of `use` don't. A handler takes the socket: `new MiniWebSocket(onText, onClose, { protocols, onBinary, pingInterval }).accept(req)`.
- A socket stays in its worker. For several people use `WsRooms` (the primary relays): `new WsRooms('name', { maxPerRoom, onMessage(client, text), onMembers(room, members) => text })`, `await rooms.join(req, room, info)`, `rooms.publish(room, text, exceptClient)`. A full room closes with 4013 'full'; app close codes are 4000-4999 (Apple's client turns 1012-3999 into 1005).
- Limits: `WS_MAX_CONNECTIONS` (200 per app), `WS_MAX_PER_IP` (20); a foreign `Origin` is refused (none is allowed: native apps). Example: `apps/native-demo/api/src/service/board-api.ts`.

## Helpers

`lupine.api` passes on the helpers of `lupine.core` (`Logger`, dates, `formatBytes`, `SimpleStorage`, ...). Others: `langHelper`, `apiCache`, `apiStorage`, `ApiHelper`, `CryptoUtils`, `resolveSafePath`, `isSafeFilename`, `isSafeSqlIdentifier`, `validateTargetUrl` (no requests to private addresses), CSV and form data parsers; look in `packages/lupine.api/src` before writing one of your own.
