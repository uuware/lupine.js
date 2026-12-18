---
title: Writing the pages
---

# Writing the pages

A site is a folder of Markdown files with YAML front matter. The build (`lupine-build`, and `lupine-native` for the apps) turns it into HTML and one file of data, `markdown-config.ts`, that `PressApp` and `PressPage` show.

```text
app/markdown/                 "indir" of markdownEntryPoints
  index.md                    the languages
  en/
    index.md                  the home of the language: title, nav, sidebar, home page
    guide/
      started.md              /en/guide/started
      install.md              /en/guide/install
    reference/
      index.md                the sidebar of the section (used with submenu)
      api.md                  /en/reference/api
  zh/
    index.md
    ...
```

The address of a page is its path without `.md`. `en/index.md` is `/en/index`, and `/en` and `/en/` open it.

## The languages: index.md

The `index.md` at the top lists the languages. The first one is the default.

```yaml
---
lang:
  - title: English
    id: en
  - title: 简体中文
    id: zh
---
```

| Key | Meaning |
| --- | --- |
| `lang` | the languages: `title` is shown in the language menu, `id` is the name of the folder |

Each language has a folder with an `index.md`. The pages of the languages have the same paths (`/en/guide/started`, `/zh/guide/started`), so that a change of language can open the same page.

## The home of a language: en/index.md

Everything that holds for the whole site in one language is in the front matter of `<lang>/index.md`:

```yaml
---
layout: home
title: My Docs
sidemenu-width: 260px
github-title: View on GitHub
github-link: https://github.com/me/my-docs

hero:
  name: My Docs
  text: Documentation from Markdown
  tagline: For the web, iOS, Android, macOS and Windows.
  actions:
    - theme: brand
      text: Get Started
      link: /en/guide/started
    - theme: alt
      text: GitHub
      link: https://github.com/me/my-docs

features:
  - title: Markdown
    details: Every page is a Markdown file.
  - title: Languages
    details: One folder per language.

nav:
  - text: Guide
    link: /en/guide/started
  - text: Reference
    link: /en/reference/api

sidebar:
  - text: Guide
    items:
      - /en/guide/started
      - /en/guide/install
  - submenu: /en/reference

styles:
  ':root': { '--primary-accent-color': '#0ac92a' }
---
```

| Key | Read by | Meaning |
| --- | --- | --- |
| `title` | both | the name of the site in the header; in the app also in the window title |
| `nav` | both | links in the header: `text`, `link`, and `target` (web, for example `_blank`). Without `text` the `title` of the linked page is used |
| `sidebar` | both | the sidebar of all pages of the language, see below |
| `lang` | web | `title`: the name of this language in the language menu, instead of the one in the top `index.md` |
| `github-link` | both | a GitHub button in the header |
| `github-title` | web | the tooltip of the GitHub button |
| `sidemenu-width` | both | the width of the sidebar, default `260px` (web) and 270 (app) |
| `styles` | web | global CSS: selectors and their properties |
| `layout`, `hero`, `features` | both | the home page, see below |

`PressPage` shows the theme menu with the themes of `bindTheme`; `PressApp` has a light/dark button. Neither needs a key for it.

## The home page

`layout: home` turns a page into a home page. It usually is `<lang>/index.md`, but any page may have it.

| Key | Meaning |
| --- | --- |
| `layout` | `home` |
| `hero.name` | the large name |
| `hero.text` | the line under it |
| `hero.tagline` | a sentence under that |
| `hero.actions` | buttons: `text`, `link`, `theme` (`brand` is the main button, `alt` a plain one) |
| `features` | cards: `title`, `details` |

On the web a home page has no sidebar and shows only `hero` and `features`, so give it a `hero`. In the app the Markdown text of the page follows the cards. The CV of `cv-starter` has no `layout`: its `en/index.md` is an ordinary page with a sidebar.

## The sidebar

`sidebar` is a list. Each item is one of these:

| Item | Meaning |
| --- | --- |
| `/en/guide/started` | a link to a page; its text is the `title` of that page |
| `{ text, link }` | a link with its own text |
| `{ text, items }` | a group: a heading and the items under it (groups may contain groups) |
| `{ items }` | items without a heading |
| `{ submenu: /en/reference }` | the `sidebar` of `/en/reference/index.md` is put here; with a `title` in that file it becomes a group with that title |

Write the full path of a page, beginning with the language. For an `index.md` write `/en/reference/index`, not the folder.

