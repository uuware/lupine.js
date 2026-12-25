---
title: 实时通信
---

# 实时通信

WebSocket 也是应用路由器里的路由：`ws(path, ...handlers)` 接收某个路径的升级请求，处理函数用 `MiniWebSocket` 接管这个 socket。

```ts
import { ApiRouter, MiniWebSocket, ServerRequest } from 'lupine.api';

const echo = new MiniWebSocket(
  (text, socket) => echo.sendMessage(socket, `echo: ${text}`),
  (socket, status, code, reason) => console.log('closed', code, reason),
  { pingInterval: 30000, onBinary: (data, socket) => echo.sendBinary(socket, data) }
);

const api = new ApiRouter();
api.ws('/echo', async (req: ServerRequest) => echo.accept(req)); // api 挂在 /api 下时：ws(s)://<host>/api/echo
```

浏览器里：

```ts
const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/echo`);
ws.onmessage = (e) => console.log(e.data);
ws.onopen = () => ws.send('你好');
```

原生应用见 [文件和网络](../native/files-network)。

## 升级请求经过的环节

1. 和其他请求一样，由主机名决定应用。
2. 如果有 `Origin`，它必须是这个主机本身或 `DOMAINS:<app>`、`CORS_HOSTS:<app>` 中的一个，否则 403。没有 `Origin` 的请求（原生应用、程序）可以通过。
3. 一个应用的 socket 数量在所有 worker 之间统一限制：总数 `WS_MAX_CONNECTIONS`（200），来自同一地址的 `WS_MAX_PER_IP`（20，IPv6 地址按 /64 计算），超过返回 503。
4. 应用的路由器：只走 `ws()` 路由，以及 `use()` 的路由器和它们的 filter，所以 filter 可以用 HTTP 应答（401、403）拒绝。`use()` 里排在路由器前面的函数也会执行（`use('/team', needLogin, team)`）；单独一个、或排在最后的函数是给 HTTP 用的，会被跳过。
5. 处理函数接管（`accept(req)`、`rooms.join(...)`）并返回 `true`，或者用 HTTP 应答。没有人接管：404。

管理后台的维护模式同样会拒绝 socket。

## MiniWebSocket

`new MiniWebSocket(onMessage, onClose?, options?)`：一个对象管理多个 socket。

| 选项 | 默认值 | |
| --- | --- | --- |
| `protocols` | | 服务器支持的子协议；选客户端请求的第一个（`protocol(socket)`） |
| `onOpen(socket, req)` | | 新的 socket |
| `onBinary(data, socket)` | | 二进制消息；没有它时收到二进制消息会关闭 socket（1003） |
| `onPong(data, socket)` | | 对 ping 的回应 |
| `maxPayload` | 10 MB | 最大的消息 |
| `pingInterval` | 0（不发） | 每隔多少毫秒发一次 ping；上一次没回应的 socket 被关闭 |
| `maxBuffered` | 16 MB | 慢客户端最多可以积压多少待发数据，超过就断开 |

| 方法 | |
| --- | --- |
| `accept(req)` | 接管请求的 socket；不是 WebSocket 请求时返回 `false` |
| `sendMessage(socket, text)`、`sendBinary(socket, buffer)` | 发给一个 socket |
| `broadcast(text)` | 发给这个对象**在当前 worker 里**的所有 socket |
| `ping(socket)`、`close(socket, code?, reason?)`、`closeAll(code?, reason?)` | |
| `clients` | 当前 worker 里打开的 socket（`Set`） |

## 跨所有 worker 的房间

socket 留在接管它的 worker 里，而服务器每个 CPU 核有一个 worker：`broadcast` 只能发到一个 worker 的 socket。`WsRooms` 能发给房间里的所有人，不管在哪个 worker：

```ts
import { ApiRouter, ServerRequest, WsRooms } from 'lupine.api';

const chat = new WsRooms('chat', {
  maxPerRoom: 20,
  onMessage: (client, text) => {
    if (text.length > 500) return;
    chat.publish(client.room, JSON.stringify({ from: client.info.name, text }), client); // 不发回给发送者
  },
  // 有人进来或离开后：每个成员收到的文字
  onMembers: (room, members) => JSON.stringify({ members: members.map((m) => m.info?.name) }),
});

