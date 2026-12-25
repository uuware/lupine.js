// Limits and checks of the server: packs that would fill the memory, names of files in an export, a CSV in parts, menus
// with an access, a full day of bookings, mails to addresses of visitors, a rule of create before the hooks, plugins and
// other sites, a check for people, a nonce for one sign-in, uploads that no record has, what RevenueCat says now.
import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { ApiRouter, apiCache, asyncLocalStorage } from 'lupine.api';
import type { CollectionDef } from '../shared/collections';
import type { FlowDef } from '../shared/flows';
import { newDoc, PageDoc } from '../shared/model';
import { makePack, readPack } from '../static/pack.mjs';
import { fileOf, isSafeName } from '../static/site-files.mjs';
import { makeZip } from '../designer/zip';
import { appPackReport, appPackUpdate, flushAppPackSeen, putAppPack, setAppPackKeep, setAppPackMin } from './app-packs';
import { createRecord, onRecord, saveCollection, updateRecord, Who } from './collections';
import { exportCsv } from './csv';
import './flow-actions';
import { runFlow, warningsOf } from './flows';
import { setSiteMail } from './mail';
import { loginWith, newNonce } from './member-login';
import { createMember, memberById, MemberError } from './members';
import { menuAlone } from './menus';
import { putMedia, readMedia } from './media';
import { localMediaStore } from './media-store';
import { stripeAmount } from './pay-stripe';
import { clearPlugins, definePlugin, pluginRoutes } from './plugins';
import { rolesNow } from './revenuecat';
import { slotsData } from './slots';
import { createPage, changeSetting, getSetting, publishPage, setSetting } from './store';
import { cleanUploads } from './upload-clean';
import { uploadToField } from './uploads';
import { testDb } from './test-db';
import { CmsApi, defineHumanCheck } from './index';

const ed: Who = { user: { id: 'ed' }, editor: true };
const nobody: Who = { user: null };
const setUp = async (t: any, prefix: string) => {
  const db = await testDb(prefix);
  apiCache.set(apiCache.KEYS.DB, db);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
  });
  return db;
};
const deflate = (b: Uint8Array) => new Uint8Array(zlib.deflateRawSync(b));
const inflate = (b: Uint8Array, length: number) => new Uint8Array(zlib.inflateRawSync(b, { maxOutputLength: Math.max(1, length) }));

test('a pack is never unpacked to more than it says, nor to any size', () => {
  const good = makePack('demo', [['boot', '{}'], ['d/a', 'a'.repeat(5000)]], deflate);
  assert.equal(readPack(good, inflate).text('d/a')!.length, 5000);
  // an entry that says 10 bytes and holds 200 MB
  const bomb = makePack('demo', [['boot', new Uint8Array(10)]], () => deflate(new Uint8Array(200 * 1024 * 1024)));
  const before = process.memoryUsage().rss;
  assert.throws(() => readPack(bomb, inflate).read('boot'), /broken pack/);
  assert.ok(process.memoryUsage().rss - before < 100 * 1024 * 1024);
});

test('a name in an export stays in its folder', () => {
  assert.equal(fileOf('/x/%2e%2e/%2e%2e/a.txt'), '');
  assert.equal(fileOf('/a%5C..%5Cb.txt'), '');
  assert.equal(fileOf('/docs/%E4%B8%AD.png?v=1'), 'docs/中.png');
  assert.ok(isSafeName('a/b.c') && !isSafeName('C:/x') && !isSafeName('/x'));
  assert.throws(() => makeZip(new Map([['../evil', new Uint8Array(1)]])), /Not a name/);
});

test('the settings of the site changed by two at once: nothing is lost', async (t) => {
  await setUp(t, 'cs_');
  await setSetting('n', 0);
  await Promise.all(Array.from({ length: 8 }, () => changeSetting<number>('n', async (n) => (await new Promise((r) => setTimeout(r, 1)), (n || 0) + 1))));
  assert.equal(await getSetting('n'), 8);
});

test('the devices of the packs: a row each, those of before are moved; two changes at once', async (t) => {
  const db = await setUp(t, 'dv_');
  await setSetting('app-packs:demo', { app: 'demo', versions: [{ version: 1, sha256: 'x', size: 1, made: '', at: '', by: 'me' }], seen: { 'device-old1': { v: 1, at: Date.now() } } });
  await Promise.all([setAppPackMin('demo', 1), setAppPackKeep('demo', 7)]);
  await appPackUpdate('demo', 1, 'device-new1', { who: '10.0.0.1' });
  await flushAppPackSeen();
  const r = await appPackReport('demo');
  assert.deepEqual([r.min, r.keep, r.versions[0].devices], [1, 7, 2]);
  assert.equal(((await getSetting('app-packs:demo')) as any).seen, undefined);
  // made-up devices of one address: 100 in an hour
  for (let i = 0; i < 130; i++) await appPackUpdate('demo', 1, `made-up-${i}`, { who: '10.0.0.66' });
  await flushAppPackSeen();
  assert.equal(Number((await db.select<any>('SELECT COUNT(*) AS n FROM $__cms_app_device'))[0].n), 102);
  await assert.rejects(putAppPack('demo', Buffer.from('nothing'), 'me'), /Not a pack/);
});

