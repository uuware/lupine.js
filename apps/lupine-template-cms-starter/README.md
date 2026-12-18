# CMS Starter

A site whose pages are made in a designer (lupine.cms), with data and flows, and the same site as an app for iOS, Android, macOS, Windows and the web. The server renders the pages first (search engines see the text, other languages at `/en/...`), and the apps show the same pages, made with the same blocks; they keep the pages they have seen for when they are offline.

A new site starts with sample pages (home, about, blog, docs, a dashboard, news, an app page, contact, an offer), articles (`/articles`, a collection with a list and a page for each article), and a contact form whose flow checks the message and saves it (Site › Data › message).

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

| Part | |
| --- | --- |
| `app/` | the site as an app: `app/src/app.tsx` (every path is a page of the CMS; the address of the server for the native apps). Its settings: `lupineNative` in `app/package.json` |
| `web/` | the site: every address is the app, rendered on the server (`web/src/index.tsx`); the canvas of the designer (`web/src/canvas`, at `/cms-canvas`) |
| `/admin` | the admin (`web/src/admin`): Site › Pages (the designer), Data (collections and records, CSV), Flows, Export / import. The developer (`DEV_ADMIN_USER` / `DEV_ADMIN_PASS`) sees the tools of the server too (database, logs, settings) |
| `api/` | the server: `api/src/service/api.ts` (the CMS under `/api/cms`, the admin of lupine.api), the sign-in of the editor (`admin-login.ts`) |
| `api/resources/` | `site.cms.json`, when it is there: what a new site starts with instead of the starter site |

## First start

1. In `.env`: `CRYPTO_KEY`, `ADMIN_USER` / `ADMIN_PASS` (the editor of the site), `DEV_ADMIN_USER` / `DEV_ADMIN_PASS` (the developer). The two passwords are hashes: create-lupine fills in hashes of random passwords that nobody knows, so make hashes of yours with the command in the comment above them.
2. `npm run dev` with `lupine-template-cms-starter` in `APPS`, then open the site. The tables are made when they are first needed (sqlite by default), and the starter site is imported at the first request.
3. Open `/admin` and sign in as `ADMIN_USER`. Site › Pages: Design opens a page in the designer; Publish puts it on the site.

## Your own site for new installations

In `/admin`, Site › Export / import: download the site (pages, collections with their records, flows, media), and put the file into `api/resources` as `site.cms.json`. A new installation (an empty database) starts with it. The same page imports such a file into a site that has one already: keep or replace what is there, after a check.

## Code

Blocks, functions, data and flow actions of your own are written in code and appear in the designer (see the README of lupine.cms):

- blocks (`defineBlock`) and functions for buttons (`defineFunction`): import them in `app/src/app.tsx` and in `web/src/canvas/index.tsx`;
- data for pages (`defineData`), flow actions (`defineAction`) and hooks of records (`onRecord`): in `api/src/service/api.ts`, before `new CmsApi(...)`. Mail from flows: `mail` of `CmsApi`.

## The apps

```bash
npm run native -- macos   --app=apps/lupine-template-cms-starter --run
npm run native -- ios     --app=apps/lupine-template-cms-starter --run
npm run native -- android --app=apps/lupine-template-cms-starter --run
npm run native -- windows --app=apps/lupine-template-cms-starter --run
npm run native -- test macos --app=apps/lupine-template-cms-starter   # app/src/index.test.tsx, with npm run dev running
# the apps for the stores, which call your server (WEB.API_BASE_URL of .env.mobile)
npm run native -- android --app=apps/lupine-template-cms-starter --release --env=.env.mobile
```

The native apps get the pages from `WEB.API_BASE_URL` of the env file they are built with (a build for a store has no server without it), a debug build without it from `npm run dev` on the same computer (`http://lupine-template-cms-starter.app.localhost:<WEB.API_PORT>`, from the Android emulator `http://10.0.2.2:<WEB.API_PORT>`). The server finds the app by the host name, so add these to its `DOMAINS:` line, unless that line is empty or `*`. The key goes into the bundle, so it is public.
