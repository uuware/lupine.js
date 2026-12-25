---
title: Database
---

# Database

Every app has one database connection, made when its API is loaded. `apiCache.getDb()` returns it.

```ts
import { apiCache, ApiHelper, ApiRouter, dbExpression } from 'lupine.api';

const notes = new ApiRouter();
notes.get('/list', async (req, res) => {
  const db = apiCache.getDb();
  const rows = await db.select('SELECT id, title FROM $__note WHERE title LIKE ? ORDER BY id DESC LIMIT 50', ['%a%']);
  return ApiHelper.sendJson(req, res, { status: 'ok', rows });
});
notes.post('/add', async (req, res) => {
  const data = req.locals.json() as { title?: unknown };
  if (typeof data?.title !== 'string' || !data.title.trim()) return ApiHelper.sendJson(req, res, { status: 'error' }, 400);
  const db = apiCache.getDb();
  await db.transaction(async (trx) => {
    await trx.insertObject('$__note', { title: data.title as string, created_at: new Date().toISOString() });
    await trx.updateObject('$__counter', { notes: dbExpression('notes + 1') }, { id: 1 });
  });
  return ApiHelper.sendJson(req, res, { status: 'ok' });
});
```

`$__` in SQL and in table names becomes the prefix of the tables (`DB_TABLE_PREFIX`, `tbl_` by default).

## Settings

The database of an app is set in `.env`. Every key can be given for one app: `DB_TYPE:shop=mysql` wins over `DB_TYPE=sqlite`.

| Key | Default | |
| --- | --- | --- |
| `DB_TYPE` | `sqlite` | `sqlite`, `mysql`, `mariadb`, `postgres` (`postgresql`), `sqlserver` (`mssql`), `oracle`, or `none` (no database) |
| `DB_HOST`, `DB_PORT` | | the server of the database |
| `DB_USER`, `DB_PASSWORD`, `DB_DATABASE` | | |
| `DB_TABLE_PREFIX` | `tbl_` | what `$__` becomes |
| `DB_POOL_MIN`, `DB_POOL_MAX` | `1`, `5` | connections of the pool |
| `DB_CONNECTION_TIMEOUT` | `10000` | ms |
| `SQLITE_FILENAME` | `sqlite3.db` | relative: in `<app>_data`; `:memory:` |
| `SQLITE_JOURNAL_MODE` | `WAL` | `DELETE`, `TRUNCATE`, `PERSIST`, `MEMORY`, `WAL`, `OFF` |
| `SQLITE_BUSY_TIMEOUT`, `SQLITE_READONLY`, `SQLITE_FILE_MUST_EXIST`, `SQLITE_FOREIGN_KEYS` | | |
| `MYSQL_CHARSET`, `MYSQL_TIMEZONE`, `MYSQL_SSL`, `MYSQL_DATE_STRINGS`, `MYSQL_QUEUE_LIMIT` ... | | options of the mysql2 pool |
| `MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL` | `true` on this computer, else `false` | MySQL 8 and later without TLS: take the key that encrypts the password from the server. In a network that others use, `MYSQL_SSL=true` instead |
| `PG_CONNECTION_STRING` | | `postgres://user:password@host:5432/db`, in place of `DB_HOST` ... (the form of most cloud databases) |
| `PG_SSL` | | `true`, or the options of node's tls as JSON (`{"ca":"..."}`) |
| `PG_SCHEMA` | `public` | the schema of the tables |
| `SQLSERVER_ENCRYPT`, `SQLSERVER_TRUST_SERVER_CERTIFICATE`, `SQLSERVER_INSTANCE_NAME` ... | | options of mssql |
| `ORACLE_CONNECT_STRING`, `ORACLE_SCHEMA` ... | | options of oracledb |

The drivers are not installed with lupine.api: the project installs the one of its database, `better-sqlite3` (SQLite), `mysql2` (MySQL, MariaDB), `pg` (PostgreSQL), `mssql` (SQL Server) or `oracledb` (Oracle), such as `npm install mysql2`. A project of create-lupine has `better-sqlite3`. A release folder lists only the driver of its `DB_TYPE` ([Deploy](deploy)).

## The helpers

