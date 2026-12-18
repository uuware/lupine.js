# CMS Starter

A web site and its apps made with [lupine.cms](https://github.com/uuware/lupine.js/tree/main/packages/lupine.cms): every page is made in a visual designer in the browser, and the same pages are the site (rendered by the server first, so search engines see the text) and the apps for iOS, Android, macOS and Windows. The apps keep the pages they have seen for when they are offline.

<!-- screenshots macos=3 web=/en/,/en/articles ios=1,4 android=2,5 -->
<table>
  <tr><th>macOS</th><th colspan="2">Web</th></tr>
  <tr><td><a href="docs/macos-3-article.png"><img src="docs/macos-3-article.png" width="253" alt="macOS"></a></td><td><a href="docs/web-1.png"><img src="docs/web-1.png" width="253" alt="Web"></a></td><td><a href="docs/web-2.png"><img src="docs/web-2.png" width="253" alt="Web"></a></td></tr>
</table>
<table>
  <tr><th colspan="2">iOS</th><th colspan="2">Android</th></tr>
  <tr><td><a href="docs/ios-1-home.png"><img src="docs/ios-1-home.png" width="183" alt="iOS"></a></td><td><a href="docs/ios-4-contact-errors.png"><img src="docs/ios-4-contact-errors.png" width="183" alt="iOS"></a></td><td><a href="docs/android-2-articles.png"><img src="docs/android-2-articles.png" width="183" alt="Android"></a></td><td><a href="docs/android-5-contact-sent.png"><img src="docs/android-5-contact-sent.png" width="183" alt="Android"></a></td></tr>
</table>
<!-- /screenshots -->

<img src="docs/admin-designer.png" width="760" alt="The designer in /admin: the blocks, the page, the panel of the selected block">

## What is in it

A new site starts with a sample site in Chinese and English (`/` and `/en/...`), so that each part of the CMS has an example:

| Pages | |
| --- | --- |
| `/` | a landing page: a hero, cards, a call to action |
| `/about` | a page with a copy of its own for English (`en:about`) |
| `/blog`, `/blog/:id` | a wall of cards, and a page for each post: the records of the collection `post` that are published |
| `/articles`, `/articles/:id` | the records of the collection `article`: a list with pages and a page for each article |
| `/docs`, `/docs/:id` | documentation (collection `doc`): a menu on the left (the frame), the page, the list of the pages |
| `/news`, `/news/:id` | a portal: a menu, the news (collection `news`) and a column on the right |
| `/dashboard` | a dashboard: a menu as high as the window, a tab bar on phones |
| `/app` | a page like an app, with a tab bar at the bottom |
| `/contact` | a form whose flow checks the message and saves it |
| `/examples` | the examples of pages, data and flows together; its numbers come from a flow (`site-stats`) |
| `/events`, `/events/:id` | events (collection `event`) with a signup form: the flow `signup` checks the seats and the email and gives a number; `signup-count` counts the signups after each write; `close-events` closes the events that are over each night |
| `/faq`, `/faq/:cat` | questions by category: the categories are fixed values of the page, each category page filters the collection `faq` by its address |
| `/promo` | a page without a frame: a value of the page and expressions |
| `404` | the page of addresses that have none |
| `/manage/blog`, `/manage/news`, `/manage/docs`, `/manage/articles` | the pages of the admins, under Manage in the admin menu: every record, add, edit, publish or unpublish, delete (through the flows `post-save`, `post-publish`, `post-delete` …) |

| The rest | |
| --- | --- |
| Frames | `site` (a header on top, the page, a footer), `docs`, `dashboard`, `portal`, `app` |
| Global blocks | `header` (the menu, with Articles and Examples, and the language switch), `footer` |
| Collections | `post`, `news`, `doc` and `article` (visitors see what is published; the admins all of it; made like Data › + Module), `message` (what the contact form sent), `event` and `signup` (events and who signed up), `faq` (questions with a category) |
| Flows | `contact` (a form): checks name, email and text, saves a message, answers the form; `signup` (a form), `signup-count` (after a signup is written), `close-events` (every night at 00:05), `site-stats` (a data source of `/examples`) |
| Members | on: visitors may sign up and sign in; a member with the role `admin` signs in to `/admin` and manages the site |
| The admin | `/admin`: Manage (blog, news, docs, articles), Site › Pages (the designer), Data, Flows, Members, Export / import (its danger zone puts back this sample site); the developer also sees Steps (steps of the flows written in code there) and the tools of the server |

Everything above is content of the site, changed in the admin; none of it is code.

## Folders

| Folder | |
| --- | --- |
| `app/` | the site as an app: `app/src/app.tsx` (every path is a page of the CMS; the address of the server for the native apps). Its settings: `lupineNative` in `app/package.json` |
| `web/` | the site: every address is the app, rendered on the server (`web/src/index.tsx`); the admin (`web/src/admin`); the canvas of the designer (`web/src/canvas`, at `/cms-canvas`) |
| `api/` | the server: `api/src/service/api.ts` (the CMS under `/api/cms`, members on), the sign-in of the editor (`admin-login.ts`) |
| `api/resources/` | `site.cms.json`, when it is there: what a new site starts with instead of the sample site |

## Run it

1. In `.env`: `CRYPTO_KEY`, `ADMIN_USER` / `ADMIN_PASS` (the editor of the site), `DEV_ADMIN_USER` / `DEV_ADMIN_PASS` (the developer). The two passwords are hashes: create-lupine fills in hashes of random passwords that nobody knows, so make hashes of yours with the command in the comment above them.
2. `npm run dev`, then open the site. The tables are made at the first request (sqlite by default), and the sample site is imported.
3. Open `/admin` and sign in as `ADMIN_USER`.

The apps:

```bash
npm run native -- macos   --app=apps/lupine-template-cms-starter --run
npm run native -- ios     --app=apps/lupine-template-cms-starter --run
npm run native -- android --app=apps/lupine-template-cms-starter --run
npm run native -- windows --app=apps/lupine-template-cms-starter --run
npm run native -- test macos --app=apps/lupine-template-cms-starter   # app/src/index.test.tsx, with npm run dev running
# the apps for the stores, which call your server (WEB.API_BASE_URL of .env.mobile)
npm run native -- android --app=apps/lupine-template-cms-starter --release --env=.env.mobile
```

The native apps get the pages from `WEB.API_BASE_URL` of the env file they are built with (a build for a store has no server without it), a debug build without it from `npm run dev` on the same computer (`http://cms-starter.app.localhost:<WEB.API_PORT>`, from the Android emulator `http://10.0.2.2:<WEB.API_PORT>`). The server finds the app by the host name, so add these to its `DOMAINS:` line, unless that line is empty or `*`. The key goes into the bundle, so it is public.

The site as files for GitHub Pages: with `npm run dev` running, `npm run update-docs` writes the published pages into `docs/` (`lupine-cms export`: from the home page in each language and the pages it links to; only the files of the last export are replaced, other files stay). The same is in the admin: Site › Pages › Export as a static site.

## How to use it

How pages, the designer, data, flows and members work, how to put pages on GitHub Pages (Export as a static site), and how to add blocks and flow steps in code: [the documentation of lupine.cms](https://uuware.github.io/lupine.js/en/cms/overview) ([中文](https://uuware.github.io/lupine.js/zh/cms/overview)).