test('CSV: in parts, each record once, formulas after a line break too', async (t) => {
  await setUp(t, 'cv_');
  const c: CollectionDef = { name: 'row', fields: [{ name: 'title', type: 'text' }, { name: 'body', type: 'longtext' }] };
  await saveCollection(c, 0, 'ed');
  for (let i = 1; i <= 5; i++) await createRecord(c, { title: `t${i}`, body: i === 1 ? '\n=1+1' : 'x' }, ed);
  const text = await exportCsv(c, ed);
  assert.equal(text.match(/\ufeff/g)!.length, 1);
  assert.deepEqual([...text.matchAll(/^\d+,(t\d)/gm)].map((m) => m[1]), ['t1', 't2', 't3', 't4', 't5']);
  assert.match(text, /'\n?=1\+1/);
  assert.equal((await exportCsv(c, ed, { title: 'nothing' })).split('\r\n')[0].replace('\ufeff', ''), 'id,title,body,created_at,updated_at,created_by,updated_by');
});

test('a menu with an access of its own is there only for those', async (t) => {
  await setUp(t, 'mn_');
  const menu = { ...newDoc('staff', 'menu'), access: { login: true, roles: ['staff'] } } as PageDoc;
  menu.root.slots = { default: [{ id: 'a', type: 'MenuItem', props: { label: 'Salaries', to: 'url', url: 'https://hr.example.com' } } as any] };
  await createPage(menu, 'me');
  await publishPage('staff', 'me');
  assert.equal((await menuAlone('staff', {}, null)).menu, null);
  assert.equal((await menuAlone('staff', {}, { id: 'm1', roles: ['member'] })).menu, null);
  assert.equal((await menuAlone('staff', {}, { id: 'm2', roles: ['staff'] })).menu?.items.length, 1);
});

test('bookings: a day with more than 200, and nobody chosen yet', async (t) => {
  await setUp(t, 'bk_');
  const b: CollectionDef = { name: 'booking', fields: [{ name: 'start', type: 'datetime' }, { name: 'end', type: 'datetime' }, { name: 'staff', type: 'text' }], noOverlap: { start: 'start', end: 'end', same: ['staff'] } };
  await saveCollection(b, 0, 'ed');
  const at = (m: number) => new Date(2030, 0, 7, 0, m).toISOString();
  // 230 bookings of 5 minutes, the last at 19:05
  for (let i = 0; i < 230; i++) await createRecord(b, { start: at(i * 5), end: at(i * 5 + 5), staff: 'ann' }, ed);
  const ask = (staff: unknown) => slotsData({ day: '2030-01-07', hours: '19:00-20:00', duration: 5, step: 5, taken: { collection: 'booking', filter: { staff: staff as any } } } as any);
  const ann = (await ask('ann')) as any;
  assert.equal(ann.items[0].time, '19:10', 'those of the evening count too');
  const none = (await ask('')) as any;
  assert.deepEqual([none.items, none.need], [[], ['staff']]);
});

test('mails to an address that a visitor wrote: 5 an hour each; a warning for the whole input', async (t) => {
  await setUp(t, 'ml_');
  let sent = 0;
  setSiteMail(async () => void sent++);
  t.after(() => setSiteMail(undefined));
  const flow = (to: string): FlowDef => ({ name: 'f', trigger: { type: 'form' }, access: { roles: ['public'] }, steps: [{ id: 'm', type: 'mail.send', opts: { to, subject: 's', text: 't' } }] }) as FlowDef;
  const run = (to: string, email = '') => runFlow(flow(to), { input: { email }, mode: 'save', who: nobody });
  for (let i = 0; i < 5; i++) assert.ok((await run('{{input.email}}', 'victim@example.com')).ok);
  assert.equal((await run('{{input.email}}', 'Victim@example.com')).code, 'too_many');
  for (let i = 0; i < 8; i++) assert.ok((await run('shop@example.com')).ok, 'the own address of the site: any');
  assert.equal(sent, 13);

  const save = (data: unknown, roles = ['public']) => ({ ...flow('x'), access: { roles }, steps: [{ id: 's', type: 'record.create', opts: { collection: 'order', data } }] }) as FlowDef;
  assert.equal(warningsOf(save('{{input}}')).length, 1);
  assert.equal(warningsOf(save({ $bind: 'input' })).length, 1);
  assert.equal(warningsOf(save({ name: '{{input.name}}' })).length + warningsOf(save('{{input}}', ['login'])).length, 0);
});

test('a record that they may not add: no hook has run', async (t) => {
  await setUp(t, 'ma_');
  const team: CollectionDef = { name: 'team', fields: [{ name: 'member', type: 'text' }, { name: 'n', type: 'int' }] };
  const note: CollectionDef = {
    name: 'note', fields: [{ name: 'team', type: 'ref', ref: 'team' }, { name: 'text', type: 'text' }, { name: 'done', type: 'bool' }],
    access: { create: [{ roles: ['login'], filter: { team: { _in: { from: 'team', field: 'id', filter: { member: '$USER' } } }, done: { _neq: true } } }] },
  };
  await saveCollection(team, 0, 'ed');
  await saveCollection(note, 0, 'ed');
  const mine = ((await createRecord(team, { member: 'm1', n: 1 }, ed)) as any).id;
  const theirs = ((await createRecord(team, { member: 'm2', n: 2 }, ed)) as any).id;
  const ran: unknown[] = [];
  t.after(onRecord('note', { before: (e) => void ran.push(e.data.text) }) as any);
  const ann: Who = { user: { id: 'm1', roles: ['member'] } };
  await assert.rejects(createRecord(note, { team: theirs, text: 'x' }, ann), (e: any) => e.status === 403);
  await assert.rejects(createRecord(note, { team: mine, text: 'y', done: true }, ann), (e: any) => e.status === 403);
  assert.deepEqual(ran, []);
  await createRecord(note, { team: mine, text: 'z' }, ann);
  assert.deepEqual(ran, ['z']);
});

test('the routes of a plugin: a page of another site only where the route says so', async (t) => {
  await setUp(t, 'px_');
  clearPlugins();
  t.after(clearPlugins);
  const yes = async (_req: any, res: any) => (res.end('done'), true);
  definePlugin({ name: 'p', routes: (r) => (r.post('/api/open', { crossSite: true }, yes), r.post('/api/own', yes), r.get('/api/read', yes)) });
  const root = new ApiRouter();
  pluginRoutes(root);
  const ask = async (method: string, url: string, headers: object) => {
    const out: any = { status: 200 };
    const res: any = { headersSent: false, writableEnded: false, writeHead: (s: number) => ((out.status = s), (res.headersSent = true)), setHeader() {}, getHeader() {}, write() {}, end: () => void (res.writableEnded = true) };
    await root.handleRequest(url, { method, url, headers: { host: 'shop.example.com', ...headers }, locals: { urlWithoutQuery: url } } as any, res);
    return out.status;
  };
  const other = { origin: 'https://evil.example', cookie: 'cms_member=x' };
  assert.deepEqual([await ask('POST', '/api/own', other), await ask('POST', '/api/open', other), await ask('GET', '/api/read', other)], [403, 200, 200]);
  assert.deepEqual([await ask('POST', '/api/own', { origin: 'https://shop.example.com' }), await ask('POST', '/api/own', {})], [200, 200]);
});

test('a check for people before a new account; one nonce, one sign-in', async (t) => {
  const db = await setUp(t, 'hm_');
  const router = new CmsApi({ langs: ['en'], backups: false, members: true }).getRouter();
  const post = async (url: string, body: object, headers: object = {}) => {
    const raw = Buffer.from(JSON.stringify(body));
    const req: any = { method: 'POST', url, headers: { host: 'shop.example.com', ...headers }, socket: { remoteAddress: '10.8.0.1' }, locals: { urlWithoutQuery: url, query: new URLSearchParams(), cookies: () => ({ get: (_k: string, d: string) => d }), setCookie() {}, body: raw, json: () => JSON.parse(raw.toString()) } };
    const out: any = {};
    const res: any = { headersSent: false, writableEnded: false, setHeader() {}, getHeader() {}, writeHead(s: number) { out.status = s; this.headersSent = true; }, end(x?: unknown) { out.json = x ? JSON.parse(String(x)) : null; this.writableEnded = true; } };
    await asyncLocalStorage.run({ uuid: 't', appName: 'hm', lang: 'en', hostPath: {} as any, locals: req.locals, req }, () => router.handleRequest(url, req, res));
    return out;
  };
  t.after(() => defineHumanCheck(null));
  const seen: string[] = [];
  defineHumanCheck((token, o) => (seen.push(`${o.action} ${o.ip}`), token === 'yes'));
  const account = { email: 'gil@example.com', password: 'long enough' };
  assert.equal((await post('/member/register', account)).json.code, 'not_human');
  assert.equal((await post('/member/register', account, { 'x-human': 'no' })).json.code, 'not_human');
  assert.equal((await post('/member/register', account, { 'x-human': 'yes' })).json.status, 'ok');
  assert.deepEqual(seen, ['register 10.8.0.1', 'register 10.8.0.1']);

  const { nonce } = (await post('/member/nonce', {})).json;
  assert.match(nonce, /^n1\./);
  assert.equal((await db.select('SELECT target FROM $__cms_member_code WHERE target LIKE ?', ['nonce:%'])).length, 1);
  process.env.MEMBER_WECHAT_APP_ID = 'wx1';
  process.env.MEMBER_WECHAT_APP_SECRET = 's';
  const { setLoginFetch } = await import('./member-login');
  setLoginFetch(async () => ({ ok: true, status: 200, json: async () => ({ openid: 'o1' }) }));
  t.after(() => {
    setLoginFetch(null);
    delete process.env.MEMBER_WECHAT_APP_ID;
    delete process.env.MEMBER_WECHAT_APP_SECRET;
    delete process.env.MEMBER_NONCE;
  });
  const req: any = { headers: {}, socket: { remoteAddress: '10.8.0.2' }, locals: { cookies: () => ({ get: (_k: string, d: string) => d }), setCookie() {} } };
  const wechat = (state?: string) => loginWith(req, { provider: 'wechat', code: 'c', state }).then(() => 'ok', (e) => (e as MemberError).code);
  assert.deepEqual([await wechat(nonce), await wechat(nonce), await wechat('n1.made-up'), await wechat()], ['ok', 'wrong_token', 'wrong_token', 'ok']);
  process.env.MEMBER_NONCE = 'required';
  assert.deepEqual([await wechat(), await wechat(await newNonce())], ['wrong_token', 'ok']);
});

test('uploads that no record has go after a day, the others stay', async (t) => {
  const db = await setUp(t, 'up_');
  const os = await import('node:os');
  const path = await import('node:path');
  const fs = await import('node:fs/promises');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cms-up-'));
  const prev = apiCache.get(apiCache.KEYS.APP_DATA);
  apiCache.set(apiCache.KEYS.APP_DATA, { appName: 'up', dataPath: dir });
  t.after(async () => {
    apiCache.set(apiCache.KEYS.APP_DATA, prev);
    await fs.rm(dir, { recursive: true, force: true });
  });
  assert.ok(localMediaStore);
  const c: CollectionDef = { name: 'claim', fields: [{ name: 'file', type: 'file' }, { name: 'note', type: 'longtext' }], access: { create: [{ roles: ['public'] }] } };
  await saveCollection(c, 0, 'ed');
  const pdf = Buffer.from('%PDF-1.4 x');
  const up = async () => ((await uploadToField(c, 'file', 'a.pdf', pdf, nobody)) as any).url as string;
  const [kept, lost] = [await up(), await up()];
  await createRecord(c, { file: kept }, nobody);
  await putMedia('2026-12/of-an-editor-x7k2pq.pdf', pdf);
  const name = (u: string) => u.replace('/api/cms/media/', '');
  const tomorrow = Date.now() + 2 * 86400000;
  assert.deepEqual(await cleanUploads(true), { used: [], unused: [] }, 'not before a day');
  assert.deepEqual(await cleanUploads(false, tomorrow), { used: [name(kept)], unused: [name(lost)] });
  assert.ok(await readMedia(name(lost)), 'only said');
  assert.deepEqual((await cleanUploads(true, tomorrow)).unused, [name(lost)]);
  assert.equal(await readMedia(name(lost)), null);
  assert.ok((await readMedia(name(kept))) && (await readMedia('2026-12/of-an-editor-x7k2pq.pdf')));
  assert.equal((await db.select('SELECT name FROM $__cms_upload')).length, 0);
});

test('Stripe takes UGX and ISK with two decimals; RevenueCat says what a member has now', async (t) => {
  assert.deepEqual([stripeAmount(5000, 'UGX'), stripeAmount(5000, 'ISK'), stripeAmount(5000, 'JPY'), stripeAmount(5, 'KWD'), stripeAmount(5, 'USD')], [500000, 500000, 5000, 5000, 500]);
  await setUp(t, 'rc_');
  const real = globalThis.fetch;
  t.after(() => void (globalThis.fetch = real));
  const soon = new Date(Date.now() + 86400000).toISOString();
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        subscriber: {
          entitlements: { pro: { expires_date: '2020-01-01T00:00:00Z', product_identifier: 'big' }, basic: { expires_date: soon, product_identifier: 'small' }, test: { expires_date: null, product_identifier: 'box' }, admin: { expires_date: null } },
          subscriptions: { big: {}, small: {}, box: { is_sandbox: true } },
        },
      }),
    )) as any;
  const now = await rolesNow('m1', 'sk', { roles: { pro: 'pro', vip: 'vip' } }, false);
  assert.deepEqual([now.has, now.all.sort()], [['basic'], ['basic', 'pro', 'test', 'vip']]);
  const id = await createMember({ email: 'r@example.com', name: 'R', password: '' });
  assert.ok(await memberById(id));
});

