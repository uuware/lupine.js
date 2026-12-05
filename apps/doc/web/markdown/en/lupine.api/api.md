---
title: API module
---

# API module

`api/src/index.ts` of an app exports an `ApiModule`, which the server loads:

```ts
import { ApiHelper, ApiModule, ApiRouter, IApiBase, StaticServer } from 'lupine.api';

class RootApi implements IApiBase {
  private router = new ApiRouter();

  constructor() {
    this.router.get('/api/hello', async (req, res) => {
      ApiHelper.sendJson(req, res, { message: 'Hello' });
      return true;
    });
    // last: static files, otherwise pages by SSR
    const staticServer = new StaticServer();
    this.router.use('*', staticServer.processRequest.bind(staticServer));
  }
  getRouter() {
    return this.router;
  }
}

export const apiModule = new ApiModule(new RootApi());
```

## Routes

- `get`, `post`, and `use` (all methods). Paths are those of [PageRouter](../essentials/page-route): `/:id` is required, `/?id` optional.
- A handler returns `true` if it has dealt with the request; `false`: the next one is asked.
- A handler may also be another router, and there may be several, which run in order.
- `setFilter` runs before all routes of the router and stops there if it returns `true`.
- `ws` is for WebSockets, see below.

```ts
import { ApiHelper, ApiRouter, ServerRequest } from 'lupine.api';
import { ServerResponse } from 'http';

const checkUser = async (req: ServerRequest, res: ServerResponse) => {
  const user = findUser(req.locals.cookies().get('token', ''));
  if (!user) {
    ApiHelper.sendJson(req, res, { status: 'error', message: 'sign in' }, 401);
    return true;
  }
  req.locals['user'] = user;
  return false;
};

const orders = new ApiRouter();
orders.get('/list', async (req, res) => {
  const page = Number(req.locals.query.get('page') || 0);
  ApiHelper.sendJson(req, res, { page, user: req.locals['user'].id });
  return true;
});
orders.get('/item/:id', async (req, res) => {
  ApiHelper.sendJson(req, res, { id: req.locals.urlParameters.get('id', '') });
  return true;
});

const api = new ApiRouter();
api.use('/orders', checkUser, orders); // /orders/list, /orders/item/7
```

## Requests

| `req.locals` | |
| --- | --- |
| `query` | `URLSearchParams` |
| `urlParameters` | parameters of the path, `get(name, default)` |
| `json()` `text()` `formData()` `body` | what was sent |
| `cookies()` `setCookie(name, value, options)` `clearCookie(name)` | cookie |
| `host` `url` `hostPath` | address, folders of the app |

## Answers

```ts
import { ApiHelper, ApiRouter } from 'lupine.api';

const files = new ApiRouter();
files.get('/report', async (req, res) => {
  await ApiHelper.sendFile(req, res, '/data/report.pdf');
  return true;
});
files.get('/page', async (req, res) => {
  ApiHelper.sendHtml(req, res, '<h1>Hello</h1>');
  return true;
});
```

## WebSockets

`ws(path, ...handlers)` takes the WebSocket requests (upgrade) of the path; GET and POST never come there. On the way the filters of the routers run, so they can refuse one with an HTTP answer (401 ...); the functions of `use` are left out. A handler takes the socket with `accept(req)` of a `MiniWebSocket`:

```ts
import { ApiRouter, MiniWebSocket, ServerRequest } from 'lupine.api';

const echo = new MiniWebSocket(
  (text, socket) => echo.sendMessage(socket, text),
  (socket, status, code, reason) => {},
  { protocols: ['echo'], onBinary: (data, socket) => echo.sendBinary(socket, data), pingInterval: 30000 }
);
const api = new ApiRouter();
api.ws('/echo', async (req: ServerRequest) => echo.accept(req)); // ws://host/api/echo
```

