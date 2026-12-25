---
title: 路由
---

# 路由

`ApiRouter` 保存路由；一条路由由一个路径和一个或多个处理函数组成。处理函数应答后返回 `true`；返回 `false` 则交给下一个处理函数。

```ts
import { ServerResponse } from 'http';
import { ApiHelper, ApiRouter, IApiBase, ServerRequest, StaticServer } from 'lupine.api';

// /orders 下所有路由之前的检查：返回 401，或者让请求继续
const needUser = async (req: ServerRequest, res: ServerResponse) => {
  const user = await findUser(req.locals.cookies().get('_token', ''));
  if (!user) return ApiHelper.sendJson(req, res, { status: 'error', message: '请先登录。' }, 401);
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
api.use('/orders', needUser, orders); // /api/orders/list、/api/orders/item/7、/api/orders/add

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

然后 `api/src/index.ts` 导出 `new ApiModule(new RootApi())`（[概览](overview)）。

## 路径

| 方法 | 接收 |
| --- | --- |
| `get(path, ...handlers)` | GET |
| `post(path, ...handlers)` | POST |
| `use(path, ...handlers)` | 所有方法 |
| `ws(path, ...handlers)` | 只接收 WebSocket 请求（[实时通信](realtime)） |
| `setFilter(handler)` | 在这个路由器的所有路由之前运行；返回 `true` 则请求到此结束 |

- 路径匹配它自己以及它下面的所有路径：`/orders` 接收 `/orders` 和 `/orders/list`。`*`（或 `/`）接收全部。
- 处理函数也可以是另一个 `ApiRouter`，它拿到路径剩下的部分（`/list`），并且先运行它自己的 filter。
- `/item/:id` 必须有这一段；`/item/:id/?tab` 可以省略 `tab` 以及它后面的所有段。中间的固定段必须相同：`/a/:x/edit/:y`。
- 路由按添加的顺序尝试。请求一旦进入某个子路由器（路径匹配了）而里面没有任何应答，就会得到 404 的 JSON：`{ status: 'error', message: "Can't find any matches for path: ..." }`。
- 处理函数返回 `true`，或者已经结束了响应，都算处理完毕。

## 请求

`req` 是 Node 的 `IncomingMessage`（`req.method`、`req.headers`），另外有 `req.locals`：

| `req.locals` | |
| --- | --- |
| `url`、`urlWithoutQuery` | 地址 |
| `query` | `URLSearchParams` |
| `urlParameters` | 路径里的参数：`get('id', '')` |
| `body` | 请求体，`Buffer`（在处理函数之前读完，最多 5 MB） |
| `json()` | 按 JSON 解析的请求体，不是 JSON 时为 `undefined` |
| `text()` | 文本形式的请求体（Promise） |
| `formData()` | `multipart/form-data`：`{ fields, files }`（Promise） |
| `cookies()` | `get(name, default)` |
| `setCookie(name, value, options)`、`clearCookie(name)` | 响应里的 cookie |
| `host`、`hostPath` | 主机；应用：`appName`、`hosts`、`webPath`、`dataPath`、`apiPath` |
| `uuid` | 请求的 id（也出现在日志行里） |

可以往 `req.locals` 里放自己的值（上例的 `req.locals.user`）。

请检查客户端发来的内容：类型、长度，以及对象不是数组。`json()` 原样返回客户端发来的东西。

### 上传

```ts
import fs from 'fs';
import path from 'path';
import { apiCache, ApiHelper, ApiRouter, isSafeFilename, resolveSafePath } from 'lupine.api';

