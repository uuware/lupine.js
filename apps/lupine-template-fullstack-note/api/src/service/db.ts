import { apiCache, Db } from 'lupine.api';

// The tables of the app, made when they are first needed: in the database of the app (sqlite by default:
// <app>_data/sqlite3.db; DB_TYPE of .env). The same tables, for a database made by hand: api/resources/install.*.sql.
// $__ is the prefix of the tables (DB_TABLE_PREFIX, tbl_ by default).

const SQLITE = [
  `CREATE TABLE IF NOT EXISTS $__account (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username VARCHAR(50) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    created_at VARCHAR(30) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS $__user_note (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id INTEGER NOT NULL,
    text TEXT NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    updated_at VARCHAR(30) NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS $__user_note_account ON $__user_note (account_id, id)',
  `CREATE TABLE IF NOT EXISTS $__login_failure (
    username VARCHAR(50) NOT NULL PRIMARY KEY,
    failures INTEGER NOT NULL DEFAULT 0,
    last_at BIGINT NOT NULL DEFAULT 0
  )`,
];

const MYSQL = [
  `CREATE TABLE IF NOT EXISTS $__account (
    id INTEGER NOT NULL AUTO_INCREMENT,
    username VARCHAR(50) NOT NULL,
    password VARCHAR(255) NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY $__account_username (username)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__user_note (
    id INTEGER NOT NULL AUTO_INCREMENT,
    account_id INTEGER NOT NULL,
    text TEXT NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    updated_at VARCHAR(30) NOT NULL,
    PRIMARY KEY (id),
    KEY $__user_note_account (account_id, id)
  ) DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS $__login_failure (
    username VARCHAR(50) NOT NULL,
    failures INTEGER NOT NULL DEFAULT 0,
    last_at BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (username)
  ) DEFAULT CHARSET=utf8mb4`,
];

let ready: Promise<void> | undefined;

/** The database, with the tables. Other databases (sqlserver, oracle): make the tables yourself. */
export const db = async (): Promise<Db> => {
  const d = apiCache.getDb();
  if (!ready) {
    const list = d.type === 'sqlite' ? SQLITE : d.type === 'mysql' || d.type === 'mariadb' ? MYSQL : [];
    ready = (async () => {
      for (const sql of list) await d.execute(sql);
    })();
    // try again with the next request (the database wasn't there yet ...)
    ready.catch(() => (ready = undefined));
  }
  await ready;
  return d;
};

/** the id of a new row: insertId of sqlite and mysql */
export const insertedId = (result: any): number => Number((Array.isArray(result) ? result[0] : result)?.insertId);
/** how many rows an UPDATE or DELETE changed */
export const changedRows = (result: any): number => Number((Array.isArray(result) ? result[0] : result)?.affectedRows) || 0;

/** what is kept as the time: ISO, UTC (the app shows it in its own time zone) */
export const now = () => new Date().toISOString();
