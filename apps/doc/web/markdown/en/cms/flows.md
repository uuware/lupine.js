---
title: Flows
---

# Flows

A flow is steps that run on the server: check what a form sent and save it, send a mail after an order was written, count something at night, answer a payment service. **Site › Flows** makes them without code.

<img src="/lupine.js/assets/doc/cms/en/flows.png" width="100%" alt="The flow contact: its trigger and its steps">

The contact form of the CMS Starter sends to the flow `contact`: it checks that name, email and text are there, that the email is an email and the text not too long, saves a record of `message`, and answers with it.

## A new flow

**+ New** asks for the name and a start.

<img src="/lupine.js/assets/doc/cms/en/flows-new.png" width="100%" alt="A new flow: name and a start">

- The **name** is a-z, 0-9, `_` and `-` (`contact`, `order-paid`). Forms and buttons call the flow by it.
- **Start from**: blank (by hand), a form (check, save, answer the record), after a record was written (a mail), or every day.

The list of flows has a search, and shows 50 at a time when it is longer. **Export…** above it puts chosen flows into one file, **Export** in the bar of a flow puts that one: files of [Export / import](site), to import there on this server or another one.

## When it runs

| Runs when | |
| --- | --- |
| By hand | the action **Run a flow** of a button, a data source of a page, or a test here |
| A form is sent | a Form whose **Send to a flow** is this one: `input` is what was filled in; **Answer** goes to the form's success |
| Before a record is written | any write of the collection (forms, the admin, the API, flows): `input` is the values; what it answers is written too; a refusal or a failed check stops the write |
| After a record was written | in the background, after the write: `input` is the whole record. A step that fails is tried again as its retry says. A flow with a mail in it runs with the write ([Mail](#mail)) |
| At times | in the background: every some minutes (5 to 1440), or every day at a time; only on some days of the week or of the month; in a time zone (default: the server's). Each flow is a [job](../lupine.api/jobs) `flow:<name>`: one server of the site runs it, Admin > Jobs can pause it or run it now |
| Called from outside | a webhook: another service (a payment, another site) POSTs to the address shown after it is saved. Whoever has the address (its key) can run it: give it only to that service |

**Who may run it** (by hand and forms): `public`, `login`, or roles of [members](members).

## Steps

**+ Step** adds one. The color of a step is its group:

| Group | Steps |
| --- | --- |
| Checks | required, email, length, a number between, the same as another, a format (digits, letters, phone, a web address …), not taken (unique in a collection), a condition |
| Records | create, change, save (change it or create it), delete, get, list, count |
| Logic | if, for each, switch, set a variable, answer, refuse, stop, run another flow |
| Messages | send a mail |
| Data | the next number (order numbers, a number a day: `pickup-{{today()}}`), a request to another server |

A step opens with its options. The values are texts with expressions in `{{ }}`:

- `{{input.email}}`: what came in (a form's fields);
- `{{steps.save.id}}`: what an earlier step gave (each step has a name);
- `{{vars.total}}`: a variable set by **Set a variable**;
- `{{user.id}}`: the member who runs it; `{{env.SITE_MAIL}}`: a setting of the server;
- functions: `{{upper(input.name)}}`, `{{addDays(today(), 7)}}`, `{{money(vars.total)}}` ([the list](code#expressions)).

**More: its name, when it runs, errors…** of a step:

| | |
| --- | --- |
| Name | how later steps call what it gave (`steps.name`) |
| Runs in | the modes it runs in (save, only check, open) |
| Only when | a condition; the step is passed over when it is false |
| Check group | the checks of a group all run and their errors come together (one group by default), so a form shows every error at once |
| On an error | stop (the writes of a run that answers right away are undone), go on (`error` is the error), or retry in the background some times, waiting twice as long each time (not a mail) |
| Note, Switched off | a note for editors; a step that is switched off is passed over |

A check's error shows under the field of the form that it names (**Field**), with its **Message** or the usual one. The form runs the checks that the flow starts with before it sends; a condition only with **Also in the form** (its text goes to the visitors, so not one with a secret in it). The server runs all of them anyway.

In a **Filter**, what comes from the input is a value, never more of the filter: `{ "code": "{{input.code}}" }` finds the record with that code or none.

### Steps written in the admin

When no step does what a flow needs, the devadmin writes one: **Steps** in the admin menu lists every step (written here, of the app, built in). **+ New** asks for its type (`text.slug`: letters and dots), a label, its options, and its code: the body of an async function that returns the step's value.

```js
// opts: the options (their {{ }} already worked out); cms: everything else
const text = String(opts.text || '');
return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-');
```

`cms` is one object with all a step may use:

| | |
| --- | --- |
| the run | `cms.input`, `cms.user`, `cms.steps`, `cms.vars`, `cms.env`, `cms.mode` (init, check, save); `cms.invalid(field, message)`, `cms.respond(value)`, `cms.stop()`, `cms.fail(message, status)` (refuse, like **Refuse**), `cms.runFlow(name, input)` |
| the data | `cms.records.list / get / create / update / delete / count` (a collection's records; their writes are undone when the run fails), `cms.step(type, opts)` (another step) |
| the server | `cms.db` (the database: `select(sql, params)`, `execute(sql, params)`, tables as `$__name`; not undone), `cms.config.web(key) / api(key)` (the app's settings), `cms.store.get / set` (values kept in the database), `cms.temp.get / set` (values for an hour, not kept), `cms.app` (name, dataPath, lang), `cms.mail(message)`, `cms.fetch`, `cms.crypto`, `cms.log` |
| lupine.api | `cms.lupine.apiCache`, `apiStorage`, `appCache`: for what the rest doesn't cover |

`ctx` and `lib`, the names of earlier versions, are the same object: steps written for them still run. An action of the app's code (`defineAction`) gets the same object with `cmsOf(ctx, step)`.

**Save** checks the code; the step is then in **+ Step** of every flow. **Test** runs it alone, with options and an input (check: nothing is written; save: for real).

It runs on the server with all its rights, so only the devadmin writes steps; the admins of the site use them. An export of flows takes the steps they use; only the devadmin imports them.

## Versions

Each **Save** is a version; the list at the top shows them (`v3 · 2026-12-15 10:20 · editor`). An old version can be opened: saving it makes it the newest.

## Test

<img src="/lupine.js/assets/doc/cms/en/flows-test.png" width="100%" alt="Test: an input and a mode">

**Test** runs the flow as it is edited (not saved first), as the editor, with an input (JSON). **Mode**: save (every step), only check, or open (reading only). It really writes records and sends mail. Each step shows what it gave.

## Runs

<img src="/lupine.js/assets/doc/cms/en/flows-runs.png" width="100%" alt="Runs: the latest first">

**Runs** is the log (the latest first, kept 30 days): when, the result, from where (a form, a test, a schedule), who, how long, the error. A run in the background that failed can be run **again from the failed step**.

## Mail

**Send a mail** needs the server to send mail: the developer sets `CMS_MAIL` of `.env`, or `mail` of `CmsApi` ([For developers](code)). Until then a mail step fails (`no_mail`).

- **A mail goes out at once**, while the page waits. It isn't queued and never tried again by itself, so a mail server that is down doesn't fill up the server; 20 at the same time at most for one server process, 30 seconds each.
- **When it fails, the visitor is told at once.** A form shows "The mail could not be sent. Try again later." and the records the flow wrote are undone. To keep the record all the same, set **On an error** of the mail step to go on: the form is saved, and the visitor reads that the mail didn't go out.
- **After a record was written**: the record stays, and who wrote it is told the same way. When one request writes many records (an import), the first five flows with a mail run with it, the others go one after the other in the background.
- What the mail server said is in **Runs**, not on the page. **Again from the failed step** there sends it once more.
- **Tell members** with a mail: the notices are written in any case; `steps.name.mails` has how many went out (`sent`, `failed`). It stops asking a mail server that refuses three in a row.

- **To** with something a visitor sent (`{{input.email}}`) takes one address, not a list: nobody can send mail to others through your form. Addresses that you write yourself: 50 at most.
- **HTML**: what a `{{ }}` gives is shown as a text, so a name with tags in it stays letters. An html that another step made goes as it is when the field is only that: `{{steps.letter.html}}`.

**Request another server** reaches public addresses only, never this machine or a private network.
