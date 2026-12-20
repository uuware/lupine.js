import * as fs from 'fs/promises';
import { createReadStream, createWriteStream } from 'fs';
import path from 'path';
import zlib from 'zlib';
import { finished, pipeline } from 'stream/promises';
import { Db, FsUtils, Logger, adminApiHelper, apiCache, getDbTable } from 'lupine.api';
import { TarWriter, extractTar, safeTarPath } from '../lib/utils/tar';
import { asyncLocalStorage } from '../api/async-storage';
import { readDump, restoreTables, writeDump } from './admin-backup';

// A backup of the whole site in one file (<app>-site-<time>.tar.gz, any tar program opens it): the database as a
// dump (db.json.gz, as Backups › All tables makes it), the folders of the data that the app names (defineBackupFolder:
// the media and app packs of the CMS), notes (defineBackupNote: what is kept elsewhere, the media in a bucket) and
// manifest.json with the size and sha256 of each file. It is made now (the admin page, the command lupine-backup) or
// at a time of the day, kept in the folder "backups" of the data and/or sent to targets (local, S3, WebDAV, Dropbox,
// Google Drive, OneDrive: lupine.api/backup-*), the newest <keep> of each.

const logger = new Logger('site-backup');
const FORMAT = 'lupine-site-backup';
const STATE_TABLE = 'lupine_backup';
const MAX_RUNS = 50;

export type BackupEntry = { name: string; size: number; mtime: number };

/** where backups go: put a file, list them, get one into a file, remove one */
export interface BackupTarget {
  name: string;
  label?: string;
  /** null: it can be used; else what is missing */
  ready?(): Promise<string | null>;
  put(name: string, file: string, size: number): Promise<void>;
  list(): Promise<BackupEntry[]>;
  get(name: string, file: string): Promise<void>;
  remove(name: string): Promise<void>;
  /** for those that the admin connects to an account (OAuth): the address to sign in at, the code it gives back */
  connect?: {
    authorizeUrl(redirectUri: string, state: string): string;
    exchange(code: string, redirectUri: string): Promise<void>;
    disconnect(): Promise<void>;
  };
}

export type BackupSchedule = { on: boolean; time: string; days: number[]; tz: string; keep: number; targets: string[] };
export type BackupRun = {
  id: string;
  kind: 'backup' | 'restore';
  by: string;
  at: string;
  end?: string;
  status: 'running' | 'ok' | 'failed' | 'partly';
  name?: string;
  size?: number;
  files?: number;
  targets?: { target: string; ok: boolean; error?: string }[];
  error?: string;
  report?: unknown;
};

const folders = new Set<string>();
const notes = new Map<string, () => Promise<unknown>>();
const targets = new Map<string, BackupTarget>();
const doneHooks: ((run: BackupRun) => void | Promise<void>)[] = [];
const restoredHooks: (() => void | Promise<void>)[] = [];

/** a folder of the data (relative to it) that goes into the backups of the site, and comes back with a restore */
export const defineBackupFolder = (name: string) => {
  const rel = safeTarPath(name.replace(/\/+$/, ''));
  if (!rel || rel === 'backups') throw new Error('defineBackupFolder: a folder in the data folder (not backups)');
  folders.add(rel);
};
/** something written into the manifest of each backup (what is kept elsewhere: the keys of the media in a bucket) */
export const defineBackupNote = (name: string, read: () => Promise<unknown>) => notes.set(name, read);
/** a place for the backups (lupine.api/backup-s3 and the others do it) */
export const defineBackupTarget = (target: BackupTarget) => targets.set(target.name, target);
export const backupTargets = () => [...targets.values()];
/** after each backup or restore (it went wrong: run.status 'failed' or 'partly') */
export const onSiteBackup = (fn: (run: BackupRun) => void | Promise<void>) => doneHooks.push(fn);
/** after a restore of the site (caches to empty) */
export const onSiteRestored = (fn: () => void | Promise<void>) => restoredHooks.push(fn);

