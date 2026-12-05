---
title: The project
---

# The project

A project made by `create-lupine`:

```text
my-app/
  apps/
    my-app/                 one app (more with npx create-lupine --add-app)
      app/                  the app (lupine.native): iOS, Android, macOS, Windows, web
        package.json        "lupineNative": name, id, entries
        src/                app.tsx, pages/, shell/, index.native.tsx, index.web.tsx, index.test.tsx
      web/                  the page of the site (lupine.web)
        src/index.tsx       the entry of the page: imports the web version of the app
        src/index.html
        assets/             favicon and other files, copied as they are
      api/                  the API (lupine.api), full-stack templates only
        src/index.ts
        resources/          SQL files and other data, copied to the data folder
      lupine.json           what lupine-build builds for this app
    server/                 the server that runs all apps (lupine.api)
      src/index.ts          reads .env, finds the apps of APPS and their domains, starts the server
      src/server-loader.ts  restarts it after a rebuild
  dev/cp-folder.js          used by npm run cp-docs
  .agents/skills/           the skill for AI assistants
  .env  .env.development  .env.production  .env.mobile
  package.json  tsconfig.json
  dist/                     what the build makes (not in git)
```

One server runs several apps: each app has its own folder in `apps/`, its own `lupine.json`, and its own domains in `.env`.

## lupine.json

```json
{
  "name": "my-app",
  "nativeApp": "app",
  "nativeOut": "dist/native",
  "webEntryPoints": [
    { "index": "web/src/index.tsx", "html": "web/src/index.html", "outdir": "/" },
    { "index": "web/src/admin/index.tsx", "html": "web/src/admin/index.html", "outdir": "/admin" }
  ],
  "apiEntryPoint": "api/src/index.ts",
  "copyFiles": [
    { "env": "all", "from": "web/assets", "to": "web/assets" },
    { "env": "all", "from": "api/resources", "to": "data/resources" }
  ]
}
```

Paths are relative to the folder of the app.

| Key | Meaning |
| --- | --- |
| `name` | the name of the app: the folders `<name>_web`, `<name>_api`, `<name>_data` of the build, and the name in `APPS` |
| `webEntryPoints` | the web pages. Each has `index` (the entry file), `html` (the HTML template), `outdir` (the path on the site: `/`, `/admin`), optionally `env` (`all` by default, `web`, or `mobile` for builds with `--mobile=1`) and `format` (`esm` for a bundle that exports and is loaded with `import(url)`; `iife` by default) |
| `apiEntryPoint` | the API of the app. Without it, lupine-build uses a default one that serves the web files and renders the pages on the server |
| `markdownEntryPoints` | `{ "indir": "app/markdown", "outdir": "app/src/markdown-built" }`: Markdown files made into pages for lupine.press, before the bundles; again in `npm run dev` when a `.md` file changes |
| `copyFiles` | files and folders copied into the build: `from` (in the app, or `{node_modules}/<package>/...`), `to` (must start with `web/`, `api/` or `data/`), `env` as above, `ignore` (`{ "web": [...], "mobile": [...] }`: names or `*.ext`) |
| `watchFiles` | more files (globs) that `npm run dev` watches; a change refreshes the browser |
| `nativeApp` | the folder of the native app that the web entries import (`"app"`). The web build then takes its settings from lupine.native.core: `.web.tsx` before `.tsx`, the loaders for files, the constants |
| `nativeOut` | where `lupine-native` puts the app builds: `<nativeOut>/<name of app/package.json>/<platform>` (default `dist/native`) |
| `externals` | packages left out of the bundles (loaded at run time) |
| `customLoaders` | more esbuild loaders, e.g. `{ ".txt": "text" }` |
| `skipObfuscateFiles` | paths not obfuscated by `--obfuscate=1` |
| `webVersionFile` | a file that gets `export const version = "<build time>"` at each web build |

## Env files

| File | Used by |
| --- | --- |
| `.env` | everything: ports, apps and domains, keys, databases, logs. Not in git: it has the keys |
| `.env.development` | `npm run dev`. Starts with `#!import .env`, then `NODE_ENV=development`, `WEB.NODE_ENV=development`, `LOG_LEVEL=debug` |
| `.env.production` | `npm run build`, `npm run start-production`, `npm run release`; `lupine-native ... --release` |
| `.env.mobile` | store builds of the apps that call your server: `npm run native -- android --app=my-app --release --env=.env.mobile`. Has `WEB.API_BASE_URL` |

The format is `KEY=value`, one per line, `#` for comments. `#!import .env` reads another file first; the lines after it win. `KEY+=more` adds to a key; `KEY*=END` starts a value of several lines that ends at a line `END`. Values already in the environment of the process are not replaced.

### Keys for the browser and the apps: WEB.

Keys that start with `WEB.` are public: they go into the web pages and into the app bundles. `WEB.API_BASE_URL=https://example.com/` is read as `webEnv('API_BASE_URL', '')` (from `lupine.web` on the web, from `lupine.native.core` in apps). `my-app.WEB.API_BASE_URL` is the same for the app `my-app` only. Everything else stays on the server.

### The main keys

