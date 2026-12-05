---
title: 项目结构
---

# 项目结构

`create-lupine` 生成的项目：

```text
my-app/
  apps/
    my-app/                 一个应用（用 npx create-lupine --add-app 可以再加）
      app/                  应用（lupine.native）：iOS、Android、macOS、Windows、网页
        package.json        "lupineNative"：名字、id、入口
        src/                app.tsx、pages/、shell/、index.native.tsx、index.web.tsx、index.test.tsx
      web/                  网站的页面（lupine.web）
        src/index.tsx       页面入口：导入应用的网页版
        src/index.html
        assets/             favicon 等文件，原样复制
      api/                  API（lupine.api），只有全栈模板有
        src/index.ts
        resources/          SQL 文件等数据，复制到数据文件夹
      lupine.json           lupine-build 为这个应用构建的内容
    server/                 运行所有应用的服务器（lupine.api）
      src/index.ts          读取 .env，找到 APPS 里的应用和它们的域名，启动服务器
      src/server-loader.ts  重新构建后重启服务器
  dev/cp-folder.js          npm run cp-docs 用到
  .agents/skills/           给 AI 助手用的技能
  .env  .env.development  .env.production  .env.mobile
  package.json  tsconfig.json
  dist/                     构建结果（不放进 git）
```

一个服务器可以运行多个应用：每个应用在 `apps/` 里有自己的文件夹、自己的 `lupine.json`，在 `.env` 里有自己的域名。

## lupine.json

```json
{
  "name": "my-app",
  "nativeApp": "app",
  "nativeOut": "dist/native",
  "webEntryPoints": [
    { "index": "web/src/index.tsx", "html": "web/src/index.html", "outdir": "/" },
    { "index": "web/src/admin/index.tsx", "html": "web/src/admin/index.html", "outdir": "/admin" }
  ],
  "apiEntryPoint": "api/src/index.ts",
  "copyFiles": [
    { "env": "all", "from": "web/assets", "to": "web/assets" },
    { "env": "all", "from": "api/resources", "to": "data/resources" }
  ]
}
```

路径都相对于应用的文件夹。

| 键 | 含义 |
| --- | --- |
| `name` | 应用的名字：决定构建结果里的 `<name>_web`、`<name>_api`、`<name>_data` 文件夹，也是写在 `APPS` 里的名字 |
| `webEntryPoints` | 网页。每项有 `index`（入口文件）、`html`（HTML 模板）、`outdir`（网站上的路径：`/`、`/admin`），可选 `env`（默认 `all`，也可以是 `web`，或用于 `--mobile=1` 构建的 `mobile`）和 `format`（`esm` 表示一个有导出、用 `import(url)` 加载的包；默认 `iife`） |
| `apiEntryPoint` | 应用的 API。没有时，lupine-build 使用默认 API：提供网页文件并在服务器上渲染页面 |
| `markdownEntryPoints` | `{ "indir": "app/markdown", "outdir": "app/src/markdown-built" }`：在打包之前把 Markdown 文件变成 lupine.press 的页面；`npm run dev` 时 `.md` 文件改动后会重新生成 |
| `copyFiles` | 复制到构建结果里的文件和文件夹：`from`（应用里的路径，或 `{node_modules}/<包>/...`）、`to`（必须以 `web/`、`api/` 或 `data/` 开头）、`env`（同上）、`ignore`（`{ "web": [...], "mobile": [...] }`：文件名或 `*.扩展名`） |
| `watchFiles` | `npm run dev` 额外监视的文件（glob）；有改动时刷新浏览器 |
| `nativeApp` | 网页入口所导入的原生应用的文件夹（`"app"`）。网页构建会从 lupine.native.core 取得相应设置：`.web.tsx` 优先于 `.tsx`、文件的 loader、常量 |
| `nativeOut` | `lupine-native` 放应用构建结果的地方：`<nativeOut>/<app/package.json 的 name>/<平台>`（默认 `dist/native`） |
| `externals` | 不打进包里、运行时再加载的包 |
| `customLoaders` | 额外的 esbuild loader，如 `{ ".txt": "text" }` |
| `skipObfuscateFiles` | 不让 `--obfuscate=1` 混淆的路径 |
| `webVersionFile` | 每次网页构建时写入 `export const version = "<构建时间>"` 的文件 |

