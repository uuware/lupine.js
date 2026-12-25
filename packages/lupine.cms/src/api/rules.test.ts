// What a collection holds whoever writes: its rules (checks as the steps of a flow), and numbers that are added to
// (_inc) inside their min and max; what a form is told before it sends.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apiCache } from 'lupine.api';
import { checkCollection, CollectionDef } from '../shared/collections';
import { createRecord, DataError, formCollection, getRecord, onRecord, saveCollection, tryRecord, updateRecord, Who } from './collections';
import { testDb } from './test-db';

const editor: Who = { user: { id: 'ed' }, editor: true };
const ann: Who = { user: { id: 'ann', roles: ['member'] } };
const said = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'ok';
  } catch (e) {
    if (!(e instanceof DataError)) throw e;
    return e.errors ? Object.entries(e.errors).map(([k, v]) => `${k}:${v.error}`).join(',') : e.code;
  }
};
const setUp = async (t: any, prefix: string) => {
  const db = await testDb(prefix);
  apiCache.set(apiCache.KEYS.DB, db);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
  });
};
const own = [{ roles: ['login'], filter: { created_by: '$USER' } }];

test('numbers added to stay inside their field, and never change what the server works out', async (t) => {
  await setUp(t, 'inc_');
  const review: CollectionDef = {
    name: 'review',
    titleField: 'title',
    fields: [
      { name: 'title', type: 'text' },
      { name: 'stars', type: 'int', min: 1, max: 5 },
      { name: 'score', type: 'int', compute: 'stars * 20' },
      { name: 'seen', type: 'int', views: true, default: 0 },
      { name: 'free', type: 'int' },
    ],
    access: { get: own, create: [{ roles: ['login'] }], update: own },
  };
  await saveCollection(review, 0, 'ed');
  const id = Number(((await createRecord(review, { title: 'a', stars: 4 }, ann)) as any).id);
  const up = (data: object, who = ann) => said(updateRecord(review, id, data as any, who));
  assert.equal(await up({ stars: { _inc: 996 } }), 'stars:too_big');
  assert.equal(await up({ stars: { _inc: -4 } }), 'stars:too_small');
  assert.equal(await up({ score: { _inc: 100 } }), 'score:type');
  assert.equal(await up({ score: { _inc: 100 } }, editor), 'score:type');
  assert.equal(await up({ seen: { _inc: 100 } }), 'seen:type');
  assert.equal(await up({ stars: { _inc: 1 }, free: { _inc: 1000 } }), 'ok');
  const now = (await getRecord(review, id, editor)) as any;
  assert.deepEqual([now.stars, now.score, now.seen, now.free], [5, 100, 0, 1000], 'what is worked out follows');
  assert.equal(await said(updateRecord(review, 999, { stars: { _inc: 1 } }, ann)), 'no_record');
  assert.equal(await said(updateRecord(review, id, { stars: { _inc: -1 } }, { user: { id: 'bob', roles: ['member'] } })), 'no_record', 'not theirs: not what is wrong with it');
});

