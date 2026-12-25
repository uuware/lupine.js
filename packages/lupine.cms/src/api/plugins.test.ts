import test from 'node:test';
import assert from 'node:assert';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { apiCache, ApiRouter, DbHelper } from 'lupine.api';
import { newDoc, PageDoc } from '../shared/model';
import { htmlOf } from '../shared/tree';
import { exportBundle, importBundle } from './bundle';
import { getCollection } from './collections';
import { actionTypes } from './flows';
import { newPage, saveDoc, PageError } from './page-ops';
import { clearPlugins, definePlugin, listPlugins, pluginRoutes, pluginsReady } from './plugins';
import { getRootFiles, rootFileRoutes, rootFilesProblem, saveRootFiles } from './root-files';
import { dataNames } from './route';
import { cmsRootRoutes } from './seo';
import { createPage, getPage, getSite, saveSite } from './store';
import { inAppBrowser, phoneOf } from '../blocks/embed';
import { testDb } from './test-db';

const withDb = async (t: any, prefix: string) => {
  const db = await testDb(prefix);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cms-plugins-'));
  apiCache.set(apiCache.KEYS.DB, db);
  apiCache.set(apiCache.KEYS.APP_DATA, { dataPath: dir } as any);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
    await fs.rm(dir, { recursive: true, force: true });
  });
};

// a router that keeps what is added to it, and answers a request as the root router does (the first that takes it)
const fakeRouter = () => {
  const routes: { method: string; path: string; h: any[] }[] = [];
  const add = (method: string) => (p: string, ...h: any[]) => void routes.push({ method, path: p, h });
  const router: any = { get: add('GET'), post: add('POST'), use: add('USE'), ws: add('WS') };
  const call = async (method: string, url: string) => {
    for (const r of routes) {
      if (r.method !== method && r.method !== 'USE') continue;
      if (r.path !== '*' && r.path !== url) continue;
      const out: any = { status: 0, headers: {}, body: '' };
      const res: any = { writeHead: (s: number, h: any) => ((out.status = s), (out.headers = h)), end: (b: string) => (out.body = b) };
      const req: any = { locals: { urlWithoutQuery: url } };
      for (const h of r.h) if ((await h(req, res, url)) !== false) return out;
    }
    return null;
  };
  return { router, routes, call };
};

test('a plugin: its data, steps, collections, setup once, routes after it is ready', async (t) => {
  await withDb(t, 'pl_');
  clearPlugins();
  t.after(clearPlugins);
  let setups = 0;
  const p = definePlugin({
    name: 'game-hub',
    version: '1.0.0',
    data: { 'game.hello': async () => ({ hi: 1 }) },
    actions: [{ type: 'game.token', label: 'Token', group: 'other', options: [], mode: 'server' as any, run: () => 'x' }],
    collections: [{ name: 'game', titleField: 'name', fields: [{ name: 'name', type: 'text' }] }],
    setup: async () => void setups++,
    routes: (r) => r.get('/api/sharing/:id', async (_req, res) => (res.writeHead(200, {}), res.end('shared'), true)),
  });
  assert.strictEqual(p.name, 'game-hub');
  assert.throws(() => definePlugin({ name: 'game-hub' }), /there already/);
  assert.throws(() => definePlugin({ name: 'Bad Name' }), /a-z 0-9/);
  assert.ok(dataNames().includes('game.hello'));
  assert.ok(actionTypes().has('game.token'));
  assert.deepStrictEqual(listPlugins(), [{ name: 'game-hub', version: '1.0.0', description: '', data: ['game.hello'], actions: ['game.token'], collections: ['game'], routes: true }]);

  assert.strictEqual(await getCollection('game'), undefined);
  const { router, routes } = fakeRouter();
  pluginRoutes(router);
  assert.deepStrictEqual(routes.map((r) => `${r.method} ${r.path}`), ['GET /api/sharing/:id']);
  const out: any = {};
  await routes[0].h[0]({}, { writeHead: () => undefined, end: (b: string) => (out.body = b) }, '/api/sharing/1');
  assert.strictEqual(out.body, 'shared');
  assert.ok(await getCollection('game'), 'the collection is made before the first use');
  await pluginsReady();
  assert.strictEqual(setups, 1);
});

test('a setup that fails is tried again at the next use', async (t) => {
  await withDb(t, 'pf_');
  clearPlugins();
  t.after(clearPlugins);
  let n = 0;
  definePlugin({ name: 'flaky', setup: () => { if (++n === 1) throw new Error('not yet'); } });
  const err = console.error;
  console.error = () => undefined;
  try {
    await pluginsReady();
  } finally {
    console.error = err;
  }
  await pluginsReady();
  await pluginsReady();
  assert.strictEqual(n, 2);
});

