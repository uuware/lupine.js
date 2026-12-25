---
title: Data
---

# Data

**Site › Data** has the collections of the site. A collection is like a table: articles, products, messages, bookings. It has fields, rules of who may see and change its records, and the records themselves. Pages show them (lists, the page of a record), forms add them, [flows](flows) work with them.

## A new collection

**+ New** asks for the name and a label.

<img src="/lupine.js/assets/doc/cms/en/data-new.png" width="100%" alt="A new collection: name and label">

- The **name** is a-z, 0-9 and `_`, a letter first: `article`, `product`. Pages, forms and flows use it. It can't be changed later.
- The **label** is what editors see (in each language); it may be changed.

**+ New** opens the definition of a new collection on the right (with a title field): give it a name and fields, and **Save** makes its table; then **Make pages…** can make its pages. Until it is saved **Delete** only drops it.

The list of collections has a search; its headings sort it (by name or by when a collection was last changed), and it shows 20 at a time when it is longer. The **Records** tab is a table of the records: the headings sort them on the server, the search finds them, the pages are 20, 50 or 100 records with a box to go to a page, and a press on a record opens it. The lists of [flows](flows) and of steps are the same kind of list. **Export…** above it puts chosen collections into one file (with their records, if you like); **Export** in the bar of a collection puts that one with its records. Both are files of [Export / import](site), to import there on this server or another one.

## Fields

<img src="/lupine.js/assets/doc/cms/en/data-fields.png" width="100%" alt="The fields of the collection article">

| | |
| --- | --- |
| Label | the name editors see |
| Title field | the field that names a record (in lists of the admin, in references) |
| Order | the order of lists: field names, `-` first for the other way (`-created_at`, `-date`) |

Each field has a name, a type, a label, **Required** and **Unique**; ⚙ has the rest of its settings (a default, choices, a format …). ↑ ↓ move it, × removes it (a field of the table becomes a gray row that **Restore** brings back until it is applied).

