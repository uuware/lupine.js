---
title: 模板
---

# 模板

`npx create-lupine@latest my-app` 从六个模板之一新建项目。每个模板都是用一份代码写成的网页、iOS、Android、macOS 和 Windows 应用（lupine.native），加上提供应用网页版的网站（lupine.web）和服务器（lupine.api）。

| 模板 | `--template=` | 是什么 | API |
| --- | --- | --- | --- |
| [Doc Starter](#doc-starter) | `doc-starter` | 用 Markdown 写的文档站点 | 默认 |
| [CV Starter](#cv-starter) | `cv-starter` | 用 Markdown 写的简历 | 默认 |
| [Responsive Starter](#responsive-starter) | `responsive-starter-tabs`、`responsive-starter-sidemenu` | 带标签栏或侧边菜单的应用，数据存在设备上 | 默认 |
| [Full-stack Notes](#full-stack-notes) | `fullstack-note` | 带账号的应用，笔记存在服务器上 | `api/` |
| [Full-stack Starter](#full-stack-starter) | `fullstack-starter` | 带账号、API、管理页面和数据库的应用 | `api/` |
| [CMS Starter](#cms-starter) | `cms-starter` | 在设计器里做的网站（lupine.cms），带数据和流程；同一套页面也是应用 | `api/` |

“默认”表示模板没有 `api/` 文件夹：服务器用的是 lupine-build 自带的默认 API，它提供网页文件并在服务器上渲染页面。需要自己的路由时，加上 `api/src/index.ts`，并在 `lupine.json` 里写上 `"apiEntryPoint"`（见[项目结构](project)）。

## 每个模板都有的部分

```text
apps/my-app/
  app/             应用（lupine.native）：package.json 里有 "lupineNative"，以及 src/
  web/             网站的页面：web/src/index.tsx 导入应用的网页版
  web/src/github-pj-name/   用于 GitHub Pages 的应用副本（CMS Starter 没有）
  api/             API（全栈模板和 CMS Starter 有）
  lupine.json      lupine-build 要构建的内容
```

- 网站：`npm run dev`。服务器按 cookie 里的主题和语言渲染当前地址的页面；之后应用在浏览器里启动，地址栏跟随应用的页面变化。
- 应用：`npm run run-mac`、`run-ios`、`run-android`、`run-exe`，或 `npm run native -- <平台> --app=my-app --run`。构建结果在 `dist/native/<app/package.json 的 name>/<平台>`。
- 不带服务器、只有应用本身的静态网页：`npm run native -- web --app=my-app --watch`。
- 在真实应用里运行的测试：`npm run native -- test macos --app=my-app`（`app/src/index.test.tsx`）。
- 应用的名字和 id：`app/package.json` 里的 `lupineNative`。create-lupine 设为 `com.example.<名字>`，请改成你自己的。

### GitHub Pages

除了 CMS Starter（它的页面来自自己的服务器），其它模板在 `web/src/github-pj-name` 里都有一份用于 GitHub Pages 的副本：只有应用本身的静态网页。CMS Starter 则在后台用[导出为静态网站](../cms/static)把选中的页面放到那里。全栈模板在那里没有服务器，登录以及需要 API 的笔记、故事只会提示没有服务器。

```bash
npm run build
npm run cp-docs      # 把 dist/server_root/my-app_web/github-pj-name 复制到 docs/
```

在仓库的设置里选择从 `docs` 文件夹发布 Pages。`github-pj-name` 是地址里的仓库名（`https://<用户>.github.io/<仓库>/`）：把这个文件夹以及它的 `index.tsx`、`index.html`、`404.html` 和 `lupine.json` 里的路径都改成你的仓库名。`404.html` 会把 GitHub 不认识的地址送回应用，由应用打开对应的页面。

## Doc Starter

用 Markdown 文件做的文档站点：首页、按文件夹生成的侧边栏、多语言（`app/markdown/en`、`app/markdown/zh`）、浅色和深色主题。每个页面都由服务器渲染，搜索引擎能看到正文。[演示](https://uuware.github.io/lupine-template-doc-starter/)

<table>
  <tr>
    <td><img src="/lupine.js/assets/doc/templates/doc-starter-macos-1-home.png" width="360" alt="macOS 上的 Doc Starter：首页"><br><sub>macOS</sub><br><img src="/lupine.js/assets/doc/templates/doc-starter-web-1.png" width="360" alt="浏览器里的 Doc Starter"><br><sub>网页</sub></td>
    <td><img src="/lupine.js/assets/doc/templates/doc-starter-ios-3-sidebar.png" width="200" alt="iOS 上的 Doc Starter：侧边栏"><br><sub>iOS</sub></td>
    <td><img src="/lupine.js/assets/doc/templates/doc-starter-android-5-dark.png" width="200" alt="Android 上的 Doc Starter，深色主题"><br><sub>Android</sub></td>
  </tr>
</table>

| 文件夹 | |
| --- | --- |
| `app/markdown` | 页面。`index.md` 列出语言；`<语言>/index.md` 里有标题、`nav`、`sidebar`、`github-link` 和首页（`layout: home`、`hero`、`features`） |
| `app/src/app.tsx` | `lupine.press/native` 的 `PressApp`，加上构建时由 Markdown 生成的页面（`app/src/markdown-built`，自动生成，不要手改） |
| `web/src/index.tsx` | 网站的页面，里面是这个应用 |

`lupine.json` 里的 `"markdownEntryPoints"` 负责把 Markdown 变成页面；`npm run dev` 运行时，`.md` 文件一改就会重新生成。详见 [lupine.press](../lupine.press/overview)。

## CV Starter

用 Markdown 写的简历：多语言、浅色和深色主题，各部分列在侧边栏里。构造和 Doc Starter 相同。[演示](https://uuware.github.io/lupine-template-cv-starter/)

<table>
  <tr>
    <td><img src="/lupine.js/assets/doc/templates/cv-starter-macos-1-cv.png" width="360" alt="macOS 上的 CV Starter"><br><sub>macOS</sub><br><img src="/lupine.js/assets/doc/templates/cv-starter-windows-2-experience.png" width="360" alt="Windows 上的 CV Starter：工作经历"><br><sub>Windows</sub></td>
    <td><img src="/lupine.js/assets/doc/templates/cv-starter-ios-3-chinese.png" width="200" alt="iOS 上的 CV Starter，中文"><br><sub>iOS</sub></td>
    <td><img src="/lupine.js/assets/doc/templates/cv-starter-android-4-dark.png" width="200" alt="Android 上的 CV Starter，深色主题"><br><sub>Android</sub></td>
  </tr>
</table>

| 文件夹 | |
| --- | --- |
| `app/markdown` | 简历。`index.md` 列出语言；`<语言>/index.md` 是第一页，里面有标题和其他部分的 `sidebar`（`01-experience`、`02-projects` …） |
| `app/src/app.tsx` | `lupine.press/native` 的 `PressApp`，加上生成的页面 |
| `web/src/index.tsx` | 网站的页面，里面是这个应用 |

## Responsive Starter

像手机应用一样好用、在宽窗口里也合适的应用：存在设备上的笔记（搜索、编辑、颜色、拖动排序）、财务、工具、带设置（主题、语言、菜单）的“我的”页面、关于和高级版页面。[演示](https://uuware.github.io/lupine-template-responsive-starter/)

<table>
  <tr>
    <td><img src="/lupine.js/assets/doc/templates/responsive-starter-windows-8-finance.png" width="360" alt="Windows 上的 Responsive Starter：财务"><br><sub>Windows</sub><br><img src="/lupine.js/assets/doc/templates/responsive-starter-macos-3-notes.png" width="360" alt="macOS 上的 Responsive Starter：笔记"><br><sub>macOS</sub></td>
    <td><img src="/lupine.js/assets/doc/templates/responsive-starter-ios-14-drawer.png" width="200" alt="iOS 上的 Responsive Starter：侧边菜单"><br><sub>iOS</sub></td>
    <td><img src="/lupine.js/assets/doc/templates/responsive-starter-android-8-finance.png" width="200" alt="Android 上的 Responsive Starter：财务"><br><sub>Android</sub></td>
  </tr>
</table>

两种布局由模板名决定（`responsive-starter-tabs` 或 `responsive-starter-sidemenu`）：它会在 `app/src/app.tsx` 里设置 `const DEFAULT_LAYOUT = 'tabs';`。用户可以在“设置 > 菜单”里切换。

- `tabs`：手机上底部是标签栏，宽窗口里左侧是一列菜单。
- `sidemenu`：手机上标题栏有菜单按钮，点开是抽屉；宽窗口里同样的菜单作为左侧一列。

| 文件夹 | |
| --- | --- |
| `app/src/app.tsx` | 框架和路由 |
| `app/src/pages` | 页面：笔记、笔记详情、编辑、搜索、财务、工具、我的、设置、关于 |
| `app/src/shell` | 菜单、设备上的数据（`store.ts`）、文字（`texts.ts`、`locales/`）、应用自己的图标（`icons.ts`） |
| `web/src/index.tsx` | 网站的页面，里面是这个应用 |

在网页上，笔记保存在浏览器里，所以要等应用在浏览器里启动后才会出现。

## Full-stack Notes

带账号的应用，笔记保存在服务器的数据库里：标签栏、侧边菜单、列表、用户的笔记、登录和注册、设置（主题、语言、服务器地址）、组件展示页。[演示](https://uuware.github.io/lupine-template-fullstack-note/)（静态，没有服务器）

<table>
  <tr>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-note-macos-1-home.png" width="360" alt="macOS 上的 Full-stack Notes：首页"><br><sub>macOS</sub><br><img src="/lupine.js/assets/doc/templates/fullstack-note-windows-17-notes.png" width="360" alt="Windows 上的 Full-stack Notes：笔记"><br><sub>Windows</sub></td>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-note-ios-22-home-dark.png" width="200" alt="iOS 上的 Full-stack Notes，深色主题"><br><sub>iOS</sub></td>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-note-android-4-chinese.png" width="200" alt="Android 上的 Full-stack Notes，中文"><br><sub>Android</sub></td>
  </tr>
</table>

| 文件夹 | |
| --- | --- |
| `app/` | 应用；API 客户端在 `app/src/shell/api.ts`，中文和日文文字在 `app/src/shell/locales` |
| `web/src/index.tsx` | 网站：应用的网页版放在网站路由的框架里；网站自己的页面也加到这个路由里 |
| `api/src/service` | API：路由在 `api.ts`，账号和会话在 `user-api.ts`，笔记在 `notes-api.ts`，数据表在 `db.ts` |
| `api/resources` | 数据表的 SQL（`install.sqlite.sql`、`install.mysql.sql`），会复制到构建结果的 `data/resources` |

开始使用：`.env` 里要有 `CRYPTO_KEY`（create-lupine 已填入随机值），然后 `npm run dev`，打开网站，“我 > 登录 > 创建新账号”。API 在第一次需要时自动建表（默认 sqlite，位于 `dist/server_root/my-app_data`）。

原生应用调用的是构建时所用环境文件里的 `WEB.API_BASE_URL`。发布到应用商店的版本，把你的服务器地址写进 `.env.mobile`，并用 `--release --env=.env.mobile` 构建。不设置时，应用会调用同一台电脑上 `npm run dev` 的服务器。在浏览器里，应用总是调用它所在的那个网站。

## Full-stack Starter

带账号和数据库 API 的应用，网站上还有管理页面：故事（列表、搜索、详情）、用密码或邮件验证码登录、注册、重设密码、用户页面（我的、收藏、资料、联系）、设置、关于。[演示](https://uuware.github.io/lupine-template-fullstack-starter/)（静态，没有服务器和管理页面）

<table>
  <tr>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-starter-web-1.png" width="360" alt="浏览器里的 Full-stack Starter：故事"><br><sub>网页</sub><br><img src="/lupine.js/assets/doc/templates/fullstack-starter-windows-13-signed-in.png" width="360" alt="Windows 上的 Full-stack Starter，已登录"><br><sub>Windows</sub></td>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-starter-ios-1-home.png" width="200" alt="iOS 上的 Full-stack Starter：首页"><br><sub>iOS</sub></td>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-starter-android-11-dark.png" width="200" alt="Android 上的 Full-stack Starter，深色主题"><br><sub>Android</sub></td>
  </tr>
</table>

| 文件夹 | |
| --- | --- |
| `app/` | 应用；中文文字在 `app/src/shell/texts.ts`，示例故事在 `app/src/shell/stories.ts` |
| `web/src/index.tsx` | 网站：每个地址都是应用的网页版，由服务器渲染 |
| `web/src/admin` | `/admin` 下的管理页面，在 `lupine.json` 里是一个单独的入口（使用 `lupine.api/admin`） |
| `api/src/service` | API：路由在 `api.ts`；登录、验证码和资料在 `user-api.ts`；还有 `admin-api.ts`、`contact-api.ts` |

开始使用：

1. 在 `.env` 里设置 `CRYPTO_KEY`、`ADMIN_USER` / `ADMIN_PASS`、`DEV_ADMIN_USER` / `DEV_ADMIN_PASS`，发邮件需要 `SEND_EMAIL_USER` / `SEND_EMAIL_PASS`。密码要写哈希：用上方注释里的命令生成你自己密码的哈希。
2. `npm run dev`，打开 `/admin`，以 `DEV_ADMIN_USER` 登录，用 `api/resources/install.sqlite.sql`（或 `install.mysql.sql`）建表。
3. 在 `/login` 以 `ADMIN_USER` 登录：“我的”页面会出现“管理页面”。

管理页面只在网页上提供；在手机上，“管理页面”会在浏览器里打开网站。见[管理后台](../lupine.api/admin)。

## CMS Starter

页面在可视化设计器里做的网站，用的是 [lupine.cms](https://github.com/uuware/lupine.js/tree/main/packages/lupine.cms)：区块、按屏幕宽度的样式、多语言、数据（集合、列表、表单）和流程（提交表单、定时、webhook 时运行的步骤）。服务器先渲染页面，搜索引擎能看到文字；iOS、Android、macOS 和 Windows 应用显示同样的页面，用的是同样的区块，看过的页面离线时也能打开。

新网站自带示例页面（首页、博客、文档、后台、新闻、联系我们……）、文章（`/articles`：一个集合，带列表和每篇文章的页面），以及一个联系表单，它的流程检查留言并保存下来。

<table>
  <tr>
    <td><img src="/lupine.js/assets/doc/templates/cms-starter-web-1.png" width="360" alt="浏览器里的 CMS Starter：首页"><br><sub>网页</sub><br><img src="/lupine.js/assets/doc/templates/cms-starter-web-designer.png" width="360" alt="CMS Starter 的设计器：联系页面，选中了表单的一个字段"><br><sub>设计器（/admin）</sub></td>
    <td><img src="/lupine.js/assets/doc/templates/cms-starter-macos-3-article-zh.png" width="200" alt="macOS 上的 CMS Starter：一篇文章，深色主题"><br><sub>macOS</sub></td>
    <td><img src="/lupine.js/assets/doc/templates/cms-starter-android-2-articles-zh.png" width="200" alt="Android 上的 CMS Starter：文章列表"><br><sub>Android</sub></td>
  </tr>
</table>

| 文件夹 | |
| --- | --- |
| `app/src/app.tsx` | 网站做成的应用：每个路径都是 CMS 的一个页面；原生应用连接的服务器地址 |
| `web/src/index.tsx` | 网站：每个地址都是这个应用，由服务器渲染 |
| `web/src/admin` | `/admin` 下的后台：网站 › 页面（设计器）、数据、流程、导出 / 导入 |
| `web/src/canvas` | 设计器的画布（`/cms-canvas`）：正在编辑的页面，和访客看到的一样 |
| `api/src/service` | 服务器：`api.ts` 里 `/api/cms` 下的 CMS，`admin-login.ts` 里编辑者的登录 |
| `api/resources` | `site.cms.json`（有的话）：新网站用它开始，而不是用示例网站 |

开始使用：

1. 在 `.env` 里设置 `CRYPTO_KEY`、`ADMIN_USER` / `ADMIN_PASS`（网站的编辑者）、`DEV_ADMIN_USER` / `DEV_ADMIN_PASS`（开发者）。密码要写哈希：用上方注释里的命令生成你自己密码的哈希。
2. `npm run dev`。表在第一次用到时建立，示例网站在第一个请求时导入。
3. 打开 `/admin`，以 `ADMIN_USER` 登录。网站 › 页面：「设计」在设计器里打开页面，「发布」把它放到网站上。

想让新安装的网站一开始就是你自己的网站：在 网站 › 导出 / 导入 里下载（带上需要的记录和媒体文件），把文件放到 `api/resources`，命名为 `site.cms.json`。自己的区块、按钮调用的函数、页面的数据和流程的动作用代码写（`defineBlock`、`defineFunction`、`defineData`、`defineAction`；见应用里的 README）。原生应用从构建时 env 文件的 `WEB.API_BASE_URL` 取页面（应用商店的版本用 `.env.mobile`）。

CMS 怎么用（页面、设计器、数据、流程、会员、GitHub Pages）：[lupine.cms](../cms/overview)。

## 一个项目里放多个应用

`npx create-lupine --add-app other-app` 会从模板再加一个应用到现有项目里，见[开发与构建](dev-build)。
