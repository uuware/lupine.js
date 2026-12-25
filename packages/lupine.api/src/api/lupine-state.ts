import * as fs from 'fs/promises';
import path from 'path';
import { Db } from '../lib/db/db';
import { Logger } from '../lib/logger';
import { apiCache } from './api-cache';

// What lupine.api keeps for itself (the jobs: their claims, runs and settings; the maintenance mode; that a backup or a
// restore runs): in a table of the database when there is one (every server of the site sees the same), else in files of
// the data folder (.lupine-state: the processes of one server). The settings and runs of the backups are always in those
// files (fileState): they don't depend on the database that is saved or replaced. The table is made the first time something is written: sites that
// never write get none.

const logger = new Logger('lupine-state');
export const STATE_TABLE = 'lupine_state';
const MISSING_TTL_MS = 60000;

export type StateRow = { name: string; value: string; updated_at?: string };

const tableReady = new WeakMap<Db, Promise<boolean>>();
const tableMissingUntil = new WeakMap<Db, number>();
const tableNames = (db: Db) =>
  db.getAllTableNames().then(
    (names) => names.map((n) => String(n).toLowerCase()),
    () => [] as string[]
  );
/** from the list of tables: a query of a missing table would be logged as an error each time */
const lookForTable = (db: Db) => {
  const name = db.replacePrefix(`$__${STATE_TABLE}`).toLowerCase();
  const p = tableNames(db).then((names) => names.includes(name));
  tableReady.set(db, p);
  return p;
};
/** true when the table is there; create: made when it isn't */
const stateTable = async (db: Db, create = false): Promise<boolean> => {
  if (!create && (tableMissingUntil.get(db) || 0) > Date.now()) return false;
  if (await (tableReady.get(db) || lookForTable(db))) {
    tableMissingUntil.delete(db);
    return true;
  }
  tableReady.delete(db); // looked at again after MISSING_TTL_MS (another process may make it)
  if (!create) {
    tableMissingUntil.set(db, Date.now() + MISSING_TTL_MS);
    return false;
  }
  tableMissingUntil.delete(db);
  const t = db.type;
  const text = t === 'oracle' ? 'CLOB' : t === 'sqlserver' || t === 'mssql' ? 'NVARCHAR(MAX)' : 'TEXT';
  const varchar = t === 'oracle' ? 'VARCHAR2(190)' : 'VARCHAR(190)';
  // NOTE: Keep this DDL in sync with LUPINE_STATE_TABLE_SQL in packages/lupine.api/admin/ui/admin-ui.tsx
  await db
    .execute(`CREATE TABLE $__${STATE_TABLE} (name ${varchar} NOT NULL PRIMARY KEY, value ${text}, updated_at ${varchar})`)
    .catch((e) => logger.warn('state table: ' + e?.message)); // may lack CREATE privilege or was made by another process
  if (!(await lookForTable(db))) {
    throw new Error(
      `The table $__${STATE_TABLE} does not exist and could not be created automatically (create it manually or via DB > Create Tables).`
    );
  }
  return true;
};
/** the tables that a restore leaves as they are (the state of this site, not of the backup) */
export const isStateTable = (db: Db, name: string) =>
  name.toLowerCase() === db.replacePrefix(`$__${STATE_TABLE}`).toLowerCase();

