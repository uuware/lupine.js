---
title: Building apps
---

# Building apps

Most of what apps write code for is a setting in lupine.cms: a field, a data source, a block or a flow step. This page lists them by what an app needs. Each is set in the designer (Data, Flows, the blocks) and in the files of a template alike.

These apps are made of them, each with the same pages on the web, iOS, Android, macOS and Windows:

| App | Like | What it uses |
| --- | --- | --- |
| Books | WeChat Read, Qidian | chapters counted by a rollup, the latest chapter, reviews with stars, a notice when a kept book has a new chapter, the most kept |
| Coffee shop | Luckin, Starbucks | a cart on the device, orders followed by their code (live, also for guests), the kitchen live, "ready" as a notice, coupons (money or a percent off, from a total, between two days, so many times), paying online, a receipt to print, order again |
| Team tasks | Trello, Asana | teams in the rules, a board, a calendar, comments with @, notices, uploads |
| Bookings | Fresha, Calendly | free times by the hours of work, no double booking, a day's schedule |
| Money book | Money Manager | only one's own records, sums by month, charts, forms without a connection, entries each month |
| Q&A | Stack Overflow | Markdown for members, one vote each, tags, how often, the sitemap |
| Invoices | Zoho Invoice | rows of an invoice, allowed changes of its status, its history, printing |
| Blog (the CMS Starter) | WordPress, Ghost | tags, search, comments that wait for an admin, RSS, a newsletter |

## Counts and charts

A data source **Counts and sums** (`aggregate`) groups records and works them out:

```json
{ "from": "aggregate", "collection": "order", "filter": { "status": "paid" },
  "group": ["created_at:day"], "measures": { "orders": "count", "sales": "sum:total" } }
```

A time groups by `hour`, `day`, `week`, `month` or `year`; the measures are `count`, `sum:f`, `avg:f`, `min:f`, `max:f`, `distinct:f`; a `tags` field groups by each tag (`tags:each`). The block **Chart** draws the rows: column, bar, line, area, pie, donut. The rules of the collection apply, so a member's sums are of their own records.

## Fields that are worked out

- `compute` works a field out from its record on every save: `wordCount(body)`, `slug || slug(title)`, `sumOf(lines, 'qty * price')`.
- `rollup` works it out from other records and keeps it right when they change: `chapter.book count` (how many chapters), `chapter.book last title by n` (the latest one), `invoice.customer sum total` with a filter (what a customer owes).
- `{ "points": { "_inc": 5 } }` in a write adds to a number without reading it.

## Live data and notices

- A data source with **Live** (`live: true`) loads the page again when its collection changes on the server: a kitchen's orders, a board, comments. A flow's answer follows the collections it reads with `live: ['orders']`.
- The flow step **Tell members** (`notify`) leaves a notice for members (`{{ record.created_by }}`, ids, or records) with a title, a text and a link, and a mail when asked. The block **NoticeBell** shows how many are unread, **NoticeList** lists them.

## Comments, tags and search

- A collection with **Comments** has comments on its records: who may write, a rating of 1 to 5 stars, moderation (new ones wait until a moderator shows them), @Name mentions. The block **Comments** shows them under a record.
- A **Tags** field keeps a list of words; `{ tags: { _has: 'js' } }` finds the records with a tag.
- `search: { q: { $bind: 'params.q' }, fields: ['title', 'body'] }` on a data source finds records by words; `neighbors` gives the one before and after (chapters).
- `limit: { max: 5, minutes: 10 }` of a collection: how often a member may write; `uniqueTogether: [['created_by', 'post']]`: one vote each.

## Teams and one's own records

- A rule may filter by other records: `{ "team": { "_in": { "from": "team_member", "field": "team", "filter": { "member": "$USER" } } } }`, the records of the member's teams.
- `{ roles: ['login'], filter: { created_by: '$USER' } }` keeps a member's records to them; a scheduled flow writes one for them with `owner`.
- A Form with **Also without a connection** (`offline`) keeps a new record on the device and sends it when the connection is back.

## Bookings

- A data source **Times to book** (`slots`) gives the free times of a day: the hours of work, cut by the length of the service, without what is booked.
- **Times may not overlap** (`noOverlap`) of a collection refuses a second booking of the same time, also when two come at once.
- The blocks **Schedule** (a day, a column for each person), **Calendar** (month, week, day) and **Board** (a column for each status, cards dragged) show them.

## Invoices: rows, allowed changes, history, printing

- A **Rows** field (`lines`) keeps rows by its columns (item, quantity, price …); the form has a row of inputs for each, × and + Add a line.
- `transitions` of a choice says where a value may go: `{ '': ['draft'], draft: ['sent', 'void'], sent: ['paid', 'void'] }`. Members, admins and flows are held to it. A value may be emptied only where the list has `''` (`sent: ['paid', '']`).
- `history: true` keeps each change of a record (who, when, the values before and after); the data source `{ from: 'history', collection, id }` shows it on a page.
- The action **Print the page** (`print`) prints it; what has `when: !printing` (the menu, the buttons) is left out.