/** a setting of the .env for this app: KEY:<app> before KEY */
export const backupEnv = (key: string): string => {
  let app = '';
  try {
    app = apiCache.getAppData()?.appName || '';
  } catch {}
  return ((app && process.env[`${key}:${app}`]) || process.env[key] || '').trim();
};

/** the app (also outside of a request: the schedule) */
const appNameOf = () => apiCache.getAppData()?.appName || 'app';
export const backupDir = () => path.join(apiCache.getAppData().dataPath, 'backups');
const appSlug = () => appNameOf().replace(/[^\w-]/g, '_').replace(/^-+/, '') || 'app';
export const SITE_NAME = /^[A-Za-z0-9_][\w-]*-site-\d{8}-\d{6}-\d{3}\.tar\.gz$/;
const ownName = (name: string) => SITE_NAME.test(name) && name.startsWith(appSlug() + '-site-');
const stampOf = (d = new Date()) => d.toISOString().replace(/[-:Z]/g, '').replace(/[T.]/g, '-');

// ---- the folder "backups" of the data is a target too

const localTarget: BackupTarget = {
  name: 'local',
  label: 'The data folder (backups)',
  put: async () => {}, // the backup is made there
  list: async () => {
    const out: BackupEntry[] = [];
    for (const name of await FsUtils.getDirAndFiles(backupDir()).catch(() => [] as string[])) {
      if (!SITE_NAME.test(name)) continue;
      const st = await fs.stat(path.join(backupDir(), name)).catch(() => null);
      if (st?.isFile()) out.push({ name, size: st.size, mtime: st.mtimeMs });
    }
    return out;
  },
  get: async (name, file) => {
    if (path.resolve(file) !== path.resolve(backupDir(), name)) await fs.copyFile(path.join(backupDir(), name), file);
  },
  remove: (name) => fs.rm(path.join(backupDir(), name), { force: true }),
};
targets.set('local', localTarget);

// ---- state: the schedule, the runs, the tokens of targets, the claims of a day. In the database when there is one
// (every server of the site sees the same), else in files of backups/.state

type StateRow = { name: string; value: string };
const tableReady = new WeakMap<Db, Promise<boolean>>();
/** from the list of tables: a query of a missing table would be logged as an error each time */
const lookForTable = (db: Db) => {
  const name = db.replacePrefix(`$__${STATE_TABLE}`).toLowerCase();
  const p = db.getAllTableNames().then(
    (names) => names.some((n) => String(n).toLowerCase() === name),
    () => false,
  );
  tableReady.set(db, p);
  return p;
};
/** true when the table is there; create: made when it isn't (reading never makes it: sites that don't use backups get no table) */
const stateTable = async (db: Db, create = false): Promise<boolean> => {
  if (await (tableReady.get(db) || lookForTable(db))) return true;
  tableReady.delete(db); // looked at again next time (another process may make it)
  if (!create) return false;
  const t = db.type;
  const text = t === 'oracle' ? 'CLOB' : t === 'sqlserver' || t === 'mssql' ? 'NVARCHAR(MAX)' : 'TEXT';
  const varchar = t === 'oracle' ? 'VARCHAR2(190)' : 'VARCHAR(190)';
  await db
    .execute(`CREATE TABLE $__${STATE_TABLE} (name ${varchar} NOT NULL PRIMARY KEY, value ${text}, updated_at ${varchar})`)
    .catch((e) => logger.warn('state table: ' + e?.message)); // made by another process just now
  if (!(await lookForTable(db))) throw new Error('The table of the backups could not be made');
  return true;
};
const stateDir = () => path.join(backupDir(), '.state');
const stateFile = (name: string) => path.join(stateDir(), encodeURIComponent(name));

