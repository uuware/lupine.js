---
title: Development and build
---

# Development and build

`lupine-build` (the command of `lupine.api`) builds a project with esbuild: for each app of `APPS` its web pages, its API and its Markdown pages, and the server in `apps/server`. The scripts of `package.json` call it:

```bash
npm run dev       # lupine-build --env=.env.development --dev=1 --cmd=start-dev
npm run build     # lupine-build --env=.env.production --dev=0 --obfuscate=0
npm run release   # lupine-build --env=.env.production --dev=0 --obfuscate=0 --release=dist/release/my-app
```

The apps for iOS, Android, macOS and Windows are built by `lupine-native`, see [Native: getting started](../native/started).

## npm run dev

1. Builds everything once, with inline source maps and without minifying.
2. Starts the server with `npm run start-dev` and waits until it answers: `[dev-server] Server on port 11080 is ready.`
3. Watches the files. When you save:
   - **web code**: that bundle is built again, then the server reloads its cache and tells the open pages to reload. The pages listen for this when `WEB.NODE_ENV=development` (`.env.development`); `lupine.web` does it by itself. A change of an `index.html` or of a file of `watchFiles` (`lupine.json`) copies the files again and reloads the pages too.
   - **API or server code**: the server is stopped and started again, then the pages reload.
   - **Markdown** of `markdownEntryPoints`: the pages are made again, then the bundles that import them are built.

Changes that come within 400 ms of each other end in one restart or reload. If the server crashes, it stays down until the next change of server code starts it again.

### DEV_TOKEN

Restarting and reloading go through `/debug/shutdown` and `/debug/refresh` of the server, which accept only requests that carry the hash of `DEV_TOKEN`. `create-lupine` puts a random one into `.env`. Without it, `npm run dev` still builds, but prints `DEV_TOKEN is not set` and doesn't restart the server or reload the pages.

### Ctrl+C

Ctrl+C stops the server first: all of its processes get the signal, save their data and exit, and you still see their last messages. A server that hasn't stopped after 6 seconds is killed. Then `lupine-build` ends. A second Ctrl+C kills the server at once.

Closing the terminal or the editor, or killing `lupine-build`, stops the server the same way. The server also ends by itself when `lupine-build` is gone, so no old server keeps the port.

### The port is used by another program

When `npm run dev` starts and `HTTP_PORT` is taken, it first asks the server there to stop (an old dev server of this project stops on its `DEV_TOKEN`). If `HTTP_PORT` or `HTTPS_PORT` is still taken, it shows who has it and exits:

```text
[dev-server] Port 11080 is used by another program (another project's dev server?), so this server can't start:
  pid 4711: node dist/server_root/server/server-loader.js --env=.env.development
  (stop it: kill 4711)
```

On Windows it prints the `netstat` command that finds it. Stop that program, or give this project other ports (`HTTP_PORT`, `HTTPS_PORT` in `.env`).

### Debugging

The server has inline source maps in development. In VS Code, run `npm run dev` in a **JavaScript Debug Terminal** to stop at breakpoints in API and server code. Web code is debugged in the browser.

## npm run build

`--dev=0` builds for production: minified, without source maps, `process.env.NODE_ENV` is `production`. The old `<app>_web` and `<app>_api` folders are removed first; `<app>_data` stays. Start it with:

```bash
npm run start-production
```

## npm run release: a folder for the server

`--release=<folder>` builds the apps into a folder with only what a server needs:

```text
dist/release/my-app/
  dist/server_root/        server, my-app_web, my-app_api, my-app_data
  .env, .env.development, .env.production
  the certificates of SSL_KEY_PATH / SSL_CRT_PATH (relative paths)
  package.json             start-production, and the packages that the bundles load
  dist/log/
```

Copy it to the server and run there:

```bash
npm install --omit=dev
npm run start-production
```

What the folder already has is kept when you build into it again: the env files, the certificates and the data of the apps. Only the database driver of `DB_TYPE` goes into `package.json`. `--set=KEY=VALUE` changes lines of its `.env`, e.g. to try it on the same computer:

```bash
npx lupine-build --env=.env.production --dev=0 --release=dist/release/my-app --set=HTTP_PORT=11085 --set=BIND_IP=127.0.0.1
```

`--release` can't be combined with `--dev=1`. Later updates go through the Release page of the admin console or `lupine-build --deploy=<server>`; see [Deploy](../lupine.api/deploy).

## Options of lupine-build

| Option | Meaning |
| --- | --- |
| `--env=<file>` | the env file to load (it may `#!import` others) |
| `--dev=1` | development: watch, source maps, no minifying, run `--cmd` |
| `--cmd=<script>` | the npm script that starts the server in development (`start-dev`) |
| `--apps=a,b` | build these apps instead of those of `APPS` |
| `--obfuscate=1` | obfuscate your own code of the web bundles (not `node_modules`) with `javascript-obfuscator`, which you install yourself. Only without `--dev=1`; `skipObfuscateFiles` in `lupine.json` leaves files out; `OBFUSCATION_SEED` in the environment makes it repeatable |
| `--jsmap=1` | source maps (`.map` files) for production web bundles; with `--obfuscate=1` they map back to your sources. A warning reminds you that they are public |
| `--mobile=1` | build the entries and `copyFiles` with `"env": "mobile"` instead of those with `"env": "web"` |
| `--if-defs=A,B=x` | values for `// #if` in the web code (below) |
| `--release=<folder>` | build into a folder for a server (above); `--set=KEY=VALUE` changes its `.env` |
| `--deploy=<url>` | send a build to a server; see [Deploy](../lupine.api/deploy) |

## Conditional code

Lines between `// #if` and `// #endif` in web code are kept only when the condition is true. `DEV` is set by `--dev=1`, `MOBILE` by `--mobile=1`, others by `--if-defs=`; names that are not set are false.

```ts
// #if DEV
console.log('development build');
// #elseif STAGING
console.log('staging');
// #else
console.log('production');
// #endif
```

For most cases `process.env.NODE_ENV` (replaced at build time) is enough: `if (process.env.NODE_ENV !== 'production') ...`.

## npx create-lupine --update-version

Run in the project folder: sets the lupine packages in `package.json` to their newest versions (`lupine.api`, `lupine.web`, `lupine.core`, `lupine.web.components`, `lupine.native.core`, `lupine.native.components`, `lupine.press`, those that the project has). Then:

```bash
npm install
```

## npx create-lupine --add-app

Adds another app to the project:

```bash
npx create-lupine --add-app other-app --template=responsive-starter-tabs
```

Without a name or a template it asks. It makes `apps/other-app` from the template, adds its scripts with the prefix `other-app:` (`npm run other-app:build`, `other-app:run-mac` ...) and prints what to add to `.env` by hand, which it doesn't change:

```ini
APPS=my-app,other-app
DOMAINS:other-app=other-app.localhost
```

Then `npm install`, `npm run dev`, and open `http://other-app.localhost:11080`. Change the id of the app (`lupineNative.id` in `apps/other-app/app/package.json`).

## See also

- [The project](project): `lupine.json`, env files, `dist/`
- [Native: release](../native/release): store builds of the apps
