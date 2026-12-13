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
| `DB_TYPE` | `sqlite` | `sqlite`, `mysql`, `mariadb`, `sqlserver` (`mssql`), `oracle`, or `none` (no database) |
| `DB_HOST`, `DB_PORT` | | the server of the database |
| `DB_USER`, `DB_PASSWORD`, `DB_DATABASE` | | |
| `DB_TABLE_PREFIX` | `tbl_` | what `$__` becomes |
| `DB_POOL_MIN`, `DB_POOL_MAX` | `1`, `5` | connections of the pool |
| `DB_CONNECTION_TIMEOUT` | `10000` | ms |
| `SQLITE_FILENAME` | `sqlite3.db` | relative: in `<app>_data`; `:memory:` |
| `SQLITE_JOURNAL_MODE` | `WAL` | `DELETE`, `TRUNCATE`, `PERSIST`, `MEMORY`, `WAL`, `OFF` |
| `SQLITE_BUSY_TIMEOUT`, `SQLITE_READONLY`, `SQLITE_FILE_MUST_EXIST`, `SQLITE_FOREIGN_KEYS` | | |
| `MYSQL_CHARSET`, `MYSQL_TIMEZONE`, `MYSQL_SSL`, `MYSQL_DATE_STRINGS`, `MYSQL_QUEUE_LIMIT` ... | | options of the mysql2 pool |
| `SQLSERVER_ENCRYPT`, `SQLSERVER_TRUST_SERVER_CERTIFICATE`, `SQLSERVER_INSTANCE_NAME` ... | | options of mssql |
| `ORACLE_CONNECT_STRING`, `ORACLE_SCHEMA` ... | | options of oracledb |

The drivers are not installed with lupine.api: the project installs the one of its database, `better-sqlite3` (SQLite), `mysql2` (MySQL, MariaDB), `mssql` (SQL Server) or `oracledb` (Oracle), such as `npm install mysql2`. A project of create-lupine has `better-sqlite3`. A release folder lists only the driver of its `DB_TYPE` ([Deploy](deploy)).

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
- For SQLite and MySQL, the note template reads `insertId` and `affectedRows` from the result of `execute` (`api/src/service/db.ts`).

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

- Settings: `get` / `set` (any key), `getWeb` / `setWeb` (`WEB.` keys, which the front end may read), `getApi` / `setApi` (`API.` keys), `getWebAll()`, `getApiAll()`, `getWithPrefix(prefix)`. `save()` writes `config.json`; the server saves it when it stops, too. Without `config.json` the settings come from `<app>_data/resources/config_default.json`. The admin console edits them (Settings, Web Settings, API Settings).
- Temporary values are strings; at most `TEMP_MAX_ENTRIES` (10000) per app, then the oldest go. They also work outside a request (in `onMessage` of a WebSocket, in a timer).

`apiCache` is the cache of the API in one worker: `getDb()`, `getAppData()` (`appName`, `hosts`, `webPath`, `dataPath`, `apiPath`, `dbConfig`), and inside a request `getAppName()`, `getLang()`, `getUuid()`.

## Backups

DB > Backups in the [admin console](admin) saves all tables as gzipped JSON (any database) or a copy of the SQLite file into `<app>_data/backups`, and restores chosen tables in one transaction.

See also: [Routes](routes), [Security](security).
