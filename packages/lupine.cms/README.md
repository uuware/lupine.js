# lupine.cms

A CMS for lupine.js. Pages are JSON documents made in a visual designer (blocks, styles per screen width, actions), and lupine native renders them: on the web (rendered by the server first, then live in the browser), and in the apps for iOS, Android, macOS, Windows and mini programs. Your own blocks, functions, data and flow actions are written in code and appear in the designer next to the built-in ones.

- **Pages**: drafts and published versions, revisions (compare, roll back), scheduled publishing, languages (`/en/...`), frames (header and footer around pages) and global blocks, a media library.
- **Data**: collections (fields, access rules per role, an API of their own), lists and detail pages, forms with checks, generated pages for a collection (list, detail, new, edit), CSV export and import.
- **Flows**: steps run when a form is sent, when a record is written, on a schedule, or from a webhook. Checks, records, mail, other servers, conditions, loops and switches; a test run and a log of runs.
- **Export / import**: a site (pages, collections with their records, flows, media) as one JSON file. A new installation can start from one.

The template `cms-starter` of create-lupine is a site made with it: `npm create lupine`, then choose it.

## The parts

| Import | Where | |
| --- | --- | --- |
| `lupine.cms` | the site, the apps | `CmsApp` (every path is a page), `CmsView` (one page inside your own screens), `setCmsServer`, `defineBlock`, `defineFunction` |
| `lupine.cms/api` | the server | `CmsApi` (the routes under `/api/cms`), `defineData`, `defineAction`, `onRecord`, the store, collections and flows |
| `lupine.cms/designer` | the admin | `addCmsAdmin()` (Site in the menu of the lupine.api admin), `cmsDesignPage()` (the designer) |
| `lupine.cms/canvas` | a page of the site | `startCanvas()`: the page being edited, as visitors see it |
| `lupine.cms/templates` | the server | `starterBundle()` (sample pages, articles, a contact form), `sampleDocs()`, page templates |

## Set up

The server (`api/`):

```ts
import { CmsApi } from 'lupine.cms/api';
import { starterBundle } from 'lupine.cms/templates';

// languages: the default first; seedBundle: what a new site (an empty database) starts with
router.use('/cms', new CmsApi({ langs: ['en', 'zh'], seedBundle: starterBundle }).getRouter());
```

The site and the app (the same component; a native app needs the address of the server):

```tsx
import { CmsApp, setCmsServer } from 'lupine.cms';

if (Platform.OS !== 'web') setCmsServer('https://example.com');
export const App = () => <CmsApp />;
```

The admin (`web/src/admin`), and the canvas at `/cms-canvas`:

```tsx
import { addCmsAdmin, cmsDesignPage } from 'lupine.cms/designer';

addCmsAdmin();
pageRouter.use('/admin/cms', cmsDesignPage());
```

```tsx
import { startCanvas } from 'lupine.cms/canvas';

startCanvas();
```

## Code next to the designer

```tsx
// a block (import it in the app and in the canvas)
defineBlock({
  type: 'Price',
  label: { en: 'Price', fr: 'Prix' }, // or one text, or L('shop.price', 'Price') with its key (see Languages)
  category: 'app',
  fields: [{ name: 'cents', type: 'number', label: 'Cents' }],
  render: (b) => <Text testID={b.testID} style={b.style}>{() => `$${(Number(b.get('cents')) / 100).toFixed(2)}`}</Text>,
});

// a function that a button may call (action "call")
defineFunction('cart.add', (args, ctx) => cart.add(String(args.id)));
```

```ts
// data that a page may take (a data source "call"); ctx: req, lang, params, user (null: not signed in),
// editor (an editor in the designer: show them what the page shows to the people it is for)
defineData('news.latest', async (args, ctx) => latestNews(5));
defineData('shop.stats', async (args, ctx) => (ctx.editor || ctx.user?.roles?.includes('staff') ? statsOfToday() : null));

// a step that flows may use
defineAction({ type: 'sms.send', label: 'Send an SMS', group: 'message', mode: 'save', options: [{ name: 'to', type: 'text', label: 'To' }], run: (o) => sms(o.to) });

// before and after a record of a collection is written (by a form, the designer or the API)
onRecord('order', { before: (e) => { e.data.total = totalOf(e.data); } });
```

## Languages

The designer, the blocks, the flow steps and what visitors see (errors of fields, answers of forms, the account forms) are in English and Chinese. In the code each text has a key and its English; a language is a file of the keys and their texts, and a key that it lacks shows the English:

```ts
T('pages.deleteId', 'Delete {id}?', { id })                 // the designer
cmsText('site.noSuchPage', 'There is no such page.', lang)  // what visitors see
label: L('blocks.gap', 'Gap')                              // a label of a block or a flow step
```

Another language: copy `src/i18n/zh-site.ts` (what visitors see) and `src/i18n/zh-designer.ts` (the designer), translate the texts (the English of each key is beside it), and add them:

```ts
import { addCmsTexts } from 'lupine.cms';
addCmsTexts('ja', jaSite);                                  // in the app (and in the admin page)
addCmsTexts('ja', jaDesigner);                              // in the admin page and the canvas
addCmsAdmin({ lang: 'ja' });                                // the designer in Japanese
```

The texts of a site (pages, collections) are its own, in the languages of the site.

## Expressions and flow steps

Bound values, conditions and the values of flow steps are expressions (`{{ }}` inside a text): names (`item.title`, `input.email`, `steps.save.id`), `+ - * / %`, comparisons, `&& || ! ??`, `a ? b : c`, lists `[1, 2]`, and these functions only:

| | |
| --- | --- |
| text | `len upper lower trim concat join split slice replace contains startsWith endsWith string` |
| numbers | `number round floor ceil abs min max sum fixed money` |
| days | `date(v, 'YYYY/MM/DD HH:mm')`, `now()`, `today()`, `addDays(day, n)`, `days(a, b)`, `monthStart(day)`, `monthEnd(day)` (a day: `2026-12-15`; a month: `2026-12`) |
| lists | `first last pluck where without append unique keys range` — no value twice: `len(unique(input.rows, 'code')) == len(input.rows)` |
| other | `if default empty boolean code(n)` (a random code) |

The steps of a flow: checks (required, email, length, a number between, the same, a format, not taken, a condition), records (create, change, save — change it or create it, delete, get, list, count), logic (if, for each, switch, set a variable, answer, refuse, stop, run another flow), send a mail, the next number, a request to another server. A value worked out (a total, a date a week on) is an expression in the step that uses it, or a "set a variable" step.

The template in the documentation: [CMS Starter](https://uuware.github.io/lupine.js/en/guide/templates#cms-starter).
