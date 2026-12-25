---
title: Deploy
---

# Deploy

```bash
npm run release     # a folder with what the server needs: dist/release/<project>
# copy it to the server, then there:
npm install --omit=dev
npm run start-production
```

Later updates go to the running server through its admin console, or with `lupine-build --deploy`.

## Building

`npm run build` is `lupine-build --env=.env.production --dev=0 --obfuscate=0`: it builds all apps of `APPS` into `SERVER_ROOT_PATH` (`dist/server_root`). The web and API folders are emptied first; `<app>_data` is never touched.

| Option of `lupine-build` | |
| --- | --- |
| `--env=<file>` | the env file (`.env.production`) |
| `--dev=1` | development: watch, rebuild, restart the server (`npm run dev`) |
| `--cmd=<script>` | the npm script that starts the server in development (`start-dev`) |
| `--apps=a,b` | only these apps, instead of `APPS` |
| `--obfuscate=1`, `--jsmap=1` | obfuscated bundles, source maps |
| `--mobile=1` | the entries for mobile (`env` of the entries in `lupine.json`) |
| `--release=<folder>` | build into a folder for a server (below) |
| `--deploy=<url>` | send what is built to a server (below) |

## A release folder

`npm run release` (in a project of create-lupine: `lupine-build --env=.env.production --dev=0 --obfuscate=0 --release=dist/release/<project>`) builds the apps into the folder and adds what the server needs to run them:

```text
dist/release/my-app/
  dist/server_root/    server, <app>_web, <app>_api, <app>_data
  dist/log/            for the log files
  .env, .env.production, the file of --env    copied when they are not there yet, mode 0600
  the certificates of SSL_KEY_PATH / SSL_CRT_PATH (relative paths), the key with mode 0600
  package.json         "start-production", and the packages that the bundles load
```

- Files that the folder already has (the env files, certificates, `<app>_data`, scripts of `package.json`) are kept, so you can build into the same folder again.
- `package.json` gets only the database driver of `DB_TYPE` (`better-sqlite3` for SQLite).
- `--set=KEY=VALUE` (more than once) changes lines of the folder's `.env`, for example for a test on the same computer: `--set=HTTP_PORT=11085 --set=BIND_IP=127.0.0.1`.
- A certificate with an absolute path is not copied: put it there on the server.

Copy the folder to the server (rsync, scp, an archive), then run `npm install --omit=dev` there. Check `.env` on the server: domains, ports, passwords.

## Running it

Run the server through the loader: it restarts the server when the admin console asks or after a crash, and stops it cleanly. Start it in the release folder.

```bash
npm run start-production    # node dist/server_root/server/server-loader.js --env=.env.production
```

With systemd (`/etc/systemd/system/my-app.service`):

```ini
[Unit]
Description=my-app
After=network.target

[Service]
User=app
WorkingDirectory=/srv/my-app
ExecStart=/usr/bin/node dist/server_root/server/server-loader.js --env=.env.production
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

`User` must be the owner of the folder: the env files are readable by their owner only. `systemctl stop` sends SIGTERM: the server saves the settings of the apps and ends (after 5 s it is killed).

Other ways:

```bash
pm2 start dist/server_root/server/server-loader.js --name my-app -- --env=.env.production
nohup npm run start-production > server.out 2>&1 &
```

## nginx in front

nginx takes ports 80 and 443 and the certificates; the server listens on `127.0.0.1` only (`BIND_IP=127.0.0.1`, `HTTPS_PORT=0`).

```nginx
# in the http block
map $http_upgrade $connection_upgrade {
  default upgrade;
  ''      close;
}

