---
title: Quick start
---

# Quick start

You need Node.js 20 or newer.

```bash
npx create-lupine@latest my-app
cd my-app
npm install
npm run dev
```

Open [http://localhost:11080](http://localhost:11080). The site runs with the server of the project; when you save a file, it is built again and the browser reloads.

## 1. Create the project

`npx create-lupine@latest my-app` asks for a template:

```text
Select a template:
  1. Documentation Starter (Markdown, sidebar, languages)
  2. CV Starter (Markdown, languages)
  3. App Starter with tabs (notes on the device, finance, tools, settings)
  4. App Starter with a side menu (notes on the device, finance, tools, settings)
  5. Full-stack Notes (the app with sign-in and notes on the server: tabs, side menu, settings)
  6. Full-stack Starter (the app with accounts and an API, an admin site, a database)
  7. CMS Starter (a site made in a designer, with data and flows; the same pages as an app)
```

Or name it at once: `npx create-lupine@latest my-app --template=fullstack-note`. The names are `doc-starter`, `cv-starter`, `responsive-starter-tabs`, `responsive-starter-sidemenu`, `fullstack-note`, `fullstack-starter` and `cms-starter`; [Templates](templates) shows each of them.

Every template is an app for the web, iOS, Android, macOS and Windows from one code base, with its site and its server. The project gets:

- `apps/my-app`: the app (`app/`), the page of the site (`web/`), and for the full-stack templates the API (`api/`).
- `apps/server`: the server that runs the apps.
- `.env` with random keys (`CRYPTO_KEY`, `DEV_CRYPTO_KEY`, `DEV_TOKEN`) and hashes of random passwords for `ADMIN_PASS` and `DEV_ADMIN_PASS`, which nobody knows. Put hashes of your own passwords there before you use the admin pages (the command is in a comment in `.env`).
- `.agents/skills/lupine-framework`: a skill for AI assistants, see [Working with AI](ai).

## 2. Run the site

```bash
npm install
npm run dev
```

`npm run dev` builds everything, starts the server and keeps watching. The port is `HTTP_PORT` of `.env` (11080 in a new project). A new project has `DOMAINS:my-app=` empty, which sends every host name that no other app has to this app, so `localhost` works.

Stop it with Ctrl+C. What `npm run dev` does in detail is in [Development and build](dev-build).

## 3. Change something

Edit a file and save it. The build takes a moment, then the page reloads.

| Template | Try |
| --- | --- |
| doc-starter, cv-starter | a Markdown file in `apps/my-app/app/markdown/en/` |
| responsive-starter | `apps/my-app/app/src/pages/notes.tsx` |
| fullstack-note, fullstack-starter | `apps/my-app/app/src/pages/home.tsx` |
| cms-starter | a page in the designer: `/admin`, Site › Pages (the pages are data, not files) |

Texts look like `tr('home.welcome', 'Welcome back')`: the English text is in the code, the other languages are in `app/src/shell/locales` or `app/src/shell/texts.ts` (see [Languages](../essentials/languages)).

## 4. Run the app

The same app runs natively. Ask what your computer is missing first:

```bash
npx lupine-native doctor
```

Then build and start it:

```bash
npm run run-mac                                  # macOS
npm run native -- ios --app=my-app --run         # iOS simulator
npm run native -- android --app=my-app --run     # Android emulator or phone
npm run native -- windows --app=my-app --run     # Windows (on a Mac: with Wine)
npm run native -- web --app=my-app --watch       # the app alone as a static web page
```

`npm run native` is `lupine-native`, so `npx lupine-native macos --app=my-app --run` does the same. The scripts `run-ios`, `run-android`, `run-exe`, `build-android`, `bump` and `icons` are in `package.json` too. What each platform needs, and the first build: [Native: getting started](../native/started).

## 5. Build for production

```bash
npm run build                # into dist/server_root
npm run start-production     # run it
npm run release              # a folder with only what a server needs: dist/release/my-app
```

See [Development and build](dev-build).

## HTTPS on your computer

The server also listens on `HTTPS_PORT` (11083) when it has a certificate. Make one for `localhost` with [mkcert](https://github.com/FiloSottile/mkcert) and set `SSL_KEY_PATH` and `SSL_CRT_PATH` in `.env`; see [The project](project#env-files).

## Next

- [Templates](templates): what each template contains
- [The project](project): folders, `lupine.json`, env files
- [Signals](../essentials/signals): how state works
