import * as fs from 'fs/promises';
import { createReadStream, createWriteStream } from 'fs';
import path from 'path';
import zlib from 'zlib';
import { finished, pipeline } from 'stream/promises';
import os from 'os';
import { Db, FsUtils, Logger, apiCache, canSeal, getDbTable, openValue, sealValue } from 'lupine.api';
import { TarWriter, extractTar, safeTarPath } from '../lib/utils/tar';
import { readDump, restoreTables, writeDump } from './admin-backup';
import { fileState, isStateTable, lupineState } from '../api/lupine-state';
import { checkWhen, defineJob, JobSettings, JobWhen, serverTz, SITE_LOCK } from '../api/jobs';
import { closeMaintenance, extendMaintenance, openMaintenance } from '../api/maintenance';
import { listStorages, storageTarget } from './cloud-storage';

// A backup of the whole site in one file (<app>-site-<time>.tar.gz, any tar program opens it): the database as a
// dump (db.json.gz, as Backups › All tables makes it), the folders of the data that the app names (defineBackupFolder:
// the media and app packs of the CMS), notes (defineBackupNote: what is kept elsewhere, the media in a bucket) and
// manifest.json with the size and sha256 of each file. It is made now (the admin page, the command lupine-backup) or
// at a time of the day, kept in the folder "backups" of the data and/or sent to targets (the storages that the admin
// added: S3, WebDAV, Dropbox, Google Drive, OneDrive, Email, cloud-storage.ts; or those of code and .env:
// lupine.api/backup-*), the newest <keep> of each. While it is made the site can be closed to
// visitors (offline, on by default: what is in the backup is then one moment of the site; admins still see it); while
// one is restored it always is.

const logger = new Logger('site-backup');
const FORMAT = 'lupine-site-backup';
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
  /** a mail: nothing there can be listed, fetched or removed */
  sendOnly?: boolean;
  /** for those that the admin connects to an account (OAuth): the address to sign in at, the code it gives back */
  connect?: {
    authorizeUrl(redirectUri: string, state: string): string;
    /** the account it is now (its address or name), when the service says it */
    exchange(code: string, redirectUri: string): Promise<string | void>;
    disconnect(): Promise<void>;
  };
}

export type BackupSchedule = {
  on: boolean;
  time: string;
  days: number[];
  tz: string;
  keep: number;
  targets: string[];
  /** the site is closed to visitors while the backup is made (admins see it, with a note) */
  offline: boolean;
  /** what visitors see then, by language */
  messages: { [lang: string]: string };
};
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
  targets?: { target: string; label?: string; ok: boolean; error?: string }[];
  error?: string;
  report?: unknown;
  /** the site was closed to visitors while it ran */
  offline?: boolean;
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
/** a place for the backups that code defines (lupine.api/backup-s3 and the others do it) */
export const defineBackupTarget = (target: BackupTarget) => targets.set(target.name, target);
/** all places: the data folder, those of code, the storages of the admin (Cloud storage) */
export const backupTargets = async (): Promise<BackupTarget[]> => [...targets.values(), ...(await listStorages()).map(storageTarget)];
/** by their names; in missing those that aren't there */
const targetsOf = async (names: string[]) => {
  const all = new Map((await backupTargets()).map((t) => [t.name, t]));
  return { found: names.map((n) => all.get(n)), missing: names.filter((n) => !all.has(n)), all: [...all.keys()] };
};
const unknownTargets = (missing: string[], all: string[]) => new Error(`Unknown targets: ${missing.join(', ')} (there are: ${all.join(', ')})`);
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

// ---- state: the settings (also the time of the job), the runs, the tokens of targets: in files of the data folder
// (lupine-state.ts), encrypted (sealed.ts), as backup:<name>. Not in the database: that is what is saved and replaced.
// Several servers (pods) that don't share the data folder have settings of their own: the one where the time is set
// makes the backups.

export const backupState = {
  async get(name: string): Promise<string | null> {
    const v = await fileState.get('backup:' + name);
    const text = v === null ? null : openValue<string>(v);
    return typeof text === 'string' ? text : null;
  },
  set: (name: string, value: string) => fileState.set('backup:' + name, String(sealValue(value))),
  async list(prefix: string) {
    const out: { name: string; value: string }[] = [];
    for (const n of await fileState.names('backup:' + prefix)) {
      const name = n.slice('backup:'.length);
      const value = await backupState.get(name);
      if (value !== null) out.push({ name, value });
    }
    return out;
  },
  remove: (name: string) => fileState.remove('backup:' + name),
};