test('the rules of a collection: every write, only what a change touches; what a form is told', async (t) => {
  await setUp(t, 'rul_');
  const trip: CollectionDef = {
    name: 'trip',
    fields: [
      { name: 'start', type: 'date' }, { name: 'end', type: 'date' }, { name: 'invoice', type: 'bool' }, { name: 'company', type: 'text' },
      { name: 'code', type: 'text', unique: true }, { name: 'note', type: 'text' }, { name: 'secret', type: 'int' },
    ],
    access: { get: own, create: [{ roles: ['login'], fields: ['start', 'end', 'invoice', 'company', 'code', 'note'] }], update: [{ ...own[0], fields: ['start', 'end', 'invoice', 'company', 'note'] }] },
  };
  await saveCollection(trip, 0, 'ed');
  const old = Number(((await createRecord(trip, { start: '2026-12-10', end: '2026-12-01' }, editor)) as any).id);
  trip.rules = [
    { id: 'dates', type: 'check.rule', opts: { cond: { $expr: 'input.end == null || input.end >= input.start' }, field: 'end', message: { en: 'Ends before it starts', zh: '结束早于开始' } } },
    { id: 'company', type: 'check.required', when: { $expr: 'input.invoice' }, opts: { fields: 'company' } },
    { id: 'note', type: 'check.length', opts: { value: '{{input.note}}', field: 'note', max: 5 } },
    { id: 'hidden', type: 'check.rule', opts: { cond: { $expr: '(input.secret ?? 0) < 10' }, field: 'secret' } },
  ];
  assert.deepEqual(checkCollection(trip, ['trip']), []);
  await saveCollection(trip, 1, 'ed');

  const make = (data: object, who = ann) => said(createRecord(trip, data as any, who));
  assert.equal(await make({ start: '2026-12-02', end: '2026-12-01', invoice: true, note: 'too long' }), 'end:message,company:required,note:too_long', 'all together');
  assert.equal(await make({ start: '2026-12-02', end: '2026-12-01' }, editor), 'end:message', 'editors and flows too');
  assert.equal(await make({ start: '2026-12-01', end: '2026-12-02', invoice: true, company: 'Us', code: 'A' }), 'ok');
  assert.equal(await make({ secret: 11 }, editor), 'secret:message');

  // an older record that doesn't hold to a rule: only a change of what the rule reads is refused
  const up = (data: object) => said(updateRecord(trip, old, data as any, editor));
  assert.equal(await up({ note: 'hi' }), 'ok');
  assert.equal(await up({ start: '2026-12-05' }), 'end:message');
  assert.equal(await up({ invoice: true }), 'company:required');
  assert.equal(await up({ end: '2026-12-11' }), 'ok');
  assert.equal(await up({ secret: { _inc: 10 } }), 'secret:message', 'a number added to');

  // a before hook is held to them too
  const off = onRecord('trip', { before: (e) => void (e.data.note === 'x' && (e.data.note = 'longer than five')) });
  assert.equal(await make({ note: 'x' }), 'note:too_long');
  off?.();

  // a form: the rules it can run (none on a field it doesn't have); asked before it is sent, nothing is written
  const f = await formCollection(trip, ann);
  assert.deepEqual(f.rules?.map((r) => r.id), ['dates', 'company', 'note']);
  const errors = async (data: object, id?: number, who = ann) => Object.entries(await tryRecord(trip, data as any, who, id)).map(([k, v]) => `${k}:${v.error}`).join(',');
  assert.equal(await errors({ start: '2026-12-02', end: '2026-12-01', code: 'A' }), 'end:message,code:unique');
  assert.equal(await errors({ code: 'B' }), '');
  assert.equal(await errors({ note: 'ok' }, old, editor), '');
  await assert.rejects(tryRecord(trip, {}, { user: null }), /sign|allow/i);
  await assert.rejects(tryRecord(trip, { note: 'a' }, ann, old), /No such record/);

  // what is wrong with rules
  const bad = (r: any) => checkCollection({ ...trip, rules: [r] }, ['trip']).map((p) => p.code);
  for (const r of [
    { type: 'check.rule' }, { id: 'a', type: 'record.get' }, { id: 'a', type: 'check.rule', opts: { field: 'end' } }, { id: 'a', type: 'check.rule', opts: { cond: 'input.end', field: 'end' } },
    { id: 'a', type: 'check.rule', opts: { cond: { $expr: 'input.nope' }, field: 'end' } }, { id: 'a', type: 'check.rule', opts: { cond: { $expr: 'env.KEY' }, field: 'end' } }, { id: 'a', type: 'check.email', opts: { value: '{{input.note}}', field: 'nope' } },
    { id: 'a', type: 'check.rule', opts: { cond: { $expr: '1 +' }, field: 'end' } }, { id: 'a', type: 'check.format', opts: { value: '{{input.note}}', field: 'note', format: 'zip' } },
  ]) assert.ok(bad(r).includes('bad_rule'), JSON.stringify(r));
});
