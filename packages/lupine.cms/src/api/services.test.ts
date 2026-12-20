// The services that apps asked for (plan-cms-apps-2, phase A): counts and sums, records by a code of their own, search,
// the records before and after, fields worked out from other records, numbers added to, the old record in flows.
import test from 'node:test';
import assert from 'node:assert';
import { apiCache, DbHelper } from 'lupine.api';
import type { CollectionDef } from '../shared/collections';
import type { FlowDef } from '../shared/flows';
import { newDoc, PageDoc } from '../shared/model';
import { aggregateRecords, createRecord, deleteRecord, getRecord, listRecords, saveCollection, updateRecord, Who } from './collections';
import { autoRunJobs, hookFlows, runFlow, runJobs, saveFlow } from './flows';
import { createPage, publishPage } from './store';
import { resolveRoute } from './route';
import './flow-actions';

const ed: Who = { user: { id: 'ed', name: 'ed' }, editor: true };
const nobody: Who = { user: null };
const ann: Who = { user: { id: 'm1', roles: ['member'] } };
const req: any = { headers: { host: 'shop.example.com', 'x-forwarded-proto': 'https' }, socket: {}, locals: { cookies: () => ({ get: (_k: string, d: string) => d }) } };

test('services: aggregate, key, search, neighbors, rollups, _inc, trigger.old, loop collect', async (t) => {
  const db = await DbHelper.createInstance({ ...DbHelper.getDefaultDbConfig(), type: 'sqlite', sqliteConfig: { filename: ':memory:' }, tablePrefix: 's_' });
  apiCache.set(apiCache.KEYS.DB, db);
  autoRunJobs(false);
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
  });
  hookFlows();

  const product: CollectionDef = {
    name: 'product',
    titleField: 'name',
    fields: [{ name: 'name', type: 'text' }, { name: 'price', type: 'number' }, { name: 'sold', type: 'int', rollup: { from: 'line', ref: 'product', op: 'sum', field: 'qty' } }],
    access: { list: [{ roles: ['public'] }], get: [{ roles: ['public'] }] },
  };
  const order: CollectionDef = {
    name: 'orders',
    fields: [
      { name: 'code', type: 'text', unique: true },
      { name: 'status', type: 'select', options: [{ value: 'new' }, { value: 'done' }, { value: 'cancelled' }] },
      { name: 'total', type: 'number' },
      { name: 'lines', type: 'int', rollup: { from: 'line', ref: 'order', op: 'count' } },
      { name: 'big', type: 'int', rollup: { from: 'line', ref: 'order', op: 'count', filter: { qty: { _gte: 3 } } } },
      { name: 'points', type: 'int' },
    ],
    // members: their own orders only; whoever has its code: some of its fields
    access: { list: [{ roles: ['login'], filter: { created_by: '$USER' } }], get: [{ roles: ['login'], filter: { created_by: '$USER' } }], create: [{ roles: ['public'] }] },
    byKey: { field: 'code', fields: ['code', 'status', 'total'] },
  };
  const line: CollectionDef = { name: 'line', fields: [{ name: 'order', type: 'ref', ref: 'orders' }, { name: 'product', type: 'ref', ref: 'product' }, { name: 'qty', type: 'int' }] };
  await saveCollection({ ...product, fields: product.fields.filter((f) => !f.rollup) }, 0, 'ed');
  // a rollup of a collection that isn't there yet: refused
  await assert.rejects(saveCollection(order, 0, 'ed'), /line|collection/);
  await saveCollection({ ...order, fields: order.fields.filter((f) => !f.rollup) }, 0, 'ed');
  await saveCollection(line, 0, 'ed');
  await saveCollection(order, 1, 'ed');
  await saveCollection({ ...product }, 1, 'ed');

  const tea = (await createRecord(product, { name: 'Tea', price: 3 }, ed)) as any;
  const cake = (await createRecord(product, { name: 'Cake', price: 5 }, ed)) as any;
  const o1 = (await createRecord(order, { code: 'abcd1234', status: 'new', total: 11 }, ann)) as any;
  const o2 = (await createRecord(order, { code: 'zzzz9999', status: 'done', total: 20 }, { user: { id: 'm2' } })) as any;
  const l1 = (await createRecord(line, { order: o1.id, product: tea.id, qty: 2 }, ed)) as any;
  await createRecord(line, { order: o1.id, product: cake.id, qty: 1 }, ed);
  await createRecord(line, { order: o2.id, product: cake.id, qty: 4 }, ed);

  // ---- rollups: written by the server, never by a write
  const of = async (def: CollectionDef, id: number) => (await getRecord(def, id, ed)) as any;
  assert.deepStrictEqual([(await of(order, o1.id)).lines, (await of(order, o1.id)).big, (await of(order, o2.id)).big], [2, 0, 1]);
  assert.deepStrictEqual([(await of(product, tea.id)).sold, (await of(product, cake.id)).sold], [2, 5]);
  await updateRecord(line, l1.id, { qty: 3 }, ed);
  assert.deepStrictEqual([(await of(order, o1.id)).big, (await of(product, tea.id)).sold], [1, 3]);
  // the line moves to the other order: both are worked out again
  await updateRecord(line, l1.id, { order: o2.id }, ed);
  assert.deepStrictEqual([(await of(order, o1.id)).lines, (await of(order, o2.id)).lines], [1, 2]);
  await deleteRecord(line, l1.id, ed);
  assert.deepStrictEqual([(await of(order, o2.id)).lines, (await of(product, tea.id)).sold], [1, 0]);
  await updateRecord(order, o1.id, { lines: 99 }, ed);
  assert.strictEqual((await of(order, o1.id)).lines, 1);

  // ---- _inc
  await updateRecord(order, o1.id, { points: { _inc: 5 } }, ed);
  await updateRecord(order, o1.id, { points: { _inc: 2 } }, ed);
  assert.strictEqual((await of(order, o1.id)).points, 7);
  await assert.rejects(updateRecord(order, o1.id, { status: { _inc: 1 } }, ed));

  // ---- aggregate: only what they may list
  const all = await aggregateRecords(order, { measures: { n: 'count', sales: 'sum:total', mean: 'avg:total' } }, ed);
  assert.deepStrictEqual(all, { n: 2, sales: 31, mean: 15.5 });
  assert.deepStrictEqual(await aggregateRecords(order, { measures: { n: 'count', sales: 'sum:total' } }, ann), { n: 1, sales: 11 });
  await assert.rejects(aggregateRecords(order, {}, nobody));
  const byStatus = await aggregateRecords(order, { group: ['status'], measures: { n: 'count', sales: 'sum:total' }, sort: ['-sales'] }, ed);
  assert.deepStrictEqual(byStatus, [{ status: 'done', n: 1, sales: 20 }, { status: 'new', n: 1, sales: 11 }]);
  const byDay = (await aggregateRecords(order, { group: ['created_at:day'], measures: { n: 'count' } }, ed)) as any[];
  assert.strictEqual(byDay.length, 1);
  assert.match(byDay[0].created_at, /^\d{4}-\d{2}-\d{2}$/);
  const top = (await aggregateRecords(line, { group: ['product'], measures: { qty: 'sum:qty' }, sort: ['-qty'], expand: ['product'] }, ed)) as any[];
  assert.deepStrictEqual(top[0], { product: { id: cake.id, title: 'Cake' }, qty: 5 });
  await assert.rejects(aggregateRecords(order, { group: ['nope'] }, ed), /nope/);
  await assert.rejects(aggregateRecords(order, { group: ['status:day'] }, ed));

  // ---- the old record and a condition of the trigger: points once, when an order becomes done
  const points: FlowDef = {
    name: 'points',
    trigger: { type: 'record.after', collection: 'orders', actions: ['update'], when: { $expr: "input.status == 'done' && trigger.old.status != 'done'" } },
    steps: [{ id: 'add', type: 'record.update', opts: { collection: 'orders', id: '{{input.id}}', data: { points: { _inc: '{{ floor(input.total) }}' } } } }],
  };
  await saveFlow(points, 0, 'ed');
  await updateRecord(order, o1.id, { status: 'done' }, ed);
  await runJobs();
  await updateRecord(order, o1.id, { total: 12 }, ed);
  await runJobs();
  assert.strictEqual((await of(order, o1.id)).points, 7 + 11);

  // ---- loop collect, map, sumOf: an order priced from the database
  const price: FlowDef = {
    name: 'price',
    trigger: { type: 'manual' },
    access: { roles: ['public'] },
    steps: [
      { id: 'products', type: 'record.list', opts: { collection: 'product', filter: { id: { _in: '{{ pluck(input.items, "product") }}' } }, limit: 50 } },
      {
        id: 'each',
        type: 'loop',
        opts: { list: '{{input.items}}', collect: '{{ { product: item.product, qty: item.qty, sum: item.qty * lookup(steps.products, "id", item.product).price } }}' },
        steps: [],
      },
      { id: 'answer', type: 'respond', opts: { value: '{{ { lines: steps.each, total: sumOf(steps.each, "sum") } }}' } },
    ],
  } as any;
  await saveFlow(price, 0, 'ed');
  const r = await runFlow(price, { input: { items: [{ product: tea.id, qty: 2 }, { product: cake.id, qty: 1 }] }, who: nobody });
  assert.ok(r.ok, JSON.stringify(r));
  assert.deepStrictEqual(r.output, { lines: [{ product: tea.id, qty: 2, sum: 6 }, { product: cake.id, qty: 1, sum: 5 }], total: 11 });

  // ---- pages: an order by its code (for whoever has it), search, before and after, counts; site.url
  const chapter: CollectionDef = {
    name: 'chapter',
    titleField: 'title',
    fields: [{ name: 'book', type: 'int' }, { name: 'n', type: 'int' }, { name: 'title', type: 'text' }],
    access: { list: [{ roles: ['public'] }], get: [{ roles: ['public'] }] },
  };
  await saveCollection(chapter, 0, 'ed');
  for (const [book, n] of [[1, 1], [1, 2], [1, 3], [2, 1]]) await createRecord(chapter, { book, n, title: `Book ${book} chapter ${n}` }, ed);
  const page: PageDoc = {
    ...newDoc('o', 'page', '/o/:code'),
    data: {
      order: { from: 'collection', collection: 'orders', key: { value: { $bind: 'params.code' } }, notFound: true },
      // more fields than the collection gives by its code, another field as the code: not more
      some: { from: 'collection', collection: 'orders', key: { value: { $bind: 'params.code' } }, fields: ['code', 'points'] },
      other: { from: 'collection', collection: 'orders', key: { field: 'status', value: 'done' } },
      found: { from: 'collection', collection: 'product', search: { q: { $bind: 'params.q' }, fields: ['name'] } },
      ch: { from: 'collection', collection: 'chapter', one: true, filter: { book: 1, n: 2 }, neighbors: { by: 'n', within: 'book' } },
      sales: { from: 'aggregate', collection: 'product', group: ['name'], measures: { sold: 'sum:sold' }, sort: ['-sold'], limit: 1 },
      url: { from: 'static', value: '{{ site.url }}/o/{{ params.code }}' },
    },
  };
  for (const doc of [page, newDoc('404', 'page', '/404')]) {
    await createPage(doc, 'ed');
    await publishPage(doc.id, 'ed');
  }
  const open = async (path: string) => (await resolveRoute({ path }, req, async () => null)).route;
  const got = await open('/o/zzzz9999?q=ak');
  assert.strictEqual(got.status, 200);
  assert.deepStrictEqual(got.data.order, { id: o2.id, code: 'zzzz9999', status: 'done', total: 20 });
  assert.deepStrictEqual(got.data.some, { id: o2.id, code: 'zzzz9999' });
  assert.strictEqual(got.data.other, null);
  assert.deepStrictEqual((got.data.found as any).items.map((x: any) => x.name), ['Cake']);
  assert.deepStrictEqual([(got.data.ch as any).prev?.n, (got.data.ch as any).next?.n, (got.data.ch as any).next?.title], [1, 3, 'Book 1 chapter 3']);
  assert.deepStrictEqual(got.data.sales, [{ name: 'Cake', sold: 5 }]);
  assert.strictEqual(got.data.url, 'https://shop.example.com/o/zzzz9999');
  assert.strictEqual(got.origin, 'https://shop.example.com');
  // a code that isn't there, or too short: not found
  assert.strictEqual((await open('/o/nothing1')).status, 404);
  assert.strictEqual((await open('/o/zz')).status, 404);
  // the visitor has no right to list orders: nothing else of them
  assert.strictEqual((await listRecords(order, { limit: 5 }, ann)).total, 1);
});
