import os from 'os';
import { Logger } from '../lib/logger';
import { apiCache } from './api-cache';
import { asyncLocalStorage } from './async-storage';
import { AppCacheGlobal, AppCacheKeys, getAppCache } from '../models/app-cache-props';
import { lupineState } from './lupine-state';

// Jobs at times: the code names them (defineJob), the admin can pause one, run it now or give it another time
// (Admin › Jobs). Like cron, a timer looks every 30 seconds at what is due; unlike cron the times are plain objects:
//   { every: 15 }                      every 15 minutes (from midnight: :00, :15, :30, :45)
//   { at: ['03:30', '15:00'] }         every day at these times
//   days: [1, 3, 5]                    only on these days of the week (0 = Sunday)
//   monthDays: [1, 15, -1]             only on these days of the month (-1 = the last day)
//   tz: 'Pacific/Auckland'             in this time zone (default: the server's)
// Of the processes of a server one has the timer (the primary says which: server/job-leader.ts).
// Each time runs once over all the processes and servers of the site (the first to claim it in the database, or in a
// file without a database), never twice at once (a run still going: that time is skipped), and a time missed while the
// server was down is not made up (catchUp: the last missed one is). Runs are kept (the last 50 of each job); one that
// fails goes to the hooks (onJobDone) and to JOB_NOTIFY_URL (a POST of JSON with text).

const logger = new Logger('jobs');
const TICK_MS = 30000;
const MAX_RUNS = 50;
const DEFAULT_TIMEOUT = 3600; // seconds
/** held while a backup or a restore of the whole site runs (site-backup.ts): one at a time over all servers */
export const SITE_LOCK = 'site-backup:lock';

export type JobWhen = { every?: number; at?: string | string[]; days?: number[]; monthDays?: number[]; tz?: string };
export type JobContext = { name: string; slot: string; by: string; signal: AbortSignal };
export type JobOptions = {
  /** shown in Admin › Jobs */
  label?: string;
  /** seconds (default an hour): then the run counts as failed (signal is aborted) and the job may run again */
  timeout?: number;
  /** a time missed while no server ran: run the last one when a server starts */
  catchUp?: boolean;
  /** off until the admin turns it on */
  paused?: boolean;
  /** runs that end well and give nothing back (undefined, 0, false, '') are not kept: jobs of every minute */
  quiet?: boolean;
  /** false: no JOB_NOTIFY_URL when it fails (the job tells someone itself) */
  notify?: boolean;
  /** where the admin's time and pause of this job are kept instead of the state of lupine.api (the backups: in files) */
  settings?: { get(): Promise<JobSettings | null>; set(s: JobSettings | null): Promise<void> };
};
export type JobFn = (ctx: JobContext) => unknown | Promise<unknown>;
export type JobRun = {
  id: string;
  job: string;
  /** the time it was due (local time of the job's zone), or now:<time> when started by hand */
  slot: string;
  by: string;
  at: string;
  end?: string;
  ms?: number;
  until?: number;
  status: 'running' | 'ok' | 'failed' | 'skipped';
  error?: string;
  /** what the job gave back (text, number) */
  note?: string;
};
export type JobSettings = { when?: JobWhen; paused?: boolean };
type Job = { name: string; when: JobWhen; fn: JobFn; options: JobOptions; source?: string };
export type JobInfo = {
  name: string;
  label: string;
  when: JobWhen;
  codeWhen: JobWhen;
  changed: boolean;
  paused: boolean;
  next: string | null;
  running: boolean;
  last?: JobRun;
  timeout: number;
  catchUp: boolean;
};

const jobs = new Map<string, Job>();
const sources = new Map<string, () => Promise<{ name: string; when: JobWhen; fn: JobFn; options?: JobOptions }[]>>();
const doneHooks: ((run: JobRun) => void | Promise<void>)[] = [];
/** the runs of this process */
const running = new Map<string, Promise<JobRun>>();

const NAME = /^[\w][\w:.\-]{0,99}$/;

