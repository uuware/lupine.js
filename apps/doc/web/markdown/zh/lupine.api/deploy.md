---
title: 部署
---

# 部署

```bash
npm run release     # 生成一个包含服务器所需一切的目录：dist/release/<项目名>
# 复制到服务器，然后在服务器上：
npm install --omit=dev
npm run start-production
```

以后的更新可以通过正在运行的服务器的管理后台发送，或者用 `lupine-build --deploy`。

## 打包

`npm run build` 就是 `lupine-build --env=.env.production --dev=0 --obfuscate=0`：把 `APPS` 里的所有应用打包到 `SERVER_ROOT_PATH`（`dist/server_root`）。网页和 API 目录会先清空；`<app>_data` 从来不动。

| `lupine-build` 的选项 | |
| --- | --- |
| `--env=<file>` | env 文件（`.env.production`） |
| `--dev=1` | 开发模式：监听、重新打包、重启服务器（`npm run dev`） |
| `--cmd=<script>` | 开发模式下启动服务器的 npm 脚本（`start-dev`） |
| `--apps=a,b` | 只打包这些应用，代替 `APPS` |
| `--obfuscate=1`、`--jsmap=1` | 混淆代码、生成 source map |
| `--mobile=1` | 移动端的入口（`lupine.json` 里入口的 `env`） |
| `--release=<folder>` | 打包到给服务器用的目录（见下文） |
| `--deploy=<url>` | 把打包结果发送到服务器（见下文） |

## 发布目录

`npm run release`（create-lupine 创建的项目里是 `lupine-build --env=.env.production --dev=0 --obfuscate=0 --release=dist/release/<项目名>`）把应用打包到这个目录，并加上服务器运行它们所需的东西：

```text
dist/release/my-app/
  dist/server_root/    server、<app>_web、<app>_api、<app>_data
  dist/log/            放日志文件
  .env、.env.production、--env 指定的文件    目录里还没有时才复制，权限 0600
  SSL_KEY_PATH / SSL_CRT_PATH 指向的证书（相对路径），私钥权限 0600
  package.json         "start-production"，以及 bundle 运行时加载的包
```

- 目录里已有的文件（env 文件、证书、`<app>_data`、`package.json` 里的脚本）会保留，所以可以反复打包到同一个目录。
- `package.json` 里只放 `DB_TYPE` 对应的数据库驱动（SQLite 是 `better-sqlite3`）。
- `--set=KEY=VALUE`（可以写多个）修改目录里 `.env` 的对应行，比如在同一台电脑上测试：`--set=HTTP_PORT=11085 --set=BIND_IP=127.0.0.1`。
- 绝对路径的证书不会复制：请在服务器上把文件放到那里。

把目录复制到服务器（rsync、scp、压缩包都行），然后在那里运行 `npm install --omit=dev`。检查服务器上的 `.env`：域名、端口、密码。

## 运行

请通过 loader 运行服务器：管理后台要求时或崩溃后它会重启服务器，停止时也能正常收尾。在发布目录里启动：

```bash
npm run start-production    # node dist/server_root/server/server-loader.js --env=.env.production
```

使用 systemd（`/etc/systemd/system/my-app.service`）：

```ini
[Unit]
Description=my-app
After=network.target

[Service]
User=app
WorkingDirectory=/srv/my-app
ExecStart=/usr/bin/node dist/server_root/server/server-loader.js --env=.env.production
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

`User` 必须是目录的所有者：env 文件只有所有者可读。`systemctl stop` 发送 SIGTERM：服务器保存各应用的设置后退出（5 秒后还没退出就强制结束）。

其他方式：

```bash
pm2 start dist/server_root/server/server-loader.js --name my-app -- --env=.env.production
nohup npm run start-production > server.out 2>&1 &
```

## 前面放 nginx

nginx 占用 80 和 443 端口并管理证书；服务器只监听 `127.0.0.1`（`BIND_IP=127.0.0.1`、`HTTPS_PORT=0`）。

```nginx
# 放在 http 块里
map $http_upgrade $connection_upgrade {
  default upgrade;
  ''      close;
}

