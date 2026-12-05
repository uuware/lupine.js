---
title: Realtime
---

# Realtime

WebSockets are routes of the app's router: `ws(path, ...handlers)` takes the upgrade requests of a path, and a handler accepts the socket with a `MiniWebSocket`.

```ts
import { ApiRouter, MiniWebSocket, ServerRequest } from 'lupine.api';

const echo = new MiniWebSocket(
  (text, socket) => echo.sendMessage(socket, `echo: ${text}`),
  (socket, status, code, reason) => console.log('closed', code, reason),
  { pingInterval: 30000, onBinary: (data, socket) => echo.sendBinary(socket, data) }
);

const api = new ApiRouter();
api.ws('/echo', async (req: ServerRequest) => echo.accept(req)); // ws(s)://<host>/api/echo when api is mounted at /api
```

In the browser:

```ts
const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/echo`);
ws.onmessage = (e) => console.log(e.data);
ws.onopen = () => ws.send('hello');
```

Native apps: [Files and network](../native/files-network).

## The way of an upgrade request

1. The host selects the app, as for other requests.
2. An `Origin` must be the host itself or one of `DOMAINS:<app>`, otherwise 403. Requests without `Origin` (native apps, programs) pass.
3. The sockets of an app are limited over all workers: `WS_MAX_CONNECTIONS` (200) in all, `WS_MAX_PER_IP` (20) from one address (an IPv6 address counts by its /64), otherwise 503.
4. The router of the app: only `ws()` routes, and the routers of `use()` with their filters, so a filter can refuse with an HTTP answer (401, 403). The functions of `use()` are for HTTP and are skipped.
5. A handler accepts (`accept(req)`, `rooms.join(...)`) and returns `true`, or answers with HTTP. Nobody accepts: 404.

The maintenance mode of the admin console refuses sockets too.

## MiniWebSocket

`new MiniWebSocket(onMessage, onClose?, options?)`: one object for many sockets.

| Option | Default | |
| --- | --- | --- |
| `protocols` | | subprotocols the server speaks; the first one the client asks for is chosen (`protocol(socket)`) |
| `onOpen(socket, req)` | | a new socket |
| `onBinary(data, socket)` | | binary messages; without it a binary message closes the socket (1003) |
| `onPong(data, socket)` | | the answer to a ping |
| `maxPayload` | 10 MB | the largest message |
| `pingInterval` | 0 (none) | a ping every so many ms; a socket that didn't answer the last one is closed |
| `maxBuffered` | 16 MB | what may wait for a slow client before it is dropped |

| Method | |
| --- | --- |
| `accept(req)` | takes the socket of the request; `false` when it isn't a WebSocket request |
| `sendMessage(socket, text)`, `sendBinary(socket, buffer)` | to one socket |
| `broadcast(text)` | to all sockets of this object **in this worker** |
| `ping(socket)`, `close(socket, code?, reason?)`, `closeAll(code?, reason?)` | |
| `clients` | the open sockets (a `Set`) of this worker |

## Rooms over all workers

A socket stays in the worker that accepted it, and the server has one worker per CPU core: `broadcast` reaches only the sockets of one worker. `WsRooms` sends to everyone in a room, on every worker:

```ts
import { ApiRouter, ServerRequest, WsRooms } from 'lupine.api';

const chat = new WsRooms('chat', {
  maxPerRoom: 20,
  onMessage: (client, text) => {
    if (text.length > 500) return;
    chat.publish(client.room, JSON.stringify({ from: client.info.name, text }), client); // not back to the sender
  },
  // after someone came or left: the text every member gets
  onMembers: (room, members) => JSON.stringify({ members: members.map((m) => m.info?.name) }),
});

const api = new ApiRouter();
api.ws('/chat/:room', async (req: ServerRequest) => {
  const room = req.locals.urlParameters.get('room', '');
  if (!/^[\w-]{1,32}$/.test(room)) return false;
  const name = (req.locals.query.get('name') || 'Guest').slice(0, 20);
  const client = await chat.join(req, room, { name });
  client?.send(JSON.stringify({ welcome: name }));
  return true;
});
```

| Option | Default | |
| --- | --- | --- |
| `maxPerRoom` | 10 | members of one room, all workers together |
| `maxPayload` | 1 MB | the largest message |
| `pingInterval` | 30 s | a client that doesn't answer is closed |
| `protocols` | | subprotocols |
| `onMessage(client, text)` | | a message of a member |
| `onClose(client, code, reason)` | | a member left |
| `onMembers(room, members)` | | returns the text for the members after a change |

| Method | |
| --- | --- |
| `await join(req, room, info?)` | the socket into the room; `undefined` when the room is full or it isn't a WebSocket request |
| `publish(room, text, except?)` | to everyone in the room on every worker, except one client (or its id) |
| `sendLocal(room, text, except?)` | only to the members on this worker |
| `await members(room)` | `[{ id, info }]` |
| `closeAll(code?, reason?)` | |

A client (`WsClient`) has `id`, `room`, `info` (what the others see), `send(text)` and `close(code?, reason?)`.

- A full room: the socket is accepted and closed with `4013` `'full'` (`WS_ROOM_FULL`). Use 4000–4999 for close codes of your own: Apple's network client reports 1012–3999 as 1005.
- When the API is loaded again (a build in `npm run dev`, "refresh cache" in the admin console), the sockets of `WsRooms` are closed with 1012 `'restart'`; clients should connect again.

## The realtime hub

The primary process keeps the state of all rooms: who is in which room, on which worker, and how many sockets each app and each address has. `publish` goes to the primary, which passes it to the workers that have members of the room; each worker sends it to its own sockets. When a worker dies, its places are freed.

For values that all workers need (the strokes of a whiteboard, the last messages), use the temporary values of `apiStorage` ([Database](database)): they are kept in the primary process too.

`apps/native-demo/api/src/service/board-api.ts` is a whiteboard for several people made like this.

Behind nginx, the proxy must pass the upgrade headers ([Deploy](deploy)).
