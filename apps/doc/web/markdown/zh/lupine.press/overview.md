---
title: 文档站
---

# lupine.press

`lupine.press` 把一个 Markdown 文件夹变成文档站：侧边栏、页内目录、多语言、明暗主题、手机布局。这个站点就是用它做的。

## 创建

```bash
npx create-lupine@latest my-docs
```

选择 `doc-starter` 模板，然后 `npm install`、`npm run dev`。修改 Markdown 后页面自动刷新。

## 应用的入口

```ts
import { bindRouter, bindTheme, PageRouter, setDefaultPageTitle } from 'lupine.web';
import { bindPressData, PressPage, pressThemes } from 'lupine.press';
import { markdownConfig } from './markdown-built/markdown-config';

bindTheme('light', pressThemes);
setDefaultPageTitle('My Documentation');
bindPressData(markdownConfig); // 构建时由 Markdown 生成

const pageRouter = new PageRouter();
pageRouter.use('*', PressPage);
bindRouter(pageRouter);
```

文件夹在 `lupine.json` 里指定：

```json
"markdownEntryPoints": {
  "indir": "web/markdown",
  "outdir": "web/src/markdown-built"
}
```

部署在子目录时（例如 GitHub Pages 的 `/my-docs/`），加上 `setPressSubDir('/my-docs')` 和 `pageRouter.setSubDir('/my-docs')`。

## 文件

```text
web/markdown/
  index.md           语言列表
  zh/index.md        首页、导航、侧边栏
  zh/guide/start.md  -> /zh/guide/start
  en/...
```

根目录的 `index.md`：

```yaml
---
lang:
  - title: English
    id: en
  - title: 简体中文
    id: zh
---
```

每种语言的 `index.md`：

```yaml
---
layout: home
title: My Docs
sidemenu-width: 260px
github-title: GitHub
github-link: https://github.com/me/my-docs
hero:
  name: My Docs
  text: Simple and fast
  tagline: ...
  actions:
    - theme: brand
      text: Start
      link: /en/guide/start
features:
  - title: Fast
    details: ...
nav:
  - text: Guide
    link: /en/guide/start
sidebar:
  - text: Guide
    items:
      - /en/guide/start
  - submenu: /en/reference
styles:
  ':root': { '--primary-accent-color': '#0ac92a' }
---
```

`sidebar` 的写法：

- `text` + `items`：一组链接，标题取自各页的 `title`。
- 只有 `items`：不分组。
- `submenu`：合并这个文件夹的 `index.md` 里的 `sidebar`。

只有被侧边栏引用的文件才会生成。页面之间用相对链接，如 `[列表](../essentials/list)`；`styles` 对所有页面有效。

## 组成

- `PressPage`：按 URL 找到页面内容并显示。
- `PressFrame`：页头、侧边栏、内容的布局。
- `pressLoad(url)`：在代码里跳转到另一页。

## 作为应用：iOS、Android、macOS、Windows 和网页

`lupine.press/native` 用 lupine.native 显示同样的页面：手机、桌面和网页一套代码。`npx create-lupine` 的 `doc-starter` 和 `cv-starter` 模板就是这样做的。

```tsx
// app/src/app.tsx（lupine.json 里 "nativeApp": "app"）
import { PressApp } from 'lupine.press/native';
import { markdownConfig } from './markdown-built/markdown-config';

export const App = () => <PressApp data={markdownConfig} />;
```

```json
"nativeApp": "app",
"markdownEntryPoints": { "indir": "app/markdown", "outdir": "app/src/markdown-built" }
```

它读同样的 front matter：语言、`title`、`nav`、`sidebar`、`github-link`、首页（`layout: home`、`hero`、`features`）。宽窗口上侧边栏在正文旁边，手机上是菜单按钮打开的抽屉；页头有语言、主题（浅色、深色）和 GitHub 链接。页面之间的链接打开那一页（返回按钮和手势回去），其他链接用浏览器打开。

`lupine-native` 构建应用之前也会构建 markdown（需要安装 `lupine.api`、`marked` 和 `gray-matter`）。在网页上，应用是站点的页面（服务器渲染，搜索引擎能看到文字，见[网页与 SSR](/zh/native/web-target)），或者是给 GitHub Pages 的静态页。
