import test from 'node:test';
import assert from 'node:assert';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { apiCache, DbHelper } from 'lupine.api';
import type { CollectionDef } from '../shared/collections';
import { newDoc } from '../shared/model';
import { exportBundle } from './bundle';
import { createRecord, saveCollection, Who } from './collections';
import { saveFlow } from './flows';
import './flow-actions';
import { createPage } from './store';
import { publicAddress, siteFiles, staticHtml } from '../static/site-files.mjs';

const ed: Who = { user: { id: 'ed', name: 'ed' }, editor: true };

test('an export of some pages, collections or flows', async (t) => {
  const db = await DbHelper.createInstance({
    ...DbHelper.getDefaultDbConfig(),
    type: 'sqlite',
    sqliteConfig: { filename: ':memory:' },
    tablePrefix: 'c_',
  });
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cms-choice-'));
  apiCache.set(apiCache.KEYS.DB, db);
  apiCache.set(apiCache.KEYS.APP_DATA, { dataPath: dir } as any);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
    await fs.rm(dir, { recursive: true, force: true });
  });
  for (const id of ['a', 'b', 'c']) await createPage({ ...newDoc(id, 'page', `/${id}`) }, 'ed');
  const one: CollectionDef = { name: 'one', fields: [{ name: 'x', type: 'text' }] };
  const two: CollectionDef = { name: 'two', fields: [{ name: 'y', type: 'text' }] };
  await saveCollection(one, 0, 'ed');
  await saveCollection(two, 0, 'ed');
  await createRecord(one, { x: 'hi' }, ed);
  await createRecord(two, { y: 'yo' }, ed);
  for (const name of ['f1', 'f2']) await saveFlow({ name, trigger: { type: 'manual' }, steps: [] } as any, 0, 'ed');

  const some = await exportBundle(['pages'], { pages: ['a', 'c'] });
  assert.deepStrictEqual(some.pages!.map((p) => p.draft.id).sort(), ['a', 'c']);
  assert.strictEqual(some.collections, undefined);
  const all = await exportBundle(['pages']);
  assert.strictEqual(all.pages!.length, 3);

  const colls = await exportBundle(['collections', 'records'], { collections: ['two'] });
  assert.deepStrictEqual(
    colls.collections!.map((c) => c.name),
    ['two']
  );
  assert.deepStrictEqual(Object.keys(colls.records!), ['two']);
  assert.strictEqual((colls.records!.two[0] as any).y, 'yo');

  const flows = await exportBundle(['flows'], { flows: ['f2'] });
  assert.deepStrictEqual(
    flows.flows!.map((f) => f.name),
    ['f2']
  );
});

test('a site as files: the folder in its addresses, the pages it links to, the not-found page', async () => {
  const files = new Set<string>();
  const html = staticHtml(
    '<html><head><meta name="lupine-cms:path=%2F" content="{&quot;a&quot;:&quot;/x&quot;}"></head><body><a href="/about">a</a><img src="/api/cms/media/p.png"><script src="/index.js"></script><div style="background:url(/bg.png)"></div></body></html>',
    '/site',
    files
  );
  assert.ok(html.includes('<meta name="lupine-cms-static" content="{&quot;base&quot;:&quot;/site&quot;}" />'));
  assert.ok(
    html.includes('href="/site/about"') && html.includes('src="/site/index.js"') && html.includes('url(/site/bg.png)')
  );
  // the data of the page stays as it is
  assert.ok(html.includes('content="{&quot;a&quot;:&quot;/x&quot;}"'));
  assert.deepStrictEqual([...files].sort(), ['/api/cms/media/p.png', '/bg.png', '/index.js']);

  // a site of two languages: / links to /about (a page), /nothing (none) and /admin (never followed)
  const enc = new TextEncoder();
  const page = (body: string) => ({ status: 200, body: enc.encode(`<html><head></head><body>${body}</body></html>`) });
  const pages: { [path: string]: string } = {
    '/': '<a href="/about">a</a><a href="/nothing">n</a><a href="/admin">x</a>',
    '/about': 'about',
    '/en': 'home',
    '/en/about': 'about',
  };
  const asked: string[] = [];
  const get = async (url: string) => {
    asked.push(url);
    if (url.startsWith('/api/cms/route?')) {
      const p = decodeURIComponent(url.split('path=')[1]);
      const known = p in pages;
      return {
        status: 200,
        body: enc.encode(
          JSON.stringify({ status: 'ok', route: { status: known ? 200 : 404 }, site: { langs: ['zh', 'en'] } })
        ),
      };
    }
    if (url.includes('__cms-not-exported__'))
      return { status: 404, body: enc.encode('<html><head></head><body>not found</body></html>') };
    if (url === '/api/cms/files') return { status: 200, body: enc.encode(JSON.stringify({ status: 'ok', names: ['app-ads.txt', '.well-known/security.txt', 'index.html'] })) };
    if (url === '/app-ads.txt' || url === '/.well-known/security.txt') return { status: 200, body: enc.encode(`file ${url}`) };
    return pages[url] !== undefined ? page(pages[url]) : { status: 404, body: new Uint8Array(0) };
  };
  const r = await siteFiles({ get, addresses: ['/', '/en'], base: '/site', follow: true });
  assert.deepStrictEqual([...r.files.keys()].sort(), [
    '.nojekyll',
    '.well-known/security.txt',
    '404.html',
    'about/index.html',
    'app-ads.txt',
    'cms-pages.json',
    'en/index.html',
    'index.html',
  ]);
  const data = JSON.parse(new TextDecoder().decode(r.files.get('cms-pages.json')));
  assert.deepStrictEqual(Object.keys(data).sort(), ['*', '*/en', 'path=%2F', 'path=%2Fabout', 'path=%2Fen']);
  assert.ok(!asked.includes('/admin'));
  assert.deepStrictEqual(r.problems, []);
});

test('a site as files: the address of the server in the pages becomes where the files are', () => {
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const from = 'http://127.0.0.1:11080';
  const files = new Map<string, Uint8Array>([
    ['about/index.html', enc.encode(`<meta property="og:url" content="${from}/about"><script>{&quot;origin&quot;:&quot;${from}&quot;}</script>`)],
    ['cms-pages.json', enc.encode(JSON.stringify({ a: { origin: from } }))],
    ['index.js', enc.encode(`const a = "${from}";`)],
    ['logo.png', new Uint8Array([1, 2, 3])],
  ]);
  assert.strictEqual(publicAddress(files, from, 'https://me.github.io/site'), 2);
  assert.strictEqual(dec.decode(files.get('about/index.html')), '<meta property="og:url" content="https://me.github.io/site/about"><script>{&quot;origin&quot;:&quot;https://me.github.io/site&quot;}</script>');
  assert.deepStrictEqual(JSON.parse(dec.decode(files.get('cms-pages.json'))), { a: { origin: 'https://me.github.io/site' } });
  // the code is not a page: as it was
  assert.strictEqual(dec.decode(files.get('index.js')), `const a = "${from}";`);
});
