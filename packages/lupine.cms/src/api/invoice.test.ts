// What an invoice needs: lines (rows of values by columns, checked), a status that goes only the allowed ways
// (transitions), and the history of a record (what changed, by whom), shown to who may get the record.
import test from 'node:test';
import assert from 'node:assert';
import { apiCache, DbHelper } from 'lupine.api';
import type { CollectionDef } from '../shared/collections';
import { checkCollection, checkValue, errorText } from '../shared/collections';
import { createRecord, deleteRecord, recordHistory, saveCollection, updateRecord, Who } from './collections';
import { db } from './db';

const ed: Who = { user: { id: 'ed', name: 'Ed' }, editor: true };

const invoice: CollectionDef = {
  name: 'invoice',
  titleField: 'number',
  history: true,
  fields: [
    { name: 'number', type: 'text' },
    {
      name: 'lines',
      type: 'lines',
      columns: [
        { name: 'item', type: 'text', required: true },
        { name: 'qty', type: 'int', min: 1 },
        { name: 'price', type: 'number' },
        { name: 'unit', type: 'select', options: [{ value: 'h' }, { value: 'pc' }] },
      ],
    },
    { name: 'total', type: 'number', compute: "sumOf(lines, 'qty * price')" } as any,
    {
      name: 'status',
      type: 'select',
      options: [{ value: 'draft' }, { value: 'sent' }, { value: 'paid' }, { value: 'void' }],
      transitions: { '': ['draft'], draft: ['sent', 'void'], sent: ['paid', 'void'] },
    },
    { name: 'secret', type: 'text', secret: true } as any,
  ],
};

test('lines: rows by the columns, numbers from texts, empty rows left out, errors with the row', () => {
  const f = invoice.fields[1];
  const ok = checkValue(f, [{ item: 'Work', qty: '2', price: '12.5', unit: 'h' }, {}, { item: '', qty: '' }, { item: 'Box', qty: 1 }]);
  assert.deepStrictEqual(ok, { value: [{ item: 'Work', qty: 2, price: 12.5, unit: 'h' }, { item: 'Box', qty: 1 }] });
  assert.deepStrictEqual(checkValue(f, JSON.stringify([{ item: 'A' }])), { value: [{ item: 'A' }] }, 'JSON text');
  assert.deepStrictEqual(checkValue(f, []), { value: null });
  const bad = checkValue(f, [{ item: 'A' }, { item: 'B', qty: 0 }]) as any;
  assert.strictEqual(bad.error, 'line');
  assert.deepStrictEqual(bad.params, { row: 2, column: 'qty', error: 'too_small' });
  assert.strictEqual(errorText(bad, 'en'), 'Row 2: qty is not valid');
  const labelled = checkValue({ ...f, columns: f.columns!.map((c) => (c.name === 'qty' ? { ...c, label: { en: 'Quantity', zh: '数量' } } : c)) }, [{ item: 'A', qty: 'x' }]) as any;
  assert.strictEqual(errorText(labelled, 'en'), 'Row 1: Quantity is not valid', 'its label in the language');
  assert.strictEqual(labelled.params.column, 'qty');
  assert.strictEqual((checkValue(f, [{ qty: 1 }]) as any).params.error, 'required');
  assert.strictEqual((checkValue(f, [{ item: 'A', unit: 'kg' }]) as any).params.error, 'option');
  assert.strictEqual((checkValue(f, 'x') as any).error, 'type');
  assert.strictEqual((checkValue({ ...f, max: 1 }, [{ item: 'A' }, { item: 'B' }]) as any).error, 'too_many');

  // the definition: columns, transitions, history
  const problems = (d: CollectionDef) => checkCollection(d, []).map((p) => p.code);
  assert.deepStrictEqual(problems(invoice), []);
  assert.ok(problems({ ...invoice, fields: [{ name: 'lines', type: 'lines' }] }).includes('bad_columns'));
  assert.ok(problems({ ...invoice, fields: [{ name: 'lines', type: 'lines', columns: [{ name: 'a', type: 'image' as any }] }] }).includes('bad_columns'));
  assert.ok(problems({ ...invoice, fields: [{ name: 's', type: 'select', options: [{ value: 'a' }], transitions: { a: ['b'] } }] }).includes('bad_transitions'));
  assert.ok(problems({ ...invoice, history: { fields: ['nope'] } }).includes('bad_history'));
});