A socket stays in the worker process that took it, and the server has several. `WsRooms` sends to everyone in a room on every worker: the primary process keeps who is in which room and passes the messages on.

```ts
import { ApiRouter, ServerRequest, WsRooms } from 'lupine.api';

const chat = new WsRooms('chat', {
  maxPerRoom: 10,
  onMessage: (client, text) => chat.publish(client.room, JSON.stringify({ from: client.info.name, text }), client),
  // after someone came or left: what the members of the room get
  onMembers: (room, members) => JSON.stringify({ members: members.map((m) => m.info?.name) }),
});
const api = new ApiRouter();
api.ws('/chat/:room', async (req: ServerRequest) => {
  const client = await chat.join(req, req.locals.urlParameters.get('room', ''), { name: req.locals.query.get('name') });
  client?.send('welcome');
  return true;
});
```

- `publish(room, text, except)` to everyone in the room (but `except`, the sender), `sendLocal` only on this worker, `members(room)`.
- A full room: close `4013` `'full'` (`WS_ROOM_FULL`). Codes of the app are 4000–4999: Apple's client reports the codes from 1012 to 3999 as 1005.
- A page of another site can't connect: the `Origin` must be the host itself or one of `DOMAINS`. Native apps send none.
- At most `WS_MAX_CONNECTIONS` (200) sockets per app and `WS_MAX_PER_IP` (20) from one address (`.env`); then 503.
- A ping every 30 seconds; a client that doesn't answer is closed. Messages up to 1 MB.
- When the API is loaded again (`npm run dev`), the sockets are closed with 1012, and the clients connect again.

`apps/native-demo` has a whiteboard for several people made like this (`api/src/service/board-api.ts`).

## Values for all workers

`apiStorage` keeps values in the primary process, so every worker sees the same. `setApi` / `setWeb` are settings, saved to `config.json` with `save()`. Temporary values are only in memory and gone when the server restarts:

```ts
import { apiStorage } from 'lupine.api';

apiStorage.setTemp(`code:${phone}`, code, 600); // 10 minutes; the default is an hour
const saved = await apiStorage.getTemp(`code:${phone}`); // undefined: none, or expired
apiStorage.setTemp(`code:${phone}`, undefined); // removed
const strokes = await apiStorage.getTempWithPrefix('board:main:'); // { key: value }, the oldest first
```

Values are strings. An app has at most `TEMP_MAX_ENTRIES` (10000); then the oldest go. Expired ones are removed every hour.

## Databases

SQLite, MySQL, SQL Server and Oracle, set by `DB_TYPE` and others in `.env`. `$__` becomes the prefix of the tables.

```ts
import { apiCache, ApiHelper, ApiRouter, dbExpression } from 'lupine.api';

const notes = new ApiRouter();
notes.get('/list', async (req, res) => {
  const db = apiCache.getDb();
  const rows = await db.select('SELECT id, title FROM $__note WHERE title LIKE ? ORDER BY id DESC', ['%a%']);
  ApiHelper.sendJson(req, res, rows);
  return true;
});
notes.post('/add', async (req, res) => {
  const { title } = req.locals.json() as { title: string };
  const db = apiCache.getDb();
  await db.transaction(async (trx) => {
    await trx.insertObject('$__note', { title });
    await trx.updateObject('$__counter', { notes: dbExpression('notes + 1') }, { id: 1 });
  });
  ApiHelper.sendJson(req, res, { status: 'ok' });
  return true;
});
```

Table names have `$__` in `insertObject` and the like, too. Always use parameters (`?`), never put what users have typed into the SQL.

The values of `insertObject`, `updateObject`, `deleteObject` and the where objects of `selectObject` must be strings, numbers, booleans, `null`, `Date` or `Buffer`: an array or an object (what a request can send instead of a text) is refused with an error. SQL of your code goes in with `dbExpression('notes + ?', [1])`, a list with `{ id: dbIn([1, 2, 3]) }`; the keys must be column names.
