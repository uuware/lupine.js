---
title: 概览
---

# lupine.press

`lupine.press` 把一个目录的 Markdown 文件变成文档站：首页、侧边栏、页内目录、多语言、浅色和深色主题、手机布局。本站就是用它做的。

同样的页面也可以是一个应用。`lupine.press/native` 的 `PressApp` 用 lupine.native 显示这些页面，所以一份代码就得到网站，以及 iOS、Android、macOS 和 Windows 应用：

```tsx
// app/src/app.tsx
import { PressApp } from 'lupine.press/native';
// 由构建根据 app/markdown 里的文件生成（lupine.json 的 "markdownEntryPoints"）
import { markdownConfig } from './markdown-built/markdown-config';

export const App = () => <PressApp data={markdownConfig} />;
```

```text
app/markdown/
  index.md              语言列表
  en/index.md           首页、标题、nav、sidebar
  en/guide/started.md   -> /en/guide/started
  zh/...
```

页面怎么写、front matter 的每个键：见 [编写页面](markdown)。

## 从模板开始

```bash
npx create-lupine@latest my-docs     # 选择 doc-starter 或 cv-starter
cd my-docs
npm install
npm run dev                          # 网站，http://localhost:11080
npm run run-mac                      # 应用；还有 run-ios、run-android、run-exe
```

修改 Markdown 文件后页面会自动刷新。两个模板都用 `PressApp`，区别只在 Markdown 内容。

| 模板 | 内容 |
| --- | --- |
| `doc-starter` | 文档：带 `hero` 和 `features` 的首页、顶部导航、带分组的侧边栏和一个独立小节（`submenu`），英文和中文 |
| `cv-starter` | 简历：第一页就是简历，各部分（经历、项目、技能、教育）在侧边栏里，英文和中文 |

`doc-starter` 在 macOS、Windows 和网页上：

<img src="/lupine.js/assets/doc/templates/doc-starter-macos-1-home.png" width="100%" alt="doc-starter，macOS：首页">

<img src="/lupine.js/assets/doc/templates/doc-starter-windows-2-page.png" width="49%" alt="doc-starter，Windows：带侧边栏的页面"> <img src="/lupine.js/assets/doc/templates/doc-starter-web-1.png" width="49%" alt="doc-starter，网页：首页">

在 iOS 和 Android 上：一个页面、抽屉里的侧边栏、中文页面、深色主题：

<img src="/lupine.js/assets/doc/templates/doc-starter-ios-2-page.png" width="200" alt="doc-starter，iOS：页面"> <img src="/lupine.js/assets/doc/templates/doc-starter-ios-3-sidebar.png" width="200" alt="doc-starter，iOS：侧边栏"> <img src="/lupine.js/assets/doc/templates/doc-starter-android-4-chinese.png" width="200" alt="doc-starter，Android：中文"> <img src="/lupine.js/assets/doc/templates/doc-starter-android-5-dark.png" width="200" alt="doc-starter，Android：深色主题">

`cv-starter`：

<img src="/lupine.js/assets/doc/templates/cv-starter-macos-1-cv.png" width="49%" alt="cv-starter，macOS"> <img src="/lupine.js/assets/doc/templates/cv-starter-windows-2-experience.png" width="49%" alt="cv-starter，Windows：经历">

<img src="/lupine.js/assets/doc/templates/cv-starter-ios-1-cv.png" width="200" alt="cv-starter，iOS"> <img src="/lupine.js/assets/doc/templates/cv-starter-ios-3-chinese.png" width="200" alt="cv-starter，iOS：中文"> <img src="/lupine.js/assets/doc/templates/cv-starter-android-2-experience.png" width="200" alt="cv-starter，Android：经历"> <img src="/lupine.js/assets/doc/templates/cv-starter-android-4-dark.png" width="200" alt="cv-starter，Android：深色主题">

