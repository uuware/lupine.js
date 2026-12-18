---
title: Templates
---

# Templates

`npx create-lupine@latest my-app` makes a project from one of six templates. Each is an app for the web, iOS, Android, macOS and Windows from one code base (lupine.native), with a site that serves the web version of it (lupine.web) and a server (lupine.api).

| Template | `--template=` | What it is | API |
| --- | --- | --- | --- |
| [Doc Starter](#doc-starter) | `doc-starter` | a documentation site from Markdown | default |
| [CV Starter](#cv-starter) | `cv-starter` | a CV from Markdown | default |
| [Responsive Starter](#responsive-starter) | `responsive-starter-tabs`, `responsive-starter-sidemenu` | an app with tabs or a side menu, data on the device | default |
| [Full-stack Notes](#full-stack-notes) | `fullstack-note` | an app with accounts and notes on the server | `api/` |
| [Full-stack Starter](#full-stack-starter) | `fullstack-starter` | an app with accounts, an API, admin pages and a database | `api/` |
| [CMS Starter](#cms-starter) | `cms-starter` | a site made in a designer (lupine.cms), with data and flows; the same pages as an app | `api/` |

"default" means the template has no `api/` folder: the server is the default one of lupine-build, which serves the web files and renders the pages on the server. Add `api/src/index.ts` and `"apiEntryPoint"` in `lupine.json` for routes of your own (see [The project](project)).

## What every template has

```text
apps/my-app/
  app/             the app (lupine.native): package.json with "lupineNative", src/
  web/             the page of the site: web/src/index.tsx imports the web version of the app
  web/src/github-pj-name/   a copy of the app for GitHub Pages (not in the CMS Starter)
  api/             the API (full-stack templates and the CMS Starter)
  lupine.json      what lupine-build builds
```

- The site: `npm run dev`. The server renders the page of the address with the theme and the language of the cookies; then the app starts in the browser and the address bar follows its pages.
- The apps: `npm run run-mac`, `run-ios`, `run-android`, `run-exe`, or `npm run native -- <platform> --app=my-app --run`. The builds go to `dist/native/<name of app/package.json>/<platform>`.
- The app alone as a static page, without the server: `npm run native -- web --app=my-app --watch`.
- Tests that run in the real app: `npm run native -- test macos --app=my-app` (`app/src/index.test.tsx`).
- Name and id of the app: `lupineNative` in `app/package.json`. create-lupine sets `com.example.<name>`; change it to yours.

### GitHub Pages

The templates other than the CMS Starter (whose pages come from its server) have a copy for GitHub Pages in `web/src/github-pj-name`: the app alone, as a static page. The CMS Starter puts chosen pages there with [Export as a static site](../cms/static) in its admin instead. The full-stack ones work there without their server, so sign-in and the notes or stories that need the API only say that there is no server.

```bash
npm run build
npm run cp-docs      # copies dist/server_root/my-app_web/github-pj-name to docs/
```

In the settings of the repository, choose Pages from the `docs` folder. `github-pj-name` is the name of the repository in the address (`https://<user>.github.io/<repository>/`): rename the folder and the paths in its `index.tsx`, `index.html`, `404.html` and in `lupine.json` to the name of yours. `404.html` sends addresses that GitHub doesn't know back to the app, which opens that page.

## Doc Starter

A documentation site from Markdown files: a home page, a sidebar made from the folders, several languages (`app/markdown/en`, `app/markdown/zh`), light and dark themes. The server renders each page, so search engines see the text. [Demo](https://uuware.github.io/lupine-template-doc-starter/)

<table>
  <tr>
    <td><img src="/lupine.js/assets/doc/templates/doc-starter-macos-1-home.png" width="360" alt="Doc Starter on macOS: the home page"><br><sub>macOS</sub><br><img src="/lupine.js/assets/doc/templates/doc-starter-web-1.png" width="360" alt="Doc Starter in a browser"><br><sub>web</sub></td>
    <td><img src="/lupine.js/assets/doc/templates/doc-starter-ios-3-sidebar.png" width="200" alt="Doc Starter on iOS: the sidebar"><br><sub>iOS</sub></td>
    <td><img src="/lupine.js/assets/doc/templates/doc-starter-android-5-dark.png" width="200" alt="Doc Starter on Android, dark theme"><br><sub>Android</sub></td>
  </tr>
</table>

| Folder | |
| --- | --- |
| `app/markdown` | the pages. `index.md` lists the languages; `<lang>/index.md` has the title, `nav`, `sidebar`, `github-link` and the home page (`layout: home`, `hero`, `features`) |
| `app/src/app.tsx` | `PressApp` of `lupine.press/native` with the pages that the build makes from the Markdown (`app/src/markdown-built`, generated: don't edit) |
| `web/src/index.tsx` | the page of the site, with the app in it |

`"markdownEntryPoints"` in `lupine.json` turns the Markdown into pages; `npm run dev` does it again when a `.md` file changes. More in [lupine.press](../lupine.press/overview).

## CV Starter

A CV written in Markdown: several languages, light and dark themes, its parts in a sidebar. Built like Doc Starter. [Demo](https://uuware.github.io/lupine-template-cv-starter/)

<table>
  <tr>
    <td><img src="/lupine.js/assets/doc/templates/cv-starter-macos-1-cv.png" width="360" alt="CV Starter on macOS"><br><sub>macOS</sub><br><img src="/lupine.js/assets/doc/templates/cv-starter-windows-2-experience.png" width="360" alt="CV Starter on Windows: experience"><br><sub>Windows</sub></td>
    <td><img src="/lupine.js/assets/doc/templates/cv-starter-ios-3-chinese.png" width="200" alt="CV Starter on iOS, in Chinese"><br><sub>iOS</sub></td>
    <td><img src="/lupine.js/assets/doc/templates/cv-starter-android-4-dark.png" width="200" alt="CV Starter on Android, dark theme"><br><sub>Android</sub></td>
  </tr>
</table>

| Folder | |
| --- | --- |
| `app/markdown` | the CV. `index.md` lists the languages; `<lang>/index.md` is the first page, with the title and the `sidebar` of the other parts (`01-experience`, `02-projects` ...) |
| `app/src/app.tsx` | `PressApp` of `lupine.press/native` with the generated pages |
| `web/src/index.tsx` | the page of the site, with the app in it |

## Responsive Starter

An app that feels like a phone app and works on wide windows too: notes kept on the device (search, editing, colors, drag to sort), finance, tools, a "Mine" page with settings (theme, language, the menu), about and premium pages. [Demo](https://uuware.github.io/lupine-template-responsive-starter/)

<table>
  <tr>
    <td><img src="/lupine.js/assets/doc/templates/responsive-starter-windows-8-finance.png" width="360" alt="Responsive Starter on Windows: finance"><br><sub>Windows</sub><br><img src="/lupine.js/assets/doc/templates/responsive-starter-macos-3-notes.png" width="360" alt="Responsive Starter on macOS: notes"><br><sub>macOS</sub></td>
    <td><img src="/lupine.js/assets/doc/templates/responsive-starter-ios-14-drawer.png" width="200" alt="Responsive Starter on iOS: the side menu"><br><sub>iOS</sub></td>
    <td><img src="/lupine.js/assets/doc/templates/responsive-starter-android-8-finance.png" width="200" alt="Responsive Starter on Android: finance"><br><sub>Android</sub></td>
  </tr>
</table>

Two layouts, chosen by the template name (`responsive-starter-tabs` or `responsive-starter-sidemenu`): it sets `const DEFAULT_LAYOUT = 'tabs';` in `app/src/app.tsx`. The user can switch in Settings > Menu.

- `tabs`: a tab bar at the bottom on phones, a column on the left on wide windows.
- `sidemenu`: a menu button in the header and a drawer on phones, the same menu as a column on wide windows.

| Folder | |
| --- | --- |
| `app/src/app.tsx` | the frame and the routes |
| `app/src/pages` | the pages: notes, note detail, edit, search, finance, tools, mine, settings, about |
| `app/src/shell` | the menu, the data on the device (`store.ts`), the texts (`texts.ts`, `locales/`), the app's own icons (`icons.ts`) |
| `web/src/index.tsx` | the page of the site, with the app in it |

The notes are stored in the browser on the web, so they appear when the app has started there.

## Full-stack Notes

An app with accounts and notes kept in the database of its server: tabs, a side menu, a list, the notes of the user, sign-in and new accounts, settings (theme, language, the server), a page of components. [Demo](https://uuware.github.io/lupine-template-fullstack-note/) (static, without the server)

<table>
  <tr>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-note-macos-1-home.png" width="360" alt="Full-stack Notes on macOS: home"><br><sub>macOS</sub><br><img src="/lupine.js/assets/doc/templates/fullstack-note-windows-17-notes.png" width="360" alt="Full-stack Notes on Windows: notes"><br><sub>Windows</sub></td>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-note-ios-22-home-dark.png" width="200" alt="Full-stack Notes on iOS, dark theme"><br><sub>iOS</sub></td>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-note-android-4-chinese.png" width="200" alt="Full-stack Notes on Android, in Chinese"><br><sub>Android</sub></td>
  </tr>
</table>

| Folder | |
| --- | --- |
| `app/` | the app; the client of the API in `app/src/shell/api.ts`, the Chinese and Japanese texts in `app/src/shell/locales` |
| `web/src/index.tsx` | the site: the web version of the app in the frame of its router; pages of the site itself go into that router |
| `api/src/service` | the API: routes in `api.ts`, accounts and sessions in `user-api.ts`, notes in `notes-api.ts`, the tables in `db.ts` |
| `api/resources` | the tables as SQL (`install.sqlite.sql`, `install.mysql.sql`), copied to `data/resources` of the build |

To start: `CRYPTO_KEY` in `.env` (create-lupine fills in a random one), then `npm run dev`, open the site, Me > Sign in > Create a new account. The API creates its tables when it first needs them (sqlite by default, in `dist/server_root/my-app_data`).

The native apps call `WEB.API_BASE_URL` of the env file they are built with. For the store builds, put the address of your server into `.env.mobile` and build with `--release --env=.env.mobile`. Without it, an app calls the server of `npm run dev` on the same computer. In the browser the app always calls the site it comes from.

## Full-stack Starter

An app with accounts and an API with a database, plus admin pages on the site: stories (list, search, story page), sign-in with a password or a code by e-mail, registration, a new password, the user's pages (mine, favorites, profile, contact), settings, about. [Demo](https://uuware.github.io/lupine-template-fullstack-starter/) (static, without the server and the admin pages)

<table>
  <tr>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-starter-web-1.png" width="360" alt="Full-stack Starter in a browser: stories"><br><sub>web</sub><br><img src="/lupine.js/assets/doc/templates/fullstack-starter-windows-13-signed-in.png" width="360" alt="Full-stack Starter on Windows, signed in"><br><sub>Windows</sub></td>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-starter-ios-1-home.png" width="200" alt="Full-stack Starter on iOS: home"><br><sub>iOS</sub></td>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-starter-android-11-dark.png" width="200" alt="Full-stack Starter on Android, dark theme"><br><sub>Android</sub></td>
  </tr>
</table>

| Folder | |
| --- | --- |
| `app/` | the app; the Chinese texts in `app/src/shell/texts.ts`, sample stories in `app/src/shell/stories.ts` |
| `web/src/index.tsx` | the site: every address is the web version of the app, rendered on the server |
| `web/src/admin` | the admin pages under `/admin`, an entry of their own in `lupine.json` (with `lupine.api/admin`) |
| `api/src/service` | the API: routes in `api.ts`; sign-in, codes and profile in `user-api.ts`; `admin-api.ts`, `contact-api.ts` |

To start:

1. In `.env`: `CRYPTO_KEY`, `ADMIN_USER` / `ADMIN_PASS`, `DEV_ADMIN_USER` / `DEV_ADMIN_PASS`, and for mail `SEND_EMAIL_USER` / `SEND_EMAIL_PASS`. The passwords are hashes: make hashes of yours with the command in the comment above them.
2. `npm run dev`, open `/admin`, sign in as `DEV_ADMIN_USER` and create the tables from `api/resources/install.sqlite.sql` (or `install.mysql.sql`).
3. Sign in at `/login` as `ADMIN_USER`: Mine then shows "Admin pages".

The admin pages are for the web only; on a phone, "Admin pages" opens the site in the browser. See [the admin console](../lupine.api/admin).

## CMS Starter

A site whose pages are made in a visual designer, with [lupine.cms](https://github.com/uuware/lupine.js/tree/main/packages/lupine.cms): blocks, styles per screen width, languages, data (collections, lists, forms) and flows (steps that run when a form is sent, on a schedule, from a webhook). The server renders the pages first, so search engines see the text; the apps for iOS, Android, macOS and Windows show the same pages, made with the same blocks, and keep those they have seen for when they are offline.

A new site starts with sample pages (home, blog, docs, a dashboard, news, contact …), articles (`/articles`: a collection with a list and a page for each article) and a contact form whose flow checks the message and saves it.

<table>
  <tr>
    <td><img src="/lupine.js/assets/doc/templates/cms-starter-web-1.png" width="360" alt="CMS Starter in a browser: the home page"><br><sub>web</sub><br><img src="/lupine.js/assets/doc/templates/cms-starter-web-designer.png" width="360" alt="The designer of the CMS Starter: the contact page, a field of the form selected"><br><sub>the designer (/admin)</sub></td>
    <td><img src="/lupine.js/assets/doc/templates/cms-starter-macos-3-article.png" width="200" alt="CMS Starter on macOS: an article, dark theme"><br><sub>macOS</sub></td>
    <td><img src="/lupine.js/assets/doc/templates/cms-starter-android-2-articles.png" width="200" alt="CMS Starter on Android: the articles"><br><sub>Android</sub></td>
  </tr>
</table>

| Folder | |
| --- | --- |
| `app/src/app.tsx` | the site as an app: every path is a page of the CMS; the address of the server for the native apps |
| `web/src/index.tsx` | the site: every address is the app, rendered on the server |
| `web/src/admin` | the admin under `/admin`: Site › Pages (the designer), Data, Flows, Export / import |
| `web/src/canvas` | the canvas of the designer (`/cms-canvas`): the page being edited, as visitors see it |
| `api/src/service` | the server: the CMS under `/api/cms` in `api.ts`, the sign-in of the editor in `admin-login.ts` |
| `api/resources` | `site.cms.json`, when it is there: what a new site starts with instead of the starter site |

To start:

1. In `.env`: `CRYPTO_KEY`, `ADMIN_USER` / `ADMIN_PASS` (the editor of the site), `DEV_ADMIN_USER` / `DEV_ADMIN_PASS` (the developer). The passwords are hashes: make hashes of yours with the command in the comment above them.
2. `npm run dev`. The tables are made when they are first needed, and the starter site is imported at the first request.
3. Open `/admin` and sign in as `ADMIN_USER`. Site › Pages: Design opens a page in the designer; Publish puts it on the site.

To start new installations with a site of your own: download it in Site › Export / import (with the records and media files you want) and put the file into `api/resources` as `site.cms.json`. Blocks, functions for buttons, data for pages and flow actions of your own are written in code (`defineBlock`, `defineFunction`, `defineData`, `defineAction`; see the README of the app). The native apps get the pages from `WEB.API_BASE_URL` of the env file they are built with (`.env.mobile` for the apps of the stores).

How to use the CMS (pages, the designer, data, flows, members, GitHub Pages): [lupine.cms](../cms/overview).

## More apps in one project

`npx create-lupine --add-app other-app` adds another app from a template to an existing project; see [Development and build](dev-build).
