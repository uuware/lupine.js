// What a visitor may not make the site do: send mail to others, ask addresses of its own network, hold its connections,
// guess the files and secrets of others.
import test from 'node:test';
import assert from 'node:assert';
import { apiCache, asyncLocalStorage } from 'lupine.api';
import './flow-actions';
import { FlowDef, hookFlows, runFlow, runJobs, saveFlow } from './flows';
import { CmsApi } from './index';
import { mediaName } from './media';
import { setSiteMail } from './mail';
import type { MailMessage } from './flows';
import { createRecord, getCollection, saveCollection, updateRecord } from './collections';
import { originOf } from './route';
import { testDb } from './test-db';
import { uploadFits, uploadUndo } from './uploads';

const nobody = { user: null };
const flow = (steps: FlowDef['steps']): FlowDef => ({ name: 'f', trigger: { type: 'form' }, access: { roles: ['public'] }, steps }) as FlowDef;

test('mail.send: one address where a visitor gives one, html as a text', async (t) => {
  apiCache.set(apiCache.KEYS.DB, await testDb('ab_'));
  const mails: MailMessage[] = [];
  setSiteMail(async (m) => void mails.push(m));
  t.after(() => {
    setSiteMail(undefined);
    apiCache.set(apiCache.KEYS.DB, undefined);
  });
  const send = async (opts: any, input: any) => {
    const r = await runFlow(flow([{ id: 'm', type: 'mail.send', opts: { subject: 'Hi', text: 'x', ...opts } } as any]), { input, who: nobody });
    return r.ok ? 'sent' : r.code;
  };
  assert.strictEqual(await send({ to: '{{input.email}}' }, { email: 'ann@example.com' }), 'sent');
  assert.strictEqual(await send({ to: '{{input.email}}' }, { email: 'ann@example.com, bob@example.com' }), 'bad_mail');
  assert.strictEqual(await send({ to: '{{input.email}}' }, { email: ['ann@example.com', 'bob@example.com'] }), 'bad_mail');
  assert.strictEqual(await send({ to: '{{input.email}}, office@example.com' }, { email: 'ann@example.com' }), 'sent');
  assert.strictEqual(await send({ to: '{{input.email}}, office@example.com' }, { email: 'a@example.com;b@example.com' }), 'bad_mail');
  assert.strictEqual(await send({ to: 'a@example.com, b@example.com' }, {}), 'sent', 'those the site wrote');
  assert.strictEqual(await send({ to: '{{input.email}}' }, { email: 'x<ann@example.com>' }), 'bad_mail');
  // the app's own way to send gets the same checks
  assert.notStrictEqual(await send({ to: 'a@example.com', replyTo: '{{input.email}}' }, { email: 'a@b.com\r\nBcc: c@d.com' }), 'sent');
  assert.notStrictEqual(await send({ to: 'a@example.com', replyTo: '{{input.email}}' }, { email: 'a@b.com, c@d.com' }), 'sent');
  mails.length = 0;
  await send({ to: 'a@example.com', html: '<p>{{input.name}}</p>' }, { name: '<a href="https://evil.example">Click</a>' });
  assert.strictEqual(mails[0].html, '<p>&lt;a href=&quot;https://evil.example&quot;&gt;Click&lt;/a&gt;</p>');
  await send({ to: 'a@example.com', html: '{{input.html}}' }, { html: '<b>x</b>' });
  assert.strictEqual(mails[1].html, '&lt;b&gt;x&lt;/b&gt;');
});

test('http.request: not to this machine or a private network, however it is written', async (t) => {
  apiCache.set(apiCache.KEYS.DB, await testDb('ah_'));
  t.after(() => apiCache.set(apiCache.KEYS.DB, undefined));
  for (const url of ['http://127.0.0.1/', 'http://[::ffff:127.0.0.1]/', 'http://[::ffff:a9fe:a9fe]/latest', 'http://[64:ff9b::7f00:1]/', 'http://[2002:7f00:1::]/', 'http://2130706433/', 'http://localhost:80/', 'http://x.internal/', 'ftp://example.com/']) {
    const r = await runFlow(flow([{ id: 'h', type: 'http.request', opts: { url } } as any]), { input: {}, who: nobody });
    assert.strictEqual(r.code, 'bad_url', url);
  }
});

