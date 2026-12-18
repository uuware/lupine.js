---
title: 快速上手
---

# 快速上手

需要 Node.js 20 或更新版本。

```bash
npx create-lupine@latest my-app
cd my-app
npm install
npm run dev
```

打开 [http://localhost:11080](http://localhost:11080)。网站由项目自带的服务器运行；保存文件后会自动重新构建，浏览器自动刷新。

## 1. 新建项目

`npx create-lupine@latest my-app` 会让你选一个模板：

```text
Select a template:
  1. Documentation Starter (Markdown, sidebar, languages)
  2. CV Starter (Markdown, languages)
  3. App Starter with tabs (notes on the device, finance, tools, settings)
  4. App Starter with a side menu (notes on the device, finance, tools, settings)
  5. Full-stack Notes (the app with sign-in and notes on the server: tabs, side menu, settings)
  6. Full-stack Starter (the app with accounts and an API, an admin site, a database)
  7. CMS Starter (a site made in a designer, with data and flows; the same pages as an app)
```

也可以直接指定：`npx create-lupine@latest my-app --template=fullstack-note`。可用的名字有 `doc-starter`、`cv-starter`、`responsive-starter-tabs`、`responsive-starter-sidemenu`、`fullstack-note`、`fullstack-starter` 和 `cms-starter`；每个模板的样子见[模板](templates)。

每个模板都是用一份代码写成的网页、iOS、Android、macOS 和 Windows 应用，并带有自己的网站和服务器。新项目里有：

- `apps/my-app`：应用（`app/`）、网站的页面（`web/`），全栈模板还有 API（`api/`）。
- `apps/server`：运行这些应用的服务器。
- `.env`：里面有随机生成的密钥（`CRYPTO_KEY`、`DEV_CRYPTO_KEY`、`DEV_TOKEN`），以及 `ADMIN_PASS`、`DEV_ADMIN_PASS` 两个随机密码的哈希——没有人知道这两个密码。使用管理页面之前，先换成你自己密码的哈希（生成命令写在 `.env` 的注释里）。
- `.agents/skills/lupine-framework`：给 AI 助手用的技能，见[与 AI 协作](ai)。

## 2. 运行网站

```bash
npm install
npm run dev
```

`npm run dev` 会构建全部内容、启动服务器并持续监视文件。端口是 `.env` 里的 `HTTP_PORT`（新项目为 11080）。新项目的 `DOMAINS:my-app=` 是空的，表示没有被其他应用占用的主机名都交给这个应用，所以用 `localhost` 就能访问。

按 Ctrl+C 停止。`npm run dev` 的详细行为见[开发与构建](dev-build)。

## 3. 改点东西

修改一个文件并保存。构建需要一小会儿，然后页面自动刷新。

| 模板 | 可以试试 |
| --- | --- |
| doc-starter、cv-starter | `apps/my-app/app/markdown/en/` 里的某个 Markdown 文件 |
| responsive-starter | `apps/my-app/app/src/pages/notes.tsx` |
| fullstack-note、fullstack-starter | `apps/my-app/app/src/pages/home.tsx` |
| cms-starter | 在设计器里改页面：`/admin`，网站 › 页面（页面是数据，不是文件） |

文字写成 `tr('home.welcome', 'Welcome back')` 的样子：英文在代码里，其他语言放在 `app/src/shell/locales` 或 `app/src/shell/texts.ts`（见[多语言](../essentials/languages)）。

## 4. 运行应用

同一个应用也能以原生方式运行。先看看这台电脑还缺什么：

```bash
npx lupine-native doctor
```

然后构建并启动：

```bash
npm run run-mac                                  # macOS
npm run native -- ios --app=my-app --run         # iOS 模拟器
npm run native -- android --app=my-app --run     # Android 模拟器或手机
npm run native -- windows --app=my-app --run     # Windows（在 Mac 上用 Wine）
npm run native -- web --app=my-app --watch       # 只有应用本身的静态网页
```

`npm run native` 就是 `lupine-native`，所以 `npx lupine-native macos --app=my-app --run` 效果相同。`package.json` 里还有 `run-ios`、`run-android`、`run-exe`、`build-android`、`bump` 和 `icons` 这些脚本。各平台需要什么、第一次构建要注意什么：[原生应用：入门](../native/started)。

## 5. 生产构建

```bash
npm run build                # 输出到 dist/server_root
npm run start-production     # 运行它
npm run release              # 只包含服务器所需内容的文件夹：dist/release/my-app
```

见[开发与构建](dev-build)。

## 在本机使用 HTTPS

有证书时，服务器还会监听 `HTTPS_PORT`（11083）。用 [mkcert](https://github.com/FiloSottile/mkcert) 为 `localhost` 生成证书，并在 `.env` 里设置 `SSL_KEY_PATH` 和 `SSL_CRT_PATH`，见[项目结构](project)。

## 接下来

- [模板](templates)：每个模板包含什么
- [项目结构](project)：文件夹、`lupine.json`、环境文件
- [Signal](../essentials/signals)：状态是怎样工作的
