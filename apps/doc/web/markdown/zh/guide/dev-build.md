---
title: 开发与构建
---

# 开发与构建

`lupine-build`（`lupine.api` 提供的命令）用 esbuild 构建项目：`APPS` 里每个应用的网页、API 和 Markdown 页面，以及 `apps/server` 里的服务器。`package.json` 的脚本调用它：

```bash
npm run dev       # lupine-build --env=.env.development --dev=1 --cmd=start-dev
npm run build     # lupine-build --env=.env.production --dev=0 --obfuscate=0
npm run release   # lupine-build --env=.env.production --dev=0 --obfuscate=0 --release=dist/release/my-app
```

iOS、Android、macOS 和 Windows 应用由 `lupine-native` 构建，见[原生应用：入门](../native/started)。

## npm run dev

1. 先完整构建一次，带内联 source map，不压缩。
2. 用 `npm run start-dev` 启动服务器，等它能响应：`[dev-server] Server on port 11080 is ready.`
3. 监视文件。保存时：
   - **网页代码**：重新构建那个包，然后服务器重新加载缓存，并通知打开的页面刷新。`WEB.NODE_ENV=development`（`.env.development`）时页面会监听这个通知，`lupine.web` 自己会处理。改动 `index.html` 或 `lupine.json` 里 `watchFiles` 的文件，也会重新复制文件并刷新页面。
   - **API 或服务器代码**：停止服务器再重新启动，然后刷新页面。
   - **`markdownEntryPoints` 的 Markdown**：重新生成页面，然后重新构建导入它们的包。

相隔不到 400 毫秒的几次改动只会触发一次重启或刷新。服务器崩溃后会一直停着，直到下一次服务器代码改动再把它启动。

### DEV_TOKEN

重启和刷新通过服务器的 `/debug/shutdown` 和 `/debug/refresh` 完成，它们只接受带有 `DEV_TOKEN` 哈希的请求。`create-lupine` 会在 `.env` 里填入一个随机值。没有它时，`npm run dev` 仍然会构建，但会提示 `DEV_TOKEN is not set`，不会重启服务器，也不会刷新页面。

### Ctrl+C

按 Ctrl+C 时先停止服务器：它的所有进程都会收到信号，保存数据后退出，最后的输出也还能看到。6 秒后还没停下的服务器会被强制结束。然后 `lupine-build` 退出。再按一次 Ctrl+C 会立即结束服务器。

关闭终端或编辑器、或者 kill 掉 `lupine-build`，服务器也会照样停止。`lupine-build` 不在了，服务器也会自己退出，所以不会有旧服务器一直占着端口。

### 端口被别的程序占用

`npm run dev` 启动时如果 `HTTP_PORT` 已被占用，会先请那里的服务器停止（这个项目以前留下的开发服务器认得 `DEV_TOKEN`，会停下）。如果 `HTTP_PORT` 或 `HTTPS_PORT` 仍被占用，就显示是谁占着并退出：

```text
[dev-server] Port 11080 is used by another program (another project's dev server?), so this server can't start:
  pid 4711: node dist/server_root/server/server-loader.js --env=.env.development
  (stop it: kill 4711)
```

在 Windows 上会显示用来查找它的 `netstat` 命令。停掉那个程序，或者给这个项目换端口（`.env` 里的 `HTTP_PORT`、`HTTPS_PORT`）。

### 调试

开发时服务器带内联 source map。在 VS Code 的 **JavaScript Debug Terminal** 里运行 `npm run dev`，就能在 API 和服务器代码里打断点。网页代码在浏览器里调试。

## npm run build

`--dev=0` 是生产构建：压缩，没有 source map，`process.env.NODE_ENV` 为 `production`。会先删除旧的 `<应用>_web` 和 `<应用>_api` 文件夹；`<应用>_data` 保留。用下面的命令运行：

```bash
npm run start-production
```

## npm run release：给服务器的文件夹

`--release=<文件夹>` 把应用构建到一个只包含服务器所需内容的文件夹里：

