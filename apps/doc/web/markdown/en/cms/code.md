---
title: For developers
---

# For developers

The designer covers what editors do. Code adds what a site needs beyond it: blocks of its own, functions for buttons, data for pages, steps for flows, hooks on records. They appear in the designer next to the built-in ones.

## Who writes code

The admins of a site (the `ADMIN_USER` of `.env`, members with an admin role) make pages, data, menus and flows with what the CMS has. Code, what runs in the visitors' browsers or on the server, is the devadmin's:

| | |
| --- | --- |
| Code modules (html with its scripts: an ad, a map, a widget) | an admin adds the block **Code module** to a page, chooses a module and fills in its parameters; the html is only devadmin's ([below](#code-modules)) |
| Code in the head of the site | Site › Settings |
| `.html` files at the root | `.txt`, `.xml` and `.json` files are served so that they never run a script |
| Steps written in the admin | **Steps** in the admin menu |
| An import (a site file, a package) | by anyone else it keeps the code that is there |

These rules are a precaution, not a wall: devadmin changes the code of the server anyway, and an admin can still change everything the site shows. Make admins of people you trust with the site.

## The parts

| Import | Where | |
| --- | --- | --- |
| `lupine.cms` | the site, the apps | `CmsApp` (every path is a page), `CmsView` (one page inside your own screens), `setCmsServer`, `setCmsPack`, `defineBlock`, `defineFunction`, `cmsStaticBase` |
| `lupine.cms/api` | the server | `CmsApi` (the routes under `/api/cms`), `cmsRootRoutes` (those at the root of the site), `definePlugin`, `defineData`, `defineAction`, `onRecord` |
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

// the root router of the app, before /api and the static files: the routes of the plugins, the text files at the root
// (app-ads.txt …), /sitemap.xml, /rss.xml, /robots.txt
import { cmsRootRoutes } from 'lupine.cms/api';
cmsRootRoutes(rootRouter);
rootRouter.use('/api', api.getRouter());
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

## The pages in the app