server {
  listen 443 ssl;
  server_name shop.example.com;
  ssl_certificate     /etc/letsencrypt/live/shop.example.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/shop.example.com/privkey.pem;
  client_max_body_size 5m;

  location / {
    proxy_pass http://127.0.0.1:11080;
    proxy_http_version 1.1;
    proxy_set_header Host $host;                       # 服务器按主机名选择应用
    proxy_set_header X-Real-IP $remote_addr;           # 客户端的地址（登录保护、日志）
    proxy_set_header X-Forwarded-Proto $scheme;        # 代理后面的 Secure cookie
    proxy_set_header Upgrade $http_upgrade;            # WebSocket
    proxy_set_header Connection $connection_upgrade;
  }
}
```

- 没有 `Host $host` 时，nginx 发送的主机名是 `127.0.0.1:11080`，所有请求都会交给 `127.0.0.1` 的应用、接收所有主机的应用，或者得到 404。
- 没有 `X-Real-IP` 时，所有客户端的地址都是 nginx 的地址，[登录保护](security)锁定一次就会把所有人锁在外面。这个头必须由 nginx 设置（覆盖），就像上面这样。
- 登录相关的路由最好也在服务器前面限流（`limit_req`），模板里也这样建议。

## 多台服务器、pod、CDN

| 部署方式 | 数据库 | 文件（媒体、应用包、上传） | 前面是什么 |
| --- | --- | --- | --- |
| 一台服务器 | SQLite，或 MySQL / PostgreSQL | 服务器的数据目录 | nginx 加证书，或服务器自己的 https |
| 一台服务器、多核 | 同上（各 worker 共用） | 数据目录 | 同上：同一台服务器上的 worker 共享 socket 和房间 |
| 多台服务器或多个 pod | MySQL 或 PostgreSQL | 对象存储（S3 等）或一个共享卷 | 负载均衡或 ingress，到 pod 用 http |
| 以上任何一种再加 CDN | — | 媒体从 CDN 走（`MEDIA_PUBLIC_URL`）或经过它 | CDN，然后是上面的 |

服务器可以在多个 pod 里只开 http，前面是 ingress、负载均衡或 CDN（Akamai、Cloudflare、CloudFront）：`X-Forwarded-Proto` 告诉它请求原本是 https。需要共用的东西：

- **数据库**：MySQL 或 PostgreSQL（[数据库](database)）；SQLite 是一台服务器上的文件。
- **应用写的文件**：数据目录放在共享卷上，或者用对象存储。lupine.cms 用 `useS3Media()` 把媒体和 App 包放到 S3；自己的代码可以用 `lupine.api/s3` 的 `S3Client`（AWS S3、R2、OSS、COS、MinIO；用 node 的 crypto 签名，不需要 SDK）。
- **客户端地址**：设置 `CLIENT_IP_HEADER` 和 `TRUSTED_PROXY_HOPS`（[安全](security)），否则登录锁定会按代理的地址计数。
- **次数限制**：设 `SHARED_LIMITS=db`，验证码、上传、邮件和密码尝试在数据库里一起计数；不设时每个 pod 各自计数。
- **定时任务和备份**：[定时任务](jobs)的每一次（包括整站备份）只由一个 pod 去做（在数据库里抢占）；备份请存到 S3、WebDAV 或云盘，不要只放在某个 pod 的数据目录里（[数据库 › 整站备份](database)）。备份时间只在一个 pod 上设定（设置存在数据目录里）；共享数据目录时在哪个上设都行。维护模式也存在数据库里，所有 pod 一起暂停、一起恢复。

CDN 能缓存什么，看服务器返回的头：

| | `Cache-Control` | |
| --- | --- | --- |
| lupine.cms 的媒体（`/api/cms/media/……`） | `public, max-age=31536000, immutable` | 名字不会重复使用：不需要清缓存 |
| web 包的 js 和 css | 长时间，带 `?t=<构建时间>` | 缓存键必须包含查询串（Akamai 默认包含） |
| 页面和接口 | `no-store` | 随会员和语言不同 |

把 ingress 或 CDN 源站的健康检查指向 `GET /api/health`（见上文）。

## 更新

### 通过管理后台

在你电脑上的[管理后台](admin)（`npm run dev`，`/admin`）里，Access > Release 把打包结果发到服务器：

1. Target URL：应用在服务器上的地址（`https://shop.example.com`）；access token：服务器 Access > Tokens 页面生成的令牌，或者服务器的 `<DEV_ADMIN_USER>:<密码>`。
2. Check：查看双方的应用和目录。
3. 选择要发送的部分：网页目录、API、服务器、env 文件；可以选择是否备份每个被替换的文件（`<file>.bak-<时间>`，网页目录里从不备份）。
4. 然后点“refresh cache”（新的网页文件和 API）或“restart”（新的服务器 bundle）。在此之前服务器一直运行旧代码。

- 令牌可以加密保存在页面里；`RELEASE_TOKEN_EXPIRE_DAYS`（30）天后过期。
- 私有网络或本机的目标会被拒绝，除非设置 `DEV_ALLOW_LOCAL_RELEASE=true`；`DEV_RELEASE_ALLOWED_HOSTS=a.com,b.com` 只允许这些主机。
- 错误的令牌会计入服务器的登录保护。
- env 文件以 0600 权限写入服务器的发布目录。

### 通过命令行

`lupine-build --deploy` 使用服务器的同一组接口（`/api/admin/release/byClient...`）：

```bash
# 密钥：.env 或环境变量里的 RELEASE_TOKEN，或者 --token-file=<file>
lupine-build --env=.env.production --deploy=https://shop.example.com --app=shop --parts=web,api --backup
lupine-build --env=.env.production --deploy=https://shop.example.com --put=./logo.png --to=web:/assets/logo.png --overwrite
```

