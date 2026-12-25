// The pages of a pack (lupine-cms app-pack build): what goes in (the pages everybody may see and what they show, the
// languages chosen), the file (its bytes not plain, a change found), and the app that finds a page in it: a page that
// needs nothing of the server comes whole at once; the others ask page-data only for what the server has; a page that
// isn't in the pack is the server's.
import test from 'node:test';
import assert from 'node:assert';
import zlib from 'node:zlib';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { apiCache } from 'lupine.api';
import { saveDraft, getPage, publishPage } from './store';
import {
  addApp, appPackFile, appPackReport, appPackUpdate, appPackVersion, buildAppPack, countDownload, deleteAppPack, flushAppPackSeen, mayChangePacks,
  noteEditor, packAdmins, planAppPack, putAppPack, releasePreview, rollbackAppPack, setAppPackKeep, setAppPackMin, setPackAdmins, setPreviewCode,
  withdrawAppPack,
} from './app-packs';
import { CmsNode, newDoc, PageDoc } from '../shared/model';
import type { CmsBundle } from '../shared/bundle';
import './flow-actions';
import { cmsTestSite } from './testing';
import { appPackEntries } from './app-pack';
import { putMedia } from './media';
import { localMediaStore, mediaStore } from './media-store';
import { keepPlans, planData } from './page-plans';
import { getCollection, saveCollection } from './collections';
import { deleteFlow, saveFlow } from './flows';
import { makePack, readPack } from '../static/pack.mjs';
import { packedPage, setCmsPack } from '../render/pack';

const node = (id: string, type: string, props: { [k: string]: unknown } = {}, slots?: { [k: string]: CmsNode[] }): CmsNode => ({ id, type, props: props as any, ...(slots ? { slots } : {}) });
const doc = (id: string, kind: PageDoc['kind'], path: string | undefined, children: CmsNode[], more: Partial<PageDoc> = {}) => {
  const d = { ...newDoc(id, kind, path), root: node('root', kind === 'menu' ? 'MenuRoot' : 'Page', {}, { default: children }), ...more } as PageDoc;
  return { draft: d, published: 'draft' as const };
};
const req: any = { headers: { host: 'app.example.com' }, socket: { remoteAddress: '10.0.0.9' }, locals: { cookies: () => ({ get: (_k: string, d: string) => d }) } };
const origin = 'https://app.example.com';

