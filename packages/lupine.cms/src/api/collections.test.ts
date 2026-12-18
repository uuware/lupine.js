import test from 'node:test';
import assert from 'node:assert';
import { apiCache, DbHelper } from 'lupine.api';
import type { CollectionDef } from '../shared/collections';
import { aggregateRecords, createRecord, DataError, deleteCollection, deleteRecord, getCollection, getRecord, listCollections, listRecords, onRecord, saveCollection, updateRecord, Who } from './collections';

const editor: Who = { user: { id: 'ed' }, editor: true };
const nobody: Who = { user: null };
const ann: Who = { user: { id: 'ann', roles: ['member'] } };
const bob: Who = { user: { id: 'bob' } };
/** the code of the refusal (and the errors of the fields) */
const refused = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    if (e instanceof DataError) return e.errors ? `${e.code} ${Object.entries(e.errors).map(([k, v]) => `${k}:${v.error}`).join(',')}` : e.code;
    throw e;
  }
  return 'done';
};

test('collections: tables, rules, records, changes that keep the data', async (t) => {
  const db = await DbHelper.createInstance({ ...DbHelper.getDefaultDbConfig(), type: 'sqlite', sqliteConfig: { filename: ':memory:' }, tablePrefix: 't_' });
  apiCache.set(apiCache.KEYS.DB, db);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
  });

  const author: CollectionDef = { name: 'author', fields: [{ name: 'name', type: 'text', required: true, unique: true }], titleField: 'name', access: { get: [{ roles: ['public'] }] } };
  assert.strictEqual(await saveCollection(author, 0, 'ed'), 1);
  const news: CollectionDef = {
    name: 'news',
    titleField: 'title',
    sort: ['-id'],
    fields: [
      { name: 'title', type: 'text', required: true },
      { name: 'body', type: 'i18n' },
      { name: 'author', type: 'ref', ref: 'author' },
      { name: 'views', type: 'int', default: 0 },
      { name: 'top', type: 'bool' },
      { name: 'tags', type: 'json' },
    ],
    access: {
      list: [{ roles: ['public'], filter: { top: true }, fields: ['title', 'author', 'top'] }, { roles: ['member'] }],
      get: [{ roles: ['public'] }],
      create: [{ roles: ['login'], fields: ['title', 'body', 'author'] }],
      update: [{ roles: ['login'], filter: { created_by: '$USER' }, fields: ['title', 'body'] }],
    },
  };
  assert.strictEqual(await saveCollection(news, 0, 'ed'), 1);
  assert.strictEqual(await refused(saveCollection(news, 0, 'ed')), 'conflict');

  const a1 = (await createRecord(author, { name: 'Ann' }, editor)) as any;
  assert.strictEqual(await refused(createRecord(author, { name: 'Ann' }, editor)), 'invalid name:unique');
  for (let i = 1; i <= 5; i++) await createRecord(news, { title: `News ${i}`, top: i % 2 === 1, author: a1.id, body: { en: `Body ${i}`, zh: `正文 ${i}` }, tags: ['a', i] }, editor);

  // visitors: only the top ones, only some fields; members: all
  const pub = await listRecords(news, { limit: 2, expand: ['author'] }, nobody);
  assert.strictEqual(pub.total, 3);
  assert.deepStrictEqual(pub.items, [
    { id: 5, title: 'News 5', author: { id: 1, title: 'Ann' }, top: true },
    { id: 3, title: 'News 3', author: { id: 1, title: 'Ann' }, top: true },
  ]);
  assert.deepStrictEqual((await listRecords(news, { offset: 2 }, nobody)).items.map((x) => x.id), [1]);
  assert.strictEqual((await listRecords(news, {}, ann)).total, 5);
  assert.deepStrictEqual((await listRecords(news, { filter: { title: { _contains: '4' } }, fields: ['title', 'tags', 'body'] }, ann)).items, [{ id: 4, title: 'News 4', body: { en: 'Body 4', zh: '正文 4' }, tags: ['a', 4] }]);
  // a filter on a field they may not read, and an unknown one
  assert.strictEqual(await refused(listRecords(news, { filter: { views: 0 } }, nobody)), 'bad_filter');
  assert.strictEqual(await refused(listRecords(news, { sort: ['secret'] }, ann)), 'bad_sort');
  assert.strictEqual(((await getRecord(news, 2, nobody)) as any).top, false);

  // writing: signed in, only the allowed fields; their own only
  assert.strictEqual(await refused(createRecord(news, { title: 'x' }, nobody)), 'sign_in');
  assert.strictEqual(await refused(createRecord(news, { title: '', views: 9, author: 99 }, ann)), 'invalid views:unknown,title:required');
  assert.strictEqual(await refused(createRecord(news, { title: 'x', author: 99 }, ann)), 'invalid author:ref');
  const mine = (await createRecord(news, { title: 'Mine', author: a1.id }, ann)) as any;
  assert.strictEqual(mine.created_by, 'ann');
  assert.strictEqual(mine.views, 0);
  assert.strictEqual(await refused(updateRecord(news, mine.id, { title: 'Bob was here' }, bob)), 'no_record');
  assert.strictEqual(((await updateRecord(news, mine.id, { title: 'Mine, changed' }, ann)) as any).title, 'Mine, changed');
  assert.strictEqual(await refused(deleteRecord(news, mine.id, ann)), 'forbidden');
  assert.strictEqual(await deleteRecord(news, mine.id, editor), true);

  // changes of the definition: a new field; a filled one can't go or change its type; unique only without repeats
  const plus = { ...news, fields: [...news.fields, { name: 'summary', type: 'text' as const }] };
  assert.strictEqual(await saveCollection(plus, 1, 'ed'), 2);
  await updateRecord(news, 1, { title: 'News 5' }, editor);
  const less = { ...plus, fields: plus.fields.filter((f) => f.name !== 'views') };
  assert.strictEqual(await refused(saveCollection(less, 2, 'ed')), 'has_data');
  assert.strictEqual(await refused(saveCollection({ ...plus, fields: plus.fields.map((f) => (f.name === 'title' ? { ...f, type: 'int' as const } : f)) }, 2, 'ed')), 'has_data');
  assert.strictEqual(await refused(saveCollection({ ...plus, fields: plus.fields.map((f) => (f.name === 'title' ? { ...f, unique: true } : f)) }, 2, 'ed')), 'not_unique');
  // views is filled with defaults: emptied, it may go
  await db.execute('UPDATE t_c_news SET views = NULL');
  assert.strictEqual(await saveCollection({ ...less, fields: less.fields.filter((f) => f.name !== 'summary') }, 2, 'ed'), 3);
  assert.deepStrictEqual(Object.keys((await getRecord((await getCollection('news'))!, 2, editor))!).sort(), ['author', 'body', 'created_at', 'created_by', 'id', 'tags', 'title', 'top', 'updated_at', 'updated_by']);
  // a number field that is empty may become text
  const views2 = { ...less, fields: [...less.fields.filter((f) => f.name !== 'summary'), { name: 'n', type: 'int' as const }] };
  assert.strictEqual(await saveCollection(views2, 3, 'ed'), 4);
  assert.strictEqual(await saveCollection({ ...views2, fields: views2.fields.map((f) => (f.name === 'n' ? { ...f, type: 'text' as const } : f)) }, 4, 'ed'), 5);

  // the app's hooks: before changes the values or refuses; after sees the record; a refused write runs none
  const seen: string[] = [];
  const off = onRecord('author', {
    before: (e) => {
      seen.push(`before ${e.action} ${e.id ?? ''}`);
      if (e.action !== 'delete' && typeof e.data.name === 'string') e.data.name = e.data.name.trim().toUpperCase();
      if (e.data.name === 'NOBODY') throw new DataError(400, 'invalid', 'No.', { name: { error: 'type' } });
    },
    after: (e) => {
      seen.push(`after ${e.action} ${e.id} ${e.data.name}`);
      throw new Error('the after hook failed: the write stands');
    },
  });
  const all = onRecord('*', { after: (e) => void seen.push(`* ${e.collection.name} ${e.action}`) });
  const bo = (await createRecord(author, { name: ' bo ' }, editor)) as any;
  assert.strictEqual(bo.name, 'BO');
  assert.strictEqual(await refused(createRecord(author, { name: 'nobody' }, editor)), 'invalid name:type');
  assert.strictEqual(await refused(createRecord(author, { name: 'bo' }, editor)), 'invalid name:unique');
  await updateRecord(author, bo.id, { name: 'bob' }, editor);
  assert.strictEqual(await refused(deleteRecord(author, bo.id, ann)), 'forbidden');
  assert.strictEqual(await deleteRecord(author, bo.id, editor), true);
  off();
  all();
  await createRecord(author, { name: 'quiet' }, editor);
  assert.deepStrictEqual(seen, [
    'before create ', `after create ${bo.id} BO`, '* author create', 'before create ', 'before create ',
    `before update ${bo.id}`, `after update ${bo.id} BOB`, '* author update', `before delete ${bo.id}`, `after delete ${bo.id} BOB`, '* author delete',
  ]);

  const list = await listCollections();
  assert.deepStrictEqual(list.map((c) => [c.name, c.count, c.rev]), [['author', 2, 1], ['news', 5, 5]]);
  assert.strictEqual(await refused(deleteCollection('author')), 'referenced');
  assert.strictEqual(await refused(deleteCollection('news')), 'has_data');
  assert.strictEqual(await deleteCollection('news', true), true);
  assert.strictEqual(await deleteCollection('author', true), true);
  assert.deepStrictEqual(await listCollections(), []);
});

