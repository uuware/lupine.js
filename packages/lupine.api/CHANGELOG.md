# Changelog

## 1.3.8 — 2026-12-21

- PostgreSQL: `DB_TYPE=postgres` with the optional peer `pg` (`PG_CONNECTION_STRING`, `PG_SSL`, `PG_SCHEMA`). The same SQL works as for the other databases (`?` placeholders, backtick names and `LIKE` are translated). `insertId` comes from `RETURNING`; `BIGINT` and `NUMERIC` are numbers. Admin backups restore into it.
- Two-step sign-in (TOTP) for the admin: codes from Google or Microsoft Authenticator, 10 backup codes stored as hashes, a code can't be used twice. Set it up in Account > Two-step sign-in. A wrong code counts as a failed sign-in. `DEV_ADMIN_TOTP` for the dev admin; `setTwoStepStore` for your app's own accounts.
- `GET /api/health` for load balancers and probes: checks the database (`?deep=1` also the data folder) and your own checks (`defineHealthCheck`). Answers 200 or 503, also in maintenance mode, never cached, without versions or errors.
- Jobs at times: `defineJob(name, { every } | { at, days, monthDays, tz }, fn, options)`. Each time runs once over all servers (claimed in the database), never twice at once, with a timeout; missed times are skipped unless `catchUp`. The last 50 runs are kept; failures go to `onJobDone` and `JOB_NOTIFY_URL`. Admin > Jobs (dev admin): run now, pause, another time. `/api/admin/jobs/*` also takes a key. `JOBS=off` for a server that runs none.
- Backups of the whole site: the database and the data folders in one `.tar.gz` with a sha256 manifest, now or at a time of the day (the job `site-backup`), the newest ones kept. Restore checks the files, creates missing tables (also from another kind of database) and swaps the folders. New `lupine-backup` command (make, list, download, restore, schedule). `BACKUP_NOTIFY_URL` gets a POST (JSON) when a backup fails.
- While a backup is made the site is closed to visitors by default, and always during a restore, which also pauses the jobs (a message in their language; `--offline=false` / the checkbox keeps it open). It opens again when the file is made, also after a failure, and by itself if the server stops.
- The maintenance mode is kept in the database when there is one (all servers see it), may end by itself (`until`), and signed-in admins see a note with its message in the bottom right corner of the site and the admin console.
- One backup or restore runs at a time, whoever starts it, over all servers. The settings, runs and cloud tokens of the backups are in encrypted files of the data folder, not in the database.
- On each server one worker looks for due jobs, not all of them.
- What the admin saves is encrypted with `CRYPTO_KEY` (`DEV_CRYPTO_KEY` without it): the values in `config.json` and the settings of the backups. Plain values are taken over by themselves; `CRYPTO_KEY_OLD` for a changed key. New `sealValue` and `openValue`.
- lupine.api keeps its own state (jobs, maintenance) in one table, `$__lupine_state`, made when it is first needed.
- Admin > Cloud Storage (dev admin): S3 buckets, WebDAV folders, Dropbox, Google Drive, OneDrive and mailboxes, added with their keys in the admin, as many as you want. The keys are encrypted with `CRYPTO_KEY` and never sent back to the browser. Test, connect, see what uses them.
- Backups go to any of them: add one on the Backups page, tick one or more, also for a backup made now. No code or `.env` is needed any more. A mail carries the backup as an attachment (20 MB by default). A place that is gone or fails doesn't stop the others.
- `defineStorageUse`, `listStorages`, `getStorage`, `s3OptionsOf`: other parts of an app can choose one of the storages.
- New `lupine.api/mail`: `smtpMail(url, from)` sends a mail by SMTP, with attachments and a time limit; `.check()` tests the server without sending.
- Backup destinations can also be set in code, on their own import paths: `lupine.api/backup-s3`, `backup-webdav`, `backup-dropbox`, `backup-gdrive`, `backup-onedrive` (connect them in the admin; refresh tokens are stored encrypted).
- New `lupine.api/s3`: a small client for S3-compatible storage (AWS S3, R2, OSS, COS, MinIO) without an SDK: put, get with a range, head, delete, list.
- New `lupine.api/push`: push notifications through APNs, FCM HTTP v1 and HarmonyOS Push Kit, without an SDK. Tokens that no longer belong to the app are reported as gone. The data of a tapped notification reaches `onNotification` in lupine native apps.
- `TRUSTED_PROXY_HOPS`: the client address from `x-forwarded-for` behind several proxies (CDN, load balancer, ingress).
- `ApiHelper.sendFile` can mark a file as immutable.
- Cross-site calls: a page of another host may call an app with cookies only when that host is in the app's own `DOMAINS:<app>` or the new `CORS_HOSTS:<app>`. The admin takes changes only from its own pages and is never open to other sites. New `isOwnOrigin(req)` for the filter of your own API.
- Login guard: `loginGuard.begin(req)` counts a try before the password is checked, so tries at the same time are limited too; when the primary process doesn't answer, each worker counts itself. An app's admin hook may answer `'answered'` (asks for the second code) or `'failed'`: neither clears the failed tries.
- Two-step sign-in: another phone needs a code of the one now, and wrong codes there count as failed sign-ins.
- `use('/x', check, router)`: the check also runs for the WebSockets of that router.
- `req.locals.longPoll()`: a request that waits gives its place among the requests being processed back (1000 may wait).
- New `fetchPublic(url, options)`: a request to an address that a user chose, only to the public internet (the address of the connection is checked, also IPv4 addresses inside IPv6 ones), with limits.
- New headers on every answer, also on early errors: `Content-Security-Policy: frame-ancestors 'self'`, `Referrer-Policy`.
- `X-Forwarded-Proto` is read only from a trusted proxy. `TRUSTED_PROXY_IPS` with nothing that is an address trusts nobody.
- `DEV_TOKEN` opens the WebSocket of the dev tools only on a dev server. The maintenance mode also closes pages whose address looks like a file. Logs: no secrets from addresses or connection strings, no forged lines. S3 keys with `..` are refused.
- Where objects: a value that is `undefined` no longer widens a query to every row. All of them undefined (`{ id: req.json().id }` without an id) is an error in `selectObject` / `selectOneRow` / `selectOneResult`, and in `updateObject` / `deleteObject` any undefined where value is (a condition left out would change other rows). With MySQL, `select` / `execute` take scalar values only (mysql2 would write an object or an array into the SQL).
- MySQL 8 and later on the same computer works without TLS (mysql2 refuses its sign-in by default); `MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL=true` for a server in a network of your own.
- **Upgrade:** an older lupine.api can't read the encrypted `config.json`: keep a copy before you go back. A script that reads the file uses `openValue`.
- **Upgrade:** a name in `DOMAINS:` no longer lets the pages of its subdomains call with cookies. If yours do, add `CORS_HOSTS:<app>=*.example.com` (or their names), and take the new `apps/server/src/index.ts` of a fresh project.
- **Upgrade:** a server whose proxy has a public address needs `TRUSTED_PROXY_IPS`, or its cookies lose `Secure`.
- **Upgrade:** code that passes `undefined` in a where object of `updateObject` / `deleteObject` on purpose leaves that key out instead.
- A sign-out ends the session on the server too (a copy of the cookie is worth nothing), and Account > Sign out the other devices ends all others; a changed two-step sign-in does the same. `revokeSession`, `revokeSessionsBefore`, `isSessionRevoked`; `setAppAdminHookEndOthers` for your app's admins.
- Login guard: failures are counted by the name that was tried. A sign-in forgets only those of its own name, so an admin can't clear guesses of the dev admin's password. `begin`, `clear` and `undo` take the name.
- New `sharedLimit` (`over`, `wait`, `once`, `undo`): limits counted over all workers, with `SHARED_LIMITS=db` over all servers. Used for the parts of uploads and the codes of the two-step sign-in, which work once on whichever worker.
- At most 40 requests of one address at the same time in each worker (`MAX_REQUESTS_PER_IP`).
- `STRICT_HOSTS=true` for sites whose subdomains are of others: only named hosts open an app, and the cookies of sign-ins get the prefix `__Host-`.
- The admin runs scripts of its own site only (CSP). **Upgrade:** an admin page of yours that loads a script from elsewhere needs `adminFrameHelper.setScriptSources([...])`.
- The audit log keeps five files; failed sign-ins have a file of their own.
- `lupine-build --deploy`, the Release page and lupine-native's asset upload don't follow redirects (the key would go along). `lupine-backup` writes only names of backups, never over a file that is there.
- `--deploy` and `--release` send and copy `.env.development` only when you name it. Certificates and env files outside of the project go into the release folder.
- Connecting a cloud drive works once, and only in the browser that asked for it; the page and the audit log say which account it is.
- Restoring checks how much a backup unpacks to. The pages of the documentation tool no longer run code in the head of a markdown file.
- `updateObject` and `deleteObject` without a condition are an error; all rows need `{ all: true }`. `selectOneRow` and `selectOneResult` refuse a condition that is `undefined`. Placeholders of Oracle and SQL Server: a backslash in a text and `?` in comments are left alone.
- SQL Server: the certificate is checked, except on this machine. **Upgrade:** a remote server with a certificate you made yourself needs `SQLSERVER_TRUST_SERVER_CERTIFICATE=true`.
- Each access token is stored by itself, so two workers can't undo each other's changes; the old list is taken over. Runs of jobs without a database are found again and cleaned up.
- `looksLikeFile`, and `checkContent` of `parseFormData`: files must be what the browser says they are.
- Web Settings say that every visitor can read them, and ask before a value that looks like a key is saved. The address that gets the site's mails can be set in API Settings (`siteEmail`), where only the server sees it.
- The log says at the start where the address of a client comes from, and warns when a development server can be reached by other machines.
- `lupine-native dev`: the dev server gives a build only to the app it was made for. **Upgrade:** needs lupine.native.core 1.1.10; run `lupine-native dev` again.

