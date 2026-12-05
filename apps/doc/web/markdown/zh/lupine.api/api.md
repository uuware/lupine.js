---
title: API 模块
---

# API 模块

每个应用的 `api/src/index.ts` 导出一个 `ApiModule`，服务器按需加载：

```ts
import { ApiHelper, ApiModule, ApiRouter, IApiBase, StaticServer } from 'lupine.api';

class RootApi implements IApiBase {
  private router = new ApiRouter();

  constructor() {
    this.router.get('/api/hello', async (req, res) => {
      ApiHelper.sendJson(req, res, { message: 'Hello' });
      return true;
    });
    // 最后：静态文件，没有时由 SSR 生成页面
    const staticServer = new StaticServer();
    this.router.use('*', staticServer.processRequest.bind(staticServer));
  }
  getRouter() {
    return this.router;
  }
}

export const apiModule = new ApiModule(new RootApi());
```

## 路由

- `get`、`post`、`use`（所有方法）。路径规则和前端的 [PageRouter](../essentials/page-route) 相同：`/:id` 必选，`/?id` 可选。
- 处理函数返回 `true` 表示已经处理，`false` 交给下一个。
- 第二个参数可以是另一个路由器；可以给多个处理函数，依次运行。
- `setFilter` 在路由器的所有路由之前运行，返回 `true` 就停止。
- `ws` 用于 WebSocket，见下文。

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

## 请求

| `req.locals` | |
| --- | --- |
| `query` | `URLSearchParams` |
| `urlParameters` | 路径参数，`get(name, default)` |
| `json()` `text()` `formData()` `body` | 请求内容 |
| `cookies()` `setCookie(name, value, options)` `clearCookie(name)` | cookie |
| `host` `url` `hostPath` | 地址，应用的文件夹 |

## 回答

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

## WebSocket

`ws(path, ...handlers)` 接收这个路径的 WebSocket 请求（upgrade），GET、POST 不会到这里。途中会执行各路由的 filter，可以用 HTTP 回答拒绝（401 等）；`use` 里的函数会跳过。处理函数用 `MiniWebSocket` 的 `accept(req)` 接管连接：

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

连接留在接管它的 worker 进程里，而服务器有好几个 worker。`WsRooms` 把消息发给房间里的所有人，不管在哪个 worker：主进程记着谁在哪个房间，并转发消息。

```ts
import { ApiRouter, ServerRequest, WsRooms } from 'lupine.api';

const chat = new WsRooms('chat', {
  maxPerRoom: 10,
  onMessage: (client, text) => chat.publish(client.room, JSON.stringify({ from: client.info.name, text }), client),
  // 有人进来或离开以后，房间里的人收到的内容
  onMembers: (room, members) => JSON.stringify({ members: members.map((m) => m.info?.name) }),
});
const api = new ApiRouter();
api.ws('/chat/:room', async (req: ServerRequest) => {
  const client = await chat.join(req, req.locals.urlParameters.get('room', ''), { name: req.locals.query.get('name') });
  client?.send('welcome');
  return true;
});
```

- `publish(room, text, except)` 发给房间里的所有人（`except` 除外，一般是发送者），`sendLocal` 只发给本 worker 上的，`members(room)` 取成员。
- 房间满了：close `4013` `'full'`（`WS_ROOM_FULL`）。应用自己的 code 用 4000–4999：Apple 的客户端把 1012 到 3999 都报成 1005。
- 别的网站的页面连不上：`Origin` 必须是本站或 `DOMAINS` 里的域名。原生应用不发 `Origin`。
- 每个应用最多 `WS_MAX_CONNECTIONS`（200）个连接，同一地址最多 `WS_MAX_PER_IP`（20）个（`.env`），超过回答 503。
- 每 30 秒 ping 一次，不回答的客户端会被关掉。消息最大 1 MB。
- API 重新加载时（`npm run dev`）连接以 1012 关闭，客户端重新连接。

`apps/native-demo` 里的多人白板就是这样做的（`api/src/service/board-api.ts`）。

## 所有 worker 共用的值

`apiStorage` 把值放在主进程里，所有 worker 看到的都一样。`setApi` / `setWeb` 是设置，`save()` 后存进 `config.json`。临时值只在内存里，服务器重启就没了：

```ts
import { apiStorage } from 'lupine.api';

apiStorage.setTemp(`code:${phone}`, code, 600); // 10 分钟；缺省一小时
const saved = await apiStorage.getTemp(`code:${phone}`); // undefined：没有，或已过期
apiStorage.setTemp(`code:${phone}`, undefined); // 删除
const strokes = await apiStorage.getTempWithPrefix('board:main:'); // { key: value }，最早写入的在前
```

值是字符串。每个应用最多 `TEMP_MAX_ENTRIES`（10000）条，超过时删掉最早的。过期的每小时清理一次。

## 数据库

SQLite、MySQL、SQL Server、Oracle，由 `.env` 的 `DB_TYPE` 等配置。`$__` 会替换成表前缀。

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

表名在 `insertObject` 等方法里也写 `$__`。永远用参数（`?`），不要把用户输入拼进 SQL。

`insertObject`、`updateObject`、`deleteObject` 的值和 `selectObject` 的条件值只能是字符串、数字、布尔值、`null`、`Date` 或 `Buffer`：数组和对象（请求可能用它们代替文本）会直接报错。代码自己的 SQL 用 `dbExpression('notes + ?', [1])`，列表用 `{ id: dbIn([1, 2, 3]) }`；键名必须是列名。