```text
dist/release/my-app/
  dist/server_root/        server、my-app_web、my-app_api、my-app_data
  .env、.env.development、.env.production
  SSL_KEY_PATH / SSL_CRT_PATH 指向的证书（相对路径时）
  package.json             start-production，以及包运行时要加载的依赖
  dist/log/
```

把它复制到服务器上，然后在那里运行：

```bash
npm install --omit=dev
npm run start-production
```

再次构建到同一个文件夹时，已有的内容会保留：环境文件、证书和应用的数据。`package.json` 里只会加入 `DB_TYPE` 对应的数据库驱动。`--set=KEY=VALUE` 修改该文件夹里 `.env` 的某些行，例如在同一台电脑上试运行：

```bash
npx lupine-build --env=.env.production --dev=0 --release=dist/release/my-app --set=HTTP_PORT=11085 --set=BIND_IP=127.0.0.1
```

`--release` 不能和 `--dev=1` 一起用。以后的更新可以通过管理后台的“发布”页面或 `lupine-build --deploy=<服务器>` 完成，见[部署](../lupine.api/deploy)。

## lupine-build 的选项

| 选项 | 含义 |
| --- | --- |
| `--env=<文件>` | 要加载的环境文件（它可以 `#!import` 其他文件） |
| `--dev=1` | 开发模式：监视、source map、不压缩、运行 `--cmd` |
| `--cmd=<脚本>` | 开发时启动服务器的 npm 脚本（`start-dev`） |
| `--apps=a,b` | 只构建这些应用，代替 `APPS` |
| `--obfuscate=1` | 用 `javascript-obfuscator`（需要自己安装）混淆网页包里你自己的代码（不含 `node_modules`）。只在没有 `--dev=1` 时生效；`lupine.json` 的 `skipObfuscateFiles` 可以排除文件；环境变量 `OBFUSCATION_SEED` 让结果可重复 |
| `--jsmap=1` | 为生产网页包生成 source map（`.map` 文件）；配合 `--obfuscate=1` 时能映射回你的源码。会打印警告，提醒它们是公开的 |
| `--mobile=1` | 构建 `"env": "mobile"` 的入口和 `copyFiles`，代替 `"env": "web"` 的那些 |
| `--if-defs=A,B=x` | 网页代码里 `// #if` 用到的值（见下） |
| `--release=<文件夹>` | 构建到给服务器的文件夹（见上）；`--set=KEY=VALUE` 修改它的 `.env` |
| `--deploy=<url>` | 把构建结果发送到服务器，见[部署](../lupine.api/deploy) |

## 条件代码

网页代码里 `// #if` 和 `// #endif` 之间的行，只有条件为真时才保留。`DEV` 由 `--dev=1` 设置，`MOBILE` 由 `--mobile=1` 设置，其他的由 `--if-defs=` 设置；没有设置的名字为假。

```ts
// #if DEV
console.log('development build');
// #elseif STAGING
console.log('staging');
// #else
console.log('production');
// #endif
```

大多数情况下用 `process.env.NODE_ENV`（构建时被替换）就够了：`if (process.env.NODE_ENV !== 'production') ...`。

## npx create-lupine --update-version

在项目文件夹里运行：把 `package.json` 里的 lupine 包更新到最新版本（`lupine.api`、`lupine.web`、`lupine.core`、`lupine.web.components`、`lupine.native.core`、`lupine.native.components`、`lupine.press`，只更新项目里有的）。然后：

```bash
npm install
```

## npx create-lupine --add-app

给项目再加一个应用：

```bash
npx create-lupine --add-app other-app --template=responsive-starter-tabs
```

不写名字或模板时会询问。它会从模板生成 `apps/other-app`，加上以 `other-app:` 为前缀的脚本（`npm run other-app:build`、`other-app:run-mac` …），并打印需要你手动加进 `.env` 的内容（它不会改 `.env`）：

```ini
APPS=my-app,other-app
DOMAINS:other-app=other-app.localhost
```

然后 `npm install`、`npm run dev`，打开 `http://other-app.localhost:11080`。记得修改应用的 id（`apps/other-app/app/package.json` 里的 `lupineNative.id`）。

## 另见

- [项目结构](project)：`lupine.json`、环境文件、`dist/`
- [原生应用：发布](../native/release)：应用商店版本的构建