test('private files: who may read the record gets an address for a while, a name once known gives none', async (t) => {
  await setUp(t, 'pf_');
  const os = await import('node:os');
  const path = await import('node:path');
  const fs = await import('node:fs/promises');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cms-pf-'));
  const prev = apiCache.get(apiCache.KEYS.APP_DATA);
  apiCache.set(apiCache.KEYS.APP_DATA, { appName: 'pf', dataPath: dir });
  t.after(async () => {
    apiCache.set(apiCache.KEYS.APP_DATA, prev);
    await fs.rm(dir, { recursive: true, force: true });
  });
  const own = [{ roles: ['login'], filter: { created_by: '$USER' } }];
  const c: CollectionDef = { name: 'kyc', fields: [{ name: 'doc', type: 'file', private: true }, { name: 'note', type: 'text' }], access: { create: [{ roles: ['login'] }], get: own, update: own } };
  await saveCollection(c, 0, 'ed');
  const ann: Who = { user: { id: 'm1', roles: ['member'] } };
  const bob: Who = { user: { id: 'm2', roles: ['member'] } };
  const pdf = Buffer.from('%PDF-1.4 secret');
  const up = (await uploadToField(c, 'doc', 'passport.pdf', pdf, ann)) as any;
  assert.match(up.url, /^\/api\/cms\/file\/\d{4}-\d{2}\/passport-[0-9a-f]{20}\.pdf\?e=\d+&s=[\w-]{32}$/);
  const made = (await createRecord(c, { doc: up.url }, ann)) as any;
  assert.match(made.doc, /\?e=/);
  const stored = (await (apiCache.getDb() as any).select('SELECT doc FROM $__c_kyc'))[0].doc as string;
  assert.ok(!stored.includes('?'), 'kept without the signature');
  // the same value again (a form sends all fields), a name without a signature: only where it is already
  await updateRecord(c, made.id, { doc: stored, note: 'x' }, ann);
  await assert.rejects(createRecord(c, { doc: stored }, bob), (e: any) => e.errors?.doc?.error === 'type');
  await assert.rejects(createRecord(c, { doc: up.url.replace(/s=.{4}/, 's=aaaa') }, bob), (e: any) => e.errors?.doc?.error === 'type');

  const router = new CmsApi({ langs: ['en'], backups: false }).getRouter();
  const get = async (url: string) => {
    const [pathname, query = ''] = url.replace('/api/cms', '').split('?');
    const out: any = { headers: {} };
    const res: any = { headersSent: false, writableEnded: false, setHeader: (k: string, v: string) => void (out.headers[k.toLowerCase()] = v), getHeader() {}, writeHead(s: number, h: object) { out.status = s; Object.assign(out.headers, h); this.headersSent = true; }, end(x?: Buffer) { out.body = String(x || ''); this.writableEnded = true; } };
    const req: any = { method: 'GET', url, headers: { host: 'a.b' }, socket: { remoteAddress: '10.8.0.9' }, locals: { urlWithoutQuery: pathname, query: new URLSearchParams(query), cookies: () => ({ get: (_k: string, d: string) => d }) } };
    await asyncLocalStorage.run({ uuid: 't', appName: 'pf', lang: 'en', hostPath: {} as any, locals: req.locals, req }, () => router.handleRequest(pathname, req, res));
    return out;
  };
  const file = await get(made.doc);
  assert.deepEqual([file.status, file.body, file.headers['cache-control']], [200, '%PDF-1.4 secret', 'private, max-age=3600']);
  assert.equal((await get(stored)).status, 404);
  assert.equal((await get(made.doc.replace(/e=\d+/, 'e=99999999999999'))).status, 404);
  assert.equal((await get(stored.replace('/file/', '/media/'))).status, 404);
  assert.ok(!(await exportCsv(c, ed)).includes('?e='));
});
