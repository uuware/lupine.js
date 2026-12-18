---
title: 编写页面
---

# 编写页面

一个站点就是一个目录的 Markdown 文件，每个文件带 YAML front matter。构建（`lupine-build`，应用则是 `lupine-native`）把它们变成 HTML 和一个数据文件 `markdown-config.ts`，由 `PressApp` 和 `PressPage` 显示。

```text
app/markdown/                 markdownEntryPoints 的 "indir"
  index.md                    语言列表
  en/
    index.md                  该语言的首页：title、nav、sidebar、首页内容
    guide/
      started.md              /en/guide/started
      install.md              /en/guide/install
    reference/
      index.md                这一节的侧边栏（配合 submenu 使用）
      api.md                  /en/reference/api
  zh/
    index.md
    ...
```

页面的地址就是去掉 `.md` 的路径。`en/index.md` 是 `/en/index`，`/en` 和 `/en/` 也会打开它。

## 语言：index.md

最上层的 `index.md` 列出语言，第一个是默认语言。

```yaml
---
lang:
  - title: English
    id: en
  - title: 简体中文
    id: zh
---
```

| 键 | 含义 |
| --- | --- |
| `lang` | 语言列表：`title` 显示在语言菜单里，`id` 是目录名 |

每种语言一个目录，里面有一个 `index.md`。各语言的页面路径相同（`/en/guide/started`、`/zh/guide/started`），切换语言时才能打开同一页面。

## 语言首页：zh/index.md

对整个站点（某一种语言）有效的设置都写在 `<lang>/index.md` 的 front matter 里：

```yaml
---
layout: home
title: 我的文档
sidemenu-width: 260px
github-title: 在 GitHub 上查看
github-link: https://github.com/me/my-docs

hero:
  name: 我的文档
  text: 用 Markdown 写文档
  tagline: 网页、iOS、Android、macOS 和 Windows。
  actions:
    - theme: brand
      text: 开始
      link: /zh/guide/started
    - theme: alt
      text: GitHub
      link: https://github.com/me/my-docs

features:
  - title: Markdown
    details: 每个页面都是一个 Markdown 文件。
  - title: 多语言
    details: 每种语言一个目录。

nav:
  - text: 指南
    link: /zh/guide/started
  - text: 参考
    link: /zh/reference/api

sidebar:
  - text: 指南
    items:
      - /zh/guide/started
      - /zh/guide/install
  - submenu: /zh/reference

styles:
  ':root': { '--primary-accent-color': '#0ac92a' }
---
```

| 键 | 使用者 | 含义 |
| --- | --- | --- |
| `title` | 两者 | 顶栏里的站点名称；应用里也用于窗口标题 |
| `nav` | 两者 | 顶栏链接：`text`、`link`，以及 `target`（网页，例如 `_blank`）。没有 `text` 时使用目标页面的 `title` |
| `sidebar` | 两者 | 该语言所有页面的侧边栏，见下文 |
| `lang` | 网页 | `title`：语言菜单里这个语言的名字，代替顶层 `index.md` 里的名字 |
| `github-link` | 两者 | 顶栏里的 GitHub 按钮 |
| `github-title` | 网页 | GitHub 按钮的提示文字 |
| `sidemenu-width` | 两者 | 侧边栏宽度，默认 `260px`（网页）和 270（应用） |
| `styles` | 网页 | 全局 CSS：选择器及其属性 |
| `layout`、`hero`、`features` | 两者 | 首页，见下文 |

`PressPage` 的主题菜单列出 `bindTheme` 的主题；`PressApp` 有一个浅色/深色按钮。两者都不需要额外的键。

## 首页

`layout: home` 让一个页面成为首页。通常是 `<lang>/index.md`，但任何页面都可以用。

| 键 | 含义 |
| --- | --- |
| `layout` | `home` |
| `hero.name` | 大号名称 |
| `hero.text` | 名称下面的一行 |
| `hero.tagline` | 再下面的一句话 |
| `hero.actions` | 按钮：`text`、`link`、`theme`（`brand` 是主按钮，`alt` 是普通按钮） |
| `features` | 卡片：`title`、`details` |

在网页上，首页没有侧边栏，只显示 `hero` 和 `features`，所以一定要写 `hero`。在应用里，卡片下面还会显示该页面的 Markdown 正文。`cv-starter` 的简历没有 `layout`：它的 `zh/index.md` 是带侧边栏的普通页面。

## 侧边栏

`sidebar` 是一个列表，每一项是下面之一：

| 项 | 含义 |
| --- | --- |
| `/zh/guide/started` | 指向一个页面，文字是该页面的 `title` |
| `{ text, link }` | 自定义文字的链接 |
| `{ text, items }` | 分组：一个小标题和它下面的项（分组可以嵌套） |
| `{ items }` | 不带小标题的若干项 |
| `{ submenu: /zh/reference }` | 把 `/zh/reference/index.md` 的 `sidebar` 放在这里；那个文件有 `title` 时，它成为以该 title 为小标题的分组 |

