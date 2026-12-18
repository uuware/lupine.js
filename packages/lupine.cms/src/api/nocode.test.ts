import test from 'node:test';
import assert from 'node:assert';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { adminApiHelper, apiCache, DbHelper } from 'lupine.api';
import type { CmsBundle } from '../shared/bundle';
import { newDoc, PageDoc } from '../shared/model';
import { exportBundle, importBundle, resetToBundle } from './bundle';
import { allSteps, deleteCodeStep, listCodeSteps, saveCodeStep, StepError } from './code-steps';
import { allCollections, createRecord, getCollection, listRecords, saveCollection } from './collections';
import { getFlow, listFlows, problemsOf, runFlow, saveFlow } from './flows';
import './flow-actions';
import { makeModule } from './module';
import { asKind, newPage } from './page-ops';
import { register, saveMember, setMemberOptions, useMemberAdmins } from './members';
import { getPage, listPages, saveSite, getSite } from './store';

const withDb = async (t: any) => {
  const db = await DbHelper.createInstance({ ...DbHelper.getDefaultDbConfig(), type: 'sqlite', sqliteConfig: { filename: ':memory:' }, tablePrefix: 'n_' });
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cms-nocode-'));
  apiCache.set(apiCache.KEYS.DB, db);
  apiCache.set(apiCache.KEYS.APP_DATA, { dataPath: dir } as any);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
    await fs.rm(dir, { recursive: true, force: true });
  });
};
const editor = { user: { id: 'dev', name: 'dev', roles: ['devadmin', 'admin'] }, editor: true };

test('steps of code: saved, used by flows, checked; types of lupine.cms are kept', async (t) => {
  await withDb(t);
  const slug = { type: 'text.slug', label: 'Slug', group: 'data', options: [{ name: 'text', type: 'value' as const, required: true }], code: "return String(opts.text).toLowerCase().replace(/[^a-z0-9]+/g, '-');" };
  await saveCodeStep(slug, 'dev');
  const flow = { name: 'slugs', trigger: { type: 'manual' as const }, steps: [{ id: 's', type: 'text.slug', opts: { text: '{{input.title}}' } }, { id: 'out', type: 'respond', opts: { value: '{{steps.s}}' } }] };
  assert.deepStrictEqual(problemsOf(flow), []);
  // a required option of the step is checked when the flow is saved
  assert.match(problemsOf({ ...flow, steps: [{ id: 's', type: 'text.slug' }] }).map((p) => p.message).join(), /text/);
  const r = await runFlow(flow, { input: { title: 'Hello World' }, who: { user: null } });
  assert.strictEqual(r.output, 'hello-world');
  // records through lib (written as the flow: undone when the run fails), a failure with a message
  await saveCollection({ name: 'note', fields: [{ name: 'text', type: 'text' }] }, 0, 'dev');
  await saveCodeStep({ type: 'note.add', code: "const r = await lib.records.create('note', { text: opts.text }); if (opts.fail) lib.fail('no more'); return r.id;", options: [{ name: 'text', type: 'value' }, { name: 'fail', type: 'value' }] }, 'dev');
  const note = (await getCollection('note'))!;
  const added = await runFlow({ name: 'n', trigger: { type: 'manual' }, steps: [{ id: 'a', type: 'note.add', opts: { text: 'x' } }] }, { input: {}, who: { user: null } });
  assert.ok(added.ok, JSON.stringify(added));
  const failed = await runFlow({ name: 'n', trigger: { type: 'manual' }, steps: [{ id: 'a', type: 'note.add', opts: { text: 'y', fail: true } }] }, { input: {}, who: { user: null } });
  assert.strictEqual(failed.message, 'no more');
  assert.strictEqual((await listRecords(note, {}, { user: null, editor: true })).total, 1);
  // cms: the run, the data and the server in one object (ctx and lib are the same object)
  await saveCodeStep({
    type: 'note.stats',
    code: [
      "await cms.store.set('seen', (Number(await cms.store.get('seen')) || 0) + 1);",
      "const rows = await cms.db.select('SELECT COUNT(*) AS c FROM $__c_note');",
      "return { n: await cms.records.count('note'), sql: Number(rows[0].c), seen: await cms.store.get('seen'), who: cms.input.who, same: ctx === cms && lib === cms, mode: cms.mode };",
    ].join('\n'),
  }, 'dev');
  const stats = await runFlow({ name: 's', trigger: { type: 'manual' }, steps: [{ id: 's', type: 'note.stats' }, { id: 'o', type: 'respond', opts: { value: { $bind: 'steps.s' } } }] }, { input: { who: 'ann' }, who: { user: null } });
  assert.deepStrictEqual(stats.output, { n: 1, sql: 1, seen: 1, who: 'ann', same: true, mode: 'save' });
  // an error of the code: the step fails with it
  await saveCodeStep({ type: 'bad.step', code: 'return opts.x.y;' }, 'dev');
  const broke = await runFlow({ name: 'b', trigger: { type: 'manual' }, steps: [{ id: 'b', type: 'bad.step' }] }, { input: {}, who: { user: null } });
  assert.ok(!broke.ok && /bad\.step/.test(broke.message || ''), broke.message);
  // refused: a syntax error, a type of lupine.cms, a type without a dot
  for (const [s, code] of [[{ type: 'x.y', code: 'return (' }, 'bad_step'], [{ type: 'record.create', code: 'return 1' }, 'type_taken'], [{ type: 'slug', code: 'return 1' }, 'bad_step']] as const) {
    await assert.rejects(saveCodeStep(s as any, 'dev'), (e: any) => e instanceof StepError && e.code === code);
  }
  const all = await allSteps();
  assert.strictEqual(all.find((x) => x.type === 'text.slug')?.source, 'code');
  assert.strictEqual(all.find((x) => x.type === 'record.create')?.source, 'built-in');
  assert.ok(all.find((x) => x.type === 'text.slug')?.code?.includes('toLowerCase'));
  // they go with the flows that use them; only devadmin imports them
  await saveFlow(flow, 0, 'dev');
  const file = await exportBundle(['flows'], { flows: ['slugs'] });
  assert.deepStrictEqual(file.steps?.map((s) => s.type), ['text.slug']);
  await deleteCodeStep('text.slug');
  assert.ok(!(await allSteps()).some((x) => x.type === 'text.slug'));
  const notDev = await importBundle({ ...file, flows: [] }, { write: true, user: 'admin' });
  assert.strictEqual(notDev.items.find((i) => i.kind === 'step')?.action, 'error');
  const dev = await importBundle(file, { write: true, replace: true, user: 'dev', code: true });
  assert.deepStrictEqual(dev.items.map((i) => `${i.kind} ${i.action}`), ['step add', 'flow replace']);
  assert.strictEqual((await runFlow((await getFlow('slugs'))!, { input: { title: 'A B' }, who: { user: null } })).output, 'a-b');
});

