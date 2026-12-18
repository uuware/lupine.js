---
title: "lupine.cms: design a page in the browser, get the web site and the apps"
description: "A CMS whose pages are not HTML templates but documents that lupine native renders: on the server for the web, and as real native screens in the iOS, Android, macOS and Windows apps. Pages, data, rules and server-side flows are made in a visual designer; publishing needs no build and no store update."
---

# lupine.cms: design a page in the browser, get the web site and the apps

![lupine.cms: design pages in the browser, get the web site and the apps](/lupine.js/assets/doc/cms-articles/cms-cover.png)

A café wants a web site where people can see the menu, and an app where regulars order ahead and see when their coffee is ready. A small agency gets that request every month, and the answer is always two projects.

- **The site** goes on WordPress or a headless CMS. Editors are happy: they change texts and pictures themselves.
- **The app** is a React Native or Flutter project. Every new banner, a changed price list or one more field on the order form is a developer's ticket, a build, and a wait for the store's review.

Low-code builders promise to fix this, but most of them give you a web view wrapped as an "app", lock your data in their cloud, and stop at the first piece of logic they did not plan for.

**lupine.cms** takes another way. Its pages are not HTML templates. They are documents that **lupine native** renders, the same engine that draws real native screens for iOS, Android, macOS and Windows. So a page made once in the designer is:

- **the web site**: rendered by the server first (search engines see the text), then live in the browser;
- **the apps**: the same page as native views, not a web view, on iOS, Android, macOS, Windows and in mini programs.

When the editor presses *Publish*, the site and every installed app show the new page. Nothing is compiled and nothing waits for review.

## One page, every screen

![The same page of the CMS Starter on the web, on macOS and on Android](/lupine.js/assets/doc/cms-articles/cms-same-page.png)

This is the article page of the **CMS Starter** template, without any code written for it. On the left it is a web page; in the middle it is the macOS app; on the right it is the Android app. The texts, the cards, the menu and the colors come from one document in the server's database.

How does that work? A page is a tree of **blocks** (a heading, a card, a list of records, a form …) with their texts in each language, their styles for each screen width and what their buttons do. lupine native knows how to draw every block, both as HTML and as the platform's own views:

