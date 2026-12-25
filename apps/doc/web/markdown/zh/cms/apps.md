---
title: 做应用
---

# 做应用

应用通常要写代码的地方，在 lupine.cms 里大多是一个设置：一个字段、一个数据源、一个区块或一个流程步骤。这一页按应用的需要把它们列出来。每一项都可以在设计器里（数据、流程、区块）设置，也可以写在模板文件里。

下面这些应用就是用它们做的，网页、iOS、Android、macOS 和 Windows 是同一套页面：

| 应用 | 类似 | 用到的 |
| --- | --- | --- |
| 读书 | 微信读书、起点 | 汇总出章节数、最新一章，带星级的书评，收藏的书有新章节时通知，收藏最多 |
| 点餐 | 瑞幸、星巴克 | 设备上的购物车，凭单号看订单（访客也实时更新），后厨实时更新，"可以取餐了"的通知，优惠码（满减、打折、有效期、次数），在线付款，小票打印，再来一单 |
| 团队任务 | Trello、Asana | 规则里的团队，看板，日历，带 @ 的评论，通知，上传文件 |
| 预约 | Fresha、Calendly | 按工作时间算可约时段，不能重复预约，一天的日程 |
| 记账 | 随手记 | 只看自己的记录，按月合计，图表，没网也能记，每月自动记一笔 |
| 问答 | Stack Overflow | 会员写 Markdown，一人一票，标签，频率限制，sitemap |
| 发票 | Zoho Invoice | 发票的明细行，状态允许的变化，修改历史，打印 |
| 博客（CMS Starter） | WordPress、Ghost | 标签，搜索，等管理员审核的评论，RSS，订阅通讯 |

## 统计和图表

数据源 **计数和合计**（`aggregate`）把记录分组再算：

```json
{ "from": "aggregate", "collection": "order", "filter": { "status": "paid" },
  "group": ["created_at:day"], "measures": { "orders": "count", "sales": "sum:total" } }
```

时间可以按 `hour`、`day`、`week`、`month`、`year` 分组；算法有 `count`、`sum:f`、`avg:f`、`min:f`、`max:f`、`distinct:f`；标签字段按每个标签分组（`tags:each`）。**图表** 区块把这些行画出来：柱状、条形、折线、面积、饼图、环形。集合的规则照样起作用，所以会员算出来的只是自己记录的合计。

## 算出来的字段

- `compute` 每次保存时用本条记录算出这个字段：`wordCount(body)`、`slug || slug(title)`、`sumOf(lines, 'qty * price')`。
- `rollup` 用别的记录汇总，那些记录变了它也跟着变：`chapter.book count`（几章）、`chapter.book last title by n`（最新一章）、带条件的 `invoice.customer sum total`（顾客欠多少）。
- 写入时用 `{ "points": { "_inc": 5 } }`，不用先读就能给数字加上一个值。

## 实时数据和通知

- 数据源勾上 **实时**（`live: true`），服务器上这个集合变了，页面就重新加载：后厨的订单、看板、评论。流程的结果用 `live: ['orders']` 跟着它读的集合更新。
- 流程步骤 **通知会员**（`notify`）给会员（`{{ record.created_by }}`、id 或记录）留一条通知，有标题、正文和链接，需要时也发邮件。**NoticeBell** 区块显示未读数，**NoticeList** 列出通知。

## 评论、标签和搜索

- 集合打开 **评论** 后，它的记录就能评论：谁可以写，1 到 5 星的评分，审核（新评论等版主显示后才出现），@名字 提到某人。**Comments** 区块把评论显示在记录下面。
- **标签** 字段保存一组词；`{ tags: { _has: 'js' } }` 查出带某个标签的记录。
- 数据源的 `search: { q: { $bind: 'params.q' }, fields: ['title', 'body'] }` 按词查找；`neighbors` 给出前一条和后一条（章节）。
- 集合的 `limit: { max: 5, minutes: 10 }`：会员多久能写几条；`uniqueTogether: [['created_by', 'post']]`：一人一票。

## 团队和自己的记录