test('names of files, uploads of a day, the address of the site', async () => {
  const a = mediaName('My Passport.PDF', new Date('2026-12-02'));
  assert.match(a, /^2026-12\/my-passport-[0-9a-f]{20}\.pdf$/);
  assert.notStrictEqual(a, mediaName('My Passport.PDF', new Date('2026-12-02')));
  process.env['CMS_UPLOAD_MB_PER_DAY'] = '2';
  assert.ok(await uploadFits('m1', 1.5 * 1024 * 1024));
  assert.ok(!(await uploadFits('m1', 1024 * 1024)));
  assert.ok(await uploadFits('m2', 1024 * 1024));
  uploadUndo('m1', 1.5 * 1024 * 1024); // it wasn't kept
  assert.ok(await uploadFits('m1', 1024 * 1024));
  delete process.env['CMS_UPLOAD_MB_PER_DAY'];

  const from = (remoteAddress: string, headers: object) => originOf({ headers, socket: { remoteAddress } } as any);
  assert.strictEqual(from('127.0.0.1', { host: 'shop.example.com', 'x-forwarded-proto': 'https' }), 'https://shop.example.com');
  assert.strictEqual(from('127.0.0.1', { host: 'shop.example.com', 'x-forwarded-host': 'evil.example' }), 'http://shop.example.com', 'a header that anyone sends');
  assert.strictEqual(from('127.0.0.1', { host: '127.0.0.1:11080', 'x-forwarded-host': 'shop.example.com', 'x-forwarded-proto': 'https' }), 'https://shop.example.com', 'a proxy that sends its own Host');
  assert.strictEqual(from('203.0.113.7', { host: '10.0.0.5', 'x-forwarded-host': 'evil.example', 'x-forwarded-proto': 'https' }), 'http://10.0.0.5', 'not a proxy');
});

test('live, secrets of records, release targets', async (t) => {
  apiCache.set(apiCache.KEYS.DB, await testDb('al_'));
  t.after(() => apiCache.set(apiCache.KEYS.DB, undefined));
  await saveCollection({ name: 'orders', fields: [{ name: 'code', type: 'text', unique: true }, { name: 'total', type: 'int' }], byKey: { field: 'code', fields: ['code', 'total'] }, access: {} } as any, 0, 'ed');
  await createRecord((await getCollection('orders'))!, { code: 'right-code-1', total: 5 }, { user: null, editor: true });
  let user: any = null;
  const router = new CmsApi({ langs: ['en'], backups: false, currentUser: async () => user, canEdit: async () => user }).getRouter();
  const call = async (method: string, url: string, body: object = {}, ip = '10.7.0.1') => {
    const [pathname, query = ''] = url.split('?');
    const raw = Buffer.from(JSON.stringify(body));
    const req: any = { method, url, headers: { host: 'shop.example.com' }, socket: { remoteAddress: ip }, locals: { urlWithoutQuery: pathname, query: new URLSearchParams(query), cookies: () => ({ get: (_k: string, d: string) => d }), body: raw, json: () => JSON.parse(raw.toString()) } };
    const out: any = { status: 200 };
    const res: any = { headersSent: false, writableEnded: false, setHeader() {}, getHeader() {}, writeHead(s: number) { out.status = s; this.headersSent = true; }, end(x?: unknown) { Object.assign(out, { json: x ? JSON.parse(String(x)) : null }); this.writableEnded = true; } };
    await asyncLocalStorage.run({ uuid: 't', appName: 'abuse-test', lang: 'en', hostPath: {} as any, locals: req.locals, req }, () => router.handleRequest(pathname, req, res));
    return out;
  };
  // nothing that may be followed: no wait
  const at = Date.now();
  assert.strictEqual((await call('GET', '/live?names=orders,$notice')).json.code, 'nothing_to_follow');
  assert.ok(Date.now() - at < 1000);

  // an editor of the site: no targets of releases (their keys, requests from the server)
  user = { id: 'ed', name: 'Ed', roles: ['admin'] };
  for (const [method, url, body] of [['POST', '/admin/package/targets', { target: { name: 'x', url: 'http://169.254.169.254', key: 'k' } }], ['GET', '/admin/package/target?name=x', {}], ['POST', '/admin/package/release', { name: 'a', target: 'x' }]] as const) {
    const r = await call(method, url, body);
    assert.deepStrictEqual([r.status, r.json.code], [403, 'devadmin_only'], url);
  }
});

