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
| `lupine.cms` | the site, the apps | `CmsApp` (every path is a page), `CmsView` (one page inside your own screens), `setCmsServer`, `setCmsPack`, `defineBlock`, `defineFunction` |
| `lupine.cms/api` | the server | `CmsApi` (the routes under `/api/cms`), `cmsRootRoutes`, `definePlugin`, `defineData`, `defineAction`, `onRecord`, the store, collections and flows |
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

The admin menu "Manage" (pages of the site that are in the admin menu) is loaded before the admin is drawn: in the check of the login,

```tsx
import { loadCmsAdminMenu } from 'lupine.cms/designer';

// after the login is known (devadmin, or the app's admin)
await loadCmsAdminMenu();
```

## No-code

What a site needs is made in the admin, not in code:

- **Pages of a collection**: Data › Make pages… makes its pages (a list and a detail page for visitors, a page to manage it in the admin) and the flows that save, publish and delete its records (`admin/module/make`, which can also make the collection: title, status, date, image, summary, body).
- **The admin menu**: page settings › In the admin menu puts any page (a text, an icon, an order) under Manage in the admin. Such a page is for admins unless its access says otherwise; its forms and buttons run flows.
- **Admins**: with members on, a member with the role `admin` (given in Members) signs in at `/admin` with their email and password and manages the site, like the `ADMIN_USER` of `.env` (`new CmsApi({ memberAdmins: ['admin', 'editor'] })` for other roles, `false` for none). The tools of the server, steps and reset stay for the devadmin.
- **Mail and a forgotten password**: the site sends mail by `CMS_MAIL` of the `.env` (`CMS_MAIL:<app>` for one app of a server): `smtps://user:password@smtp.example.com:465`, `smtp://…:587` (STARTTLS), or `outbox` (no mail: each one is a file in the app's data folder, `cms-outbox`, for development); `CMS_MAIL_FROM="Shop <noreply@example.com>"`. An app may give its own (`new CmsApi({ mail: async (m) => … })`). With it, a Form of the account `forgot` (an email) sends a code (6 digits, 15 minutes, 5 tries; 3 codes an email in 15 minutes) and one of `reset` (email, code, a new password) sets the password, ends every sign-in and signs in. The answer to `forgot` is the same with or without an account; its `record.email` takes the success to the page of the code (`/reset?email={{record.email}}`, and `values: { email: params.email }` there). `GET /api/cms/member/me` says `reset: true` when the site sends mail. The step `mail.send` uses the same mail.
- **Frames and global blocks**: in the designer, the ▾ next to Save › Save as a frame / Save as a global block copies what is there (also what is not saved yet) as one and opens it; a block's menu (right click) › Save as a global block makes it one and puts it in its place. Other pages use them from the blocks (Global blocks) and the page settings (Frame).
- **Steps written in the admin** (devadmin): Steps lists every step of the flows (built in, of the app, written here). A new one has a type (`text.slug`), options, and the body of an async function `(opts, cms)` that returns the step's value. `cms` is one object: the run (`input`, `user`, `steps`, `vars`, `env`, `mode`, `invalid`, `respond`, `stop`, `fail`, `runFlow`), the data (`records.list / get / create / update / delete / count`, `step(type, opts)`), the server (`db`, `config.web / api`, `store` (kept), `temp` (an hour), `app`, `mail`, `fetch`, `crypto`, `log`) and `lupine` (`apiCache`, `apiStorage`, `appCache`); `ctx` and `lib`, the names of earlier versions, are the same object. The app's own actions get it with `cmsOf(ctx, step)`. Saved, a step is in Flows at once (on every process of the server), and a test runs it. It runs on the server with its rights, so only the devadmin writes it; an export takes the steps that its flows use, and only the devadmin imports them.
- **Menus**: Menus in the admin keeps the menus of the site (a menu is a document of kind `menu`: drafts, publishing, revisions, language copies like pages). Items go to a page (with the values of its address, picked from records), an address, records of a collection, nothing, or sign out; they have an icon, a description, a badge, who sees them (guests, members, roles) and a panel (a global block: a big menu). The server works out each menu for the visitor (texts in the language, what they may open, the current item and those above it); the blocks Menu, Side menu, Footer menu, Button with a menu, Breadcrumb and Language switch show them. `GET /api/cms/menu?id=main&path=/docs/2&lang=en`.
- **The table of a collection**: Save keeps the definition (what doesn't change the table takes effect at once), Apply to the table makes the table follow (what loses data: the name typed, the table backed up first); the site and the API use the applied definition. The fields show where the table differs (red) and what only the table has (gray, restorable); a field that was saved can be renamed (its column too, the values stay). The Table tab ("Table (n changes)" when the table differs) shows the differences with their SQL and Apply to the table above the danger zone: the records as CSV (download, upload), a rebuild by the saved definition and the backups (restore, delete). Routes: `admin/collection/save` with `draft: true`, `admin/collection/apply`, `admin/collection/discard`, `admin/collection/compare`.
- **Back to the template**: Export / Import › danger zone deletes the pages, collections with their records, flows, steps, media and the settings of the site, and imports the template of a new site (`seedBundle`). Members stay. Asked twice; export first.

## Counts, carts and codes without code

What apps usually write code for is a setting of a data source, a field, a block or a step:

- **Counts and sums** (a data source `aggregate`, the step `record.aggregate`): `{ "from": "aggregate", "collection": "order", "filter": { "status": "paid" }, "group": ["created_at:day"], "measures": { "orders": "count", "sales": "sum:total" }, "sort": ["-sales"] }`. Without groups it gives one object (`{ orders: 3, sales: 42 }`), with groups a list. A time groups by `hour`, `day`, `week`, `month` or `year` (in the site's time zone); measures are `count`, `sum:f`, `avg:f`, `min:f`, `max:f`, `distinct:f`. The rules of the collection apply (those of `list`).
- **A field worked out from other records** (`rollup`): `{ "name": "chapters", "type": "int", "rollup": { "from": "chapter", "ref": "book", "op": "count" } }` — kept right when the chapters are added, changed or deleted (`sum`, `avg`, `min`, `max` of a field, with a `filter`; `first` and `last` by a field: `{ "op": "last", "field": "title", "by": "n" }`, the latest chapter). Written as `chapter.book count` or `chapter.book last title by n` in the designer.
- **A field worked out from its record** (`compute`): `"compute": "wordCount(body)"`, `"compute": "slug || slug(title) || 'book-' + code(6)"` (an address from the title unless one is given) — on every save.
- **Pictures and files from visitors** (an `image` or `file` field): a `FormField` of such a field lets them choose one; it is sent at once (`POST /api/cms/upload?c=<collection>&f=<field>`, a form post with `file`) and the record keeps its address (`/api/cms/media/2026-12/report-x7k2pq.pdf`). The field says what it takes: `"accept": ".pdf,.docx"` (within pictures, PDF, office files, zip, txt/csv/md, mp3/m4a/wav, mp4; never svg) and `"maxSize": 2` (MB, at most 4.8). Whoever may write that field by the rules of the collection, or may run a form flow into it, may upload; the server checks what the file starts with (a page called .txt is refused). A Button with the action `open` and `{{ item.attachment }}` opens it (in an app, on the site's server).
- **Adding to a number** without reading it: `{ "points": { "_inc": 5 } }` in a step or an update (also with a negative number).
- **A record by a code in the address** (`key`): the collection says which field is the code and what whoever has it gets (Data › the collection › Read by a code: `"byKey": { "field": "token", "fields": ["n", "status", "total"] }`); a page asks with `{ "from": "collection", "collection": "order", "key": { "value": "{{params.code}}" }, "notFound": true }` (and `fields` for some of those only) — a ticket, an order to follow, a table's QR code: whoever has the code (unique, at least 4 characters, `code(16)` of a flow) sees those fields, without an account.
- **Search** (`search: { "q": "{{query.q}}", "fields": ["title", "author"] }`) and **the one before and after** (`neighbors: { "by": "n", "within": "book" }`: `prev` and `next` of a chapter, with their titles).
- **A data source only when** (`when: "{{ params.q }}"`: else null, never a 404), **views counted** (`count: true` on a source of one record: its fields with `"views": true` add one, once a visitor in 10 minutes, written every half minute, not a change of the record).
- **A field for some only** (`read` on a field, rules like those of the collection): `{ "name": "body", "read": [{ "roles": ["login"] }, { "roles": ["public"], "filter": { "book": { "_in": { "from": "book", "field": "id", "filter": { "access": "public" } } } } }] }` — the text of a chapter for members, and for everybody when its book is free. The others get `null` for it and may not filter or sort by it. A page asks with the visitor's rights, always: what it gets is what the rules give.
- **Long texts**: the step `text.sections` cuts a whole book at its titles (第一章, Chapter 1, or a pattern) into `{ title, vol, body, words }` for a loop to write; `lines(text)` gives its paragraphs for a List; `wordCount`, `slug`, `cjk` (see the functions).
- **Flows on a change**: a record trigger has `when` (`input.status == 'done' && trigger.old.status != 'done'`: only when it becomes done); `trigger.old` is the record before. A loop step's `collect` gives the list of a value per item (`{{ { id: item.id, sum: item.qty * item.price } }}`).
- **What stays on the device**: `local.x` is kept on the device for every page (a cart, a size picked, a setting); the action `set` with the name `local.size`, the action `list` changes a list (`local.cart`): `add` (the same item, by `key`, adds up its `sum` field; 0 or less takes it out), `toggle`, `update`, `remove`, `clear`, with `max` items. The page reads `local.cart` like any value.
- **Blocks**: `Choice` (chips, segments, a number with − and +, a switch) keeps what is picked in `state.x` or `local.x`, its options a list, `{ value, label }` or records; `QrCode` draws an address or a text (`{{ site.url }}/t/{{ item.token }}`: `site.url` is the address the visitor came by); `Image` without a picture draws a text on a color of its own (`placeholder`: the title of a book); a `List` may name its item (`as: "product"`: a list inside it still sees `product.name`).
- **One for each item**: the name of `set` and `list` and the anchor (test id) of a block may hold `{{ }}` (`open_{{product.id}}`, `add-{{product.id}}`). `shown` is the id of the page shown on top (a frame that every page has: `when: len(local.cart) > 0 && shown != 'cart'`).
- **When a page opens, keys**: the Page block's `open` event (a bookmark moved, in the app); an action with `if` runs only when it is true (`"if": "{{ user }}"`); the block `Shortcut` runs its `press` for a key (`ArrowRight`), on the web and the desktop, while its page is on top.
- **Cards and how a list places them**: a card is a document of kind `card` (Site › Pages › Cards): a box of blocks for one item (`item.title`, `item.image` …), with props it lets a list change (exposed, like a global block) and a collection whose first record it shows in the designer. A `List` shows each item as its `card` (else the blocks of Each item), with `cardProps`, on a swatch (`cardSwatch`) with corners (`cardRadius`) and space inside (`cardPadding`), placed by its `layout`: `grid`, `wide`, `list` (lines between), `rank` (1, 2, 3 in the colors of medals), `scroll` (a row that scrolls), `scroll2`, `scroll3` (lists of three side by side), `feature` (big ones), `bento` (one big, then smaller), `columns`, `icons`, `iconGrid` (five a row, pages of ten that slide, a bar under them), `chips`. The card and the layout may come from the data (`{{ group.card }}`, `{{ group.layout }}`): a collection with a `card` field and a `swatch` field lets admins choose them for each group of a home page. The template has 29 cards to start from (`STARTER_CARDS`, `cardDocs()` in `lupine.cms/templates`: tile, poster, overlay, line, product, lesson, stat, quote, profile, news, ranking line, banner, color, event, plan, music, video, place, big number, circle (a picture in a colored ring), color tile, continue (progress) …); on their covers NEW for a date of the last 7 days, the views and likes on dark glass, the tag on light glass, readable on any picture and in both themes; their pictures shimmer until they have come (Image `shimmer`). A Box, Row or Column that does something when pressed gets a little smaller under the finger.
- **Swatches and palettes**: a style `swatch` (Style › Background) is a background of the site, a color or a gradient in light and in dark, with the text on it: the texts inside take its color, and `$text`, `$textSecondary`, `$textTertiary`, `$separator` and `$border` inside it are those on it, so a card reads well on any of them. There are 26 built in (those of the theme, `sunset`, `ocean`, `aurora`, `night`, `neon` …); Site settings › Swatches adds or changes them (`{ "brand": { "light": "linear-gradient(135deg, #f97316, #db2777)", "dark": "#7c2d12", "text": "#fff" } }`), A swatch for each theme: `mint/night` is mint in the light theme and night in the dark one (the designer's second row of chips). Palettes are other sets of colors and swatches: the site shows `palette`, or the one the device chose (`set local.palette`: a switch of the theme for visitors). The block `Deco` draws a line in a swatch's colors (solid, gradient, fading, glowing, neon, a laser that runs, moving stripes, dots …).
- **Live styles**: a style value may be `{{ }}` (`"opacity": "{{ local.cart ? 1 : 0.4 }}"`), worked out again when what it reads changes.

## Teams, live data, comments and notices

- **Teams** (rules by other records): a filter of a rule may say `_in` a subquery: `{ "team": { "_in": { "from": "team_member", "field": "team", "filter": { "member": "$USER" } } } }` — the records of the teams the member is in (a project, a task, a board of a team). Only rules may hold a subquery (not the filters of visitors); it may filter by another subquery. A record written by such a rule must still fit it after the write (a task can't be moved to a team they are not in). `_neq` and `_nin` also take the records without a value.
- **Live data**: a data source with `live: true` (Data › Live) loads the page again when its collection changes on the server — what others do shows without a reload (a board, a chat, the orders of a kitchen). A flow's answer follows the collections it reads with `live: ['orders']` (the numbers on the screen by the counter). A record read by its secret (`key`: an order by its code) follows that record, also for a guest who may not list the collection: the page gets a name of the record signed by the server (collections with a unique field). The client asks `GET /api/cms/live?names=task,comment:task&since=…` (one request for the page, held up to 25 s); an app's code may follow a name with `watchLive(name, changed)`, and the server tell one with `touch(name)`.
- **Notices**: a flow step `notify` (`to`: `{{ record.assignee }}`, ids `m12`, or records; `title`, `body`, `link`, `mail`) leaves a notice for each member, and a mail when asked and the site sends mail. The block `NoticeBell` shows how many are not read (it follows the server), `NoticeList` lists them (pressed: read, and to its link; All read). An app's code: `notify({ to, title, body, link })`. Routes `GET /api/cms/notices`, `POST /api/cms/notices/read` (`ids`, or all).
- **Comments**: a collection with `comments` (Data › the collection › Comments: who may write, a rating of 1–5 stars, moderation, the moderators, the fields with members to tell, where a notice goes) has comments on its records: the block `Comments` (`collection`, `record`: `{{ record.id }}`) lists them with one level of replies, the average rating, @Name mentions (a notice to them), the writer's delete and the moderator's hide and show. Ten in a minute for a member, 4000 characters. Whoever may `get` the record may read them. Routes `GET /api/cms/comments?c=&id=`, `POST /api/cms/comment` (`c`, `id`, `body`, `rating`, `parent`), `comment/edit`, `comment/delete`, `comment/status`.
- **Board and calendar**: the block `Board` shows records (`items`: `{{ tasks }}`) in a column for each option of a select field (`field`: `status`; or its own `columns`), in the order of a number field (`order`); a card held and dragged to another place is saved (when the update rule lets them change those fields), each card is a card of the slot (`item`) or the title, `link` (`/tasks/{id}`) where a card goes, `add` (`/tasks/new?status={column}`) the + of a column, `locked` the columns whose cards stay. The block `Calendar` shows records on their days (`start`, `end`: date or datetime fields; `colorField`, `placeField`) in month, week, day and list views; with a `collection` an event dragged to another time is saved; `link` and `add` (`/events/new?start={date}`).

## Bookings, charts, own data and forms without a connection

- **Times to book**: a data source `{ from: 'slots' }` (Data › + Times to book) gives the times of a day that may be booked: the hours of work (`hours`: `09:00-12:00, 13:00-18:00`, or a field of the staff with `{ "mon": "09:00-18:00", "sat": "10:00-14:00", "2026-12-25": "" }`), cut into starts every `step` minutes, each `duration` minutes long (`{{ service.duration }}`), without those that meet the records of a collection whose times may not overlap (`taken: { "collection": "booking", "filter": { "staff": "{{params.staff}}" } }`: its `noOverlap` start and end, without those that don't count; the filter only by its fields of the same; only their times are read) and those sooner than `lead` minutes: `{ day, items: [{ start, end, time, free }], free }` in the server's time. `all: true` lists the booked ones too (`free: false`).
- **No double booking**: a collection with `noOverlap` (Data › the collection › Times may not overlap: `{ start, end, same: ['staff'], unless: { status: 'cancelled' } }`) refuses a new or changed record whose time meets another of the same staff (the field `start` says "This time is taken already"); the check and the write go one at a time, so two visitors who book the same time at once get it once. Dates count both days, times end where the next may start.
- **Times in expressions**: `addMinutes(input.start, service.duration)` (when it ends), `minutes(now(), record.start)` (how long until it starts: a flow's check that a booking is cancelled 2 hours before at least: `minutes(now(), record.start) >= 120`).
- **Schedule**: the block `Schedule` shows one day as a timetable, a column for each resource (`resources`: `{{ staff }}`, `resourceField`: `staff`), the records (`items`: the bookings of the day) at their times, side by side when they meet; ‹ › go to the day before and after (`?day=`), a press on a record goes to `link` (`/bookings/{id}`), on a free time to `add` (`/book?staff={resource}&start={start}`).
- **Chart**: the block `Chart` draws the rows of a data source (counts and sums by month or by category): `kind` column, bar, line, area, pie, donut or a list of bars; `label` (the field that names a row), `values` (`income, spending`: a series each), `names`, `colors`, `prefix` (`¥`), `stacked`. Drawn on the device (the page of the server keeps its place). Rows by two fields (an aggregate by `date:month` and `kind`: `{ date, kind, total }`) become a series for each kind with `series: 'kind'`, `values: 'total'` and `names: 'in: Earned, out: Spent'` (their order too); `colors` may be colors of the site (`$earn, $spend`), a reference's label is its title in the page's language.
- **Forms without a connection**: a Form with `offline` (Also without a connection) keeps a new record on the device when the server can't be reached (`local.outbox`: a page shows `{{ len(local.outbox) }}` waiting, or lists them) and sends it, in order, when there is a connection again: at the start, every 20 seconds while something waits, after anything that reached the server; the pages load again then. What the server refuses then (a value no longer valid) goes to `local.outboxFailed` with its message. The app's code has `outbox()`, `flushOutbox()` and `queueWrite()`.
- **One's own records, and the server writing them**: rules `{ roles: ['login'], filter: { created_by: '$USER' } }` keep a member's records to them. A flow of the server (a schedule) writes a member's record with the option `owner` of `record.create` (`{{item.created_by}}`): it is theirs as if they had made it (the recurring entries of a money book).
- **CSV for members**: the rule `export` of a collection (Data › the collection › Rules › Download) says who may download its records as CSV, which of them (`filter`) and which fields; the action `csv` (`{ collection, filter, name }`) of a button downloads it on a computer and shares it (the share sheet) on a phone; `GET /api/cms/data/csv?c=&filter=`. Records that `list` doesn't allow are never in it.

## Forums, tags and search engines

- **Tags**: a field of type `tags` keeps a list of words (at most 10, each 40 characters; written `js, node` or `#js`, kept in lower case). A filter `{ tags: { _has: 'js' } }` finds the records with a tag; an aggregate grouped by `tags:each` gives a row for each tag (the popular tags). The form shows chips and a field for a new one.
- **Markdown**: a form field of a `markdown` field has a toolbar (bold, italic, code, a link, a list, a quote, a heading, a block of code) and a preview.
- **One for each pair**: `uniqueTogether: [['created_by', 'post']]` of a collection allows one record for each pair (a member's vote on a post, a member in a team); the check and the write go one at a time.
- **How often**: `limit: { max: 5, minutes: 10 }` of a collection: a signed-in member writes at most 5 records in 10 minutes (also through a flow that runs as them); more are refused (`too_many`, 429). Admins and the server's own writes (`record.create` with `owner`) are not counted.
- **Bots**: on the web every Form has a field people don't see (a honeypot); what a bot that fills every field sends is answered ok and not written (records, form flows, sign up, a forgotten password).
- **Search engines**: `/api/cms/sitemap.xml` lists the published pages that anyone may see, in each language (not those of members, the login pages or `sitemap: false`); a page of records (`/q/:id`) with `sitemap: { collection, filter }` lists a page for each record a visitor may see. `/api/cms/rss.xml` is the feed of `site.rss` (`{ collection, filter, link: '/q/{id}', titleField, textField }`: the newest records, Markdown made plain), `/api/cms/robots.txt` points to the sitemap. `cmsRootRoutes(router)` (`lupine.cms/api`) serves them at the root of the site (`/sitemap.xml`), with the routes of the plugins and the files of **Files at the root** (`app-ads.txt` …), before `/api` and the static files. A page's `meta` (title, description, image, `type: 'article'`) also gives the tags of a shared link (`og:*`, `twitter:card`).
- **Lists by the address**: a list filtered by the query of its address (`?tag=`, `?q=`, `?sort=`, `?page=`) may be on any page, the home page too: `/?tag=js` is a page of its own over the home tab, with that query (when the address is opened, rendered by the server, and by back and forward), and the tab stays the home page.

## Invoices: lines, allowed changes, history and printing

- **Lines**: a field of type `lines` keeps rows of values by its `columns` (`[{ name: 'item', type: 'text', required: true }, { name: 'qty', type: 'int', min: 1 }, { name: 'price', type: 'number' }]`; a column is text, int, number, date or select; at most 200 rows, or the field's `max`). The form shows a row of inputs for each line, × and + Add a line; empty rows are left out, a wrong value says its row (`Row 2: qty is not valid`). A computed field adds them up: `compute: "sumOf(lines, 'qty * price')"` (the expression for each row is a text). A List shows them with `{ $bind: 'record.lines' }`.
- **Allowed changes**: `transitions: { '': ['draft'], draft: ['sent', 'void'], sent: ['paid', 'void'] }` of a select field: a new record starts with one of `''`, and a value goes only to those of its list (a value without a list stays: paid). Members, admins and flows are held to it (`bad_transition`, `Can not go from draft to paid`); only the server's own writes are not. A flow `send_invoice` that sets `status: 'sent'` fails on a paid invoice by itself.
- **History**: `history: true` (or `{ fields: ['status', 'total'] }`) of a collection keeps each change of a record (created, the fields that changed with their values before and after, deleted), by whom and when; not secret fields. A page shows it with the data source `{ from: 'history', collection: 'invoice', id: { $bind: 'params.id' } }`: `[{ action, at, by: { name }, changes: [{ label, from, to }], text }]`, the labels and options in the page's language, `text` a line such as `Status: Draft → Sent`; nothing for a visitor who may not get the record.
- **Printing**: the action `print` prints the page in the browser; what has `when: !printing` (the header, the menu, the buttons) is left out while it prints. In an app the page opens in the browser with `?print=1` (`printing` is true there too); who must be signed in signs in there.

## Payments

A flow asks for a payment with the step `payment.create` (**Ask for a payment**): the amount (from the order, never from the page), what it is for, the record it pays (`collection`, `id`), the flow to run when it is paid and the path the payer comes back to. It gives `{ id, url, amount, currency, status }`; the page opens `url` (`flow.run` with `onSuccess: [{ action: 'open', url: '{{result.url}}' }]`).

```json
{ "id": "pay", "type": "payment.create", "opts": { "amount": "{{steps.order.total}}", "title": "Order {{steps.order.code}}",
  "collection": "order", "id": "{{steps.order.id}}", "flow": "order_paid", "back": "/o/{{steps.order.code}}" } }
```

When it is paid, its flow runs once, as the server, with `{ payment, collection, id }` (it marks the order paid, tells the member); failed or cancelled, nothing runs. The payments are kept in `$__cms_payment` (the amount, the status, the provider's id).

The provider is the app's (`definePaymentProvider({ name, start, notify })` in `lupine.cms/api`: `start` gives the provider's address of a payment, `notify` reads its call at `POST /api/cms/pay/notify/<name>` and checks its signature) and `CMS_PAYMENT=<name>` in `.env` makes it the site's. Without it a site in development (`NODE_ENV=development`) has `mock`: a page of the server (`/api/cms/pay/mock?t=…`) with Pay, Fail and Cancel, so that the whole way is tried without an account; in production there are no payments then (the step fails with `no_payment`). A test pays with `site.pay(url, 'paid')`.

## Packages and releases

Each page (frames, global blocks and menus too), collection, flow and step of code is in a **package**, or in the **draft area** (Site › Packages). New things go to the package chosen there; copies (Save as, a copied menu) go to the draft area, so tries and temporary copies are never released. A page in another language (`zh:home`) follows its page.

- **Check**: what the package points to outside itself — a frame, a global block, a menu, a collection of a data source or a form, a flow of a button, a step of code. Something in the draft area, or in a package it doesn't need, stops the export (one click puts it in, or adds the need).
- **Export**: the package in a file (`shop-1.2.0.cms.json`): what is published of its pages, its collections, flows, steps of code, the media they use, the records of the collections it names (categories, settings), the site's settings when it says so.
- **Release** on the live site: compared there first, then written. What is new is added, what changed replaced (a collection's table follows; its records stay, and a field whose values would be lost stops the release), what the package no longer has removed (a collection with records stays). A thing of the same name in another package of the live site, or a package it needs that isn't there yet: errors, and nothing is written. The live site keeps each package's version and its releases.

The live site takes releases with a key of its own, as deploys of lupine-build do: a token of its Access tokens page (its admin), or `<DEV_ADMIN_USER>:<password>`. Wrong keys lock the address out for a while. Then either Packages › Live sites (its address and key) › Release…, a file on the live site (Packages › Release a file here…), or a command line:

```bash
# the key: RELEASE_TOKEN in .env (which git ignores) or in the environment, or --token-file=<file>; never on the command line
npx lupine-cms release shop-1.2.0.cms.json --to=https://shop.example.com --env=.env [--check]
```

The key goes only over https:// (or to this computer).

A template says what package it is: `packages: [{ name: 'shop', version: '1.0.0', records: ['category'] }]` in the bundle puts everything of it in `shop` (or only its `items`), and new things go there.

## The pages in a native app (a pack)

An app can have the pages in it: it shows a page at once and asks the server only for what the server has (the data of the page, the fields of its forms, menus of records, who is signed in), in one request: `POST /api/cms/page-data`, with the visitor's rights. A page that needs none of that comes without a request. Pages with access, and pages newer than the app, come from the server as before.

```tsx
import { setCmsPack, setCmsServer } from 'lupine.cms';
import pages from './pages.lcp';

if (Platform.OS !== 'web') {
  setCmsServer('https://shop.example.com');
  setCmsPack(pages);
}
```

```bash
# "lupineCms": { "pack": { "name", "site", "out", "include", "exclude", "langs" } } of the app's package.json
npx lupine-cms app-pack build --app=apps/shop/app --env=.env   # RELEASE_TOKEN (the key of the site), CMS_PACK_KEY
npx lupine-cms app-pack info apps/shop/app/src/pages.lcp
```

The pack has the pages everybody may see (`include`, `exclude`) and what they show (frames, global blocks, cards, menus, the copies in `langs`, 404 and 403, the pictures of the media up to 1 MB each and 10 MB in all: an Image shows them from the app, offline too), never data. It is compressed and not plain to whoever opens the app. lupine.native.core reads it in C++ (`packs.read`), an entry when a page needs it.

Without a key that is all: anybody with lupine.cms can read the file (the rules of the collections decide who gets which data; the pages themselves are the public ones). With `CMS_PACK_KEY` (any long random text) in the `.env` of the site, the pack is encrypted (ChaCha20) and only that key reads it. The site checks the packs released there with it (and takes no pack without it); the app has it from its env file: `"lupineNative": { "env": ["CMS_PACK_KEY"] }` in its package.json, and `lupine-native … --env=<the .env with it>` (never a web page: those don't read packs). The key is in the app: it keeps the pages from whoever copies the file, not from whoever takes the app apart. An app reads only packs made with the key it was built with (built without one: only packs without one), so keep the key once packs are released.

A newer pack reaches the apps without a new app in the stores:

```bash
npx lupine-cms app-pack release --app=apps/shop/app --to=https://shop.example.com --env=.env
npx lupine-cms app-pack pull --app=apps/shop/app --from=https://shop.example.com   # the latest one into the app
```

The app asks 5 seconds after its first page is shown, and when it comes back to the front an hour later. It downloads the pack in parts (an interrupted download goes on), checks it (SHA-256, every entry, name, version) and asks the visitor: now, or at the next start (`setCmsPack(pages, { update: 'next-launch' | false })` to choose for them). A new pack is on trial: two starts without its pages shown for 10 seconds, and the one before comes back. A whole pack the app can't read (another `CMS_PACK_KEY`, or a newer lupine.cms) is kept, not downloaded again, and the visitor is told to update the app. Site › App packs in the designer makes and releases a pack of the pages published now (no command line), shows when each version was made and released, its note, the devices that use it and its downloads; it rolls back (the pages of an old version released again as a new one), withdraws, deletes and sets the oldest version allowed. The files of the newest 10 releases are kept (previews and deleted ones aside), and those devices still use. A pack released as a preview goes only to apps with the preview code of the site (4 digits): the block Preview of the content (`PackPreview`, or `setPackPreview(code)`) on a settings page of the app. Changes are for `devadmin` and the editors devadmin ticks (the site remembers the editors who open App packs). The command line: `app-pack list`, `app-pack rollback --to-version=3 [--withdraw=4]`, `app-pack release --preview --note="…"`.

## Tests of an app without code

`cmsTestSite(bundle)` (`lupine.cms/api`) writes the app's template into a database in memory; a test runs its flows and opens its pages as a visitor, a member or the staff:

```ts
const site = await cmsTestSite(await shopSite());
const r = await site.flow('place_order', { name: 'Ann', items: [{ product: 9, qty: 1 }] }, { id: 'm1', roles: ['member'] });
const order = await site.page(`/o/${r.output.code}`);          // { status, data, … }
const lines = await site.records('order_line', { order: 1 });   // as the server
const csv = await site.csv('order', undefined, ann);            // { ok, rows } by the rule export
const map = await site.seo('sitemap');                          // the text of /sitemap.xml (also 'rss', 'robots')
await site.pay(payment.url, 'paid');                            // a payment of payment.create paid (the mock provider)
await site.close();
```

`site.data(action, args, user)` calls the data routes as a member, a visitor (`null`) or the staff of the designer (`'editor'`: what a member admin may not do, such as writing a collection without a rule for them).

## AI agents (MCP)

Agents (Claude Code, Cursor, VS Code …) read and write pages, collections, records and flows at `/api/cms/mcp`, in the API (no other server). The key is that of releases, in the header `Authorization: Bearer <key>`: a token of the admin's Access › Tokens, or `<DEV_ADMIN_USER>:<password>`.

```
claude mcp add --transport http cms https://example.com/api/cms/mcp --header "Authorization: Bearer <token>"
```

Pages are saved as drafts (`publish_page` shows them), each save keeps revisions, and `test_flow` writes nothing unless `mode: "save"`. The tool `guide` tells an agent the formats. On with `NODE_ENV=development` (as debug), off otherwise; `new CmsApi({ mcp: true })` in production too, `mcp: false` never.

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

What only one site needs, as a plugin: its data, steps, hooks, the collections it writes to, a setup that runs once and routes at the root of the site (`cmsRootRoutes` mounts them before `/api`, so a plugin may answer the addresses that older apps call).

```ts
definePlugin({
  name: 'game-hub',
  collections: [{ name: 'game_sharing', fields: [{ name: 'title', type: 'text' }] }],
  setup: () => createTables(),
  data: { 'game.sharing': async (args, ctx) => sharingOf(String(ctx.params.id)) },
  routes: (r) => r.post('/api/sharing/publish', publish),
});
```

The blocks **Code module** (html with scripts on the web site that devadmin wrote, with parameters: ads, widgets) and **App links** (store badges, open the app, a QR code on computers), the **code in the head** of the web pages and the **files at the root** (`app-ads.txt`, `.well-known/security.txt`) are in the site settings.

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

Bound values, conditions and the values of flow steps are expressions (`{{ }}` inside a text): names (`item.title`, `input.email`, `steps.save.id`), `+ - * / %`, comparisons, `&& || ! ??`, `a ? b : c`, lists `[1, 2]`, objects `{ id: item.id, qty: 1 }`, `.name` and `[i]` after any value (`lookup(data.items, 'id', 3).price`), and these functions only:

| | |
| --- | --- |
| text | `len upper lower trim concat join split slice replace contains startsWith endsWith string` |
| numbers | `number round floor ceil abs min max sum fixed money` |
| days | `date(v, 'YYYY/MM/DD HH:mm')`, `now()`, `today()`, `addDays(day, n)`, `days(a, b)`, `monthStart(day)`, `monthEnd(day)` (a day: `2026-12-15`; a month: `2026-12`) |
| lists | `first last pluck where without append unique keys range sortBy(list, key, desc) lookup(list, key, value)` — no value twice: `len(unique(input.rows, 'code')) == len(input.rows)` |
| for each item | `map filter find sumOf countOf`, with an expression for each item as a text, which sees its fields, `item` and `index`: `sumOf(local.cart, 'qty * price')`, `filter(data.items, 'stock > 0')` |
| numbers to show | `stars(4.2)` (`★★★★☆`; `stars(2, 3)`), `short(12345)` (`12k`; `1.2k`, `1.5M`), `plural(n, 'vote')` (the word for a count: `vote`, `votes`; `plural(n, 'child', 'children')`) |
| texts | `wordCount(text)` (Chinese characters and latin words), `slug(text, 60)` (an address: `alice-s-adventures`, `''` without latin letters), `cjk(text)` (has Chinese, Japanese or Korean), `lines(text)` (the paragraphs, a list), `plain(markdown, 160)` (Markdown as plain text, cut: the description of a page) |
| other | `if default empty boolean code(n)` (a random code), `tr(v)` (a text in each language, `{ zh, en }`: the one of the page) |

The steps of a flow: checks (required, email, length, a number between, the same, a format, not taken, a condition), records (create, change, save — change it or create it, delete, get, list, count, aggregate), a text cut into sections, logic (if, for each, switch, set a variable, answer, refuse, stop, run another flow), send a mail, the next number, a request to another server. A value worked out (a total, a date a week on) is an expression in the step that uses it, or a "set a variable" step.

The template in the documentation: [CMS Starter](https://uuware.github.io/lupine.js/en/guide/templates#cms-starter).