- 规则可以按别的记录过滤：`{ "team": { "_in": { "from": "team_member", "field": "team", "filter": { "member": "$USER" } } } }`，就是会员所在团队的记录。
- `{ roles: ['login'], filter: { created_by: '$USER' } }` 让会员只看到自己的记录；定时流程用 `owner` 替会员写一条。
- 表单勾上 **没网也能提交**（`offline`），新记录先存在设备上，有网时再发出去。

## 预约

- 数据源 **可预约时段**（`slots`）给出一天里还能约的时间：按工作时间、服务时长切开，去掉已经约了的。
- 集合的 **时间不能重叠**（`noOverlap`）拒绝同一时间的第二个预约，两个人同时约也一样。
- **Schedule**（一天，每人一列）、**Calendar**（月、周、日）和 **Board**（每个状态一列，卡片可拖动）区块显示它们。

## 发票：明细行、允许的变化、历史、打印

- **明细行** 字段（`lines`）按列保存多行（品名、数量、单价……）；表单里每行一排输入框，有 × 和 + 添加一行。
- 选项字段的 `transitions` 规定值可以变成什么：`{ '': ['draft'], draft: ['sent', 'void'], sent: ['paid', 'void'] }`。会员、管理员和流程都要遵守。只有列表里写了 `''` 才能把值清空（`sent: ['paid', '']`）。
- `history: true` 记下记录的每次修改（谁、什么时候、改之前和之后的值）；数据源 `{ from: 'history', collection, id }` 把它显示在页面上。
- 动作 **打印页面**（`print`）打印当前页；有 `when: !printing` 的部分（菜单、按钮）不打印。

## 搜索引擎和订阅

- `/sitemap.xml` 列出谁都能看的页面，每种语言一份；记录的页面（`/blog/:id`）加上 `sitemap: { collection, filter }` 后，每条记录一个地址。
- `/rss.xml` 是网站 `rss` 设置的订阅源（`{ collection, filter, link: '/blog/{id}', titleField, textField }`）；`/robots.txt` 指向 sitemap。`cmsRootRoutes(router)` 把它们和 **根目录文件**（`app-ads.txt` …）放在网站根目录。
- 页面的 `meta`（标题、描述、图片、`type: 'article'`）也是分享链接时显示的信息。
- 订阅通讯就是一个保存邮箱的集合，加一个谁都能运行的表单流程（CMS Starter 的博客里有）：检查邮箱，再按邮箱 **保存记录**，同一个邮箱只存一次。

## 广告和网站的应用

- **代码模块** 显示带脚本的 html：广告位、小组件。模块由 devadmin 编写，并规定它接受哪些参数（**站点 › 代码模块**，见 [开发者](code)）；编辑页面的人选用它，填写参数。在服务器和设计器里是一个空框（脚本只在浏览器里运行一次）；应用里什么都不显示。广告联盟的脚本放进网站设置的 **head 中的代码**，`app-ads.txt` 放进 **根目录文件**。它的脚本不能改动外面的框：脚本强加在那里的样式（AdSense 广告位会给每一层父元素加 `height: auto !important`）会被去掉，可以滚动的页面保持原来的高度。
- **应用下载** 把人带到网站的应用：Google Play 和 App Store 的徽章；在手机上是打开应用的按钮（深度链接、Android intent）和对应的商店；在微信等应用里提示用浏览器打开；在电脑上显示本页的二维码。这些地址里 `{{ }}` 的结果会自动编码。没有商店时显示"即将推出"。
- 分享链接的标签（`og:*`、`twitter:*`）来自页面的 `meta`，也可以是表达式：记录页用 `{{data.game.title}}`。

## 付款

- 流程步骤 **发起付款**（`payment.create`）：金额从订单里取（不信页面传来的），付款内容，付的是哪条记录，付款成功后运行的流程，付完回到哪个路径。它给出付款地址，页面打开它（`flow.run` 后 `open` `{{result.url}}`）。
- 付款成功后，那个流程以服务器身份运行一次（把订单标成已付款、通知会员）；失败或取消时什么都不运行。
- 支付方（微信支付、支付宝、Stripe……）是应用里的几行代码（`definePaymentProvider`）加 `.env` 的 `CMS_PAYMENT`。开发时由服务器上的测试页代替（付款、失败、取消），不用商户账号就能把整个流程走一遍。点餐应用的订单就是这样付款的。