/** checks a time setting: an error tells what is wrong */
export const checkWhen = (when: any): JobWhen => {
  if (!when || typeof when !== 'object') throw new Error('The time of a job: { every } or { at }');
  const out: JobWhen = {};
  if (when.every !== undefined && when.every !== null && when.every !== '') {
    const n = Number(when.every);
    if (!Number.isInteger(n) || n < 1 || n > 1440) throw new Error('every: 1 to 1440 minutes');
    out.every = n;
  }
  if (when.at !== undefined && when.at !== null && when.at !== '') {
    const list = (Array.isArray(when.at) ? when.at : String(when.at).split(/[\s,]+/)).map(String).filter(Boolean);
    for (const t of list) if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) throw new Error('at: HH:MM (' + t + ')');
    if (list.length) out.at = [...new Set(list as string[])].sort();
  }
  if (!out.every === !out.at) throw new Error('The time of a job: either every (minutes) or at (HH:MM)');
  if (when.days !== undefined && when.days !== null) {
    const days = (Array.isArray(when.days) ? when.days : [when.days]).map(Number);
    if (days.some((d: number) => !Number.isInteger(d) || d < 0 || d > 6)) throw new Error('days: 0 (Sunday) to 6');
    if (days.length) out.days = [...new Set(days as number[])].sort();
  }
  if (when.monthDays !== undefined && when.monthDays !== null) {
    const days = (Array.isArray(when.monthDays) ? when.monthDays : [when.monthDays]).map(Number);
    if (days.some((d: number) => !Number.isInteger(d) || d < -1 || d > 31 || d === 0)) throw new Error('monthDays: 1 to 31, or -1 (the last day)');
    if (days.length) out.monthDays = [...new Set(days as number[])].sort((a, b) => a - b);
  }
  if (when.tz) {
    try {
      new Intl.DateTimeFormat('en', { timeZone: String(when.tz) });
    } catch {
      throw new Error('Unknown time zone: ' + when.tz);
    }
    out.tz = String(when.tz);
  }
  return out;
};

/**
 * A job: fn runs at the times of when (see the top of this file). Again with the same name: replaced. The admin's
 * time and pause (Admin › Jobs) are kept apart and win over when and options.paused.
 */
export const defineJob = (name: string, when: JobWhen, fn: JobFn, options: JobOptions = {}) => {
  if (!NAME.test(name)) throw new Error('A job name: letters, digits, _ : . - (' + name + ')');
  jobs.set(name, { name, when: checkWhen(when), fn, options });
};
export const removeJob = (name: string) => jobs.delete(name);
/**
 * Jobs that come from data (the CMS: flows with a schedule): read again before each look; their names start with
 * prefix, the jobs of prefix that it no longer gives are removed.
 */
export const defineJobSource = (prefix: string, read: () => Promise<{ name: string; when: JobWhen; fn: JobFn; options?: JobOptions }[]>) => {
  sources.set(prefix, read);
};
/** after each run (ok, failed, skipped) of any job */
export const onJobDone = (fn: (run: JobRun) => void | Promise<void>) => doneHooks.push(fn);

// ---- times in a time zone

export const serverTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const formats = new Map<string, Intl.DateTimeFormat>();
const partsIn = (ms: number, tz: string) => {
  let f = formats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    formats.set(tz, f);
  }
  const p: any = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: Number(p.year), mo: Number(p.month), d: Number(p.day), h: Number(p.hour) % 24, mi: Number(p.minute) };
};
const pad = (n: number) => String(n).padStart(2, '0');
const dateOf = (y: number, mo: number, d: number) => {
  const t = new Date(Date.UTC(y, mo - 1, d));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
};
const addDays = (date: string, n: number) => {
  const [y, mo, d] = date.split('-').map(Number);
  return dateOf(y, mo, d + n);
};
const hm = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** how far the zone is ahead of UTC at that moment, in ms */
const offsetAt = (ms: number, tz: string) => {
  const p = partsIn(ms, tz);
  return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi) - Math.floor(ms / 60000) * 60000;
};
/**
 * The moment of a local time of a zone. A time the clock passes twice (autumn): the first; a time the clock skips
 * (spring): as many minutes after the jump (02:30 → 03:30).
 */
