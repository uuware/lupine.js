// Payments: a flow asks for one (payment.create: the address where it is paid), the provider says how it went, and the
// flow of a paid one runs as the server, once. The mock provider stands for a real one in development and tests.
import test from 'node:test';
import assert from 'node:assert';
import { cmsTestSite } from './testing';
import './flow-actions';
import { db } from './db';
import { newDoc } from '../shared/model';
import { changesOf, openLive } from './live';
import { createPayment, definePaymentProvider, getPayment, mockPage, paymentProvider, settlePayment } from './payments';

const bundle: any = {
  lupineCms: 1,
  site: { langs: ['en'] },
  collections: [
    {
      name: 'order',
      titleField: 'code',
      fields: [
        { name: 'code', type: 'text', unique: true },
        { name: 'total', type: 'number' },
        { name: 'paid', type: 'bool' },
      ],
      access: { list: [{ roles: ['login'], filter: { created_by: '$USER' } }] },
      byKey: { field: 'code', fields: ['code', 'paid'] },
    },
  ],
  // the page of an order by its code (whoever has it), following it (live)
  pages: [
    {
      draft: { ...newDoc('order', 'page', '/o/:code'), data: { o: { from: 'collection', collection: 'order', key: { value: { $bind: 'params.code' } }, live: true, notFound: true } } },
      published: 'draft',
    },
  ],
  flows: [
    {
      name: 'pay_order',
      trigger: { type: 'manual' },
      access: { roles: ['login'] },
      steps: [
        { id: 'order', type: 'record.get', opts: { collection: 'order', filter: { id: '{{input.id}}', created_by: '{{user.id}}' } } },
        { id: 'none', type: 'if', opts: { cond: { $expr: '!steps.order || steps.order.paid' } }, steps: [{ id: 'no', type: 'reject', opts: { message: 'Nothing to pay.' } }] },
        // the amount comes from the order (the server), never from the page
        { id: 'pay', type: 'payment.create', opts: { amount: '{{steps.order.total}}', title: 'Order {{steps.order.code}}', collection: 'order', id: '{{steps.order.id}}', flow: 'order_paid', back: '/o/{{steps.order.code}}' } },
        { id: 'answer', type: 'respond', opts: { value: '{{steps.pay}}' } },
      ],
    },
    {
      name: 'order_paid',
      trigger: { type: 'manual' },
      steps: [
        { id: 'mark', type: 'record.update', opts: { collection: 'order', id: '{{input.id}}', data: { paid: true } } },
        { id: 'tell', type: 'notify', opts: { to: '{{steps.mark.created_by}}', title: 'Paid: {{input.payment.amount}}', me: true } },
      ],
    },
  ],
};