| 选项 | |
| --- | --- |
| `--app=<app>`、`--to=<app>` | 本地的应用，以及它在服务器上的名字（不同时） |
| `--parts=` | `web`（`<app>_web` 的所有文件）、`api`、`server`（`index.js`、`server-loader.js`）、`env`（替换服务器的 env 文件）；默认 `web,api` |
| `--env-dir=`、`--env-files=` | 要发送的 env 文件在哪里、发送哪些（默认 `.env,.env.production`；`.env.development` 会打开调试工具和模拟支付，只有写明时才发送） |
| `--release=<folder>` | 发送 `--release` 在那个目录里打包的结果 |
| `--backup` | 服务器保留每个被替换文件的副本 |
| `--put=<file> --to=<root>:<path>` | 把一个文件放进 `web`、`data`、`log`（`server`、`project` 需要 `DEV_ENABLE_FILES=true`）；`--overwrite` |
| `--token-file=<file>` | 密钥在文件的第一行（不要放进 git） |
| `--insecure` | 允许用 `http://` 发到其他机器 |

密钥是 `RELEASE_TOKEN`（环境变量，或 `.env` 里，绝不放在 `.env.production`）或 `--token-file`。每个请求都会带上它，所以只能走证书经过验证的 https；`http://` 只能发到 `localhost`。它不会重启任何东西：检查结果后，在发布页上刷新或重启。

### 升级 lupine.api 和 lupine.cms

1. 看每个包从你的版本到新版本之间的 `CHANGELOG.md`；需要你改动的地方标着 **Upgrade:**。
2. 先备份整站（`lupine-backup make`，[数据库 › 整站备份](database)）。
3. 更新包、构建、在自己电脑上测试，然后按上面的方式发布。

数据库会自己跟上，而且只做增加：

- lupine.cms 在第一次用到时建表（`CREATE TABLE IF NOT EXISTS`）：新版本新增的表在第一个请求时出现。1.x 里它已有表的列没有变过；以后的版本如果要改，会在 changelog 里给出要执行的 SQL。
- lupine.api 自己的表（`$__lupine_state`：定时任务、维护模式）只在第一次往里写东西时才建。
- 集合的表在设计器里保存集合时按定义调整。集合的 **表** 标签（[数据](../cms/data)）显示表和定义的差异，每处差异附带 SQL；安全的改动一键完成，重建时旧表作为备份保留。
- SQL Server 和 Oracle：表需要自己建（列和 MySQL 上一样）。
- 应用自己的表由应用负责：用 `CREATE TABLE IF NOT EXISTS` 建表，加列前先用 `db.getTableInfo(table)` 检查。

多个 pod 时逐个更新：这些改动只增加表，新旧代码可以同时运行一段时间。

## 重启

| | 发生什么 |
| --- | --- |
| refresh cache（发布页） | 每个 worker 重新加载 API bundle，清掉缓存的页面；WebSocket 房间被关闭（1012） |
| restart（发布页） | loader 停止服务器再重新启动 |
| reload certs（发布页） | 加载新的证书文件，不用重启 |
| 崩溃 | loader 在 0.5 秒后重新启动服务器（5 秒内再次崩溃则为 3 秒） |
| worker 死掉 | 主进程启动一个新的 |

## 健康检查

`GET /api/health`（或 `HEAD`）在每个有 API 的应用上都能访问，给负载均衡、Kubernetes 探针或在线监控用：

```json
{ "status": "ok", "app": "my-app", "uptime": 5130, "maintenance": false, "checks": { "db": "ok" } }
```

- 所有检查都是 `ok` 时返回 200，有一项不是则返回 503；每项检查最多两秒。
- `db` 执行 `SELECT 1`；`?deep=1` 还会在数据目录写入并删除一个小文件（`disk`）。
- 维护模式下也会回答（`maintenance: true`），从不缓存（`Cache-Control: no-store`），不暴露版本、路径或错误信息。
- 应用可以加自己的检查：`defineHealthCheck('queue', async () => queueAge() < 60)`（true = 正常，false 或一个短词 = 不正常）；`defineHealthCheck('queue')` 去掉它。

```yaml
# Kubernetes
livenessProbe:  { httpGet: { path: /api/health, port: 8080 }, periodSeconds: 10 }
readinessProbe: { httpGet: { path: /api/health, port: 8080 }, periodSeconds: 5 }
```

一台服务器上有多个应用时，请求要带上该应用的主机名（`httpHeaders: [{ name: Host, value: example.com }]`）。

## 日志

- 日志文件在 `LOG_FOLDER`（`dist/log`）：管理后台的 Server Info > Logs，以及发布页上针对目标服务器的“view log”。
- loader 输出的内容（启动、重启、崩溃）在它的标准输出里：systemd 用 `journalctl -u my-app`，pm2 用 `pm2 logs`，nohup 则是那个输出文件。

另见：[服务器](app)、[管理后台](admin)、[安全](security)。