export const backupState = {
  async get(name: string): Promise<string | null> {
    const db = apiCache.getDb();
    if (db) {
      if (!(await stateTable(db))) return null;
      const rows = await db.select<StateRow>(`SELECT value FROM $__${STATE_TABLE} WHERE name = ?`, [name]);
      return rows[0] ? String(rows[0].value ?? '') : null;
    }
    return fs.readFile(stateFile(name), 'utf8').catch(() => null);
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
    const tmp = stateFile(name) + '.' + process.pid;
    await fs.writeFile(tmp, value, { mode: 0o600 });
    await fs.rename(tmp, stateFile(name));
  },
  /** true: it was not there and is now (one process of all gets true) */
  async claim(name: string, value: string): Promise<boolean> {
    const db = apiCache.getDb();
    if (db) {
      await stateTable(db, true);
      return db.execute(`INSERT INTO $__${STATE_TABLE} (name, value, updated_at) VALUES (?, ?, ?)`, [name, value, new Date().toISOString()]).then(
        () => true,
        () => false,
      );
    }
    await fs.mkdir(stateDir(), { recursive: true, mode: 0o700 });
    return fs.writeFile(stateFile(name), value, { flag: 'wx', mode: 0o600 }).then(
      () => true,
      () => false,
    );
  },
  async list(prefix: string): Promise<StateRow[]> {
    const db = apiCache.getDb();
    if (db) {
      if (!(await stateTable(db))) return [];
      const rows = await db.select<StateRow>(`SELECT name, value FROM $__${STATE_TABLE} WHERE name LIKE ?`, [prefix.replace(/[%_]/g, '') + '%']);
      return rows.filter((r) => r.name.startsWith(prefix)).map((r) => ({ name: r.name, value: String(r.value ?? '') }));
    }
    const names = await fs.readdir(stateDir()).catch(() => [] as string[]);
    const out: StateRow[] = [];
    for (const f of names) {
      const name = decodeURIComponent(f);
      if (!name.startsWith(prefix) || f.includes('.')) continue;
      const value = await fs.readFile(path.join(stateDir(), f), 'utf8').catch(() => null);
      if (value !== null) out.push({ name, value });
    }
    return out;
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
};

/** a secret of a target (a refresh token), encrypted with the key of the admin */
export const targetSecret = {
  async get(target: string): Promise<any | null> {
    const v = await backupState.get('secret:' + target);
    return v ? adminApiHelper.decryptJson(v) : null;
  },
  async set(target: string, value: object | null) {
    if (!value) return backupState.remove('secret:' + target);
    const v = adminApiHelper.encryptJson(value);
    if (!v) throw new Error('DEV_CRYPTO_KEY is needed to keep the key of ' + target);
    await backupState.set('secret:' + target, v);
  },
};

const serverTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
export const defaultSchedule = (): BackupSchedule => ({ on: false, time: '03:30', days: [0, 1, 2, 3, 4, 5, 6], tz: serverTz(), keep: 7, targets: ['local'] });

export const getSchedule = async (): Promise<BackupSchedule> => {
  const v = await backupState.get('schedule');
  let s: any = {};
  try {
    s = v ? JSON.parse(v) : {};
  } catch {}
  return { ...defaultSchedule(), ...s };
};

export const setSchedule = async (input: any): Promise<BackupSchedule> => {
  const s = { ...(await getSchedule()) };
  if (input.on !== undefined) s.on = !!input.on;
  if (input.time !== undefined) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(input.time))) throw new Error('The time: HH:MM');
    s.time = String(input.time);
  }
  if (input.days !== undefined) {
    const days = Array.isArray(input.days) ? [...new Set(input.days.map(Number))].filter((d: any) => Number.isInteger(d) && d >= 0 && d <= 6) : [];
    s.days = (days as number[]).sort();
  }
  if (input.tz !== undefined) {
    try {
      new Intl.DateTimeFormat('en', { timeZone: String(input.tz) });
    } catch {
      throw new Error('Unknown time zone: ' + input.tz);
    }
    s.tz = String(input.tz);
  }
  if (input.keep !== undefined) {
    const keep = Number(input.keep);
    if (!Number.isInteger(keep) || keep < 1 || keep > 365) throw new Error('Keep: 1 to 365');
    s.keep = keep;
  }
  if (input.targets !== undefined) {
    const names = Array.isArray(input.targets) ? [...new Set(input.targets.map(String))] : [];
    const unknown = (names as string[]).filter((n) => !targets.has(n));
    if (unknown.length) throw new Error('Unknown targets: ' + unknown.join(', '));
    if (!names.length) throw new Error('At least one target');
    s.targets = names as string[];
  }
  await backupState.set('schedule', JSON.stringify(s));
  return s;
};

