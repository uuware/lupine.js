---
title: 服务器
---

# 服务器

`apps/server` 为项目里的所有应用启动 lupine.api。create-lupine 创建的项目自带它，通常只需要改 `.env`。

```text
apps/server/src/
  index.ts            读取 .env，生成应用列表，调用 appStart.start
  server-loader.ts    在子进程里启动 index.js，并负责重启
  server-env-keys.ts  设置项的名字
```

```ts
// apps/server/src/server-loader.ts
import { serverLoader } from 'lupine.api/server-loader';
import path from 'path';

serverLoader.startApp(path.join(__dirname, './index.js'));
```

`index.ts` 读取 `--env=` 指定的 env 文件（没有时为 `.env`），然后为 `APPS` 里的每个应用生成：

```ts
webRootMap.push({
  appName: app,
  hosts: appHosts, // DOMAINS:<app>
  webPath: path.join(serverRootPath, app + '_web'),
  dataPath: path.join(serverRootPath, app + '_data'),
  apiPath: path.join(serverRootPath, app + '_api'),
  dbConfig: getAppDbConfig(app), // DB_TYPE、DB_TYPE:<app> ……
});
```

接着 `appStart.start({ debug, devToken, appEnvFile, apiConfig: { serverRoot, webHostMap }, serverConfig })` 启动主进程和 worker。

```bash
npm run dev                # 监听模式打包，用 .env.development 运行
npm run start-dev          # 运行已打包的结果，用 .env.development
npm run start-production   # node dist/server_root/server/server-loader.js --env=.env.production
```

## env 文件

`.env.development` 和 `.env.production` 的第一行是 `#!import .env`：先读入 `.env`，再改几个键（`NODE_ENV`、`LOG_LEVEL` ……）。以 `WEB.` 开头的键也会给前端，`<app>.WEB.` 只给某一个应用的前端；其余的都只留在服务器上。

## 设置项

| 键 | 默认值 | 含义 |
| --- | --- | --- |
| `APPS` | | 应用列表，逗号分隔（`apps/` 下的目录） |
| `DOMAINS:<app>` | | 应用的主机名，逗号分隔；为空或 `*`：其他应用不要的所有主机 |
| `CORS_HOSTS:<app>` | | 还允许哪些主机的页面带 cookie 调用这个应用：一个名字，或用 `*.example.com` 表示它的子域名（[路由](routes)） |
| `SERVER_ROOT_PATH` | | 打包结果放在哪里（`dist/server_root`），相对于服务器启动时的目录 |
| `BIND_IP` | `::` | 监听的地址：`::` 或 `0.0.0.0` 所有地址，`127.0.0.1` 只有本机 |
| `HTTP_PORT` | `0` | `0` 或空：不开 HTTP |
| `HTTPS_PORT` | `0` | `0` 或空：不开 HTTPS |
| `SSL_KEY_PATH`、`SSL_CRT_PATH` | | 默认证书 |
| `SSL_KEY_PATH:<app>`、`SSL_CRT_PATH:<app>` | | 某个应用所有域名用的证书 |
| `NODE_ENV` | | `development`：只有一个 worker，开启开发接口 |
| `DEV_TOKEN` | | 开发接口的密钥（[概览](overview)） |
| `REQUEST_TIMEOUT_SECONDS` | `120` | 一个请求（头和请求体）必须在这个时间内传完 |
| `LOG_FOLDER` | `./log/` | 日志文件的目录 |
| `LOG_FILENAME` | `log-%index%.log` | `%index%`：0、1 …… |
| `LOG_MAX_SIZE` | `1mb` | 单个文件的大小（`kb`、`mb`） |
| `LOG_MAX_COUNT` | `5` | 保留几个文件 |
| `LOG_LEVEL` | `info` | `fatal`、`error`、`warn`、`info`、`debug` |
| `LOG_OUT_TO_FILE`、`LOG_OUT_TO_CONSOLE` | `true` | 日志输出到哪里 |
| `WS_MAX_CONNECTIONS`、`WS_MAX_PER_IP` | `200`、`20` | 一个应用的 WebSocket（[实时通信](realtime)） |
| `MAX_REQUESTS_PER_IP` | `40` | 每个 worker 里同一地址同时处理的请求数；`0` 表示不限 |
| `STRICT_HOSTS` | | `true`：子域名是别人的（[安全](security)） |
| `SHARED_LIMITS` | | `db`：多台服务器一起计数（[安全](security)） |
| `TEMP_MAX_ENTRIES` | `10000` | 一个应用的临时值（[数据库](database)） |
| `CLIENT_IP_HEADER`、`TRUSTED_PROXY_IPS` | `x-real-ip` | 代理后面客户端的地址（[安全](security)） |

