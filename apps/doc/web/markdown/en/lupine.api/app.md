---
title: The server
---

# The server

`apps/server` starts lupine.api for all apps of the project. A project of create-lupine has it; usually you change only `.env`.

```text
apps/server/src/
  index.ts            reads .env, makes the list of apps, calls appStart.start
  server-loader.ts    starts index.js in a child process and restarts it
  server-env-keys.ts  the names of the settings
```

```ts
// apps/server/src/server-loader.ts
import { serverLoader } from 'lupine.api/server-loader';
import path from 'path';

serverLoader.startApp(path.join(__dirname, './index.js'));
```

`index.ts` reads the env file of `--env=` (`.env` without it), and for every app of `APPS`:

```ts
webRootMap.push({
  appName: app,
  hosts: appHosts, // DOMAINS:<app>
  webPath: path.join(serverRootPath, app + '_web'),
  dataPath: path.join(serverRootPath, app + '_data'),
  apiPath: path.join(serverRootPath, app + '_api'),
  dbConfig: getAppDbConfig(app), // DB_TYPE, DB_TYPE:<app> ...
});
```

Then `appStart.start({ debug, devToken, appEnvFile, apiConfig: { serverRoot, webHostMap }, serverConfig })` starts the primary process and the workers.

```bash
npm run dev                # build in watch mode, run with .env.development
npm run start-dev          # run what is built, with .env.development
npm run start-production   # node dist/server_root/server/server-loader.js --env=.env.production
```

## Env files

`.env.development` and `.env.production` begin with `#!import .env`: they take `.env` and change a few keys (`NODE_ENV`, `LOG_LEVEL` ...). Keys that start with `WEB.` also go to the front end, `<app>.WEB.` to the front end of one app only; all others stay on the server.

## Settings

| Key | Default | Meaning |
| --- | --- | --- |
| `APPS` | | the apps, comma separated (folders of `apps/`) |
| `DOMAINS:<app>` | | the host names of the app, comma separated; empty or `*`: every host no other app has |
| `CORS_HOSTS:<app>` | | more hosts whose pages may call the app with cookies: a name, or `*.example.com` for its subdomains ([Routes](routes)) |
| `SERVER_ROOT_PATH` | | where the build puts the apps (`dist/server_root`), relative to the folder the server starts in |
| `BIND_IP` | `::` | the address to listen on: `::` or `0.0.0.0` all, `127.0.0.1` this computer only |
| `HTTP_PORT` | `0` | `0` or empty: no HTTP |
| `HTTPS_PORT` | `0` | `0` or empty: no HTTPS |
| `SSL_KEY_PATH`, `SSL_CRT_PATH` | | the default certificate |
| `SSL_KEY_PATH:<app>`, `SSL_CRT_PATH:<app>` | | the certificate for the domains of one app |
| `NODE_ENV` | | `development`: one worker, the dev endpoints |
| `DEV_TOKEN` | | the key of the dev endpoints ([Overview](overview)) |
| `REQUEST_TIMEOUT_SECONDS` | `120` | a request (headers and body) must arrive within this time |
| `LOG_FOLDER` | `./log/` | the folder of the log files |
| `LOG_FILENAME` | `log-%index%.log` | `%index%`: 0, 1, ... |
| `LOG_MAX_SIZE` | `1mb` | size of one file (`kb`, `mb`) |
| `LOG_MAX_COUNT` | `5` | files kept |
| `LOG_LEVEL` | `info` | `fatal`, `error`, `warn`, `info`, `debug` |
| `LOG_OUT_TO_FILE`, `LOG_OUT_TO_CONSOLE` | `true` | where logs go |
| `WS_MAX_CONNECTIONS`, `WS_MAX_PER_IP` | `200`, `20` | WebSockets of one app ([Realtime](realtime)) |
| `MAX_REQUESTS_PER_IP` | `40` | requests of one address being processed at the same time, in each worker; `0`: no limit |
| `STRICT_HOSTS` | | `true`: subdomains are of others ([Security](security)) |
| `SHARED_LIMITS` | | `db`: several servers count limits together ([Security](security)) |
| `TEMP_MAX_ENTRIES` | `10000` | temporary values of one app ([Database](database)) |
| `CLIENT_IP_HEADER`, `TRUSTED_PROXY_IPS` | `x-real-ip` | the address of the client behind a proxy ([Security](security)) |

The database keys are in [Database](database), the keys of passwords, sessions and the admin console in [Security](security) and [Admin console](admin).

A `.env` for a server with two apps (keys and passwords left out):

```text
SERVER_ROOT_PATH=dist/server_root
BIND_IP=127.0.0.1
HTTP_PORT=11080
HTTPS_PORT=0
APPS=shop,blog
DOMAINS:shop=shop.example.com
DOMAINS:blog=blog.example.com
LOG_FOLDER=./dist/log
DB_TYPE=sqlite
```

## Ports and SSL

HTTP and HTTPS can run together, each on its own port. HTTPS uses SNI: every domain of an app gets the certificate of `SSL_KEY_PATH:<app>` / `SSL_CRT_PATH:<app>`; a host without its own certificate takes the one of its parent domain, then the default one (`SSL_KEY_PATH` / `SSL_CRT_PATH`). New certificate files are loaded without a restart: "reload certs" on the Release page of the [admin console](admin).

For local HTTPS, make a certificate with mkcert: `mkcert example.com "*.example.com" localhost 127.0.0.1 ::1`.

Behind nginx (see [Deploy](deploy)) the server usually speaks HTTP only, on `127.0.0.1`.

## Workers and limits

The primary process starts one worker per CPU core (one with `NODE_ENV=development`). Each worker has these limits:

| Limit | Default | Change it in `apps/server/src/index.ts` |
| --- | --- | --- |
| request body | 5 MB, then 403 | `setMaxRequestSize(bytes)` |
| requests at the same time | 100, then 503 | `setMaxRequestCount(n)` |
| of them from one address | 40, then 503 | `MAX_REQUESTS_PER_IP` |
| a request without data | 30 s | `setRequestTimeout(ms)` |
| headers / whole request | 20 s / 120 s | `REQUEST_TIMEOUT_SECONDS` |
| `Server` header | `nginx/1.19.2` | `setServerName(name)` |

The functions come from `lupine.api/server` and are called before `appStart.start`.

## Folders

```text
dist/
  server_root/              SERVER_ROOT_PATH
    server/                 index.js, server-loader.js
    <app>_web/              the web files (rebuilt by every build)
    <app>_api/              index.js, the API bundle (rebuilt by every build)
    <app>_data/             never touched by the build:
      sqlite3.db            the SQLite database (SQLITE_FILENAME)
      config.json           settings of the app (apiStorage)
      resources/            api/resources of the templates (copyFiles): install SQL, config_default.json
      backups/              backups of the admin console
      admin-audit.log       what was done in the admin console
  log/                      log files (LOG_FOLDER=./dist/log)
```

The Logs page of the admin console reads `<SERVER_ROOT_PATH>/../log`, so keep `LOG_FOLDER` there (`./dist/log` with the default `SERVER_ROOT_PATH`).

## Logs

```ts
import { Logger } from 'lupine.api';

const logger = new Logger('orders');
logger.info('order', orderId, 'paid');
logger.error('payment failed', err.message);
```

The workers send their lines to the primary process, which writes them: `<time> <LEVEL> [<pid>] [orders] ...`. A file that reaches `LOG_MAX_SIZE` is followed by the next one; `LOG_MAX_COUNT` files are kept.

See also: [Deploy](deploy), [Admin console](admin).