| Key | Default in a new project | Meaning |
| --- | --- | --- |
| `HTTP_PORT` | `11080` | the port of the server; `0` turns HTTP off |
| `HTTPS_PORT` | `11083` | the HTTPS port; `0` turns it off |
| `BIND_IP` | `0.0.0.0` | the address to listen on (`127.0.0.1`, `::` for all) |
| `SSL_KEY_PATH`, `SSL_CRT_PATH` | | the certificate for HTTPS; `SSL_KEY_PATH:<app>`, `SSL_CRT_PATH:<app>` for the domains of one app |
| `SERVER_ROOT_PATH` | `dist/server_root` | where the build goes and the server reads from |
| `APPS` | `my-app` | the apps that are built and served, comma separated (folders in `apps/`) |
| `DOMAINS:<app>` | empty | the host names of an app, comma separated; a name also matches its subdomains. Empty or `*`: the hosts that no other app has (with one app: every host) |
| `ADMIN_USER`, `ADMIN_PASS` | `admin`, a hash | the admin of the apps; the password as a `scrypt2$...` hash |
| `DEV_ADMIN_USER`, `DEV_ADMIN_PASS` | `admin`, a hash | the developer, who also sees the tools of the admin console |
| `CRYPTO_KEY`, `DEV_CRYPTO_KEY` | random | keys for sessions and encrypted values |
| `DEV_TOKEN` | random | lets `npm run dev` restart the server and refresh the browser |
| `DB_TYPE`, `DB_TYPE:<app>` | `sqlite` | the database, see [Databases](../lupine.api/database) |
| `LOG_FOLDER`, `LOG_LEVEL`, ... | `./dist/log` | logs |
| `WEB.API_PORT`, `WEB.API_BASE_URL` | `11080`, empty | where the native apps find the API |

Several apps on one server:

```ini
APPS=my-app,other-app
DOMAINS:my-app=my-app.example.com,www.my-app.example.com
DOMAINS:other-app=*
```

To try domains on your computer, add them to the hosts file (`/etc/hosts`, on Windows `C:\Windows\System32\drivers\etc\hosts`), e.g. `127.0.0.1 my-app.example.com`. Names under `.localhost` (`my-app.localhost`) work in most browsers without that.

The keys of the admin, sessions and security are described in [lupine.api: Security](../lupine.api/security).

### HTTPS on your computer

```bash
mkcert -install
mkcert example.com "*.example.com" localhost 127.0.0.1 ::1
```

Put the two files into `dist/` (or another folder) and set:

```ini
SSL_KEY_PATH=dist/example.com+4-key.pem
SSL_CRT_PATH=dist/example.com+4.pem
```

`.env.development` of a new project has `NODE_TLS_REJECT_UNAUTHORIZED=0`, so the server in development may call APIs with such a certificate. Never put it into `.env`: `.env.production` imports `.env`.

## package.json

| Script | Command | |
| --- | --- | --- |
| `dev` | `lupine-build --env=.env.development --dev=1 --cmd=start-dev` | build, watch, run the server |
| `build` | `lupine-build --env=.env.production --dev=0 --obfuscate=0` | production build into `dist/server_root` |
| `start-dev` | `node dist/server_root/server/server-loader.js --env=.env.development` | the server, started by `dev` |
| `start-production` | `node dist/server_root/server/server-loader.js --env=.env.production` | the server of a production build |
| `release` | `lupine-build ... --release=dist/release/my-app` | a folder with only what a server needs |
| `native` | `lupine-native` | `npm run native -- <platform> --app=my-app ...` |
| `run-mac`, `run-ios`, `run-android`, `run-exe` | `lupine-native <platform> [--install] --run --app=my-app` | build and start the app |
| `build-android` | `lupine-native android --release --app=my-app` | the Android build for the store |
| `bump` | `lupine-native bump --app=my-app` | the next version (1.1.0 to 1.1.1, build + 1) |
| `icons` | `lupine-native icons --app=my-app` | the icons of the site from the icon of the app |
| `cp-docs` | `node dev/cp-folder.js dist/server_root/my-app_web/github-pj-name docs` | the GitHub Pages copy into `docs/` |
| `format` | `prettier --write ...` | format the code |

The dependencies are the lupine packages (`lupine.api`, `lupine.core`, `lupine.web`, `lupine.web.components`, `lupine.native.core`, `lupine.native.components`, and `lupine.press` for the Markdown templates). `npx create-lupine --update-version` brings them up to date. The project is an npm workspace (`apps/*`, `apps/*/*`, `packages/*`).

## dist/

```text
dist/
  server_root/              SERVER_ROOT_PATH
    server/                 index.js, server-loader.js (from apps/server)
    my-app_web/             the web pages: index.html, index.js, pub_assets/, the copied files
    my-app_api/             index.js (the API)
    my-app_data/            the data of the app: the sqlite database, resources/, what the app writes
  native/my-app-app/<platform>/   the app builds of lupine-native (nativeOut)
  log/                      the logs
  release/my-app/           npm run release
```

A production build removes `<app>_web` and `<app>_api` first; `<app>_data` is never removed.

## See also

- [Development and build](dev-build): what `npm run dev` and `npm run build` do
- [Native: configuration](../native/config): `lupineNative` in `app/package.json`
- [lupine.api: the app](../lupine.api/app): the API entry and its routes