A section keeps its own list in its `index.md`, so that the home of the language stays short:

```yaml
---
title: Reference
sidebar:
  - items:
      - /en/reference/api
      - /en/reference/config
---

# Reference

The body of the page, if someone opens /en/reference.
```

**Only the pages of a sidebar are built**, together with `index.md` and `<lang>/index.md`. A file that no sidebar (or submenu) names is not in the site, and a `nav` link to it leads to "not found".

## A page

```markdown
---
title: Getting started
---

# Getting started

Text ...

## Install

...
```

| Key | Meaning |
| --- | --- |
| `title` | the text of the page in the sidebar and in `nav`; in the app also the window title (the title of the page, then that of the site). The `#` heading of the page may differ from it |
| `layout` | `home` for a home page, see above |

The headings `##` and `###` are the table of contents ("On this page") of `PressPage`. Each heading gets an id from its text: lower case, and every run of characters other than letters, digits, `_` and Chinese characters becomes `-`. `## Install the app` is `#install-the-app`.

Other keys of the front matter are allowed and kept in the data, but neither `PressApp` nor `PressPage` uses them.

## Links

```markdown
[Install](install)                 the page install in the same folder
[Lists](../essentials/list)        a page in another folder
[Lists](/en/essentials/list)       the same, from the root
[GitHub](https://github.com/me)    another site
```

- Write links without `.md`. A relative link is relative to the folder of the page.
- The build turns links to pages into `javascript:lpPressLoad('/en/essentials/list')`: the site opens the page without loading the document again, and the app opens it as a screen of its own.
- Links that start with `http`, `#` or `javascript:` stay as they are. In the app, `http(s):`, `mailto:` and `tel:` links open the browser or the program for them.

## Pictures

```markdown
![The home page](/assets/home.png)

<img src="/assets/phone.png" width="240" alt="On a phone">
```

- The address is used as it is. Put the pictures in a folder that `copyFiles` of `lupine.json` copies into the site, such as `web/assets` (served at `/assets/...`).
- A site in a folder (GitHub Pages) needs the folder in the path. This site keeps its pictures in `web/src/lupine.js/assets`, copies them to `/lupine.js/assets` and writes `/lupine.js/assets/...` everywhere, so the same address works on the server and on GitHub Pages.
- The apps on iOS, Android, macOS and Windows load pictures with a full address (`https://...`). A path of the site is not on the device; the app shows the `alt` text instead.
- `width` of an `<img>` (`240`, `240px`, `50%`) holds on the web and in the app, at most the width of the text. Pictures in one line, in a table or with `<br><sub>a note</sub>` under them stay side by side, smaller on a narrow screen.

## Code

Fenced code blocks with a language:

````markdown
```tsx
import { PressApp } from 'lupine.press/native';
```
````

The code is shown in a box in a monospace font, without colors. In the app a long line scrolls sideways.

## What Markdown is supported

The HTML is made by [marked](https://marked.js.org) with GitHub Flavored Markdown:

| | |
| --- | --- |
| headings, paragraphs, **bold**, *italic*, `code` | yes |
| lists, numbered lists, task lists (`- [x]`) | yes |
| tables, with alignment | yes |
| ~~strikethrough~~, autolinks | yes |
| blockquotes, horizontal rules | yes |
| inline HTML (`<img>`, `<table>`, `<br>`, `<sub>`) | yes on the web; the app shows the text, pictures (with their width), tables and lists of it and ignores styles and scripts |
| GitHub alerts (`> [!NOTE]`), mermaid, math, `:::` containers | no: an alert is an ordinary blockquote with the text `[!NOTE]` |

## How the build works

`markdownEntryPoints` in `lupine.json` names the folders:

```json
"markdownEntryPoints": { "indir": "app/markdown", "outdir": "app/src/markdown-built" }
```

1. It reads `index.md` (the languages), then `<lang>/index.md` of each language, then every page and `submenu` of their sidebars.
2. Each page becomes an `.html` file in `outdir`, written again only when its Markdown is newer.
3. `markdown-config.ts` holds, for each address, the HTML, the front matter (with the sidebars already flattened and given the titles of their pages) and the headings.

`npm run dev` builds the Markdown before the bundles and again whenever a file of `watchFiles` changes; `lupine-native` builds it before each app. Don't edit `outdir`, and keep it out of Git if you like: it is made again.

See also: [Overview](overview), [Templates](../guide/templates).
