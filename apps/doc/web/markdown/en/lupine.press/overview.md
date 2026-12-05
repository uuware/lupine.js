---
title: Overview
---

# lupine.press

`lupine.press` turns a folder of Markdown files into a documentation site: a home page, a sidebar, a table of contents, several languages, light and dark themes, a layout for phones. This site is made with it.

The same pages can also be an app. `PressApp` of `lupine.press/native` shows them with lupine.native, so one code base gives a web site and apps for iOS, Android, macOS and Windows:

```tsx
// app/src/app.tsx
import { PressApp } from 'lupine.press/native';
// made by the build from the files of app/markdown ("markdownEntryPoints" of lupine.json)
import { markdownConfig } from './markdown-built/markdown-config';

export const App = () => <PressApp data={markdownConfig} />;
```

```text
app/markdown/
  index.md              the languages
  en/index.md           the home page, title, nav, sidebar
  en/guide/started.md   -> /en/guide/started
  zh/...
```

How to write the pages and every key of the front matter: [Writing the pages](markdown).

## Start from a template

```bash
npx create-lupine@latest my-docs     # choose doc-starter or cv-starter
cd my-docs
npm install
npm run dev                          # the site, http://localhost:11080
npm run run-mac                      # the app; run-ios, run-android, run-exe
```

The page reloads when a Markdown file changes. Both templates use `PressApp`; they differ only in their Markdown.

| Template | What it is |
| --- | --- |
| `doc-starter` | documentation: a home page with `hero` and `features`, a top navigation, a sidebar with groups and a section of its own (`submenu`), English and Chinese |
| `cv-starter` | a CV: the first page is the CV, its parts (experience, projects, skills, education) are in the sidebar, English and Chinese |

`doc-starter` on macOS, Windows and the web:

<img src="/lupine.js/assets/doc/templates/doc-starter-macos-1-home.png" width="100%" alt="doc-starter on macOS: the home page">

<img src="/lupine.js/assets/doc/templates/doc-starter-windows-2-page.png" width="49%" alt="doc-starter on Windows: a page with the sidebar"> <img src="/lupine.js/assets/doc/templates/doc-starter-web-1.png" width="49%" alt="doc-starter on the web: the home page">

On iOS and Android: a page, the sidebar in its drawer, the Chinese pages, the dark theme:

<img src="/lupine.js/assets/doc/templates/doc-starter-ios-2-page.png" width="200" alt="doc-starter on iOS: a page"> <img src="/lupine.js/assets/doc/templates/doc-starter-ios-3-sidebar.png" width="200" alt="doc-starter on iOS: the sidebar"> <img src="/lupine.js/assets/doc/templates/doc-starter-android-4-chinese.png" width="200" alt="doc-starter on Android: Chinese"> <img src="/lupine.js/assets/doc/templates/doc-starter-android-5-dark.png" width="200" alt="doc-starter on Android: dark theme">

`cv-starter`:

<img src="/lupine.js/assets/doc/templates/cv-starter-macos-1-cv.png" width="49%" alt="cv-starter on macOS"> <img src="/lupine.js/assets/doc/templates/cv-starter-windows-2-experience.png" width="49%" alt="cv-starter on Windows: experience">

<img src="/lupine.js/assets/doc/templates/cv-starter-ios-1-cv.png" width="200" alt="cv-starter on iOS"> <img src="/lupine.js/assets/doc/templates/cv-starter-ios-3-chinese.png" width="200" alt="cv-starter on iOS: Chinese"> <img src="/lupine.js/assets/doc/templates/cv-starter-android-2-experience.png" width="200" alt="cv-starter on Android: experience"> <img src="/lupine.js/assets/doc/templates/cv-starter-android-4-dark.png" width="200" alt="cv-starter on Android: dark theme">

