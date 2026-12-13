---
title: 数据库
---

# 数据库

每个应用有一个数据库连接，在加载它的 API 时建立。`apiCache.getDb()` 返回这个连接。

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

SQL 和表名里的 `$__` 会被换成表前缀（`DB_TABLE_PREFIX`，默认 `tbl_`）。

## 设置

应用的数据库在 `.env` 里设置。每个键都可以只给一个应用：`DB_TYPE:shop=mysql` 优先于 `DB_TYPE=sqlite`。

| 键 | 默认值 | |
| --- | --- | --- |
| `DB_TYPE` | `sqlite` | `sqlite`、`mysql`、`mariadb`、`sqlserver`（`mssql`）、`oracle`，或 `none`（不用数据库） |
| `DB_HOST`、`DB_PORT` | | 数据库服务器 |
| `DB_USER`、`DB_PASSWORD`、`DB_DATABASE` | | |
| `DB_TABLE_PREFIX` | `tbl_` | `$__` 换成什么 |
| `DB_POOL_MIN`、`DB_POOL_MAX` | `1`、`5` | 连接池的连接数 |
| `DB_CONNECTION_TIMEOUT` | `10000` | 毫秒 |
| `SQLITE_FILENAME` | `sqlite3.db` | 相对路径：在 `<app>_data` 里；`:memory:` |
| `SQLITE_JOURNAL_MODE` | `WAL` | `DELETE`、`TRUNCATE`、`PERSIST`、`MEMORY`、`WAL`、`OFF` |
| `SQLITE_BUSY_TIMEOUT`、`SQLITE_READONLY`、`SQLITE_FILE_MUST_EXIST`、`SQLITE_FOREIGN_KEYS` | | |
| `MYSQL_CHARSET`、`MYSQL_TIMEZONE`、`MYSQL_SSL`、`MYSQL_DATE_STRINGS`、`MYSQL_QUEUE_LIMIT` …… | | mysql2 连接池的选项 |
| `SQLSERVER_ENCRYPT`、`SQLSERVER_TRUST_SERVER_CERTIFICATE`、`SQLSERVER_INSTANCE_NAME` …… | | mssql 的选项 |
| `ORACLE_CONNECT_STRING`、`ORACLE_SCHEMA` …… | | oracledb 的选项 |

安装 lupine.api 时不会带上驱动，项目按自己的数据库安装对应的一个：`better-sqlite3`（SQLite）、`mysql2`（MySQL、MariaDB）、`mssql`（SQL Server）或 `oracledb`（Oracle），例如 `npm install mysql2`。create-lupine 生成的项目已经带有 `better-sqlite3`。发布目录的 package.json 只列出 `DB_TYPE` 对应的驱动（[部署](deploy)）。

## 辅助方法

| 方法 | |
| --- | --- |
| `select<T>(sql, params?)` | 返回行 |
| `execute(sql, params?)` | INSERT、UPDATE、DELETE、DDL：返回驱动的结果 |
| `transaction(async (trx) => ...)` | 要么全部成功，要么全部撤销；里面要用 `trx` |
| `selectObject(table, fields?, where?, orderSql?, limit?, offset?)` | 返回行 |
| `selectOneRow(table, fields?, where?, orderSql?)` | 一行或 `undefined` |
| `selectOneResult(table, field, where?)` | 一个值 |
| `insertObject(table, values)` | |
| `updateObject(table, values, where?)` | |
| `deleteObject(table, where)` | `where` 为空会删除所有行 |
| `getAllTableNames()`、`testConnection()`、`truncateTable(table)` | |
| `db.type` | `'sqlite'`、`'mysql'` …… |

- 用户发来的内容一律作为参数（`?`）传入，绝不拼进 SQL 文本。
- `insertObject`、`updateObject` 和 where 对象的值必须是字符串、数字、布尔值、`null`、`Date` 或 `Buffer`；数组或对象（请求可能用它们冒充文本）会报错。键必须是列名。
- 自己代码里的 SQL 表达式：`dbExpression('notes + ?', [1])`。where 对象里的列表：`{ id: dbIn([1, 2, 3]) }`。
- 对 SQLite 和 MySQL，笔记模板从 `execute` 的结果里读取 `insertId` 和 `affectedRows`（`api/src/service/db.ts`）。

## 建表

模板把表结构写成 SQL，放在 `api/resources/install.sqlite.sql` 和 `install.mysql.sql`。`lupine.json` 把 `api/resources` 复制到 `<app>_data/resources`，[管理后台](admin)的 DB > Create Tables 执行那里的 `install.<DB_TYPE>.sql`（以 `#` 开头的行是注释，语句以 `;` 结束）。

```sql
CREATE TABLE $__note (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title VARCHAR(200) NOT NULL DEFAULT '',
  created_at VARCHAR(30) NOT NULL DEFAULT ''
);
```

笔记模板（fullstack-note）在第一次需要时用 `CREATE TABLE IF NOT EXISTS` 自己建表；那些 SQL 文件是给手工建库用的。

## 所有 worker 共享的值

worker 之间不共享内存。`apiStorage` 把应用的值保存在主进程里，所以每个 worker 看到的都一样：

```ts
import { apiStorage } from 'lupine.api';

// 设置：保存到 <app>_data/config.json
const title = await apiStorage.getWeb('siteTitle'); // 键 WEB.siteTitle
apiStorage.setApi('lastImport', new Date().toISOString()); // 键 API.lastImport
await apiStorage.save();

// 临时值：只在内存里，重启后就没了
apiStorage.setTemp(`code:${email}`, code, 600); // 10 分钟；不写时为一小时
const saved = await apiStorage.getTemp(`code:${email}`); // undefined：没有或已过期
apiStorage.setTemp(`code:${email}`, undefined); // 删除
const strokes = await apiStorage.getTempWithPrefix('board:main:'); // { key: value }，最早写入的在前
```

- 设置：`get` / `set`（任意键）、`getWeb` / `setWeb`（`WEB.` 键，前端可以读取）、`getApi` / `setApi`（`API.` 键）、`getWebAll()`、`getApiAll()`、`getWithPrefix(prefix)`。`save()` 写入 `config.json`，服务器停止时也会保存。没有 `config.json` 时，设置来自 `<app>_data/resources/config_default.json`。管理后台可以编辑它们（Settings、Web Settings、API Settings）。
- 临时值是字符串；每个应用最多 `TEMP_MAX_ENTRIES`（10000）个，超过时最早的被删除。在请求之外也能用（WebSocket 的 `onMessage`、定时器里）。

`apiCache` 是某个 worker 里 API 的缓存：`getDb()`、`getAppData()`（`appName`、`hosts`、`webPath`、`dataPath`、`apiPath`、`dbConfig`），以及请求内的 `getAppName()`、`getLang()`、`getUuid()`。

## 备份

[管理后台](admin)的 DB > Backups 把所有表保存为 gzip 压缩的 JSON（任何数据库都行），或复制一份 SQLite 文件，放在 `<app>_data/backups`；也可以在一个事务里恢复选中的表。

另见：[路由](routes)、[安全](security)。