server {
  listen 443 ssl;
  server_name shop.example.com;
  ssl_certificate     /etc/letsencrypt/live/shop.example.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/shop.example.com/privkey.pem;
  client_max_body_size 5m;

  location / {
    proxy_pass http://127.0.0.1:11080;
    proxy_http_version 1.1;
    proxy_set_header Host $host;                       # the server selects the app by the host
    proxy_set_header X-Real-IP $remote_addr;           # the address of the client (login guard, logs)
    proxy_set_header X-Forwarded-Proto $scheme;        # Secure cookies behind the proxy
    proxy_set_header Upgrade $http_upgrade;            # WebSockets
    proxy_set_header Connection $connection_upgrade;
  }
}
```

- Without `Host $host` nginx sends `127.0.0.1:11080` as the host, and every request goes to the app of `127.0.0.1`, the app for all hosts, or gets 404.
- Without `X-Real-IP` all clients have the address of nginx, and one lockout of the [login guard](security) locks out everybody. The header must be set (overwritten) by nginx, as here.
- Limit the sign-in routes in front of the server too (`limit_req`), as the templates suggest.

## Several servers, pods, a CDN

| Setup | Database | Files (media, packs, uploads) | In front |
| --- | --- | --- | --- |
| one server | SQLite, or MySQL / PostgreSQL | the data folder of the server | nginx with the certificates, or the server's own https |
| one server, many cores | the same (the workers share it) | the data folder | the same: the workers of one server share sockets and rooms |
| several servers or pods | MySQL or PostgreSQL | object storage (S3 …) or one shared volume | a load balancer or ingress, http to the pods |
| any of them with a CDN | — | the media from the CDN (`MEDIA_PUBLIC_URL`) or through it | the CDN, then the above |

The server may run in several pods with http only, behind an ingress, a load balancer or a CDN (Akamai, Cloudflare, CloudFront): `X-Forwarded-Proto` tells it the request was https. What they must share:

- **The database**: MySQL or PostgreSQL ([Database](database)); SQLite is a file of one server.
- **Files the apps write**: a shared volume as the data folder, or object storage. lupine.cms keeps its media and app packs on S3 with `useS3Media()`; your own code can use `S3Client` of `lupine.api/s3` (AWS S3, R2, OSS, COS, MinIO; signed with node's crypto, no SDK).
- **The address of the client**: set `CLIENT_IP_HEADER` and `TRUSTED_PROXY_HOPS` ([Security](security)), or the login lockout counts the address of the proxy.
- **Counts**: `SHARED_LIMITS=db` counts codes, uploads, mails and tries together in the database; without it each pod counts for itself.
- **Jobs and backups**: each time of a [job](jobs) (the backup of the whole site too) runs on one pod only (they claim it in the database); send backups to S3, WebDAV or a cloud drive, not only to the data folder of a pod ([Database › The whole site](database)). The time of the backup is set on one pod (its settings are in the data folder), or on any when they share it. The maintenance mode is kept in the database too, so all pods close and open together.

What a CDN may keep, by the headers the server sends:

| | `Cache-Control` | |
| --- | --- | --- |
| media of lupine.cms (`/api/cms/media/…`) | `public, max-age=31536000, immutable` | names never reused: nothing to purge |
| js and css of the web bundles | long, with `?t=<build time>` | the cache key must include the query string (Akamai does by default) |
| pages and APIs | `no-store` | they differ by member and language |

Point the health check of the ingress or the CDN origin at `GET /api/health` (see above).

## Updates

### From the admin console

Access > Release in the [admin console](admin) of your computer (`npm run dev`, `/admin`) sends a build to a server:

1. Target URL: the address of the app on the server (`https://shop.example.com`); access token: a token of the server's Access > Tokens page, or `<DEV_ADMIN_USER>:<password>` of the server.
2. Check: the apps and folders on both sides.
3. Choose what to send: web folders, the API, the server, the env files; with or without a backup of each replaced file (`<file>.bak-<time>`, never in the web folder).
4. Then "refresh cache" (new web files and APIs) or "restart" (a new server bundle). The server keeps running the old code until then.

- The token can be saved in the page, encrypted; it expires after `RELEASE_TOKEN_EXPIRE_DAYS` (30).
- Targets in private networks or on this computer are refused unless `DEV_ALLOW_LOCAL_RELEASE=true`; `DEV_RELEASE_ALLOWED_HOSTS=a.com,b.com` allows only these hosts.
- Wrong tokens count in the login guard of the server.
- Env files are written with mode 0600 into the release folder of the server.

### From the command line

`lupine-build --deploy` uses the same endpoints of the server (`/api/admin/release/byClient...`):

```bash
# the key: RELEASE_TOKEN in .env or in the environment, or --token-file=<file>
lupine-build --env=.env.production --deploy=https://shop.example.com --app=shop --parts=web,api --backup
lupine-build --env=.env.production --deploy=https://shop.example.com --put=./logo.png --to=web:/assets/logo.png --overwrite
```