test('transitions and history of records', async (t) => {
  const d = await DbHelper.createInstance({ ...DbHelper.getDefaultDbConfig(), type: 'sqlite', sqliteConfig: { filename: ':memory:' }, tablePrefix: 'iv_' });
  apiCache.set(apiCache.KEYS.DB, d);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (d as any).close?.();
  });
  await saveCollection(invoice, 0, 'ed');

  // a new one starts as a draft only; the lines are kept as rows, the total worked out from them
  await assert.rejects(createRecord(invoice, { number: 'X', status: 'paid' }, ed), (e: any) => e.code === 'invalid' && e.errors.status.error === 'bad_transition');
  const r = (await createRecord(invoice, { number: 'A-1', status: 'draft', lines: [{ item: 'Work', qty: 2, price: 10 }], secret: 's' }, ed)) as any;
  assert.deepStrictEqual(r.lines, [{ item: 'Work', qty: 2, price: 10 }]);
  assert.strictEqual(r.total, 20);

  // draft → paid is not allowed; draft → sent → paid is; paid stays
  await assert.rejects(updateRecord(invoice, r.id, { status: 'paid' }, ed), (e: any) => e.errors?.status?.params?.from === 'draft');
  await updateRecord(invoice, r.id, { status: 'sent', lines: [{ item: 'Work', qty: 3, price: 10 }] }, ed);
  await updateRecord(invoice, r.id, { status: 'paid' }, ed);
  await assert.rejects(updateRecord(invoice, r.id, { status: 'void' }, ed));
  await updateRecord(invoice, r.id, { number: 'A-1b' }, ed);
  // the server's own writes (a flow) go any way
  await updateRecord(invoice, r.id, { status: 'draft' }, { user: null, editor: true, server: true });

  const h = (await recordHistory(invoice, r.id, ed))!;
  assert.deepStrictEqual(h.map((x) => x.action), ['update', 'update', 'update', 'update', 'create']);
  assert.deepStrictEqual(h[4].by, { id: 'ed', name: 'Ed' });
  assert.ok(!h[4].changes.some((c) => c.field === 'secret'), 'not the secret field');
  const sent = h[3].changes;
  assert.deepStrictEqual(sent.find((c) => c.field === 'status'), { field: 'status', from: 'draft', to: 'sent' });
  assert.deepStrictEqual(sent.find((c) => c.field === 'total'), { field: 'total', from: 20, to: 30 }, 'computed fields too');
  assert.deepStrictEqual(h[1].changes, [{ field: 'number', from: 'A-1', to: 'A-1b' }]);
  assert.strictEqual(h[0].by, null, 'the server');
  assert.strictEqual((await recordHistory(invoice, r.id, ed, 2))!.length, 2);

  // only these fields; a visitor who may not get the record gets none; a deleted record's history stays (deleted)
  await saveCollection({ ...invoice, history: { fields: ['status'] } }, 1, 'ed');
  const only = { ...invoice, history: { fields: ['status'] } };
  await updateRecord(only, r.id, { number: 'A-1c' }, ed);
  assert.strictEqual((await recordHistory(only, r.id, ed))!.length, 5, 'a change of no kept field: none');
  assert.strictEqual(await recordHistory(only, r.id, { user: null }), null);
  await deleteRecord(only, r.id, ed);
  assert.strictEqual(await recordHistory(only, r.id, ed), null, 'no record');
  const rows = await (await db()).select<{ action: string }>('SELECT action FROM $__cms_history WHERE record_id = ? ORDER BY id DESC', [r.id]);
  assert.strictEqual(rows[0].action, 'delete');
});