export const localToUtc = (date: string, time: string, tz: string) => {
  const [y, mo, d] = date.split('-').map(Number);
  const guess = Date.UTC(y, mo - 1, d, Number(time.slice(0, 2)), Number(time.slice(3, 5)));
  const before = offsetAt(guess - 12 * 3600000, tz);
  const after = offsetAt(guess + 12 * 3600000, tz);
  const fits = [before, after].map((o) => guess - o).filter((t) => guess - offsetAt(t, tz) === t);
  return fits.length ? Math.min(...fits) : guess - before;
};
const dayFits = (when: JobWhen, date: string) => {
  const [y, mo, d] = date.split('-').map(Number);
  if (when.days?.length && !when.days.includes(new Date(Date.UTC(y, mo - 1, d)).getUTCDay())) return false;
  if (when.monthDays?.length) {
    const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    if (!when.monthDays.some((m) => m === d || (m === -1 && d === last))) return false;
  }
  return true;
};
/** the last time of the day at or before minute (-1: none) */
const lastMinute = (when: JobWhen, upTo: number) => {
  if (when.every) return Math.floor(upTo / when.every) * when.every;
  const at = (when.at as string[]).map(minutesOf).filter((m) => m <= upTo);
  return at.length ? Math.max(...at) : -1;
};
/** the first time of the day at or after minute (-1: none) */
const firstMinute = (when: JobWhen, from: number) => {
  if (when.every) {
    const m = Math.ceil(from / when.every) * when.every;
    return m < 1440 ? m : -1;
  }
  const at = (when.at as string[]).map(minutesOf).filter((m) => m >= from);
  return at.length ? Math.min(...at) : -1;
};

export type JobSlot = { key: string; at: number };
/** the last time the job was due at or before now (back days: how far to look) */
export const lastSlot = (when: JobWhen, now = Date.now(), back = 1): JobSlot | null => {
  const tz = when.tz || serverTz();
  const p = partsIn(now, tz);
  const today = dateOf(p.y, p.mo, p.d);
  for (let i = 0; i <= back; i++) {
    const date = addDays(today, -i);
    if (!dayFits(when, date)) continue;
    const m = lastMinute(when, i === 0 ? p.h * 60 + p.mi : 1439);
    if (m < 0) continue;
    return { key: `${date}T${hm(m)}`, at: localToUtc(date, hm(m), tz) };
  }
  return null;
};
/** the next time after now (null: none in a year and a bit) */
export const nextSlot = (when: JobWhen, now = Date.now()): JobSlot | null => {
  const tz = when.tz || serverTz();
  const p = partsIn(now, tz);
  const today = dateOf(p.y, p.mo, p.d);
  for (let i = 0; i <= 400; i++) {
    const date = addDays(today, i);
    if (!dayFits(when, date)) continue;
    const m = firstMinute(when, i === 0 ? p.h * 60 + p.mi + 1 : 0);
    if (m < 0) continue;
    const at = localToUtc(date, hm(m), tz);
    if (at <= now) continue;
    return { key: `${date}T${hm(m)}`, at };
  }
  return null;
};
/** a due time is taken up to this long after it (a server that was busy, a tick a little late) */
const graceOf = (when: JobWhen) => Math.min(5, when.every || 5) * 60000;
/** the time that is due now and not yet taken by anyone (null: nothing to do) */
export const dueSlot = (when: JobWhen, now = Date.now(), catchUp = false): JobSlot | null => {
  const slot = lastSlot(when, now, catchUp ? 62 : 1);
  if (!slot || slot.at > now) return null;
  if (!catchUp && now - slot.at >= graceOf(when)) return null;
  return slot;
};

// ---- settings of the admin