## 环境文件

| 文件 | 谁使用 |
| --- | --- |
| `.env` | 所有场合：端口、应用和域名、密钥、数据库、日志。里面有密钥，不放进 git |
| `.env.development` | `npm run dev`。开头是 `#!import .env`，然后是 `NODE_ENV=development`、`WEB.NODE_ENV=development`、`LOG_LEVEL=debug` |
| `.env.production` | `npm run build`、`npm run start-production`、`npm run release`；`lupine-native ... --release` |
| `.env.mobile` | 要调用你服务器的应用商店版本：`npm run native -- android --app=my-app --release --env=.env.mobile`。里面有 `WEB.API_BASE_URL` |

格式是每行一个 `KEY=value`，`#` 开头是注释。`#!import .env` 先读入另一个文件，后面的行会覆盖它。`KEY+=more` 在已有值后追加；`KEY*=END` 开始一个多行的值，直到某一行是 `END` 为止。进程环境里已有的变量不会被覆盖。

### 给浏览器和应用的键：WEB.

以 `WEB.` 开头的键是公开的：它们会进入网页和应用的包里。`WEB.API_BASE_URL=https://example.com/` 用 `webEnv('API_BASE_URL', '')` 读取（网页从 `lupine.web` 导入，应用从 `lupine.native.core` 导入）。`my-app.WEB.API_BASE_URL` 作用相同，但只对 `my-app` 这个应用有效。其他键都只留在服务器上。

### 主要的键

| 键 | 新项目里的值 | 含义 |
| --- | --- | --- |
| `HTTP_PORT` | `11080` | 服务器端口；`0` 表示关闭 HTTP |
| `HTTPS_PORT` | `11083` | HTTPS 端口；`0` 表示关闭 |
| `BIND_IP` | `0.0.0.0` | 监听的地址（`127.0.0.1`，`::` 表示全部） |
| `SSL_KEY_PATH`、`SSL_CRT_PATH` | | HTTPS 证书；`SSL_KEY_PATH:<应用>`、`SSL_CRT_PATH:<应用>` 用于某个应用的域名 |
| `SERVER_ROOT_PATH` | `dist/server_root` | 构建输出、服务器读取的位置 |
| `APPS` | `my-app` | 要构建和运行的应用，逗号分隔（`apps/` 里的文件夹名） |
| `DOMAINS:<应用>` | 空 | 应用的主机名，逗号分隔；一个名字也匹配它的子域名。空或 `*`：没有被其他应用占用的主机名（只有一个应用时就是全部） |
| `ADMIN_USER`、`ADMIN_PASS` | `admin`、一个哈希 | 应用的管理员；密码写成 `scrypt2$...` 哈希 |
| `DEV_ADMIN_USER`、`DEV_ADMIN_PASS` | `admin`、一个哈希 | 开发者，在管理后台里还能看到开发工具 |
| `CRYPTO_KEY`、`DEV_CRYPTO_KEY` | 随机 | 会话和加密数据用的密钥 |
| `DEV_TOKEN` | 随机 | 让 `npm run dev` 能重启服务器、刷新浏览器 |
| `DB_TYPE`、`DB_TYPE:<应用>` | `sqlite` | 数据库，见[数据库](../lupine.api/database) |
| `LOG_FOLDER`、`LOG_LEVEL` 等 | `./dist/log` | 日志 |
| `WEB.API_PORT`、`WEB.API_BASE_URL` | `11080`、空 | 原生应用到哪里找 API |

一个服务器运行多个应用：