const saveRun = (run: BackupRun) => backupState.set('run:' + run.id, JSON.stringify(run));
export const listRuns = async (): Promise<BackupRun[]> => {
  const rows = await backupState.list('run:');
  const runs: BackupRun[] = [];
  for (const r of rows) {
    try {
      runs.push(JSON.parse(r.value));
    } catch {}
  }
  return runs.sort((a, b) => (a.id < b.id ? 1 : -1));
};
export const getRun = async (id: string): Promise<BackupRun | null> => {
  const v = await backupState.get('run:' + id);
  return v ? JSON.parse(v) : null;
};
const pruneRuns = async () => {
  const runs = await listRuns();
  for (const r of runs.slice(MAX_RUNS)) await backupState.remove('run:' + r.id);
  // a run that a stopped process left: not running any more
  for (const r of runs) if (r.status === 'running' && Date.now() - Date.parse(r.at) > 24 * 3600 * 1000) await saveRun({ ...r, status: 'failed', error: 'stopped' });
};

/** the hooks and BACKUP_NOTIFY_URL (a POST of the run as JSON: a chat's webhook, ntfy) */
const announce = async (run: BackupRun) => {
  for (const fn of doneHooks) await Promise.resolve(fn(run)).catch((e) => logger.error('site backup hook', e));
  const url = backupEnv('BACKUP_NOTIFY_URL');
  if (url && run.status !== 'ok' && /^https?:\/\//.test(url)) {
    const text = `${appNameOf()}: the ${run.kind} of ${run.at} ${run.status === 'partly' ? 'went partly wrong' : 'failed'}: ${run.error || (run.targets || []).filter((t) => !t.ok).map((t) => `${t.target}: ${t.error}`).join('; ')}`;
    await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, run }), signal: AbortSignal.timeout(15000) }).catch((e) =>
      logger.error('BACKUP_NOTIFY_URL', e?.message),
    );
  }
};

// ---- making a backup

/** the CREATE statements of the tables (SQLite, MySQL) and their columns, for a restore into a database without them */
const schemaOf = async (db: Db) => {
  const schema: Record<string, { columns: { name: string; type: string; pk: boolean; nullable: boolean }[]; ddl?: string[] }> = {};
  for (const name of await db.getAllTableNames()) {
    const t = await getDbTable(db, name);
    if (t) schema[name] = { columns: t.columns };
  }
  if (db.type === 'sqlite') {
    const rows = await db.select<{ tbl_name: string; type: string; sql: string }>(
      "SELECT tbl_name, type, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY type DESC",
    );
    for (const r of rows) if (schema[r.tbl_name]) (schema[r.tbl_name].ddl ||= []).push(r.sql);
  } else if (db.type === 'mysql') {
    for (const name of Object.keys(schema)) {
      const rows = await db.select<any>(`SHOW CREATE TABLE ${db.escapeId(name)}`).catch(() => []);
      const sql = rows[0]?.['Create Table'];
      if (sql) schema[name].ddl = [sql];
    }
  }
  return schema;
};

async function* walk(dir: string, rel = ''): AsyncGenerator<{ abs: string; rel: string }> {
  const items = await fs.readdir(path.join(dir, rel), { withFileTypes: true }).catch(() => []);
  for (const it of items.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (it.name.startsWith('.')) continue;
    const r = rel ? `${rel}/${it.name}` : it.name;
    if (it.isDirectory()) yield* walk(dir, r);
    else if (it.isFile()) yield { abs: path.join(dir, r), rel: r };
  }
}

