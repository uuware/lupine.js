import { describe, it, before, after } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import zlib from 'zlib';
import { PassThrough } from 'stream';
import { execFileSync } from 'child_process';
import { DbHelper } from '../lib/db/db-helper';
import { apiCache } from '../api/api-cache';
import { asyncLocalStorage } from '../api/async-storage';
import { TarWriter, extractTar } from '../lib/utils/tar';
import {
  backupState,
  defineBackupFolder,
  defineBackupNote,
  defineBackupTarget,
  getSchedule,
  setMaintenanceSettle,
  listRuns,
  onSiteBackup,
  onSiteRestored,
  siteBackupRunning,
  restoreSiteBackup,
  runSiteBackup,
  setSchedule,
  BackupRun,
} from './site-backup';
import { s3BackupTarget } from '../lib/backup/s3';
import { webdavBackupTarget } from '../lib/backup/webdav';
import { oauthAccount } from '../lib/backup/common';
import { getJobSettings, setJobSettings, SITE_LOCK } from '../api/jobs';
import { lupineState } from '../api/lupine-state';
import { getMaintenance, setMaintenance } from '../api/maintenance';
import http from 'http';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'site-backup-'));

describe('tar', () => {
  it('writes what tar reads, and reads it back (long names, empty files)', async () => {
    const dir = tmp();
    const src = path.join(dir, 'a.bin');
    const big = Buffer.alloc(70000, 7);
    fs.writeFileSync(src, big);
    fs.writeFileSync(path.join(dir, 'empty'), '');
    const file = path.join(dir, 'x.tar.gz');
    const gz = zlib.createGzip();
    const out = fs.createWriteStream(file);
    gz.pipe(out);
    const tar = new TarWriter(gz);
    const long = 'files/media/' + 'd'.repeat(60) + '/' + 'é'.repeat(40) + '.jpg';
    await tar.addFile(long, src);
    await tar.addFile('files/empty', path.join(dir, 'empty'));
    const m = await tar.addBuffer('manifest.json', Buffer.from('{"a":1}'));
    await tar.end();
    await new Promise((r) => out.on('close', r));
    assert.equal(m.size, 7);

    // the tar of the system lists them
    const names = execFileSync('tar', ['-tzf', file], { encoding: 'utf8' }).trim().split('\n').map((n) => n.normalize('NFC'));
    assert.deepEqual(names, [long, 'files/empty', 'manifest.json']);

    const into = path.join(dir, 'out');
    const files = await extractTar(fs.createReadStream(file).pipe(zlib.createGunzip()), into);
    assert.deepEqual(
      files.map((f) => [f.path, f.size]),
      [
        [long, 70000],
        ['files/empty', 0],
        ['manifest.json', 7],
      ]
    );
    assert.deepEqual(fs.readFileSync(path.join(into, long)), big);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('refuses a damaged header, and more than may be unpacked', async () => {
    const make = async (change?: (b: Buffer) => void) => {
      const pass = new PassThrough();
      const chunks: Buffer[] = [];
      pass.on('data', (c) => chunks.push(c));
      const tar = new TarWriter(pass);
      await tar.addBuffer('a.txt', Buffer.alloc(3000));
      await tar.addBuffer('b.txt', Buffer.alloc(3000));
      await tar.end();
      const b = Buffer.concat(chunks);
      change?.(b);
      const input = new PassThrough();
      input.end(b);
      return input;
    };
    const dir = tmp();
    assert.equal((await extractTar(await make(), dir, { maxBytes: 6000, maxFiles: 2 })).length, 2);
    await assert.rejects(extractTar(await make(), dir, { maxBytes: 5999 }), /more in it/);
    await assert.rejects(extractTar(await make(), dir, { maxFiles: 1 }), /more in it/);
    await assert.rejects(extractTar(await make((b) => b.write('9z', 124)), dir), /damaged header/);
    // a pax header of 100 MB would be kept in memory
    await assert.rejects(extractTar(await make((b) => (b.write('00600000000', 124), b.write('x', 156))), dir), /damaged header/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('refuses paths that leave the folder', async () => {
    const pass = new PassThrough();
    const tar = new TarWriter(pass);
    const chunks: Buffer[] = [];
    pass.on('data', (c) => chunks.push(c));
    await tar.addBuffer('../evil', Buffer.from('x'));
    await tar.end();
    const dir = tmp();
    const input = new PassThrough();
    input.end(Buffer.concat(chunks));
    await assert.rejects(extractTar(input, dir), /leaves the folder/);
    assert.equal(fs.existsSync(path.join(dir, '..', 'evil')), false);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('site backup', () => {
  const prevDb = apiCache.get(apiCache.KEYS.DB);
  const prevApp = apiCache.get(apiCache.KEYS.APP_DATA);
  let dataPath = '';
  let db: any;
  const runs: BackupRun[] = [];
  const inApp = <T>(fn: () => Promise<T>) =>
    asyncLocalStorage.run({ uuid: 'u', appName: 'shop', lang: 'en', hostPath: {} as any, locals: {} as any, req: {} as any }, fn);

  before(async () => {
    dataPath = tmp();
    db = await DbHelper.createInstance({ type: 'sqlite', sqliteConfig: { filename: ':memory:' }, tablePrefix: 't_' } as any);
    apiCache.set(apiCache.KEYS.DB, db);
    apiCache.set(apiCache.KEYS.APP_DATA, { appName: 'shop', dataPath, dbConfig: { type: 'sqlite' } } as any);
    await db.execute('CREATE TABLE t_item (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, price REAL)');
    await db.execute('CREATE INDEX t_item_name ON t_item (name)');
    for (let i = 1; i <= 30; i++) await db.execute('INSERT INTO t_item (name, price) VALUES (?, ?)', ['item ' + i, i * 1.5]);
    fs.mkdirSync(path.join(dataPath, 'media', '2026-12'), { recursive: true });
    fs.writeFileSync(path.join(dataPath, 'media', '2026-12', 'a.jpg'), Buffer.alloc(5000, 1));
    fs.writeFileSync(path.join(dataPath, 'media', 'b.txt'), 'hello');
    fs.writeFileSync(path.join(dataPath, 'media', '.hidden'), 'skip');
    defineBackupFolder('media');
    defineBackupNote('bucket', async () => ({ keys: 2 }));
    onSiteBackup((r) => void runs.push(r));
    setMaintenanceSettle(0);
    process.env.CRYPTO_KEY = process.env.CRYPTO_KEY || 'a-key-of-the-test';
  });
  after(async () => {
    await db.close?.();
    apiCache.set(apiCache.KEYS.DB, prevDb);
    apiCache.set(apiCache.KEYS.APP_DATA, prevApp);
    fs.rmSync(dataPath, { recursive: true, force: true });
  });

  it('keeps the schedule in encrypted files, not in the database', async () => {
    assert.equal(await backupState.get('schedule'), null);
    assert.equal((await db.getAllTableNames()).includes('t_lupine_state'), false);
    const s = await getSchedule();
    assert.equal(s.on, false);
    assert.equal(s.offline, true);
    assert.match(s.messages.zh, /例行维护/);
    assert.doesNotMatch(JSON.stringify(s.messages), /备份|back(ed)? ?up/i);
    await assert.rejects(setSchedule({ time: '25:00' }), /HH:MM/);
    await assert.rejects(setSchedule({ targets: ['nowhere'] }), /Unknown targets/);
    await setSchedule({ on: true, time: '00:00', days: [1, 2, 3, 4, 5], tz: 'UTC', keep: 2 });
    assert.equal((await getSchedule()).keep, 2);
    assert.deepEqual((await getSchedule()).days, [1, 2, 3, 4, 5]);
    assert.equal((await db.getAllTableNames()).includes('t_lupine_state'), false);
    const file = fs.readFileSync(path.join(dataPath, '.lupine-state', 'backup%3Aschedule'), 'utf8');
    assert.match(file, /^enc1:/);
    // the time is the job's (Admin › Jobs changes the same)
    await setJobSettings('site-backup', { when: { at: ['01:00'], tz: 'UTC' }, paused: true });
    assert.deepEqual([(await getSchedule()).on, (await getSchedule()).time, (await getSchedule()).keep], [false, '01:00', 2]);
    await setSchedule({ on: true, time: '00:00', days: [1, 2, 3, 4, 5] });
    assert.deepEqual(await getJobSettings('site-backup'), { when: { at: ['00:00'], days: [1, 2, 3, 4, 5], tz: 'UTC' }, paused: false });
    await setSchedule({ on: false, days: [0, 1, 2, 3, 4, 5, 6] });
    assert.deepEqual(await getJobSettings('site-backup'), { when: { at: ['00:00'], tz: 'UTC' }, paused: true });
  });

  it('closes the site while the archive is made, only when it was open', async () => {
    const seen: any[] = [];
    defineBackupNote('look', async () => {
      seen.push(await inApp(() => getMaintenance(true)));
      return 1;
    });
    try {
      const run = await inApp(() => runSiteBackup({ by: 'test', messages: { en: 'Back soon', zh: '马上回来' } }));
      assert.equal(run.status, 'ok', run.error);
      assert.equal(run.offline, true);
      assert.equal(seen[0].enabled, true);
      assert.equal(seen[0].by, 'backup');
      assert.equal(seen[0].messages.zh, '马上回来');
      assert.ok(seen[0].until > Date.now());
      assert.equal((await inApp(() => getMaintenance(true))).enabled, false);

      // an admin's stays: not closed by the backup
      await inApp(() => setMaintenance({ enabled: true, message: 'mine', by: 'admin', since: Date.now() }));
      assert.equal((await inApp(() => runSiteBackup({ by: 'test' }))).status, 'ok');
      assert.equal(seen[1].by, 'admin');
      const after = await inApp(() => getMaintenance(true));
      assert.equal(after.enabled, true);
      assert.equal(after.message, 'mine');
      await inApp(() => setMaintenance({ enabled: false }));

      // off: open
      assert.equal((await inApp(() => runSiteBackup({ by: 'test', offline: false }))).offline, undefined);
      assert.equal(seen[2].enabled, false);
    } finally {
      defineBackupNote('look', async () => undefined);
    }
  });

  it('makes a backup, keeps the newest, restores tables and folders', async () => {
    const run = await inApp(() => runSiteBackup({ by: 'test' }));
    assert.equal(run.status, 'ok', run.error);
    assert.match(run.name!, /^shop-site-\d{8}-\d{6}-\d{3}\.tar\.gz$/);
    const file = path.join(dataPath, 'backups', run.name!);
    const names = execFileSync('tar', ['-tzf', file], { encoding: 'utf8' }).trim().split('\n');
    assert.deepEqual(names, ['db.json.gz', 'files/media/2026-12/a.jpg', 'files/media/b.txt', 'manifest.json']);
    const manifest = JSON.parse(execFileSync('tar', ['-xzOf', file, 'manifest.json'], { encoding: 'utf8' }));
    assert.equal(manifest.db.type, 'sqlite');
    assert.deepEqual(manifest.notes, { bucket: { keys: 2 } });
    assert.ok(manifest.schema.t_item.ddl.some((s: string) => /CREATE INDEX/.test(s)));

    // three more: two are kept
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => setTimeout(r, 5));
      assert.equal((await inApp(() => runSiteBackup({ by: 'test' }))).status, 'ok');
    }
    const kept = fs.readdirSync(path.join(dataPath, 'backups')).filter((n) => n.endsWith('.tar.gz'));
    assert.equal(kept.length, 2);
    const last = (await listRuns())[0];

    // changes after the backup, then the restore
    await db.execute('DELETE FROM t_item WHERE id > 10');
    await db.execute('UPDATE t_item SET name = ? WHERE id = 1', ['changed']);
    fs.writeFileSync(path.join(dataPath, 'media', 'b.txt'), 'other');
    fs.writeFileSync(path.join(dataPath, 'media', 'new.txt'), 'new');
    await db.execute('DROP TABLE t_item');
    const closed: any[] = [];
    onSiteRestored(async () => void closed.push(await inApp(() => getMaintenance(true))));
    const r = await inApp(() => restoreSiteBackup(last.name!, { by: 'test' }));
    assert.equal(r.status, 'ok', r.error);
    assert.deepEqual((r.report as any).created, ['t_item']);
    const rows = await db.select('SELECT id, name, price FROM t_item ORDER BY id');
    assert.equal(rows.length, 30);
    assert.equal(rows[0].name, 'item 1');
    assert.equal(rows[29].price, 45);
    // the index came back with the table, new rows get new ids
    assert.equal((await db.select("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 't_item_name'")).length, 1);
    await db.execute('INSERT INTO t_item (name) VALUES (?)', ['x']);
    assert.equal((await db.select('SELECT MAX(id) AS m FROM t_item'))[0].m, 31);
    assert.equal(fs.readFileSync(path.join(dataPath, 'media', 'b.txt'), 'utf8'), 'hello');
    assert.equal(fs.existsSync(path.join(dataPath, 'media', 'new.txt')), false);
    assert.equal(fs.readdirSync(dataPath).some((n) => n.includes('before-restore')), false);
    // closed meanwhile (also seen by a hook at its end), open again; an admin's mode stays
    assert.equal(r.offline, true);
    assert.equal(closed[0].enabled, true);
    assert.equal(closed[0].by, 'restore');
    assert.equal((await inApp(() => getMaintenance(true))).enabled, false);
    await inApp(() => setMaintenance({ enabled: true, message: 'mine', by: 'admin', since: Date.now() }));
    assert.equal((await inApp(() => restoreSiteBackup(last.name!, { by: 'test' }))).status, 'ok');
    assert.equal(closed[1].by, 'admin');
    assert.equal((await inApp(() => getMaintenance(true))).message, 'mine');
    assert.equal((await inApp(() => getMaintenance(true))).enabled, true);
    await inApp(() => setMaintenance({ enabled: false }));
    // the schedule and runs were not replaced by those in the backup
    assert.equal((await getSchedule()).keep, 2);
    assert.ok(runs.some((x) => x.kind === 'restore' && x.status === 'ok'));
  });

  it('a damaged backup is refused, nothing changes', async () => {
    const name = (await listRuns()).find((x) => x.kind === 'backup')!.name!;
    const file = path.join(dataPath, 'backups', name);
    const raw = zlib.gunzipSync(fs.readFileSync(file));
    const i = raw.indexOf(Buffer.from('hello'));
    raw[i] = 'j'.charCodeAt(0);
    const bad = name.replace('-site-', '-site-').replace(/\d{3}\.tar\.gz$/, '999.tar.gz');
    fs.writeFileSync(path.join(dataPath, 'backups', bad), zlib.gzipSync(raw));
    await db.execute('UPDATE t_item SET name = ? WHERE id = 2', ['kept']);
    const r = await inApp(() => restoreSiteBackup(bad, { by: 'test' }));
    assert.equal(r.status, 'failed');
    assert.match(r.error!, /damaged: files\/media\/b.txt/);
    assert.equal((await db.select('SELECT name FROM t_item WHERE id = 2'))[0].name, 'kept');
    assert.ok(runs.some((x) => x.kind === 'restore' && x.status === 'failed'));
  });

  it('one at a time, also when another process or server has it; a stopped one is taken over', async () => {
    const both = await Promise.allSettled([inApp(() => runSiteBackup({ by: 'a' })), inApp(() => runSiteBackup({ by: 'b' }))]);
    assert.deepEqual(both.map((x) => x.status).sort(), ['fulfilled', 'rejected']);
    await lupineState.setJson(SITE_LOCK, { token: 'other', until: Date.now() + 60000, kind: 'backup' });
    assert.equal(await siteBackupRunning(), true);
    const name = (await listRuns()).find((x) => x.kind === 'backup' && x.name)!.name!;
    await assert.rejects(inApp(() => restoreSiteBackup(name, { by: 'test' })), /is running/);
    await assert.rejects(inApp(() => runSiteBackup({ by: 'test' })), /is running/);
    await lupineState.setJson(SITE_LOCK, { token: 'other', until: Date.now() - 1, kind: 'backup' });
    await backupState.set('run:20200101-000000-000-dead', JSON.stringify({ id: '20200101-000000-000-dead', kind: 'backup', by: 'x', at: '2020-01-01T00:00:00Z', status: 'running' }));
    assert.equal((await inApp(() => runSiteBackup({ by: 'test' }))).status, 'ok');
    assert.equal(await siteBackupRunning(), false);
    assert.equal((await listRuns()).find((x) => x.id.endsWith('dead'))!.status, 'failed');
  });

  it('a target that fails makes the run partly done', async () => {
    defineBackupTarget({
      name: 'broken',
      put: async () => {
        throw new Error('disk full');
      },
      list: async () => [],
      get: async () => {},
      remove: async () => {},
    });
    const r = await inApp(() => runSiteBackup({ by: 'test', targets: ['local', 'broken'] }));
    assert.equal(r.status, 'partly');
    assert.deepEqual(
      r.targets!.map((x) => [x.target, x.ok, x.error]),
      [
        ['local', true, undefined],
        ['broken', false, 'disk full'],
      ]
    );
    // without local, the file is not kept here
    const before = fs.readdirSync(path.join(dataPath, 'backups')).filter((n) => n.endsWith('.tar.gz')).length;
    const r2 = await inApp(() => runSiteBackup({ by: 'test', targets: ['broken'] }));
    assert.equal(r2.status, 'failed');
    assert.equal(fs.readdirSync(path.join(dataPath, 'backups')).filter((n) => n.endsWith('.tar.gz')).length, before);
  });

  it('S3 target (S3_TEST_ENDPOINT, S3_TEST_KEY_ID, S3_TEST_SECRET)', { skip: !process.env.S3_TEST_ENDPOINT }, async () => {
    const { S3Client } = await import('../lib/s3/index');
    const o = { endpoint: process.env.S3_TEST_ENDPOINT!, bucket: 'lupine-backup-test', accessKeyId: process.env.S3_TEST_KEY_ID!, secretAccessKey: process.env.S3_TEST_SECRET! };
    await new S3Client(o).createBucket();
    const target = s3BackupTarget({ ...o, prefix: 'b-' + Date.now() + '/' });
    defineBackupTarget(target);
    // a file of 40 MB goes in parts
    const big = path.join(dataPath, 'media', 'big.bin');
    const data = Buffer.alloc(40 * 1024 * 1024);
    for (let i = 0; i < data.length; i += 4096) data[i] = i % 251;
    fs.writeFileSync(big, data);
    const dir = tmp();
    fs.copyFileSync(big, path.join(dir, 'x'));
    await target.put('shop-site-20200101-010101-001.tar.gz', path.join(dir, 'x'), data.length);
    fs.rmSync(big);
    await setSchedule({ keep: 1 });
    const r = await inApp(() => runSiteBackup({ by: 'test', targets: ['s3'] }));
    assert.equal(r.status, 'ok', JSON.stringify(r.targets));
    const list = await target.list();
    // keep 1: the big one is older and was removed
    assert.deepEqual(list.map((x) => x.name).sort(), [r.name].sort());
    await target.get(r.name!, path.join(dir, 'y'));
    assert.equal(fs.statSync(path.join(dir, 'y')).size, r.size);
    // getFile in parts
    const s3 = new S3Client({ ...o });
    await s3.putFile('big/x', path.join(dir, 'x'), { partSize: 5 * 1024 * 1024 });
    await s3.getFile('big/x', path.join(dir, 'z'), { partSize: 7 * 1024 * 1024 });
    assert.deepEqual(fs.readFileSync(path.join(dir, 'z')), data);
    await s3.delete('big/x');
    for (const x of list) await target.remove(x.name);
    assert.deepEqual(await target.list(), []);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('WebDAV target (WEBDAV_TEST_URL, WEBDAV_TEST_USER, WEBDAV_TEST_PASSWORD)', { skip: !process.env.WEBDAV_TEST_URL }, async () => {
    const target = webdavBackupTarget({ url: process.env.WEBDAV_TEST_URL, user: process.env.WEBDAV_TEST_USER, password: process.env.WEBDAV_TEST_PASSWORD });
    const dir = tmp();
    fs.writeFileSync(path.join(dir, 'x'), Buffer.alloc(100000, 3));
    await target.put('shop-site-20261221-010101-002.tar.gz', path.join(dir, 'x'), 100000);
    const list = await target.list();
    assert.ok(list.some((x) => x.name === 'shop-site-20261221-010101-002.tar.gz' && x.size === 100000));
    await target.get('shop-site-20261221-010101-002.tar.gz', path.join(dir, 'y'));
    assert.equal(fs.statSync(path.join(dir, 'y')).size, 100000);
    await target.remove('shop-site-20261221-010101-002.tar.gz');
    assert.equal((await target.list()).some((x) => x.name === 'shop-site-20261221-010101-002.tar.gz'), false);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('accounts of cloud drives: connect, refresh, a new refresh token is kept', async () => {
    const prevKey = process.env.DEV_CRYPTO_KEY;
    process.env.DEV_CRYPTO_KEY = 'test-key-of-the-admin-0123456789';
    const seen: string[] = [];
    let n = 0;
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        const q = new URLSearchParams(body);
        if (req.url === '/token') {
          seen.push(`${q.get('grant_type')}:${q.get('code') || q.get('refresh_token')}:${q.get('client_secret')}`);
          if (q.get('grant_type') === 'authorization_code') return res.end(JSON.stringify({ access_token: 'a0', refresh_token: 'r1', expires_in: 3600 }));
          n++;
          return res.end(JSON.stringify({ access_token: 'a' + n, refresh_token: 'r' + (n + 1), expires_in: 3600 }));
        }
        // the API: only the newest access token works
        const ok = req.headers.authorization === 'Bearer a' + n;
        res.statusCode = ok ? 200 : 401;
        res.end(ok ? 'yes' : 'no');
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    const base = `http://127.0.0.1:${(server.address() as any).port}`;
    try {
      const account = oauthAccount({
        name: 'mock',
        label: 'Mock',
        authUrl: base + '/auth',
        tokenUrl: base + '/token',
        scope: 'files',
        authParams: { access_type: 'offline' },
        clientId: () => 'cid',
        clientSecret: () => 'sec',
        env: () => '',
        refreshEnv: 'BACKUP_MOCK_REFRESH_TOKEN',
        idEnv: 'BACKUP_MOCK_CLIENT_ID',
      });
      assert.equal(await account.ready(), 'Not connected: Connect');
      const url = new URL(account.connect.authorizeUrl('https://site/api/admin/site-backup/oauth', 'st'));
      assert.equal(url.searchParams.get('redirect_uri'), 'https://site/api/admin/site-backup/oauth');
      assert.equal(url.searchParams.get('access_type'), 'offline');
      assert.equal(url.searchParams.get('state'), 'st');
      await account.connect.exchange('c1', 'https://site/api/admin/site-backup/oauth');
      assert.equal(await account.ready(), null);
      // kept encrypted
      assert.match(String(await backupState.get('secret:mock')), /r1/);
      assert.doesNotMatch(fs.readFileSync(path.join(dataPath, '.lupine-state', 'backup%3Asecret%3Amock'), 'utf8'), /r1/);
      // a0 is not taken (n = 0 means a0 works) … then a refresh after 401
      n = 5;
      const res = await account.request(base + '/api');
      assert.equal(await res.text(), 'yes');
      assert.deepEqual(seen, ['authorization_code:c1:sec', 'refresh_token:r1:sec']);
      // the new refresh token (r7) is the one used next
      n = 9;
      assert.equal(await (await account.request(base + '/api')).text(), 'yes');
      assert.equal(seen[2], 'refresh_token:r7:sec');
      await account.connect.disconnect();
      assert.equal(await account.ready(), 'Not connected: Connect');
    } finally {
      server.close();
      if (prevKey === undefined) delete process.env.DEV_CRYPTO_KEY;
      else process.env.DEV_CRYPTO_KEY = prevKey;
    }
  });
});
