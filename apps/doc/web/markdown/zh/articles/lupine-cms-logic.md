---
title: "不写后端的业务逻辑：lupine.cms 的流程、权限、实时页面和支付"
description: "拆开用 lupine.cms 做的咖啡店：决定谁能看哪张订单的规则，在服务器上重新算价、检查优惠码的流程，跟着后厨自己更新的页面，支付方只要几行代码的在线付款，以及用 node --test 把这一切跑一遍的测试。"
---

# 不写后端的业务逻辑：lupine.cms 的流程、权限、实时页面和支付

![下单流程里检查优惠码的步骤](/lupine.js/assets/doc/cms-articles/cms-flow-steps-zh.png)

咖啡店 App 难的不是菜单页，而是每个跟钱打交道的应用都绕不开的四个问题：

1. **谁能看什么？** 会员看自己的订单，店员看所有订单，没登录的顾客只能看一张：他刚下的那张。
2. **哪些东西必须服务器自己算？** 大杯冰拿铁加燕麦奶多少钱，优惠码减多少，合计多少。手机发上来的价格一律不能算数。
3. **东西变了之后怎么办？** 咖啡师点了“好了”，顾客的手机、后厨看板、柜台的叫号屏都应该马上知道。
4. **钱怎么收？** 通过微信支付、支付宝或 Stripe，只记一次，支付方回调两次也一样。