export const backupFolders = () => {
  const extra = backupEnv('BACKUP_FOLDERS')
    .split(',')
    .map((s) => safeTarPath(s.trim().replace(/\/+$/, '')))
    .filter((s) => s && s !== 'backups');
  return [...new Set([...folders, ...extra])];
};

export type SiteManifest = {
  format: string;
  version: number;
  app: string;
  createdAt: string;
  db: { type: string; tables: number; rows: number } | null;
  schema: Awaited<ReturnType<typeof schemaOf>>;
  folders: string[];
  notes: Record<string, unknown>;
  files: { path: string; size: number; sha256: string }[];
};

/** writes <app>-site-<time>.tar.gz into backups; its name, size and manifest */
export const writeSiteArchive = async () => {
  const dir = backupDir();
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const app = appNameOf();
  const name = `${appSlug()}-site-${stampOf()}.tar.gz`;
  const part = path.join(dir, `.${name}.part`);
  const dumpFile = path.join(dir, `.${name}.db.json.gz`);
  const gz = zlib.createGzip();
  const out = createWriteStream(part, { flags: 'wx', mode: 0o600 });
  const written = pipeline(gz, out);
  written.catch(() => {});
  const tar = new TarWriter(gz);
  const manifest: SiteManifest = { format: FORMAT, version: 1, app, createdAt: new Date().toISOString(), db: null, schema: {}, folders: [], notes: {}, files: [] };
  try {
    const db = apiCache.getDb();
    if (db) {
      const stats = await writeDump(db, dumpFile, app);
      manifest.db = { type: db.type, ...stats };
      manifest.schema = await schemaOf(db);
      manifest.files.push({ path: 'db.json.gz', ...(await tar.addFile('db.json.gz', dumpFile)) });
      await fs.rm(dumpFile, { force: true });
    }
    for (const folder of backupFolders()) {
      manifest.folders.push(folder);
      for await (const f of walk(path.join(apiCache.getAppData().dataPath, folder))) {
        const p = `files/${folder}/${f.rel}`;
        const r = await tar.addFile(p, f.abs);
        manifest.files.push({ path: p, size: r.size, sha256: r.sha256 });
      }
    }
    for (const [key, read] of notes) manifest.notes[key] = await read();
    await tar.addBuffer('manifest.json', Buffer.from(JSON.stringify(manifest)));
    await tar.end();
    await written;
    await fs.rename(part, path.join(dir, name));
  } catch (e) {
    gz.destroy();
    out.destroy();
    await fs.rm(part, { force: true });
    await fs.rm(dumpFile, { force: true });
    throw e;
  }
  const st = await fs.stat(path.join(dir, name));
  return { name, file: path.join(dir, name), size: st.size, manifest };
};

/** removes the oldest backups of this app from a target, all but the newest keep */
const prune = async (target: BackupTarget, keep: number) => {
  const own = (await target.list()).filter((e) => ownName(e.name)).sort((a, b) => (a.name < b.name ? 1 : -1));
  for (const e of own.slice(keep)) await target.remove(e.name);
};

let running: Promise<BackupRun> | null = null;
export const backupRunning = () => !!running;

/**
 * Makes a backup of the site and sends it to the targets (default: those of the schedule); the run is kept (listRuns).
 * wait false: returns the run at once (status running), it goes on.
 */