const stateDir = () => path.join(apiCache.getAppData().dataPath, '.lupine-state');
const stateFile = (name: string) => path.join(stateDir(), encodeURIComponent(name));
/** LIKE 'prefix%' up to the first character that LIKE reads (the rows are checked again) */
const likeOf = (prefix: string) => prefix.split(/[%_\\[]/)[0] + '%';

type StateStore = {
  get(name: string): Promise<string | null>;
  set(name: string, value: string): Promise<void>;
  claim(name: string, value: string): Promise<boolean>;
  /** the value takes the place of old, if that is still there */
  swap(name: string, old: string, value: string): Promise<boolean>;
  list(prefix: string): Promise<StateRow[]>;
  names(prefix: string): Promise<string[]>;
  remove(name: string): Promise<void>;
};

/** in files of the data folder (.lupine-state): the processes of one server see the same, whatever the database does */
export const fileState: StateStore = {
  get: (name) => fs.readFile(stateFile(name), 'utf8').catch(() => null),
  async set(name, value) {
    await fs.mkdir(stateDir(), { recursive: true, mode: 0o700 });
    const tmp = stateFile(name) + '.' + process.pid + '.' + Math.random().toString(36).slice(2, 6);
    await fs.writeFile(tmp, value, { mode: 0o600 });
    await fs.rename(tmp, stateFile(name));
  },
  async claim(name, value) {
    await fs.mkdir(stateDir(), { recursive: true, mode: 0o700 });
    return fs.writeFile(stateFile(name), value, { flag: 'wx', mode: 0o600 }).then(
      () => true,
      () => false
    );
  },
  async swap(name, old, value) {
    // one process of all moves the old file away, then the place is free for one
    const away = stateFile(name) + '.' + process.pid + '.' + Math.random().toString(36).slice(2, 6);
    if ((await this.get(name)) !== old) return false;
    if (!(await fs.rename(stateFile(name), away).then(() => true, () => false))) return false;
    const mine = (await fs.readFile(away, 'utf8').catch(() => null)) === old;
    const done = mine ? await this.claim(name, value) : false;
    if (!mine) await fs.link(away, stateFile(name)).catch(() => undefined); // a newer one: back
    await fs.rm(away, { force: true });
    return done;
  },
  async list(prefix) {
    const out: StateRow[] = [];
    for (const name of await this.names(prefix)) {
      const value = await this.get(name);
      if (value !== null) out.push({ name, value });
    }
    return out;
  },
  async names(prefix) {
    const files = await fs.readdir(stateDir()).catch(() => [] as string[]);
    // (with a dot: a file being written)
    return files.filter((f) => !f.includes('.')).map((f) => decodeURIComponent(f)).filter((n) => n.startsWith(prefix));
  },
  remove: (name) => fs.rm(stateFile(name), { force: true }),
};

const dbState = (db: Db): StateStore => ({
  async get(name) {
    if (!(await stateTable(db))) return null;
    const rows = await db.select<StateRow>(`SELECT value FROM $__${STATE_TABLE} WHERE name = ?`, [name]);
    return rows[0] ? String(rows[0].value ?? '') : null;
  },
  async set(name, value) {
    await stateTable(db, true);
    if ((await this.get(name)) === null && (await this.claim(name, value))) return;
    await db.execute(`UPDATE $__${STATE_TABLE} SET value = ?, updated_at = ? WHERE name = ?`, [value, new Date().toISOString(), name]);
  },
  async claim(name, value) {
    await stateTable(db, true);
    return db.execute(`INSERT INTO $__${STATE_TABLE} (name, value, updated_at) VALUES (?, ?, ?)`, [name, value, new Date().toISOString()]).then(
      () => true,
      () => false
    );
  },
  async swap(name, old, value) {
    await stateTable(db, true);
    // (the text of Oracle and SQL Server can't be compared with =: the value has the token of who wrote it, read again)
    await db.execute(`UPDATE $__${STATE_TABLE} SET value = ?, updated_at = ? WHERE name = ? AND value LIKE ?`, [value, new Date().toISOString(), name, old]);
    return (await this.get(name)) === value;
  },
  async list(prefix) {
    if (!(await stateTable(db))) return [];
    const rows = await db.select<StateRow>(`SELECT name, value, updated_at FROM $__${STATE_TABLE} WHERE name LIKE ?`, [likeOf(prefix)]);
    return rows
      .filter((r) => String(r.name).startsWith(prefix))
      .map((r) => ({ name: String(r.name), value: String(r.value ?? ''), updated_at: r.updated_at ? String(r.updated_at) : undefined }));
  },
  async names(prefix) {
    if (!(await stateTable(db))) return [];
    const rows = await db.select<{ name: string }>(`SELECT name FROM $__${STATE_TABLE} WHERE name LIKE ?`, [likeOf(prefix)]);
    return rows.map((r) => String(r.name)).filter((n) => n.startsWith(prefix));
  },
  async remove(name) {
    if (!(await stateTable(db))) return;
    await db.execute(`DELETE FROM $__${STATE_TABLE} WHERE name = ?`, [name]);
  },
});
const now = (): StateStore => {
  const db = apiCache.getDb();
  return db ? dbState(db) : fileState;
};

export type StateLock = { token: string; until: number; [key: string]: unknown };

export const lupineState = {
  get: (name: string) => now().get(name),
  async getJson<T = any>(name: string): Promise<T | null> {
    const v = await this.get(name);
    try {
      return v ? JSON.parse(v) : null;
    } catch {
      return null;
    }
  },
  set: (name: string, value: string) => now().set(name, value),
  setJson(name: string, value: unknown) {
    return this.set(name, JSON.stringify(value));
  },
  /** true: it was not there and is now (of all processes and servers, one gets true) */
  claim: (name: string, value: string) => now().claim(name, value),
  /** the rows whose names start with prefix */
  list: (prefix: string) => now().list(prefix),
  /** the names that start with prefix (without reading the values) */
  names: (prefix: string) => now().names(prefix),
  remove: (name: string) => now().remove(name),
  /** removes the rows of prefix whose names sort before the name (prefix + an ISO time: the older ones) */
  async removeBefore(prefix: string, name: string) {
    for (const n of await this.names(prefix)) if (n < name) await this.remove(n);
  },
  /**
   * Holds name until a time: one of all processes and servers gets true. One that is past its time (its process
   * stopped) is taken over. extendLock moves the time, unlock ends it (only with the token it was taken with).
   */
  async lock(name: string, lock: StateLock): Promise<boolean> {
    const value = JSON.stringify(lock);
    const old = await this.get(name);
    if (old === null) return this.claim(name, value);
    if ((await this.lockOf(name))) return false;
    return now().swap(name, old, value);
  },
  /** the lock that holds name now, or null */
  async lockOf(name: string): Promise<StateLock | null> {
    const l = await this.getJson<StateLock>(name);
    return l && Number(l.until) > Date.now() ? l : null;
  },
  async extendLock(name: string, token: string, until: number) {
    const l = await this.getJson<StateLock>(name);
    if (l?.token === token) await this.setJson(name, { ...l, until });
  },
  async unlock(name: string, token: string) {
    if ((await this.getJson<StateLock>(name))?.token === token) await this.remove(name);
  },
};