/** a secret of a target (a refresh token) */
export const targetSecret = {
  async get(target: string): Promise<any | null> {
    const v = await backupState.get('secret:' + target);
    return v ? JSON.parse(v) : null;
  },
  async set(target: string, value: object | null) {
    if (!value) return backupState.remove('secret:' + target);
    if (!canSeal()) throw new Error('CRYPTO_KEY is needed to keep the key of ' + target);
    await backupState.set('secret:' + target, JSON.stringify(value));
  },
};

/** what visitors see while a backup is made or restored */
export const BACKUP_MESSAGES: { [lang: string]: string } = {
  en: 'The site is under routine maintenance and will be back in a few minutes.',
  zh: '网站正在进行例行维护，几分钟后恢复访问。',
};
// the time of the day is the time of the job site-backup (Admin › Jobs shows it too)
export const BACKUP_JOB = 'site-backup';
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
export const defaultSchedule = (): BackupSchedule => ({
  on: false,
  time: '03:30',
  days: [...ALL_DAYS],
  tz: serverTz(),
  keep: 7,
  targets: ['local'],
  offline: true,
  messages: { ...BACKUP_MESSAGES },
});

type Kept = { when?: JobWhen; paused?: boolean; keep?: number; targets?: string[]; offline?: boolean; messages?: { [lang: string]: string } };
const kept = async (): Promise<Kept> => {
  try {
    return JSON.parse((await backupState.get('schedule')) || '{}') || {};
  } catch {
    return {};
  }
};
/** the time and the pause of the job site-backup are kept with the rest (Admin › Jobs changes them too) */
const jobSettings = {
  async get(): Promise<JobSettings | null> {
    const { when, paused } = await kept();
    return when || paused !== undefined ? { when, paused } : null;
  },
  async set(j: JobSettings | null) {
    const { when, paused, ...rest } = await kept();
    await backupState.set('schedule', JSON.stringify({ ...rest, ...(j || {}) }));
  },
};

export const getSchedule = async (): Promise<BackupSchedule> => {
  const s = await kept();
  const d = defaultSchedule();
  const when = s.when;
  return {
    ...d,
    keep: s.keep ?? d.keep,
    targets: s.targets ?? d.targets,
    offline: s.offline ?? d.offline,
    messages: s.messages && typeof s.messages === 'object' ? s.messages : d.messages,
    on: s.paused === false,
    time: (Array.isArray(when?.at) && when.at[0]) || d.time,
    days: when?.days?.length ? when.days : d.days,
    tz: when?.tz || d.tz,
  };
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
    const { missing, all } = await targetsOf(names as string[]);
    if (missing.length) throw unknownTargets(missing, all);
    if (!names.length) throw new Error('At least one target');
    s.targets = names as string[];
  }
  if (input.offline !== undefined) s.offline = !!input.offline;
  if (input.messages !== undefined) s.messages = cleanMessages(input.messages);
  // no day: it never runs (kept as it is, off)
  if (!s.days.length) s.on = false;
  const when = checkWhen({ at: [s.time], days: s.days.length && s.days.length < 7 ? s.days : undefined, tz: s.tz });
  await backupState.set('schedule', JSON.stringify({ when, paused: !s.on, keep: s.keep, targets: s.targets, offline: s.offline, messages: s.messages }));
  return getSchedule();
};
const cleanMessages = (m: any) => {
  const out: { [lang: string]: string } = {};
  if (m && typeof m === 'object' && !Array.isArray(m))
    for (const [k, v] of Object.entries(m)) if (/^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i.test(k) && String(v ?? '').trim()) out[k.toLowerCase()] = String(v).slice(0, 1000);
  return out;
};

const newRun = (kind: BackupRun['kind'], by: string): BackupRun => ({ id: stampOf() + '-' + Math.random().toString(36).slice(2, 6), kind, by, at: new Date().toISOString(), status: 'running' });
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
};

