import test from 'node:test';
import assert from 'node:assert';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { apiCache, DbHelper } from 'lupine.api';
import type { CmsBundle } from '../shared/bundle';
import type { CollectionDef } from '../shared/collections';
import { accessOf, newDoc, PageDoc } from '../shared/model';
import { adminMenuOf, resolveRoute } from './route';
import { rssXml, sitemapXml } from './seo';
import { exportBundle, importBundle, seedBundleIfEmpty } from './bundle';
import { allCollections, createRecord, deleteCollection, listRecords, saveCollection, Who } from './collections';
import { autoRunJobs, deleteFlow, getFlow, hookFlows, mayRunFlow, runFlow, runJobs, saveFlow } from './flows';
import { starterBundle } from '../templates/starter';
import './flow-actions';
import { deleteMedia, putMedia, readMedia } from './media';
import { createPage, deletePage, getPage, getSite, listPages, publishPage, saveDraft, saveSite } from './store';
import { testDb } from './test-db';

const ed: Who = { user: { id: 'ed', name: 'ed' }, editor: true };
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4c40000000049454e44ae426082', 'hex');
const page = (id: string, p: string | undefined, title: string): PageDoc => ({ ...newDoc(id, 'page', p), meta: { title } });

test('a site in one file: exported, imported into an empty site, kept or replaced, cycles, errors', async (t) => {
  const db = await testDb('b_');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cms-bundle-'));
  apiCache.set(apiCache.KEYS.DB, db);
  apiCache.set(apiCache.KEYS.APP_DATA, { dataPath: dir } as any);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
    await fs.rm(dir, { recursive: true, force: true });
  });

  // a site: settings, collections with a reference and records, a flow, pages (published, a draft, both), a picture
  await saveSite({ langs: ['zh', 'en'], texts: { hi: { zh: '你好', en: 'Hi' } } });
  const cat: CollectionDef = { name: 'cat', titleField: 'name', fields: [{ name: 'name', type: 'text', required: true }] };
  const prod: CollectionDef = { name: 'prod', titleField: 'name', fields: [{ name: 'name', type: 'text' }, { name: 'cat', type: 'ref', ref: 'cat' }, { name: 'price', type: 'number' }] };
  await saveCollection(cat, 0, 'ed');
  await saveCollection(prod, 0, 'ed');
  const fruit = (await createRecord(cat, { name: 'Fruit' }, ed)) as any;
  await createRecord(cat, { name: 'Veg' }, ed);
  await createRecord(prod, { name: 'Apple', cat: fruit.id, price: 3 }, ed);
  await saveFlow({ name: 'hello', trigger: { type: 'manual' }, steps: [{ id: 'a', type: 'respond', opts: { value: 'hi' } }] }, 0, 'ed');
  await createPage(page('home', '/', 'Home'), 'ed');
  await publishPage('home', 'ed');
  await createPage(page('about', '/about', 'About'), 'ed');
  await createPage(page('news', '/news', 'News'), 'ed');
  await publishPage('news', 'ed');
  await saveDraft(page('news', '/news', 'News (new)'), 1, 'ed');
  assert.ok('file' in (await putMedia('2026-12/logo-abc123.png', PNG)));

  const b = await exportBundle(['site', 'pages', 'collections', 'records', 'flows', 'media']);
  const json: CmsBundle = JSON.parse(JSON.stringify(b));
  assert.strictEqual(json.lupineCms, 1);
  assert.deepStrictEqual(json.pages!.map((p) => `${p.draft.id}:${p.published === 'draft' ? 'same' : p.published ? (p.published.meta as any).title : '-'}`).sort(), ['about:-', 'home:same', 'news:News']);
  assert.deepStrictEqual(json.collections!.map((c) => c.name), ['cat', 'prod']);
  assert.deepStrictEqual(json.records!.prod.map((r) => [r.id, r.name, r.cat]), [[1, 'Apple', 1]]);
  assert.deepStrictEqual(json.flows!.map((f) => f.name), ['hello']);
  assert.deepStrictEqual(json.media!.map((m) => m.name), ['2026-12/logo-abc123.png']);
  // only some parts
  const some = await exportBundle(['flows']);
  assert.ok(some.flows && !some.pages && !some.collections && !some.media);

  // an empty site
  for (const p of await listPages()) await deletePage(p.id);
  await deleteFlow('hello');
  await deleteCollection('prod', true);
  await deleteCollection('cat', true);
  await deleteMedia('2026-12/logo-abc123.png');
  await saveSite({ langs: ['en'] });

  // checked: nothing written
  const check = await importBundle(json, { write: false, user: 'ed' });
  assert.strictEqual(check.written, false);
  assert.ok(check.items.every((i) => i.action === 'add'), JSON.stringify(check.items.filter((i) => i.action !== 'add')));
  assert.deepStrictEqual(check.items.filter((i) => i.kind === 'records').map((i) => `${i.name}:${i.count}`), ['cat:2', 'prod:1']);
  assert.strictEqual((await listPages()).length, 0);
  assert.strictEqual((await allCollections()).size, 0);

  // written
  const done = await importBundle(json, { write: true, user: 'ed' });
  assert.ok(done.items.every((i) => i.action === 'add'), JSON.stringify(done.items.filter((i) => i.action !== 'add')));
  assert.deepStrictEqual((await getSite()).texts?.hi, { zh: '你好', en: 'Hi' });
  const home = await getPage('home');
  assert.strictEqual(home?.pub_rev, 1);
  const news = await getPage('news');
  assert.strictEqual((news?.published?.meta as any).title, 'News');
  assert.strictEqual((news?.draft.meta as any).title, 'News (new)');
  const about = await getPage('about');
  assert.ok(about && !about.published);
  const prods = (await listRecords((await allCollections()).get('prod')!, { expand: ['cat'] }, ed)).items as any[];
  assert.deepStrictEqual(prods.map((p) => [p.id, p.name, p.cat?.title, p.price]), [[1, 'Apple', 'Fruit', 3]]);
  // new records after the imported ones get the next ids
  assert.strictEqual(((await createRecord((await allCollections()).get('cat')!, { name: 'Nuts' }, ed)) as any).id, 3);
  assert.ok(await getFlow('hello'));
  assert.deepStrictEqual(await readMedia('2026-12/logo-abc123.png'), PNG);

  // again: kept; changed here and replaced
  const again = await importBundle(json, { write: true, user: 'ed' });
  assert.deepStrictEqual([...new Set(again.items.map((i) => i.action))], ['keep']);
  await saveDraft(page('home', '/', 'Home, changed'), home!.rev, 'ed');
  const replaced = await importBundle({ lupineCms: 1, pages: json.pages!.filter((p) => p.draft.id === 'home') }, { write: true, replace: true, user: 'ed' });
  assert.deepStrictEqual(replaced.items.map((i) => `${i.name}:${i.action}`), ['home:replace']);
  assert.strictEqual(((await getPage('home'))?.draft.meta as any).title, 'Home');

  // collections that point to each other; things that are wrong
  const cycle: CmsBundle = {
    lupineCms: 1,
    collections: [
      { name: 'xa', fields: [{ name: 'name', type: 'text' }, { name: 'b', type: 'ref', ref: 'xb' }] },
      { name: 'xb', fields: [{ name: 'name', type: 'text' }, { name: 'a', type: 'ref', ref: 'xa' }] },
      { name: 'bad name', fields: [] } as any,
    ],
    records: { xa: [{ id: 1, name: 'one', b: 1 }], xb: [{ id: 1, name: 'two', a: 1 }], nope: [{ id: 1 }] },
    flows: [{ name: 'odd', trigger: { type: 'manual' }, steps: [{ id: 'a', type: 'no.such' }] }],
    pages: [{ draft: page('home2', '/', 'Another home') }, { draft: { ...page('x', '/x', 'x'), id: '../x' } }],
  };
  const r = await importBundle(cycle, { write: true, user: 'ed' });
  const by = (name: string) => r.items.filter((i) => i.name === name).map((i) => `${i.kind}:${i.action}`).join(',');
  assert.strictEqual(by('xa'), 'collection:add,records:add');
  assert.strictEqual(by('xb'), 'collection:add,records:add');
  assert.deepStrictEqual((await allCollections()).get('xa')!.fields.map((f) => f.name), ['name', 'b']);
  assert.strictEqual(by('bad name'), 'collection:error');
  assert.strictEqual(by('nope'), 'records:error');
  assert.strictEqual(by('odd'), 'flow:error');
  assert.match(r.items.find((i) => i.name === 'home2')!.message!, /address of home/);
  assert.strictEqual(by('../x'), 'page:error');
  const xs = (await listRecords((await allCollections()).get('xa')!, { expand: ['b'] }, ed)).items as any[];
  assert.strictEqual(xs[0].b?.id, 1);

  // not a file of ours
  await assert.rejects(importBundle({ pages: [] } as any, { write: false, user: 'ed' }), /lupineCms/);
  await assert.rejects(importBundle({ lupineCms: 99 }, { write: false, user: 'ed' }), /newer/);
});

