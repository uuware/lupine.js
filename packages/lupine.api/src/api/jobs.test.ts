import { describe, it, before, after } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DbHelper } from '../lib/db/db-helper';
import { apiCache } from './api-cache';
import { asyncLocalStorage } from './async-storage';
import {
  checkWhen,
  defineJob,
  defineJobSource,
  dueSlot,
  jobRuns,
  lastSlot,
  listJobs,
  localToUtc,
  nextSlot,
  onJobDone,
  removeJob,
  runDueJobs,
  runJobNow,
  setJobSettings,
  JobRun,
} from './jobs';
import { lupineState } from './lupine-state';
import { closeMaintenance, extendMaintenance, getMaintenance, maintenanceMessage, openMaintenance, setMaintenance } from './maintenance';
import { getHtmlTemplateIndices, outputHtmlToResponse } from './server-render';

const at = (iso: string) => Date.parse(iso);
const until = async (ok: () => boolean) => {
  for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(ok(), 'waited too long');
};
const iso = (ms: number | undefined) => (ms === undefined ? undefined : new Date(ms).toISOString());

describe('job times', () => {
  it('checks the time objects', () => {
    assert.deepEqual(checkWhen({ at: '15:00, 03:30', days: [5, 1, 1] }), { at: ['03:30', '15:00'], days: [1, 5] });
    assert.throws(() => checkWhen({ every: 0 }), /every/);
    assert.throws(() => checkWhen({ every: 5, at: '03:00' }), /either/);
    assert.throws(() => checkWhen({}), /either/);
    assert.throws(() => checkWhen({ at: '24:00' }), /HH:MM/);
    assert.throws(() => checkWhen({ every: 5, days: [7] }), /days/);
    assert.throws(() => checkWhen({ every: 5, monthDays: [0] }), /monthDays/);
    assert.throws(() => checkWhen({ every: 5, tz: 'Mars/Base' }), /time zone/);
  });

  it('every some minutes, from midnight', () => {
    const w = { every: 15, tz: 'UTC' };
    assert.deepEqual(lastSlot(w, at('2026-12-21T10:07:30Z')), { key: '2026-12-21T10:00', at: at('2026-12-21T10:00:00Z') });
    assert.equal(iso(nextSlot(w, at('2026-12-21T10:07:30Z'))?.at), '2026-12-21T10:15:00.000Z');
    assert.equal(iso(nextSlot(w, at('2026-12-21T23:50:00Z'))?.at), '2026-12-22T00:00:00.000Z');
    // taken up to five minutes after its time, not later (no making up)
    assert.equal(dueSlot(w, at('2026-12-21T10:04:59Z'))?.key, '2026-12-21T10:00');
    assert.equal(dueSlot(w, at('2026-12-21T10:05:00Z')), null);
    // every minute: within the minute
    assert.equal(dueSlot({ every: 1, tz: 'UTC' }, at('2026-12-21T10:07:59Z'))?.key, '2026-12-21T10:07');
  });

  it('at times of the day, days of the week and month, a time zone', () => {
    const w = { at: ['03:30', '15:00'], tz: 'Asia/Shanghai' };
    // 15:00 in Shanghai is 07:00 UTC
    assert.equal(dueSlot(w, at('2026-12-21T07:01:00Z'))?.key, '2026-12-21T15:00');
    assert.equal(iso(nextSlot(w, at('2026-12-21T07:01:00Z'))?.at), '2026-12-21T19:30:00.000Z');
    // only on Mondays (2026-12-21 is a Monday)
    assert.equal(iso(nextSlot({ ...w, days: [1] }, at('2026-12-21T07:01:00Z'))?.at), '2026-12-27T19:30:00.000Z');
    assert.equal(dueSlot({ ...w, days: [2] }, at('2026-12-21T07:01:00Z')), null);
    // the last day of the month, the 15th
    assert.equal(nextSlot({ at: ['00:00'], monthDays: [-1], tz: 'UTC' }, at('2027-02-03T00:00:00Z'))?.key, '2027-02-28T00:00');
    assert.equal(nextSlot({ at: ['00:00'], monthDays: [15, -1], tz: 'UTC' }, at('2026-12-21T00:00:00Z'))?.key, '2026-12-31T00:00');
    // missed: only with catchUp, the last one
    assert.equal(dueSlot({ at: ['03:30'], tz: 'UTC' }, at('2026-12-21T09:00:00Z')), null);
    assert.equal(dueSlot({ at: ['03:30'], tz: 'UTC' }, at('2026-12-21T09:00:00Z'), true)?.key, '2026-12-21T03:30');
    assert.equal(dueSlot({ at: ['03:30'], monthDays: [1], tz: 'UTC' }, at('2026-12-21T09:00:00Z'), true)?.key, '2026-12-01T03:30');
  });

  it('daylight saving: a skipped time runs after the jump, a repeated one once', () => {
    // New York, 2026-03-08: 02:00 → 03:00; 2026-11-01: 02:00 → 01:00
    assert.equal(iso(localToUtc('2026-03-08', '02:30', 'America/New_York')), '2026-03-08T07:30:00.000Z');
    assert.equal(iso(localToUtc('2026-11-01', '01:30', 'America/New_York')), '2026-11-01T05:30:00.000Z');
    assert.equal(iso(localToUtc('2026-07-01', '01:30', 'America/New_York')), '2026-07-01T05:30:00.000Z');
    const spring = { at: ['02:30'], tz: 'America/New_York' };
    assert.equal(dueSlot(spring, at('2026-03-08T07:31:00Z'))?.key, '2026-03-08T02:30');
    const autumn = { at: ['01:30'], tz: 'America/New_York' };
    assert.equal(dueSlot(autumn, at('2026-11-01T05:31:00Z'))?.key, '2026-11-01T01:30');
    // the second 01:30 (EST) has the same key and is past its time: not again
    assert.equal(dueSlot(autumn, at('2026-11-01T06:31:00Z')), null);
    assert.equal(lastSlot(autumn, at('2026-11-01T06:31:00Z'))?.key, '2026-11-01T01:30');
  });
});