/** the hooks and BACKUP_NOTIFY_URL or JOB_NOTIFY_URL (a POST of the run as JSON: a chat's webhook, ntfy) */
const announce = async (run: BackupRun) => {
  for (const fn of doneHooks) await Promise.resolve(fn(run)).catch((e) => logger.error('site backup hook', e));
  const url = backupEnv('BACKUP_NOTIFY_URL') || backupEnv('JOB_NOTIFY_URL');
  if (url && run.status !== 'ok' && /^https?:\/\//.test(url)) {
    const text = `${appNameOf()}: the ${run.kind} of ${run.at} ${run.status === 'partly' ? 'went partly wrong' : 'failed'}: ${run.error || (run.targets || []).filter((t) => !t.ok).map((t) => `${t.label || t.target}: ${t.error}`).join('; ')}`;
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
  if (target.sendOnly) return;
  const own = (await target.list()).filter((e) => ownName(e.name)).sort((a, b) => (a.name < b.name ? 1 : -1));
  for (const e of own.slice(keep)) await target.remove(e.name);
};

let running: Promise<BackupRun> | null = null;
/** in this process (siteBackupRunning: on any server) */
export const backupRunning = () => !!running;
export const siteBackupRunning = async () => !!running || !!(await lupineState.lockOf(SITE_LOCK).catch(() => null));

/** how long the last backup (or restore) that went well took (ms; 0: none yet) */
export const lastBackupMs = async (kind: BackupRun['kind'] = 'backup') => {
  const last = (await listRuns()).find((r) => r.kind === kind && r.status !== 'failed' && r.end);
  return last ? Math.max(0, Date.parse(last.end!) - Date.parse(last.at)) : 0;
};
/** how long the other processes take to see the maintenance mode (they read it every ten seconds) */
let settleMs = 11000;
export const setMaintenanceSettle = (ms: number) => void (settleMs = ms);
const HEARTBEAT_MS = 60000;
const OPEN_FOR_MS = 10 * 60000;

/**
 * One backup or restore of the site at a time, over all processes and servers (whoever starts it: the time of the day,
 * the admin, lupine-backup). The lock is in the database when there is one; a process that stops loses it in minutes.
 */
const alone = async (kind: BackupRun['kind'], start: () => Promise<BackupRun>, work: (run: BackupRun) => Promise<BackupRun>, wait?: boolean): Promise<BackupRun> => {
  const token = stampOf() + '-' + Math.random().toString(36).slice(2, 8);
  if (running || !(await lupineState.lock(SITE_LOCK, { token, until: Date.now() + OPEN_FOR_MS, kind, host: os.hostname(), pid: process.pid })))
    throw new Error('A backup or restore is running');
  const beat = setInterval(() => void lupineState.extendLock(SITE_LOCK, token, Date.now() + OPEN_FOR_MS).catch(() => undefined), HEARTBEAT_MS);
  beat.unref?.();
  const done = async () => {
    clearInterval(beat);
    await lupineState.unlock(SITE_LOCK, token).catch((e) => logger.error('site backup: the lock', e?.message || e));
  };
  let run: BackupRun;
  try {
    // those that a stopped process left: nobody runs them any more
    for (const r of await listRuns()) if (r.status === 'running') await saveRun({ ...r, status: 'failed', error: 'stopped', end: new Date().toISOString() });
    run = await start();
    await saveRun(run);
  } catch (e) {
    await done();
    throw e;
  }
  const p: Promise<BackupRun> = work(run).finally(async () => {
    await done();
    if (running === p) running = null;
  });
  running = p;
  if (wait !== false) return p;
  p.catch((e) => logger.error('site ' + kind, e?.message || e));
  return { ...run };
};

/** closes the site to visitors while fn runs (not when it is closed already: an admin's stays, before and after) */
const offlineWhile = async <T>(kind: BackupRun['kind'], messages: { [lang: string]: string }, fn: () => Promise<T>): Promise<T> => {
  const took = await lastBackupMs(kind).catch(() => 0);
  const id = await openMaintenance({
    by: kind,
    messages: Object.keys(messages).length ? messages : BACKUP_MESSAGES,
    // it ends by itself if this process stops: moved on every minute while the backup runs
    until: Date.now() + OPEN_FOR_MS,
    expect: took ? Date.now() + settleMs + took : undefined,
  });
  if (!id) return fn();
  const beat = setInterval(() => void extendMaintenance(id, Date.now() + OPEN_FOR_MS).catch(() => undefined), HEARTBEAT_MS);
  beat.unref?.();
  try {
    if (settleMs) await new Promise((r) => setTimeout(r, settleMs));
    return await fn();
  } finally {
    clearInterval(beat);
    await closeMaintenance(id).catch((e) => logger.error('site backup: closing the maintenance mode', e?.message || e));
  }
};

/**
 * Makes a backup of the site and sends it to the targets (default: those of the schedule); the run is kept (listRuns).
 * offline (default: as the schedule says, on): the site is closed to visitors meanwhile, they see messages.
 * wait false: returns the run at once (status running), it goes on.
 */
export const runSiteBackup = async (o: {
  by: string;
  targets?: string[];
  wait?: boolean;
  offline?: boolean;
  messages?: { [lang: string]: string };
}): Promise<BackupRun> => {
  const schedule = await getSchedule();
  const offline = o.offline ?? schedule.offline;
  const messages = o.messages ? cleanMessages(o.messages) : schedule.messages;
  const names = o.targets?.length ? o.targets : schedule.targets;
  const { found, missing, all } = await targetsOf(names);
  // one of the schedule that isn't there any more: the backup goes to the others, and the run says so
  if (missing.length && (o.targets?.length || missing.length === names.length)) throw unknownTargets(missing, all);
  return alone('backup', async () => ({ ...newRun('backup', o.by), targets: [], ...(offline ? { offline: true } : {}) }), async (run) => {
    let made: Awaited<ReturnType<typeof writeSiteArchive>> | null = null;
    try {
      // the archive is made while the site is closed; sending it to the targets is not
      made = offline ? await offlineWhile('backup', messages, writeSiteArchive) : await writeSiteArchive();
      run.name = made.name;
      run.size = made.size;
      run.files = made.manifest.files.length;
      for (const n of missing) run.targets!.push({ target: n, ok: false, error: 'It is not there any more' });
      for (const t of found) {
        if (!t) continue;
        try {
          const missing = t.ready ? await t.ready() : null;
          if (missing) throw new Error(missing);
          await t.put(made.name, made.file, made.size);
          await prune(t, schedule.keep);
          run.targets!.push({ target: t.name, label: t.label, ok: true });
        } catch (e: any) {
          run.targets!.push({ target: t.name, label: t.label, ok: false, error: String(e?.message || e).slice(0, 500) });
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
  }, o.wait);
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
  // (text is packed to a tenth or so; a file that becomes hundreds of times as big was made to fill the disk)
  const maxBytes = Math.max(2 * 1024 ** 3, (await fs.stat(file)).size * 200);
  const files = await extractTar(createReadStream(file).pipe(zlib.createGunzip()), dir, { maxBytes });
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

/**
 * Restores a backup of the folder backups (made here or elsewhere: tables, folders); the tables are replaced in one
 * transaction (a dump of the database is made first), the folders are swapped when the tables are in.
 */
export const restoreSiteBackup = async (name: string, o: { by: string; wait?: boolean }): Promise<BackupRun> => {
  if (!SITE_NAME.test(name)) throw new Error('Not a backup of a site: ' + name);
  const file = path.join(backupDir(), name);
  if (!(await FsUtils.pathExist(file))) throw new Error('Not found: ' + name);
  return alone('restore', async () => ({ ...newRun('restore', o.by), name, offline: true }), async (run) => {
    const dir = path.join(backupDir(), `.restore-${run.id}`);
    const dataPath = apiCache.getAppData().dataPath;
    const swapped: { target: string; old: string | null }[] = [];
    try {
      const manifest = await openSiteArchive(file, dir);
      let report: any;
      // what visitors would write meanwhile would be lost, what they would read is half old and half new: always closed
      await offlineWhile('restore', (await getSchedule()).messages, async () => {
        report = { app: manifest.app, createdAt: manifest.createdAt, tables: [], created: [], folders: [] };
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
      });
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
  }, o.wait);
};

/** a backup of a target into the folder backups (to restore it, or download it) */
export const fetchFromTarget = async (targetName: string, name: string) => {
  const t = (await targetsOf([targetName])).found[0];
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

// ---- the schedule: the job site-backup (jobs.ts: one server of all takes the time)

defineJob(
  BACKUP_JOB,
  { at: ['03:30'] },
  async () => {
    if (process.env.BACKUP_SCHEDULE === 'off') return 'off (BACKUP_SCHEDULE=off)';
    const run = await runSiteBackup({ by: 'schedule' });
    const bad = (run.targets || []).filter((t) => !t.ok).map((t) => `${t.label || t.target}: ${t.error}`);
    if (run.status === 'failed') throw new Error(run.error || bad.join('; ') || 'failed');
    return run.status === 'partly' ? 'partly: ' + bad.join('; ') : run.name;
  },
  // the backup tells (BACKUP_NOTIFY_URL, the hooks) itself
  { label: 'Backup of the whole site', paused: true, timeout: 12 * 3600, notify: false, settings: jobSettings }
);

/** the size of a file, for targets */
export const fileSize = async (file: string) => (await fs.stat(file)).size;
/** downloads a response into a file */
export const responseToFile = async (res: Response, file: string) => {
  if (!res.body) throw new Error('No body');
  const out = createWriteStream(file, { mode: 0o600 });
  await pipeline(res.body as any, out);
  await finished(out).catch(() => {});
};