export const runSiteBackup = async (o: { by: string; targets?: string[]; wait?: boolean }): Promise<BackupRun> => {
  if (running) throw new Error('A backup or restore is running');
  const schedule = await getSchedule();
  const names = o.targets?.length ? o.targets : schedule.targets;
  const chosen = names.map((n) => targets.get(n));
  if (chosen.some((t) => !t)) throw new Error('Unknown targets: ' + names.filter((n) => !targets.has(n)).join(', '));
  const run: BackupRun = { id: stampOf() + '-' + Math.random().toString(36).slice(2, 6), kind: 'backup', by: o.by, at: new Date().toISOString(), status: 'running', targets: [] };
  await saveRun(run);
  const work = (async () => {
    let made: Awaited<ReturnType<typeof writeSiteArchive>> | null = null;
    try {
      made = await writeSiteArchive();
      run.name = made.name;
      run.size = made.size;
      run.files = made.manifest.files.length;
      for (const t of chosen as BackupTarget[]) {
        try {
          const missing = t.ready ? await t.ready() : null;
          if (missing) throw new Error(missing);
          await t.put(made.name, made.file, made.size);
          await prune(t, schedule.keep);
          run.targets!.push({ target: t.name, ok: true });
        } catch (e: any) {
          run.targets!.push({ target: t.name, ok: false, error: String(e?.message || e).slice(0, 500) });
          logger.error(`site backup to ${t.name}`, e?.message || e);
        }
      }
      const bad = run.targets!.filter((t) => !t.ok).length;
      run.status = bad === 0 ? 'ok' : bad === run.targets!.length ? 'failed' : 'partly';
    } catch (e: any) {
      run.status = 'failed';
      run.error = String(e?.message || e).slice(0, 500);
      logger.error('site backup', e);
    } finally {
      if (made && !names.includes('local')) await fs.rm(made.file, { force: true });
    }
    run.end = new Date().toISOString();
    await saveRun(run).catch((e) => logger.error('site backup run', e));
    await pruneRuns().catch(() => {});
    await announce(run);
    return run;
  })();
  running = work.finally(() => (running = null));
  if (o.wait === false) return { ...run };
  return running;
};

// ---- restoring

const genericType = (type: string, to: string) => {
  const t = type.toUpperCase();
  const big = to === 'postgres' || to === 'mysql' ? 'BIGINT' : to === 'oracle' ? 'NUMBER(19)' : to === 'sqlite' ? 'INTEGER' : 'BIGINT';
  if (/INT|SERIAL/.test(t)) return big;
  if (/REAL|DOUBLE|FLOAT|NUMERIC|DECIMAL/.test(t)) return to === 'postgres' ? 'DOUBLE PRECISION' : to === 'oracle' ? 'BINARY_DOUBLE' : to === 'sqlite' ? 'REAL' : 'DOUBLE';
  if (/BLOB|BYTEA|BINARY/.test(t)) return to === 'postgres' ? 'BYTEA' : to === 'sqlserver' || to === 'mssql' ? 'VARBINARY(MAX)' : 'BLOB';
  if (to === 'mysql' && /VARCHAR\(\d+\)/.test(t)) return t.match(/VARCHAR\(\d+\)/)![0];
  return to === 'oracle' ? 'CLOB' : to === 'sqlserver' || to === 'mssql' ? 'NVARCHAR(MAX)' : 'TEXT';
};

/** the tables of the backup that this database doesn't have: their CREATE statements (same kind of database), else made from their columns */
const createMissingTables = async (db: Db, manifest: SiteManifest, tables: string[]) => {
  const have = new Set(await db.getAllTableNames());
  const made: string[] = [];
  for (const name of tables) {
    if (have.has(name)) continue;
    const s = manifest.schema[name];
    if (!s) continue;
    if (s.ddl?.length && manifest.db?.type === db.type) {
      for (const sql of s.ddl) await db.execute(sql);
    } else {
      const pk = s.columns.filter((c) => c.pk);
      const autoId = pk.length === 1 && /INT/i.test(pk[0].type);
      const cols = s.columns.map((c) => {
        if (autoId && c === pk[0]) {
          if (db.type === 'postgres') return `${db.escapeId(c.name)} BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY`;
          if (db.type === 'sqlite') return `${db.escapeId(c.name)} INTEGER PRIMARY KEY AUTOINCREMENT`;
          if (db.type === 'mysql') return `${db.escapeId(c.name)} BIGINT AUTO_INCREMENT PRIMARY KEY`;
        }
        let type = genericType(c.type, db.type);
        if (c.pk && /TEXT|CLOB|MAX/.test(type)) type = db.type === 'oracle' ? 'VARCHAR2(255)' : 'VARCHAR(255)';
        return `${db.escapeId(c.name)} ${type}${c.nullable || c.pk ? '' : ' NOT NULL'}`;
      });
      const key = pk.length && !(autoId && ['postgres', 'sqlite', 'mysql'].includes(db.type)) ? `, PRIMARY KEY (${pk.map((c) => db.escapeId(c.name)).join(', ')})` : '';
      await db.execute(`CREATE TABLE ${db.escapeId(name)} (${cols.join(', ')}${key})`);
    }
    made.push(name);
  }
  return made;
};