数据库的键见 [数据库](database)，密码、会话和管理后台的键见 [安全](security) 和 [管理后台](admin)。

一个服务两个应用的 `.env`（省略了密钥和密码）：

```text
SERVER_ROOT_PATH=dist/server_root
BIND_IP=127.0.0.1
HTTP_PORT=11080
HTTPS_PORT=0
APPS=shop,blog
DOMAINS:shop=shop.example.com
DOMAINS:blog=blog.example.com
LOG_FOLDER=./dist/log
DB_TYPE=sqlite
```

## 端口和 SSL

HTTP 和 HTTPS 可以同时运行，各用一个端口。HTTPS 使用 SNI：应用的每个域名使用 `SSL_KEY_PATH:<app>` / `SSL_CRT_PATH:<app>` 的证书；没有自己证书的主机使用上级域名的证书，再没有就用默认证书（`SSL_KEY_PATH` / `SSL_CRT_PATH`）。换了证书文件不需要重启：在[管理后台](admin)的发布页点“reload certs”。

本地使用 HTTPS 时，可以用 mkcert 生成证书：`mkcert example.com "*.example.com" localhost 127.0.0.1 ::1`。

放在 nginx 后面时（见 [部署](deploy)），服务器通常只在 `127.0.0.1` 上开 HTTP。

## worker 和限制

主进程为每个 CPU 核启动一个 worker（`NODE_ENV=development` 时只有一个）。每个 worker 有这些限制：

| 限制 | 默认值 | 在 `apps/server/src/index.ts` 里修改 |
| --- | --- | --- |
| 请求体 | 5 MB，超过返回 403 | `setMaxRequestSize(bytes)` |
| 同时处理的请求 | 100，超过返回 503 | `setMaxRequestCount(n)` |
| 其中同一地址的 | 40，超过返回 503 | `MAX_REQUESTS_PER_IP` |
| 没有数据传来的请求 | 30 秒 | `setRequestTimeout(ms)` |
| 请求头 / 整个请求 | 20 秒 / 120 秒 | `REQUEST_TIMEOUT_SECONDS` |
| `Server` 响应头 | `nginx/1.19.2` | `setServerName(name)` |

这些函数来自 `lupine.api/server`，在 `appStart.start` 之前调用。

## 目录

```text
dist/
  server_root/              SERVER_ROOT_PATH
    server/                 index.js、server-loader.js
    <app>_web/              网页文件（每次打包重新生成）
    <app>_api/              index.js，API bundle（每次打包重新生成）
    <app>_data/             打包从不碰它：
      sqlite3.db            SQLite 数据库（SQLITE_FILENAME）
      config.json           应用的设置（apiStorage）
      resources/            模板的 api/resources（copyFiles）：建表 SQL、config_default.json
      backups/              管理后台的备份
      admin-audit.log       在管理后台做过的操作
  log/                      日志文件（LOG_FOLDER=./dist/log）
```

管理后台的日志页读取 `<SERVER_ROOT_PATH>/../log`，所以请把 `LOG_FOLDER` 设在那里（默认的 `SERVER_ROOT_PATH` 下就是 `./dist/log`）。

## 日志

```ts
import { Logger } from 'lupine.api';

const logger = new Logger('orders');
logger.info('order', orderId, 'paid');
logger.error('payment failed', err.message);
```

worker 把日志行发给主进程，由主进程写入：`<时间> <级别> [<pid>] [orders] ……`。文件达到 `LOG_MAX_SIZE` 后写下一个文件，最多保留 `LOG_MAX_COUNT` 个。

另见：[部署](deploy)、[管理后台](admin)。
