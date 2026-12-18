// Plain indexes of a collection's table: references and created_by by themselves, fields with index: true; they follow
// the definition (a field that goes, an index taken away), and a rebuild of the table keeps them.
import test from 'node:test';
import assert from 'node:assert';
import { apiCache, DbHelper } from 'lupine.api';
import type { CollectionDef } from '../shared/collections';
import { checkCollection } from '../shared/collections';
import { getCollection, indexesOf, saveCollection, table } from './collections';
import { rebuildTable } from './tables';

test('indexes: references, created_by, index; follow the definition; a rebuild keeps them', async (t) => {
  const db = await DbHelper.createInstance({ ...DbHelper.getDefaultDbConfig(), type: 'sqlite', sqliteConfig: { filename: ':memory:' }, tablePrefix: 'ix_' });
  apiCache.set(apiCache.KEYS.DB, db);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
  });
  const names = async () => (await indexesOf(db, table('item'), false)).filter((x) => !x.unique).map((x) => x.name.replace(/^.*__(\w+)__i$/, '$1')).sort();
  const owner: CollectionDef = { name: 'owner', titleField: 'name', fields: [{ name: 'name', type: 'text' }] };
  const item: CollectionDef = {
    name: 'item',
    titleField: 'title',
    fields: [
      { name: 'title', type: 'text' },
      { name: 'owner', type: 'ref', ref: 'owner' },
      { name: 'status', type: 'select', options: [{ value: 'a' }, { value: 'b' }], index: true },
      { name: 'code', type: 'text', unique: true, index: true },
      { name: 'note', type: 'longtext' },
    ],
  };
  await saveCollection(owner, 0, 'ed');
  await saveCollection(item, 0, 'ed');
  assert.deepStrictEqual(await names(), ['created_by', 'owner', 'status'], 'a unique field has its unique one');

  // the indexed field goes, another gets one (SQLite doesn't drop a column with an index: dropped first, made again)
  await saveCollection({ ...item, fields: [...item.fields.filter((f) => f.name !== 'status'), { name: 'title2', type: 'text', index: true }] }, 1, 'ed');
  assert.deepStrictEqual(await names(), ['created_by', 'owner', 'title2']);
  await saveCollection({ ...item, fields: item.fields.filter((f) => f.name !== 'status').map((f) => (f.name === 'title' ? { ...f, index: true } : f)) }, 2, 'ed');
  assert.deepStrictEqual(await names(), ['created_by', 'owner', 'title']);

  // a rebuild of the table: the new one has them, the backup none of ours by the same names
  await rebuildTable((await getCollection('item'))!);
  assert.deepStrictEqual(await names(), ['created_by', 'owner', 'title']);

  // a long field can't have one
  assert.ok(checkCollection({ ...item, fields: [{ name: 'body', type: 'markdown', index: true }] }, ['owner']).some((p) => p.code === 'bad_index'));
});
