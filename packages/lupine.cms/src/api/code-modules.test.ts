// Code modules: versions that never change, one that stands in for another, what pages may name and what a page gets,
// files and packages.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { apiCache } from 'lupine.api';
import type { CodeModuleDef } from '../shared/code-modules';
import { CmsNode, newDoc, PageDoc } from '../shared/model';
import { exportBundle, importBundle, resetToBundle } from './bundle';
import {
  codeModuleUse, codeModuleVersions, codeModulesOf, deleteCodeModule, getCodeModule, listCodeModules, saveCodeModule, setCodeModuleState,
} from './code-modules';
import './flow-actions';
import { exportPackage, releasePackage, savePackage, setPackageOf } from './packages';
import { docProblems, newPage, publishDoc, saveDoc } from './page-ops';
import { resolveRoute } from './route';
import { getPage, saveSite } from './store';
import { testDb } from './test-db';

const setUp = async (t: any, prefix: string) => {
  const db = await testDb(prefix);
  apiCache.set(apiCache.KEYS.DB, db);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cms-modules-'));
  apiCache.set(apiCache.KEYS.APP_DATA, { dataPath: dir } as any);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.APP_DATA, undefined);
    await fs.rm(dir, { recursive: true, force: true });
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
  });
  await saveSite({ langs: ['en'] });
};
const ad = (more: Partial<CodeModuleDef> = {}): CodeModuleDef => ({ id: 'ad', label: 'Ad', html: '<ins data-slot="{{slot}}"></ins><script>go(lupineModule().props)</script>', fields: [{ name: 'slot', type: 'plain', label: 'Slot', required: true, pattern: '\\d+' }], ...more });
const node = (v: number, values: any = { slot: '12' }, id = 'ad'): CmsNode => ({ id: 'm', type: 'CodeModule', props: { module: { id, v, values } } });
const page = (n: CmsNode, id = 'home', path = '/'): PageDoc => ({ ...newDoc(id, 'page', path), root: { id: 'root', type: 'Page', slots: { default: [n] } } });
const code = async (p: Promise<unknown>) => p.then(() => 'ok', (e) => e.code || String(e));
const req: any = { headers: { host: 'x.example' }, locals: { cookies: () => ({ get: (_: string, d: string) => d }) } };

test('versions, a stand-in, switched off; what a page may name and gets', async (t) => {
  await setUp(t, 'cm_');
  assert.equal((await saveCodeModule(ad(), 'dev', 0)).version, 1);
  assert.equal(await code(saveCodeModule(ad(), 'dev', 0)), 'id_taken');
  assert.equal((await saveCodeModule(ad({ html: '<b>{{slot}}</b>' }), 'dev', 1)).version, 2);
  assert.equal(await code(saveCodeModule(ad(), 'dev', 1)), 'conflict');
  assert.equal(await code(saveCodeModule(ad({ html: '<script>var a={{slot}}</script>' }), 'dev', 2)), 'bad_module');
  assert.match((await getCodeModule('ad', 1))!.html, /<ins/, 'version 1 is as it was');

  // a page names a version that is there; a value its parameter doesn't take is said
  await newPage({ id: 'home', path: '/', doc: page(node(1)) }, 'ed');
  assert.equal(await code(newPage({ id: 'p', path: '/p', doc: page(node(9)) }, 'ed')), 'no_module');
  assert.equal(await code(newPage({ id: 'p', path: '/p', doc: page(node(1, {}, 'nope')) }, 'ed')), 'no_module');
  assert.equal(await code(saveDoc(page({ id: 'm', type: 'CodeModule', props: { module: { id: 'ad', html: '<script>x()</script>' } as any } }), 1, 'ed')), 'no_module', 'no html of its own');
  assert.deepEqual((await docProblems(page(node(1, { slot: 'x' })))).map((p) => [p.level, p.code]), [['warning', 'bad_module_value']]);
  assert.deepEqual(await docProblems(page(node(1, { slot: { $bind: 'params.s' } }))), [], 'worked out when it is shown');
  await publishDoc('home', undefined, 'ed');

  const shown = async () => (await resolveRoute({ path: '/' }, req, async () => null)).route.modules;
  assert.match((await shown())!['ad@1'].html, /<ins/);
  assert.deepEqual(Object.keys((await shown())!['ad@1']).sort(), ['fields', 'html']);
  // version 1 went wrong: 2 stands in for it, for every page that has it
  await setCodeModuleState('ad', 1, { replacedBy: 2 });
  assert.equal((await shown())!['ad@1'].html, '<b>{{slot}}</b>');
  assert.equal(await code(setCodeModuleState('ad', 2, { replacedBy: 1 })), 'bad_state', 'not in a circle');
  await setCodeModuleState('ad', 1, { off: true });
  assert.equal(await shown(), undefined);
  assert.equal(await code(setCodeModuleState('ad', 2, { replacedBy: 1 })), 'bad_state', 'not by one that is off');
  await setCodeModuleState('ad', 1, {});
  assert.match((await shown())!['ad@1'].html, /<ins/);

  assert.deepEqual(await codeModuleUse(), [{ id: 'ad', v: 1, page: 'home', published: true }]);
  assert.equal(await deleteCodeModule('ad'), true);
  assert.equal(await codeModulesOf([(await getPage('home'))!.draft]), undefined);
});

