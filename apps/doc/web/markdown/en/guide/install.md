---
title: Installation
---

# Installation

## Create a project

```bash
npx create-lupine@latest my-app
```

Choose a template: doc-starter (documentation), cv-starter (a CV), responsive-starter (an app with tabs or a side menu), fullstack-note (an app with sign-in and notes on the server) or fullstack-starter (an app with accounts, an API and an admin site). Each is an app for the web, iOS, Android, macOS and Windows from one code base, with its site and server: `npm run dev` for the site, `npm run native -- macos --app=my-app --run` for the app.

Or clone the repository to have the sources of the framework at hand:

```bash
git clone https://github.com/uuware/lupine.js.git
```

## Run

```bash
npm install
npm run dev
```

Open [http://localhost:11080](http://localhost:11080).

Projects made by `create-lupine` have an `.env`. In a clone, copy `.env.sample` to `.env` and generate these values with the commands in it:

```ini
ADMIN_PASS=
CRYPTO_KEY=
DEV_ADMIN_PASS=
DEV_CRYPTO_KEY=
```

## Commands

| | |
| --- | --- |
| `npm run dev` | development: watch, build, start the server |
| `npm run build` | production build, in `dist/server_root` |
| `npm run start-production` | start the server with it |
| `npm run run-mac` | build and start the app (also `run-ios`, `run-android`, `run-exe`; `build-android`: the apk for the store; `bump`: the next version; `icons`: the icons of the site from the icon of the app) |
| `npm run release` | a folder for the server in `dist/release/<name>` ([To a server](#to-a-server)) |
| `npx create-lupine --update-version` | update the framework packages in `package.json` (then `npm install`) |
| `npx create-lupine --add-app` | one more app from a template ([Several apps on one server](#several-apps-on-one-server)) |

## Folders

```text
apps/my-app/
  lupine.json        entry points, files to copy
  web/src/index.tsx  front end
  api/src/index.ts   back end
.env                 ports, domains, databases, keys
dist/server_root/    what the build makes
```

## HTTPS on your machine

Use [mkcert](https://github.com/FiloSottile/mkcert):

```bash
mkcert -install
mkcert example.com "*.example.com" localhost 127.0.0.1 ::1
```

Put the files into the folder `dev` and set in `.env`:

```ini
HTTPS_PORT=11083
SSL_KEY_PATH=dist/example.com+4-key.pem
SSL_CRT_PATH=dist/example.com+4.pem
```

If the server calls APIs that have such a certificate, set in `.env.development` (never in `.env`: `.env.production` imports it, and `lupine-build --deploy` refuses to send its key when certificates are not checked):

```ini
NODE_TLS_REJECT_UNAUTHORIZED=0
```

## Debugging

- Back end: run `npm run dev` in the **JavaScript Debug Terminal** of VS Code.
- Both: choose **Lupine.js: Frontend & Backend** in **Run and Debug**.
- With `NODE_ENV=development` (`.env.development`) the pages reload by themselves when the build changes (lupine.web does it, nothing to call).

## To a server

`npm run release` (`lupine-build --env=.env.production --dev=0 --release=dist/release/<name>`) builds the apps into a folder with only what the server needs: `dist/server_root`, the `.env` files, the certificates of `.env` (relative paths) and a `package.json` with `start-production` and the packages the bundles load. Copy it to the server and run there:

```bash
npm install --omit=dev
npm run start-production
```

Building again keeps what is in the folder already (`.env` files, certificates, the data of the apps). `--set=KEY=VALUE` changes lines of its `.env`, e.g. to try it on the same computer: `--set=HTTP_PORT=11085 --set=BIND_IP=127.0.0.1`.

Later the Release page of the admin sends new builds, or `lupine-build --deploy` from the command line. It only sends: restart the server (or refresh the cache) on its Release page when you have checked it.

```bash
# the web files and the API of an app (--parts=web,api,server,env; --to=<the app's name there>)
lupine-build --env=.env.production --deploy=https://my-app.example.com --app=my-app
# one file into a folder of the app: web, data, log (server, project: only with DEV_ENABLE_FILES=true there)
lupine-build --env=.env.production --deploy=https://my-app.example.com --put=logo.png --to=web:/assets/logo.png --overwrite
```

The address is a domain of the app. The key: `RELEASE_TOKEN` in the environment or `--token-file=<file>`, either a token of the Tokens page of that server or `<DEV_ADMIN_USER>:<password>`; not on the command line.

## Several apps on one server

1. `npx create-lupine --add-app other-app` in the project makes `apps/other-app` from a template, with its scripts (`npm run other-app:run-mac` ...), and prints what to add to `.env`. Or copy an app of `apps`, rename it, and change `name` in its `lupine.json`.
2. Register it in `.env`:

```ini
APPS=my-app,other-app
DOMAINS:my-app=my-app.example.com
DOMAINS:other-app=*
```

`*` gets the requests for all other domains. To test it, add a line to the hosts file (`/etc/hosts`, on Windows `C:\Windows\System32\drivers\etc\hosts`):

```text
127.0.0.1 my-app.example.com
```

## Several entry points of an app

Another front end under `/admin`, for example the admin pages: put `index.html` and `index.tsx` into `web/src/admin` and add to `webEntryPoints` of `lupine.json`:

```json
{
  "index": "web/src/admin/index.tsx",
  "html": "web/src/admin/index.html",
  "outdir": "/admin"
}
```

## Global variables on the server

SSR runs front-end code on the server, where variables at the top of a module are shared by **all users**. Write the data of a user in the browser only:

```tsx
import { createSignal, onMount } from 'lupine.web';

const [user, setUser] = createSignal<{ name: string } | null>(null);

const UserName = () => {
  onMount(async () => void setUser(await fetchUser())); // doesn't run on the server
  return <b>{() => user()?.name || ''}</b>;
};
```
