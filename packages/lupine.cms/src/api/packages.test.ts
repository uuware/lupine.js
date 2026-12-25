// Packages of the design: what is in each (the draft area: in none), new things into the package of new things, the
// check of what a package points to, the export, and releases on a live site (another database here): first, again
// with changes and removals, the same again (nothing to do), refused ones (a package it needs, a thing of another
// package, records that would be lost), and the packages of a whole site's file (a template).
import test from 'node:test';
import assert from 'node:assert';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { apiCache, DbHelper } from 'lupine.api';
import type { CollectionDef } from '../shared/collections';
import type { FlowDef } from '../shared/flows';
import { newDoc, PageDoc } from '../shared/model';
import { importBundle } from './bundle';
import { createRecord, getCollection, listRecords, saveCollection, Who } from './collections';
import { getFlow, saveFlow } from './flows';
import './flow-actions';
import {
  checkPackage,
  claimNew,
  currentPackage,
  deletePackage,
  exportPackage,
  forgetItem,
  getPackage,
  listPackages,
  PackageBundle,
  packageItems,
  listTargets,
  releasePackage,
  savePackage,
  saveTarget,
  setCurrentPackage,
  setPackageOf,
} from './packages';
import { createPage, getPage, getSite, publishPage, saveSite } from './store';
import { testDb } from './test-db';

const ed: Who = { user: { id: 'ed', name: 'ed' }, editor: true };

const open = async (prefix: string, dir: string) => {
  const db = await testDb(prefix);
  return { db, use: () => (apiCache.set(apiCache.KEYS.DB, db), apiCache.set(apiCache.KEYS.APP_DATA, { dataPath: dir } as any)) };
};
const put = async (doc: PageDoc, publish = true) => {
  await createPage(doc, 'ed');
  if (publish) await publishPage(doc.id, 'ed');
};
const actions = (r: { items: { kind: string; name: string; action: string }[] }) =>
  Object.fromEntries(r.items.filter((i) => i.kind !== 'records' && i.kind !== 'media').map((i) => [`${i.kind}:${i.name}`, i.action]));