test('tags (a list, _has, how many of each), fields unique together, a limit of new records', async (t) => {
  const db = await DbHelper.createInstance({ ...DbHelper.getDefaultDbConfig(), type: 'sqlite', sqliteConfig: { filename: ':memory:' }, tablePrefix: 'g_' });
  apiCache.set(apiCache.KEYS.DB, db);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
  });
  const login = [{ roles: ['login'] }];
  const post: CollectionDef = {
    name: 'post',
    fields: [{ name: 'title', type: 'text' }, { name: 'tags', type: 'tags', max: 3 }],
    access: { list: [{ roles: ['public'] }], create: login },
    limit: { max: 2, minutes: 10 },
  };
  const vote: CollectionDef = {
    name: 'vote',
    fields: [{ name: 'post', type: 'ref', ref: 'post' }, { name: 'value', type: 'int' }],
    access: { create: login, update: [{ roles: ['login'], filter: { created_by: '$USER' } }] },
    uniqueTogether: [['created_by', 'post']],
  };
  await saveCollection(post, 0, 'ed');
  await saveCollection(vote, 0, 'ed');
  const def = (await getCollection('post'))!;
  const vdef = (await getCollection('vote'))!;

  // tags: a text or a list, small letters, each once; at most max
  const a = (await createRecord(def, { title: 'A', tags: 'JS, node，#Web, js' }, ann)) as any;
  assert.deepStrictEqual(((await getRecord(def, a.id, editor)) as any).tags, ['js', 'node', 'web']);
  assert.strictEqual(await refused(createRecord(def, { title: 'B', tags: ['a', 'b', 'c', 'd'] }, editor)), 'invalid tags:too_many');
  await createRecord(def, { title: 'B', tags: ['node', '数据库'] }, editor);
  await createRecord(def, { title: 'C', tags: [] }, editor);
  const has = async (v: unknown) => (await listRecords(def, { filter: { tags: { _has: v } }, sort: ['id'] }, nobody)).items.map((x: any) => x.title);
  assert.deepStrictEqual(await has('node'), ['A', 'B']);
  assert.deepStrictEqual(await has('Web'), ['A']);
  assert.deepStrictEqual(await has('数据库'), ['B']);
  assert.deepStrictEqual(await has('no'), [], 'whole tags only');
  // how many records have each tag
  const counts = await aggregateRecords(def, { group: ['tags:each'], measures: { n: 'count' }, sort: ['-n', 'tags'] }, nobody);
  assert.deepStrictEqual(counts, [{ tags: 'node', n: 2 }, { tags: 'js', n: 1 }, { tags: 'web', n: 1 }, { tags: '数据库', n: 1 }]);
  const filtered = await aggregateRecords(def, { group: ['tags:each'], filter: { title: 'B' }, measures: { n: 'count' } }, nobody);
  assert.strictEqual(filtered.length, 2);

  // a member: two in ten minutes, then refused; admins any
  await createRecord(def, { title: 'D' }, ann);
  assert.strictEqual(await refused(createRecord(def, { title: 'E' }, ann)), 'too_many');
  await createRecord(def, { title: 'E' }, bob);
  await createRecord(def, { title: 'F' }, { user: { id: 'boss', roles: ['admin'] } });
  await createRecord(def, { title: 'G' }, { user: { id: 'ann' }, editor: true, server: true });

  // one vote of a member on a post
  await createRecord(vdef, { post: 1, value: 1 }, ann);
  assert.strictEqual(await refused(createRecord(vdef, { post: 1, value: -1 }, ann)), 'invalid post:unique');
  await createRecord(vdef, { post: 1, value: 1 }, bob);
  const second = (await createRecord(vdef, { post: 2, value: 1 }, ann)) as any;
  assert.strictEqual(await refused(updateRecord(vdef, second.id, { post: 1 }, ann)), 'invalid post:unique');
  // five at once: one
  const many = await Promise.allSettled([1, 2, 3, 4, 5].map(() => createRecord(vdef, { post: 3, value: 1 }, { user: { id: 'cy' } })));
  assert.strictEqual(many.filter((r) => r.status === 'fulfilled').length, 1);
});
