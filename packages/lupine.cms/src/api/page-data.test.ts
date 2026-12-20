// The data of a page that an app brought along (POST /api/cms/page-data): its data sources run with the visitor's
// rights, so a source written by anybody gets no more than the rules of the collections give: records, fields of some
// records only (read), a record by its secret only as its collection allows (byKey), views counted once a visitor.
import test from 'node:test';
import assert from 'node:assert';
import { apiCache, DbHelper } from 'lupine.api';
import type { CollectionDef } from '../shared/collections';
import { checkCollection } from '../shared/collections';
import { createRecord, getRecord, saveCollection, Who } from './collections';
import { flushViews, pageData } from './route';
import { autoRunJobs } from './flows';

const ed: Who = { user: { id: 'ed', name: 'ed' }, editor: true };
const reqFrom = (ip: string): any => ({ headers: { host: 'app.example.com' }, socket: { remoteAddress: ip }, locals: { cookies: () => ({ get: (_k: string, d: string) => d }) } });
const req = reqFrom('10.0.0.1');

test('page-data: the rules of the collections, whatever the page asks', async (t) => {
  const db = await DbHelper.createInstance({ ...DbHelper.getDefaultDbConfig(), type: 'sqlite', sqliteConfig: { filename: ':memory:' }, tablePrefix: 'pd_' });
  apiCache.set(apiCache.KEYS.DB, db);
  autoRunJobs(false);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
  });

  const post: CollectionDef = {
    name: 'post',
    titleField: 'title',
    fields: [
      { name: 'title', type: 'text' },
      { name: 'slug', type: 'text', unique: true },
      { name: 'published', type: 'bool' },
      { name: 'paid', type: 'bool' },
      // the text: for members, or for everyone when the post is not a paid one
      { name: 'body', type: 'longtext', read: [{ roles: ['login'] }, { roles: ['public'], filter: { paid: false } }] },
      // only admins, on any record
      { name: 'notes', type: 'text', read: [{ roles: ['admin'] }] },
      { name: 'views', type: 'int', default: 0, views: true },
    ],
    access: { list: [{ roles: ['public'], filter: { published: true } }], get: [{ roles: ['public'], filter: { published: true } }] },
  };
  const order: CollectionDef = {
    name: 'orders',
    fields: [
      { name: 'code', type: 'text', unique: true },
      { name: 'total', type: 'number' },
      { name: 'phone', type: 'text' },
    ],
    access: { list: [{ roles: ['login'], filter: { created_by: '$USER' } }] },
    byKey: { field: 'code', fields: ['code', 'total'] },
  };
  for (const def of [post, order]) assert.deepStrictEqual(checkCollection(def, ['post', 'orders']), []);
  // the checks of the new settings
  assert.ok(checkCollection({ ...order, byKey: { field: 'total', fields: ['code'] } }, []).some((p) => p.code === 'bad_by_key'), 'a key field: unique text');
  assert.ok(checkCollection({ ...order, byKey: { field: 'code', fields: ['nope'] } }, []).some((p) => p.code === 'bad_by_key'));
  assert.ok(checkCollection({ ...post, fields: [{ name: 'title', type: 'text', views: true }] }, []).some((p) => p.code === 'bad_views'));
  assert.ok(checkCollection({ ...post, fields: [{ name: 'title', type: 'text', read: [{ roles: ['login'], filter: { nope: 1 } }] }] }, []).some((p) => p.code === 'bad_filter'));
  await saveCollection(post, 0, 'ed');
  await saveCollection(order, 0, 'ed');
  const free = (await createRecord(post, { title: 'Free', slug: 'free', published: true, paid: false, body: 'Free text', notes: 'n1' }, ed)) as any;
  const paid = (await createRecord(post, { title: 'Paid', slug: 'paid', published: true, paid: true, body: 'Paid text', notes: 'n2' }, ed)) as any;
  await createRecord(post, { title: 'Draft', slug: 'draft', published: false, paid: false, body: 'Draft text' }, ed);
  await createRecord(order, { code: 'abcd1234', total: 12, phone: '555' }, { user: { id: 'm1' }, editor: true });

  const visitor = async () => null;
  const member = async () => ({ id: 'm2', roles: ['member'] });
  const admin = async () => ({ id: 'a1', roles: ['admin'] });

  // a list: only what the rules let them; the text only of the free post; notes never
  const list = await pageData({ sources: { posts: { from: 'collection', collection: 'post', sort: ['title'] } } }, req, visitor);
  const items = (list.data.posts as any).items;
  assert.deepStrictEqual(items.map((x: any) => x.title), ['Free', 'Paid'], 'not the draft');
  assert.deepStrictEqual(items.map((x: any) => x.body), ['Free text', null]);
  assert.ok(items.every((x: any) => !('notes' in x)));
  // a member: every text; an admin: the notes too
  const m = await pageData({ sources: { posts: { from: 'collection', collection: 'post', sort: ['title'] } } }, req, member);
  assert.deepStrictEqual((m.data.posts as any).items.map((x: any) => x.body), ['Free text', 'Paid text']);
  assert.deepStrictEqual(m.user, { id: 'm2', name: undefined, roles: ['member'] });
  const a = await pageData({ sources: { posts: { from: 'collection', collection: 'post', sort: ['title'] } } }, req, admin);
  assert.deepStrictEqual((a.data.posts as any).items.map((x: any) => x.notes), ['n1', 'n2']);

  // what a source of its own asks for: the old `server: true` is nothing now; a filter by a field of its own rules: refused
  const sneaky = await pageData(
    {
      sources: {
        all: { from: 'collection', collection: 'post', filter: { published: false }, server: true } as any,
        byText: { from: 'collection', collection: 'post', filter: { body: { _contains: 'Paid' } } },
        one: { from: 'collection', collection: 'post', id: paid.id },
      },
    },
    req,
    visitor,
  );
  assert.deepStrictEqual((sneaky.data.all as any).items, []);
  assert.strictEqual(sneaky.data.byText, null);
  assert.strictEqual((sneaky.data.one as any).title, 'Paid');
  assert.strictEqual((sneaky.data.one as any).body, null);

  // a record by its code: only as the collection allows, only its fields
  const byCode = await pageData(
    {
      params: { code: 'abcd1234' },
      sources: {
        o: { from: 'collection', collection: 'orders', key: { value: { $bind: 'params.code' } }, notFound: true },
        more: { from: 'collection', collection: 'orders', key: { value: { $bind: 'params.code' } }, fields: ['phone', 'total'] },
        posts: { from: 'collection', collection: 'post', key: { value: 'free' } },
      },
    },
    req,
    visitor,
  );
  assert.deepStrictEqual(byCode.data.o, { id: 1, code: 'abcd1234', total: 12 });
  assert.deepStrictEqual(byCode.data.more, { id: 1, total: 12 }, 'not the phone');
  assert.strictEqual(byCode.data.posts, null, 'a collection without byKey');
  assert.strictEqual(byCode.missing, false);
  const none = await pageData({ params: { code: 'zzzz0000' }, sources: { o: { from: 'collection', collection: 'orders', key: { value: { $bind: 'params.code' } }, notFound: true } } }, req, visitor);
  assert.strictEqual(none.missing, true);

  // views: once a visitor (an address) in 10 minutes; a member at the same address: the same visitor
  const see = { sources: { p: { from: 'collection' as const, collection: 'post', filter: { slug: 'free' }, one: true, count: true } } };
  await pageData(see, req, visitor);
  await pageData(see, req, visitor);
  await pageData(see, req, member);
  await pageData(see, reqFrom('10.0.0.2'), visitor);
  await flushViews();
  assert.strictEqual(((await getRecord(post, free.id, ed)) as any).views, 2);

  // the forms of the page: the fields they may fill in
  const f = await pageData({ forms: [{ collection: 'orders' }] }, req, visitor);
  assert.ok(f.collections?.orders, 'the form knows its collection');
  // nothing asked: nothing
  assert.deepStrictEqual((await pageData({}, req, visitor)).data, {});
});
