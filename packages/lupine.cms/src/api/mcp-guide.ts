// What an agent reads before it writes pages, collections and flows (the tool guide of mcp.ts): the formats in short,
// with the tools that tell the rest (blocks, flow_actions) and the pages of the site as examples (get_page).

export const MCP_GUIDE = `# lupine.cms for agents

A site is pages (each a tree of blocks), collections (tables of records), flows (steps on the server) and the site settings.
The same pages are rendered on the web (by the server first), in the apps and in mini programs.

## How to work
1. site, then list_pages / list_collections / list_flows: what is there.
2. Read a page like the one you need (get_page) and copy its patterns. The starter's examples (ids examples, events,
   events-item, faq, faq-cat; flows signup, signup-count, site-stats) show pages, data and flows together.
3. blocks: the block types with their fields and slots (blocks {type} for one in full).
4. check_page while writing, save_page to save the draft, preview to see its data, publish_page when it is right.
   Visitors see only what is published. Every save keeps revisions (page_revisions, revert_page).
5. A flow: flow_actions for the step types; save_flow; test_flow (mode check: nothing is written).
Each save needs the revision it was read at (rev, version: 0 for a new one): a conflict means someone saved in
between. Read again and redo the change.

## Text values
- A plain string is the same in every language. { "zh": "…", "en": "…" } is a text in each language of the site
  (site.langs, the first is the default).
- { "$bind": "record.title" }: a value of the page's data. { "$expr": "item.price * 2" }: an expression.
  { "$t": "contact" }: a text of the site (site.texts).
- Strings may hold {{ expression }} parts: "/events/{{item.id}}", "Post {{params.id}}".
- Names usable in a page: its data sources by name, params (of the path /news/:id), state (set by the action set),
  user (signed in or null), lang, path; inside a List: item and index.
- Expressions: literals, paths (a.b, a[0]), + - * / %, comparisons, && || ! ??, a ? b : c, and the functions
  len upper lower trim concat join split slice replace contains startsWith endsWith number string boolean round floor
  ceil abs min max sum fixed money date now today addDays days addMinutes minutes monthStart monthEnd code if default empty first last
  pluck where without append unique keys range sortBy lookup wordCount slug cjk lines plain stars short plural tr (tr(item.name): its text in the
  page's language; wordCount(text): Chinese characters and words; slug(title, 60): an address, '' without latin letters;
  lines(text): its paragraphs, a list; plain(markdown, 160): plain text, cut); objects { id: item.id, qty: 1 }; .name after any value
  (lookup(data.items, 'id', 3).price). For each item, with an expression as a text: map filter find sumOf countOf
  (sumOf(local.cart, 'qty * price'), filter(data.items, 'stock > 0')). No other code.
- local.x: kept on the device for every page (a cart); site.url: the address the visitor came by.
- shown: the id of the page shown on top (a frame: when len(local.cart) > 0 && shown != 'cart'). The name of set/list and
  the anchor of a node may hold {{ }} (open_{{item.id}}).

## A page (PageDoc)
{ "schemaVersion": 1, "id": "events-item", "kind": "page", "path": "/events/:id", "frame": "site",
  "meta": { "title": { "$bind": "record.title" }, "description": "…", "image": "…", "type": "article" },
  "sitemap": { "collection": "event", "filter": { "hidden": false } },
  "data": { "record": { "from": "collection", "collection": "event", "id": { "$bind": "params.id" }, "notFound": true } },
  "access": { "login": true, "roles": ["member"] },
  "root": { "id": "root", "type": "Page", "slots": { "default": [ …nodes ] } } }
- kind: page (has a path), frame (what is around pages: header, menus, footer; a Slot block is where the page goes),
  global (a block used by many pages: { "id": "x1", "type": "$ref", "ref": "footer", "overrides": { … } }),
  menu (a menu of the site: root { "type": "MenuRoot" }, items { "type": "MenuItem", "props": { "label": { "en": "Docs" },
  "to": "page", "page": "docs", "params": { "id": 1 } } } with sub items in slots.default; to: page | url | records |
  none | logout; blocks Menu, SideMenu, FooterMenu, MenuButton, Breadcrumb show it with "props": { "menu": "main" }).
- path: "/", "/about", "/news/:id"; no language in it. A page in one language only: the id "en:about" (same path).
- frame: a frame's id; none: site.defaultFrame; "none": no frame.
- access: who may see it (no access: everybody).

## A node
{ "id": "unique-in-the-page", "type": "Text", "name": "for the layers",
  "props": { "text": { "en": "Hi", "zh": "你好" } },
  "style": { "base": { "fontSize": 16, "color": "$textSecondary" }, "tabletAbove": { "fontSize": 18 }, "pressed": { "opacity": 0.7 } },
  "visible": { "base": false, "mobileAbove": true },
  "when": { "$expr": "record.open" },
  "events": { "press": [ { "action": "go", "to": "/events/{{item.id}}" } ] },
  "slots": { "default": [ …child nodes ] } }
- Widths: base (phones), mobileAbove (820+), tabletAbove (1200+), desktopAbove (1440+). Styles are those of
  React Native (flexDirection, gap, padding…, backgroundColor, borderRadius, fontSize, fontWeight…); a color "$name" is
  one of the theme ($primary, $text, $textSecondary, $textTertiary, $bg, $bgSecondary, $separator, $header …) or of
  site.colors.
- List: { "items": { "$bind": "events" } }, its slot "item" is repeated with item and index (slot "empty": none).
- Form: { "collection": "message", "flow": "contact" } with FormField { "field": "name" } nodes and a FormSubmit;
  events.success runs after it was saved.
- List { "as": "product" }: item is also product (a List inside still sees product.name).
- List { "layout": "grid|wide|list|rank|scroll|scroll2|scroll3|feature|bento|columns|icons|iconGrid|chips", "itemWidth": 160 }:
  how the items are placed (rank numbers them, scroll* rows scroll sideways, bento: one big then smaller, iconGrid:
  five a row, pages of ten that slide with a bar under them).
- List { "card": "card-tile" }: each item is the card (a page of kind card, its data: item) instead of the slot "item";
  "card": "{{ group.card }}" lets the data choose; "cardProps": { exposed: value }; "cardSwatch": "sunset" puts each
  item on a swatch, "cardRadius": 12, "cardPadding": 10. Cards: kind card, root a Box, exposed like a global; "sample": { "collection":
  "item" } shows its first record in the designer. The starter cards (templates: STARTER_CARDS) read item.title,
  subtitle, author, image, text, price, old_price, rating, tag, views, likes, date, level, count, progress, icon,
  duration, place, link, swatch; a date of the last 7 days puts NEW on a cover, views and likes go on dark glass on it.
  Among them: circle (a picture in a colored ring), color-tile (a gradient by the place in the list), continue
  (progress and a Continue chip).
- A style "swatch": "ocean" (also "{{ item.swatch }}") is a background of the site (a color or a gradient, light and
  dark) with its text color: texts inside take it, and $text, $textSecondary, $textTertiary, $separator, $border inside
  it are those on it. Built in: primary primarySoft muted elevated success info warning error ink sunset ocean forest
  grape peach mint sky rose gold night aurora candy lava ice sand slate neon; site.swatches adds and changes them
  ({ "brand": { "light": "#0ea5e9", "dark": "#0369a1", "text": "#fff" } }); site.palettes are other sets of colors and
  swatches ({ "warm": { "colors": {…}, "swatches": {…} } }): local.palette on the device (set it) or site.palette.
  "swatch": "mint/night": mint in the light theme, night in the dark one.
- Deco { "kind": "solid|gradient|fade|glow|neon|laser|shine|wave|bands|dots|dashes", "swatch": "aurora", "height": 3,
  "length": "40%", "move": true }: a decorative line.
- Choice { "name": "size" | "local.size", "kind": "chips|segmented|stepper|switch", "options": [...] }: what is picked.
- QrCode { "value": "{{ site.url }}/t/{{ item.token }}" }; Image { "placeholder": "{{item.title}}" } when there is no src;
  Image { "shimmer": true }: a band of light over a gray box until the picture has come.
- A style value may be "{{ … }}": worked out again when what it reads changes.
- Board { "items": { "$bind": "tasks" }, "collection": "task", "field": "status", "order": "sort", "link": "/tasks/{id}" }:
  a column for each option of the select field (or "columns": [{ "id", "title", "color", "limit" }]); a dragged card
  is saved; its slot "card" (item) or the title. Calendar { "items": …, "collection": "event", "start": "starts_at",
  "end": "ends_at", "view": "month", "link": "/events/{id}", "add": "/events/new?start={date}" }.
- Schedule { "items": { "$bind": "bookings" }, "resources": { "$bind": "staff" }, "resourceField": "staff", "day":
  "{{ params.day }}", "from": 9, "to": 19, "link": "/bookings/{id}", "add": "/book?staff={resource}&start={start}" }:
  a day as a timetable, a column for each resource; ‹ › change ?day=.
- Chart { "data": { "$bind": "byMonth" }, "kind": "column|bar|line|area|pie|donut|bars", "label": "created_at",
  "values": "income, spending", "names": "Income, Spending", "prefix": "¥", "stacked": false }: rows of a data source.
- In a Form, expressions know form.values.x, form.errors.x, form.valid, form.busy: a FormField with "when": { "$expr":
  "form.values.invoice" } (hidden: not checked, not sent); its props readOnly and compute (expressions: "form.values.qty
  * form.values.price"), optionsFilter (a reference: { "province": { "$bind": "form.values.province" } }), its events
  change and blur; FormSubmit { "offWhen": "!form.valid" }. Checks belong in the rules of the collection or at the start
  of the flow (never only in the page).
- Form { "offline": true }: a new record without a connection waits on the device (local.outbox) and is sent later.
- Comments { "collection": "task", "record": "{{ record.id }}" } (a collection with comments); NoticeBell { "to":
  "/notices" } and NoticeList: the notices of the member.
- Actions (events): go {to} ("#anchor": scrolls to the block of this page with that anchor; "/#games": of another
  page), back, open {url}, toast {text, kind}, set {name, value} (state; local.x on the device),
  list {name: "local.cart", op: add|toggle|update|remove|clear, item: { "$expr": "{ id: item.id, qty: 1 }" }, key: ["id"],
  sum: "qty", max}, lang {lang}, theme {theme: toggle|light|dark|system} (the colors the visitor chose; {{ theme }}
  is "light" or "dark": a sun or a moon on the button),
  call {name, args} (a function of the app), form.submit, form.check {fields: "name, email", server: true} (shows the
  errors without sending; the next actions run only when it is right), form.set {field, value}, form.reset,
  if {cond: { "$expr": "…" }, then: [ … ], else: [ … ]}, reload, member.logout,
  flow.run {flow, mode, input, onSuccess, onError, confirm}, csv {collection, filter, name} (its records as a CSV file:
  shared on a phone, downloaded on a computer; by the rules of export), print (the page in the browser without the
  nodes with "when": { "$expr": "!printing" }; in an app the page opens in the browser with ?print=1).
- An action with "if": { "$expr": "user" } runs only when it is true.
- Page { "events": { "open": [ … ] } }: run when the page is opened in the app (a bookmark: flow.run, "if": "user").
- Shortcut { "key": "ArrowRight" } { "events": { "press": [ … ] } }: a key of the keyboard (web and desktop), only
  while its page is on top, not while typing.

## Data sources (page.data: name → source; fetched on the server before the page is rendered)
- { "from": "collection", "collection": "event", "filter": { "open": true, "date": { "_gte": "$TODAY" } },
  "sort": ["date"], "limit": 20, "page": { "$bind": "params.page" } } → { items, total, page, pages, limit }
- one record: add "id": { "$bind": "params.id" } (or "one": true), "notFound": true → the page is 404 without it.
- "live": true: the page loads again when the collection changes on the server (others' changes); a flow's answer
  follows the collections it reads: "live": ["orders"].
- { "from": "static", "value": [ … ] }; { "from": "flow", "flow": "site-stats", "input": { … } } (its output);
  { "from": "call", "name": "fn", "args": { … } } (a function of the app: blocks lists them).
- Counts and sums: { "from": "aggregate", "collection": "order", "filter": { … }, "group": ["status", "created_at:day"],
  "measures": { "orders": "count", "sales": "sum:total" }, "sort": ["-sales"], "limit": 50 } → one object, or a list by group.
- Times to book: { "from": "slots", "day": { "$bind": "params.day" }, "hours": { "$bind": "staff.hours" }, "duration":
  { "$bind": "service.duration" }, "step": 15, "lead": 60, "taken": { "collection": "booking", "filter": { "staff":
  { "$bind": "params.staff" } } } } → { day, items: [{ start, end, time, free }], free }; hours '09:00-18:00' or
  { "mon": "09:00-18:00", "2026-12-25": "" }. taken: a collection with noOverlap (its start, end and unless), filtered
  only by its fields of the same.
- The changes of a record (its collection has history): { "from": "history", "collection": "invoice", "id":
  { "$bind": "params.id" } } → [{ action, at, by: { name }, changes: [{ field, label, from, to }], text }], newest first.
- By a code (no account): "key": { "value": "{{params.code}}" }; the collection has "byKey": { "field": "token",
  "fields": [ … what whoever has the code gets ] }.
- "search": { "q": "{{query.q}}", "fields": ["title"] }; "neighbors": { "by": "n", "within": "book" } → prev, next.
- "when": { "$expr": "params.q" }: fetched only then (else null, never 404). "count": true (one record): its fields with
  "views": true + 1, once a visitor in 10 minutes (written every half minute, not a change of the record). Data sources
  always run with the visitor's rights; a field for some only: "read": [rules] on the field (others get null).
- Filters: { field: value }, operators _eq _neq _lt _lte _gt _gte _in _nin _null _contains _starts _ends, and _and/_or
  (lists) and _not;
  values $USER (the account's id), $NOW, $TODAY; { "$bind": "params.x" }.

## A collection (CollectionDef)
{ "name": "event", "label": { "en": "Events" }, "titleField": "title", "sort": ["date"],
  "fields": [ { "name": "title", "type": "i18n", "required": true }, { "name": "seats", "type": "int", "min": 1, "default": 20 },
              { "name": "event", "type": "ref", "ref": "event" } ],
  "access": { "list": [ { "roles": ["public"] } ], "get": [ { "roles": ["public"] } ],
              "update": [ { "roles": ["login"], "filter": { "created_by": "$USER" } } ] } }
- Field types: text longtext markdown i18n int number bool date datetime select (options) image file email url ref json
  lines (rows by columns, below) tags (a list of words, at most 10; filter { "tags": { "_has": "js" } }; aggregate groupBy ["tags:each"]: a row a tag) card (the id of a card: a List's "card": "{{ group.card }}") swatch (the name of a swatch).
- image and file fields keep an address (/api/cms/media/...). Visitors upload into them by a FormField (who may write the
  field may upload): "accept": ".pdf,.docx" (extensions; empty: the usual ones), "maxSize": 2 (MB, at most 4.8).
- Every record also has id, created_at, updated_at, created_by, updated_by.
- access: list get create update delete export, each a list of rules { roles ('public', 'login', or roles), filter,
  fields }. export: the action csv (a member's own: { roles: ['login'], filter: { created_by: '$USER' } }).
  None: only editors (and flows). Forms of visitors usually go to a flow that checks and saves instead.
- A field may be removed or change its type only while it is empty (or when the values fit).
- A field worked out from records that point here: "rollup": { "from": "chapter", "ref": "book", "op": "count" }
  (sum|avg|min|max with "field", and "filter"; first|last with "field" and "by": the title of the last chapter by n).
- A field worked out from its record: "compute": "wordCount(body)", "slug || slug(title) || 'book-' + code(6)" (on every
  save; it sees the record's fields).
- Updates may add to a number: { "points": { "_inc": 5 } }.
- A rule's filter may use a subquery in _in/_nin: { "team": { "_in": { "from": "team_member", "field": "team",
  "filter": { "member": "$USER" } } } } (the member's teams). A written record must still fit the rule.
- comments: { "roles": ["login"], "rating": true, "moderate": false, "moderators": ["admin"], "notify": ["assignee"],
  "link": "/tasks/{{id}}" }: comments on its records (the Comments block).
- rules: what a record must be, whoever writes it: [{ "id": "dates", "type": "check.rule", "opts": { "cond": { "$expr":
  "input.end >= input.start" }, "field": "end", "message": { "en": "…" } } }, { "id": "company", "type": "check.required",
  "when": { "$expr": "input.invoice" }, "opts": { "fields": "company" } }] (also check.email length range same format, as
  in flows; input: the record as it will be). Forms show the message before they send; the server refuses it anyway.
- noOverlap: { "start": "start", "end": "end", "same": ["staff"], "unless": { "status": "cancelled" } }: a record whose
  time meets another of the same staff is refused (error overlap on start), one at a time (no double booking).
- uniqueTogether: [["created_by", "post"]]: one record for each pair (a vote of a member); error unique.
- lines: rows of values (an invoice's items): "columns": [{ "name": "item", "type": "text", "required": true },
  { "name": "qty", "type": "int", "min": 1 }, { "name": "price", "type": "number" }] (text int number date select);
  a total: "compute": "sumOf(lines, 'qty * price')" (the expression of a row is a text).
- A select field's allowed changes: "transitions": { "": ["draft"], "draft": ["sent", "void"], "sent": ["paid"] }
  (error bad_transition; only the server's own writes may do otherwise).
- history: true (or { "fields": ["status"] }): each change of a record is kept (the data source history shows it).
- limit: { "max": 5, "minutes": 10 }: a member writes at most 5 records in 10 minutes (error too_many, 429).
- Search engines: /api/cms/sitemap.xml (published pages anyone may see, in each language; a page /q/:id with
  "sitemap": { "collection", "filter" } lists its records; "sitemap": false leaves a page out), /api/cms/rss.xml
  (site.rss: { "collection", "filter", "link": "/q/{id}", "titleField", "textField" }), /api/cms/robots.txt.
- Code of the web site (an ad, a map, a widget with scripts) is a code module (tools code_modules, save_code_module), shown
  with CodeModule { "module": { "id": "ad-banner", "v": 3, "values": { "slot": "123" } } } (web only; its slot "app" is
  what the apps show instead; "field": the form field that its set(value) fills). In its html {{ name }} is a parameter,
  only in a text or an attribute in quotes; a script asks: const { props, set } = lupineModule();. No scripts are needed
  for checks of forms (rules), fields that follow others or totals.
- AppLinks (googlePlay, appStore, deepLink, androidIntent: store badges, open the app, a QR code on computers).
  site.head (code in the head of the web pages) and the files at the root (app-ads.txt …) are devadmin's too.

## Members
- A Form with "account": login, register, password, profile, forgot (email: a code by mail), reset (email, code,
  password, password2). Mail: CMS_MAIL of the .env (smtps://…, or outbox while developing).

## Packages
- Each page, collection, flow and step of code is in a package or in the draft area (Site › Packages: export, release
  to the live site). Things an agent makes go to the package of new things; nothing to do for it.

## A flow (FlowDef)
{ "name": "signup", "label": "Signup", "trigger": { "type": "form" }, "access": { "roles": ["public"] },
  "collection": "signup",
  "steps": [
    { "id": "need", "type": "check.required", "opts": { "fields": ["name", "email"] } },
    { "id": "ev", "type": "record.get", "opts": { "collection": "event", "id": "{{input.event}}" } },
    { "id": "seats", "type": "check.rule", "opts": { "cond": { "$expr": "steps.ev.taken < steps.ev.seats" }, "field": "event", "message": "Full." } },
    { "id": "save", "type": "record.create", "opts": { "collection": "signup", "data": { "name": "{{input.name}}" } } },
    { "id": "answer", "type": "respond", "opts": { "value": "{{steps.save}}" } } ] }
- Triggers: manual (pages, buttons, data sources), form, record.before / record.after {collection, actions},
  schedule {every (minutes, 5–1440) | at "HH:MM", days [0–6], monthDays [1–31, -1], tz}, webhook. A record trigger may have "when": { "$expr": "input.status == 'done'
  && trigger.old.status != 'done'" } (trigger.old: the record before). record.aggregate counts and sums; a loop's
  "collect" gives the list of a value per item.
- Values of steps: input, user, env (CMS_FLOW_* of .env), steps.<id> (what a step gave), vars, item/index (loop),
  trigger, error. "{{ … }}" in strings, { "$expr": "…" } for a computed value.
- A condition (when, if) must be { "$expr": "…" } or "{{ … }}": a plain string is a text and always true.
- text.sections {text, pattern, size}: a long text cut at its titles (第一章, Chapter 1, or the pattern) → a list of
  { title, vol, body, words } (a loop writes the chapters).
- record.create {collection, data, owner}: owner (a member id) makes it theirs (created_by): a schedule flow writing
  for each member (a loop over their rules, owner "{{item.created_by}}").
- payment.create {amount, title, currency, collection, id, flow, back}: a payment of the amount (from the record, never
  from the page) → { id, url, amount, currency, status }; the page opens url (flow.run onSuccess: open
  "{{result.url}}"). When it is paid the flow runs as the server with { payment, collection, id } (mark the order paid);
  the payer comes back to back (a path). CMS_PAYMENT names the provider; in development a mock page (Pay, Fail, Cancel).
- flow_actions lists every step type with its options; steps of if/loop/switch go in steps (and else).
- Mail goes out while the request waits, never from a queue, never tried again (retry of mail.send does nothing): when it
  fails the form gets the error mail_failed (its writes are undone), or, with onError "continue" or in a record.after flow,
  warnings: [{ code: "mail_failed" }] in the answer.
- Flows run only on the server. test_flow mode check runs the checks; mode save really writes records and sends mail.
`;
