# Changelog

## 1.3.8 — 2026-12-21

- PostgreSQL: `DB_TYPE=postgres` with the optional peer `pg` (`PG_CONNECTION_STRING`, `PG_SSL`, `PG_SCHEMA`). The same SQL works as for the other databases (`?` placeholders, backtick names and `LIKE` are translated). `insertId` comes from `RETURNING`; `BIGINT` and `NUMERIC` are numbers. Admin backups restore into it.
- Two-step sign-in (TOTP) for the admin: codes from Google or Microsoft Authenticator, 10 backup codes stored as hashes, a code can't be used twice. Set it up in Account > Two-step sign-in. A wrong code counts as a failed sign-in. `DEV_ADMIN_TOTP` for the dev admin; `setTwoStepStore` for your app's own accounts.
- `GET /api/health` for load balancers and probes: checks the database (`?deep=1` also the data folder) and your own checks (`defineHealthCheck`). Answers 200 or 503, also in maintenance mode, never cached, without versions or errors.
- Backups of the whole site: the database and the data folders in one `.tar.gz` with a sha256 manifest, now or every day (one server of many takes the day), the newest ones kept. Restore checks the files, creates missing tables (also from another kind of database) and swaps the folders. New `lupine-backup` command (make, list, download, restore, schedule). `BACKUP_NOTIFY_URL` gets a POST (JSON) when a backup fails.
- Backup destinations on their own import paths: `lupine.api/backup-s3`, `backup-webdav`, `backup-dropbox`, `backup-gdrive`, `backup-onedrive` (connect them in the admin; refresh tokens are stored encrypted).
- New `lupine.api/s3`: a small client for S3-compatible storage (AWS S3, R2, OSS, COS, MinIO) without an SDK: put, get with a range, head, delete, list.
- New `lupine.api/push`: push notifications through APNs, FCM HTTP v1 and HarmonyOS Push Kit, without an SDK. Tokens that no longer belong to the app are reported as gone. The data of a tapped notification reaches `onNotification` in lupine native apps.
- `TRUSTED_PROXY_HOPS`: the client address from `x-forwarded-for` behind several proxies (CDN, load balancer, ingress).
- `ApiHelper.sendFile` can mark a file as immutable.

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