在[用 lupine.cms 做的咖啡店](https://uuware.github.io/lupine.js/zh/articles/lupine-cms-apps)里，这四个问题都没写自己的后端，用的是**规则**、**流程**、**实时数据源**和**支付步骤**。这篇文章把它拆开来看。文中的代码片段都是咖啡店模板里真实的定义，也就是设计器里以表单形式显示的那些数据。

## 一、规则：谁能看哪张订单

集合自己带着规则。下面是订单的规则：

```ts
access: {
  // 会员：只看自己的订单（而且只有这些字段）；店员：全部
  list: [{ roles: ['login'], filter: { created_by: '$USER' }, fields: ['created_at', 'number', 'code', 'items', 'total', 'status'] }, { roles: STAFF }],
  get: [{ roles: ['login'], filter: { created_by: '$USER' } }, { roles: STAFF }],
},
```

这里面根本没有给游客的规则，所以游客列不出订单。可刚下完单的游客总得看到自己的订单。为此，集合允许**凭一个密码读一条记录**，并规定有密码的人能拿到什么：

```ts
byKey: { field: 'code', fields: ['code', 'number', 'items', 'total', 'status', 'paid', 'created_at'] },
```

订单页再按密码去取：

```ts
data: { o: { from: 'collection', collection: 'orders', key: { value: bind('params.code') }, notFound: true, live: true } }
```

每张订单都有一个 `code(10)`，十个字符的随机码，订单页的地址是 `/o/<code>`。谁有这个地址，谁就能看到这一张订单的这些字段，别的一概看不到，不管页面怎么写。每张桌子的二维码也是这个办法：`/t/<token>`。

规则不是页面上的功能，从哪里进来都管用：页面、App、数据接口、CSV 导出、图表，还有给 AI 智能体用的 MCP 接口。

## 二、流程：服务器重新算一遍购物车

购物车存在手机上（`local.cart`），上面也显示价格，好让顾客看到合计。订单提交的时候，流程 `place_order` 把这些价格全部扔掉，按商品表重新算：

```ts
{ id: 'products', type: 'record.list', opts: { collection: 'product', filter: { id: { _in: '{{ pluck(input.items, "product") }}' } } } },
{ id: 'lines', type: 'loop', opts: { list: '{{input.items}}', as: 'line', collect: '{{ { product: vars.p.id, qty: vars.qty, price: vars.unit, sum: round(vars.unit * vars.qty, 2) } }}' },
  steps: [
    { id: 'p', type: 'set', opts: { name: 'p', value: '{{ lookup(steps.products, "id", number(line.product)) }}' } },
    { id: 'sold', type: 'check.rule', opts: { cond: expr('vars.p && vars.p.on'), field: 'items', message: t('购物车里有已经下架的东西，请去掉', '…') } },
    { id: 'left', type: 'check.rule', opts: { cond: expr('!vars.p.sold_out'), field: 'items', message: t('{{vars.p.name.zh}} 卖完了', '…') } },
    // ……按位置取出选中的规格，加上它们的价格
    { id: 'unit', type: 'set', opts: { name: 'unit', value: '{{ round(vars.p.price + sumOf(vars.p.specs, "options[vars.k[index]].price ?? 0"), 2) }}' } },
  ] },
{ id: 'sub', type: 'set', opts: { name: 'sub', value: '{{ round(sumOf(steps.lines, "sum"), 2) }}' } },
```

有几点值得注意：

- **每个步骤有 id，后面的步骤读前面的结果**：`steps.products`、`steps.lines`。变量（`vars.p`）用 `set` 来设。
- **值都是 `{{ }}` 里的表达式**：一门很小的语言，有名字、算术、条件，以及一份固定的函数清单（`round`、`sumOf`、`lookup`、`today`、`upper`……）。它不是 JavaScript，页面和编辑都没法借它在服务器上跑任意代码。
- **校验失败会落到字段上**：`check.rule` 写了 `field: 'items'`，它的提示就显示在表单的这个字段下面，用页面的语言。顾客会在购物车那里看到“拿铁卖完了”。
- 然后订单拿到**当天的下一个号**（`counter.next`，名字是 `pickup-{{today()}}`），连同明细一起保存，回答里把订单的密码交给页面。

## 三、优惠码：再加几个步骤

文章开头那张图，就是同一个流程里优惠码的部分。写成数据是这样：

```ts
{ id: 'off', type: 'set', opts: { name: 'off', value: 0 } },
{ id: 'coupon', type: 'if', opts: { cond: expr('!!trim(input.coupon)') }, steps: [
  { id: 'c', type: 'record.get', opts: { collection: 'coupon', filter: { code: '{{ upper(trim(input.coupon)) }}', on: true } } },
  { id: 'real', type: 'check.rule', opts: {
      cond: expr('!!steps.c && (!steps.c.from || steps.c.from <= today()) && (!steps.c.to || steps.c.to >= today()) && (!steps.c.max_uses || steps.c.uses < steps.c.max_uses)'),
      field: 'coupon', message: t('这个优惠码不能用', '…') } },
  { id: 'enough', type: 'check.rule', opts: { cond: expr('vars.sub >= (steps.c.min_total || 0)'), field: 'coupon',
      message: t('满 {{steps.c.min_total}} 元才能用这个优惠码', '…') } },
  { id: 'took', type: 'set', opts: { name: 'off', value: '{{ round(min(vars.sub, (steps.c.amount || 0) + vars.sub * (steps.c.percent || 0) / 100), 2) }}' } },
] },
```

接着订单以 `total: round(vars.sub - vars.off, 2)` 保存，优惠码的使用次数加一：

```ts
{ id: 'use', type: 'record.update', opts: { collection: 'coupon', id: { $bind: 'steps.c.id' }, data: { uses: { _inc: 1 } } } }
```

`_inc` 直接在数据库里加，不先读出来，所以两张订单同时下也都会算上。优惠码由店员在后台建（数据 › 优惠码）：`WELCOME5` 满 20 减 5，`LATTE10` 打九折，还可以设起止日期和次数。这些没有写一行代码。

## 四、实时页面：后厨和顾客看到的是同一张订单

![服务器上的一次变化，以及跟着它更新的页面](/lupine.js/assets/doc/cms-articles/cms-live-zh.png)

咖啡师在后厨看板上点“好了”。这会运行一个小流程 `order_status`：更新订单；如果订单属于某个会员，再给他留一条通知：

```ts
{ id: 'save', type: 'record.update', opts: { collection: 'orders', id: { $bind: 'input.id' }, data: { status: '{{input.status}}' } } },
{ id: 'ready', type: 'if', opts: { cond: expr("input.status == 'ready' && !!steps.save.created_by") }, steps: [
  { id: 'tell', type: 'notify', opts: { to: '{{steps.save.created_by}}', title: t('{{steps.save.number}} 号可以取餐了', '…'), link: '/o/{{steps.save.code}}' } },
] },
```

里面一句“去刷新屏幕”都没有。屏幕会自己跟上，因为它们的数据源是**实时**的：

- 后厨看板按状态列订单，带 `live: true`；
- 柜台的叫号屏读一个流程，带 `live: ['orders']`；
- 顾客的订单页读自己的那张订单，带 `live: true`，就是上面那段。

原理是这样的：集合每写一次，数据库里它的变化计数就加一。带实时数据的页面把手上的计数交给服务器，请服务器在其中某个变大时（或者 25 秒后）再回答，然后重新加载数据。计数在数据库里，所以服务器开多少个进程都没问题，用的也只是普通的 HTTP。

游客的订单页最麻烦。游客没有列订单的权限，没法跟着整个集合走。所以页面拿到的是这一条记录的**签名名字** `orders.<id>.<签名>`，只有服务器能生成。这条记录一变，它自己的计数就加一，于是游客的页面正好跟着自己那张订单，对别人的订单一无所知。

## 五、支付：一个步骤，一个支付方，一个只跑一次的流程

![在线付一张订单](/lupine.js/assets/doc/cms-articles/cms-payment-zh.png)

订单页上有一个“在线付款”按钮，它运行这个流程：

```ts
{
  name: 'pay_order', trigger: { type: 'manual' }, access: { roles: ['public'] },
  input: [{ name: 'code' }, { name: 'lang' }],
  steps: [
    { id: 'order', type: 'record.get', opts: { collection: 'orders', filter: { code: '{{input.code}}' } } },
    { id: 'nothing', type: 'if', opts: { cond: expr("!steps.order || steps.order.paid || steps.order.status == 'cancelled'") },
      steps: [{ id: 'no', type: 'reject', opts: { message: t('这个订单不用付款。', '…') } }] },
    { id: 'pay', type: 'payment.create', opts: { amount: '{{steps.order.total}}', currency: 'CNY', title: '露平咖啡 {{steps.order.number}} 号',
        collection: 'orders', id: '{{steps.order.id}}', flow: 'order_paid', back: '/o/{{steps.order.code}}' } },
    { id: 'answer', type: 'respond', opts: { value: { url: { $bind: 'steps.pay.url' } } } },
  ],
}
```

金额**从订单里取**，绝不从页面取。按钮打开拿到的 `url`，也就是支付方的页面。支付方说钱到了，CMS 就把这笔付款标成已付，**只标一次**，然后以服务器的身份运行它指定的流程 `order_paid`：写上 `paid: true`，通知会员。支付方再回调一次，什么也不会变；失败或取消的付款什么都不运行。订单页是实时的，所以它自己就变成了“已在线付款 ✓”。

唯一的代码是支付方，在应用里写几行：

```ts
import { definePaymentProvider } from 'lupine.cms/api';

definePaymentProvider({
  name: 'wechat',
  // 付款人去哪里付；p.token 在支付方的回调里标明是哪一笔
  start: async (p) => {
    const order = await createPayment({ amount: p.amount, currency: p.currency, title: p.title, token: p.token });
    return { url: order.url, ref: order.id };
  },
  // POST /api/cms/pay/notify/wechat：验证签名，告诉 CMS 结果
  notify: async (req) => {
    const event = await verifyNotify(req);
    return event ? { token: event.token, status: event.paid ? 'paid' : 'failed', answer: 'success' } : null;
  },
});
```

（`createPayment` 和 `verifyNotify` 代表支付方 SDK 里的调用。）`.env` 里写 `CMS_PAYMENT=wechat`，它就是网站的支付方。开发时有一个**模拟支付方**：服务器自己的一个页面，上面有“付款”“失败”“取消”三个按钮，不用开商户号就能把整个流程走一遍，也能拿来测试。

## 六、测试：用 `node --test` 跑整个咖啡店

网站是数据，所以可以装进内存数据库，像访客那样去操作它：

```ts
import { cmsTestSite } from 'lupine.cms/api';

const site = await cmsTestSite(await shopSite());
// price: 1 是作弊的手机可能发来的价格；服务器不理它
const cart = [{ product: 9, qty: 1, price: 1 }, { product: 2, qty: 2, options: [1, 1], price: 1 }];

const r = await site.flow('place_order', { name: 'Ann', items: cart, coupon: ' welcome5 ' }, null);
const [order] = await site.records('orders', { code: r.output.code });
assert.deepStrictEqual([order.coupon, order.discount, order.total], ['WELCOME5', 5, 63]);

const pay = await site.flow('pay_order', { code: order.code }, null);
await site.pay(pay.output.url, 'paid');                       // 模拟支付方
assert.strictEqual((await site.flow('pay_order', { code: order.code }, null)).code, 'rejected'); // 已经付过了

await site.close();
```

咖啡店的测试还检查了优惠码该被拒绝的每一种情况（不存在、停用、过期、还没开始、用完了、没到最低消费），以及游客列不出优惠码。同一个应用也在真手机上自动跑过，这几篇文章里的截图就是从那里来的。

## 七、需要代码的时候

流程能覆盖应用要做的大部分事，但不是全部。出口很小，而且还在 CMS 里面：

- `defineAction` 加一个所有流程都能用的**步骤**（发短信、调用你的 ERP），它会带着选项出现在设计器里。
- 开发者也可以**在后台里**写一个步骤：类型、选项、一个异步函数的函数体。它在服务器上运行，所以只有开发者账号能写。
- `onRecord('order', { before })` 在记录写入之前或之后运行，不管是谁写的。
- `defineData` 用你自己的代码给页面提供数据，`defineBlock` 加一个块。

## 八、AI 智能体也能写流程

网站在 `/api/cms/mcp` 有一个 MCP 接口。Claude Code、Cursor 这类智能体可以列出集合、读一个流程、写一个新的，再用 `test_flow` 试运行，不要求它就什么都不写。页面存成草稿，由人来发布。流程是数据，步骤类型就那么几种，比起写一个新后端，智能体要写对它容易得多。

## 说到底

规则、流程、实时数据、支付，是四个很小的概念，咖啡店就是由它们和页面组成的。论坛、预约、记账本和其他几个应用，靠的也是这几样。正因为如此，lupine.cms 做出来的是应用，而不只是网站：逻辑和数据放在一起，由服务器把关，一发布就到了每一个 App 里。

- 第一篇：[lupine.cms：在浏览器里做页面，网站和 App 一起有了](https://uuware.github.io/lupine.js/zh/articles/lupine-cms)
- 第二篇：[八个应用，没有一行页面代码](https://uuware.github.io/lupine.js/zh/articles/lupine-cms-apps)
- 文档：[流程](https://uuware.github.io/lupine.js/zh/cms/flows)、[数据](https://uuware.github.io/lupine.js/zh/cms/data)、[用 lupine.cms 做应用](https://uuware.github.io/lupine.js/zh/cms/apps)、[AI 智能体](https://uuware.github.io/lupine.js/zh/cms/agents)