A native app can have the pages in it, in a pack. It shows a page at once and asks the server only for what the server has: the data of the page, the fields of its forms, menus of records, in one request (`POST /api/cms/page-data`, with the visitor's rights). A page that needs none of that comes without a request. Pages for some people (with access) and pages newer than the app still come from the server.

```tsx
import { CmsApp, setCmsPack, setCmsServer } from 'lupine.cms';
import pages from './pages.lcp';

if (Platform.OS !== 'web') {
  setCmsServer('https://shop.example.com');
  setCmsPack(pages);
}
```

```jsonc
// package.json of the app: which pages, from which site
"lupineCms": { "pack": { "name": "shop", "site": "https://shop.example.com", "out": "src/pages.lcp", "include": ["/", "/p/*"], "exclude": ["/promo/*"], "langs": ["en"] } }
```

```bash
# what is published on the site, into the file the app imports (before the app is built)
npx lupine-cms app-pack build --app=apps/shop/app --env=.env
npx lupine-cms app-pack info apps/shop/app/src/pages.lcp
```

- In it: the pages everybody may see (or those of `include`, without those of `exclude`), and what they show: frames, global blocks, cards, menus and the blocks those open, the copies in the languages of `langs`, the pages 404 and 403. Never data.
- The pictures those pages show (files of the media, `/api/cms/media/…`) go in too: up to 1 MB each and 10 MB in all, the smaller first. The app writes them to its cache once for each version of the pack, and an Image shows the file, even offline. A picture of a record (data) still comes from the site. `"media": false` leaves them out.
- The key of the site, as deploys of lupine-build have it: a token of its Access tokens page, or `<DEV_ADMIN_USER>:<password>`. `RELEASE_TOKEN` in the `--env` file (a `.env` that git ignores) or in the environment, or `--token-file=<file>`; never on the command line. It goes only over https:// (or to this computer). Each build is one version higher.
- The file is compressed and not plain to whoever opens the app. Without a key anybody with lupine.cms can read it; who gets which data is decided on the server anyway, by the rules of the collections.
- With `CMS_PACK_KEY` (a long random text) in the `.env` of the site, the pack is encrypted (ChaCha20): only that key reads it. The site checks released packs with it and takes none made without it. The app gets it from the env file of its build: `"lupineNative": { "env": ["CMS_PACK_KEY"] }` in its package.json (`setCmsPack` uses it). It is in the app, so it keeps the pages from whoever copies the file, not from whoever takes the app apart.
- Without `CMS_PACK_KEY` (or empty) the packs are not encrypted. An app reads only packs made with the key it was built with: built without one, only packs without one. So keep the key once packs are released: after a change, the apps already installed can't read the new packs (they tell the visitor to update the app, below).
- The web never uses it: the server renders its pages.

- What a page needs of the server (its data sources and forms) is kept on the site by an id when the pack is made; the app sends only the id. So a visitor can't have the server work out expressions of their own, and the pages of older apps go on working. When a page can't go on (its form doesn't give a value that the flow or the collection needs by now, or the site doesn't know the page), the app says "This page has a new version" and loads it: a newer pack, or the page from the server. A page with blocks that the app doesn't have asks for a newer app.

### A newer pack without a new app

```bash
# released on the site: apps with an older pack download it
npx lupine-cms app-pack release --app=apps/shop/app --to=https://shop.example.com --env=.env
# the latest one released, into the app (before a build for the stores)
npx lupine-cms app-pack pull --app=apps/shop/app --from=https://shop.example.com
# the versions on the site; the pages of 3 again as a new version, 4 withdrawn
npx lupine-cms app-pack list --app=apps/shop/app --env=.env
npx lupine-cms app-pack rollback --app=apps/shop/app --to-version=3 --withdraw=4 --env=.env
```

`release` also takes `--note="…"` (what changed, for the editors), `--must` (apps load it at once) and `--preview` (only for testers, see below).

- The app asks 5 seconds after its first page is shown, and again when it comes back to the front an hour or more after the last time (`GET /api/cms/app/update`). It downloads the pack in parts of 256 KB: an interrupted download goes on from where it stopped, after a restart too. Then it checks the pack: the SHA-256 the site gave, every entry, the name of the app and the version. Last, a sheet from the bottom asks the visitor: load it now, or at the next start.
- A pack that is whole (its SHA-256 is right) but that the app can't read (made with another `CMS_PACK_KEY`, without the app's key or with one it doesn't have, or by a newer lupine.cms): the app tells the visitor that the content on the server has been upgraded and the app needs an update (once a run). The file is kept: it is not downloaded again, and an app built since with that key uses it.
- `setCmsPack(pages, { update: 'next-launch' })`: never asked, used at the next start. `update: false`: no updates. The default is `'ask'`.
- A new pack is on trial. If the app starts twice with it and its pages are never shown for 10 seconds, the pack before comes back, and that version is never taken again.
- Mini programs update through their platform. The web never needs a pack.

### Site › App packs

After pages are changed and published, a new pack is made in the designer, without the command line:

- **Make and release**: first what goes in (pages, pictures, languages, the key) and the pages changed since the latest pack, then a note, "at once" and release or preview. The pack is made on the server with the settings of the app (`lupine-cms app-pack build` sends those of the app's package.json; **Settings** changes them, **+ App** adds an app before its first pack).
- **The versions**: when each was made and released, by whom and how (here, command line, file, rollback), its note, the devices that use it, those that can't read it (built with another key) and its downloads in the last 30 days, with a chart of the downloads by day. **Details** shows its pages, what changed against the version before, and a download of the file.
- **Roll back**: apps only take newer versions, so the pages of the old version are released again as a new one; the versions that went wrong can be withdrawn at the same time.
- **Withdraw** (apps that don't have it yet get the one before), **delete** (the file goes, the record stays), the **oldest version allowed** (older apps load the latest at once).
- **The files kept**: those of the newest 10 releases (Settings changes the number); previews and deleted versions don't count. The versions devices still use are kept too. Older ones can't be rolled back to.
- **Another key**: when `CMS_PACK_KEY` is not the one of the latest pack, the designer says so and asks first (apps built with the old key can't read the new packs and ask their visitors to update the app).

**Previews.** A pack released as a preview goes only to apps with the preview code (6 to 20 letters and digits, Settings › Preview code). Put the block **Preview of the content** (`PackPreview`) on a settings page of the app: a switch and the code. With the right code the app asks for previews too and offers the newest at once. When the switch is off, the code is wrong or changed, or the preview is withdrawn, the app goes back to the release. **Make it the release** turns a preview into the release (the same file: apps that have it keep it). The file of a preview needs the code too. Wrong codes are counted: 10 an hour for a device and for an address, 100 for the app. In code: `setPackPreview(code)` and `packPreview()` (`lupine.cms`).

**Who may change packs.** Everybody who may edit the site sees App packs. Making, releasing, rolling back, withdrawing, deleting and the settings are for `devadmin`, and for the editors devadmin allows. The users come from the app (its hooks), so there is no list of users here: the site remembers the editors who open App packs, and devadmin ticks them in **Who may release…**. Each change goes into the audit log (`cms.app-pack.*`). The command line uses the key of the site (`RELEASE_TOKEN`).

## Code modules

Code that a page needs from outside (an ad, a map, the widget of another site) is a **code module**: devadmin writes its html and says which parameters it takes (Site › **Code modules**); whoever makes pages adds the block **Code module**, chooses one and fills them in. Nobody else writes html, and no value becomes code.

```html
<!-- parameters: slot (plain, needed, [0-9]{6,12}), title (text), link (link) -->
<h3><a href="{{ link }}">{{ title }}</a></h3>
<ins class="ads" data-slot="{{ slot }}"></ins>
<script>
  const { props, set } = lupineModule();   // the values, for scripts
  showAd(document.currentScript.previousElementSibling, props.slot);
</script>
```

- `{{ name }}` stands in a text or in an attribute in quotes. The value is escaped; in `href` or `src` it must be an address (`https://…`, `/path`, `mailto:`, `tel:`), and further on in an address it is one part of it.
- In a script, a style, an event attribute (`onclick`), a comment, an attribute without quotes or the attributes of `<script>`, there is no `{{ }}`: such a module is not saved, and not shown either. A script asks for its values: `lupineModule().props` (before anything asynchronous).
- Each value is checked against its parameter when the page is shown, also one that comes from data (`{{ product.sku }}`): the kind, the pattern, the length. A wrong one is replaced by the default; without a needed one the module shows nothing.
- **Versions.** Each save is a new version, and a version never changes. A page keeps the one it was made with; the block offers the newest. When a version goes wrong, devadmin lets another one stand in for it, or switches it off, for all pages at once.
- In a form, a module can give a value (a captcha, a signature): the page chooses the field, the script calls `set(value)`. The server checks it like any value.
- The apps show no html: what they show instead goes into **In the apps instead** of the block.

Checks of a form, fields that follow others and totals need no module: see [Forms](data#forms).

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
// data that a page may take (a data source "Function"). Anybody may call it, with any args (not only those a page
// gives): check ctx.user for what is not public, and the args. ctx: req, lang, params, user (null: not signed in),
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

## Plugins

What one site needs that pages and flows can't do, written once and added in one go: `definePlugin` brings data, flow steps, hooks, the collections it writes to and routes of its own. What many sites need belongs in lupine.cms; what only yours needs stays in your app, as a plugin.

```ts
import { definePlugin } from 'lupine.cms/api';

export const gameHub = definePlugin({
  name: 'game-hub',
  version: '1.0.0',
  description: 'Shared results of the games',
  // made at the first use when there is none of that name (one that is there stays as it is)
  collections: [{ name: 'game_sharing', titleField: 'title', fields: [{ name: 'title', type: 'text' }] }],
  // once, before the first use: tables of its own
  setup: async () => createTables(),
  data: { 'game.sharing': async (args, ctx) => sharingOf(String(ctx.params.id)) },
  actions: [{ type: 'game.token', label: 'New token', group: 'other', mode: 'save', options: [], run: () => newToken() }],
  records: { game: { before: (e) => void (e.data.slug ||= slugOf(e.data.name)) } },
  // at the root of the site (cmsRootRoutes): an API that the apps already call
  routes: (r) => {
    // the games send it from their own sites (each call is signed)
    r.post('/api/sharing/publish', { crossSite: true }, publish);
    r.get('/api/sharing/:id', readOne);
  },
});
```

Import the file in the server before the routes are made. Its routes come before the app's `/api`, so a plugin may answer an address under `/api` that older apps call; a route that returns `false` lets the next one answer. A POST from a page of another site is refused, unless the route says `{ crossSite: true }` and checks the call itself. Each route waits until the plugin is ready (its collections and `setup`). **Site settings** lists the plugins and what they bring.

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

An expression never runs code: only these names, operators and functions, no JavaScript. `map`, `filter`, `find`, `sumOf` and `countOf` take an expression for each item, as a text in quotes: `sumOf(cart, 'price * qty')`. Data is never an expression: a `{{ }}` that a member writes into a record is shown as it is, and in a filter only the operators written in the page or the step count. An expression takes at most 200,000 steps (a list of 5,000 rows is fine), all those of a page's data 1,000,000; over it the value is empty and the server's log names the expression.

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
