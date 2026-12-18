// Records of a team (S13): a rule takes the values of a field of other records (the teams they are in), for list, get,
// update and create; a new record or a change into a team they are not in is refused (and nothing is written); what
// visitors ask may not look into other records.
import test from 'node:test';
import assert from 'node:assert';
import { apiCache, DbHelper } from 'lupine.api';
import type { CollectionDef, Filter } from '../shared/collections';
import { createRecord, DataError, getRecord, listRecords, saveCollection, updateRecord, Who } from './collections';

const ed: Who = { user: { id: 'ed' }, editor: true };
const ann: Who = { user: { id: 'm1', roles: ['member'] } };
const bob: Who = { user: { id: 'm2', roles: ['member'] } };
const nobody: Who = { user: null };
const refused = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    if (e instanceof DataError) return e.code;
    throw e;
  }
  return 'done';
};

test('records of a team: only its members', async (t) => {
  const db = await DbHelper.createInstance({ ...DbHelper.getDefaultDbConfig(), type: 'sqlite', sqliteConfig: { filename: ':memory:' }, tablePrefix: 'tm_' });
  apiCache.set(apiCache.KEYS.DB, db);
  t.after(() => apiCache.set(apiCache.KEYS.DB, undefined));

  const mine: Filter = { team: { _in: { from: 'team_member', field: 'team', filter: { member: '$USER' } } } };
  const team: CollectionDef = { name: 'team', titleField: 'name', fields: [{ name: 'name', type: 'text', required: true }] };
  const member: CollectionDef = { name: 'team_member', fields: [{ name: 'team', type: 'ref', ref: 'team', required: true }, { name: 'member', type: 'text', required: true }, { name: 'role', type: 'text' }] };
  const rule = [{ roles: ['login'], filter: mine }];
  const task: CollectionDef = {
    name: 'task', titleField: 'title',
    fields: [{ name: 'team', type: 'ref', ref: 'team', required: true }, { name: 'title', type: 'text', required: true }],
    access: { list: rule, get: rule, create: rule, update: rule, delete: rule },
  };
  for (const c of [team, member, task]) assert.strictEqual(await saveCollection(c, 0, 'ed'), 1);
  await createRecord(team, { name: 'A' }, ed);
  await createRecord(team, { name: 'B' }, ed);
  await createRecord(member, { team: 1, member: 'm1', role: 'owner' }, ed);
  await createRecord(member, { team: 2, member: 'm2', role: 'owner' }, ed);
  await createRecord(task, { team: 1, title: 'a1' }, ed);
  await createRecord(task, { team: 2, title: 'b1' }, ed);

  // they see the tasks of their teams
  assert.deepStrictEqual((await listRecords(task, {}, ann)).items.map((x: any) => x.title), ['a1']);
  assert.deepStrictEqual((await listRecords(task, {}, bob)).items.map((x: any) => x.title), ['b1']);
  assert.strictEqual(await getRecord(task, 2, ann), null);
  assert.strictEqual(await refused(listRecords(task, {}, nobody)), 'sign_in');

  // a new one: in their team, not in another
  const a2 = await createRecord(task, { team: 1, title: 'a2' }, ann);
  assert.strictEqual((a2 as any).title, 'a2');
  assert.strictEqual(await refused(createRecord(task, { team: 2, title: 'sneaky' }, ann)), 'forbidden');
  assert.deepStrictEqual((await listRecords(task, { sort: ['id'] }, ed)).items.map((x: any) => x.title), ['a1', 'b1', 'a2'], 'nothing written');

  // changed: within the team, yes; moved to another team, no (and it stays)
  await updateRecord(task, 1, { title: 'a1!' }, ann);
  assert.strictEqual(await refused(updateRecord(task, 1, { team: 2 }, ann)), 'forbidden');
  assert.strictEqual(((await getRecord(task, 1, ed)) as any).team, 1);
  assert.strictEqual(await refused(updateRecord(task, 2, { title: 'x' }, ann)), 'no_record');

  // joined team B: its tasks come
  await createRecord(member, { team: 2, member: 'm1' }, ed);
  assert.deepStrictEqual((await listRecords(task, { sort: ['id'] }, ann)).items.map((x: any) => x.title), ['a1!', 'b1', 'a2']);

  // what a visitor asks may not look into other records
  assert.strictEqual(await refused(listRecords(task, { filter: mine }, ann)), 'bad_filter');
});
