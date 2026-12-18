import test from 'node:test';
import assert from 'node:assert';
import { apiCache, DbHelper } from 'lupine.api';
import type { CollectionDef } from '../shared/collections';
import { createRecord, DataError, getCollection, listRecords, saveCollection, Who } from './collections';
import { applyCollectionDraft, compareCollection, discardDraft, draftOf, planRebuild, saveCollectionDraft } from './collection-drafts';
import { checkTable, listBackups } from './tables';

const editor: Who = { user: { id: 'ed' }, editor: true };
const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    if (e instanceof DataError) return e.code;
    throw e;
  }
  return 'done';
};

test('drafts: Save keeps the draft (the table as it is), Apply makes the table follow', async (t) => {
  const db = await DbHelper.createInstance({ ...DbHelper.getDefaultDbConfig(), type: 'sqlite', sqliteConfig: { filename: ':memory:' }, tablePrefix: 'dr_' });
  apiCache.set(apiCache.KEYS.DB, db);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
  });

  const v1: CollectionDef = {
    name: 'book',
    titleField: 'title',
    fields: [
      { name: 'title', type: 'text', required: true },
      { name: 'price', type: 'text' },
      { name: 'note', type: 'text' },
    ],
  };
  // a new collection: its table at once
  assert.deepStrictEqual(await saveCollectionDraft(v1, 0, 'ed'), { rev: 1, pending: [] });
  assert.deepStrictEqual((await checkTable(v1)).problems, []);
  for (const [title, price, note] of [['A', '10', 'n1'], ['B', 'free', null]]) await createRecord(v1, { title, price, note }, editor);

  // only labels: they take effect, nothing waits
  const labels: CollectionDef = { ...v1, label: 'Books', fields: v1.fields.map((f) => ({ ...f, label: f.name.toUpperCase() })) };
  assert.deepStrictEqual(await saveCollectionDraft(labels, 1, 'ed'), { rev: 2, pending: [] });
  assert.strictEqual((await getCollection('book'))!.fields[0].label, 'TITLE');
  assert.strictEqual(await draftOf('book'), null);

  // a rename, a new field, a type, a field that goes; a label too, and the title field on the renamed one
  const v2: CollectionDef = {
    ...labels,
    titleField: 'name',
    fields: [
      { name: 'name', type: 'text', required: true, label: 'Name' },
      { name: 'price', type: 'number', label: 'Price' },
      { name: 'pages', type: 'int' },
    ],
  };
  const saved = await saveCollectionDraft(v2, 2, 'ed', { name: 'title' });
  assert.strictEqual(saved.rev, 3);
  assert.deepStrictEqual(saved.pending.map((p) => `${p.kind}:${p.name}`).sort(), ['add:pages', 'change:price', 'drop:note', 'rename:name']);
  // the table and the definition in use are as they were (the label of the renamed field: taken)
  const live = (await getCollection('book'))!;
  assert.deepStrictEqual(live.fields.map((f) => `${f.name}:${f.type}`), ['title:text', 'price:text', 'note:text']);
  assert.strictEqual(live.fields[0].label, 'Name');
  assert.strictEqual(live.fields[1].label, 'Price');
  assert.strictEqual(live.titleField, 'title'); // name is not there yet
  assert.deepStrictEqual((await checkTable(live)).problems, []);
  assert.strictEqual((await draftOf('book'))!.pending.length, 4);

  // the table against the draft: the rename, the new column, the type, the column that goes (with a value)
  const c = await compareCollection(v2, { name: 'title' });
  const kinds = c.problems.map((p) => `${p.kind}:${p.name}${p.from ? '<' + p.from : ''}:${p.safe}`).sort();
  assert.deepStrictEqual(kinds, ['extra:note:false', 'missing:pages:true', 'rename:name<title:true', 'type:price:false']);
  assert.strictEqual(await code(compareCollection(v2, { name: 'nope' })), 'bad_rename');

  // Apply: refused while it loses data (note has a value, "free" is not a number); force: backed up, then rebuilt
  assert.strictEqual(await code(applyCollectionDraft('book', 3, 'ed')), 'has_data');
  assert.strictEqual(await code(applyCollectionDraft('book', 2, 'ed', true)), 'conflict');
  assert.deepStrictEqual(await listBackups('book'), []);
  const done = await applyCollectionDraft('book', 3, 'ed', true);
  assert.strictEqual(done.rev, 4);
  assert.ok(done.backup?.startsWith('dr_c_book__bak_'));
  assert.deepStrictEqual(done.check.problems, []);
  const def = (await getCollection('book'))!;
  assert.deepStrictEqual(def.fields.map((f) => `${f.name}:${f.type}`), ['name:text', 'price:number', 'pages:int']);
  assert.strictEqual(def.titleField, 'name');
  const rows = (await listRecords(def, { sort: ['id'] }, editor)).items.map((x: any) => `${x.name}:${x.price}`);
  assert.deepStrictEqual(rows, ['A:10', 'B:null']);
  assert.strictEqual(await draftOf('book'), null);
  // no draft: the applied definition (a table changed by hand follows it again)
  assert.deepStrictEqual((await applyCollectionDraft('book', 4, 'ed')).check.problems, []);

  // a change that loses nothing: applied without force (no backup); a draft discarded
  const v3: CollectionDef = { ...def, fields: [...def.fields, { name: 'isbn', type: 'text', unique: true }] };
  assert.deepStrictEqual((await saveCollectionDraft(v3, 4, 'ed')).pending, [{ kind: 'add', name: 'isbn' }]);
  const plain = await applyCollectionDraft('book', 5, 'ed');
  assert.strictEqual(plain.backup, undefined);
  assert.deepStrictEqual(plain.check.problems, []);
  assert.strictEqual((await listBackups('book')).length, 1);
  const v4: CollectionDef = { ...v3, fields: v3.fields.filter((f) => f.name !== 'pages') };
  await saveCollectionDraft(v4, 6, 'ed');
  assert.ok(await draftOf('book'));
  await discardDraft('book');
  assert.strictEqual(await draftOf('book'), null);
  assert.ok((await getCollection('book'))!.fields.some((f) => f.name === 'pages'));

  // unique on values that repeat: refused even with force, nothing changed
  await createRecord((await getCollection('book'))!, { name: 'A' }, editor);
  const v5: CollectionDef = { ...v3, fields: v3.fields.map((f) => (f.name === 'name' ? { ...f, unique: true } : f)) };
  await saveCollectionDraft(v5, 7, 'ed');
  assert.strictEqual(await code(applyCollectionDraft('book', 8, 'ed', true)), 'not_unique');
  assert.ok(await draftOf('book'));
  // a rebuild by the saved draft: its rename kept (the plan says so), the table backed up
  await discardDraft('book');
  const v6: CollectionDef = { ...v3, fields: v3.fields.map((f) => (f.name === 'pages' ? { ...f, name: 'leaves' } : f)) };
  await saveCollectionDraft(v6, 8, 'ed', { leaves: 'pages' });
  const plan = await planRebuild('book');
  assert.ok(plan.kept.includes('leaves') && !plan.lost.length, JSON.stringify(plan));
  const rebuilt = await applyCollectionDraft('book', 9, 'ed', true, true);
  assert.ok(rebuilt.backup);
  assert.deepStrictEqual(rebuilt.check.problems, []);
  assert.strictEqual((await listBackups('book')).length, 2);
  assert.ok((await getCollection('book'))!.fields.some((f) => f.name === 'leaves'));
  // a direct save (an import, the MCP) drops the draft
  await saveCollectionDraft({ ...v6, fields: [...v6.fields, { name: 'x', type: 'text' }] }, 10, 'ed');
  assert.ok(await draftOf('book'));
  await saveCollection((await getCollection('book'))!, 11, 'ed');
  assert.strictEqual(await draftOf('book'), null);
});