| Type | |
| --- | --- |
| Text (one line), Long text, Markdown | texts |
| Text in languages | one text for each language of the site (a title, a summary) |
| Whole number, Number | |
| Yes / no | |
| Date, Date and time | |
| Choice | one of a list of values |
| Picture, File | a file of the media library, or one a visitor uploads (`accept`, `maxSize`); **Private**: only who may read the field gets the file ([HTTP API](http-api)) |
| Email, Web address | checked as such |
| Reference | a record of another collection (an order's customer) |
| Tags | a list of words (a post's tags; `{ tags: { _has: 'js' } }` finds them) |
| Rows | rows of values by columns (the lines of an invoice) |
| Card, Background (swatch) | a card, a background of the site (chosen by admins for a group of a home page) |
| JSON | anything |

A field may also be worked out: from its own record (`compute`: `sumOf(lines, 'qty * price')`) or from other records (`rollup`: how many chapters a book has). [Building apps](apps) shows these and the other settings of a collection: allowed changes of a choice, the history of a record, comments, how often members may write.

Every record also has `id`, `created_at`, `updated_at`, `created_by` and `updated_by`.

## The table

Each collection is a table of the database (`c_<name>` with the prefix of the app; SQLite, MySQL / MariaDB or PostgreSQL, by `DB_TYPE`). Saving the definition and changing the table are two steps:

- **Save** keeps the definition and doesn't touch the table. What doesn't change the table (labels, hints, required, defaults, the title field, the order, the rules) takes effect at once; what does (a new field, a field that goes, a rename, a type, a length or range, choices, unique) waits: the top says "Saved, not applied to the table yet" with those changes, and **Drop these changes** takes the definition back to the one the table follows. The site and the API use the applied definition, so it always matches the table. A new collection gets its table at its first save.
- The fields are compared with the real table all the time: a column the table doesn't have, another type, values that don't fit, a rename waiting get a red frame with the difference under the name; fields removed from the definition and columns only the table has are gray rows, and **Restore** puts them back in the definition (the values are still in the table).
- The **Table** tab lists what the table does and what loses data, with **Apply to the table**. What loses nothing is applied; changes that lose data (values in a column that goes, values that don't fit a new type) need the name of the collection typed, and the table is kept as a backup first (`c_<name>__bak_<time>`, restored in the **Table** tab). A unique field whose values repeat can't be applied until they differ.

A field that was saved can be renamed: its column is renamed and the values stay (pages, flows and code that use the old name are changed by hand).

The **Table** tab comes after **Records**. When the table is as the definition says it is "Table" with the danger zone only; with differences it is a red "Table (N changes)", and the differences with **Apply to the table** are above the danger zone (save first when something is not saved):

| | |
| --- | --- |
| Differences | each difference between the table and the saved definition, whether it loses data, and the SQL to run by hand (Copy); **Apply** makes the table follow (also a table changed by hand with SQL, or brought from elsewhere) |
| Danger zone | **Download all records (CSV)**, **Upload records (CSV)** (a row with an id changes that record), **Rebuild the table by the definition**: a new table by the saved definition with the records copied into it (ids, dates, who, and the values of renamed fields stay); values that don't fit are lost; it lists what is copied, converted and lost, then asks for the name of the collection |
| Backups of the table | an apply or a rebuild keeps the old table as `c_<name>__bak_<time>`: **Restore** makes it the table again (the table as it is now becomes a backup), **Delete** drops it |

## Rules: who may do what

<img src="/lupine.js/assets/doc/cms/en/data-rules.png" width="100%" alt="The rules of the collection article">

Rules only allow: without a rule nobody may (editors in the admin always may). Each action has its rules:

| | |
| --- | --- |
| List | see many (lists, search) |
| See one | one by its id (the page of a record) |
| Add | add records (forms) |
| Change | change records |
| Delete | delete records |

A rule has:

- **Who**: `public` (everybody), `login` (signed in) or roles of [members](members) (`member`, `staff`), with commas;
- **Which records**: a filter, such as `created_by` is `$USER` (their own) or `published` is yes;
- **Fields they see** (for List and See one): empty is all.

Three settings go further:

- **A field for some only**: in the details of a field (**⋯**), **Who may read it** takes rules of the same kind, as JSON: `[{ "roles": ["login"] }, { "roles": ["public"], "filter": { "paid": false } }]` gives the text of a post to members, and to everybody when the post is free. The others get nothing of that field (`null`), and may not filter or sort by it.
- **Read by a code** (the settings of the collection): whoever has the code of a record (an order to follow, the QR code on a table) gets the fields named there, without other rights. The code is a unique text field; `code(16)` in a flow makes one that nobody can guess.
- **Counts views** (the details of a number field): a page that shows a record with **A view** ticked on its data source adds one, once a visitor in 10 minutes.

A page always asks with its visitor's rights, on the web and in an app: what it gets is what these rules give.

The articles of the CMS Starter: everybody may list them and see one; only the editors add, change or delete them. Its messages have no rule at all: the contact form sends to a flow, and the flow saves the message on the server; only the editors see them.

## Records

<img src="/lupine.js/assets/doc/cms/en/data-records.png" width="100%" alt="The records of articles">

**Records** lists them, with a search on the title field and pages. **+ New record** adds one; a row opens it:

<img src="/lupine.js/assets/doc/cms/en/data-record.png" width="100%" alt="A record: its fields in each language">

A text in languages has a line for each language. **Delete it** asks first.

- **Export** downloads the records as CSV (with a search: what it finds).
- **Import…** reads a CSV: the first line names the fields (or their labels); a row with an id changes that record, the others are new. Formats and required values are checked before; unique values, references and rules when importing (rows that fail are left out and listed). Each row is like a record saved in the admin: hooks and flows run.

## Pages for a collection

**Make pages…** makes the usual pages of a collection at once:

<img src="/lupine.js/assets/doc/cms/en/data-make-pages.png" width="100%" alt="Make pages: list, a record, new, change">

| | |
| --- | --- |
| List | `/article`: the records, with pages (`?page=2`; the Pages block for page numbers: `?size=30` changes how many on a page) |
| A record | `/article/:id`: one record |
| New | `/article/new`: a form that adds one |
| Change | `/article/:id/edit`: a form that changes one |

**Everybody may see them** also adds the rules that let visitors list and see the records. The pages are drafts: change them in the designer, then publish them.

## A page shows records## A page shows records

The data of a page is in the page panel of the designer (nothing selected): **Data › Edit…**. The server fetches it before the page is shown, so search engines see it too.

| A data source | |
| --- | --- |
| Records of a collection | **Takes**: a list (pages: `?page=2`), one by the id in the address (`/news/:id`, **Address param** `id`), or the first that fits the filter. **Filter**: a value may be `=params.cat` (from the address), `$USER` (the visitor), `$NOW`, `$TODAY`. **Order**, **A page** (how many), **Expand references** (reference fields as `{ id, title }`) |
| Fixed values | a JSON value (choices, a menu) |
| Function | data that the app defines in code (`defineData`: [For developers](code)) |
| A flow | a flow run by hand, with an input (`{"id": "{{params.id}}"}`); visitors must be in its "who may run it" |

Each source has a name. Blocks use it by that name:

- a **List** block takes a list (`{ $bind: "articles" }`); the blocks inside it are repeated for each record and show its fields as `{{item.title}}`, `{{item.date}}`;
- one record (`record`): `{{record.title}}` in any text of the page.

A page that takes one record by the id shows the 404 page when there is none.

## Forms

A **Form** block sends what is filled in:

- to a **Collection**: it adds a record (the rules of Add), or changes one;
- or to a **flow** (**Send to a flow**): the flow checks it, saves it, sends mail, and answers ([Flows](flows));
- or it is an account form of a member: sign in, sign up, change the password ([Members](members)).

Inside it, **Field** blocks show the fields of the collection as inputs of their type (a date picker for a date, a choice for a choice …), and the **Send button** sends it. The checks of the fields (required, formats, unique) and those of the flow show their errors at the fields. **When it was saved** and **When it failed** in Events say what happens next: a message, another page.

### Checks: what a record must be

**Checks** in the settings of a collection (tab **Fields**) hold for every record, whoever writes it: a form, a flow, the API, an editor. Each asks for something: a value is there, a length, a number between, the same as another field, a format, or a condition, some only when something else is true:

| Check | |
| --- | --- |
| A condition: `input.end >= input.start`, under `end` | "The end is before the start" |
| Must have a value: `company`, only when `input.invoice` | the company, only for an invoice |

`input` is the record as it will be. A form shows the message under the field before it sends, and the server refuses the record anyway: there is no check that only runs in the browser. A change of a record is held to the checks that read what it changes, so an older record can still be edited after a new check. A form that sends to a flow runs the checks that the flow starts with ([Steps](flows#steps)). Changing a check needs no new version of an app: the checks come with the fields of the form.

### Fields that follow others

Inside a form, expressions know the form: `form.values.qty`, `form.errors.qty`, `form.valid`, `form.busy`. No script is needed for the usual things:

| | |
| --- | --- |
| Show a field only sometimes | **Shown when** (Settings of this element): `form.values.invoice`. A field that the form's own values hide is not checked and not sent |
| Needed only sometimes | a check with **Only when**; the star follows |
| A total | **Worked out** of the field: `form.values.qty * form.values.price`. It is only shown: what is kept is worked out by `compute` of the field on the server |
| The cities of a province | **Only the records with** of a reference: `{ "province": { "$bind": "form.values.province" } }` |
| A field that can't be changed | **Read only when** |
| A button that waits | **Off when** of the send button: `!form.valid` |
| Is the name taken? | event **When it is left** of the field: **Check the form**, fields `name`, **Also on the server** |
| A long form in steps | boxes shown when `(state.step ?? 1) == 1`, `state.step == 2` …; the button **Next** checks the fields of its step (**Check the form**), then sets `step`. What a step hides is still sent |

The actions are in **Events** ([The designer](designer#events)). What needs a script of its own (a captcha, a signature) is a module of code that devadmin writes ([For developers](code)).
