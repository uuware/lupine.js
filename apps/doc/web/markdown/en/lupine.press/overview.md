---
title: Documentation sites
---

# lupine.press

`lupine.press` turns a folder of Markdown into a documentation site: side bar, table of contents, several languages, light and dark theme, mobile layout. This site is made with it.

## Create

```bash
npx create-lupine@latest my-docs
```

Choose the template `doc-starter`, then `npm install` and `npm run dev`. The page reloads when Markdown changes.

## The app

```ts
import { bindRouter, bindTheme, PageRouter, setDefaultPageTitle } from 'lupine.web';
import { bindPressData, PressPage, pressThemes } from 'lupine.press';
import { markdownConfig } from './markdown-built/markdown-config';

bindTheme('light', pressThemes);
setDefaultPageTitle('My Documentation');
bindPressData(markdownConfig); // made of the Markdown by the build

const pageRouter = new PageRouter();
pageRouter.use('*', PressPage);
bindRouter(pageRouter);
```

The folders are set in `lupine.json`:

```json
"markdownEntryPoints": {
  "indir": "web/markdown",
  "outdir": "web/src/markdown-built"
}
```

In a subfolder (such as `/my-docs/` of GitHub Pages), add `setPressSubDir('/my-docs')` and `pageRouter.setSubDir('/my-docs')`.

## Files

```text
web/markdown/
  index.md           list of languages
  zh/index.md        home page, navigation, side bar
  zh/guide/start.md  -> /zh/guide/start
  en/...
```

`index.md` in the root:

```yaml
---
lang:
  - title: English
    id: en
  - title: 简体中文
    id: zh
---
```

`index.md` of a language:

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

In `sidebar`:

- `text` + `items`: a group of links; their names are the `title` of the pages.
- only `items`: without a group.
- `submenu`: the `sidebar` in `index.md` of that folder.

Only files that a side bar refers to are built. Pages link to each other with relative links, such as `[Lists](../essentials/list)`; `styles` hold for all pages.

## Parts

- `PressPage`: finds the content for the URL and shows it.
- `PressFrame`: the layout of header, side bar and content.
- `pressLoad(url)`: goes to another page in code.

## As an app: iOS, Android, macOS, Windows and the web

`lupine.press/native` shows the same pages with lupine.native: one code base for the phones, the desktops and the web. The templates `doc-starter` and `cv-starter` of `npx create-lupine` are made like this.

```tsx
// app/src/app.tsx ("nativeApp": "app" in lupine.json)
import { PressApp } from 'lupine.press/native';
import { markdownConfig } from './markdown-built/markdown-config';

export const App = () => <PressApp data={markdownConfig} />;
```

```json
"nativeApp": "app",
"markdownEntryPoints": { "indir": "app/markdown", "outdir": "app/src/markdown-built" }
```

It reads the same front matter: the languages, `title`, `nav`, `sidebar`, `github-link`, the home page (`layout: home`, `hero`, `features`). The sidebar is beside the text on wide windows and a drawer of the menu button on phones; the header has the language, the theme (light, dark) and the link to GitHub. Links between pages open the page (the back button and the gesture go back), other links the browser.

`lupine-native` builds the markdown, too, before it builds the app (with `lupine.api`, `marked` and `gray-matter` installed). On the web the app is the page of the site (rendered on the server, so search engines see the text, see [The web and SSR](/en/native/web-target)), or a static page for GitHub Pages.