页面要写完整路径，以语言开头。`index.md` 要写成 `/zh/reference/index`，不要只写目录。

一节内容可以在自己的 `index.md` 里维护列表，语言首页就能保持简短：

```yaml
---
title: 参考
sidebar:
  - items:
      - /zh/reference/api
      - /zh/reference/config
---

# 参考

有人打开 /zh/reference 时显示的正文。
```

**只有侧边栏里出现的页面才会被构建**，再加上 `index.md` 和 `<lang>/index.md`。没有被任何侧边栏（或 submenu）引用的文件不在站点里，指向它的 `nav` 链接会显示“找不到”。

## 页面

```markdown
---
title: 快速开始
---

# 快速开始

正文……

## 安装

……
```

| 键 | 含义 |
| --- | --- |
| `title` | 页面在侧边栏和 `nav` 里的文字；应用里也用于窗口标题（页面标题在前，站点标题在后）。页面的 `#` 标题可以和它不同 |
| `layout` | `home` 表示首页，见上文 |

`##` 和 `###` 标题组成 `PressPage` 的页内目录（“On this page”）。每个标题根据文字生成 id：转成小写，字母、数字、`_` 和汉字以外的连续字符变成 `-`。`## 安装 App` 的 id 是 `#安装-app`。

front matter 里可以写其他键，它们会保留在数据里，但 `PressApp` 和 `PressPage` 都不使用。

## 链接

```markdown
[安装](install)                     同一目录下的 install 页面
[列表](../essentials/list)          另一个目录里的页面
[列表](/zh/essentials/list)         同上，从根路径写
[GitHub](https://github.com/me)     其他网站
```

- 链接不要带 `.md`。相对链接相对于当前页面所在的目录。
- 构建会把指向站内页面的链接改成 `javascript:lpPressLoad('/zh/essentials/list')`：网站不重新加载整个文档就能打开页面，应用则把它作为新的一屏打开。
- 以 `http`、`#` 或 `javascript:` 开头的链接保持不变。在应用里，`http(s):`、`mailto:` 和 `tel:` 链接会打开浏览器或对应的程序。

## 图片

```markdown
![首页](/assets/home.png)

<img src="/assets/phone.png" width="240" alt="手机上">
```

- 地址原样使用。把图片放在 `lupine.json` 的 `copyFiles` 会复制到站点里的目录，例如 `web/assets`（地址是 `/assets/...`）。
- 放在子目录里的站点（GitHub Pages）需要在路径里带上目录名。本站把图片放在 `web/src/lupine.js/assets`，复制到 `/lupine.js/assets`，所有地方都写 `/lupine.js/assets/...`，这样同一个地址在服务器和 GitHub Pages 上都能用。
- iOS、Android、macOS 和 Windows 应用只能加载完整地址（`https://...`）的图片。站点路径在设备上不存在，应用会改为显示 `alt` 文字。
- `<img>` 的 `width`（`240`、`240px`、`50%`）在网页和应用里都有效，最宽到正文的宽度。同一行的几张图片、表格里的图片、下面带 `<br><sub>说明</sub>` 的图片都并排显示，屏幕窄时一起缩小。

## 代码

带语言名的代码块：

````markdown
```tsx
import { PressApp } from 'lupine.press/native';
```
````

代码显示在一个等宽字体的框里，没有语法着色。在应用里，过长的行可以横向滚动。

## 支持的 Markdown

HTML 由 [marked](https://marked.js.org) 按 GitHub Flavored Markdown 生成：

| | |
| --- | --- |
| 标题、段落、**粗体**、*斜体*、`代码` | 支持 |
| 列表、编号列表、任务列表（`- [x]`） | 支持 |
| 表格（含对齐） | 支持 |
| ~~删除线~~、自动链接 | 支持 |
| 引用、分隔线 | 支持 |
| 内嵌 HTML（`<img>`、`<table>`、`<br>`、`<sub>`） | 网页上支持；应用显示其中的文字、图片（按它的宽度）、表格和列表，忽略样式和脚本 |
| GitHub 提示块（`> [!NOTE]`）、mermaid、数学公式、`:::` 容器 | 不支持：提示块只是普通引用，文字里带着 `[!NOTE]` |

## 构建过程

`lupine.json` 的 `markdownEntryPoints` 指定目录：

```json
"markdownEntryPoints": { "indir": "app/markdown", "outdir": "app/src/markdown-built" }
```

1. 先读 `index.md`（语言），再读每种语言的 `<lang>/index.md`，然后是它们侧边栏里的每个页面和 `submenu`。
2. 每个页面在 `outdir` 里生成一个 `.html` 文件，只有 Markdown 更新过才重新写入。
3. `markdown-config.ts` 按地址保存 HTML、front matter（侧边栏已展开并填上各页面的标题）和标题列表。

`npm run dev` 在打包前先构建 Markdown，`watchFiles` 里的文件变化时再次构建；`lupine-native` 在每次打包应用前构建。不要手改 `outdir`，也可以不把它提交到 Git：它随时会重新生成。

另见：[概览](overview)、[模板](../guide/templates)。