test('a page saved as a frame or a global block; a module; the default template back', async (t) => {
  await withDb(t);
  const page: PageDoc = { ...newDoc('landing', 'page', '/landing'), root: { id: 'root', type: 'Page', slots: { top: [{ id: 'h', type: 'Heading' }], default: [{ id: 's1', type: 'Section' }, { id: 's2', type: 'Text' }] } } };
  const frame = asKind(page, 'frame');
  assert.strictEqual(frame.kind, 'frame');
  assert.strictEqual(frame.path, undefined);
  assert.strictEqual(frame.root.slots!.default.at(-1)!.type, 'Slot');
  const block = asKind(page, 'global');
  assert.deepStrictEqual([block.root.type, block.root.slots!.default.map((x) => x.id)], ['Box', ['h', 's1', 's2']]);
  // one block inside: it is the global block
  assert.strictEqual(asKind({ ...page, root: { id: 'root', type: 'Page', slots: { default: [{ id: 'only', type: 'Section' }] } } }, 'global').root.type, 'Section');
  await newPage({ id: 'landing', path: '/landing', doc: { root: page.root } }, 'dev');
  await newPage({ id: 'landing-frame', kind: 'frame', copyOf: 'landing' }, 'dev');
  assert.strictEqual((await getPage('landing-frame'))!.draft.kind, 'frame');
  // a copy without a kind stays what it was
  await newPage({ id: 'frame-2', copyOf: 'landing-frame' } as any, 'dev');
  assert.strictEqual((await getPage('frame-2'))!.draft.kind, 'frame');
  // the designer's Save as: the document as it is there (not saved), as another kind
  const unsaved: PageDoc = { ...page, root: { id: 'root', type: 'Page', slots: { default: [{ id: 'new-one', type: 'Text' }] } } };
  await newPage({ id: 'landing-block', kind: 'global', copy: unsaved }, 'dev');
  const copied = (await getPage('landing-block'))!.draft;
  assert.deepStrictEqual([copied.kind, copied.id, copied.root.id, copied.root.type, copied.path], ['global', 'landing-block', 'root', 'Text', undefined]);
  assert.strictEqual((await getPage('landing'))!.draft.root.slots!.default.length, 2, 'the original stays as it was saved');

  // a module: its collection, pages (the admin's published, in the menu) and flows
  const m = await makeModule({ collection: 'event_news', create: true, label: { en: 'Event news' }, base: '/event-news', id: 'event-news', publish: true }, 'dev');
  assert.ok(m.parts.every((p) => p.ok), JSON.stringify(m.parts));
  assert.deepStrictEqual(m.parts.map((p) => `${p.kind} ${p.name}`), [
    'collection event_news', 'flow event-news-save', 'flow event-news-delete', 'flow event-news-publish', 'page event-news', 'page event-news-item', 'page event-news-manage', 'page event-news-manage-edit',
  ]);
  const manage = (await getPage('event-news-manage'))!;
  assert.ok(manage.published && manage.draft.path === '/manage/event-news' && manage.draft.adminMenu);
  // again: what is there is kept
  const again = await makeModule({ collection: 'event_news', base: '/event-news', id: 'event-news' }, 'dev');
  assert.ok(again.parts.every((p) => !p.ok));

  // the default template back: everything else gone, members kept
  setMemberOptions({});
  await register({ headers: {}, socket: { remoteAddress: '10.0.0.9' }, locals: { cookies: () => ({ get: (_: string, d: string) => d }), setCookie: () => undefined } } as any, { email: 'ann@x.io', password: 'secret-123', name: 'Ann' });
  await saveSite({ ...(await getSite()), name: 'Changed' });
  await createRecord((await getCollection('event_news'))!, { title: { en: 'x' } }, editor);
  const template: CmsBundle = {
    lupineCms: 1,
    site: { langs: ['en'], name: 'Fresh' },
    pages: [{ draft: newDoc('home', 'page', '/'), published: 'draft' }],
    collections: [{ name: 'thing', fields: [{ name: 'name', type: 'text' }] }],
    records: { thing: [{ id: 1, name: 'one' }] },
    flows: [{ name: 'hello', trigger: { type: 'manual' }, steps: [{ id: 'out', type: 'respond', opts: { value: 'hi' } }] }],
  };
  await saveCodeStep({ type: 'old.step', code: 'return 1' }, 'dev');
  const r = await resetToBundle(template, { user: 'dev', code: true });
  assert.ok(r.items.every((i) => i.action !== 'error'), JSON.stringify(r.items));
  assert.deepStrictEqual((await listPages()).map((p) => p.id), ['home']);
  assert.deepStrictEqual([...(await allCollections()).keys()], ['thing']);
  assert.deepStrictEqual((await listFlows()).map((f) => f.name), ['hello']);
  assert.deepStrictEqual(await listCodeSteps(), []);
  assert.strictEqual((await getSite()).name, 'Fresh');
  const { listMembers } = await import('./members');
  assert.strictEqual((await listMembers({})).total, 1);
});

