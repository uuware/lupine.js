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