## 1.3.7 — 2026-12-20

- esbuild ^0.28.2 (0.24 had a security advisory for its dev server).
- Optional peers `mysql2` ^3.23.1 and `mssql` ^12.7.0 (older versions have advisories).
- `lupine-build --release` also finds an app's packages in `apps/<app>/api/node_modules` (when npm did not hoist them).
- **Upgrade:** if you use MySQL or SQL Server, update `mysql2` or `mssql` to these versions.

## 1.3.6 — 2026-12-20

- An app can serve a path of a host (`DOMAINS:<app>=example.com/s`): it gets that path and below; the other paths go to the host's app (the longest path wins). Trusted hosts and certificates are those of the host.
- `lupine-build --dev` waits for the first builds before it starts the server, and no longer stops when an `index.html` is gone for a moment.
- `lupine-build` without a `.env` tells you to copy `.env-sample`.
- New export `adminAudit`.

## 1.3.5 — 2026-12-19

- The server-rendered page also gets the query of the address (`/search?q=...`).
- With several apps on one server, each app's SQLite file is in its own data folder, even when they share one config object.
- When the ports are busy, `lupine-build` names each program holding them once, and suggests `kill -9` if `kill` doesn't stop it.
- **Upgrade:** the old CMS of the admin is removed (its designer, pages, menus, content data and process classes). Use lupine.cms for pages, menus and flows.