test('app-pack: what goes in, the file, the pages of an app', async (t) => {
  const bundle: CmsBundle = {
    lupineCms: 1,
    site: { langs: ['en', 'zh'], defaultFrame: 'site' },
    collections: [
      {
        name: 'post',
        titleField: 'title',
        fields: [{ name: 'title', type: 'text' }],
        access: { list: [{ roles: ['public'] }], get: [{ roles: ['public'] }] },
      },
    ],
    records: { post: [{ id: 1, title: 'First' }, { id: 2, title: 'Second' }] },
    pages: [
      doc('site', 'frame', undefined, [node('m', 'Menu', { menu: 'main' }), node('slot', 'Outlet'), { id: 'f', type: '$ref', ref: 'footer' } as CmsNode]),
      doc('footer', 'global', undefined, [node('ft', 'Text', { text: '© us' }), node('fi', 'Image', { src: '/api/cms/media/2026-12/logo-ab12cd.png' })]),
      doc('mega', 'global', undefined, [node('mt', 'Text', { text: 'Mega' })]),
      doc('unused', 'global', undefined, [node('ut', 'Text', { text: 'nobody shows me' })]),
      doc('main', 'menu', undefined, [
        node('i1', 'MenuItem', { label: 'Home', to: 'page', page: 'home' }),
        node('i2', 'MenuItem', { label: 'Posts', to: 'page', page: 'posts', panel: 'mega' }),
        node('i3', 'MenuItem', { label: 'Secret', to: 'page', page: 'secret' }),
        node('i4', 'MenuItem', { label: 'Members', to: 'page', page: 'posts', show: 'members' }),
      ]),
      doc('cats', 'menu', undefined, [node('c1', 'MenuItem', { label: 'Posts', to: 'records', collection: 'post', recordPage: 'post' })]),
      doc('home', 'page', '/', [node('h', 'Text', { text: 'Hi {{hello}}' }), node('hi', 'Image', { src: '/api/cms/media/2026-12/gone-x1.jpg' })], { data: { hello: { from: 'static', value: 'there' } } }),
      { draft: { ...doc('zh:home', 'page', undefined, [node('h', 'Text', { text: '你好' })]).draft }, published: 'draft' as const },
      doc('posts', 'page', '/posts', [node('l', 'List', { items: '{{list.items}}' }), node('cm', 'Menu', { menu: 'cats' })], { data: { list: { from: 'collection', collection: 'post' } } }),
      doc('post', 'page', '/p/:id', [node('pt', 'Text', { text: '{{post.title}}' })], { data: { post: { from: 'collection', collection: 'post', id: '{{params.id}}', notFound: true } as any } }),
      doc('contact', 'page', '/contact', [node('fm', 'Form', { collection: 'post' })]),
      doc('secret', 'page', '/secret', [node('st', 'Text', { text: 'members only' })], { access: { login: true } }),
      doc('404', 'page', undefined, [node('nf', 'Text', { text: 'Not here' })]),
    ],
  };
  const site = await cmsTestSite(bundle, { host: 'app.example.com' });
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cms-pack-media-'));
  apiCache.set(apiCache.KEYS.APP_DATA, { dataPath: dir } as any);
  t.after(async () => {
    await site.close();
    await fs.rm(dir, { recursive: true, force: true });
  });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  assert.ok(!('error' in (await putMedia('2026-12/logo-ab12cd.png', png))));

  // what goes in: the pages everybody may see, their frame, blocks, menus and what those open; the copies of the languages
  const all = await appPackEntries({ app: 'demo', version: 3 });
  assert.deepStrictEqual(Object.keys(all.boot.docs), ['404', 'cats', 'contact', 'footer', 'home', 'main', 'mega', 'post', 'posts', 'site', 'zh:home']);
  assert.strictEqual(all.boot.docs.cats, 'menu');
  assert.deepStrictEqual(all.left, [{ id: 'secret', path: '/secret', why: 'access' }]);
  assert.strictEqual(all.boot.version, 3);
  assert.ok(all.boot.routes.some((r) => r.path === '/secret'), 'every path: a page not in the pack is the server’s');
  // the pictures they show (the CLI downloads them): those the site has
  assert.deepStrictEqual(all.media, [{ name: '2026-12/logo-ab12cd.png', size: png.length }]);
  assert.deepStrictEqual(all.boot.media, { '2026-12/logo-ab12cd.png': png.length });
  assert.deepStrictEqual(all.mediaLeft, [{ name: '2026-12/gone-x1.jpg', why: 'missing' }]);
  assert.deepStrictEqual((await appPackEntries({ app: 'demo', media: false })).media, []);
  const some = await appPackEntries({ app: 'demo', include: ['/', '/p/*'], exclude: ['/p/*'], langs: ['en'] });
  assert.deepStrictEqual(Object.keys(some.boot.docs), ['404', 'footer', 'home', 'main', 'mega', 'site']);
  assert.deepStrictEqual(
    some.left.map((l) => `${l.id} ${l.why}`).sort(),
    ['contact not_included', 'post excluded', 'posts not_included', 'secret access'],
  );

  // the file: a pack of its entries, not plain; a byte changed is found
  const bytes = makePack('demo', all.entries, (b) => zlib.deflateRawSync(b));
  assert.ok(!Buffer.from(bytes).includes(Buffer.from('MenuItem')), 'the JSON is not plain');
  const pack = readPack(bytes, (b) => zlib.inflateRawSync(b));
  assert.strictEqual(pack.name, 'demo');
  assert.deepStrictEqual(JSON.parse(pack.text('d/home')!).id, 'home');
  assert.strictEqual(pack.text('d/secret'), null);
  const broken = Uint8Array.from(bytes);
  broken[broken.length - 3] ^= 1;
  assert.throws(() => readPack(broken, (b) => zlib.inflateRawSync(b)).text(pack.names().at(-1)!), /broken pack/);
  assert.throws(() => readPack(new Uint8Array(20), (b) => b), /not a pack/);

  setCmsPack({ read: (name) => pack.text(name) });
  t.after(() => setCmsPack(null));
  // the site keeps what the pages need by its id (the pack of the CLI, released or not); the app sends only the id
  const ask = async (q: any) => (await planData(q, req, async () => null))!;
  assert.strictEqual(await planData({ plan: all.boot.plans.posts, path: '/posts' }, req, async () => null), null, 'not kept yet');
  await keepPlans(all.plans);
  assert.strictEqual(all.boot.plans['zh:posts'], undefined, 'the same in every language: once');

  // a page that needs nothing of the server: whole at once (its frame, blocks, menus for this visitor, static data)
  const home = packedPage({ path: '/' }, true)!;
  assert.ok(home && !home.ask);
  const h = (await home.finish(null, null, origin)).route;
  assert.strictEqual(h.page?.id, 'home');
  assert.strictEqual(h.frame?.id, 'site');
  assert.deepStrictEqual(Object.keys(h.globals).sort(), ['footer', 'mega']);
  assert.deepStrictEqual(h.data, { hello: 'there' });
  assert.deepStrictEqual(
    h.menus!.main.items.map((i) => `${i.label} ${i.href ?? '-'}${i.active ? ' *' : ''}`),
    ['Home / *', 'Posts /posts'],
    'not the page only for some, not the item for members',
  );
  // a member (the app knows who): their item too
  const hm = (await home.finish(null, { id: 'm1', name: 'Mo', roles: [] }, origin)).route;
  assert.deepStrictEqual(hm.menus!.main.items.map((i) => i.label), ['Home', 'Posts', 'Members']);
  assert.strictEqual(hm.user?.name, 'Mo');
  // the app doesn't know who is signed in: it asks
  assert.deepStrictEqual(packedPage({ path: '/' }, false)!.ask, { plan: all.boot.plans.home, path: '/', lang: 'en', params: {} });
  assert.deepStrictEqual((await ask(packedPage({ path: '/' }, false)!.ask)).data, { hello: 'there' });
  // the copy of a language
  const zh = (await packedPage({ path: '/zh' }, true)!.finish(null, null, origin)).route;
  assert.strictEqual(zh.page?.id, 'zh:home');
  assert.strictEqual(zh.lang, 'zh');

  // data of the server: one request, its data sources, the menu of records; then the page with them
  const posts = packedPage({ path: '/posts?page=1' }, true)!;
  assert.deepStrictEqual(posts.ask, { plan: all.boot.plans.posts, path: '/posts', lang: 'en', params: { page: '1' } });
  const plan = all.plans.get(all.boot.plans.posts)!;
  assert.deepStrictEqual([Object.keys(plan.sources), plan.menus], [['list'], ['cats']]);
  const p = (await posts.finish(await ask(posts.ask), null, origin)).route;
  assert.deepStrictEqual((p.data.list as any).items.map((x: any) => x.title).sort(), ['First', 'Second']);
  assert.deepStrictEqual(p.menus!.cats.items[0].items.map((i) => i.label).sort(), ['First', 'Second']);
  assert.deepStrictEqual(p.menus!.main.items.find((i) => i.label === 'Posts')?.active, true);
  // a form: the fields of its collection come with it
  const contact = packedPage({ path: '/contact' }, true)!;
  assert.deepStrictEqual(all.plans.get(contact.ask!.plan)!.forms, [{ collection: 'post' }]);
  assert.ok((await contact.finish(await ask(contact.ask), null, origin)).route.collections?.post);
  // a record by the address; one that isn't there: the page 404 of the pack
  const one = packedPage({ path: '/p/2' }, true)!;
  assert.strictEqual(((await one.finish(await ask(one.ask), null, origin)).route.data.post as any)?.title, 'Second');
  const none = packedPage({ path: '/p/99' }, true)!;
  const nf = (await none.finish(await ask(none.ask), null, origin)).route;
  assert.strictEqual(nf.status, 404);
  assert.strictEqual(nf.page?.id, '404');

  // an expression of a visitor's own is not taken, whatever comes with it
  for (const q of [{}, { plan: 'x' }, { plan: 'f'.repeat(32) }, { sources: { a: { from: 'static', value: { $expr: '1 + 1' } } } }]) assert.strictEqual(await planData(q as any, req, async () => null), null);
  const extra: any = await planData({ ...home.ask, plan: all.boot.plans.home, sources: { a: { from: 'static', value: 1 } }, forms: [{ collection: 'post' }] } as any, req, async () => null);
  assert.deepStrictEqual([extra.data, extra.collections], [{ hello: 'there' }, undefined]);

  // the collection needs a value that the form of the pack doesn't give: the page is outdated, until a pack is made of it
  const def = (await getCollection('post'))!;
  const fields = [...def.fields, { name: 'phone', type: 'text' as const, required: true }];
  await saveCollection({ ...def, fields, access: { ...def.access, create: [{ roles: ['public'], fields: ['title'] }] } }, 1, 'ed');
  assert.ok(await ask(contact.ask), 'a value that visitors may not write is not missing');
  await saveCollection({ ...def, fields, access: { ...def.access, create: [{ roles: ['public'] }] } }, 2, 'ed');
  assert.strictEqual(await planData(contact.ask!, req, async () => null), null);
  assert.ok(await planData(posts.ask!, req, async () => null), 'the other pages go on');
  assert.deepStrictEqual(contact.outdated(null).route, { status: 200, lang: 'en', path: '/contact', params: {}, globals: {}, data: {}, user: null, outdated: true });
  await keepPlans((await appPackEntries({ app: 'demo', version: 4 })).plans);
  assert.ok(await planData(contact.ask!, req, async () => null), 'released again as it is: the editors know');

  // not in the pack: the server's (only for some; a path the pack doesn't know, a newer page)
  assert.strictEqual(packedPage({ path: '/secret' }, true), undefined);
  assert.strictEqual(packedPage({ path: '/new-page' }, true), undefined);
  // a page by its id (CmsView)
  assert.strictEqual((await packedPage({ id: 'home' }, true)!.finish(null, null, origin)).route.page?.id, 'home');
  // a pack of a newer lupine.cms: not used
  setCmsPack({ read: (name) => (name === 'boot' ? JSON.stringify({ ...all.boot, format: 99 }) : pack.text(name)) });
  const errors: string[] = [];
  const error = console.error;
  console.error = (m: string) => void errors.push(m);
  try {
    assert.strictEqual(packedPage({ path: '/' }, true), undefined);
  } finally {
    console.error = error;
  }
  assert.match(errors[0], /newer lupine.cms/);
});