test('files and packages: the versions the pages show; only devadmin brings them', async (t) => {
  await setUp(t, 'cb_');
  await saveCodeModule(ad(), 'dev');
  await saveCodeModule(ad({ html: '<b>{{slot}}</b>' }), 'dev');
  await saveCodeModule(ad({ html: '<i>{{slot}}</i>' }), 'dev');
  await saveCodeModule(ad({ id: 'other', html: '<u>{{slot}}</u>' }), 'dev');
  await setCodeModuleState('ad', 1, { replacedBy: 2 });
  await newPage({ id: 'home', path: '/', doc: page(node(1)) }, 'ed');
  await publishDoc('home', undefined, 'ed');
  const keys = (b: any) => (b.modules || []).map((m: any) => `${m.id}@${m.version}`).sort();
  const whole = JSON.parse(JSON.stringify(await exportBundle(['site', 'pages'])));
  assert.deepEqual(keys(whole), ['ad@1', 'ad@2', 'ad@3', 'other@1']);
  assert.deepEqual(keys(await exportBundle(['pages'], { pages: ['home'] })), ['ad@1', 'ad@2', 'ad@3'], 'only those of the page');
  await savePackage({ name: 'main', version: '1' }, 'dev');
  await setPackageOf([{ kind: 'page', name: 'home' }, { kind: 'module', name: 'ad' }], 'main');
  const pkg = JSON.parse(JSON.stringify(await exportPackage('main')));
  assert.deepEqual(keys(pkg), ['ad@1', 'ad@2', 'ad@3']);

  // another site
  await deleteCodeModule('ad');
  await deleteCodeModule('other');
  const said = (r: any) => r.items.filter((i: any) => i.action === 'error').map((i: any) => `${i.kind} ${i.name}`);
  const { deletePage } = await import('./store');
  await deletePage('home');
  const admin = await importBundle(whole, { write: true, replace: true, user: 'ed' });
  assert.deepEqual(said(admin).sort(), ['module ad@1', 'module ad@2', 'module ad@3', 'module other@1', 'page home']);
  const dev = await releasePackage(pkg, { write: true, user: 'dev', code: true });
  assert.deepEqual([dev.written, said(dev)], [true, []]);
  assert.equal((await codeModuleVersions('ad')).find((m) => m.version === 1)!.replacedBy, 2);
  // there already: an admin may import the pages
  assert.deepEqual(said(await importBundle({ ...whole, modules: whole.modules.filter((m: any) => m.id === 'ad') }, { write: true, replace: true, user: 'ed' })), []);
  // the same number, another module: nothing is overwritten
  const clash = { ...pkg, modules: [{ ...pkg.modules.find((m: any) => m.version === 1), html: '<p>else</p>' }] };
  assert.deepEqual(said(await releasePackage(clash, { write: true, user: 'dev', code: true })), ['module ad@1']);
  // gone from the package: gone here
  const less = { ...pkg, pages: [], modules: [], package: { ...pkg.package, version: '2', items: [] } };
  assert.equal((await releasePackage(less, { write: true, user: 'dev', code: true })).written, true);
  assert.deepEqual(await listCodeModules(), []);
  await resetToBundle(whole, { user: 'dev', code: true });
  assert.equal((await listCodeModules()).length, 2);
});