const settingsOf = async (): Promise<Map<string, JobSettings>> => {
  const out = new Map<string, JobSettings>();
  for (const r of await lupineState.list('job:set:')) {
    try {
      out.set(r.name.slice('job:set:'.length), JSON.parse(r.value));
    } catch {}
  }
  for (const job of jobs.values()) {
    if (!job.options.settings) continue;
    const own = await job.options.settings.get().catch(() => null);
    if (own) out.set(job.name, own);
    else out.delete(job.name);
  }
  return out;
};
export const getJobSettings = async (name: string): Promise<JobSettings> =>
  (jobs.get(name)?.options.settings ? await jobs.get(name)!.options.settings!.get() : await lupineState.getJson('job:set:' + name)) || {};
/** the admin's time and pause of a job; null: back to what the code says */
export const setJobSettings = async (name: string, s: JobSettings | null) => {
  const own = jobs.get(name)?.options.settings;
  if (!s) return own ? own.set(null) : lupineState.remove('job:set:' + name);
  const out: JobSettings = {};
  if (s.when) out.when = checkWhen(s.when);
  if (s.paused !== undefined) out.paused = !!s.paused;
  if (own) await own.set(out);
  else await lupineState.setJson('job:set:' + name, out);
};
const effective = (job: Job, s: JobSettings | undefined) => ({
  when: s?.when || job.when,
  paused: s?.paused ?? !!job.options.paused,
});

// ---- runs

const runName = (run: JobRun) => `job:run:${run.job}:${run.id}`;
const saveRun = (run: JobRun) => lupineState.setJson(runName(run), run);
/** the runs of a job, the newest first (a run whose process stopped: failed) */
export const jobRuns = async (name: string): Promise<JobRun[]> => {
  const out: JobRun[] = [];
  for (const r of await lupineState.list(`job:run:${name}:`)) {
    try {
      const run: JobRun = JSON.parse(r.value);
      if (run.status === 'running' && run.until && run.until < Date.now() && !running.has(name)) {
        run.status = 'failed';
        run.error = 'stopped (the server stopped, or it ran too long)';
      }
      out.push(run);
    } catch {}
  }
  return out.sort((a, b) => (a.id < b.id ? 1 : -1));
};
const lastPrune = new Map<string, number>();
const pruneRuns = async (name: string) => {
  if (Date.now() - (lastPrune.get(name) || 0) < 600000) return;
  lastPrune.set(name, Date.now());
  const names = (await lupineState.names(`job:run:${name}:`)).sort().reverse();
  for (const n of names.slice(MAX_RUNS)) await lupineState.remove(n);
};

/** a setting of the .env for this app: KEY:<app> before KEY */
export const appEnv = (key: string): string => {
  let app = '';
  try {
    app = apiCache.getAppData()?.appName || '';
  } catch {}
  return ((app && process.env[`${key}:${app}`]) || process.env[key] || '').trim();
};
const appName = () => {
  try {
    return apiCache.getAppData()?.appName || 'app';
  } catch {
    return 'app';
  }
};

const announce = async (job: Job | undefined, run: JobRun) => {
  for (const fn of doneHooks) await Promise.resolve(fn(run)).catch((e) => logger.error('job hook', e?.message || e));
  if (run.status !== 'failed' || job?.options.notify === false) return;
  const url = appEnv('JOB_NOTIFY_URL') || appEnv('BACKUP_NOTIFY_URL');
  if (!/^https?:\/\//.test(url)) return;
  const text = `${appName()}: the job ${run.job} (${run.slot}) failed: ${run.error || ''}`;
  await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, run }), signal: AbortSignal.timeout(15000) }).catch((e) =>
    logger.error('JOB_NOTIFY_URL', e?.message)
  );
};

const noteOf = (v: unknown) => {
  if (v === undefined || v === null || v === false || v === '' || v === 0) return '';
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return String(v).slice(0, 500);
  try {
    return JSON.stringify(v).slice(0, 500);
  } catch {
    return String(v).slice(0, 500);
  }
};