在线演示：[doc-starter](https://uuware.github.io/lupine-template-doc-starter/)、[cv-starter](https://uuware.github.io/lupine-template-cv-starter/)。模板的更多介绍：[模板](../guide/templates)。

## 两种显示方式

两者读取同样的 Markdown 和同样的 front matter。

| | `PressApp`（`lupine.press/native`） | `PressPage`（`lupine.press`） |
| --- | --- | --- |
| 运行在 | iOS、Android、macOS、Windows 和网页 | 网页 |
| 基于 | lupine.native.core、lupine.native.components | lupine.web |
| 服务器 | 渲染每个页面（搜索引擎能看到正文） | 发送空页面，由浏览器渲染 |
| 页内目录 | 无 | 有（`##` 和 `###`），在正文旁边或菜单里 |
| front matter 的 `styles` | 不支持 | 支持 |
| 使用者 | `doc-starter`、`cv-starter` | 本站 |

新站点请选 `PressApp`。如果文档只是某个 lupine.web 网站的一部分，`PressPage` 更合适。

## 作为应用：PressApp

模板的 `app/src` 里有这些文件：

| 文件 | |
| --- | --- |
| `app.tsx` | `<PressApp data={markdownConfig} />` |
| `index.native.tsx` | `lupine.native.core/native` 的 `runApp(App)`：iOS、Android、macOS、Windows 上的应用 |
| `index.web.tsx` | 作为网页的应用：网站（`web/src/index.tsx`）和 GitHub Pages 页面都用它 |
| `index.test.tsx` | 测试：`npm run native -- test macos --app=my-docs` |
| `markdown-built/` | 由构建生成，不要手改 |

项目的 `lupine.json` 告诉构建 Markdown 和应用在哪里：

```json
{
  "nativeApp": "app",
  "markdownEntryPoints": {
    "indir": "app/markdown",
    "outdir": "app/src/markdown-built"
  },
  "watchFiles": ["app/markdown/**/*.md"]
}
```

应用显示的内容：

- **顶栏**：站点的 `title`（点击回到首页）、宽窗口上的 `nav` 链接、语言按钮（多于一种语言时）、浅色/深色切换按钮、`github-link` 按钮。
- **侧边栏**：宽窗口上在正文旁边，手机上在菜单按钮打开的抽屉里（`nav` 链接也放在抽屉顶部）。首页不显示侧边栏。
- **页面**：Markdown 生成的 HTML，用原生文本控件绘制：标题、段落、列表、表格、代码、引用、图片。首页（`layout: home`）先显示 `hero` 和 `features`，再显示正文。
- **链接**：指向站内页面的链接会打开该页面，返回键和返回手势可以回退；其他链接在浏览器中打开。
- **语言**：跟随页面（`/zh/...`）；切换语言时，如果同一页面有该语言版本就打开它，否则打开该语言的首页。应用自身的文字（目录、语言、主题）有英文、中文和日文。
- **窗口标题**：`页面标题 | 站点标题`。

`lupine-native` 在打包应用之前会先构建 Markdown（需要已安装 `lupine.api`、`marked` 和 `gray-matter`，create-lupine 生成的项目里都有），所以 `npm run native -- ios --app=my-docs --run` 总是带着最新的页面。

在网页上，`web/src/index.tsx` 把应用作为网站的页面，服务器为每个地址渲染页面：

```tsx
import { bindRouter, PageRouter, setDefaultPageTitle } from 'lupine.web';
import { AppPage } from '../../app/src/index.web';
import 'lupine.native.core/web/server';

setDefaultPageTitle('My Docs');

const pageRouter = new PageRouter();
pageRouter.use('*', AppPage, { keep: true });
bindRouter(pageRouter);
```

## 作为网站：PressPage

`PressPage` 是 lupine.web 的一个页面。把数据交给它，再放进路由：

```tsx
import { bindRouter, bindTheme, PageRouter, setDefaultPageTitle } from 'lupine.web';
import { bindPressData, PressPage, pressThemes } from 'lupine.press';
import { markdownConfig } from './markdown-built/markdown-config';

bindTheme('light', pressThemes);
setDefaultPageTitle('My Docs');
bindPressData(markdownConfig);

const pageRouter = new PageRouter();
pageRouter.use('/demo', DemoPage); // 自己的页面放在 '*' 之前
pageRouter.use('*', PressPage);
bindRouter(pageRouter);
```

`lupine.json` 里写 `"markdownEntryPoints": { "indir": "web/markdown", "outdir": "web/src/markdown-built" }`。

显示的内容：顶栏有标题、`nav`、语言、`bindTheme` 的主题和 GitHub 链接；左边是侧边栏（平板和手机上在菜单里）；中间是页面；右边是“On this page”，列出 `##` 和 `###` 标题（手机上在菜单里）。front matter 的 `styles` 是全局 CSS，例如侧边栏当前项的颜色 `--primary-accent-color`。

`pressThemes` 是 lupine.web 的浅色和深色主题，多了两个变量：`--press-border-color` 和 `--press-brand-color`（hero 名称和主按钮）。

## GitHub Pages

模板还有一个给 GitHub Pages 用的页面，地址是 `https://<user>.github.io/<repository>/`，不需要服务器：

| 文件 | |
| --- | --- |
| `web/src/github-pj-name/index.tsx` | 调用 `app/src/index.web.tsx` 的 `start(container, '/github-pj-name')`：应用的地址都在这个目录下 |
| `web/src/github-pj-name/index.html` | HTML 页面 |
| `web/src/github-pj-name/404.html` | GitHub Pages 用它回应未知地址，它再把地址转给应用 |
| `lupine.json` | `webEntryPoints` 的第二项 `"outdir": "/github-pj-name"`，以及复制 `404.html` 和资源的 `copyFiles` |

1. 把目录 `github-pj-name` 以及这些文件里的这个名字改成你的仓库名。
2. `npm run build`，然后 `npm run cp-docs`：把页面复制到 `docs/`。
3. 提交并推送。在仓库设置的 Pages 里选择分支 `main`、目录 `/docs`。

`PressPage` 的做法相同：本站有第二个入口 `web/src/lupine.js/index.tsx`，多了 `setPressSubDir('/lupine.js')` 和 `pageRouter.setSubDir('/lupine.js')`。

## 导出

| `lupine.press` | |
| --- | --- |
| `PressPage` | 用于 `pageRouter.use('*', PressPage)` 的页面 |
| `bindPressData(data)` | 构建生成的数据（`markdownConfig`） |
| `setPressSubDir(dir)` | 站点所在目录，例如 `/my-docs`（以 `/` 开头，结尾不带 `/`） |
| `pressThemes` | 给 `bindTheme` 用的浅色和深色主题 |
| `pressLoad(url)` | 在代码里打开站内页面 |
| `parseMarkdown(text)` | 一段 Markdown 的 `{ data, content, html }`（gray-matter 和 marked） |
| `PressLayout`、`PressFrame`、`PageHeader`、`PressSidemenu`、`PageHeading`、`LayoutHome`、`LangSwitcher` | `PressPage` 的组成部分，用于自己的布局 |

| `lupine.press/native` | |
| --- | --- |
| `PressApp` | 属性 `data`（`markdownConfig`）、`testID` |
| `PressData` | 数据的类型 |
| `pressLink(href)` | HTML 中一个链接的 `{ page }` 或 `{ url }` |
| `pressPath(data, path, home)` | 地址对应的数据键：`/en/guide/` 对应 `/en/guide/index` |

另见：[编写页面](markdown)、[模板](../guide/templates)、[网页目标](../native/web-target)。