describe('jobs', () => {
  const prevDb = apiCache.get(apiCache.KEYS.DB);
  const prevApp = apiCache.get(apiCache.KEYS.APP_DATA);
  let dataPath = '';
  let db: any;
  const inApp = <T>(fn: () => Promise<T>) =>
    asyncLocalStorage.run({ uuid: 'u', appName: 'jobs', lang: 'en', hostPath: {} as any, locals: {} as any, req: {} as any }, fn);
  const settle = async (p: Promise<Promise<JobRun>[]>) => Promise.all(await p);

  before(async () => {
    dataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'jobs-'));
    // PG_TEST_URL=postgres://…: on PostgreSQL (the claims, locks and runs of several servers in one database)
    const pg = process.env['PG_TEST_URL'];
    db = pg
      ? await DbHelper.createInstance({ type: 'postgres', tablePrefix: 'tj_', postgresConfig: { connectionString: pg } } as any)
      : await DbHelper.createInstance({ type: 'sqlite', sqliteConfig: { filename: ':memory:' }, tablePrefix: 't_' } as any);
    if (pg) await db.execute('DROP TABLE IF EXISTS $__lupine_state');
    apiCache.set(apiCache.KEYS.DB, db);
    apiCache.set(apiCache.KEYS.APP_DATA, { appName: 'jobs', dataPath, dbConfig: { type: 'sqlite' } } as any);
  });
  after(async () => {
    for (const j of await listJobs()) removeJob(j.name);
    await db.close?.();
    apiCache.set(apiCache.KEYS.DB, prevDb);
    apiCache.set(apiCache.KEYS.APP_DATA, prevApp);
    fs.rmSync(dataPath, { recursive: true, force: true });
  });

  it('runs once per time, also when two look at once', async () => {
    let n = 0;
    defineJob('count', { every: 15, tz: 'UTC' }, () => ++n, { label: 'Count' });
    const t = at('2030-01-01T10:00:20Z');
    const [a, b] = await Promise.all([runDueJobs(t), runDueJobs(t)]);
    await Promise.all([...a, ...b]);
    assert.equal(n, 1);
    await settle(runDueJobs(t + 30000));
    assert.equal(n, 1);
    // what another server claimed is not run here
    assert.equal(await lupineState.claim('job:slot:count:2030-01-01T10:15', '{}'), true);
    await settle(runDueJobs(at('2030-01-01T10:15:10Z')));
    assert.equal(n, 1);
    await settle(runDueJobs(at('2030-01-01T10:30:10Z')));
    assert.equal(n, 2);
    const runs = await jobRuns('count');
    assert.equal(runs.length, 2);
    assert.equal(runs[0].status, 'ok');
    assert.equal(runs[0].slot, '2030-01-01T10:30');
    assert.equal(runs[0].note, '2');
    // the claims of earlier times go
    assert.deepEqual(await lupineState.names('job:slot:count:'), ['job:slot:count:2030-01-01T10:15', 'job:slot:count:2030-01-01T10:30']);
    removeJob('count');
  });

  it('paused, another time, back to the code', async () => {
    let n = 0;
    defineJob('daily', { at: ['03:00'], tz: 'UTC' }, () => void n++);
    await setJobSettings('daily', { paused: true });
    await settle(runDueJobs(at('2030-01-02T03:00:10Z')));
    assert.equal(n, 0);
    await setJobSettings('daily', { when: { at: ['04:00'], tz: 'UTC' }, paused: false });
    await settle(runDueJobs(at('2030-01-02T03:00:20Z')));
    assert.equal(n, 0);
    await settle(runDueJobs(at('2030-01-02T04:00:10Z')));
    assert.equal(n, 1);
    const info = (await listJobs()).find((j) => j.name === 'daily')!;
    assert.equal(info.changed, true);
    assert.deepEqual(info.when.at, ['04:00']);
    assert.deepEqual(info.codeWhen.at, ['03:00']);
    await assert.rejects(setJobSettings('daily', { when: { at: '4' } as any }), /HH:MM/);
    await setJobSettings('daily', null);
    assert.equal((await listJobs()).find((j) => j.name === 'daily')!.changed, false);
    removeJob('daily');
  });

  it('never twice at once: a time while it runs is skipped', async () => {
    let release = () => {};
    let n = 0;
    defineJob('slow', { every: 1, tz: 'UTC' }, () => {
      n++;
      return new Promise<void>((r) => (release = r));
    });
    const first = await runDueJobs(at('2030-01-03T10:00:05Z'));
    assert.equal(first.length, 1);
    // this process: not started again
    assert.equal((await runDueJobs(at('2030-01-03T10:01:05Z'))).length, 0);
    await assert.rejects(runJobNow('slow', 'test'), /running/);
    await until(() => n === 1);
    release();
    await Promise.all(first);
    // another server runs it (its lock): skipped, kept as such
    await lupineState.setJson('job:lock:slow', { token: 'x', until: Date.now() + 60000 });
    const [skipped] = await Promise.all(await runDueJobs(at('2030-01-03T10:02:05Z')));
    assert.equal(skipped.status, 'skipped');
    assert.equal(n, 1);
    await lupineState.remove('job:lock:slow');
    // a lock of a server that stopped (past its time) is not in the way
    await lupineState.setJson('job:lock:slow', { token: 'y', until: Date.now() - 1 });
    const p = runJobNow('slow', 'test');
    await until(() => n === 2);
    release();
    assert.equal((await p).status, 'ok');
    assert.equal(n, 2);
    assert.equal(await lupineState.get('job:lock:slow'), null);
    removeJob('slow');
  });

  it('too long: failed, and the hook hears it', async () => {
    defineJob('stuck', { every: 1, tz: 'UTC' }, ({ signal }) => new Promise((r) => signal.addEventListener('abort', () => setTimeout(r, 10))), { timeout: 1 });
    const run = await runJobNow('stuck', 'test');
    assert.equal(run.status, 'failed');
    assert.match(run.error!, /timed out/);
    defineJob('boom', { every: 1, tz: 'UTC' }, () => {
      throw new Error('no disk');
    });
    const heard: JobRun[] = [];
    onJobDone((r) => void heard.push(r));
    const r2 = await runJobNow('boom', 'test');
    assert.equal(r2.status, 'failed');
    assert.equal(heard.find((r) => r.job === 'boom')?.error, 'no disk');
    assert.equal((await jobRuns('boom'))[0].error, 'no disk');
    removeJob('stuck');
    removeJob('boom');
  });

  it('quiet jobs keep only the runs that did something or failed', async () => {
    let give = 0;
    defineJob('pages', { every: 1, tz: 'UTC' }, () => give, { quiet: true });
    await settle(runDueJobs(at('2030-01-04T10:00:05Z')));
    assert.equal((await jobRuns('pages')).length, 0);
    give = 3;
    await settle(runDueJobs(at('2030-01-04T10:01:05Z')));
    assert.equal((await jobRuns('pages')).length, 1);
    removeJob('pages');
  });

  it('jobs from data: added and removed as the data says', async () => {
    let names = ['a', 'b'];
    let ran: string[] = [];
    defineJobSource('flow:', async () => names.map((n) => ({ name: 'flow:' + n, when: { every: 5, tz: 'UTC' }, fn: () => void ran.push(n) })));
    await settle(runDueJobs(at('2030-01-05T10:00:05Z')));
    assert.deepEqual(ran.sort(), ['a', 'b']);
    names = ['b'];
    ran = [];
    await settle(runDueJobs(at('2030-01-05T10:05:05Z')));
    assert.deepEqual(ran, ['b']);
    assert.deepEqual((await listJobs()).filter((j) => j.name.startsWith('flow:')).map((j) => j.name), ['flow:b']);
    names = [];
    await runDueJobs(at('2030-01-05T10:10:05Z'));
  });

  it('a time missed while no server ran: made up only with catchUp', async () => {
    let n = 0;
    let m = 0;
    defineJob('plain', { at: ['03:00'], tz: 'UTC' }, () => void n++);
    defineJob('makeup', { at: ['03:00'], tz: 'UTC' }, () => void m++, { catchUp: true });
    await settle(runDueJobs(at('2030-01-06T09:00:00Z')));
    await settle(runDueJobs(at('2030-01-06T09:00:30Z')));
    assert.equal(n, 0);
    assert.equal(m, 1);
    removeJob('plain');
    removeJob('makeup');
  });

  it('the maintenance mode: opened for a while, closed by who opened it, ends by itself', async () => {
    await inApp(async () => {
      const id = (await openMaintenance({ by: 'backup', messages: { en: 'Backing up', zh: '备份中' }, until: Date.now() + 60000 }))!;
      assert.ok(id);
      const m = await getMaintenance(true);
      assert.equal(m.enabled, true);
      assert.equal(maintenanceMessage(m, { headers: { 'accept-language': 'zh-CN,zh;q=0.9' } } as any), '备份中');
      assert.equal(maintenanceMessage(m, { headers: { 'accept-language': 'de' } } as any), 'Backing up');
      // kept in the database: every server sees it
      assert.match(String(await lupineState.get('maintenance')), /Backing up/);
      // open already: a second one does nothing
      assert.equal(await openMaintenance({ by: 'backup', until: Date.now() + 60000 }), null);
      assert.equal(await closeMaintenance('other'), false);
      await extendMaintenance(id, Date.now() + 120000);
      assert.ok((await getMaintenance(true)).until! > Date.now() + 100000);
      assert.equal(await closeMaintenance(id), true);
      assert.equal((await getMaintenance(true)).enabled, false);
      // past its until: off
      await setMaintenance({ enabled: true, until: Date.now() - 1 });
      assert.equal((await getMaintenance(true)).enabled, false);
      await setMaintenance({ enabled: false });
      // no message of its own: the default in the visitor's language
      assert.match(maintenanceMessage({ enabled: true }, { headers: { 'accept-language': 'zh' } } as any), /维护/);
    });
  });
});

describe('the end of the body', () => {
  it('a note for this request goes before </body>', () => {
    const html = '<html><head><title><!--META-TITLE--></title><!--META-ENV-START--><!--META-ENV-END--></head><body><div class="lupine-root"></div><script>x</script></body></html>';
    const cache: any = { content: html, webEnv: {}, ...getHtmlTemplateIndices(html) };
    const chunks: string[] = [];
    const res: any = { writeHead: () => {}, write: (d: string) => chunks.push(d), end: () => {} };
    outputHtmlToResponse({ headers: {} } as any, res, cache, { title: '', metaData: '', globalCss: '', themeName: '', content: '<p>page</p>', bodyEnd: '<i>note</i>' }, {});
    assert.match(chunks.join(''), /<script>x<\/script><i>note<\/i><\/body><\/html>$/);
  });
});