test('payments: asked by a flow, paid on the mock page, the flow of a paid one runs once', async (t) => {
  const site = await cmsTestSite(bundle);
  t.after(() => site.close());
  const ann = { id: 'm1', name: 'Ann', roles: ['member'] };
  const bob = { id: 'm2', name: 'Bob', roles: ['member'] };
  assert.strictEqual(paymentProvider()?.name, 'mock');
  const order = await site.data('create', { c: 'order', data: { code: 'A1B2', total: 12.5 } }, 'editor');
  // (the order is Ann's)
  await (await db()).execute(`UPDATE $__c_order SET created_by = 'm1' WHERE id = ?`, [order.record.id]);

  // only who may get the order asks for its payment
  assert.strictEqual((await site.flow('pay_order', { id: order.record.id }, bob)).ok, false);
  const r = await site.flow('pay_order', { id: order.record.id }, ann);
  assert.ok(r.ok, JSON.stringify(r));
  const pay = r.output as any;
  assert.match(pay.url, /^\/api\/cms\/pay\/mock\?t=[\w-]{20,}$/);
  assert.deepStrictEqual([pay.amount, pay.currency, pay.status], [12.5, 'CNY', 'pending']);
  const token = pay.url.split('t=')[1];
  const kept = (await getPayment(token))!;
  assert.deepStrictEqual([kept.collection, kept.record_id, kept.member_id, kept.back, kept.title], ['order', order.record.id, 'm1', '/o/A1B2', 'Order A1B2']);
  // the page shows what is paid, escaped
  assert.match(mockPage(kept), /CNY 12\.50/);
  assert.ok(!(await site.records('order'))[0].paid);

  // cancelled: nothing runs, and it can't be paid after that
  const r2 = await site.flow('pay_order', { id: order.record.id }, ann);
  const t2 = (r2.output as any).url.split('t=')[1];
  assert.strictEqual((await site.pay(t2, 'cancelled'))!.status, 'cancelled');
  assert.strictEqual((await site.pay(t2, 'paid'))!.status, 'cancelled');
  assert.ok(!(await site.records('order'))[0].paid);

  // the page of the order by its code follows the order itself (a guest may not list the orders): a signed name
  const shown = await site.page('/o/A1B2');
  const names = Object.keys(shown.live || {});
  assert.strictEqual(names.length, 1, JSON.stringify(shown.live));
  const own = `order.${order.record.id}`;
  assert.strictEqual(await openLive(names[0]), own);
  assert.strictEqual(await openLive(names[0].replace(own, 'order.999')), null, 'another record: not with this signature');
  assert.strictEqual(await openLive(`${own}.forged-signature`), null);
  const before = (await changesOf([own]))[own];

  // paid: the order is paid and Ann is told; a second call of the provider changes nothing
  const done = await site.pay(pay.url);
  assert.strictEqual(done!.status, 'paid');
  assert.ok(done!.paid_at);
  assert.strictEqual((await site.records('order'))[0].paid, true);
  await new Promise((r) => setTimeout(r, 300));
  assert.ok((await changesOf([own]))[own] > before, 'the order page is told');
  assert.strictEqual((await site.notices('m1')).items.length, 1);
  await site.pay(pay.url);
  assert.strictEqual((await site.notices('m1')).items.length, 1, 'once');
  // a paid order: nothing more to pay
  assert.strictEqual((await site.flow('pay_order', { id: order.record.id }, ann)).ok, false);
});

test('payments: amounts, the back path, providers', async (t) => {
  const site = await cmsTestSite(bundle);
  t.after(() => site.close());
  await assert.rejects(createPayment({ amount: 0 }), /more than 0/);
  await assert.rejects(createPayment({ amount: 'x' }), /more than 0/);
  await assert.rejects(createPayment({ amount: 1, currency: 'yuan' }), /three letters/);
  await assert.rejects(createPayment({ amount: 1, flow: 'nope' }), /No flow nope/);
  // only a path of the site to come back to (not another site)
  const p = await createPayment({ amount: 0.1, back: '//evil.example/x' });
  assert.strictEqual(p.back, null);
  for (const back of ['/\t/evil.example', '/\n//evil.example', '/a\\b', '/\\evil.example']) assert.strictEqual((await createPayment({ amount: 1, back })).back, null, JSON.stringify(back));
  assert.strictEqual(p.amount, 0.1);
  // a provider of the app: its address, its id of the payment, its calls
  const seen: string[] = [];
  definePaymentProvider({
    name: 'acme',
    start: async (x) => (seen.push(x.token), { url: `https://pay.acme.example/c/${x.id}`, ref: `acme-${x.id}` }),
  });
  process.env.CMS_PAYMENT = 'acme';
  t.after(() => (process.env.CMS_PAYMENT = 'mock'));
  const q = await createPayment({ amount: 5, currency: 'usd' });
  assert.deepStrictEqual([q.url, q.provider, q.provider_ref, q.currency], [`https://pay.acme.example/c/${q.id}`, 'acme', `acme-${q.id}`, 'USD']);
  assert.strictEqual((await settlePayment(q.token, 'failed', 'x9'))!.status, 'failed');
  // no provider (production without CMS_PAYMENT): no payments
  process.env.CMS_PAYMENT = 'none-here';
  await assert.rejects(createPayment({ amount: 1 }), /takes no payments/);
});