test('members with the role admin sign in to the admin of lupine.api', async (t) => {
  await withDb(t);
  setMemberOptions({});
  const jar = new Map<string, string>();
  const req = (): any => ({
    headers: {},
    socket: { remoteAddress: '10.0.0.5' },
    locals: { cookies: () => ({ get: (k: string, d: string) => jar.get(k) ?? d }), setCookie: (k: string, v: string, o: any) => (o.expireDays < 0 ? jar.delete(k) : jar.set(k, v)) },
  });
  const sent: any[] = [];
  const res: any = {};
  const orig = (await import('lupine.api')).ApiHelper.sendJson;
  (await import('lupine.api')).ApiHelper.sendJson = ((_: any, __: any, json: any) => void sent.push(json)) as any;
  t.after(async () => void ((await import('lupine.api')).ApiHelper.sendJson = orig));
  // the app's own check first (ADMIN_USER of .env): here, nobody
  adminApiHelper.setAppAdminHookCheckLogin(async () => false);
  useMemberAdmins();
  useMemberAdmins(); // once only
  const check = adminApiHelper.getAppAdminHookCheckLogin()!;
  const { user } = await register(req(), { email: 'bo@x.io', password: 'secret-123', name: 'Bo' });
  jar.clear();
  assert.strictEqual(await check(req(), res, 'bo@x.io', 'secret-123', true), false);
  await saveMember({ id: Number(user.id.slice(1)), roles: ['member', 'admin'] });
  assert.strictEqual(await check(req(), res, 'bo@x.io', 'wrong-pass', true), false);
  assert.strictEqual(await check(req(), res, 'bo@x.io', 'secret-123', true), true);
  assert.strictEqual(sent.at(-1).user.admin, '1');
  // the session (the member's cookie) is an admin's
  const session = await check(req(), res, '', '', false);
  assert.strictEqual((session as any).admin, '1');
  await adminApiHelper.getAppAdminHookLogout()!(req(), res);
  assert.strictEqual(await check(req(), res, '', '', false), false);
});
