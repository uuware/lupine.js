// The storages of the admin: kept encrypted, their keys never in an answer; backups to several of them (a WebDAV server
// and a mail server here), one that is gone; used ones are not deleted.
import { after, before, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import http from 'http';
import net from 'net';
import * as os from 'os';
import * as path from 'path';
import { apiCache } from '../api/api-cache';
import { apiStorage } from '../api/api-shared-storage';
import { asyncLocalStorage } from '../api/async-storage';
import { appStorage } from '../server/app-shared-storage';
import { AdminCloudStorage } from './admin-cloud-storage';
import { CloudStorage, defineStorageUse, deleteStorage, getStorage, listStorages, s3OptionsOf, saveStorage, storageTarget } from './cloud-storage';
import { backupTargets, getSchedule, runSiteBackup, setMaintenanceSettle, setSchedule, targetSecret } from './site-backup';

/** a WebDAV folder in memory (a password: app-pass) */
const fakeDav = async () => {
  const files = new Map<string, Buffer>();
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const name = decodeURIComponent((req.url || '').split('/').pop() || '');
      if (req.headers.authorization !== 'Basic ' + Buffer.from('me:app-pass').toString('base64')) res.statusCode = 401;
      else if (req.method === 'PUT') files.set(name, Buffer.concat(chunks));
      else if (req.method === 'DELETE') files.delete(name);
      else if (req.method === 'PROPFIND') {
        res.statusCode = 207;
        return res.end(`<d:multistatus xmlns:d="DAV:">${[...files].map(([n, b]) => `<d:response><d:href>/dav/${encodeURIComponent(n)}</d:href><d:getcontentlength>${b.length}</d:getcontentlength></d:response>`).join('')}</d:multistatus>`);
      }
      res.end();
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  return { files, url: `http://127.0.0.1:${(server.address() as net.AddressInfo).port}/dav/`, close: () => server.close() };
};
/** a mail server that takes everything */
const fakeSmtp = async () => {
  const mails: string[] = [];
  const server = net.createServer((s) => {
    let buf = '';
    let data = false;
    s.write('220 x\r\n');
    s.on('error', () => {});
    s.on('data', (d) => {
      buf += d.toString('latin1');
      for (;;) {
        if (data) {
          const end = buf.indexOf('\r\n.\r\n');
          if (end < 0) return;
          mails.push(buf.slice(0, end));
          buf = buf.slice(end + 5);
          data = false;
          s.write('250 ok\r\n');
          continue;
        }
        const i = buf.indexOf('\r\n');
        if (i < 0) return;
        const line = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (line === 'DATA') {
          data = true;
          s.write('354 go\r\n');
        } else if (line === 'QUIT') s.end('221 bye\r\n');
        else s.write('250 ok\r\n');
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  return { mails, port: (server.address() as net.AddressInfo).port, close: () => server.close() };
};

describe('cloud storage', () => {
  const prev = { app: apiCache.get(apiCache.KEYS.APP_DATA), db: apiCache.get(apiCache.KEYS.DB), key: process.env.CRYPTO_KEY };
  let dir = '';
  const config = () => fs.readFileSync(path.join(dir, 'config.json'), 'utf8');
  /** a route of the admin, as the dev admin */
  const ask = async (route: 'state' | 'save' | 'remove' | 'use', body: object = {}) => {
    let out = '';
    const headers: any = { host: 'site.example.com' };
    const req: any = { headers, socket: { remoteAddress: '127.0.0.1' }, method: 'POST', locals: { json: () => body, query: new URLSearchParams(), url: '/', urlWithoutQuery: '/' } };
    const res: any = { headersSent: false, setHeader() {}, getHeader() {}, writeHead() {}, write: (s: any) => (out += s), end: (s: any) => void (out += s ?? '') };
    await asyncLocalStorage.run({ uuid: 'u', appName: 'shop', lang: 'en', hostPath: {} as any, locals: req.locals, req }, () => (new AdminCloudStorage() as any)[route](req, res));
    return { text: out, json: JSON.parse(out) };
  };

  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-'));
    apiCache.set(apiCache.KEYS.DB, undefined as any);
    apiCache.set(apiCache.KEYS.APP_DATA, { appName: 'shop', dataPath: dir } as any);
    process.env.CRYPTO_KEY = 'a-key-of-the-test';
    fs.writeFileSync(path.join(dir, 'config.json'), '{"WEB.title":"T"}');
    await appStorage.load('shop', dir);
    apiStorage.setAppSharedStorage(appStorage);
    setMaintenanceSettle(0);
  });
  after(() => {
    apiStorage.setAppSharedStorage(undefined as any);
    apiCache.set(apiCache.KEYS.APP_DATA, prev.app);
    apiCache.set(apiCache.KEYS.DB, prev.db);
    if (prev.key === undefined) delete process.env.CRYPTO_KEY;
    else process.env.CRYPTO_KEY = prev.key;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('is kept encrypted; the keys are never in an answer; an empty secret stays', async () => {
    await assert.rejects(saveStorage({ kind: 'ftp', options: {} }), /Unknown kind/);
    await assert.rejects(saveStorage({ kind: 's3', options: { endpoint: 'https://s3.example.com', bucket: 'b', accessKeyId: 'AK' } }), /Secret access key is needed/);
    await assert.rejects(saveStorage({ kind: 'webdav', options: { url: 'file:///etc' } }), /https:/);
    await assert.rejects(saveStorage({ kind: 'email', options: { host: 'smtp.example.com', user: 'me@example.com', to: 'a@example.com, nobody' } }), /To:/);
    const { json } = await ask('save', { kind: 's3', label: 'Bucket A', options: { endpoint: 'https://s3.example.com', bucket: 'b', accessKeyId: 'AK', secretAccessKey: 'very-secret', prefix: '/site1', other: 'x' } });
    const s = (await getStorage(json.id))!;
    assert.match(s.id, /^s3-[0-9a-f]{6}$/);
    assert.equal('other' in s.options, false);
    assert.doesNotMatch(config(), /very-secret|Bucket A/);
    const { text, json: state } = await ask('state');
    assert.doesNotMatch(text, /very-secret/);
    assert.deepEqual([state.storages[0].options.accessKeyId, state.storages[0].secrets, state.storages[0].missing], ['AK', ['secretAccessKey'], null]);
    assert.equal(state.redirectUri, 'http://site.example.com/api/admin/site-backup/oauth');
    // also where all settings are shown (the page Config): encrypted
    assert.doesNotMatch(JSON.stringify(await appStorage.getWithPrefix('shop', '')), /very-secret/);
    await ask('save', { id: s.id, label: 'Bucket B', options: { ...state.storages[0].options, secretAccessKey: '' } });
    const now = (await getStorage(s.id))!;
    assert.deepEqual([now.label, now.options.secretAccessKey], ['Bucket B', 'very-secret']);
    assert.equal(s3OptionsOf(now).prefix, 'site1/');
    // read again after a restart
    await appStorage.load('shop', dir);
    assert.equal((await listStorages()).length, 1);
    await deleteStorage(s.id);
    assert.equal((await listStorages()).length, 0);
  });

  it('nothing of the .env goes to a storage of the admin; another app of a drive is connected again', async () => {
    process.env.BACKUP_DROPBOX_REFRESH_TOKEN = 'of-the-env';
    process.env.BACKUP_WEBDAV_PASSWORD = 'of-the-env';
    try {
      const d = await saveStorage({ kind: 'dropbox', options: { appKey: 'k1', appSecret: 's1' } });
      assert.equal(await storageTarget(d).ready!(), 'Not connected: Connect');
      await targetSecret.set(d.id, { refreshToken: 'r' });
      assert.equal(await storageTarget(d).ready!(), null);
      assert.match(storageTarget(d).connect!.authorizeUrl('https://x/', 'st'), /client_id=k1/);
      await saveStorage({ id: d.id, label: 'Box', options: { appKey: 'k1' } });
      assert.ok(await targetSecret.get(d.id));
      const other = await saveStorage({ id: d.id, options: { appKey: 'k2' } });
      assert.equal(await targetSecret.get(d.id), null);
      assert.equal(storageTarget(other).label, 'Box');
      await deleteStorage(d.id);
    } finally {
      delete process.env.BACKUP_DROPBOX_REFRESH_TOKEN;
      delete process.env.BACKUP_WEBDAV_PASSWORD;
    }
  });

  it('backups go to the storages that are ticked, also by mail', async () => {
    const dav = await fakeDav();
    const smtp = await fakeSmtp();
    try {
      const cloud = await saveStorage({ kind: 'webdav', label: 'My cloud', options: { url: dav.url, user: 'me', password: 'app-pass' } });
      const wrong = await saveStorage({ kind: 'webdav', label: 'Wrong', options: { url: dav.url, user: 'me', password: 'no' } });
      const mail = await saveStorage({ kind: 'email', label: 'Office', options: { host: '127.0.0.1', port: String(smtp.port), from: 'site@example.com', to: 'office@example.com' } });
      assert.deepEqual((await backupTargets()).map((t) => t.label).sort(), ['My cloud', 'Office', 'The data folder (backups)', 'Wrong']);
      await assert.rejects(setSchedule({ targets: ['webdav-000000'] }), /Unknown targets: webdav-000000 \(there are: local/);
      await setSchedule({ targets: [cloud.id, mail.id], keep: 1, offline: false });

      const run = await runSiteBackup({ by: 'test' });
      assert.deepEqual([run.status, run.targets!.map((t) => [t.label, t.ok])], ['ok', [['My cloud', true], ['Office', true]]]);
      assert.deepEqual([...dav.files.keys()], [run.name]);
      const m = smtp.mails[0];
      assert.match(m, new RegExp(`Content-Disposition: attachment; filename="${run.name}"`));
      const body = m.slice(m.indexOf('\r\n\r\n', m.indexOf('Content-Type: application/gzip')) + 4).split('\r\n--')[0];
      assert.deepEqual(Buffer.from(body, 'base64'), dav.files.get(run.name!));
      // not kept on the server when "local" isn't ticked
      assert.equal(fs.existsSync(path.join(dir, 'backups', run.name!)), false);

      // chosen for one backup; one that fails doesn't stop the others; the newest <keep> stay
      const two = await runSiteBackup({ by: 'test', targets: [wrong.id, cloud.id] });
      assert.deepEqual([two.status, two.targets!.map((t) => t.ok)], ['partly', [false, true]]);
      assert.deepEqual([...dav.files.keys()], [two.name]);

      // in use: not deleted by the admin page
      await assert.rejects(ask('remove', { id: cloud.id }), /in use: Backups/);
      await ask('remove', { id: wrong.id });
      // one of the schedule that is gone: the others still get theirs
      await deleteStorage(mail.id);
      assert.deepEqual((await getSchedule()).targets, [cloud.id, mail.id]);
      const three = await runSiteBackup({ by: 'schedule' });
      assert.deepEqual([three.status, three.targets!.map((t) => [t.target, t.ok])], ['partly', [[mail.id, false], [cloud.id, true]]]);
      await assert.rejects(runSiteBackup({ by: 'test', targets: [mail.id] }), /Unknown targets/);

      // a mail server takes so much
      const small = await saveStorage({ kind: 'email', options: { host: '127.0.0.1', port: String(smtp.port), from: 'site@example.com', to: 'office@example.com', maxMb: '1' } });
      const file = path.join(dir, 'large');
      fs.writeFileSync(file, Buffer.alloc(1024 * 1024 + 1));
      await assert.rejects(storageTarget(small).put('large', file, 1024 * 1024 + 1), /more than the 1 MB/);
      await setSchedule({ targets: ['local'] });
    } finally {
      dav.close();
      smtp.close();
    }
  });

  it('what uses a storage chooses one of its kinds', async () => {
    let id = '';
    defineStorageUse({ name: 'files', label: 'Files', none: 'The data folder', kinds: ['s3'], get: async () => ({ id }), set: async (v) => void (id = v) });
    const all = await listStorages();
    const dav = all.find((s: CloudStorage) => s.kind === 'webdav')!;
    const s3 = await saveStorage({ kind: 's3', label: 'Media', options: { endpoint: 'https://s3.example.com', bucket: 'b', accessKeyId: 'AK', secretAccessKey: 'x' } });
    await assert.rejects(ask('use', { use: 'files', id: dav.id }), /can't be used/);
    await ask('use', { use: 'files', id: s3.id });
    const { json } = await ask('state');
    assert.deepEqual(json.uses.map((u: any) => [u.name, u.id]), [['files', s3.id]]);
    assert.deepEqual(json.storages.find((s: any) => s.id === s3.id).usedBy, ['Files']);
    await assert.rejects(ask('remove', { id: s3.id }), /in use: Files/);
    await ask('use', { use: 'files', id: '' });
    await ask('remove', { id: s3.id });
  });
});
