import { afterEach, beforeEach, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { PassThrough } from 'stream';
import zlib from 'zlib';
import { apiCache } from '../api/api-cache';
import { apiStorage } from '../api/api-shared-storage';
import { asyncLocalStorage } from '../api/async-storage';
import { maintenanceGate } from '../api/maintenance';
import { CryptoUtils } from '../lib/utils/crypto';
import { DbHelper } from '../lib/db/db-helper';
import { SimpleStorage } from '../shared/simple-storage';
import { AdminApi } from './admin-api';
import { clearFailedAttempts } from './admin-api-helper';
import { MASK, parseCsv, toCsv } from './admin-db-rows';
import { adminTokenHelper } from './admin-token-helper';

const ENV = ['DEV_ADMIN_USER', 'DEV_ADMIN_PASS', 'DEV_CRYPTO_KEY', 'DEV_ENABLE_FILES', 'DEV_ENABLE_SHELL', 'DEV_ADMIN_SESSION_INVALID_BEFORE', 'LOG_FOLDER'];

describe('Admin console API', () => {
  let root = '';
  let cookie = '';
  let db: any;
  let store: Record<string, string> = {};
  let appName = '';
  const saved: Record<string, string | undefined> = {};
  const prev: any = {};
  const api = new AdminApi().getRouter();

  beforeEach(async () => {
    ENV.forEach((k) => (saved[k] = process.env[k]));

    const pass = CryptoUtils.hashPasswordLayered('test-pass');
    process.env.DEV_ADMIN_USER = 'devadmin';
    process.env.DEV_ADMIN_PASS = pass;
    process.env.DEV_CRYPTO_KEY = 'a'.repeat(32);
    delete process.env.DEV_ENABLE_FILES;
    delete process.env.DEV_ENABLE_SHELL;
    delete process.env.DEV_ADMIN_SESSION_INVALID_BEFORE;

    // <root>/dist/server_root/{app_web,app_data,app_api}, <root>/dist/log, <root>/.env as on a server
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'lupine-console-')));
    const sr = path.join(root, 'dist/server_root');
    for (const d of ['app_web/assets', 'app_data', 'app_api']) fs.mkdirSync(path.join(sr, d), { recursive: true });
    fs.mkdirSync(path.join(root, 'dist/log'));
    // the folder of the logger, as LOG_FOLDER=./dist/log in the .env of a project
    process.env.LOG_FOLDER = path.join(root, 'dist/log');
    fs.writeFileSync(path.join(root, '.env'), 'TOP_SECRET=value-of-secret\n#!import .env.more\n');
    fs.writeFileSync(path.join(sr, 'app_web/index.html'), '<html></html>');
    fs.writeFileSync(path.join(root, 'dist/log/log-0.log'), 'line 1\nline 2\n');
    fs.writeFileSync(path.join(root, 'outside.txt'), 'keep');

    prev.data = apiCache.get(apiCache.KEYS.APP_DATA);
    prev.db = apiCache.get(apiCache.KEYS.DB);
    appName = 'app' + Math.random().toString(36).slice(2);
    apiCache.set(apiCache.KEYS.APP_DATA, {
      appName: 'app',
      webPath: path.join(sr, 'app_web'),
      dataPath: path.join(sr, 'app_data'),
      apiPath: path.join(sr, 'app_api'),
      hosts: [],
    });
    db = await DbHelper.createInstance({ type: 'sqlite', sqliteConfig: { filename: ':memory:' } } as any);
    apiCache.set(apiCache.KEYS.DB, db);
    store = {};
    apiStorage.setAppSharedStorage({
      get: async (_: string, k: string) => store[k] || '',
      set: (_: string, k: string, v: any) => void (store[k] = String(v)),
      getApi: async (_: string, k: string) => store[k] || '',
      setApi: (_: string, k: string, v: any) => void (v === undefined ? delete store[k] : (store[k] = String(v))),
      getWithPrefix: async (_: string, prefix: string) => Object.fromEntries(Object.keys(store).filter((k) => ('API.' + k).startsWith(prefix)).map((k) => ['API.' + k, store[k]])),
      getWeb: async () => '',
      save: async () => {},
    } as any);
    clearFailedAttempts('127.0.0.9');
    cookie = '';
    const login = await call('POST', '/auth', { u: 'devadmin', p: 'test-pass' });
    assert.equal(login.json.status, 'ok');
  });

  afterEach(() => {
    ENV.forEach((k) => (saved[k] === undefined ? delete process.env[k] : (process.env[k] = saved[k])));
    db.close();
    apiCache.set(apiCache.KEYS.APP_DATA, prev.data);
    apiCache.set(apiCache.KEYS.DB, prev.db);
    fs.rmSync(root, { recursive: true, force: true });
  });

  // one request through the routes of the admin, with the session of the login
  const call = async (method: string, url: string, body?: any, gate = false) => {
    const [pathname, query] = url.split('?');
    const raw = Buffer.isBuffer(body) ? body : Buffer.from(body === undefined ? '' : JSON.stringify(body));
    const req: any = {
      method,
      headers: {},
      socket: { remoteAddress: '127.0.0.9' },
      locals: {
        query: new URLSearchParams(query || ''),
        urlParameters: new SimpleStorage({}),
        body: raw,
        json: () => (Buffer.isBuffer(body) ? undefined : body),
        cookies: () => ({ get: (_n: string, def = '') => cookie || def }),
        setCookie: (n: string, v: string) => n === '_token_dev' && (cookie = v),
      },
    };
    const chunks: Buffer[] = [];
    const headers: Record<string, any> = {};
    const res: any = new PassThrough();
    res.on('data', (c: Buffer) => chunks.push(c));
    const ended = new Promise((resolve) => res.on('end', resolve));
    res.statusCode = 0;
    res.setHeader = (k: string, v: any) => (headers[k.toLowerCase()] = v);
    res.writeHead = (code: number, h: any = {}) => {
      res.statusCode = code;
      Object.entries(h).forEach(([k, v]) => (headers[k.toLowerCase()] = v));
    };
    const store: any = { uuid: url, appName, lang: 'en', hostPath: {}, locals: req.locals, req };
    const done = await asyncLocalStorage.run(store, () =>
      gate ? maintenanceGate(pathname, req, res) : api.handleRequest(pathname, req, res)
    );
    if (!done) return { done, status: 0, text: '', json: null as any, headers };
    await ended;
    const bytes = Buffer.concat(chunks);
    let json: any = null;
    try {
      json = JSON.parse(bytes.toString());
    } catch {}
    return { done, status: res.statusCode, text: bytes.toString(), bytes, json, headers };
  };
  const post = (url: string, body: any = {}) => call('POST', url, body);
  const bad = async (p: Promise<any>, message?: RegExp) => {
    const r = await p;
    assert.equal(r.json?.status, 'error', r.text);
    if (message) assert.match(r.json.message, message);
    return r;
  };

  it('answers nothing without a session of the dev admin', async () => {
    cookie = '';
    for (const url of ['/files/roots', '/files/list', '/logs/files', '/audit/list', '/backup/list', '/maintenance/load', '/server/status', '/server/info', '/server/shell']) {
      const r = await post(url, { root: 'web' });
      assert.equal(r.json.status, 'error', url);
      assert.deepEqual(Object.keys(r.json).sort(), ['message', 'status'], url);
    }
    await bad(post('/db/rows/list', { table: 'x' }));
    await bad(post('/backup/create'));
    await bad(post('/maintenance/save', { enabled: true }));
    assert.equal(store.maintenance, undefined);
    cookie = 'wrong';
    await bad(call('GET', '/files/download?root=log&path=/log-0.log'));
    await bad(call('GET', '/backup/download?name=a.sqlite'));
  });

  it('writes are POST only', async () => {
    for (const url of ['/files/remove', '/files/mkdir', '/backup/create', '/backup/restore', '/maintenance/save', '/db/rows/delete']) {
      const r = await call('GET', url);
      assert.equal(r.status, 404, url);
    }
  });

  it('files: stays inside of the roots', async () => {
    assert.deepEqual((await post('/files/roots')).json.roots.map((r: any) => r.key), ['web', 'data', 'log']);
    await bad(post('/files/list', { root: 'project', path: '/' }), /root/i);
    await bad(post('/files/list', { root: '__proto__', path: '/' }), /root/i);
    const web = path.join(root, 'dist/server_root/app_web');
    fs.symlinkSync(root, path.join(web, 'link'));
    fs.symlinkSync(path.join(root, 'new-by-link.txt'), path.join(web, 'dangling'));
    for (const p of ['/../../../outside.txt', '..', '/assets/../../x', '/link/outside.txt', '/link', 'C:/x', '/a\0b']) {
      await bad(post('/files/text', { root: 'web', path: p }));
      await bad(post('/files/remove', { root: 'web', path: p, recursive: true }));
      await bad(post('/files/rename', { root: 'web', from: '/index.html', to: p }));
      await bad(call('POST', `/files/upload?root=web&chunkNumber=0&totalChunks=1&overwrite=1&path=${encodeURIComponent(p)}`, Buffer.from('x')));
      assert.notEqual((await call('GET', `/files/download?root=web&path=${encodeURIComponent(p)}`)).status, 200);
    }
    await bad(post('/files/new-file', { root: 'web', path: '/dangling' }));
    assert.equal(fs.existsSync(path.join(root, 'new-by-link.txt')), false);
    await bad(post('/files/remove', { root: 'web', path: '/', recursive: true }));
    assert.equal(fs.readFileSync(path.join(root, 'outside.txt'), 'utf8'), 'keep');
    assert.equal(fs.existsSync(path.join(web, 'index.html')), true);
  });

  it('files: secrets are hidden, and with DEV_ENABLE_FILES changed only when confirmed', async () => {
    const web = path.join(root, 'dist/server_root/app_web');
    fs.writeFileSync(path.join(web, '.env.local'), 'A=1');
    fs.writeFileSync(path.join(web, 'site.pem'), 'key');
    const names = async () => (await post('/files/list', { root: 'web', path: '/' })).json.items.map((i: any) => i.name);
    assert.deepEqual((await names()).sort(), ['assets', 'index.html']);
    await bad(post('/files/text', { root: 'web', path: '/.env.local' }), /Not found/);
    await bad(post('/files/new-file', { root: 'web', path: '/.env', sensitive: true }));
    assert.equal((await call('GET', '/files/download?root=web&path=/site.pem')).status, 404);
    const tar = zlib.gunzipSync((await call('GET', '/files/download?root=web&path=/')).bytes!).toString();
    assert.ok(tar.includes('app_web/index.html') && !tar.includes('.env.local') && !tar.includes('site.pem'));

    process.env.DEV_ENABLE_FILES = 'true';
    const r = await post('/files/text', { root: 'project', path: '/.env' });
    assert.match(r.json.content, /TOP_SECRET/);
    const change = { root: 'project', path: '/.env', content: 'B=2', mtime: r.json.mtime };
    assert.equal((await bad(post('/files/save-text', change), /confirm/)).status, 428);
    assert.equal((await post('/files/save-text', { ...change, sensitive: true })).json.status, 'ok');
    assert.equal(fs.readFileSync(path.join(root, '.env'), 'utf8'), 'B=2');
    await bad(post('/files/remove', { root: 'project', path: '/.env' }), /confirm/);
  });

  it('files: list, find, edit, upload, rename, remove', async () => {
    const ok = async (url: string, body: any) => {
      const r = await post(url, body);
      assert.equal(r.json.status, 'ok', r.text);
      return r.json;
    };
    await ok('/files/mkdir', { root: 'web', path: '/sub' });
    await bad(post('/files/mkdir', { root: 'web', path: '/sub' }), /exists/);
    await ok('/files/new-file', { root: 'web', path: '/sub/a.txt' });
    await bad(post('/files/new-file', { root: 'web', path: '/sub/a.txt' }), /exists/);
    const opened = await ok('/files/text', { root: 'web', path: '/sub/a.txt' });
    await ok('/files/save-text', { root: 'web', path: '/sub/a.txt', content: 'one', mtime: opened.mtime });
    await bad(post('/files/save-text', { root: 'web', path: '/sub/a.txt', content: 'two', mtime: 1 }), /changed/);
    await ok('/files/save-text', { root: 'web', path: '/sub/a.txt', content: 'two', mtime: 1, force: true });
    assert.equal((await ok('/files/list', { root: 'web', path: '/', q: 'A.T' })).items[0].path, '/sub/a.txt');

    // chunks: the second one needs the key of the first
    const url = (i: number, key = '') => `/files/upload?root=web&path=/sub/b.bin&chunkNumber=${i}&totalChunks=2&key=${encodeURIComponent(key)}`;
    const first = await call('POST', url(0), Buffer.from('aaaa'));
    assert.equal(first.json.status, 'ok');
    assert.equal((await bad(call('POST', url(1), Buffer.from('bb')))).status, 403);
    assert.equal((await call('POST', url(1, first.json.key), Buffer.from('bb'))).json.status, 'ok');
    assert.equal((await call('GET', '/files/download?root=web&path=/sub/b.bin')).text, 'aaaabb');
    await bad(call('POST', url(0), Buffer.from('cc')), /exists/);
    await bad(post('/files/text', { root: 'web', path: '/sub/b.bin2' }), /Not found/);
    fs.writeFileSync(path.join(root, 'dist/server_root/app_web/sub/c.bin'), Buffer.from([0, 1, 2]));
    await bad(post('/files/text', { root: 'web', path: '/sub/c.bin' }), /text file/);

    const svg = Buffer.from('<svg onload="alert(1)"><script>evil()</script><circle r="3"/></svg>');
    assert.equal((await call('POST', '/files/upload?root=web&path=/x.svg&chunkNumber=0&totalChunks=1', svg)).json.status, 'ok');
    const clean = await call('GET', '/files/download?root=web&path=/x.svg&inline=1');
    assert.ok(!/script|onload/.test(clean.text) && clean.text.includes('<circle r="3"/>'));
    assert.match(clean.headers['content-security-policy'], /sandbox/);
    // pages are never shown, only downloaded
    assert.match((await call('GET', '/files/download?root=web&path=/index.html&inline=1')).headers['content-disposition'], /^attachment/);

    await bad(post('/files/rename', { root: 'web', from: '/sub/a.txt', to: '/sub/b.bin' }), /exists/);
    await bad(post('/files/rename', { root: 'web', from: '/sub', to: '/sub/in' }), /itself/);
    await ok('/files/rename', { root: 'web', from: '/sub/a.txt', to: '/assets/a2.txt' });
    await bad(post('/files/remove', { root: 'web', path: '/sub' }), /empty/);
    await ok('/files/remove', { root: 'web', path: '/sub', recursive: true });
    assert.equal(fs.existsSync(path.join(root, 'dist/server_root/app_web/sub')), false);
  });

  it('logs: lists and downloads the files of the log folder only', async () => {
    assert.deepEqual((await post('/logs/files')).json.files.map((f: any) => f.name), ['log-0.log']);
    const r = await call('GET', '/logs/download?name=log-0.log');
    assert.equal(r.text, 'line 1\nline 2\n');
    assert.equal(r.headers['cache-control'], 'no-store');
    for (const name of ['../../.env', '..%2f..%2foutside.txt', '', '.']) {
      assert.notEqual((await call('GET', '/logs/download?name=' + encodeURIComponent(name))).status, 200, name);
    }
  });

  it('audit: who did what, without secrets; search and clean-up', async () => {
    await call('POST', '/auth', { u: 'devadmin', p: 'wrong-password-1' });
    await post('/tokens/add', { token: 'lpt_' + 'x'.repeat(36), description: 'for tests', days: 1 });
    await post('/db/run-sql', { sql: 'CREATE TABLE t (id INTEGER PRIMARY KEY)' });
    const rows = (await post('/audit/list')).json.rows;
    assert.deepEqual(rows.map((r: any) => r.action), ['db.sql', 'token.add', 'login.failed', 'login']);
    assert.equal(rows[0].who, 'devadmin');
    const file = path.join(root, 'dist/server_root/app_data/admin-audit.log');
    const text = fs.readFileSync(file, 'utf8');
    assert.ok(!text.includes('wrong-password-1') && !text.includes('xxxx') && !text.includes('test-pass'));
    assert.equal((await call('GET', '/audit/list?q=TOKEN')).json.total, 1);
    assert.equal((await call('GET', '/audit/list?limit=2&offset=3')).json.rows.length, 1);
    fs.writeFileSync(file, JSON.stringify({ at: '2020-01-01T00:00:00.000Z', action: 'old' }) + '\nbroken\n' + text);
    assert.equal((await post('/maintenance/cleanup', { what: 'audit', days: 30 })).json.removed, 1);
    assert.equal((await call('GET', '/audit/list?q=login')).json.total, 2);
  });

  it('tokens: expired ones are refused and can be cleaned up', async () => {
    const token = 'lpt_' + 'y'.repeat(36);
    await post('/tokens/add', { token, description: 'a', days: 1 });
    await post('/tokens/add', { token: token + '2', description: 'never expires' });
    const list = (await post('/tokens/list')).json.result;
    assert.equal(list.length, 2);
    assert.equal(list[0].token, undefined);
    assert.equal(list[0].createdBy, 'devadmin');
    const valid = (t: string) => asyncLocalStorage.run({ appName } as any, () => adminTokenHelper.validateToken(t));
    assert.equal(await valid(token), true);
    const key = Object.keys(store).find((k) => k.startsWith('access-token:') && JSON.parse(store[k]).description === 'a')!;
    store[key] = JSON.stringify({ ...JSON.parse(store[key]), expires: Date.now() - 1 });
    assert.equal(await valid(token), false);
    assert.equal(await valid(token + '2'), true);
    assert.equal((await post('/maintenance/cleanup', { what: 'tokens' })).json.removed, 1);
    assert.equal((await post('/tokens/list')).json.result.length, 1);
  });

  it('maintenance: visitors get 503, admins and allowed addresses pass', async () => {
    const gate = (url: string) => call('GET', url, undefined, true);
    assert.equal((await gate('/')).done, false);
    await post('/maintenance/save', { enabled: true, message: 'Back <b>soon</b>', allowIps: [] });
    // the dev admin is signed in
    assert.equal((await gate('/')).done, false);
    cookie = '';
    const page = await gate('/news/1');
    assert.equal(page.status, 503);
    assert.ok(page.text.includes('Back &lt;b&gt;soon'));
    assert.equal(page.headers['retry-after'], '600');
    const json = await gate('/api/things');
    assert.equal(json.status, 503);
    assert.equal(json.json.maintenance, true);
    for (const url of ['/admin_dev', '/admin_dev/login', '/admin/', '/api/admin/auth', '/assets/app.js', '/favicon.ico']) {
      assert.equal((await gate(url)).done, false, url);
    }
    assert.equal((await gate('/administration')).done, true);
    const mode = JSON.parse(store.maintenance);
    assert.ok(mode.since > 0);
    await call('POST', '/auth', { u: 'devadmin', p: 'test-pass' });
    await post('/maintenance/save', { enabled: true, message: '', allowIps: ['127.0.0.9'] });
    assert.equal(JSON.parse(store.maintenance).since, mode.since);
    cookie = '';
    assert.equal((await gate('/')).done, false);
  });

  it('rows: browse, filter, sort, insert, update, delete; names and values are never SQL', async () => {
    await db.execute('CREATE TABLE people (id INTEGER PRIMARY KEY, name TEXT, password TEXT, photo BLOB)');
    for (let i = 1; i <= 5; i++) await db.execute('INSERT INTO people VALUES (?, ?, ?, ?)', [i, 'n' + i, 'hash' + i, Buffer.from([i])]);
    const list = async (o: any = {}) => (await post('/db/rows/list', { table: 'people', ...o })).json;
    const all = await list();
    assert.equal(all.total, 5);
    assert.deepEqual(all.rows[0], { values: { id: 1, name: 'n1', password: MASK, photo: { $base64: 'AQ==' } }, key: { id: 1 } });
    assert.deepEqual((await list({ order: '-id', limit: 2, offset: 1 })).rows.map((r: any) => r.values.id), [4, 3]);
    assert.equal((await list({ col: 'name', op: 'LIKE', val: '%3' })).total, 1);
    assert.equal((await list({ col: 'name', op: '=', val: "' OR 1=1 --" })).total, 0);
    await bad(post('/db/rows/list', { table: 'people; DROP TABLE people' }), /table/);
    await bad(post('/db/rows/list', { table: 'people', col: 'id = 1 OR 1', op: '=' }), /column/);
    await bad(post('/db/rows/list', { table: 'people', col: 'id', op: '= 1 OR 1 =' }), /operator/);
    await bad(post('/db/rows/list', { table: 'people', order: 'id; DROP TABLE people' }), /column/);

    assert.equal((await post('/db/rows/insert', { table: 'people', values: { name: 'new' } })).json.status, 'ok');
    await bad(post('/db/rows/insert', { table: 'people', values: { 'name) VALUES (1); --': 'x' } }), /column/);
    await bad(post('/db/rows/insert', { table: 'people', values: { id: 1 } }), /UNIQUE/);
    assert.equal((await post('/db/rows/update', { table: 'people', key: { id: 6 }, set: { name: "o'x", photo: { $base64: 'AgM=' } } })).json.status, 'ok');
    assert.deepEqual((await db.select('SELECT name, photo FROM people WHERE id = 6'))[0], { name: "o'x", photo: Buffer.from([2, 3]) });
    await bad(post('/db/rows/update', { table: 'people', key: { id: 6 }, set: { password: MASK } }), /saved/);
    await bad(post('/db/rows/update', { table: 'people', key: { id: 99 }, set: { name: 'x' } }), /not exist/);
    await bad(post('/db/rows/update', { table: 'people', key: {}, set: { name: 'x' } }), /key/);
    // all or none
    await bad(post('/db/rows/delete', { table: 'people', keys: [{ id: 1 }, { id: 99 }] }), /not exist/);
    assert.equal((await list()).total, 6);
    assert.equal((await post('/db/rows/delete', { table: 'people', keys: [{ id: 1 }, { id: 2 }] })).json.deleted, 2);

    // no primary key: by rowid; a secret as key: read-only
    await db.execute('CREATE TABLE plain (a TEXT)');
    await db.execute("INSERT INTO plain VALUES ('x')");
    const plain = (await post('/db/rows/list', { table: 'plain' })).json;
    assert.deepEqual(plain.rows[0], { values: { a: 'x' }, key: { rowid: 1 } });
    await post('/db/rows/update', { table: 'plain', key: { rowid: 1 }, set: { a: 'y' } });
    assert.equal((await db.select('SELECT a FROM plain'))[0].a, 'y');
    await db.execute('CREATE TABLE sessions (token TEXT PRIMARY KEY, u TEXT)');
    await db.execute("INSERT INTO sessions VALUES ('top-secret', 'me')");
    const sessions = await post('/db/rows/list', { table: 'sessions' });
    assert.equal(sessions.json.editable, false);
    assert.ok(!sessions.text.includes('top-secret'));
  });

  it('rows: export and import', async () => {
    await db.execute('CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT, token TEXT)');
    await db.execute("INSERT INTO t VALUES (1, 'a,\"b\"', 's3cret'), (2, NULL, '')");
    const csv = await call('GET', '/db/rows/export?table=t&format=csv');
    assert.equal(csv.text, `\ufeffid,name,token\r\n1,"a,""b""",${MASK}\r\n2,,""\r\n`);
    assert.match((await call('GET', '/db/rows/export?table=t&format=json&secrets=1')).text, /s3cret/);
    await bad(call('GET', '/db/rows/export?table=nope'));
    assert.deepEqual(parseCsv(toCsv(['x', 'y'], [{ x: 'a\nb', y: null }, { x: '', y: ' "' }])), [['x', 'y'], ['a\nb', null], ['', ' "']]);

    await bad(post('/db/rows/import', { table: 't', text: csv.text }), /can't be saved/);
    await bad(post('/db/rows/import', { table: 't', text: 'id,name\n3,x\n1,y\n' }), /Row 2.*Nothing/);
    assert.equal((await db.select('SELECT COUNT(*) AS n FROM t'))[0].n, 2);
    const r = await post('/db/rows/import', { table: 't', text: 'id,name\r\n3,"x\r\ny"\r\n1,z\r\n', overwrite: true });
    assert.deepEqual([r.json.rows, r.json.updated], [2, 1]);
    assert.deepEqual(await db.select('SELECT * FROM t WHERE id IN (1, 3)'), [
      { id: 1, name: 'z', token: 's3cret' },
      { id: 3, name: 'x\r\ny', token: null },
    ]);
    assert.equal((await post('/db/rows/import', { table: 't', text: '[{"id": 9, "name": "j"}]' })).json.rows, 1);
  });

  it('backups: dump and restore, SQLite copy, upload; wiping needs a fresh one', async () => {
    await db.execute('CREATE TABLE a (id INTEGER PRIMARY KEY, name TEXT, data BLOB)');
    await db.execute('CREATE TABLE b (id INTEGER PRIMARY KEY)');
    await db.execute('INSERT INTO a VALUES (?, ?, ?)', [1, 'ä\n"', Buffer.from([0, 255])]);
    await db.execute('INSERT INTO b VALUES (7)');
    const made = (await post('/backup/create', { format: 'json' })).json;
    assert.deepEqual([made.tables, made.rows], [2, 2]);
    const dir = path.join(root, 'dist/server_root/app_data/backups');
    assert.equal(fs.statSync(path.join(dir, made.name)).mode & 0o077, 0);
    await db.execute('DELETE FROM a');
    await db.execute('INSERT INTO b VALUES (8)');
    await db.execute('ALTER TABLE a ADD COLUMN more TEXT');
    assert.deepEqual((await post('/backup/tables', { name: made.name })).json.tables, [
      { name: 'a', rows: 1, current: 0 },
      { name: 'b', rows: 1, current: 2 },
    ]);
    await bad(post('/backup/restore', { name: made.name, tables: ['a'] }), /REPLACE/);
    await bad(post('/backup/restore', { name: made.name, tables: ['a', 'nope'], confirm: 'REPLACE' }), /nope/);
    await bad(post('/backup/restore', { name: made.name, tables: ['constructor'], confirm: 'REPLACE' }), /constructor/);
    assert.equal((await post('/backup/restore', { name: made.name, tables: ['a'], confirm: 'REPLACE' })).json.status, 'ok');
    assert.deepEqual(await db.select('SELECT * FROM a'), [{ id: 1, name: 'ä\n"', data: Buffer.from([0, 255]), more: null }]);
    assert.equal((await db.select('SELECT COUNT(*) AS n FROM b'))[0].n, 2);

    // a dump that fails half way changes nothing
    const dump = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, made.name))).toString());
    dump.tables.b.rows = [[1], [1]];
    const bytes = zlib.gzipSync(JSON.stringify(dump));
    assert.equal((await call('POST', '/backup/upload?name=mine.json.gz&chunkNumber=0&totalChunks=1', bytes)).json.status, 'ok');
    await bad(post('/backup/restore', { name: 'mine.json.gz', tables: ['a', 'b'], confirm: 'REPLACE' }), /Nothing was changed/);
    assert.equal((await db.select('SELECT COUNT(*) AS n FROM b'))[0].n, 2);
    await bad(call('POST', '/backup/upload?name=mine.json.gz&chunkNumber=0&totalChunks=1', bytes), /exists/);

    const copy = (await post('/backup/create', { format: 'sqlite' })).json;
    assert.equal((await call('GET', '/backup/download?name=' + copy.name)).text.slice(0, 15), 'SQLite format 3');
    await bad(post('/backup/restore', { name: copy.name, tables: ['a'], confirm: 'REPLACE' }));
    for (const name of ['../../.env', '..', 'a/b.json.gz', '.x.json.gz', 'a.txt', '', 'a..json.gz']) {
      await bad(post('/backup/remove', { name }));
      assert.notEqual((await call('GET', '/backup/download?name=' + encodeURIComponent(name))).status, 200);
      await bad(call('POST', `/backup/upload?name=${encodeURIComponent(name)}&chunkNumber=0&totalChunks=1`, bytes));
    }

    // emptying and dropping everything: the typed word and a backup of the last 30 minutes
    await bad(post('/db/tables/truncate'), /TRUNCATE/);
    await bad(post('/db/tables/truncate', { confirm: 'TRUNCATE' }), /backup/);
    fs.utimesSync(path.join(dir, made.name), 1, 1);
    await bad(post('/db/tables/drop', { confirm: 'DROP', backup: made.name }), /new backup/);
    assert.equal((await db.getAllTableNames()).length, 2);
    assert.equal((await post('/db/tables/truncate', { confirm: 'TRUNCATE', backup: copy.name })).json.status, 'ok');
    assert.equal((await db.select('SELECT COUNT(*) AS n FROM a'))[0].n, 0);
    assert.equal((await post('/db/tables/drop', { confirm: 'DROP', backup: copy.name })).json.status, 'ok');
    assert.equal((await db.getAllTableNames()).length, 0);

    // only the newest ten of the automatic ones stay, uploaded ones always
    for (let i = 0; i < 12; i++) {
      await post('/backup/create', { format: 'json' });
      await new Promise((r) => setTimeout(r, 3));
    }
    const rows = (await post('/backup/list')).json.rows.map((r: any) => r.name);
    assert.equal(rows.length, 11);
    assert.ok(rows.includes('mine.json.gz'));
    assert.equal((await post('/backup/remove', { name: 'mine.json.gz' })).json.status, 'ok');
  });

  it('server: numbers, apps and the names of the settings, no values', async () => {
    const status = (await post('/server/status')).json;
    assert.equal(status.db, 'sqlite');
    assert.ok(status.memory.rss > 0 && status.disk.total > 0);
    const info = await post('/server/info');
    assert.deepEqual(info.json.env, [{ file: '.env', keys: ['TOP_SECRET'], imports: ['.env.more'] }]);
    assert.ok(!info.text.includes('value-of-secret'));
    assert.equal(info.json.apps[0].name, 'app');
    assert.equal((await post('/server/shell')).json.enabled, false);
    assert.equal((await post('/server/shell')).json.cwd, undefined);
  });
});
