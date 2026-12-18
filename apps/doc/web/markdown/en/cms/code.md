---
title: For developers
---

# For developers

The designer covers what editors do. Code adds what a site needs beyond it: blocks of its own, functions for buttons, data for pages, steps for flows, hooks on records. They appear in the designer next to the built-in ones.

## The parts

| Import | Where | |
| --- | --- | --- |
| `lupine.cms` | the site, the apps | `CmsApp` (every path is a page), `CmsView` (one page inside your own screens), `setCmsServer`, `defineBlock`, `defineFunction`, `cmsStaticBase` |
| `lupine.cms/api` | the server | `CmsApi` (the routes under `/api/cms`), `defineData`, `defineAction`, `onRecord` |
| `lupine.cms/designer` | the admin | `addCmsAdmin()` (Site in the menu of the admin), `cmsDesignPage()` (the designer) |
| `lupine.cms/canvas` | a page of the site | `startCanvas()`: the page being edited, as visitors see it |
| `lupine.cms/templates` | the server | `starterBundle()` (the starter site), page templates |

## Set up

The CMS Starter has all of it; in another app:

```ts
// the server (api/)
import { CmsApi } from 'lupine.cms/api';
import { starterBundle } from 'lupine.cms/templates';

// languages: the default first; seedBundle: what a new site (an empty database) starts with
router.use('/cms', new CmsApi({ langs: ['en', 'zh'], members: true, seedBundle: starterBundle, mail: (m) => sendMail(m) }).getRouter());
```

```tsx
// the site and the app (the same component); a native app needs the address of the server
import { CmsApp, setCmsServer } from 'lupine.cms';

if (Platform.OS !== 'web') setCmsServer('https://example.com');
export const App = () => <CmsApp />;
```

```tsx
// the admin (web/src/admin), and the canvas of the designer at /cms-canvas
import { addCmsAdmin, cmsDesignPage } from 'lupine.cms/designer';
addCmsAdmin();
pageRouter.use('/admin/cms', cmsDesignPage());

import { startCanvas } from 'lupine.cms/canvas';
startCanvas();
```

The native apps of the CMS Starter take the address of the server from `WEB.API_BASE_URL` (or `<app>.WEB.API_BASE_URL`) of the env file they are built with: `--env=.env.mobile` for the stores.

## Blocks and functions

```tsx
// a block (import it in the app and in the canvas)
defineBlock({
  type: 'Price',
  label: L('shop.price', 'Price'),
  category: 'app',
  fields: [{ name: 'cents', type: 'number', label: 'Cents' }],
  render: (b) => <Text testID={b.testID} style={b.style}>{() => `$${(Number(b.get('cents')) / 100).toFixed(2)}`}</Text>,
});

// a function that a button may call (the action "Call the app's function")
defineFunction('cart.add', (args, ctx) => cart.add(String(args.id)));
```

## Data, flow steps, hooks

```ts
// data that a page may take (a data source "Function"); ctx: req, lang, params, user (null: not signed in),
// editor (an editor in the designer: show them what the page shows to the people it is for)
defineData('news.latest', async (args, ctx) => latestNews(5));
defineData('shop.stats', async (args, ctx) => (ctx.editor || ctx.user?.roles?.includes('staff') ? statsOfToday() : null));

// a step that flows may use
defineAction({ type: 'sms.send', label: 'Send an SMS', group: 'message', mode: 'save', options: [{ name: 'to', type: 'text', label: 'To' }], run: (o) => sms(o.to) });

// the same tools as a step written in the admin: cmsOf(ctx, step).records, .db, .config …
defineAction({ type: 'stock.low', label: 'Low stock', group: 'data', run: async (o, ctx, step) => (await cmsOf(ctx, step).records.count('product', { stock: { _lt: 5 } })) > 0 });

// before and after a record of a collection is written (by a form, the designer or the API)
onRecord('order', { before: (e) => { e.data.total = totalOf(e.data); } });
```

## Expressions

Bound values, conditions and the values of flow steps are expressions (`{{ }}` inside a text): names (`item.title`, `input.email`, `steps.save.id`), `+ - * / %`, comparisons, `&& || ! ??`, `a ? b : c`, lists `[1, 2]`, and these functions only:

| | |
| --- | --- |
| text | `len upper lower trim concat join split slice replace contains startsWith endsWith string` |
| numbers | `number round floor ceil abs min max sum fixed money` |
| days | `date(v, 'YYYY/MM/DD HH:mm')`, `now()`, `today()`, `addDays(day, n)`, `days(a, b)`, `monthStart(day)`, `monthEnd(day)` (a day: `2026-12-15`; a month: `2026-12`) |
| lists | `first last pluck where without append unique keys range`: no value twice is `len(unique(input.rows, 'code')) == len(input.rows)` |
| other | `if default empty boolean code(n)` (a random code) |

In a flow written in code, a condition (`cond` of a check or an `if`, `when` of a step) is `{ $expr: 'input.n > 1' }` or `'{{ input.n > 1 }}'`. A plain text would always be true, so saving the flow refuses it.

The names a page has: `params` (of the address), `state` (values of the page), `user` (the member), `lang`, `path`, the data sources by their names, `item` inside a List. A flow has `input`, `steps`, `vars`, `user`, `env`.

## Languages

The designer, the blocks, the flow steps and what visitors see (errors of fields, answers of forms, the account forms) are in English and Chinese. In the code each text has a key and its English; a language is a file of the keys and their texts, and a key that it lacks shows the English:

```ts
T('pages.deleteId', 'Delete {id}?', { id })                 // the designer
cmsText('site.noSuchPage', 'There is no such page.', lang)  // what visitors see
label: L('blocks.gap', 'Gap')                              // a label of a block or a flow step
```

Another language: copy `src/i18n/zh-site.ts` (what visitors see) and `src/i18n/zh-designer.ts` (the designer) of lupine.cms, translate the texts (the English of each key is beside it), and add them:

```ts
import { addCmsTexts } from 'lupine.cms';
addCmsTexts('ja', jaSite);       // in the app (and in the admin page)
addCmsTexts('ja', jaDesigner);   // in the admin page and the canvas
addCmsAdmin({ lang: 'ja' });     // the designer in Japanese
```

## An exported site

The pages of [Export as a static site](static) are in a folder of their host. The app follows the address with that folder:

```tsx
import { router } from 'lupine.native.components';
import { cmsStaticBase } from 'lupine.cms';

// '' on a site with its server; '/my-project' in the files of an export
export const followAddress = () => router.followUrl({ base: cmsStaticBase() || '' });
```

The CMS Starter has it in `app/src/index.web.tsx`.