test('text files at the root: names, .html by devadmin only, served before the others, kept in a bundle', async (t) => {
  await withDb(t, 'rf_');
  assert.strictEqual(rootFilesProblem([{ name: 'app-ads.txt', text: 'google.com, pub-1, DIRECT' }]), null);
  assert.strictEqual(rootFilesProblem([{ name: '.well-known/security.txt', text: 'Contact: x' }]), null);
  assert.match(rootFilesProblem([{ name: '../etc.txt', text: '' }])!, /a name of/);
  assert.match(rootFilesProblem([{ name: 'a/b.txt', text: '' }])!, /a name of/);
  assert.match(rootFilesProblem([{ name: 'x.js', text: '' }])!, /a name of/);
  assert.match(rootFilesProblem([{ name: 'sitemap.xml', text: '' }])!, /the CMS makes it/);
  assert.match(rootFilesProblem([{ name: 'google1.html', text: '' }])!, /only devadmin/);
  assert.strictEqual(rootFilesProblem([{ name: 'google1.html', text: 'v' }], { code: true }), null);
  assert.match(rootFilesProblem([{ name: 'a.txt', text: '' }, { name: 'a.txt', text: '' }])!, /twice/);
  assert.match(rootFilesProblem([{ name: 'a.txt', text: 'x'.repeat(70000) }])!, /64 KB/);
  assert.match(rootFilesProblem('x')!, /a list/);

  await saveRootFiles([{ name: 'google1.html', text: 'google-site-verification: google1.html' }, { name: 'ads.txt', text: 'one' }], { code: true });
  // an editor saves the list without the .html one: it stays
  await saveRootFiles([{ name: 'app-ads.txt', text: 'google.com, pub-1, DIRECT' }]);
  assert.deepStrictEqual((await getRootFiles()).map((f) => f.name), ['app-ads.txt', 'google1.html']);

  const { router, call } = fakeRouter();
  rootFileRoutes(router);
  const txt = await call('GET', '/app-ads.txt');
  assert.strictEqual(txt!.status, 200);
  assert.strictEqual(txt!.body, 'google.com, pub-1, DIRECT');
  assert.match(txt!.headers['Content-Type'], /^text\/plain/);
  assert.strictEqual(txt!.headers['X-Content-Type-Options'], 'nosniff');
  assert.match((await call('GET', '/google1.html'))!.headers['Content-Type'], /^text\/html/);
  // the others never run a script (an .xml file may be XHTML); the .html ones are devadmin's
  assert.match(txt!.headers['Content-Security-Policy'], /sandbox/);
  assert.strictEqual((await call('GET', '/google1.html'))!.headers['Content-Security-Policy'], undefined);
  assert.strictEqual(await call('GET', '/ads.txt'), null, 'gone: the next route answers');
  assert.strictEqual(await call('GET', '/about'), null);

  const b = await exportBundle(['site']);
  assert.deepStrictEqual(b.files!.map((f) => f.name), ['app-ads.txt', 'google1.html']);
  // into another site: an editor's import may not bring .html files
  const plain = await importBundle({ lupineCms: 1, files: b.files }, { write: true, replace: true, user: 'ed' });
  assert.ok(plain.items.some((i) => i.kind === 'site' && i.name === 'files' && i.action === 'error'));
  const dev = await importBundle({ lupineCms: 1, files: [{ name: 'robots.txt', text: 'User-agent: *' }] }, { write: true, replace: false, user: 'dev', code: true });
  assert.ok(dev.items.some((i) => i.name === 'files' && i.action === 'add'));
  assert.deepStrictEqual((await getRootFiles()).map((f) => f.name).sort(), ['app-ads.txt', 'google1.html', 'robots.txt']);
});

