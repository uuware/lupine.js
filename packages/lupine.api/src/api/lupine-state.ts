import * as fs from 'fs/promises';
import path from 'path';
import { Db } from '../lib/db/db';
import { Logger } from '../lib/logger';
import { apiCache } from './api-cache';

// What lupine.api keeps for itself (the jobs: their claims, runs and settings; the backups; the maintenance mode): in a
// table of the database when there is one (every server of the site sees the same), else in files of the data folder
// (.lupine-state: the processes of one server). The table is made the first time something is written: sites that
// never write get none.

const logger = new Logger('lupine-state');
export const STATE_TABLE = 'lupine_state';
/** the table of lupine.api 1.3.8 before it was published (its rows come over once, as backup:<name>) */
const OLD_TABLE = 'lupine_backup';

export type StateRow = { name: string; value: string; updated_at?: string };

const tableReady = new WeakMap<Db, Promise<boolean>>();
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
  if (await (tableReady.get(db) || lookForTable(db))) return true;
  tableReady.delete(db); // looked at again next time (another process may make it)
  if (!create) return false;
  const t = db.type;
  const text = t === 'oracle' ? 'CLOB' : t === 'sqlserver' || t === 'mssql' ? 'NVARCHAR(MAX)' : 'TEXT';
  const varchar = t === 'oracle' ? 'VARCHAR2(190)' : 'VARCHAR(190)';
  await db
    .execute(`CREATE TABLE $__${STATE_TABLE} (name ${varchar} NOT NULL PRIMARY KEY, value ${text}, updated_at ${varchar})`)
    .then(() => copyOldTable(db))
    .catch((e) => logger.warn('state table: ' + e?.message)); // made by another process just now
  if (!(await lookForTable(db))) throw new Error('The table of lupine.api (lupine_state) could not be made');
  return true;
};
const copyOldTable = async (db: Db) => {
  const old = db.replacePrefix(`$__${OLD_TABLE}`).toLowerCase();
  if (!(await tableNames(db)).includes(old)) return;
  const rows = await db.select<StateRow>(`SELECT name, value, updated_at FROM $__${OLD_TABLE}`);
  for (const r of rows) {
    // the claims of days are not needed any more
    if (String(r.name).startsWith('day:')) continue;
    await db
      .execute(`INSERT INTO $__${STATE_TABLE} (name, value, updated_at) VALUES (?, ?, ?)`, ['backup:' + r.name, r.value, r.updated_at || ''])
      .catch(() => undefined);
  }
};
/** the tables that a restore leaves as they are (the state of this site, not of the backup) */
export const isStateTable = (db: Db, name: string) =>
  [STATE_TABLE, OLD_TABLE].some((t) => name.toLowerCase() === db.replacePrefix(`$__${t}`).toLowerCase());

const stateDir = () => path.join(apiCache.getAppData().dataPath, '.lupine-state');
const stateFile = (name: string) => path.join(stateDir(), encodeURIComponent(name));
/** LIKE 'prefix%' up to the first character that LIKE reads (the rows are checked again) */
const likeOf = (prefix: string) => prefix.split(/[%_\\[]/)[0] + '%';

export const lupineState = {
  async get(name: string): Promise<string | null> {
    const db = apiCache.getDb();
    if (db) {
      if (!(await stateTable(db))) return null;
      const rows = await db.select<StateRow>(`SELECT value FROM $__${STATE_TABLE} WHERE name = ?`, [name]);
      return rows[0] ? String(rows[0].value ?? '') : null;
    }
    return fs.readFile(stateFile(name), 'utf8').catch(() => null);
  },
  async getJson<T = any>(name: string): Promise<T | null> {
    const v = await this.get(name);
    try {
      return v ? JSON.parse(v) : null;
    } catch {
      return null;
    }
  },
  async set(name: string, value: string) {
    const db = apiCache.getDb();
    if (db) {
      await stateTable(db, true);
      const at = new Date().toISOString();
      if ((await this.get(name)) === null) {
        if (await this.claim(name, value)) return;
      }
      await db.execute(`UPDATE $__${STATE_TABLE} SET value = ?, updated_at = ? WHERE name = ?`, [value, at, name]);
      return;
    }
    await fs.mkdir(stateDir(), { recursive: true, mode: 0o700 });
    const tmp = stateFile(name) + '.' + process.pid + '.' + Math.random().toString(36).slice(2, 6);
    await fs.writeFile(tmp, value, { mode: 0o600 });
    await fs.rename(tmp, stateFile(name));
  },
  setJson(name: string, value: unknown) {
    return this.set(name, JSON.stringify(value));
  },
  /** true: it was not there and is now (of all processes and servers, one gets true) */
  async claim(name: string, value: string): Promise<boolean> {
    const db = apiCache.getDb();
    if (db) {
      await stateTable(db, true);
      return db.execute(`INSERT INTO $__${STATE_TABLE} (name, value, updated_at) VALUES (?, ?, ?)`, [name, value, new Date().toISOString()]).then(
        () => true,
        () => false
      );
    }
    await fs.mkdir(stateDir(), { recursive: true, mode: 0o700 });
    return fs.writeFile(stateFile(name), value, { flag: 'wx', mode: 0o600 }).then(
      () => true,
      () => false
    );
  },
  /** the rows whose names start with prefix */
  async list(prefix: string): Promise<StateRow[]> {
    const db = apiCache.getDb();
    if (db) {
      if (!(await stateTable(db))) return [];
      const rows = await db.select<StateRow>(`SELECT name, value, updated_at FROM $__${STATE_TABLE} WHERE name LIKE ?`, [likeOf(prefix)]);
      return rows
        .filter((r) => String(r.name).startsWith(prefix))
        .map((r) => ({ name: String(r.name), value: String(r.value ?? ''), updated_at: r.updated_at ? String(r.updated_at) : undefined }));
    }
    const names = await fs.readdir(stateDir()).catch(() => [] as string[]);
    const out: StateRow[] = [];
    for (const f of names) {
      if (f.includes('.')) continue; // a file being written
      const name = decodeURIComponent(f);
      if (!name.startsWith(prefix)) continue;
      const value = await fs.readFile(path.join(stateDir(), f), 'utf8').catch(() => null);
      if (value !== null) out.push({ name, value });
    }
    return out;
  },
  /** the names that start with prefix (without reading the values) */
  async names(prefix: string): Promise<string[]> {
    const db = apiCache.getDb();
    if (db) {
      if (!(await stateTable(db))) return [];
      const rows = await db.select<{ name: string }>(`SELECT name FROM $__${STATE_TABLE} WHERE name LIKE ?`, [likeOf(prefix)]);
      return rows.map((r) => String(r.name)).filter((n) => n.startsWith(prefix));
    }
    const names = await fs.readdir(stateDir()).catch(() => [] as string[]);
    return names.filter((f) => !f.includes('.')).map((f) => decodeURIComponent(f)).filter((n) => n.startsWith(prefix));
  },
  async remove(name: string) {
    const db = apiCache.getDb();
    if (db) {
      if (!(await stateTable(db))) return;
      await db.execute(`DELETE FROM $__${STATE_TABLE} WHERE name = ?`, [name]);
      return;
    }
    await fs.rm(stateFile(name), { force: true });
  },
  /** removes the rows of prefix whose names sort before the name (prefix + an ISO time: the older ones) */
  async removeBefore(prefix: string, name: string) {
    for (const n of await this.names(prefix)) if (n < name) await this.remove(n);
  },
};