test('app-pack: released packs, what apps are told, withdrawn, min, the pages changed since', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cms-packs-'));
  const site = await cmsTestSite({ lupineCms: 1, site: { langs: ['en'] }, pages: [doc('home', 'page', '/', [node('h', 'Text', { text: 'Hi' })]), doc('about', 'page', '/about', [])] });
  apiCache.set(apiCache.KEYS.APP_DATA, { dataPath: dir } as any);
  t.after(async () => {
    await site.close();
    await fs.rm(dir, { recursive: true, force: true });
  });
  const made = async (version: number, name = 'shop') => {
    const e = await appPackEntries({ app: name, version });
    return Buffer.from(makePack(name, e.entries, (b) => zlib.deflateRawSync(b)));
  };

  assert.deepStrictEqual(await appPackUpdate('shop', 0), { app: 'shop', latest: null, min: 0 });
  const v1 = await made(1);
  const r1 = await putAppPack('shop', v1, 'ed');
  assert.strictEqual(r1.sha256, crypto.createHash('sha256').update(v1).digest('hex'));
  assert.deepStrictEqual(await putAppPack('shop', v1, 'ed'), r1, 'the same file again: nothing changes');
  await assert.rejects(putAppPack('shop', await made(1), 'ed'), /released already/, 'another file of the same version');
  await assert.rejects(putAppPack('cafe', v1, 'ed'), /not of cafe/);
  await assert.rejects(putAppPack('shop', Buffer.from('nope'), 'ed'), /Not a pack/);
  await assert.rejects(putAppPack('../x', v1, 'ed'), /The name of an app/);
  const v3 = await made(3);
  await putAppPack('shop', v3, 'ed');
  await assert.rejects(putAppPack('shop', await made(2), 'ed'), /must be newer/);

  // what an app is told, the file it downloads
  const u = await appPackUpdate('shop', 1, 'device-0001');
  assert.deepStrictEqual(u.latest && { version: u.latest.version, size: u.latest.size, url: u.latest.url }, { version: 3, size: v3.length, url: '/api/cms/app/pack/shop/3' });
  assert.deepStrictEqual((await mediaStore().get((await appPackFile('shop', 3))!.key))!.data, v3);
  assert.strictEqual(await appPackFile('shop', 2), null);
  assert.strictEqual(await appPackFile('../shop', 3), null);
  await appPackUpdate('shop', 3, 'device-0002');
  await appPackUpdate('shop', 3, 'device-0002');
  await flushAppPackSeen();

  // withdrawn: the one before is the latest again; min
  await withdrawAppPack('shop', 3, true);
  assert.strictEqual((await appPackUpdate('shop', 1)).latest?.version, 1);
  assert.strictEqual(await appPackFile('shop', 3), null);
  await withdrawAppPack('shop', 3, false);
  await setAppPackMin('shop', 3);
  assert.strictEqual((await appPackUpdate('shop', 1)).min, 3);

  // the report: devices of each version; pages published since the latest pack
  const home = (await getPage('home'))!;
  await saveDraft({ ...home.draft, meta: { title: 'Changed' } }, home.rev, 'ed');
  await publishPage('home', 'ed');
  const report = await appPackReport('shop');
  assert.deepStrictEqual(report.versions.map((v) => `${v.version}:${v.devices}`), ['3:1', '1:1']);
  assert.deepStrictEqual(report.changes, { version: 3, changed: ['home'], removed: [], added: [] });

  // a site with a key (CMS_PACK_KEY): only packs made with it (LCP2); one without a key or with another is refused
  const keyed = async (version: number, key: string, name = 'kshop') => {
    const e = await appPackEntries({ app: name, version });
    return Buffer.from(makePack(name, e.entries, (b) => zlib.deflateRawSync(b), { key }));
  };
  const before = process.env.CMS_PACK_KEY;
  process.env.CMS_PACK_KEY = 'the-key-of-the-site';
  try {
    await assert.rejects(putAppPack('kshop', await made(1, 'kshop'), 'ed'), /packs with a key/);
    await assert.rejects(putAppPack('kshop', await keyed(1, 'another-key'), 'ed'), /broken/);
    const k1 = await keyed(1, 'the-key-of-the-site');
    assert.strictEqual((await putAppPack('kshop', k1, 'ed')).version, 1);
    assert.strictEqual(readPack(new Uint8Array(k1), (b) => zlib.inflateRawSync(b), 'the-key-of-the-site').keyed, true);
    assert.throws(() => readPack(new Uint8Array(k1), (b) => zlib.inflateRawSync(b)), /needs its key/);
    // with a key, a pack made without one (not encrypted) is not read either
    const plain = new Uint8Array(await made(2, 'kshop'));
    assert.throws(() => readPack(plain, (b) => zlib.inflateRawSync(b), 'the-key-of-the-site'), /has no key/);
    assert.ok((await appPackReport('kshop')).changes, 'the report reads it with the key');
  } finally {
    if (before === undefined) delete process.env.CMS_PACK_KEY;
    else process.env.CMS_PACK_KEY = before;
  }
});