```ini
APPS=my-app,other-app
DOMAINS:my-app=my-app.example.com,www.my-app.example.com
DOMAINS:other-app=*
```

想在本机试用这些域名，把它们加进 hosts 文件（`/etc/hosts`，Windows 上是 `C:\Windows\System32\drivers\etc\hosts`），例如 `127.0.0.1 my-app.example.com`。`.localhost` 下的名字（`my-app.localhost`）在大多数浏览器里不用改 hosts 也能用。

管理员、会话和安全相关的键见 [lupine.api：安全](../lupine.api/security)。

### 在本机使用 HTTPS

```bash
mkcert -install
mkcert example.com "*.example.com" localhost 127.0.0.1 ::1
```

把生成的两个文件放到 `dist/`（或别的文件夹），然后设置：

```ini
SSL_KEY_PATH=dist/example.com+4-key.pem
SSL_CRT_PATH=dist/example.com+4.pem
```

新项目的 `.env.development` 里有 `NODE_TLS_REJECT_UNAUTHORIZED=0`，开发时服务器可以调用使用这种证书的 API。不要把它放进 `.env`：`.env.production` 会导入 `.env`。

## package.json

| 脚本 | 命令 | |
| --- | --- | --- |
| `dev` | `lupine-build --env=.env.development --dev=1 --cmd=start-dev` | 构建、监视、运行服务器 |
| `build` | `lupine-build --env=.env.production --dev=0 --obfuscate=0` | 生产构建，输出到 `dist/server_root` |
| `start-dev` | `node dist/server_root/server/server-loader.js --env=.env.development` | 开发服务器，由 `dev` 启动 |
| `start-production` | `node dist/server_root/server/server-loader.js --env=.env.production` | 运行生产构建 |
| `release` | `lupine-build ... --release=dist/release/my-app` | 只包含服务器所需内容的文件夹 |
| `native` | `lupine-native` | `npm run native -- <平台> --app=my-app ...` |
| `run-mac`、`run-ios`、`run-android`、`run-exe` | `lupine-native <平台> [--install] --run --app=my-app` | 构建并启动应用 |
| `build-android` | `lupine-native android --release --app=my-app` | 应用商店用的 Android 构建 |
| `bump` | `lupine-native bump --app=my-app` | 下一个版本号（1.1.0 变成 1.1.1，build 加 1） |
| `icons` | `lupine-native icons --app=my-app` | 用应用图标生成网站的图标 |
| `cp-docs` | `node dev/cp-folder.js dist/server_root/my-app_web/github-pj-name docs` | 把 GitHub Pages 副本复制到 `docs/` |
| `format` | `prettier --write ...` | 格式化代码 |

依赖是 lupine 的各个包（`lupine.api`、`lupine.core`、`lupine.web`、`lupine.web.components`、`lupine.native.core`、`lupine.native.components`，Markdown 模板还有 `lupine.press`）。`npx create-lupine --update-version` 把它们更新到最新版本。项目是一个 npm workspace（`apps/*`、`apps/*/*`、`packages/*`）。

## dist/

```text
dist/
  server_root/              SERVER_ROOT_PATH
    server/                 index.js、server-loader.js（来自 apps/server）
    my-app_web/             网页：index.html、index.js、pub_assets/、复制来的文件
    my-app_api/             index.js（API）
    my-app_data/            应用的数据：sqlite 数据库、resources/、应用写入的内容
  native/my-app-app/<平台>/  lupine-native 的应用构建结果（nativeOut）
  log/                      日志
  release/my-app/           npm run release 的结果
```

生产构建会先删除 `<应用>_web` 和 `<应用>_api`；`<应用>_data` 永远不会被删除。

## 另见

- [开发与构建](dev-build)：`npm run dev` 和 `npm run build` 做了什么
- [原生应用：配置](../native/config)：`app/package.json` 里的 `lupineNative`
- [lupine.api：应用](../lupine.api/app)：API 入口和路由
