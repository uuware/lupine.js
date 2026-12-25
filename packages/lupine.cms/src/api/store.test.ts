import test from 'node:test';
import assert from 'node:assert';
import { apiCache, DbHelper } from 'lupine.api';
import { newDoc } from '../shared/model';
import {
  cancelSchedule, createPage, deletePage, getPage, listRevisions, listSchedules, publishedSet, publishPage, runSchedules, saveDraft, setSchedule,
} from './store';
import { onceAcrossProcesses } from './db';
import { testDb } from './test-db';

const titled = (id: string, title: string) => ({ ...newDoc(id, 'page', '/' + id), meta: { title } });
const live = async (id: string) => (await publishedSet()).docs.get(id)?.meta?.title;

test('publishing and taking offline at a time', async (t) => {
  const db = await testDb('t_');
  apiCache.set(apiCache.KEYS.DB, db);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
  });

  await createPage(titled('promo', 'old'), 'me');
  await publishPage('promo', 'me');
  assert.strictEqual(await live('promo'), 'old');

  // a copy of the draft as it is when it is scheduled: later changes are not published then
  const rev = await saveDraft(titled('promo', 'sale'), 1, 'me');
  assert.strictEqual(rev, 2);
  await setSchedule('promo', 'publish', '2030-01-01T09:00:00.000Z', 'me', 'the sale');
  await saveDraft(titled('promo', 'half done'), 2, 'me');
  await setSchedule('promo', 'unpublish', '2030-01-08T09:00:00.000Z', 'me');
  assert.deepStrictEqual((await listSchedules('promo')).map((s) => [s.action, s.rev]), [['publish', 2], ['unpublish', 0]]);

  assert.strictEqual(await runSchedules('2030-01-01T08:59:59.000Z'), 0);
  assert.strictEqual(await live('promo'), 'old');

  // two processes look at the same moment: one of them publishes
  const [a, b] = await Promise.all([runSchedules('2030-01-01T09:00:00.000Z'), runSchedules('2030-01-01T09:00:00.000Z')]);
  assert.strictEqual(a + b, 1);
  assert.strictEqual(await live('promo'), 'sale');
  const page = await getPage('promo');
  assert.strictEqual(page?.pub_rev, 2);
  assert.strictEqual(page?.draft.meta?.title, 'half done');
  const revs = await listRevisions('promo');
  assert.ok(revs.some((r) => r.rev === 2 && r.published === 1 && r.note === 'the sale'));
  assert.deepStrictEqual((await listSchedules('promo')).map((s) => s.action), ['unpublish']);

  assert.strictEqual(await runSchedules('2030-01-08T09:00:00.000Z'), 1);
  assert.strictEqual(await live('promo'), undefined);
  assert.strictEqual((await listSchedules()).length, 0);

  // publishing by hand drops the one that was to be published later (its draft is out now); taking offline stays
  await setSchedule('promo', 'publish', '2030-02-01T00:00:00.000Z', 'me');
  await setSchedule('promo', 'unpublish', '2030-03-01T00:00:00.000Z', 'me');
  await publishPage('promo', 'me');
  assert.strictEqual(await live('promo'), 'half done');
  assert.deepStrictEqual((await listSchedules('promo')).map((s) => s.action), ['unpublish']);

  // an older copy is not published over a newer one
  await setSchedule('promo', 'publish', '2030-02-01T00:00:00.000Z', 'me');
  await saveDraft(titled('promo', 'newest'), 3, 'me');
  // (published by another process in between: it raised the version too)
  await db.execute('UPDATE t_cms_page SET published = ?, pub_rev = 4 WHERE id = ?', [JSON.stringify(titled('promo', 'newest')), 'promo']);
  await db.execute("UPDATE t_cms_setting SET value = '999' WHERE name = 'version'");
  assert.strictEqual(await runSchedules('2030-02-01T00:00:00.000Z'), 0);
  assert.strictEqual(await live('promo'), 'newest');

  assert.strictEqual(await cancelSchedule('promo', 'unpublish'), true);
  assert.strictEqual(await cancelSchedule('promo', 'unpublish'), false);
  await setSchedule('promo', 'unpublish', '2030-03-01T00:00:00.000Z', 'me');
  await deletePage('promo');
  assert.strictEqual((await listSchedules()).length, 0);
});

test('publishedSet runs due schedules on access without background polling', async (t) => {
  const db = await testDb('t_');
  apiCache.set(apiCache.KEYS.DB, db);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
  });

  // warm cache first with an already-published page
  await createPage(titled('lazy', 'v1'), 'me');
  await publishPage('lazy', 'me');
  assert.strictEqual(await live('lazy'), 'v1');

  // schedule a publish in the past: setSchedule bumps version, next publishedSet runs it immediately
  await saveDraft(titled('lazy', 'v2'), 1, 'me');
  await setSchedule('lazy', 'publish', '2020-01-01T00:00:00.000Z', 'me', 'past due');
  assert.strictEqual(await live('lazy'), 'v2');
  assert.strictEqual((await listSchedules('lazy')).length, 0);

  // schedule an unpublish 400ms in the future: before it is due, warm cache serves v2; once due, publishedSet runs it
  const soon = new Date(Date.now() + 400).toISOString();
  await setSchedule('lazy', 'unpublish', soon, 'me');
  assert.strictEqual(await live('lazy'), 'v2');
  await new Promise((r) => setTimeout(r, 430));
  assert.strictEqual(await live('lazy'), undefined);
  assert.strictEqual((await listSchedules('lazy')).length, 0);
});

test('work that one process of several does', async (t) => {
  const db = await testDb('t_');
  apiCache.set(apiCache.KEYS.DB, db);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
  });

  // two at the same time (as two processes would): the work runs once, the other waits for it and gets null
  let runs = 0;
  const work = async () => {
    runs++;
    await new Promise((done) => setTimeout(done, 300));
    return 'made';
  };
  // (either may be the first)
  assert.deepStrictEqual((await Promise.all([onceAcrossProcesses('x', work), onceAcrossProcesses('x', work)])).sort(), ['made', null]);
  assert.strictEqual(runs, 1);
  assert.strictEqual(await onceAcrossProcesses('x', work), null);

  // a failure gives the claim back: the next one tries again
  await assert.rejects(onceAcrossProcesses('y', async () => Promise.reject(new Error('no'))), /no/);
  assert.strictEqual(await onceAcrossProcesses('y', async () => 'again'), 'again');

  // a claim left by a process that stopped (two minutes old) is taken over
  await db.execute('INSERT INTO t_cms_setting (name, value, updated_at) VALUES (?, ?, ?)', ['once:z', 'busy', new Date(Date.now() - 180000).toISOString()]);
  assert.strictEqual(await onceAcrossProcesses('z', async () => 'taken over'), 'taken over');
});