const api = new ApiRouter();
api.ws('/chat/:room', async (req: ServerRequest) => {
  const room = req.locals.urlParameters.get('room', '');
  if (!/^[\w-]{1,32}$/.test(room)) return false;
  const name = (req.locals.query.get('name') || '游客').slice(0, 20);
  const client = await chat.join(req, room, { name });
  client?.send(JSON.stringify({ welcome: name }));
  return true;
});
```

| 选项 | 默认值 | |
| --- | --- | --- |
| `maxPerRoom` | 10 | 一个房间的成员数，所有 worker 合计 |
| `maxPayload` | 1 MB | 最大的消息 |
| `pingInterval` | 30 秒 | 不回应的客户端被关闭 |
| `protocols` | | 子协议 |
| `onMessage(client, text)` | | 成员发来的消息 |
| `onClose(client, code, reason)` | | 成员离开 |
| `onMembers(room, members)` | | 成员变化后，返回发给成员的文字 |

| 方法 | |
| --- | --- |
| `await join(req, room, info?)` | 把 socket 加入房间；房间已满或不是 WebSocket 请求时返回 `undefined` |
| `publish(room, text, except?)` | 发给房间里所有 worker 上的所有人，`except` 这个客户端（或它的 id）除外 |
| `sendLocal(room, text, except?)` | 只发给当前 worker 上的成员 |
| `await members(room)` | `[{ id, info }]` |
| `closeAll(code?, reason?)` | |

客户端（`WsClient`）有 `id`、`room`、`info`（其他人看到的信息）、`send(text)` 和 `close(code?, reason?)`。

- 房间满了：socket 先被接管，再以 `4013` `'full'` 关闭（`WS_ROOM_FULL`）。自己的关闭码请用 4000–4999：Apple 的网络客户端会把 1012–3999 报告成 1005。
- API 重新加载时（`npm run dev` 里的一次打包、管理后台的“refresh cache”），`WsRooms` 的 socket 会以 1012 `'restart'` 关闭，客户端应该重新连接。

## 实时中心

主进程保存所有房间的状态：谁在哪个房间、在哪个 worker 上，以及每个应用、每个地址有多少个 socket。`publish` 先到主进程，主进程再转给有该房间成员的 worker，各 worker 发给自己的 socket。worker 死掉时，它占的名额会被释放。

所有 worker 都需要的值（白板上的笔画、最近的消息）请用 `apiStorage` 的临时值（[数据库](database)），它们同样保存在主进程里。

`apps/native-demo/api/src/service/board-api.ts` 就是这样做的多人白板。

放在 nginx 后面时，代理必须转发升级请求的头（[部署](deploy)）。

## 推送通知

`lupine.api/push` 向手机发送通知，只用普通 HTTP 和 node 的 crypto（没有 SDK；不 import 它的站点不会打包它）。每个发送器都有 `send(token, message)` → `{ ok, gone?, error? }`；`gone` 表示这个 token 已经不属于该应用（卸载、退出登录），应当丢掉。

```ts
import { apnsSender, fcmSender, harmonyPushSender } from 'lupine.api/push';

const ios = apnsSender({ key: process.env.APNS_KEY!, keyId: 'ABC123DEFG', teamId: 'TEAM123456', topic: 'com.example.app' });
const android = fcmSender({ serviceAccount: process.env.FCM_SERVICE_ACCOUNT! });
const harmony = harmonyPushSender({ serviceAccount: process.env.HARMONY_PUSH_SERVICE_ACCOUNT! });

await ios.send(token, { title: '订单已支付', body: 'A1B2', data: { link: '/o/A1B2' }, badge: 1 });
```

| | 密钥 | |
| --- | --- | --- |
| APNs（iOS） | Apple 开发者账号的 `.p8` 密钥（Keys，Apple Push Notifications service）、它的 Key ID、Team ID、应用的 bundle id（`topic`） | HTTP/2 连到 Apple，保持一个连接；从 Xcode 运行的应用用 `sandbox: true`。 |
| FCM（Android） | Firebase 项目的服务账号 JSON（项目设置 → 服务账号） | FCM HTTP v1；access token 在一小时内复用。 |
| 鸿蒙 Push Kit | AppGallery Connect 的服务账号 JSON（项目设置 → Server SDK / API 密钥，服务账号密钥） | Push Kit v3，每小时用密钥签一个 JWT；消息的 `category`（默认 `MARKETING`，其他类别要先向华为申请），测试消息用 `test: true`。 |

密钥可以直接是文本（JSON、PEM），也可以是文件路径。数据（`data`）随通知一起到达应用：点通知后打开的链接。