## Search engines and feeds

- `/sitemap.xml` lists the pages anyone may see, in each language; a page of records (`/blog/:id`) with `sitemap: { collection, filter }` adds one for each record.
- `/rss.xml` is the feed of the site's `rss` (`{ collection, filter, link: '/blog/{id}', titleField, textField }`); `/robots.txt` points to the sitemap. `cmsRootRoutes(router)` serves them at the root of the site, with the files of **Files at the root** (`app-ads.txt` …).
- A page's `meta` (title, description, image, `type: 'article'`) gives the tags of a shared link too.
- A newsletter is a collection of addresses and a form flow anyone may run (the CMS Starter's blog has one): check the email, then **Save a record** by the address, so each one is kept once.

## Ads and the apps of a site

- **Code module** shows html with its scripts: an ad unit, a widget. The devadmin writes the module and says which parameters it takes (**Site › Code modules**, [For developers](code)); whoever edits pages chooses it and fills them in. On the server and in the designer it is an empty box (its scripts run once, in the browser); the apps show nothing. The script of an ad network goes into **Code in the head** of the site settings, `app-ads.txt` into **Files at the root**. Its scripts may not change the boxes around it: a style they force there (an AdSense unit sets `height: auto !important` on each parent) is taken out again, so the page that scrolls keeps its height.
- **App links** brings people to the site's app: the badges of Google Play and the App Store; on a phone the button that opens the app (the deep link, an Android intent) and its store; inside WeChat and other apps a hint to open the page in the browser; on a computer a QR code of the page. What a `{{ }}` inside these addresses gives is encoded. Without a store it says "Coming soon".
- The tags of a shared link (`og:*`, `twitter:*`) come from the page's `meta`, also from an expression: `{{data.game.title}}` for a page of records.

## Payments

- The flow step **Ask for a payment** (`payment.create`) takes the amount from the order (never from the page), what it is for, the record it pays, a flow to run when it is paid and the path to come back to. It gives the address where it is paid; the page opens it (`flow.run`, then `open` `{{result.url}}`).
- When it is paid, that flow runs once, as the server (it marks the order paid and tells the member); failed or cancelled, nothing runs.
- The provider (WeChat Pay, Alipay, Stripe …) is a few lines of the app's code (`definePaymentProvider`) and `CMS_PAYMENT` in `.env`. In development a test page of the server stands for it (Pay, Fail, Cancel), so the whole way is tried without an account. The coffee shop's orders are paid so.

Stripe, Alipay and WeChat Pay come with lupine.cms, each on its own import path (a site that doesn't import one doesn't bundle it; plain HTTP and node's crypto, no SDK). `CMS_PAYMENT` names those of the site, the first is the default; the step's **Pay with** picks another (`{{input.pay}}`: the page lets the payer choose).

```ts
import { useStripePayments } from 'lupine.cms/pay-stripe';
import { useAlipayPayments } from 'lupine.cms/pay-alipay';
import { useWechatPayments } from 'lupine.cms/pay-wechat';
useWechatPayments();
useAlipayPayments();
```

| | `.env` | |
| --- | --- | --- |
| Stripe | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Checkout: the payer pays on Stripe's page. Webhook `https://<site>/api/cms/pay/notify/stripe` with the events `checkout.session.completed`, `…async_payment_succeeded`, `…async_payment_failed`, `…expired`. Currencies without cents (JPY, KRW) are right. |
| Alipay | `ALIPAY_APP_ID`, `ALIPAY_PRIVATE_KEY` (the app's, RSA2), `ALIPAY_PUBLIC_KEY` (Alipay's), `ALIPAY_SANDBOX=1`, `ALIPAY_PAY=auto\|page\|wap` | page pay on a computer, wap pay on a phone; the call back `…/pay/notify/alipay` is verified and answered `success`. CNY. |
| WeChat Pay (API v3) | `WECHAT_PAY_MCH_ID`, `WECHAT_PAY_APP_ID`, `WECHAT_PAY_KEY` (apiclient_key.pem), `WECHAT_PAY_SERIAL`, `WECHAT_PAY_API_V3_KEY`, `WECHAT_PAY_PUBLIC_KEY` + `WECHAT_PAY_PUBLIC_KEY_ID` (WeChat Pay's public key, or a platform certificate and its serial), `WECHAT_PAY_MODE=auto\|h5\|native` | H5 pay on a phone browser; on a computer the server shows the code to scan (`/api/cms/pay/qr`, it goes back to the page when paid). The call back is verified and decrypted. CNY. |

`PAY_ORIGIN` (`https://shop.example.com`) is the address the providers are given (to call back, to come back to); without it, the one the payer used. Every call back is checked: its signature, and that its amount and currency are the payment's. A provider of your own: `definePaymentProvider({ name, start(p, ctx), notify(req) })`, `ctx` has `returnUrl`, `notifyUrl`, `ip`, `userAgent`.

**Purchases in the apps** (App Store, Google Play) go through RevenueCat (`lupine.native.plugins/purchases` in the app; the app signs the member in with `Purchases.logIn(purchaseId)`, `purchaseId` of `/api/cms/member/me`: nobody can guess it). Its webhook gives and takes roles of members:

```ts
import { useRevenueCat } from 'lupine.cms/revenuecat';
useRevenueCat({ roles: { premium: 'vip' } }); // entitlement → role; default the entitlement's id
```

The webhook of RevenueCat: `https://<site>/api/cms/hook/revenuecat`, its Authorization header `REVENUECAT_WEBHOOK_AUTH` of `.env`. With `REVENUECAT_SECRET_KEY` (sk_…) the site asks RevenueCat after each event what the member has now and sets the roles by that (a change to a smaller subscription, a transfer); without it the events alone count. Apps that still sign in with `m12` go on working; `plainIds: false` ends that. A purchase or renewal adds the roles, the end of the subscription or a refund removes them, a transfer moves them; purchases of the sandbox (TestFlight, test accounts) count only on a dev server, or with `sandbox: true`; `admin`, `editor`, `staff` are never given unless named in `roles`. Pages, collections and flows then let the role see more. Your own hooks of code: `defineCmsWebhook(name, handler)` (`/api/cms/hook/<name>`).

## Push to the apps

The site's apps (iOS, Android, HarmonyOS) get notifications from the server:

- The app gives its device token: `POST /api/cms/push/device` `{ platform: 'ios' | 'android' | 'harmony', token, lang? }`; the member signed in owns it (a visitor's device has none). An app of the site does it with one line: `setPushDevice(() => Push.device())` (lupine.cms with `lupine.native.plugins/push`, [Plugins](../native/plugins)): it sends the device when the app starts and again after each sign-in or sign-out. `POST /api/cms/push/device/remove` `{ token }` when push is turned off.
- The flow step **Push to the apps** (`push.send`) sends to members (`{{ record.created_by }}`, ids) or to `all` devices; **Tell members** (`notify`) with **Also to their apps** sends its notice as a push too. A title or text in each language (`{ en, zh }`) is given in the device's language; `link` goes with it (a tap opens it).
- In code: `pushTo(['m12'], { title, body, data })` → `{ sent, failed, gone, devices }`. A token the platform no longer knows is forgotten; a deleted member's devices go with them.

The senders come from the keys of `.env` (`KEY:<app>` first), a platform without its keys gets nothing:

```ts
import { usePush } from 'lupine.cms/push';
usePush();
```

| | `.env` |
| --- | --- |
| iOS (APNs) | `APNS_KEY` (the `.p8` key: its text or its path), `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_TOPIC` (the bundle id), `APNS_SANDBOX=1` (apps run from Xcode) |
| Android (FCM) | `FCM_SERVICE_ACCOUNT` (the JSON of a service account of the Firebase project, or its path) |
| HarmonyOS (Push Kit) | `HARMONY_PUSH_SERVICE_ACCOUNT` (the JSON of a service account of AppGallery Connect, or its path), `HARMONY_PUSH_CATEGORY` (default `MARKETING`), `HARMONY_PUSH_TEST=1` |

Another way to send (a service of your own): `definePushSender({ platform, send(token, message) })`. The senders themselves: [Realtime](../lupine.api/realtime) of lupine.api.

## Forms and bots

- `limit` of a collection says how often a member may write.
- On the web every form has a field people don't see (a honeypot): what a bot that fills every field sends is answered "ok" and not written.

## Codes, carts and the device

- `key` reads one record by a secret code of its own (an order to follow, the QR code of a table), without an account: the collection says which field is the code and which fields whoever has it gets (**Read by a code**).
- `local.x` stays on the device for every page; the action **List** adds to it, takes out, clears (a cart).
- **Choice**, **QrCode**, **Shortcut** (a key), **Image** with a placeholder, cards and swatches: see [the designer](designer).

## Tests without code

`cmsTestSite(bundle)` (`lupine.cms/api`) writes an app's template into a database in memory; a test runs its flows and opens its pages as a visitor, a member or the staff:

```ts
const site = await cmsTestSite(await shopSite());
const r = await site.flow('place_order', { name: 'Ann', items: [{ product: 9, qty: 1 }] }, { id: 'm1', roles: ['member'] });
const order = await site.page(`/o/${r.output.code}`);
const map = await site.seo('sitemap');
await site.close();
```

`npm test` runs it with `node --test`. With `CMS_TEST_PG=postgres://user:password@host:5432/db` the same tests run on PostgreSQL (a new schema each time: use a database for tests). The full settings of each part are in the README of lupine.cms.