/** runs a job (not twice at once over all servers): skipped when it is still running */
const execute = async (job: Job, slot: string, by: string): Promise<JobRun> => {
  const timeout = Math.max(1, job.options.timeout || DEFAULT_TIMEOUT) * 1000;
  const start = Date.now();
  const id = new Date(start).toISOString().replace(/[-:]/g, '') + '-' + Math.random().toString(36).slice(2, 6);
  const run: JobRun = { id, job: job.name, slot, by, at: new Date(start).toISOString(), status: 'running', until: start + timeout + 60000 };
  const quiet = !!job.options.quiet && by === 'schedule';
  const lockName = 'job:lock:' + job.name;
  const token = id;
  if (!(await lupineState.lock(lockName, { token, until: run.until!, host: os.hostname(), pid: process.pid }))) {
    run.status = 'skipped';
    run.error = 'still running';
    run.end = run.at;
    delete run.until;
    if (!quiet) await saveRun(run);
    await announce(job, run);
    return run;
  }
  if (!quiet) await saveRun(run);
  const ac = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timedOut = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        ac.abort();
        reject(new Error(`timed out after ${Math.round(timeout / 1000)} s`));
      }, timeout);
    });
    const value = await Promise.race([Promise.resolve().then(() => job.fn({ name: job.name, slot, by, signal: ac.signal })), timedOut]);
    run.status = 'ok';
    const note = noteOf(value);
    if (note) run.note = note;
  } catch (e: any) {
    run.status = 'failed';
    run.error = String(e?.message || e).slice(0, 1000);
    logger.error(`job ${job.name}`, e?.message || e);
  } finally {
    clearTimeout(timer);
  }
  run.end = new Date().toISOString();
  run.ms = Date.now() - start;
  delete run.until;
  await lupineState.unlock(lockName, token).catch(() => undefined);
  if (!quiet || run.status !== 'ok' || run.note) {
    await saveRun(run).catch((e) => logger.error('job run', e?.message));
    await pruneRuns(job.name).catch(() => undefined);
  }
  await announce(job, run);
  return run;
};

/** as in a request (what the job calls may ask for the app) */
const inApp = <T>(uuid: string, fn: () => Promise<T>) => {
  const store: any = { uuid, appName: appName(), lang: 'en', hostPath: apiCache.getAppData(), locals: {}, req: undefined };
  return asyncLocalStorage.run(store, fn);
};

const start = (job: Job, slot: string, by: string) => {
  const p = inApp('job-' + job.name + '-' + slot, () => execute(job, slot, by)).finally(() => {
    if (running.get(job.name) === p) running.delete(job.name);
  });
  running.set(job.name, p);
  return p;
};

/** runs a job now (Admin › Jobs, the API): wait false gives the run at once */
export const runJobNow = async (name: string, by: string, wait = true): Promise<JobRun> => {
  const job = jobs.get(name);
  if (!job) throw new Error('No job ' + name);
  if (running.has(name)) throw new Error('The job is running');
  if (await lupineState.lockOf('job:lock:' + name)) throw new Error('The job is running on a server');
  const p = start(job, 'now:' + new Date().toISOString(), by);
  if (!wait) {
    await new Promise((r) => setTimeout(r, 50));
    return { id: '', job: name, slot: 'now', by, at: new Date().toISOString(), status: 'running' };
  }
  return p;
};

const readSources = async () => {
  for (const [prefix, read] of sources) {
    let list: Awaited<ReturnType<typeof read>>;
    try {
      list = await inApp('jobs-source', read);
    } catch (e: any) {
      logger.error(`jobs of ${prefix}`, e?.message || e);
      continue;
    }
    const seen = new Set<string>();
    for (const j of list) {
      if (!j.name.startsWith(prefix) || !NAME.test(j.name)) continue;
      try {
        jobs.set(j.name, { name: j.name, when: checkWhen(j.when), fn: j.fn, options: j.options || {}, source: prefix });
        seen.add(j.name);
      } catch (e: any) {
        logger.warn(`job ${j.name}: ${e?.message}`);
      }
    }
    for (const [name, job] of jobs) if (job.source === prefix && !seen.has(name)) jobs.delete(name);
  }
};