test('app-pack: made in the designer, previews with a code, rollback, delete, the files kept, downloads, who may change', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cms-packs-admin-'));
  const site = await cmsTestSite({ lupineCms: 1, site: { langs: ['en'] }, pages: [doc('home', 'page', '/', [node('h', 'Text', { text: 'Hi' })]), doc('about', 'page', '/about', [])] });
  apiCache.set(apiCache.KEYS.APP_DATA, { dataPath: dir } as any);
  const before = process.env.CMS_PACK_KEY;
  delete process.env.CMS_PACK_KEY;
  t.after(async () => {
    if (before === undefined) delete process.env.CMS_PACK_KEY;
    else process.env.CMS_PACK_KEY = before;
    await site.close();
    await fs.rm(dir, { recursive: true, force: true });
  });
  const publish = async (text: string) => {
    const home = (await getPage('home'))!;
    await saveDraft({ ...home.draft, root: { ...home.draft.root, slots: { default: [node('h', 'Text', { text })] } } }, home.rev, 'ed');
    await publishPage('home', 'ed');
  };
  const homeOf = async (version: number) => {
    const f = localMediaStore().localPath!((await appPackFile('demo', version))!.key)!;
    const p = readPack(new Uint8Array(await fs.readFile(f)), (b) => zlib.inflateRawSync(b));
    return JSON.stringify(JSON.parse(p.text('d/home')!).root);
  };
  const latest = async (have = 0, o = {}) => (await appPackUpdate('demo', have, undefined, o)).latest?.version || 0;
  const kept = (version: number) => fs.stat(path.join(dir, 'cms-packs', 'demo', `${version}.lcp`)).then(() => true, () => false);

  // an app added here, its first pack made from the pages published now
  await addApp('demo', { langs: ['en'] });
  await assert.rejects(addApp('demo'), /there already/);
  const plan = await planAppPack('demo');
  assert.deepStrictEqual([plan.version, plan.pages > 0, plan.keyId, plan.keyChanged, plan.changes], [1, true, '', false, null]);
  const v1 = await buildAppPack('demo', 'ed', { note: 'first' });
  assert.deepStrictEqual([v1.version, v1.how, v1.note, v1.by, v1.keyId], [1, 'admin', 'first', 'ed', '']);
  assert.strictEqual(await latest(), 1);
  await publish('Hi again');
  assert.deepStrictEqual((await planAppPack('demo')).changes, { version: 1, changed: ['home'], removed: [], added: [] });

  // a preview: only apps with the code get it (a wrong code: the release; 10 wrong an hour: no more tries)
  const v2 = await buildAppPack('demo', 'ed', { preview: true, must: true });
  assert.strictEqual(v2.preview, true);
  assert.strictEqual((await appPackUpdate('demo', 1)).min, 0, 'must is not for previews');
  assert.strictEqual(await latest(1), 1);
  for (const bad of ['1234', '12x-456', 'abc']) await assert.rejects(setPreviewCode('demo', bad), /6 to 20/);
  assert.deepStrictEqual(await appPackUpdate('demo', 1, 'device-aaaa', { preview: 'abc12345', who: '10.0.0.1' }), { app: 'demo', latest: (await appPackUpdate('demo', 1)).latest, min: 0, preview: false }, 'no code set yet');
  await setPreviewCode('demo', 'abc12345');
  const p = await appPackUpdate('demo', 1, 'device-aaaa', { preview: 'abc12345', who: '10.0.0.1' });
  assert.deepStrictEqual([p.latest?.version, p.latest?.preview, p.preview], [2, true, true]);
  // its file: with the code only
  assert.match(p.latest!.url, /\/2\?preview=abc12345$/);
  assert.strictEqual(await appPackFile('demo', 2), null);
  assert.strictEqual(await appPackFile('demo', 2, { preview: '0001', who: '10.0.9.9' }), null);
  assert.ok(await appPackFile('demo', 2, { preview: 'abc12345', who: '10.0.9.9' }));
  assert.ok(await appPackFile('demo', 1));
  assert.deepStrictEqual([await latest(1, { preview: '9999', who: '10.0.0.2' }), (await appPackUpdate('demo', 1, undefined, { preview: '9999', who: '10.0.0.2' })).preview], [1, false]);
  for (let i = 0; i < 10; i++) await appPackUpdate('demo', 1, `device-b${i}xxx`, { preview: '0000', who: '10.0.0.3' });
  assert.strictEqual((await appPackUpdate('demo', 1, 'device-cccc', { preview: 'abc12345', who: '10.0.0.3' })).preview, false, 'another device from the same address: no more tries');
  assert.strictEqual((await appPackUpdate('demo', 1, 'device-cccc', { preview: 'abc12345', who: '10.0.0.4' })).preview, true);
  const r = await appPackReport('demo', true);
  assert.deepStrictEqual([r.latest, r.preview, r.previewCode], [1, 2, 'abc12345']);
  assert.strictEqual('previewCode' in (await appPackReport('demo')), false, 'the code only for those who may change packs');

  // the preview made the release: the same file
  await releasePreview('demo', 2);
  assert.deepStrictEqual([await latest(1), (await appPackUpdate('demo', 1)).latest?.preview], [2, undefined]);
  await assert.rejects(releasePreview('demo', 2), /not a preview/);

  // rollback: the pages of 1 as a new version (3), 2 withdrawn; must: the oldest allowed
  const v3 = await rollbackAppPack('demo', 1, 'ed', { withdraw: [2], must: true });
  assert.deepStrictEqual([v3.version, v3.how, v3.from], [3, 'rollback', 1]);
  assert.strictEqual(await homeOf(3), await homeOf(1));
  assert.deepStrictEqual([await latest(1), (await appPackUpdate('demo', 1)).min, await appPackFile('demo', 2)], [3, 3, null]);
  const d3 = await appPackVersion('demo', 3);
  assert.deepStrictEqual([d3.before, d3.changes?.changed], [2, ['home']], 'against 2 (withdrawn, kept)');
  assert.ok(d3.pages?.some((x) => x.id === 'home' && x.path === '/'));

  // delete: not the release apps get now; the record stays, the file goes, no rollback to it
  await assert.rejects(deleteAppPack('demo', 3, 'ed'), /what apps get now/);
  await deleteAppPack('demo', 1, 'ed');
  assert.deepStrictEqual([await appPackFile('demo', 1), await kept(1)], [null, false]);
  assert.strictEqual((await appPackReport('demo')).versions.find((v) => v.version === 1)?.deleted?.by, 'ed');
  await assert.rejects(rollbackAppPack('demo', 1, 'ed'), /not kept/);

  // the files kept: the newest 2 releases (previews and deleted ones aside), the versions devices use, the previews newer
  // than the release
  await appPackUpdate('demo', 3, 'device-0003');
  await flushAppPackSeen();
  await setAppPackKeep('demo', 2);
  await assert.rejects(setAppPackKeep('demo', 0), /1 to 100/);
  await publish('Four');
  await buildAppPack('demo', 'ed'); // 4
  await publish('Five');
  await buildAppPack('demo', 'ed', { preview: true }); // 5
  await publish('Six');
  await buildAppPack('demo', 'ed'); // 6
  await publish('Seven');
  await buildAppPack('demo', 'ed', { preview: true }); // 7
  const files = await Promise.all([1, 2, 3, 4, 5, 6, 7].map(kept));
  assert.deepStrictEqual(files, [false, false, true, true, false, true, true], '2: not kept; 3: a device has it; 5: an older preview');
  const rep = await appPackReport('demo', true);
  assert.deepStrictEqual(rep.versions.map((v) => `${v.version}${v.pruned ? 'p' : ''}${v.deleted ? 'd' : ''}`), ['7', '6', '5p', '4', '3', '2p', '1d']);
  await assert.rejects(rollbackAppPack('demo', 2, 'ed'), /not kept/);

  // downloads: started (from the first byte) and done (to the last), by day
  countDownload('demo', 6, 100, '');
  countDownload('demo', 6, 100, 'bytes=50-');
  countDownload('demo', 6, 100, 'bytes=0-49');
  countDownload('demo', 6, 100, 'bytes=10-20');
  assert.deepStrictEqual((await appPackReport('demo')).versions.filter((v) => v.version === 6).map((v) => [v.started, v.downloads]), [[2, 2]], 'before it is written too');
  await flushAppPackSeen();
  const after = await appPackReport('demo');
  assert.deepStrictEqual([after.versions.find((v) => v.version === 6)?.downloads, after.daily.map((d) => d.done)], [2, [2]]);
  assert.strictEqual((await appPackVersion('demo', 6)).daily[0]?.done, 2);

  // another key: the designer asks first (key_changed); confirmed, it is released
  process.env.CMS_PACK_KEY = 'a-new-key';
  assert.strictEqual((await planAppPack('demo')).keyChanged, true);
  await assert.rejects(buildAppPack('demo', 'ed'), /not the one of the latest pack/);
  const v8 = await buildAppPack('demo', 'ed', { confirmKey: true });
  assert.deepStrictEqual([v8.version, v8.keyChanged, v8.keyId?.length], [8, true, 8]);
  assert.strictEqual((await planAppPack('demo')).keyChanged, false);
  const v9 = await rollbackAppPack('demo', 6, 'ed');
  assert.deepStrictEqual([v9.version, v9.keyId], [9, v8.keyId], 'the pages of a pack without the key, made again with it');
  delete process.env.CMS_PACK_KEY;

  // who may change packs: devadmin, and the editors devadmin ticks (the site knows them when they open App packs)
  const ed = { id: 'e1', name: 'Ed', roles: ['editor'] };
  const dev = { id: 'root', name: 'Root', roles: ['devadmin'] };
  assert.deepStrictEqual([await mayChangePacks(dev), await mayChangePacks(ed)], [true, false]);
  await noteEditor(ed);
  await noteEditor(dev);
  assert.deepStrictEqual((await packAdmins()).editors.map((e) => `${e.id}:${e.name}`), ['e1:Ed']);
  await setPackAdmins(['e1', 'e1', '']);
  assert.deepStrictEqual([(await packAdmins()).admins, await mayChangePacks(ed)], [['e1'], true]);
});