test('packages: check, export, releases on a live site', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cms-pkg-'));
  const dev = await open('d_', dir);
  const live = await open('l_', path.join(dir, 'live'));
  await fs.mkdir(path.join(dir, 'live'));
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (dev.db as any).close?.();
    await (live.db as any).close?.();
    await fs.rm(dir, { recursive: true, force: true });
  });

  // ---- the site being made
  dev.use();
  await saveSite({ langs: ['en', 'zh'], defaultFrame: 'site', texts: { hi: { en: 'Hi', zh: '你好' } } });
  const category: CollectionDef = { name: 'category', titleField: 'name', fields: [{ name: 'name', type: 'text', required: true }], access: { list: [{ roles: ['public'] }] } };
  const book: CollectionDef = {
    name: 'book', titleField: 'title',
    fields: [{ name: 'title', type: 'text', required: true }, { name: 'category', type: 'ref', ref: 'category' }, { name: 'pages', type: 'int' }],
    access: { list: [{ roles: ['public'] }] },
  };
  await saveCollection(category, 0, 'ed');
  await saveCollection(book, 0, 'ed');
  await createRecord(category, { name: 'Novels' }, ed);
  await createRecord(category, { name: 'Poems' }, ed);
  const addBook: FlowDef = {
    name: 'add_book', trigger: { type: 'manual' }, access: { roles: ['admin'] },
    steps: [{ id: 'save', type: 'record.create', opts: { collection: 'book', data: { title: '{{input.title}}' } } }],
  } as FlowDef;
  const tidy: FlowDef = { name: 'tidy', trigger: { type: 'manual' }, steps: [{ id: 'n', type: 'record.count', opts: { collection: 'book' } }] } as FlowDef;
  await saveFlow(addBook, 0, 'ed');
  await saveFlow(tidy, 0, 'ed');
  await put({ ...newDoc('site', 'frame'), root: { id: 'root', type: 'Page', slots: { default: [{ id: 'm', type: 'Menu', props: { menu: 'main' } }, { id: 'slot', type: 'Slot' }, { id: 'f', type: '$ref', ref: 'footer' } as any] } } });
  await put({ ...newDoc('footer', 'global'), root: { id: 'root', type: 'Box', slots: { default: [{ id: 't', type: 'Text', props: { text: '©' } }] } } });
  await put({ ...newDoc('main', 'menu'), root: { id: 'root', type: 'MenuRoot', slots: { default: [{ id: 'i1', type: 'MenuItem', props: { label: 'Home', to: 'page', page: 'home' } }] } } });
  const home: PageDoc = {
    ...newDoc('home', 'page', '/'),
    data: { books: { from: 'collection', collection: 'book', sort: ['title'] } },
    root: { id: 'root', type: 'Page', slots: { default: [{ id: 'b', type: 'Button', props: { text: 'Add' }, events: { press: [{ action: 'flow.run', flow: 'add_book' }] } } as any] } },
  };
  await put(home);
  await put({ ...home, id: 'zh:home' });
  await put({ ...newDoc('about', 'page', '/about') });
  // a try, never published
  await put({ ...home, id: 'home-try', path: '/try' }, false);

  // ---- packages: core (the frame, footer, menu) and books (needs core)
  await savePackage({ name: 'core', version: '1.0.0' }, 'ed', true);
  await assert.rejects(savePackage({ name: 'core', version: '1' }, 'ed', true), /There is a package core/);
  await assert.rejects(savePackage({ name: 'Bad Name', version: '1' }, 'ed'), /name: a-z/);
  await savePackage({ name: 'books', version: '1.0.0', requires: ['core'], records: ['category'], site: true }, 'ed', true);
  await setPackageOf([{ kind: 'page', name: 'site' }, { kind: 'page', name: 'footer' }, { kind: 'page', name: 'main' }], 'core');
  await setPackageOf(
    [{ kind: 'page', name: 'home' }, { kind: 'page', name: 'about' }, { kind: 'collection', name: 'category' }, { kind: 'collection', name: 'book' }, { kind: 'flow', name: 'add_book' }, { kind: 'flow', name: 'tidy' }],
    'books',
  );
  const items = await packageItems();
  const of = (kind: string, name: string) => items.find((i) => i.kind === kind && i.name === name);
  assert.strictEqual(of('page', 'zh:home')?.package, 'books');
  assert.strictEqual(of('page', 'zh:home')?.inherited, true);
  assert.strictEqual(of('page', 'home-try')?.package, null);
  assert.strictEqual(of('page', 'main')?.type, 'menu');

  // the menu points to home (in books, which core doesn't require)
  const core = await checkPackage('core');
  assert.deepStrictEqual(core.problems.map((p) => [p.kind, p.from.name, p.to.name, p.package]), [['other', 'main', 'home', 'books']]);
  await assert.rejects(exportPackage('core'), /not in it/);
  // the menu of the site goes with the pages
  await setPackageOf([{ kind: 'page', name: 'main' }], 'books');
  assert.deepStrictEqual((await checkPackage('core')).problems.map((p) => [p.kind, p.from.name, p.to.name]), [['other', 'site', 'main']]);
  // the frame points to the menu: the frame goes to books too, core keeps the footer
  await setPackageOf([{ kind: 'page', name: 'site' }], 'books');
  assert.deepStrictEqual((await checkPackage('core')).problems, []);
  const books = await checkPackage('books');
  assert.deepStrictEqual(books.problems, []);
  assert.deepStrictEqual(books.drafts, []);
  // something of the draft area used by a page of the package: refused
  await put({ ...newDoc('banner', 'global') });
  const withBanner = { ...home, root: { ...home.root, slots: { default: [...home.root.slots!.default, { id: 'x', type: '$ref', ref: 'banner' } as any] } } };
  await (await import('./store')).saveDraft(withBanner, (await getPage('home'))!.rev, 'ed');
  await publishPage('home', 'ed');
  assert.deepStrictEqual((await checkPackage('books')).problems.map((p) => [p.kind, p.from.name, p.to.name]), [['draft', 'home', 'banner']]);
  await assert.rejects(exportPackage('books'), /not in it/);
  // new things go to the package of new things (a copy doesn't: it isn't claimed)
  await setCurrentPackage('books');
  await claimNew('page', 'banner');
  assert.strictEqual((await packageItems()).find((i) => i.name === 'banner')?.package, 'books');
  await setCurrentPackage('');
  assert.strictEqual(await currentPackage(), '');

  const coreFile = await exportPackage('core');
  const booksFile = await exportPackage('books');
  assert.deepStrictEqual(coreFile.package.items, [{ kind: 'page', name: 'footer' }]);
  assert.deepStrictEqual(booksFile.pages!.map((p) => p.draft.id).sort(), ['about', 'banner', 'home', 'main', 'site', 'zh:home']);
  assert.strictEqual(booksFile.records!.category.length, 2);
  assert.ok(booksFile.site);
  assert.strictEqual(booksFile.records!.book, undefined);

  // ---- the live site: books first is refused (core isn't there), nothing written
  live.use();
  const early = await releasePackage(booksFile, { write: true, user: 'release' });
  assert.strictEqual(early.written, false);
  assert.strictEqual(early.items.find((i) => i.kind === 'package')?.message, 'It needs the package core: release that first.');
  assert.strictEqual(await getCollection('book'), undefined);
  assert.strictEqual((await releasePackage(coreFile, { write: true, user: 'release' })).written, true);
  const check = await releasePackage(booksFile, { write: false, user: 'release' });
  assert.strictEqual(check.written, false);
  assert.strictEqual(actions(check)['collection:book'], 'add');
  const first = await releasePackage(booksFile, { write: true, user: 'release' });
  assert.ok(first.written, JSON.stringify(first.items.filter((i) => i.action === 'error')));
  assert.deepStrictEqual(actions(first)['page:home'], 'add');
  assert.strictEqual((await getPage('home'))?.published?.id, 'home');
  assert.strictEqual((await listRecords((await getCollection('category'))!, {}, ed)).total, 2);
  assert.ok(await getFlow('tidy'));
  assert.strictEqual((await getSite()).defaultFrame, 'site');
  const here = await getPackage('books');
  assert.deepStrictEqual([here?.version, here?.releases?.[0]?.version, here?.releases?.[0]?.added], ['1.0.0', '1.0.0', 10]);
  assert.strictEqual((await packageItems()).find((i) => i.name === 'add_book')?.package, 'books');
  // the live site gets records of its own
  await createRecord((await getCollection('book'))!, { title: 'Live book', pages: 100 }, ed);

  // ---- the same again: nothing to do
  const again = await releasePackage(booksFile, { write: false, user: 'release' });
  assert.ok(Object.values(actions(again)).every((a) => a === 'keep'), JSON.stringify(actions(again)));

  // ---- version 2: a field more, the flow tidy and the page about gone, a new collection
  dev.use();
  await saveCollection({ ...book, fields: [...book.fields, { name: 'isbn', type: 'text' }] }, 1, 'ed');
  await (await import('./flows')).deleteFlow('tidy');
  await forgetItem('flow', 'tidy');
  await (await import('./store')).deletePage('about');
  await savePackage({ ...(await getPackage('books'))!, version: '2.0.0' }, 'ed');
  const v2 = await exportPackage('books');
  live.use();
  const second = await releasePackage(v2, { write: true, user: 'release' });
  assert.ok(second.written, JSON.stringify(second.items.filter((i) => i.action === 'error')));
  const a2 = actions(second);
  assert.deepStrictEqual([a2['collection:book'], a2['flow:tidy'], a2['page:about'], a2['page:home'], a2['collection:category']], ['replace', 'remove', 'remove', 'keep', 'keep']);
  assert.strictEqual(await getFlow('tidy'), undefined);
  assert.strictEqual(await getPage('about'), undefined);
  assert.ok((await getCollection('book'))!.fields.some((f) => f.name === 'isbn'));
  const liveBooks = await listRecords((await getCollection('book'))!, {}, ed);
  assert.deepStrictEqual(liveBooks.items.map((b: any) => b.title), ['Live book']);
  assert.deepStrictEqual((await getPackage('books'))!.releases!.map((r) => r.version), ['2.0.0', '1.0.0']);

  // ---- refused: a field the live records fill would go; nothing written
  dev.use();
  await saveCollection({ ...book, fields: [book.fields[0], book.fields[1], { name: 'isbn', type: 'text' }] }, 2, 'ed');
  const v3 = await exportPackage('books');
  live.use();
  const lost = await releasePackage(v3, { write: true, user: 'release' });
  assert.strictEqual(lost.written, false);
  assert.match(lost.items.find((i) => i.kind === 'collection' && i.name === 'book')?.message || '', /pages: the records here have values/);
  assert.ok((await getCollection('book'))!.fields.some((f) => f.name === 'pages'));

  // ---- refused: a thing of the same name in another package here
  await savePackage({ name: 'other', version: '1' }, 'ed', true);
  await setPackageOf([{ kind: 'page', name: 'footer' }], 'other');
  const clash = await releasePackage(coreFile, { write: true, user: 'release' });
  assert.strictEqual(clash.written, false);
  assert.strictEqual(clash.items.find((i) => i.name === 'footer')?.message, 'It is in the package other here.');
  // a package deleted: its things stay, in the draft area
  await deletePackage('other');
  assert.ok(await getPage('footer'));
  assert.strictEqual((await packageItems()).find((i) => i.name === 'footer')?.package, null);
  assert.deepStrictEqual((await listPackages()).map((p) => p.name), ['books', 'core']);

  // release targets: the key of a live site goes to its address only
  await saveTarget({ name: 'live', url: 'https://live.example.com/x', key: 'k-live' } as any);
  await saveTarget({ name: 'live', url: 'https://live.example.com', key: '' } as any);
  await assert.rejects(saveTarget({ name: 'live', url: 'https://other.example.net', key: '' } as any), /the key of the site at the new address/);
  await saveTarget({ name: 'live', url: 'https://other.example.net', key: 'k-other' } as any);
  assert.deepStrictEqual((await listTargets()).map((x: any) => x.url), ['https://other.example.net']);
  await saveTarget({ name: 'live' } as any, true);
});