## 1.3.4 — 2026-12-13

- The database drivers (`better-sqlite3`, `mysql2`, `mssql`, `oracledb`), `marked`, `gray-matter` and `javascript-obfuscator` are now optional peer dependencies.
- Admin: the theme button switches light and dark at once; new Test Themes and Test CSS pages; the admin pages use SVG icons instead of an icon font.
- **Upgrade:** install the database driver your project uses (for example `npm install better-sqlite3`), and `marked` / `gray-matter` / `javascript-obfuscator` if you use the features that need them.

## 1.3.3 — 2026-12-12

- Hot reload of lupine native apps: the dev server serves the new builds to the app (`/debug/native`, with `DEV_TOKEN`).
- Tools that release or upload to the server authenticate with a token from the Access tokens page, or with `<DEV_ADMIN_USER>:<password>`. Wrong keys count as failed logins.

## 1.3.2 — 2026-12-06

- `LOG_FOLDER` sets where the logs go (default `./log/`); the admin's log pages and files read from there.

## 1.3.1 — 2026-12-06

- First 1.x release.
- Admin passwords use layered salted scrypt. An old sha256 `DEV_ADMIN_PASS` still verifies, so servers can be updated one by one.
- WebSocket rooms.
- One admin, at `/admin`.
- `lupine-build --deploy` and `--release=<folder>`; smaller bundles.
- `lupine-build` makes the pages from markdown before the bundles, so one build is enough.

Earlier versions: see the git history.