test('a record that may not be changed so stays as it was; a status is not emptied to begin again', async (t) => {
  const d = await testDb('ar_');
  apiCache.set(apiCache.KEYS.DB, d);
  t.after(() => apiCache.set(apiCache.KEYS.DB, undefined));
  const doc: any = {
    name: 'doc',
    fields: [
      { name: 'team', type: 'text' },
      { name: 'title', type: 'text' },
      { name: 'n', type: 'int' },
      { name: 'status', type: 'select', options: [{ value: 'draft' }, { value: 'sent' }], transitions: { '': ['draft'], draft: ['sent'] } },
    ],
    access: { update: [{ roles: ['login'], filter: { team: 'a' } }], get: [{ roles: ['login'] }] },
  };
  await saveCollection(doc, 0, 'ed');
  const editor = { user: { id: 'ed', name: 'Ed' }, editor: true };
  const ann = { user: { id: 'm1', name: 'Ann', roles: ['member'] } };
  const made = (await createRecord(doc, { team: 'a', title: 'Old', n: 1, status: 'draft' }, editor)) as any;
  const row = async () => (await d.select<any>('SELECT * FROM $__c_doc WHERE id = ?', [made.id]))[0];
  const before = await row();
  await assert.rejects(updateRecord(doc, made.id, { team: 'b', title: 'New', n: { _inc: 5 } }, ann), (e: any) => e.status === 403);
  assert.deepStrictEqual(await row(), before, 'all of it as it was');
  await assert.rejects(updateRecord(doc, made.id, { status: null }, ann), (e: any) => e.errors?.status?.error === 'bad_transition');
  await updateRecord(doc, made.id, { status: 'sent' }, ann);
  await assert.rejects(updateRecord(doc, made.id, { status: null }, ann), (e: any) => e.errors?.status?.error === 'bad_transition');
});

test('two flows that write each other\'s records come to an end', async (t) => {
  apiCache.set(apiCache.KEYS.DB, await testDb('ac_'));
  const error = console.error;
  const said: string[] = [];
  console.error = (...a: unknown[]) => void said.push(a.join(' '));
  t.after(() => {
    console.error = error;
    apiCache.set(apiCache.KEYS.DB, undefined);
  });
  hookFlows();
  const names = ['ping', 'pong'];
  for (const name of names) await saveCollection({ name, fields: [{ name: 'n', type: 'int' }], access: {} } as any, 0, 'ed');
  for (const [a, b] of [names, [...names].reverse()])
    await saveFlow({ name: `on_${a}`, trigger: { type: 'record.after', collection: a, actions: ['create'] }, steps: [{ id: 'c', type: 'record.create', opts: { collection: b, data: { n: { $expr: 'input.n + 1' } } } }] } as any, 0, 'ed');
  await createRecord((await getCollection('ping'))!, { n: 1 }, { user: null, editor: true });
  // (with a database on a server the next job is written a moment later, and may already be run by itself)
  const count = async () => Number((await (apiCache.get(apiCache.KEYS.DB) as any).select("SELECT COUNT(*) AS n FROM $__cms_flow_job WHERE status = 'done'"))[0].n);
  for (let i = 0, quiet = 0, last = 0; i < 400 && quiet < 40; i++) {
    await runJobs(new Date(Date.now() + 1000).toISOString());
    const n = await count();
    quiet = n === last ? quiet + 1 : 0;
    last = n;
    if (quiet) await new Promise((r) => setTimeout(r, 50));
  }
  assert.strictEqual(await count(), 20);
  assert.match(said.join('\n'), /it is the end of 20 flows/);
});
