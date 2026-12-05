---
title: 安装说明
---

# 安装说明

## 创建项目

```bash
npx create-lupine@latest my-app
```

按提示选择模板：doc-starter（文档站）、cv-starter（简历）、responsive-starter（标签栏或侧边菜单的应用）、fullstack-note（登录、笔记存在服务器上的应用）、fullstack-starter（带账号、API 和管理后台的应用）。每个模板都是一套代码的网页、iOS、Android、macOS、Windows 应用，带站点和服务器：`npm run dev` 运行站点，`npm run native -- macos --app=my-app --run` 运行应用。

也可以克隆仓库，直接查看框架源码：

```bash
git clone https://github.com/uuware/lupine.js.git
```

## 运行

```bash
npm install
npm run dev
```

打开 [http://localhost:11080](http://localhost:11080)。

用 `create-lupine` 创建的项目已有 `.env`。克隆的仓库需要把 `.env.sample` 复制为 `.env`，并按其中的命令生成这几个值：

```ini
ADMIN_PASS=
CRYPTO_KEY=
DEV_ADMIN_PASS=
DEV_CRYPTO_KEY=
```

## 常用命令

| | |
| --- | --- |
| `npm run dev` | 开发：监视、编译、启动服务器 |
| `npm run build` | 生产版本，输出到 `dist/server_root` |
| `npm run start-production` | 用生产版本启动服务器 |
| `npm run run-mac` | 编译并启动应用（还有 `run-ios`、`run-android`、`run-exe`；`build-android`：上架用的 apk；`bump`：下一个版本；`icons`：用应用的图标生成网站的图标） |
| `npm run release` | 给服务器用的目录，在 `dist/release/<名字>`（[发布到服务器](#发布到服务器)） |
| `npx create-lupine --update-version` | 更新 `package.json` 里框架包的版本（随后 `npm install`） |
| `npx create-lupine --add-app` | 用模板再加一个应用（[一个服务器，多个应用](#一个服务器-多个应用)） |

## 目录

```text
apps/my-app/
  lupine.json        构建入口、要复制的文件
  web/src/index.tsx  前端
  api/src/index.ts   后端
.env                 端口、域名、数据库、密钥
dist/server_root/    构建结果
```

## 本地 HTTPS

推荐 [mkcert](https://github.com/FiloSottile/mkcert)：

```bash
mkcert -install
mkcert example.com "*.example.com" localhost 127.0.0.1 ::1
```

把生成的文件放进 `dev` 文件夹，并在 `.env` 中设置：

```ini
HTTPS_PORT=11083
SSL_KEY_PATH=dist/example.com+4-key.pem
SSL_CRT_PATH=dist/example.com+4.pem
```

如果服务器要调用使用这种证书的 API，在 `.env.development` 里设置（不要放在 `.env`：`.env.production` 会导入它，而且证书不校验时 `lupine-build --deploy` 会拒绝发送密钥）：

```ini
NODE_TLS_REJECT_UNAUTHORIZED=0
```

## 调试

- 只调试后端：在 VS Code 的 **JavaScript Debug Terminal** 里运行 `npm run dev`。
- 前后端一起：在 **Run and Debug** 里选择 **Lupine.js: Frontend & Backend**。
- `NODE_ENV=development`（`.env.development`）时，编译结果变了页面会自己刷新（lupine.web 自动做，不用调用什么）。

## 发布到服务器

`npm run release`（`lupine-build --env=.env.production --dev=0 --release=dist/release/<名字>`）把应用编译到一个目录，里面只有服务器需要的东西：`dist/server_root`、`.env` 文件、`.env` 里的证书（相对路径时）、一个 `package.json`（`start-production` 和 bundle 用到的包）。拷到服务器上，在那里运行：

```bash
npm install --omit=dev
npm run start-production
```

再编译一次时，目录里已有的东西保留（`.env` 文件、证书、应用的数据）。`--set=KEY=VALUE` 修改它的 `.env` 里的行，例如在同一台电脑上试：`--set=HTTP_PORT=11085 --set=BIND_IP=127.0.0.1`。

以后用管理后台的“发布”页面发送新的编译结果，或者在命令行用 `lupine-build --deploy`。它只发送：检查过以后，在那台服务器的“发布”页面重启（或刷新缓存）。

```bash
# 一个应用的网页文件和 API（--parts=web,api,server,env；--to=<它在那边的名字>）
lupine-build --env=.env.production --deploy=https://my-app.example.com --app=my-app
# 一个文件放到应用的目录：web、data、log（server、project：那边要 DEV_ENABLE_FILES=true）
lupine-build --env=.env.production --deploy=https://my-app.example.com --put=logo.png --to=web:/assets/logo.png --overwrite
```

地址是应用的域名。密钥：环境变量 `RELEASE_TOKEN` 或 `--token-file=<文件>`，内容是那台服务器“Tokens”页面的令牌，或者 `<DEV_ADMIN_USER>:<密码>`；不要写在命令行上。

## 一个服务器，多个应用

1. 在项目里运行 `npx create-lupine --add-app other-app`：用模板生成 `apps/other-app` 和它的脚本（`npm run other-app:run-mac` ...），并打印 `.env` 里要加什么。或者复制 `apps` 下的一个应用并改名，修改它的 `lupine.json` 里的 `name`。
2. 在 `.env` 中登记：

```ini
APPS=my-app,other-app
DOMAINS:my-app=my-app.example.com
DOMAINS:other-app=*
```

`*` 接收其他域名的请求。本地测试时在 hosts 文件里加一行（macOS / Linux：`/etc/hosts`；Windows：`C:\Windows\System32\drivers\etc\hosts`）：

```text
127.0.0.1 my-app.example.com
```

## 一个应用，多个入口

例如在 `/admin` 下的另一个前端（管理页面）：在 `web/src/admin` 里放 `index.html` 和 `index.tsx`，并在 `lupine.json` 的 `webEntryPoints` 里增加：

```json
{
  "index": "web/src/admin/index.tsx",
  "html": "web/src/admin/index.html",
  "outdir": "/admin"
}
```

## 服务器上的全局变量

SSR 在服务器上运行前端代码，模块顶层的变量由**所有用户共用**。用户自己的数据只在浏览器里写入：

```tsx
import { createSignal, onMount } from 'lupine.web';

const [user, setUser] = createSignal<{ name: string } | null>(null);

const UserName = () => {
  onMount(async () => void setUser(await fetchUser())); // 服务器上不运行
  return <b>{() => user()?.name || ''}</b>;
};
```
