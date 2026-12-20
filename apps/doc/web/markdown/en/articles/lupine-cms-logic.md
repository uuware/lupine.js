---
title: "Business logic without a backend: flows, rules, live pages and payments in lupine.cms"
description: "Inside the coffee shop built with lupine.cms: rules that decide who sees which order, a flow that prices the cart on the server and checks coupons, pages that follow the kitchen by themselves, online payments through a provider of a few lines, and tests that run all of it with node --test."
---

# Business logic without a backend: flows, rules, live pages and payments in lupine.cms

![The coupon steps of the order flow](/lupine.js/assets/doc/cms-articles/cms-flow-steps.png)

The hard part of a coffee shop app is not the menu page. It is the four questions that every app with money in it has to answer:

1. **Who may see what?** A member sees their own orders, the staff see all of them, and a guest sees one order: the one they just placed.
2. **What does the server work out itself?** The price of a large iced latte with oat milk, the coupon, the total. Whatever the phone sends as a price must not count.
3. **What happens when something changes?** The barista marks an order ready, and the customer's screen, the kitchen board and the counter's screen should all know at once.
4. **How does the money come in?** Through WeChat Pay, Alipay or Stripe, exactly once, even if the provider calls twice.

In the [coffee shop built with lupine.cms](https://uuware.github.io/lupine.js/en/articles/lupine-cms-apps) all four are answered without a backend of its own: with **rules**, **flows**, **live data sources** and the **payment step**. This article opens it up. The snippets are the real definitions from the shop's template, the same data the designer shows as forms.

## 1. Rules: who sees which order

A collection carries its own rules. These are the orders:

```ts
access: {
  // a member: their own orders (and only these fields); the staff: all
  list: [{ roles: ['login'], filter: { created_by: '$USER' }, fields: ['created_at', 'number', 'code', 'items', 'total', 'status'] }, { roles: STAFF }],
  get: [{ roles: ['login'], filter: { created_by: '$USER' } }, { roles: STAFF }],
},
```

There is no rule for guests at all, so a guest can't list orders. But a guest who has just ordered must see their order. For that the collection lets **one record be read by a secret**, and says what whoever has it gets:

```ts
byKey: { field: 'code', fields: ['code', 'number', 'items', 'total', 'status', 'paid', 'created_at'] },
```

and the order page asks for it:

```ts
data: { o: { from: 'collection', collection: 'orders', key: { value: bind('params.code') }, notFound: true, live: true } }
```

Each order gets `code(10)`, a random code of ten characters, and its page is `/o/<code>`. Whoever has the address sees those fields of that order and nothing else, whatever the page asks. The same pattern gives each table its QR code: `/t/<token>`.

The rules are not a feature of the pages. They hold for every way in: the pages, the apps, the data API, CSV exports, charts and the MCP endpoint for AI agents.

## 2. Flows: the server prices the cart

The cart lives on the phone (`local.cart`), and it shows prices so the customer can see a total. When the order is sent, the flow `place_order` throws those prices away and works everything out again from the products:

```ts
{ id: 'products', type: 'record.list', opts: { collection: 'product', filter: { id: { _in: '{{ pluck(input.items, "product") }}' } } } },
{ id: 'lines', type: 'loop', opts: { list: '{{input.items}}', as: 'line', collect: '{{ { product: vars.p.id, qty: vars.qty, price: vars.unit, sum: round(vars.unit * vars.qty, 2) } }}' },
  steps: [
    { id: 'p', type: 'set', opts: { name: 'p', value: '{{ lookup(steps.products, "id", number(line.product)) }}' } },
    { id: 'sold', type: 'check.rule', opts: { cond: expr('vars.p && vars.p.on'), field: 'items', message: t('…', 'Something in the cart is no longer sold: take it out') } },
    { id: 'left', type: 'check.rule', opts: { cond: expr('!vars.p.sold_out'), field: 'items', message: t('…', '{{vars.p.name.en}} is sold out') } },
    // … the chosen options by their place, and their prices
    { id: 'unit', type: 'set', opts: { name: 'unit', value: '{{ round(vars.p.price + sumOf(vars.p.specs, "options[vars.k[index]].price ?? 0"), 2) }}' } },
  ] },
{ id: 'sub', type: 'set', opts: { name: 'sub', value: '{{ round(sumOf(steps.lines, "sum"), 2) }}' } },
```

A few things to notice:

- **Steps have ids, and later steps read earlier ones**: `steps.products`, `steps.lines`. Variables (`vars.p`) are set by `set`.
- **The values are expressions** in `{{ }}`: a small language with names, arithmetic, conditions and a fixed list of functions (`round`, `sumOf`, `lookup`, `today`, `upper` …). It is not JavaScript. A page or an editor can't run arbitrary code on the server through it.
- **A check fails into a field**: `check.rule` with `field: 'items'` puts its message under that field of the form, in the language of the page. The customer sees "Latte is sold out" where the cart is.
- The order then gets the **next number of the day** (`counter.next` with the name `pickup-{{today()}}`), is saved with its lines, and the answer gives the page the order's code.

## 3. Coupons: a few more steps

The picture at the top is the coupon part of the same flow. Here it is as data:

```ts
{ id: 'off', type: 'set', opts: { name: 'off', value: 0 } },
{ id: 'coupon', type: 'if', opts: { cond: expr('!!trim(input.coupon)') }, steps: [
  { id: 'c', type: 'record.get', opts: { collection: 'coupon', filter: { code: '{{ upper(trim(input.coupon)) }}', on: true } } },
  { id: 'real', type: 'check.rule', opts: {
      cond: expr('!!steps.c && (!steps.c.from || steps.c.from <= today()) && (!steps.c.to || steps.c.to >= today()) && (!steps.c.max_uses || steps.c.uses < steps.c.max_uses)'),
      field: 'coupon', message: t('…', "This coupon can't be used") } },
  { id: 'enough', type: 'check.rule', opts: { cond: expr('vars.sub >= (steps.c.min_total || 0)'), field: 'coupon',
      message: t('…', 'This coupon is for orders of {{steps.c.min_total}} or more') } },
  { id: 'took', type: 'set', opts: { name: 'off', value: '{{ round(min(vars.sub, (steps.c.amount || 0) + vars.sub * (steps.c.percent || 0) / 100), 2) }}' } },
] },
```

Then the order is saved with `total: round(vars.sub - vars.off, 2)`, and the coupon counts one more use:

```ts
{ id: 'use', type: 'record.update', opts: { collection: 'coupon', id: { $bind: 'steps.c.id' }, data: { uses: { _inc: 1 } } } }
```

`_inc` adds to the number in the database itself, without reading it first, so two orders at the same moment both count. The staff make coupons in the admin (Data › Coupons): `WELCOME5` takes 5 off from 20, `LATTE10` takes 10% off, and a coupon can have dates and a number of uses. No code was written for any of it.

## 4. Live pages: the kitchen and the customer see the same order

![A change on the server and the pages that follow it](/lupine.js/assets/doc/cms-articles/cms-live.png)

The barista presses *Ready* on the kitchen board. That runs a small flow, `order_status`, which updates the order and, if it belongs to a member, leaves a notice:

```ts
{ id: 'save', type: 'record.update', opts: { collection: 'orders', id: { $bind: 'input.id' }, data: { status: '{{input.status}}' } } },
{ id: 'ready', type: 'if', opts: { cond: expr("input.status == 'ready' && !!steps.save.created_by") }, steps: [
  { id: 'tell', type: 'notify', opts: { to: '{{steps.save.created_by}}', title: t('…', 'Order {{steps.save.number}} is ready'), link: '/o/{{steps.save.code}}' } },
] },
```

Nothing in it says "update the screens". The screens follow on their own, because their data sources are **live**:

- the kitchen board lists orders by status with `live: true`;
- the counter's screen of numbers reads a flow with `live: ['orders']`;
- the customer's order page reads its order with `live: true`, as shown above.

How it works: every write to a collection counts one more change of it, in the database. A page with live data asks the server, with the numbers it has, to answer when one of them grows (or after 25 seconds). Then it loads its data again. Because the numbers are in the database, this works across all the processes of the server, and it needs nothing beyond plain HTTP.

The guest's order page is the tricky one. The guest has no right to list orders, so they can't follow the whole collection. Instead the page gets a **signed name** of its one record, `orders.<id>.<signature>`, which only the server can make. That record's own number grows when it changes, so the guest's page follows exactly their order and learns nothing about the others.

## 5. Payments: a step, a provider, a flow that runs once

![Paying an order online](/lupine.js/assets/doc/cms-articles/cms-payment.png)

The order page has a *Pay online* button. It runs this flow:

```ts
{
  name: 'pay_order', trigger: { type: 'manual' }, access: { roles: ['public'] },
  input: [{ name: 'code' }, { name: 'lang' }],
  steps: [
    { id: 'order', type: 'record.get', opts: { collection: 'orders', filter: { code: '{{input.code}}' } } },
    { id: 'nothing', type: 'if', opts: { cond: expr("!steps.order || steps.order.paid || steps.order.status == 'cancelled'") },
      steps: [{ id: 'no', type: 'reject', opts: { message: t('…', 'There is nothing to pay for this order.') } }] },
    { id: 'pay', type: 'payment.create', opts: { amount: '{{steps.order.total}}', currency: 'CNY', title: 'Lupine Coffee, order {{steps.order.number}}',
        collection: 'orders', id: '{{steps.order.id}}', flow: 'order_paid', back: '/o/{{steps.order.code}}' } },
    { id: 'answer', type: 'respond', opts: { value: { url: { $bind: 'steps.pay.url' } } } },
  ],
}
```

The amount comes **from the order**, never from the page. The button opens the `url` it gets back: the provider's page. When the provider says the payment went through, the CMS marks the payment paid **once** and runs the flow it names, `order_paid`, as the server: it sets `paid: true` and tells the member. A second call from the provider changes nothing. A failed or cancelled payment runs nothing. Because the order page is live, it turns into "Paid online ✓" by itself.

The provider is the only code, a few lines in the app:

```ts
import { definePaymentProvider } from 'lupine.cms/api';

definePaymentProvider({
  name: 'stripe',
  // where the payer goes to pay; p.token names the payment in the provider's calls
  start: async (p) => {
    const session = await createCheckout({ amount: p.amount, currency: p.currency, title: p.title, token: p.token });
    return { url: session.url, ref: session.id };
  },
  // POST /api/cms/pay/notify/stripe: check the signature, say how it went
  notify: async (req) => {
    const event = await verifyWebhook(req);
    return event ? { token: event.token, status: event.paid ? 'paid' : 'failed' } : null;
  },
});
```

(`createCheckout` and `verifyWebhook` stand for the calls of the provider's SDK.) `CMS_PAYMENT=stripe` in `.env` makes it the site's. In development there is a **mock provider**: a page of the server with *Pay*, *Fail* and *Cancel*, so the whole way can be tried, and tested, without an account.

## 6. Tests: the whole shop with `node --test`

Because a site is data, it can be loaded into a database in memory and driven like a visitor would drive it:

```ts
import { cmsTestSite } from 'lupine.cms/api';

const site = await cmsTestSite(await shopSite());
// price: 1 is what a cheating phone could send; the server ignores it
const cart = [{ product: 9, qty: 1, price: 1 }, { product: 2, qty: 2, options: [1, 1], price: 1 }];

const r = await site.flow('place_order', { name: 'Ann', items: cart, coupon: ' welcome5 ' }, null);
const [order] = await site.records('orders', { code: r.output.code });
assert.deepStrictEqual([order.coupon, order.discount, order.total], ['WELCOME5', 5, 63]);

const pay = await site.flow('pay_order', { code: order.code }, null);
await site.pay(pay.output.url, 'paid');                       // the mock provider
assert.strictEqual((await site.flow('pay_order', { code: order.code }, null)).code, 'rejected'); // paid already

await site.close();
```

The shop's tests also check every way a coupon must be refused (unknown, switched off, expired, not yet valid, used up, under its minimum) and that a guest can't list coupons. The same app is also driven on real phones; that is where the screenshots of these articles come from.

## 7. When it needs code

Flows cover most of what apps do, but not all. The way out is small and stays inside the CMS:

- `defineAction` adds a **step** that every flow can use (send an SMS, call your ERP). It appears in the designer with its options.
- A developer can also write a step **in the admin**: a type, its options and the body of an async function. It runs on the server, so only the developer account can write it.
- `onRecord('order', { before })` runs before or after a record is written, whoever writes it.
- `defineData` gives pages data from your own code, and `defineBlock` adds a block.

## 8. And an AI agent can write the flows

The site has an MCP endpoint at `/api/cms/mcp`. An agent such as Claude Code or Cursor can list the collections, read a flow, write a new one and try it with `test_flow`, which writes nothing unless asked. Pages are saved as drafts for a person to publish. Since flows are data with a short list of step types, they are much easier for an agent to get right than a new backend.

## The point

Rules, flows, live data and payments are four small ideas, and the coffee shop is made only of them and of pages. The same ideas run the forum, the bookings, the money book and the rest. That is what lets lupine.cms build apps rather than just sites: the logic lives where the data lives, it is checked by the server, and a change to it reaches every app the moment it is published.

- First article: [lupine.cms: design a page in the browser, get the web site and the apps](https://uuware.github.io/lupine.js/en/articles/lupine-cms)
- Second article: [Eight apps, no page code](https://uuware.github.io/lupine.js/en/articles/lupine-cms-apps)
- Documentation: [Flows](https://uuware.github.io/lupine.js/en/cms/flows), [Data](https://uuware.github.io/lupine.js/en/cms/data), [Building apps](https://uuware.github.io/lupine.js/en/cms/apps), [AI agents](https://uuware.github.io/lupine.js/en/cms/agents)