test('app-pack: a form of an old pack and its flow; what a pack may hold', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cms-packs-'));
  const flow = (fields: string[], more: any[] = []) => ({ name: 'order', trigger: { type: 'form' as const }, access: { roles: ['public'] }, steps: [{ id: 'need', type: 'check.required', opts: { fields } }, ...more] });
  const button = { id: 'b', type: 'Button', props: { text: 'Call me' }, events: { press: [{ action: 'flow.run', flow: 'order', input: { name: 'x', phone: '{{state.p}}' } }] } } as CmsNode;
  const form = node('f', 'Form', { collection: 'orders', flow: 'order', extra: { items: [] } }, { default: [node('f1', 'FormField', { field: 'name' })] });
  const site = await cmsTestSite({
    lupineCms: 1,
    site: { langs: ['en'] },
    collections: [{ name: 'orders', fields: [{ name: 'name', type: 'text' }] }],
    flows: [flow(['name', 'items'])],
    pages: [doc('buy', 'page', '/buy', [form]), doc('call', 'page', '/call', [button])],
  } as any);
  apiCache.set(apiCache.KEYS.APP_DATA, { dataPath: dir } as any);
  t.after(async () => {
    await site.close();
    await fs.rm(dir, { recursive: true, force: true });
  });
  const v = await buildAppPack('shop', 'ed');
  const pack = readPack(new Uint8Array((await mediaStore().get(`packs/shop/${v.version}.lcp`))!.data), (b) => zlib.inflateRawSync(b));
  const boot = JSON.parse(pack.text('boot')!);
  const ok = async (id: string) => !!(await planData({ plan: boot.plans[id], path: '/' }, req, async () => null));
  assert.deepStrictEqual([await ok('buy'), await ok('call')], [true, true]);
  // the flow needs a phone now: the form doesn't give it, the button does
  await saveFlow(flow(['name', 'items', 'phone']) as any, 1, 'ed');
  assert.deepStrictEqual([await ok('buy'), await ok('call')], [false, true]);
  // needed only sometimes: the form may go on
  await saveFlow({ ...flow(['name', 'items'], [{ id: 'p', type: 'check.required', when: '{{ input.call }}', opts: { fields: ['phone'] } }]) } as any, 2, 'ed');
  assert.deepStrictEqual([await ok('buy'), await ok('call')], [true, true]);
  await deleteFlow('order');
  assert.deepStrictEqual([await ok('buy'), await ok('call')], [false, false]);

  // a file made by hand: the name of its app, its docs, its plans
  const send = (change: (e: [string, any][]) => [string, any][]) => {
    const e: [string, any][] = pack.names().map((n) => [n, n === 'boot' ? { ...boot, version: 9 } : JSON.parse(pack.text(n)!)]);
    return putAppPack('shop', Buffer.from(makePack('shop', change(e).map(([k, x]) => [k, JSON.stringify(x)] as [string, string]), (b) => zlib.deflateRawSync(b))), 'ed');
  };
  const inBoot = (more: object) => (e: [string, any][]) => e.map(([k, x]) => [k, k === 'boot' ? { ...x, ...more } : x] as [string, any]);
  await assert.rejects(send(inBoot({ app: 'x/../../y' })), /not of shop/);
  await assert.rejects(send(inBoot({ format: 1 })), /older lupine.cms/);
  await assert.rejects(send(inBoot({ plans: {} })), /plans/);
  await assert.rejects(send((e) => [...e, ['m/../../x', 1]]), /name of a picture/);
  await assert.rejects(send((e) => [...e, ['x/y', 1]]), /Not known/);
  await assert.rejects(send((e) => e.map(([k, d]) => [k, k === 'd/buy' ? { ...d, data: { a: { from: 'static', value: 1 } } } : d])), /plans/);
  await assert.rejects(send((e) => e.map(([k, d]) => [k, k === 'd/buy' ? { ...d, root: { ...d.root, style: { base: { color: '</style>' } } } } : d])), /style/);
  assert.strictEqual((await send((e) => e)).version, 9);
});
