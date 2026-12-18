import test from 'node:test';
import assert from 'node:assert';
import { apiCache, DbHelper } from 'lupine.api';
import type { CollectionDef } from '../shared/collections';
import { parseCsv } from '../shared/csv';
import { createRecord, listRecords, onRecord, saveCollection, Who } from './collections';
import { exportCsv, importCsv } from './csv';

const ed: Who = { user: { id: 'ed', name: 'ed' }, editor: true };

test('csv of records: export, a check first, then written (new and changed), errors by line', async (t) => {
  const db = await DbHelper.createInstance({ ...DbHelper.getDefaultDbConfig(), type: 'sqlite', sqliteConfig: { filename: ':memory:' }, tablePrefix: 'v_' });
  apiCache.set(apiCache.KEYS.DB, db);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
  });
  const def: CollectionDef = {
    name: 'item',
    titleField: 'name',
    fields: [
      { name: 'name', type: 'text', required: true, label: { zh: '名字', en: 'Name' } },
      { name: 'price', type: 'number', min: 0 },
      { name: 'top', type: 'bool' },
      { name: 'title', type: 'i18n' },
      { name: 'code', type: 'text', unique: true },
    ],
  };
  await saveCollection(def, 0, 'ed');
  await createRecord(def, { name: '=SUM(A1)', price: 9.5, top: true, title: { zh: '苹果', en: 'Apple' }, code: 'A' }, ed);
  await createRecord(def, { name: 'two, "quoted"', price: 3, code: 'B' }, ed);

  const text = await exportCsv(def, ed);
  const rows = parseCsv(text);
  assert.deepStrictEqual(rows[0], ['id', 'name', 'price', 'top', 'title', 'code', 'created_at', 'updated_at', 'created_by', 'updated_by']);
  assert.deepStrictEqual(rows[1].slice(0, 6), ['1', "'=SUM(A1)", '9.5', 'true', '{"zh":"苹果","en":"Apple"}', 'A']);
  assert.deepStrictEqual(rows[2].slice(0, 6), ['2', 'two, "quoted"', '3', '', '', 'B']);
  const only = parseCsv(await exportCsv(def, ed, { price: { _lt: 5 } }));
  assert.strictEqual(only.length, 2);

  // labels as column names, an unknown column, a change by id, new ones, bad rows
  const csv = ['id,名字,price,top,colour,code', '1,Apple,10,是,red,A', ',Pear,2,no,green,P', ',,1,,,Q', ',Plum,cheap,,,R', '99,Ghost,1,,,G', ',Dup,1,,,B'].join('\n');
  let hooked = 0;
  onRecord('item', { after: () => void hooked++ });
  const check = await importCsv(def, csv, ed, false);
  assert.strictEqual(check.written, false);
  assert.deepStrictEqual(check.ignored, ['colour']);
  assert.deepStrictEqual([check.rows, check.created, check.updated, check.failed], [6, 2, 2, 2]);
  assert.deepStrictEqual(check.lines.map((l) => `${l.line}:${Object.keys(l.errors || {}).join('+')}`), ['4:name', '5:price']);
  assert.strictEqual((await listRecords(def, { limit: 50 }, ed)).total, 2);
  assert.strictEqual(hooked, 0);

  const done = await importCsv(def, csv, ed, true);
  assert.deepStrictEqual([done.created, done.updated, done.failed], [1, 1, 4]);
  assert.deepStrictEqual(done.lines.map((l) => `${l.line}:${l.message || Object.keys(l.errors || {}).join('+')}`), ['4:name', '5:price', '6:No such record (or not yours).', '7:code']);
  const all = (await listRecords(def, { limit: 50, sort: ['id'] }, ed)).items as any[];
  assert.deepStrictEqual(all.map((r) => `${r.id}:${r.name}:${r.price}:${r.top}`), ['1:Apple:10:true', '2:two, "quoted":3:null', '3:Pear:2:false']);
  assert.strictEqual(all[0].title.zh, '苹果');
  assert.strictEqual(hooked, 2);

  await assert.rejects(importCsv(def, 'a,b\n1,2', ed, false), /No column/);
  await assert.rejects(importCsv(def, '', ed, false), /no rows/);
});

test('csv of a member: by the rules of export, their own records, the fields it allows', async (t) => {
  const db = await DbHelper.createInstance({ ...DbHelper.getDefaultDbConfig(), type: 'sqlite', sqliteConfig: { filename: ':memory:' }, tablePrefix: 'v_' });
  apiCache.set(apiCache.KEYS.DB, db);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
  });
  const mine = { created_by: '$USER' };
  const def: CollectionDef = {
    name: 'entry',
    fields: [{ name: 'amount', type: 'number' }, { name: 'note', type: 'text' }, { name: 'secret', type: 'text' }],
    access: { list: [{ roles: ['login'], filter: mine }], create: [{ roles: ['login'] }], export: [{ roles: ['login'], filter: mine, fields: ['amount', 'note'] }] },
  };
  await saveCollection(def, 0, 'ed');
  const ann: Who = { user: { id: 'm1', name: 'Ann' } };
  const bob: Who = { user: { id: 'm2', name: 'Bob' } };
  await createRecord(def, { amount: 12, note: 'lunch', secret: 'x' }, ann);
  await createRecord(def, { amount: 30, note: 'taxi' }, ann);
  await createRecord(def, { amount: 99, note: 'bob' }, bob);
  const rows = parseCsv(await exportCsv(def, ann));
  assert.deepStrictEqual(rows[0], ['id', 'amount', 'note', 'created_at']);
  assert.deepStrictEqual(rows.slice(1).map((r) => r.slice(0, 3)), [['1', '12', 'lunch'], ['2', '30', 'taxi']]);
  assert.strictEqual(parseCsv(await exportCsv(def, ann, { amount: { _gt: 20 } })).length, 2, 'a filter of theirs: within their own');
  assert.strictEqual(parseCsv(await exportCsv(def, ann, { created_by: 'm2' })).length, 1, 'not Bob\'s');
  await assert.rejects(exportCsv(def, { user: null }), (e: any) => e.code === 'sign_in');
  await assert.rejects(exportCsv({ ...def, access: { ...def.access, export: undefined } }, ann), (e: any) => e.code === 'forbidden');
});