lupine.cms 自带 Stripe、支付宝、微信支付，每个一个单独的引入路径（不引入就不打进包里；只用 HTTP 和 Node 自带的 crypto，不用 SDK）。`CMS_PAYMENT` 写网站用哪些，第一个是默认；步骤里的 **付款方式** 可以选别的（`{{input.pay}}`：让付款人在页面上选）。

```ts
import { useStripePayments } from 'lupine.cms/pay-stripe';
import { useAlipayPayments } from 'lupine.cms/pay-alipay';
import { useWechatPayments } from 'lupine.cms/pay-wechat';
useWechatPayments();
useAlipayPayments();
```

| | `.env` | |
| --- | --- | --- |
| Stripe | `STRIPE_SECRET_KEY`、`STRIPE_WEBHOOK_SECRET` | Checkout：在 Stripe 的页面付款。Webhook 填 `https://<站点>/api/cms/pay/notify/stripe`，事件选 `checkout.session.completed`、`…async_payment_succeeded`、`…async_payment_failed`、`…expired`。没有"分"的币种（JPY、KRW）也对。 |
| 支付宝 | `ALIPAY_APP_ID`、`ALIPAY_PRIVATE_KEY`（应用私钥，RSA2）、`ALIPAY_PUBLIC_KEY`（支付宝公钥）、`ALIPAY_SANDBOX=1`、`ALIPAY_PAY=auto\|page\|wap` | 电脑上用电脑网站支付，手机上用手机网站支付；异步通知 `…/pay/notify/alipay` 验签后回 `success`。人民币。 |
| 微信支付（API v3） | `WECHAT_PAY_MCH_ID`、`WECHAT_PAY_APP_ID`、`WECHAT_PAY_KEY`（apiclient_key.pem）、`WECHAT_PAY_SERIAL`、`WECHAT_PAY_API_V3_KEY`、`WECHAT_PAY_PUBLIC_KEY` + `WECHAT_PAY_PUBLIC_KEY_ID`（微信支付公钥，或平台证书和它的序列号）、`WECHAT_PAY_MODE=auto\|h5\|native` | 手机浏览器用 H5 支付；电脑上由服务器显示收款码（`/api/cms/pay/qr`，付完自动回到页面）。回调验签并解密。人民币。 |

`PAY_ORIGIN`（`https://shop.example.com`）是告诉支付方的网站地址（回调、付完回来）；不写就用付款人访问的地址。每个回调都会检查：签名，以及金额和币种是不是这笔付款的。自己的支付方：`definePaymentProvider({ name, start(p, ctx), notify(req) })`，`ctx` 里有 `returnUrl`、`notifyUrl`、`ip`、`userAgent`。

**App 内购买**（App Store、Google Play）走 RevenueCat（App 里用 `lupine.native.plugins/purchases`，用 `Purchases.logIn(purchaseId)` 把会员登录进去，`purchaseId` 来自 `/api/cms/member/me`，别人猜不到）。它的 webhook 给会员加、减角色：

```ts
import { useRevenueCat } from 'lupine.cms/revenuecat';
useRevenueCat({ roles: { premium: 'vip' } }); // 权益 → 角色；默认权益的 id 就是角色
```

RevenueCat 的 webhook 填 `https://<站点>/api/cms/hook/revenuecat`，Authorization 头写 `.env` 的 `REVENUECAT_WEBHOOK_AUTH`。设了 `REVENUECAT_SECRET_KEY`（sk_…）时，每次收到事件都去问 RevenueCat 会员现在有什么，按它设置角色（换成更低的档、转移都能对上）；不设时只看事件。仍用 `m12` 登录的旧 App 照常可用，`plainIds: false` 可以停用。购买、续订加角色，订阅结束或退款去掉角色，转移时跟着转；沙箱购买（TestFlight、测试账号）只在开发服务器上算数，或者设置 `sandbox: true`；`admin`、`editor`、`staff` 除非写在 `roles` 里，否则不会给。页面、集合、流程按角色多给看的内容。自己写的代码钩子：`defineCmsWebhook(name, handler)`（`/api/cms/hook/<name>`）。