const files = new ApiRouter();
files.post('/upload', async (req, res) => {
  const form = await req.locals.formData(); // 请求体不是 multipart/form-data 时会抛出错误
  const file = form.files['file'];
  if (!file || !isSafeFilename(file.filename)) return ApiHelper.sendJson(req, res, { status: 'error' }, 400);
  const target = resolveSafePath(path.join(apiCache.getAppData().dataPath, 'uploads'), file.filename);
  if (!target) return ApiHelper.sendJson(req, res, { status: 'error' }, 400);
  await fs.promises.mkdir(path.dirname(target), { recursive: true });
  await fs.promises.writeFile(target, file.data);
  return ApiHelper.sendJson(req, res, { status: 'ok', size: file.data.length, type: file.mimeType });
});
```

- 一个文件是 `{ filename, mimeType, data }`。`formData()` 只接收 10 MB 以内的文件和常见类型（图片、PDF、文本、CSV、JSON、zip、Word、Excel），其他的会报错。
- 其他限制：`parseFormData(req, req.locals.body!, { maxFileSize, allowedMimeTypes, allowAllMimeTypes })`。
- 服务器最多接收 5 MB 的请求体（[服务器](app)），更大的文件要分块上传。

### Cookie

```ts
req.locals.setCookie('_token', token, { expireDays: 90, path: '/', httpOnly: true, secure: isHttpsRequest(req), sameSite: 'lax' });
req.locals.clearCookie('_token');
```

| 选项 | |
| --- | --- |
| `expireDays` | 多少天后过期；负数：删除；不设：浏览器关闭时失效 |
| `path`、`domain` | 在哪些地址发送 |
| `httpOnly` | 页面的脚本读不到 |
| `secure` | 只走 https（`isHttpsRequest(req)` 也认得代理的 `X-Forwarded-Proto`） |
| `sameSite` | `'strict'`、`'lax'`、`'none'`（`'none'` 需要 `secure`） |

## 响应

| | |
| --- | --- |
| `ApiHelper.sendJson(req, res, data, status?, headers?)` | JSON，返回 `true` |
| `ApiHelper.sendHtml(req, res, html, status?, headers?)` | HTML |
| `await ApiHelper.sendFile(req, res, filePath, contentType?)` | 文件：支持范围请求、ETag、304，缓存一天 |
| `await ApiHelper.sendVideo(req, res, filePath)` | 视频，同上 |
| `res.writeHead(...)`、`res.end(...)` | Node 自己的响应方式 |

`setEnableResponseGzip(true)`：对接受 gzip 的客户端压缩超过 512 字节的 JSON 和 HTML（默认关闭）。

某个用户自己的数据不应被缓存：`ApiHelper.sendJson(req, res, data, 200, { 'Cache-Control': 'no-store' })`。

## 错误

处理函数里抛出的错误会被记入日志，并以 500 和 `{ status: 'error', statusCode: 500, message: 'Internal Server Error' }` 应答，不带细节。模板把处理函数包一层，用自己的错误码应答：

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

## 中间件

在 API 里，中间件就是返回 `false` 的处理函数（上例的 `needUser`），或者路由器的 filter。服务器的每个请求都会先经过 lupine.api 的两个中间件：

- **安全响应头**：`X-Frame-Options: SAMEORIGIN`、`Content-Security-Policy: frame-ancestors 'self'`、`Referrer-Policy: strict-origin-when-cross-origin`、`Strict-Transport-Security`、`X-Content-Type-Options: nosniff`、`X-DNS-Prefetch-Control: off`、`X-Download-Options: noopen`、`X-XSS-Protection: 0`；
- **CORS**：来自 `DOMAINS:<app>` 或 `CORS_HOSTS:<app>` 里某个主机的页面可以带 cookie 调用这个应用（回传它的 `Origin` 并加上 `Access-Control-Allow-Credentials`），开发服务器上还包括 `localhost` 和 `127.0.0.1`。一个名字只表示这个主机本身，它的子域名写成 `*.example.com`。`/api/admin/*` 从不对其他网站开放；`DOMAINS:` 里有 `*` 时允许所有来源，但不带 cookie；`OPTIONS` 以 204 应答。

整个服务器的中间件写在 `apps/server/src/index.ts`：

```ts
import { appStart, WebServer } from 'lupine.api/server';

const webServer = new WebServer();
webServer.webListener.addMiddlewareChain(async (req, res, next) => {
  if (req.headers['user-agent']?.includes('BadBot')) {
    res.statusCode = 403;
    res.end();
    return; // 已应答：请求到此结束
  }
  await next();
});
await appStart.start({ /* ……和原来一样 */ }, webServer);
```

## 静态文件和 SSR

`StaticServer.processRequest` 是应用的最后一条路由：

- `/` 和 `/index.html`：在服务器上渲染页面；
- `<app>_web` 里的文件：带缓存头、ETag、`Last-Modified`、范围请求（206）和 304 发送；
- 目录，或者不存在的文件：在服务器上渲染这个地址的页面（[SSR](../lupine.web/ssr)）；
- `<app>_web` 之外的路径（`..`、指向外面的链接）：403。

| 文件 | `Cache-Control: max-age` |
| --- | --- |
| `html`、`htm`、`json` | 0 |
| `js`、`mjs`、`css`、`woff`、`woff2`、`ttf`、`eot` | 一年（打包时会换新文件名） |
| 其他 | 7 天 |

在应用的 API 里修改：

```ts
import { bindSkipSsrPaths, bindStaticServerOptions } from 'lupine.api';

bindStaticServerOptions({ maxAge: { png: 2592000 }, etag: true });
bindSkipSsrPaths(['/assets/', '/favicon.ico']); // 这些地址下缺的文件：404，不渲染页面
```

`bindStaticServerOptions` 的选项：`maxAge`（秒数，或按扩展名设置，`default` 为其余的）、`etag`、`lastModified`、`setHeaders(res, path, stat)`、`serverContentType`（扩展名对应的类型）、`skipSsrPaths`。在自己的处理函数里用 `serveStaticFileStream(req, res, realPath, requestPath)` 可以同样地发送文件。

SSR 时页面用 `props.renderPageFunctions.fetchData('/api/...')` 加载数据：请求在同一个进程内交给 API，带着页面请求的 cookie。

## 响应里的文字

`langHelper.getLang(key, params?)` 按 cookie `lang` 的语言返回文字（某种语言缺这条时用英文）。用 `langHelper.addLang({ langName: 'zh-cn', langs: { 'shop:sold_out': '{name} 已售完。' } })` 添加自己的文字。

另见：[实时通信](realtime)、[数据库](database)、[安全](security)。