![How lupine.cms works: the designer, the site in the server's database, the web and the apps](/lupine.js/assets/doc/cms-articles/cms-how.png)

- On the **web**, the server renders the page to HTML, so it loads fast and is indexed, and then the browser makes it live.
- The **apps** are one small shell that is installed from the store once. They load the pages from the server and keep the pages they have seen, so they still open without a connection.
- **Publishing** changes the document on the server. The next time a page is opened, on the web or in an app, it is the new one.

The app in the store does not change when the site changes. A new page, a new form or a new flow reaches every phone at once.

## The designer

![The designer: blocks on the left, the page in the middle, its settings on the right](/lupine.js/assets/doc/cms/en/designer.png)

The designer runs in the browser, in the admin of the site. It has the tools editors expect:

- **About 50 blocks**: texts, pictures, cards, tabs, menus, lists of records, forms, charts, a calendar, a board, a schedule, comments, notices … and **26 ready cards** for products, articles, people and prices.
- **Styles for each width**: a phone, a tablet and a desktop can each have their own padding, columns and font sizes. The preview switches between them, and between the light and the dark theme.
- **Events**: a button goes to a page, sends a form, runs a flow on the server, adds to a cart or opens a link.
- **Languages**: each text has its value in each language of the site; `/en/...` is the English page.
- **Drafts and revisions**: a page is a draft until it is published, can be published at a set time, and every save is kept. Two versions can be compared and an old one brought back.

![Styles per screen width](/lupine.js/assets/doc/cms/en/designer-style.png)

## Data: collections, rules and pages made for them

A site is more than pages. The café has products, orders and tables; a forum has questions, answers and votes. In lupine.cms these are **collections**: like the tables of a database, with fields, checks and **rules** of who may list, read, create, change and delete their records.

![The fields of a collection](/lupine.js/assets/doc/cms/en/data-fields.png)

A rule can be simple ("anyone reads products, only staff change them") or precise:

```json
{ "roles": ["login"], "filter": { "created_by": "$USER" } }
```

That one keeps the records of a money book to the member who wrote them. The rules hold everywhere: on the pages, in the apps, in the API, in exports and in charts.

**Data › Make pages…** makes the pages of a collection in one step: a list and a page for each record for visitors, a page to manage it in the admin, and the flows that save, publish and delete its records. Then they are ordinary pages, changed in the designer like any other.

## Flows: the logic on the server

A form that is sent, a record that is written, a time of the night, a call from another service: each of these can start a **flow**. A flow is a list of steps that runs on the server with its rights: checks, records, mail, requests to other servers, conditions, loops, notices to members, payments.

![Flows in the admin](/lupine.js/assets/doc/cms/en/flows.png)

This is the whole contact form of the CMS Starter: three checks, a record, an answer.

```ts
{
  name: 'contact', trigger: { type: 'form' }, access: { roles: ['public'] }, collection: 'message',
  steps: [
    { id: 'need', type: 'check.required', opts: { fields: ['name', 'email', 'text'] } },
    { id: 'mail_ok', type: 'check.email', opts: { value: '{{input.email}}', field: 'email' } },
    { id: 'short', type: 'check.length', opts: { value: '{{input.text}}', field: 'text', max: 2000 } },
    { id: 'save', type: 'record.create', opts: { collection: 'message', data: { name: '{{input.name}}', email: '{{input.email}}', text: '{{input.text}}' } } },
    { id: 'answer', type: 'respond', opts: { value: '{{steps.save}}' } },
  ],
}
```

In the admin it is a list of steps with forms, a test run with any input, and a log of past runs. An error of a check goes back to its field in the form, in the page's language. A larger example (coupons, payments, live order status) is in the third article of this series, [Business logic without a backend](https://uuware.github.io/lupine.js/en/articles/lupine-cms-logic).

## Members, mail and notices

With members on, visitors sign up and sign in (on the web and in the apps). Pages, menu items and records can be for guests, for members or for some roles only. A forgotten password is a code by mail. A flow can leave a **notice** for a member ("your order is ready"); the block *NoticeBell* shows how many are unread.

## For developers: code where code helps

Nothing in lupine.cms stops at "no code". What the designer cannot do is written in TypeScript, and it shows up in the designer next to the built-in parts:

```tsx
// a block of your own, listed among the blocks of the designer
defineBlock({
  type: 'Price',
  label: 'Price',
  category: 'app',
  fields: [{ name: 'cents', type: 'number', label: 'Cents' }],
  render: (b) => <Text style={b.style}>{() => `$${(Number(b.get('cents')) / 100).toFixed(2)}`}</Text>,
});

// a step that flows may use
defineAction({ type: 'sms.send', label: 'Send an SMS', options: [{ name: 'to', type: 'text', label: 'To' }], run: (o) => sms(o.to) });
```

A few more things developers get:

- **Packages and releases**: what is made on a test site is put in a package (`shop-1.2.0.cms.json`) and released to the live site, which compares it first and keeps its records.
- **Tests**: `cmsTestSite(bundle)` loads a site into a database in memory, so `node --test` can run its flows and open its pages as a visitor, a member or the staff.
- **AI agents**: the site has an MCP endpoint, so Claude Code, Cursor and other agents can read and write its pages, collections and flows the way an editor does, as drafts.
- **A static export**: chosen pages as plain files for GitHub Pages.

## What it is good for

We used lupine.cms to build eight apps that look like the ones people use every day: a coffee shop with ordering, coupons and online payment, a Q&A forum, bookings, a money book, team tasks, invoices, a reader for books and a gallery of cards. Each of them is one site of 460 to 1,200 lines of data (pages, collections, rules and flows) with no page code, and each runs on the web, iOS, Android, macOS and Windows. They are the subject of the next article: [Eight apps built with lupine.cms](https://uuware.github.io/lupine.js/en/articles/lupine-cms-apps).

## Try it

```bash
npm create lupine@latest my-site
# choose "CMS Starter"
cd my-site
npm install
npm run dev
```

Open the site, then `/admin`: **Site** in the menu has Pages, Data, Flows, Members and Export / import. The same site as an app: `npm run native -- macos --app=<the app> --run` (also `ios`, `android` and `windows`).

- Documentation: [lupine.cms](https://uuware.github.io/lupine.js/en/cms/overview)
- Source: [github.com/uuware/lupine.js](https://github.com/uuware/lupine.js)
