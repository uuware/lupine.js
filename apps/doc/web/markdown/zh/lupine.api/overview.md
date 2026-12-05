---
title: 概览
---

# lupine.api

运行在 Node.js（20 或更高版本）上的后端。一个服务器运行多个应用：请求的域名决定由哪个应用处理，每个应用有自己的 API、网页文件、数据目录和数据库。[lupine.web](../lupine.web/overview) 的页面在服务器上渲染（[SSR](../lupine.web/ssr)）。

应用的 API 写在 `api/src/index.ts`，它导出一个 `ApiModule`：

```ts
import { ApiHelper, ApiModule, ApiRouter, IApiBase, StaticServer } from 'lupine.api';

class RootApi implements IApiBase {
  private router = new ApiRouter();

  constructor() {
    this.router.get('/api/hello', async (req, res) => {
      const name = req.locals.query.get('name') || '世界';
      return ApiHelper.sendJson(req, res, { status: 'ok', message: `你好，${name}` });
    });
    // 最后：网页目录里的文件，没有的话就在服务器上渲染页面
    const staticServer = new StaticServer();
    this.router.use('*', staticServer.processRequest.bind(staticServer));
  }

  getRouter() {
    return this.router;
  }
}

export const apiModule = new ApiModule(new RootApi());
```

应用的 `lupine.json` 用 `"apiEntryPoint": "api/src/index.ts"` 指定它。没有 `apiEntryPoint` 的应用会得到一个默认的 API：只提供文件和渲染页面。

## 一个服务器，多个应用

`.env` 列出应用和它们的域名：

```text
APPS=shop,blog
DOMAINS:shop=shop.example.com,127.0.0.1
DOMAINS:blog=blog.example.com
```

每个请求按 `Host` 头（去掉端口，小写）查找应用：

1. 精确列出这个主机名的应用；
2. 列出了上级域名的应用：`www.shop.example.com` 交给 `shop.example.com` 的应用；
3. 第一个 `DOMAINS:` 为空或为 `*` 的应用。

都没有：404。`APPS` 里的名字就是 `apps/` 下的目录名。

## 一个请求经过的环节

```text
请求
  限制          同时请求太多：503；请求体超过 5 MB：403
  中间件        安全响应头、CORS（OPTIONS 在这里直接应答）
  /debug        开发用的接口（需要 DEV_TOKEN，见下文）
  该主机对应应用的 ApiModule
    维护模式      管理后台打开维护模式时返回 503
    ApiRouter     按顺序尝试路由；返回 true 的处理函数表示已经应答
    StaticServer  <app>_web 里的文件，否则用 SSR 渲染页面
  没有任何应答：404（JSON）
```

细节见 [路由](routes)。

## 进程

```text
server-loader.js       启动服务器；管理后台要求时或崩溃后重启它；
                       收到 SIGINT / SIGTERM 时停止它
  index.js（主进程）    保存所有 worker 共享的东西：设置（config.json）、临时值、
                       WebSocket 房间、登录失败记录；写日志文件
    worker 1 .. N      HTTP 和 HTTPS、各应用的 API bundle、SSR
```

- N 是 CPU 核数；`NODE_ENV=development` 时为 1。死掉的 worker 会被替换。
- 服务器和 API 是分开打包的：`dist/server_root/server/index.js`（来自 `apps/server`，用 `lupine.api/server`），以及每个应用 `<app>_api` 里的 `index.js`（用 `lupine.api`）。新的 API bundle 不用重启就能加载：`npm run dev` 在修改后会这样做，管理后台发布页的“refresh cache”也会。新的服务器 bundle 需要重启。
- 请通过 loader 运行服务器（`npm run start-production`）。没有 loader，服务器无法自己重启。

### 开发令牌

`.env` 里的 `DEV_TOKEN` 是一个随机字符串（create-lupine 会自动填一个）。服务器只保存它的 SHA-256。`lupine-build --dev=1` 打包后用它通知正在运行的服务器重新加载 API 和页面（`/debug/refresh`），以及停止服务器（`/debug/shutdown`）。

- 没有 `DEV_TOKEN`：`/debug` 接口关闭。
- 开发时（`NODE_ENV=development`）只接受本机的请求；`DEV_ALLOW_REMOTE_DEBUG=true` 允许其他机器。
- 生产环境一律拒绝，只有设置了 `DEV_ALLOW_DEBUG_RESTART=true` 时允许 `/debug/restart`。

## 导入

| 导入 | 用途 |
| --- | --- |
| `lupine.api` | 应用的 API：`ApiModule`、`ApiRouter`、`ApiHelper`、`StaticServer`、`MiniWebSocket`、`WsRooms`、`apiCache`、`apiStorage`、`CryptoUtils`、`Logger`、`AdminApi` …… |
| `lupine.api/server` | 服务器入口（`apps/server/src/index.ts`）：`appStart`、`loadEnv`、`getAppDbConfig` …… |
| `lupine.api/server-loader` | loader（`apps/server/src/server-loader.ts`） |
| `lupine.api/admin` | 管理后台的页面，放在应用的一个网页入口里 |
| `lupine-build`（命令） | 开发服务器、打包、`--release`、`--deploy`（[部署](deploy)） |

另见：[服务器](app)、[路由](routes)、[SSR](../lupine.web/ssr)。