## 推送到应用

站点的应用（iOS、Android、鸿蒙）从服务器收通知：

- 应用上报设备 token：`POST /api/cms/push/device` `{ platform: 'ios' | 'android' | 'harmony', token, lang? }`；当前登录的会员就是它的主人（游客的设备没有主人）。站点的应用只要一行：`setPushDevice(() => Push.device())`（lupine.cms 加 `lupine.native.plugins/push`，[插件](../native/plugins)）：应用启动时上报，每次登录、退出后再报一次。关掉推送时调 `POST /api/cms/push/device/remove` `{ token }`。
- 流程步骤 **推送到 App**（`push.send`）发给会员（`{{ record.created_by }}`、id）或 `all`（所有设备）；**通知会员**（`notify`）勾上 **也推送到他们的 App** 后，通知也会作为推送发出。标题、正文可以按语言写（`{ en, zh }`），按设备的语言发送；`link` 随通知一起（点开就打开它）。
- 代码里：`pushTo(['m12'], { title, body, data })` → `{ sent, failed, gone, devices }`。平台不再认识的 token 会被丢掉；删除会员时，他们的设备也一起删除。

发送器来自 `.env` 的密钥（先看 `KEY:<app>`），没有密钥的平台不发：

```ts
import { usePush } from 'lupine.cms/push';
usePush();
```

| | `.env` |
| --- | --- |
| iOS（APNs） | `APNS_KEY`（`.p8` 密钥：文本或路径）、`APNS_KEY_ID`、`APNS_TEAM_ID`、`APNS_TOPIC`（bundle id）、`APNS_SANDBOX=1`（从 Xcode 运行的应用） |
| Android（FCM） | `FCM_SERVICE_ACCOUNT`（Firebase 项目服务账号的 JSON，或它的路径） |
| 鸿蒙（Push Kit） | `HARMONY_PUSH_SERVICE_ACCOUNT`（AppGallery Connect 服务账号的 JSON，或它的路径）、`HARMONY_PUSH_CATEGORY`（默认 `MARKETING`）、`HARMONY_PUSH_TEST=1` |

其他发送方式（自己的服务）：`definePushSender({ platform, send(token, message) })`。发送器本身见 lupine.api 的 [实时](../lupine.api/realtime)。

## 表单和机器人

- 集合的 `limit` 规定会员多久能写几条。
- 网页上每个表单都有一个看不见的字段（honeypot）：机器人把所有字段都填上时，服务器回答"成功"，但什么都不写。

## 单号、购物车和设备

- `key` 凭记录自己的密码读一条记录（查订单、桌上的二维码），不用账号：哪个字段是密码、有密码的人能拿到哪些字段，由集合决定（**按代码读取**）。
- `local.x` 保存在设备上，每个页面都能读；**列表** 动作往里加、拿出、清空（购物车）。
- **Choice**、**QrCode**、**Shortcut**（按键）、带占位的 **Image**、卡片和背景：见 [设计器](designer)。

## 不写代码的测试

`cmsTestSite(bundle)`（`lupine.cms/api`）把应用的模板写进内存里的数据库；测试以访客、会员或员工的身份运行流程、打开页面：

```ts
const site = await cmsTestSite(await shopSite());
const r = await site.flow('place_order', { name: 'Ann', items: [{ product: 9, qty: 1 }] }, { id: 'm1', roles: ['member'] });
const order = await site.page(`/o/${r.output.code}`);
const map = await site.seo('sitemap');
await site.close();
```

用 `npm test`（`node --test`）运行。设置 `CMS_TEST_PG=postgres://user:password@host:5432/db` 时，同样的测试在 PostgreSQL 上运行（每次新建一个 schema：请用测试专用的数据库）。每一项的完整设置见 lupine.cms 的 README。