test('the site a new app starts with: every page, collection, record and flow comes in; the form runs its flow', async (t) => {
  const db = await testDb('s_');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cms-starter-'));
  apiCache.set(apiCache.KEYS.DB, db);
  apiCache.set(apiCache.KEYS.APP_DATA, { dataPath: dir } as any);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
    await fs.rm(dir, { recursive: true, force: true });
  });
  const r = await seedBundleIfEmpty(() => starterBundle());
  // (the settings of the site replace the defaults; everything else is new)
  assert.ok(r && r.items.every((i) => i.action === (i.kind === 'site' ? 'replace' : 'add')), JSON.stringify(r?.items.filter((i) => i.action !== 'add')));
  assert.deepStrictEqual([...(await allCollections()).keys()].sort(), ['article', 'doc', 'event', 'faq', 'message', 'news', 'post', 'signup', 'subscriber']);
  assert.ok((await listPages()).some((p) => p.path === '/articles/:id' && p.pub_rev > 0));
  // the header and the footer show the menus of the site: main goes to the pages by their ids (the articles and the
  // examples too), its docs open to the docs (an item for each record); footer-menu
  assert.ok(JSON.stringify((await getPage('header'))!.published).includes('"menu":"main"'));
  assert.ok(JSON.stringify((await getPage('footer'))!.published).includes('"menu":"footer-menu"'));
  const mainMenu = JSON.stringify((await getPage('main'))!.published);
  for (const page of ['home', 'about', 'articles', 'examples', 'docs-start']) assert.ok(mainMenu.includes(`"page":"${page}"`), page);
  const { route: home } = await resolveRoute({ path: '/en/' }, { headers: {}, socket: {}, locals: {} } as any, async () => null);
  const docsItem = home.menus!.main.items.find((x) => x.href === '/docs')!;
  assert.ok(docsItem.items.length >= 2 && docsItem.items.every((x) => /^\/docs\/\d+$/.test(x.href || '')), JSON.stringify(docsItem));
  assert.deepStrictEqual(home.menus!['footer-menu'].items.map((x) => x.label), ['Pages', 'Help']);
  for (const path of ['/examples', '/events', '/events/:id', '/faq', '/faq/:cat']) assert.ok((await listPages()).some((p) => p.path === path && p.pub_rev > 0), path);
  const items = (await listRecords((await allCollections()).get('article')!, {}, { user: null })).items as any[];
  assert.deepStrictEqual(items.map((x) => x.title.en), ['Welcome', 'One page, every platform', 'Data and flows']);
  // the modules: an admin adds a post (a draft), visitors don't see it until it is published; the admin's menu
  const admin = { user: { id: 'a1', name: 'Ann', roles: ['admin'] } };
  const post = (await allCollections()).get('post')!;
  const added = await runFlow((await getFlow('blog-save'))!, { input: { title: { zh: '新的', en: 'New' }, status: 'draft', date: '2026-12-16' }, who: admin });
  assert.ok(added.ok, JSON.stringify(added));
  const id = (added.output as any).id;
  const seen = async () => (await listRecords(post, { filter: { id } }, { user: null })).total;
  assert.strictEqual(await seen(), 0);
  // (pages run them for admins only)
  assert.ok(!mayRunFlow((await getFlow('blog-save'))!, { user: null }) && !mayRunFlow((await getFlow('blog-delete'))!, { user: { id: 'm1', roles: ['member'] } }));
  assert.ok(mayRunFlow((await getFlow('blog-delete'))!, admin));
  assert.ok((await runFlow((await getFlow('blog-publish'))!, { input: { id, status: 'published' }, who: admin })).ok);
  assert.strictEqual(await seen(), 1);
  const changed = await runFlow((await getFlow('blog-save'))!, { input: { id, title: { zh: '改了', en: 'Changed' } }, who: admin });
  assert.strictEqual((changed.output as any).title.en, 'Changed');
  assert.ok((await runFlow((await getFlow('blog-delete'))!, { input: { id }, who: admin })).ok);
  assert.strictEqual((await listRecords(post, { filter: { id } }, { user: null, editor: true })).total, 0);
  const menu = await adminMenuOf({ id: 'a1', roles: ['admin'] });
  assert.deepStrictEqual(menu.map((m) => m.path), ['/manage/blog', '/manage/news', '/manage/docs', '/manage/articles']);
  assert.deepStrictEqual(await adminMenuOf({ id: 'm1', roles: ['member'] }), []);
  // a page of the admin's menu is for admins (no access of its own)
  const manage = (await getPage('blog-manage'))!.published!;
  assert.deepStrictEqual(accessOf(manage), { roles: ['admin'] });
  const contact = (await getFlow('contact'))!;
  const bad = await runFlow(contact, { input: { name: 'Ann', email: 'nope' }, who: { user: null } });
  assert.strictEqual(bad.code, 'invalid');
  const good = await runFlow(contact, { input: { name: 'Ann', email: 'ann@x.io', text: 'Hello' }, who: { user: null } });
  assert.strictEqual((good.output as any).name, 'Ann');
  // the blog: tags (a page of each), words looked for, comments that wait for an admin, the sitemap and RSS, the newsletter
  const req = { headers: { host: 'site.test' }, socket: {}, locals: {} } as any;
  const blog = async (q: string) => (await resolveRoute({ path: `/en/blog${q}` }, req, async () => null)).route.data as any;
  const all = await blog('');
  assert.ok(all.tags.some((x: any) => x.tags === 'design' && x.n === 3), JSON.stringify(all.tags));
  assert.deepStrictEqual((await blog('?tag=data')).list.items.map((x: any) => x.id).sort(), [3, 4]);
  assert.deepStrictEqual((await blog('?q=landing')).list.items.map((x: any) => x.id), [2]);
  assert.strictEqual((await blog('?q=nothing-like-it')).list.items.length, 0);
  const postPage = (await resolveRoute({ path: '/en/blog/4' }, req, async () => null)).route;
  assert.deepStrictEqual((postPage.data as any).record.tags, ['data', 'flows']);
  assert.ok(JSON.stringify(postPage).includes('"Comments"'));
  assert.strictEqual(post.comments?.moderate, true);
  const map = await sitemapXml(req);
  assert.ok(map.includes('http://site.test/blog/8') && map.includes('http://site.test/en/news/1'), map.slice(0, 400));
  const rss = (await rssXml(req))!;
  assert.ok(rss.includes('<link>http://site.test/blog/1</link>') && rss.includes('<description>服务器先渲染'), rss.slice(0, 600));
  const subscribe = (await getFlow('subscribe'))!;
  assert.ok(mayRunFlow(subscribe, { user: null }));
  assert.strictEqual((await runFlow(subscribe, { input: { email: 'nope' }, who: { user: null } })).code, 'invalid');
  for (const email of ['Ann@X.io', ' ann@x.io ']) assert.ok((await runFlow(subscribe, { input: { email, lang: 'en' }, who: { user: null } })).ok);
  const subscribers = (await listRecords((await allCollections()).get('subscriber')!, {}, { user: null, editor: true })).items as any[];
  assert.deepStrictEqual(subscribers.map((x) => [x.email, x.lang]), [['ann@x.io', 'en']]);
  // (only the editors see who subscribed)
  await assert.rejects(listRecords((await allCollections()).get('subscriber')!, {}, { user: null }));
  // the examples: signups (checks, a number in turn), their count after each write, the numbers of /examples, and
  // closing the events that are over
  hookFlows();
  autoRunJobs(false);
  const visitor = { user: null };
  const signup = (await getFlow('signup'))!;
  const first = await runFlow(signup, { input: { event: 2, name: 'Ann', email: 'ann@x.io' }, who: visitor });
  assert.deepStrictEqual(first.output, { ticket: 'E2-001', left: 1 });
  const twice = await runFlow(signup, { input: { event: 2, name: 'Ann', email: 'ann@x.io' }, who: visitor });
  assert.deepStrictEqual(Object.keys(twice.errors || {}), ['email']);
  assert.ok((await runFlow(signup, { input: { event: 2, name: 'Bob', email: 'bob@x.io' }, who: visitor })).ok);
  const full = await runFlow(signup, { input: { event: 2, name: 'Cy', email: 'cy@x.io' }, who: visitor });
  assert.deepStrictEqual(Object.keys(full.errors || {}), ['event']);
  const closed = await runFlow(signup, { input: { event: 3, name: 'Cy', email: 'cy@x.io' }, who: visitor });
  assert.deepStrictEqual(Object.keys(closed.errors || {}), ['event']);
  await runJobs();
  const events = (await allCollections()).get('event')!;
  const taken = (await listRecords(events, { sort: ['id'] }, visitor)).items.map((x: any) => x.taken);
  assert.deepStrictEqual(taken, [0, 2, 0]);
  const stats = await runFlow((await getFlow('site-stats'))!, { input: {}, mode: 'init', who: visitor });
  assert.deepStrictEqual(stats.output, { articles: 3, events: 2, signups: 2, questions: 6, messages: 1 });
  const old = (await createRecord(events, { title: { en: 'Old' }, date: '2020-01-01', seats: 5 }, ed)) as any;
  assert.strictEqual(old.open, true);
  // its day is over: no signups, nothing has to close it; it isn't counted as open
  assert.deepStrictEqual(Object.keys((await runFlow(signup, { input: { event: old.id, name: 'Dee', email: 'dee@x.io' }, who: visitor })).errors || {}), ['event']);
  assert.strictEqual(((await runFlow((await getFlow('site-stats'))!, { input: {}, mode: 'init', who: visitor })).output as any).events, 2);
  // the day itself still takes them
  const today = (await createRecord(events, { title: { en: 'Today' }, date: new Date().toLocaleDateString('sv'), seats: 5 }, ed)) as any;
  assert.ok((await runFlow(signup, { input: { event: today.id, name: 'Dee', email: 'dee@x.io' }, who: visitor })).ok);
  // started once only (the same answer, nothing written again)
  const pages = (await listPages()).length;
  assert.strictEqual(await seedBundleIfEmpty(() => starterBundle()), r);
  assert.strictEqual((await listPages()).length, pages);
});