test('the html of Html blocks and the head of the site: devadmin only', async (t) => {
  await withDb(t, 'hd_');
  const html = (id: string, v: string) => ({ id, type: 'Html', props: { html: v } });
  const doc = (blocks: any[]): PageDoc => ({ ...newDoc('ads', 'page', '/ads'), meta: { title: 'Ads' }, root: { id: 'root', type: 'Page', slots: { default: blocks } } });
  assert.deepStrictEqual(htmlOf(doc([html('a', '<b>2</b>'), { id: 'x', type: 'Text', props: {} }, html('b', '<i>1</i>')]).root), ['"<b>2</b>"', '"<i>1</i>"']);

  await createPage(doc([]), 'dev');
  const rev = (await getPage('ads'))!.rev;
  await assert.rejects(saveDoc(doc([html('a', '<script>x()</script>')]), rev, 'ed'), (e: any) => e instanceof PageError && e.status === 403 && e.code === 'html_devadmin');
  const saved = await saveDoc(doc([html('a', '<script>x()</script>')]), rev, 'dev', undefined, { code: true });
  // an editor moves things around and keeps the html as it is: fine
  await saveDoc(doc([{ id: 't', type: 'Text', props: { text: 'hi' } }, html('a', '<script>x()</script>')]), saved.rev, 'ed');
  const now = (await getPage('ads'))!;
  await assert.rejects(saveDoc(doc([html('a', '<script>y()</script>')]), now.rev, 'ed'), /Only devadmin/);
  // an editor may remove an Html block (never add one back)
  const removed = await saveDoc(doc([{ id: 't', type: 'Text', props: { text: 'hi' } }]), now.rev, 'ed');
  await assert.rejects(saveDoc(doc([html('a', '<script>x()</script>')]), removed.rev, 'ed'), /Only devadmin/);
  await saveDoc(doc([html('a', '<script>x()</script>')]), removed.rev, 'dev', undefined, { code: true });

  // a new page: an editor's has no html of its own (a template, a document, Save as of another page)
  const evil = doc([html('e', '<script>evil()</script>')]);
  await assert.rejects(newPage({ id: 'p1', path: '/p1', doc: { root: evil.root } }, 'ed'), /Only devadmin/);
  await assert.rejects(newPage({ id: 'p2', path: '/p2', copy: evil }, 'ed'), /Only devadmin/);
  await assert.rejects(newPage({ id: 'p3', path: '/p3', copy: evil, from: 'ads' }, 'ed'), /Only devadmin/, 'not the html of the page it says');
  // a copy of a page keeps its Html blocks (Copy, Save as)
  await newPage({ id: 'p4', path: '/p4', copyOf: 'ads' }, 'ed');
  await newPage({ id: 'p5', path: '/p5', copy: doc([html('a', '<script>x()</script>')]), from: 'ads' }, 'ed');
  assert.deepStrictEqual(htmlOf((await getPage('p5'))!.draft.root), ['"<script>x()</script>"']);
  await newPage({ id: 'p6', path: '/p6', doc: { root: evil.root } }, 'dev', undefined, { code: true });

  // the head: an import without code keeps the one that is there
  await saveSite({ ...(await getSite()), head: '<script async src="https://ads.example/a.js"></script>' });
  await importBundle({ lupineCms: 1, site: { ...(await getSite()), head: '<script>evil()</script>' } as any }, { write: true, replace: true, user: 'ed' });
  assert.match((await getSite()).head!, /ads\.example/);
  await importBundle({ lupineCms: 1, site: { ...(await getSite()), head: '' } as any }, { write: true, replace: true, user: 'dev', code: true });
  assert.ok(!(await getSite()).head);
});

test('app links: which phone, an in-app browser', () => {
  assert.strictEqual(phoneOf('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'), 'ios');
  assert.strictEqual(phoneOf('Mozilla/5.0 (Linux; Android 14; Pixel 8)'), 'android');
  assert.strictEqual(phoneOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', true), 'ios', 'an iPad says Macintosh, but it is touched');
  assert.strictEqual(phoneOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'), 'other');
  assert.strictEqual(phoneOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'other');
  assert.ok(inAppBrowser('Mozilla/5.0 (iPhone) MicroMessenger/8.0.40'));
  assert.ok(!inAppBrowser('Mozilla/5.0 (iPhone) Safari/604.1'));
});

test('the root router of an app: plugins, then files at the root, then the search engines, then /api', async (t) => {
  await withDb(t, 'rr_');
  clearPlugins();
  t.after(clearPlugins);
  definePlugin({ name: 'hub', routes: (r) => r.get('/api/sharing/:id', async (req, res) => (res.end(`sharing ${req.locals.urlParameters.get('id', '')}`), true)) });
  await saveRootFiles([{ name: 'app-ads.txt', text: 'ads' }]);
  const root = new ApiRouter();
  cmsRootRoutes(root);
  const api = new ApiRouter();
  api.get('/cms/hello', async (_req: any, res: any) => (res.end('hello'), true));
  root.use('/api', api);
  const ask = async (url: string) => {
    const out: any = { status: 200, body: '' };
    const res: any = {
      headersSent: false, writableEnded: false,
      writeHead: (st: number) => ((out.status = st), (res.headersSent = true), res),
      setHeader: () => undefined,
      write: (b: string) => void (out.body += b),
      end: (b?: string) => void ((out.body += b || ''), (res.writableEnded = true)),
    };
    const req: any = { method: 'GET', url, headers: { host: 'x.test' }, locals: { urlWithoutQuery: url, upgrade: false } };
    await root.handleRequest(url, req, res);
    return out;
  };
  assert.strictEqual((await ask('/api/sharing/42')).body, 'sharing 42');
  assert.strictEqual((await ask('/app-ads.txt')).body, 'ads');
  assert.strictEqual((await ask('/api/cms/hello')).body, 'hello');
  assert.match((await ask('/robots.txt')).body, /Sitemap/i);
  assert.match((await ask('/api/nothing')).body, /Can't find any matches/);
});