/** reads a backup into a new folder and checks each file against the manifest */
export const openSiteArchive = async (file: string, dir: string) => {
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const files = await extractTar(createReadStream(file).pipe(zlib.createGunzip()), dir);
  let manifest: SiteManifest;
  try {
    manifest = JSON.parse(await fs.readFile(path.join(dir, 'manifest.json'), 'utf8'));
  } catch {
    throw new Error('Not a backup of a site (no manifest.json)');
  }
  if (manifest.format !== FORMAT || manifest.version !== 1) throw new Error('Not a backup of a site');
  const got = new Map(files.map((f) => [f.path, f]));
  for (const f of manifest.files) {
    const g = got.get(f.path);
    if (!g || g.size !== f.size || g.sha256 !== f.sha256) throw new Error(`The backup is damaged: ${f.path}`);
  }
  return manifest;
};

const isStateTable = (db: Db, name: string) => name === db.replacePrefix(`$__${STATE_TABLE}`);

/**
 * Restores a backup of the folder backups (made here or elsewhere: tables, folders); the tables are replaced in one
 * transaction (a dump of the database is made first), the folders are swapped when the tables are in.
 */
export const restoreSiteBackup = async (name: string, o: { by: string; wait?: boolean }): Promise<BackupRun> => {
  if (running) throw new Error('A backup or restore is running');
  if (!SITE_NAME.test(name)) throw new Error('Not a backup of a site: ' + name);
  const file = path.join(backupDir(), name);
  if (!(await FsUtils.pathExist(file))) throw new Error('Not found: ' + name);
  const run: BackupRun = { id: stampOf() + '-' + Math.random().toString(36).slice(2, 6), kind: 'restore', by: o.by, at: new Date().toISOString(), status: 'running', name };
  await saveRun(run);
  const work = (async () => {
    const dir = path.join(backupDir(), `.restore-${run.id}`);
    const dataPath = apiCache.getAppData().dataPath;
    const swapped: { target: string; old: string | null }[] = [];
    try {
      const manifest = await openSiteArchive(file, dir);
      const report: any = { app: manifest.app, createdAt: manifest.createdAt, tables: [], created: [], folders: [] };
      const db = apiCache.getDb();
      if (manifest.db && db) {
        const dump = await readDump(path.join(dir, 'db.json.gz'));
        const names = Object.keys(dump.tables).filter((t) => !isStateTable(db, t));
        // a dump of the database as it is (Backups › All tables), in case
        const before = path.join(backupDir(), `${appSlug()}-${stampOf()}.json.gz`);
        await writeDump(db, before, appNameOf());
        report.before = path.basename(before);
        report.created = await createMissingTables(db, manifest, names);
        report.tables = await restoreTables(db, dump, names);
      }
      const stamp = Date.now();
      for (const folder of manifest.folders) {
        const target = path.join(dataPath, folder);
        const from = path.join(dir, 'files', folder);
        if (!(await FsUtils.pathExist(from))) await fs.mkdir(from, { recursive: true });
        const old = (await FsUtils.pathExist(target)) ? `${target}.before-restore-${stamp}` : null;
        await fs.mkdir(path.dirname(target), { recursive: true });
        if (old) await fs.rename(target, old);
        swapped.push({ target, old });
        await fs.rename(from, target);
        report.folders.push(folder);
      }
      for (const s of swapped) if (s.old) await fs.rm(s.old, { recursive: true, force: true });
      for (const fn of restoredHooks) await Promise.resolve(fn()).catch((e) => logger.error('site restored hook', e));
      run.report = report;
      run.status = 'ok';
    } catch (e: any) {
      // the folders that were swapped go back
      for (const s of swapped.reverse()) {
        await fs.rm(s.target, { recursive: true, force: true }).catch(() => {});
        if (s.old) await fs.rename(s.old, s.target).catch(() => {});
      }
      run.status = 'failed';
      run.error = String(e?.message || e).slice(0, 500);
      logger.error('site restore', e);
    } finally {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
    run.end = new Date().toISOString();
    await saveRun(run).catch(() => {});
    await announce(run);
    return run;
  })();
  running = work.finally(() => (running = null));
  if (o.wait === false) return { ...run };
  return running;
};

/** a backup of a target into the folder backups (to restore it, or download it) */
export const fetchFromTarget = async (targetName: string, name: string) => {
  const t = targets.get(targetName);
  if (!t) throw new Error('Unknown target: ' + targetName);
  if (!SITE_NAME.test(name)) throw new Error('Not a backup of a site: ' + name);
  const file = path.join(backupDir(), name);
  if (targetName === 'local' || (await FsUtils.pathExist(file))) return file;
  await fs.mkdir(backupDir(), { recursive: true, mode: 0o700 });
  const part = path.join(backupDir(), `.${name}.part`);
  try {
    await t.get(name, part);
    await fs.rename(part, file);
  } catch (e) {
    await fs.rm(part, { force: true });
    throw e;
  }
  return file;
};

// ---- the schedule: every process looks each half minute; the first to claim the day does it

const nowIn = (tz: string) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' })
      .formatToParts(new Date())
      .map((p) => [p.type, p.value]),
  );
  return { day: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}`, weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday) };
};

/** true when the schedule says a backup is due today and it is past its time */
export const dueNow = (s: BackupSchedule) => {
  if (!s.on) return null;
  const n = nowIn(s.tz);
  if (!s.days.includes(n.weekday) || n.time < s.time) return null;
  return n.day;
};

let timer: ReturnType<typeof setInterval> | null = null;
let ticking = false;
const tick = async () => {
  if (ticking || running) return;
  ticking = true;
  try {
    const s = await getSchedule();
    const day = dueNow(s);
    if (!day) return;
    // looked at first: a claim that fails is logged by some drivers
    if ((await backupState.get('day:' + day)) !== null || !(await backupState.claim('day:' + day, new Date().toISOString()))) return;
    // as in a request (the hooks may ask for the app)
    const store: any = { uuid: 'backup-' + day, appName: appNameOf(), lang: 'en', hostPath: apiCache.getAppData(), locals: {}, req: undefined };
    await asyncLocalStorage.run(store, () => runSiteBackup({ by: 'schedule' }));
    // the claims of old days
    for (const r of await backupState.list('day:')) if (r.name < 'day:' + day.slice(0, 8)) await backupState.remove(r.name);
  } catch (e: any) {
    logger.error('backup schedule', e?.message || e);
  } finally {
    ticking = false;
  }
};

export const startBackupSchedule = () => {
  if (timer || process.env.BACKUP_SCHEDULE === 'off') return;
  timer = setInterval(() => void tick(), 30000);
  timer.unref?.();
};
export const stopBackupSchedule = () => {
  if (timer) clearInterval(timer);
  timer = null;
};

/** the size of a file, for targets */
export const fileSize = async (file: string) => (await fs.stat(file)).size;
/** downloads a response into a file */
export const responseToFile = async (res: Response, file: string) => {
  if (!res.body) throw new Error('No body');
  const out = createWriteStream(file, { mode: 0o600 });
  await pipeline(res.body as any, out);
  await finished(out).catch(() => {});
};