| Method | |
| --- | --- |
| `select<T>(sql, params?)` | rows |
| `execute(sql, params?)` | INSERT, UPDATE, DELETE, DDL: the result of the driver |
| `transaction(async (trx) => ...)` | all or nothing; use `trx` inside |
| `selectObject(table, fields?, where?, orderSql?, limit?, offset?)` | rows |
| `selectOneRow(table, fields?, where?, orderSql?)` | a row or `undefined` |
| `selectOneResult(table, field, where?)` | one value |
| `insertObject(table, values)` | |
| `updateObject(table, values, where?)` | |
| `deleteObject(table, where)` | an empty `where` deletes all rows |
| `getAllTableNames()`, `testConnection()`, `truncateTable(table)` | |
| `db.type` | `'sqlite'`, `'mysql'` ... |

- Always pass what users send as parameters (`?`), never inside the SQL text.
- The values of `insertObject`, `updateObject` and of where objects must be strings, numbers, booleans, `null`, `Date` or `Buffer`; an array or an object (what a request can send instead of a text) is an error. The keys must be column names.
- SQL of your own code in a value: `dbExpression('notes + ?', [1])`. A list in a where object: `{ id: dbIn([1, 2, 3]) }`.
- A where value that is `undefined` is left out (an optional filter of a `select`), but never all of them: `{ id: req.json().id }` of a request without an id is an error, not every row. In `updateObject` and `deleteObject` no where value may be `undefined` (`{ id, user_id: userId }` without `userId` would change the row of another user). For no condition at all, pass no where object (or `{}`).
- With MySQL, the values of `select` and `execute` must be scalars too (the driver would write an object or an array into the SQL).
- For SQLite and MySQL, the note template reads `insertId` and `affectedRows` from the result of `execute` (`api/src/service/db.ts`).

### PostgreSQL

The same SQL works there: lupine.api turns `?` into `$1, $2 ...`, `` `name` `` into `"name"`, and `LIKE` into `ILIKE` (no case, as in SQLite and MySQL), outside quoted text. Besides:

- `execute` of an INSERT gives `[{ insertId, affectedRows, changes }]` like the others (it adds `RETURNING *`); an UPDATE or DELETE `affectedRows`.
- `BIGINT` (and `COUNT(*)`), `NUMERIC` come as numbers, dates and times as text, as with MySQL.
- An id column: `id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY`. An INSERT that gives the ids itself (a restore, a copy) moves the sequence past them.
- Column types are strict: a `BIGINT` column refuses `'abc'` where SQLite would keep it; `VARCHAR(n)` refuses longer text, as MySQL does.
- `NULL`s sort last (SQLite and MySQL: first); write `NULLS FIRST` when it matters.

```bash
# a PostgreSQL for tests
docker run -d --rm --name pg -e POSTGRES_PASSWORD=secret -e POSTGRES_DB=app -p 127.0.0.1:5432:5432 postgres:17-alpine
```

## Tables

The templates keep their tables as SQL in `api/resources/install.sqlite.sql` and `install.mysql.sql`. `lupine.json` copies `api/resources` to `<app>_data/resources`, and DB > Create Tables in the [admin console](admin) runs `install.<DB_TYPE>.sql` from there (lines starting with `#` are comments, statements end with `;`).

```sql
CREATE TABLE $__note (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title VARCHAR(200) NOT NULL DEFAULT '',
  created_at VARCHAR(30) NOT NULL DEFAULT ''
);
```

The note template (fullstack-note) makes its tables itself, with `CREATE TABLE IF NOT EXISTS`, the first time they are needed; the SQL files are for a database made by hand.

## Values for all workers

The workers don't share memory. `apiStorage` keeps values of the app in the primary process, so every worker sees the same:

```ts
import { apiStorage } from 'lupine.api';

// settings: saved in <app>_data/config.json
const title = await apiStorage.getWeb('siteTitle'); // the key WEB.siteTitle
apiStorage.setApi('lastImport', new Date().toISOString()); // the key API.lastImport
await apiStorage.save();

// temporary values: in memory only, gone after a restart
apiStorage.setTemp(`code:${email}`, code, 600); // 10 minutes; without ttl: an hour
const saved = await apiStorage.getTemp(`code:${email}`); // undefined: none or expired
apiStorage.setTemp(`code:${email}`, undefined); // removed
const strokes = await apiStorage.getTempWithPrefix('board:main:'); // { key: value }, the oldest first
```

- Settings: `get` / `set` (any key), `getWeb` / `setWeb` (`WEB.` keys, which the front end may read), `getApi` / `setApi` (`API.` keys), `getWebAll()`, `getApiAll()`, `getWithPrefix(prefix)`. `save()` writes `config.json`; the server saves it when it stops, too. Without `config.json` the settings come from `<app>_data/resources/config_default.json`. The admin console edits them (Settings, Web Settings, API Settings). The values are encrypted in `config.json` ([Security](security)).
- Temporary values are strings; at most `TEMP_MAX_ENTRIES` (10000) per app, then the oldest go. They also work outside a request (in `onMessage` of a WebSocket, in a timer).