| Option | |
| --- | --- |
| `--app=<app>`, `--to=<app>` | the app here, and its name on the server when it differs |
| `--parts=` | `web` (all files of `<app>_web`), `api`, `server` (`index.js`, `server-loader.js`), `env` (replaces the env files of the server); default `web,api` |
| `--env-dir=`, `--env-files=` | where the env files to send are, and which (default `.env,.env.production`; `.env.development` opens the debug tools and the mock payments, so it is only sent when you name it) |
| `--release=<folder>` | send what `--release` built there |
| `--backup` | the server keeps a copy of each replaced file |
| `--put=<file> --to=<root>:<path>` | one file into `web`, `data`, `log` (`server`, `project` with `DEV_ENABLE_FILES=true`); `--overwrite` |
| `--token-file=<file>` | the key in the first line of a file (keep it out of git) |
| `--insecure` | allow `http://` to another machine |

The key is `RELEASE_TOKEN` (in the environment, or in `.env`, never in `.env.production`) or `--token-file`. It goes with every request, so only over https with a checked certificate; `http://` only to `localhost`. Nothing is restarted: refresh or restart on the Release page when you have checked the result.

### Upgrading lupine.api and lupine.cms

1. Read the `CHANGELOG.md` of each package between your version and the new one; what you must change is marked **Upgrade:**.
2. Back up the whole site first (`lupine-backup make`, [Database › The whole site](database)).
3. Update the packages, build, test on your computer, then release as above.

The database follows by itself, only by adding:

- lupine.cms makes its tables when they are first needed (`CREATE TABLE IF NOT EXISTS`): the tables of a new version appear on its first request. The columns of its existing tables have not changed in 1.x; if a release ever changes one, its changelog gives the SQL to run.
- lupine.api makes its own table (`$__lupine_state`: jobs, the maintenance mode) only when it first writes something there.
- The table of a collection follows its definition when the collection is saved in the designer. Its **Table** tab ([Data](../cms/data)) shows where a table and its definition differ, with the SQL of each change; the safe ones are done at a click, a rebuild keeps the old table as a backup.
- SQL Server and Oracle: make the tables yourself (the same columns as on MySQL).
- Your app's own tables are yours: make them with `CREATE TABLE IF NOT EXISTS` and add a column after checking `db.getTableInfo(table)`.

With several pods, update them one at a time: the changes only add tables, so the old and the new code can run side by side for a while.

## Restarts

| | What happens |
| --- | --- |
| refresh cache (Release page) | every worker loads the API bundles again and forgets the cached pages; WebSocket rooms are closed (1012) |
| restart (Release page) | the loader stops the server and starts it again |
| reload certs (Release page) | new certificate files, without a restart |
| a crash | the loader starts the server again after 0.5 s (3 s when it crashed again within 5 s) |
| a worker dies | the primary process starts a new one |

## Health check

`GET /api/health` (or `HEAD`) answers each app that has an API, for a load balancer, Kubernetes probes or an uptime monitor:

```json
{ "status": "ok", "app": "my-app", "uptime": 5130, "maintenance": false, "checks": { "db": "ok" } }
```

- 200 when every check is `ok`, 503 when one is not; each check has two seconds.
- `db` runs `SELECT 1`; `?deep=1` also writes and removes a small file in the data folder (`disk`).
- It is answered in the maintenance mode too (`maintenance: true`), is never cached (`Cache-Control: no-store`), and tells no versions, paths or error texts.
- An app adds its own checks: `defineHealthCheck('queue', async () => queueAge() < 60)` (true = ok, false or a short word = not ok); `defineHealthCheck('queue')` removes it.

```yaml
# Kubernetes
livenessProbe:  { httpGet: { path: /api/health, port: 8080 }, periodSeconds: 10 }
readinessProbe: { httpGet: { path: /api/health, port: 8080 }, periodSeconds: 5 }
```

The request needs the app's host name when one server has several apps (`httpHeaders: [{ name: Host, value: example.com }]`).

## Logs

- The log files are in `LOG_FOLDER` (`dist/log`): Server Info > Logs of the admin console, and "view log" on the Release page for a target server.
- What the loader prints (starts, restarts, crashes) goes to its output: `journalctl -u my-app` with systemd, `pm2 logs`, or the file of `nohup`.

See also: [The server](app), [Admin console](admin), [Security](security).
