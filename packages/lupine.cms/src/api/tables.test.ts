import test from 'node:test';
import assert from 'node:assert';
import { apiCache, DbHelper } from 'lupine.api';
import type { CollectionDef } from '../shared/collections';
import { createRecord, DataError, deleteCollection, getCollection, listRecords, saveCollection, Who } from './collections';
import { checkTable, dropBackup, fit, fixTable, listBackups, rebuildPlan, rebuildTable, restoreBackup } from './tables';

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

test('tables: renamed fields keep their values; the table against the definition; fix, rebuild, backups', async (t) => {
  const db = await DbHelper.createInstance({ ...DbHelper.getDefaultDbConfig(), type: 'sqlite', sqliteConfig: { filename: ':memory:' }, tablePrefix: 'tb_' });
  apiCache.set(apiCache.KEYS.DB, db);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
  });

  const v1: CollectionDef = {
    name: 'item',
    fields: [
      { name: 'title', type: 'text', required: true, unique: true },
      { name: 'price', type: 'text' },
      { name: 'note', type: 'text' },
    ],
  };
  assert.strictEqual(await saveCollection(v1, 0, 'ed'), 1);
  for (const [title, price, note] of [['A', '10', 'n1'], ['B', '2.5', null], ['C', 'free', 'n3']]) await createRecord(v1, { title, price, note }, editor);
  assert.deepStrictEqual((await checkTable(v1)).problems, []);

  // a rename: the column with its values (and its unique index)
  const v2: CollectionDef = { ...v1, fields: [{ ...v1.fields[0], name: 'name' }, v1.fields[1], v1.fields[2]] };
  assert.strictEqual(await code(saveCollection(v2, 1, 'ed')), 'has_data'); // without the rename: title goes, name is new
  assert.strictEqual(await code(saveCollection(v2, 1, 'ed', { renames: { name: 'nope' } })), 'bad_rename');
  assert.strictEqual(await saveCollection(v2, 1, 'ed', { renames: { name: 'title' } }), 2);
  const names = (await listRecords(v2, { sort: ['id'] }, editor)).items.map((x: any) => x.name);
  assert.deepStrictEqual(names, ['A', 'B', 'C']);
  assert.deepStrictEqual((await checkTable(v2)).problems, []);
  assert.strictEqual(await code(createRecord(v2, { name: 'A' }, editor)), 'invalid');

  // a type the values don't fit: refused; kept: the definition saved, the table as it was
  const v3: CollectionDef = { ...v2, fields: [v2.fields[0], { name: 'price', type: 'number' }, { name: 'extra', type: 'int' }] };
  assert.strictEqual(await code(saveCollection(v3, 2, 'ed')), 'has_data');
  assert.strictEqual(await saveCollection(v3, 2, 'ed', { keep: true }), 3);
  const def = (await getCollection('item'))!;
  let c = await checkTable(def);
  const by = (k: string) => c.problems.filter((p) => p.kind === k).map((p) => `${p.name}:${p.safe}:${p.unfit ?? p.filled ?? ''}`);
  assert.deepStrictEqual(by('type'), ['price:false:1']); // "free" is not a number
  assert.deepStrictEqual(by('extra'), ['note:false:2']);
  assert.deepStrictEqual(by('missing'), []); // extra was added (a new field is safe)
  assert.ok(c.problems.find((p) => p.kind === 'type')!.sql.some((s) => s.includes('tb_c_item')));

  // fix: only what loses nothing
  c = await fixTable(def);
  assert.strictEqual(c.problems.length, 2);

  // a rebuild: the plan, then the table by the definition; the old one a backup
  const plan = await rebuildPlan(def);
  assert.deepStrictEqual(plan.kept, ['name', 'extra']);
  assert.deepStrictEqual(plan.converted, [{ name: 'price', unfit: 1 }]);
  assert.deepStrictEqual(plan.lost, [{ name: 'note', filled: 2 }]);
  const done = await rebuildTable(def);
  assert.match(done.backup, /^tb_c_item__bak_\d{8}_\d{6}$/);
  assert.deepStrictEqual((await checkTable(def)).problems, []);
  const rows = (await listRecords(def, { sort: ['id'] }, editor)).items.map((x: any) => [x.id, x.name, x.price, x.created_by]);
  assert.deepStrictEqual(rows, [[1, 'A', 10, 'ed'], [2, 'B', 2.5, 'ed'], [3, 'C', null, 'ed']]);
  assert.strictEqual(await code(createRecord(def, { name: 'A' }, editor)), 'invalid'); // the unique index is back
  assert.strictEqual(((await createRecord(def, { name: 'D' }, editor)) as any).id, 4);

  // the backups: restored (the table now: a backup too), dropped
  const backups = await listBackups('item');
  assert.strictEqual(backups.length, 1);
  assert.strictEqual(backups[0].count, 3);
  await new Promise((r) => setTimeout(r, 1100)); // another second: another name
  await restoreBackup(def, backups[0].table);
  assert.strictEqual((await listBackups('item')).length, 1);
  assert.deepStrictEqual((await checkTable(def)).problems.map((p) => p.kind).sort(), ['extra', 'type']);
  assert.strictEqual(await code(dropBackup('item', 'tb_page')), 'no_backup');
  await dropBackup('item', (await listBackups('item'))[0].table);
  assert.strictEqual((await listBackups('item')).length, 0);
  // a collection that goes takes its backups with it
  await rebuildTable(def);
  assert.strictEqual((await listBackups('item')).length, 1);
  await deleteCollection('item', true);
  assert.strictEqual((await listBackups('item')).length, 0);

  // values of a table as values of a field
  assert.deepStrictEqual(fit({ name: 'x', type: 'bool' }, '1'), { value: 1 });
  assert.deepStrictEqual(fit({ name: 'x', type: 'json' }, '[1]'), { value: '[1]' });
  assert.strictEqual(fit({ name: 'x', type: 'email' }, 'nope'), null);
});