test('packages: a whole site file with packages (a template)', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cms-pkg2-'));
  const site = await open('s_', dir);
  site.use();
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (site.db as any).close?.();
    await fs.rm(dir, { recursive: true, force: true });
  });
  const r = await importBundle(
    {
      lupineCms: 1,
      collections: [{ name: 'note', fields: [{ name: 'text', type: 'text' }] }],
      pages: [{ draft: newDoc('home', 'page', '/'), published: 'draft' }, { draft: newDoc('help', 'page', '/help'), published: 'draft' }],
      packages: [{ name: 'notes', version: '1.0.0' }, { name: 'help', version: '1.0.0', items: [{ kind: 'page', name: 'help' }] }],
    } as any,
    { write: true, user: 'seed' },
  );
  assert.deepStrictEqual(r.items.filter((i) => i.kind === 'package').map((i) => [i.name, i.action]), [['notes', 'add'], ['help', 'add']]);
  const items = await packageItems();
  assert.deepStrictEqual(items.map((i) => [i.name, i.package]).sort(), [['help', 'help'], ['home', 'notes'], ['note', 'notes']]);
  // new things go to the first package of the template
  assert.strictEqual(await currentPackage(), 'notes');
  // and the export of the whole site has them
  const all = await (await import('./bundle')).exportBundle(['pages', 'collections']);
  assert.deepStrictEqual(all.packages?.map((p) => [p.name, p.items?.length]), [['help', 1], ['notes', 2]]);
});