/** takes the jobs that are due (once over all servers) and starts them; the started runs (tests wait for them) */
export const runDueJobs = async (now = Date.now()): Promise<Promise<JobRun>[]> => {
  await readSources();
  const started: Promise<JobRun>[] = [];
  if (!jobs.size) return started;
  // the site is being restored: nothing is written meanwhile
  if ((await lupineState.lockOf(SITE_LOCK))?.kind === 'restore') return started;
  const settings = await settingsOf();
  for (const job of jobs.values()) {
    try {
      const e = effective(job, settings.get(job.name));
      if (e.paused || running.has(job.name)) continue;
      const tz = e.when.tz || serverTz();
      const slot = dueSlot({ ...e.when, tz }, now, !!job.options.catchUp);
      if (!slot) continue;
      const prefix = `job:slot:${job.name}:`;
      // looked at first: a claim that fails is logged by some drivers
      if ((await lupineState.get(prefix + slot.key)) !== null) continue;
      if (!(await lupineState.claim(prefix + slot.key, JSON.stringify({ host: os.hostname(), pid: process.pid, at: new Date(now).toISOString() })))) continue;
      // the claims of earlier times (those of the last quarter of an hour stay: servers whose clocks are behind)
      const p = partsIn(Math.min(slot.at, now) - 15 * 60000, tz);
      await lupineState.removeBefore(prefix, `${prefix}${dateOf(p.y, p.mo, p.d)}T${hm(p.h * 60 + p.mi)}`).catch(() => undefined);
      started.push(start(job, slot.key, 'schedule'));
    } catch (e: any) {
      logger.error(`job ${job.name}`, e?.message || e);
    }
  }
  return started;
};

/** the jobs with their times, the next run and the last one */
export const listJobs = async (): Promise<JobInfo[]> => {
  await readSources().catch(() => undefined);
  const settings = await settingsOf();
  const out: JobInfo[] = [];
  for (const job of [...jobs.values()].sort((a, b) => a.name.localeCompare(b.name))) {
    const s = settings.get(job.name);
    const e = effective(job, s);
    const when = { ...e.when, tz: e.when.tz || serverTz() };
    const next = e.paused ? null : nextSlot(when);
    const runs = await jobRuns(job.name);
    out.push({
      name: job.name,
      label: job.options.label || job.name,
      when,
      codeWhen: { ...job.when, tz: job.when.tz || serverTz() },
      changed: !!s?.when,
      paused: e.paused,
      next: next ? new Date(next.at).toISOString() : null,
      running: running.has(job.name) || !!(await lupineState.lockOf('job:lock:' + job.name)),
      last: runs[0],
      timeout: job.options.timeout || DEFAULT_TIMEOUT,
      catchUp: !!job.options.catchUp,
    });
  }
  return out;
};
export const hasJob = (name: string) => jobs.has(name);

let timer: ReturnType<typeof setInterval> | null = null;
let ticking = false;
const tick = async () => {
  if (ticking) return;
  ticking = true;
  try {
    // one worker of the server (an older server bundle doesn't say: then all look, and the claims decide)
    const leader = getAppCache()?.get(AppCacheGlobal, AppCacheKeys.JOB_LEADER);
    if (leader && !(await leader.isLeader())) return;
    await runDueJobs();
  } catch (e: any) {
    logger.error('jobs', e?.message || e);
  } finally {
    ticking = false;
  }
};
/** the timer of the jobs (ApiModule starts it; JOBS=off: none, for a server that should not run them) */
export const startJobs = () => {
  if (timer || process.env.JOBS === 'off') return;
  timer = setInterval(() => void tick(), TICK_MS);
  timer.unref?.();
};
export const stopJobs = () => {
  if (timer) clearInterval(timer);
  timer = null;
};