Live demos: [doc-starter](https://uuware.github.io/lupine-template-doc-starter/), [cv-starter](https://uuware.github.io/lupine-template-cv-starter/). More about the templates: [Templates](../guide/templates).

## Two ways to show the pages

Both read the same Markdown and the same front matter.

| | `PressApp` (`lupine.press/native`) | `PressPage` (`lupine.press`) |
| --- | --- | --- |
| Runs on | iOS, Android, macOS, Windows and the web | the web |
| Made of | lupine.native.core, lupine.native.components | lupine.web |
| The server | renders each page (search engines see the text) | sends an empty page; the browser renders it |
| Table of contents of a page | no | yes (`##` and `###`), beside the text or in a menu |
| `styles` of the front matter | no | yes |
| Used by | `doc-starter`, `cv-starter` | this site |

Choose `PressApp` for a new site. `PressPage` fits when the documentation is a part of a lupine.web site.

## As an app: PressApp

A template has these files in `app/src`:

| File | |
| --- | --- |
| `app.tsx` | `<PressApp data={markdownConfig} />` |
| `index.native.tsx` | `runApp(App)` from `lupine.native.core/native`: the app on iOS, Android, macOS, Windows |
| `index.web.tsx` | the app as a page: the site (`web/src/index.tsx`) and the page for GitHub Pages use it |
| `index.test.tsx` | the tests: `npm run native -- test macos --app=my-docs` |
| `markdown-built/` | made by the build, don't edit |

`lupine.json` of the project points the build at the Markdown and at the app:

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

What the app shows:

- **The header**: the `title` of the site (press it to go home), the `nav` links on wide windows, a button for the language (with more than one language), one for light and dark, one for `github-link`.
- **The sidebar**: beside the text on wide windows, in a drawer of the menu button on phones (the `nav` links are at its top there). It is hidden on a home page.
- **A page**: the HTML of the Markdown, drawn with native text views: headings, paragraphs, lists, tables, code, quotes, pictures. A home page (`layout: home`) shows `hero` and `features`, then its text.
- **Links**: a link to a page opens it, and the back button and the back gesture go back; other links open in the browser.
- **The language**: it follows the page (`/zh/...`); a new language opens the same page in that language if it exists, otherwise its home. The texts of the app itself (menu, language, theme) are in English, Chinese and Japanese.
- **The window title**: `title of the page | title of the site`.

`lupine-native` builds the Markdown before it bundles the app (if `lupine.api`, `marked` and `gray-matter` are installed, as in a project of create-lupine), so `npm run native -- ios --app=my-docs --run` always has the newest pages.

On the web, `web/src/index.tsx` makes the app the page of the site, and the server renders the page of each address:

```tsx
import { bindRouter, PageRouter, setDefaultPageTitle } from 'lupine.web';
import { AppPage } from '../../app/src/index.web';
import 'lupine.native.core/web/server';

setDefaultPageTitle('My Docs');

const pageRouter = new PageRouter();
pageRouter.use('*', AppPage, { keep: true });
bindRouter(pageRouter);
```

## As a web site: PressPage

`PressPage` is a page of lupine.web. Give it the data and put it in the router:

```tsx
import { bindRouter, bindTheme, PageRouter, setDefaultPageTitle } from 'lupine.web';
import { bindPressData, PressPage, pressThemes } from 'lupine.press';
import { markdownConfig } from './markdown-built/markdown-config';

bindTheme('light', pressThemes);
setDefaultPageTitle('My Docs');
bindPressData(markdownConfig);

const pageRouter = new PageRouter();
pageRouter.use('/demo', DemoPage); // pages of your own come before '*'
pageRouter.use('*', PressPage);
bindRouter(pageRouter);
```

with `"markdownEntryPoints": { "indir": "web/markdown", "outdir": "web/src/markdown-built" }` in `lupine.json`.

What it shows: a header with the title, `nav`, the languages, the themes of `bindTheme` and the GitHub link; the sidebar on the left (in a menu on tablets and phones); the page; "On this page" with the `##` and `###` headings on the right (in a menu on phones). The `styles` of the front matter are global CSS, for example the color of the active sidebar item, `--primary-accent-color`.

`pressThemes` are the light and dark themes of lupine.web with two more variables: `--press-border-color` and `--press-brand-color` (the hero name and the brand button).

## GitHub Pages

The templates have a second page for GitHub Pages, `https://<user>.github.io/<repository>/`, with no server:

| File | |
| --- | --- |
| `web/src/github-pj-name/index.tsx` | `start(container, '/github-pj-name')` of `app/src/index.web.tsx`: the app, its addresses below the folder |
| `web/src/github-pj-name/index.html` | the HTML page |
| `web/src/github-pj-name/404.html` | GitHub Pages answers unknown addresses with it; it sends them on to the app |
| `lupine.json` | a second entry of `webEntryPoints` with `"outdir": "/github-pj-name"`, and `copyFiles` for `404.html` and the assets |

1. Rename the folder `github-pj-name` and the name in these files to the name of your repository.
2. `npm run build`, then `npm run cp-docs`: it copies the page to `docs/`.
3. Commit and push. In the settings of the repository, Pages: the branch `main`, the folder `/docs`.

With `PressPage` it is the same idea: this site has a second entry, `web/src/lupine.js/index.tsx`, that adds `setPressSubDir('/lupine.js')` and `pageRouter.setSubDir('/lupine.js')`.

## Exports

| `lupine.press` | |
| --- | --- |
| `PressPage` | the page for `pageRouter.use('*', PressPage)` |
| `bindPressData(data)` | the data made by the build (`markdownConfig`) |
| `setPressSubDir(dir)` | the folder of the site, such as `/my-docs` (starts with `/`, no `/` at the end) |
| `pressThemes` | the light and dark themes for `bindTheme` |
| `pressLoad(url)` | opens a page of the site from code |
| `parseMarkdown(text)` | `{ data, content, html }` of a Markdown text (gray-matter and marked) |
| `PressLayout`, `PressFrame`, `PageHeader`, `PressSidemenu`, `PageHeading`, `LayoutHome`, `LangSwitcher` | the parts of `PressPage`, for a layout of your own |

| `lupine.press/native` | |
| --- | --- |
| `PressApp` | props `data` (the `markdownConfig`), `testID` |
| `PressData` | the type of the data |
| `pressLink(href)` | `{ page }` or `{ url }` of a link of the HTML |
| `pressPath(data, path, home)` | the key of the data for an address: `/en/guide/` is `/en/guide/index` |

See also: [Writing the pages](markdown), [Templates](../guide/templates), [The web target](../native/web-target).