`apiCache` is the cache of the API in one worker: `getDb()`, `getAppData()` (`appName`, `hosts`, `webPath`, `dataPath`, `apiPath`, `dbConfig`), and inside a request `getAppName()`, `getLang()`, `getUuid()`.

## Backups

DB > Backups in the [admin console](admin) saves all tables as gzipped JSON (any database) or a copy of the SQLite file into `<app>_data/backups`, and restores chosen tables in one transaction.

### The whole site

A backup of the whole site is one file, `<app>-site-<time>.tar.gz`, that any tar program opens:

| In it | |
| --- | --- |
| `db.json.gz` | all tables (the same dump as above), with the `CREATE` statements (SQLite, MySQL) and the columns of each table in the manifest |
| `files/<folder>/…` | the folders of the data that the app names: `defineBackupFolder('uploads')`; lupine.cms names `cms-media` and `cms-packs` |
| `manifest.json` | the app, the time, the database, notes (`defineBackupNote`: the CMS lists the files that are in a bucket instead of on the disk), and the size and sha256 of each file |

DB > Backups > **The whole site** makes one now, or every day at a time (days of the week, a time zone), keeps the newest *keep* in each place, and lists the last runs and how long they took. The time is the [job](jobs) `site-backup` (Admin > Jobs shows it too): one backup or restore runs at a time over all servers that share the database, whoever starts it. The settings and the runs are in files of the data folder (`.lupine-state`, encrypted), not in the database: pods without a shared data folder have settings of their own, so set the time on one of them. A run that fails goes to `BACKUP_NOTIFY_URL` (a POST of JSON with `text`: a chat webhook, ntfy) and, with lupine.cms, by mail to `BACKUP_NOTIFY_EMAIL` (the site's mail, `CMS_MAIL`).

**The site is closed while the backup is made** (on by default), and always during a restore: visitors get a page with a message (503, `Retry-After`), in their language (the page has an English and a Chinese one to change), and the API answers 503 too. The tables and files in the backup are then one moment of the site; with it off, what visitors change meanwhile (orders, comments, uploads) may be in it only in part, so turning it off asks again. Signed-in admins still see the site, with a note in the bottom right corner (the message, since when, when it should end); so do the allowed addresses of the maintenance mode. The site opens again when the file is made (sending it to the places comes after), also when the backup fails; a maintenance mode that an admin turned on stays as it is. If the server stops halfway, it opens by itself within ten minutes. The page shows how long the last backup took: that is about how long the site is closed. The health check stays 200 (with `maintenance: true`), so a load balancer keeps the server.

A **restore** checks every file against the manifest first, makes a dump of the tables as they are, closes the site to visitors (it stays closed when an admin had closed it before) and pauses the jobs, replaces all tables in one transaction (tables that are missing are made: from the `CREATE` statements on the same kind of database, else from the columns, so a backup of SQLite goes into PostgreSQL), then swaps the folders. When something fails, the folders go back and the tables are as they were. The state of the server (`$__lupine_state`: its jobs, the maintenance mode) is never replaced, also not by a restore of single tables.

**Places.** The data folder (`backups`) is always there. Add others on the page, with **+ S3**, **+ WebDAV**, **+ Dropbox**, **+ Google Drive**, **+ OneDrive** or **+ Email**: a name, the keys, Save. As many of each kind as you want. Then tick where backups go: one or more, for the daily ones (Save) and for **Back up now**. When one place fails, the others still get the file, and the run says which one failed.

They are the same storages as in Server Info > **Cloud Storage**, where they are changed, connected, tested and deleted, and where other parts of the site choose one (lupine.cms: [where the media are kept](../cms/site#where-the-files-are-kept)). Their keys are kept encrypted with `CRYPTO_KEY` in the settings of the app (`config.json`) and are never sent back to the browser. One that is in use can't be deleted.

- **S3** (AWS S3, R2, OSS, COS, MinIO, B2): backups go to `backups/` in the folder you name. Use a bucket that nobody can read from the web, not the public one of the media. Large files go in parts.
- **WebDAV**: Nextcloud, ownCloud, Nutstore, a NAS, with an app password.
- **Dropbox, Google Drive, OneDrive**: register an app with the service. The dialog shows the redirect address it needs (`https://<site>/api/admin/site-backup/oauth`; behind a proxy that changes the address, `BACKUP_OAUTH_REDIRECT`). Save its id and secret, then **Connect** signs in to the account. The refresh token is kept in the data folder (`.lupine-state`), encrypted.
- **Email**: the file as an attachment, by your SMTP server. Only for small sites: a backup over the limit (20 MB unless you change it) isn't sent, and the run says so. The server can't list, restore or delete what is in a mailbox: download it there and restore the file.

**Test** writes, lists and removes a small file (Email: sends one).

**Places in code.** A place can also be set in the server's code, with its keys in `.env` (`KEY:<app>` before `KEY`), for servers that are set up without the admin:

```ts
import { useS3Backup } from 'lupine.api/backup-s3';
import { useWebdavBackup } from 'lupine.api/backup-webdav';
import { useDropboxBackup } from 'lupine.api/backup-dropbox';
import { useGoogleDriveBackup } from 'lupine.api/backup-gdrive';
import { useOneDriveBackup } from 'lupine.api/backup-onedrive';
useS3Backup();
```

| Place | .env |
| --- | --- |
| S3-compatible (AWS S3, R2, OSS, COS, MinIO, B2) | `BACKUP_S3_ENDPOINT`, `BACKUP_S3_BUCKET`, `BACKUP_S3_KEY_ID`, `BACKUP_S3_SECRET`, `BACKUP_S3_REGION`, `BACKUP_S3_PREFIX` (default `backups/`), `BACKUP_S3_PATH_STYLE`. A bucket that nobody reads from the web, not the public one of the media. Large files go in parts. |
| WebDAV (Nextcloud, ownCloud, 坚果云 / Nutstore, a NAS) | `BACKUP_WEBDAV_URL` (the folder), `BACKUP_WEBDAV_USER`, `BACKUP_WEBDAV_PASSWORD` (an app password) |
| Dropbox | `BACKUP_DROPBOX_APP_KEY`, `BACKUP_DROPBOX_APP_SECRET`, `BACKUP_DROPBOX_PATH` (default `/lupine-backups`) |
| Google Drive | `BACKUP_GDRIVE_CLIENT_ID`, `BACKUP_GDRIVE_CLIENT_SECRET`, `BACKUP_GDRIVE_FOLDER` (default `lupine-backups`; the app sees only what it made) |
| OneDrive | `BACKUP_ONEDRIVE_CLIENT_ID`, `BACKUP_ONEDRIVE_CLIENT_SECRET`, `BACKUP_ONEDRIVE_PATH`, `BACKUP_ONEDRIVE_TENANT` (default `common`) |

The cloud drives among them are connected on the page too; a token got elsewhere can go in `BACKUP_<NAME>_REFRESH_TOKEN`.

More folders without code: `BACKUP_FOLDERS=uploads,exports`. `BACKUP_SCHEDULE=off`: a server that never makes the scheduled ones (`JOBS=off`: no jobs at all). Your own place: `defineBackupTarget({ name, put, list, get, remove })`. After a restore, `onSiteRestored(fn)` runs (caches to empty); after each run, `onSiteBackup(fn)`.

**From the command line**, with the key of the site (as for `lupine-build --deploy`: a token of the Access tokens page or `<DEV_ADMIN_USER>:<password>`, from `--token-file`, or `RELEASE_TOKEN` of `--env` or of the environment):

```bash
npx lupine-backup make --site=https://shop.example.com --env=.env --out=backups   # make one, download it
npx lupine-backup make --site=… --env=.env --offline=false                        # the site stays open
npx lupine-backup make --site=… --env=.env --message-en="Back at 3:40" --message-zh="3:40 恢复"
npx lupine-backup list --site=https://shop.example.com --env=.env --target=s3
npx lupine-backup download shop-site-20261221-033000-123.tar.gz --site=… --env=.env --target=s3
npx lupine-backup restore backups/shop-site-20261221-033000-123.tar.gz --site=https://new.example.com --env=.env --yes
npx lupine-backup schedule --site=… --env=.env --on=true --time=03:30 --tz=Asia/Shanghai --keep=14 --targets=local,s3 --offline=true
```

`--target` and `--targets` take `local`, the names of places in code (`s3`, `webdav` …) and the ids of storages added in the admin (`dropbox-1a2b3c`; a name that isn't there is answered with the list of them).

`restore` sends a file of this computer to the server first; with `--target=s3` and a name, the server fetches it from there. Moving a site: start the new server (its tables are made), then `restore` the file there.

See also: [Routes](routes), [Security](security).
