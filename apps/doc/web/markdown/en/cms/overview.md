---
title: Overview
---

# lupine.cms

`lupine.cms` is a CMS for lupine.js. An editor makes the pages of a site in a visual designer in the browser: blocks, their texts in each language, styles for each screen width, and what buttons do. Nobody writes code for a page.

What the designer makes is rendered by lupine native, so one page is:

- **the web site**: the server renders the page first (search engines see the text), then it works in the browser;
- **the apps**: iOS, Android, macOS, Windows and mini programs show the same pages, made with the same blocks. They keep the pages they have seen for when they are offline.

<img src="/lupine.js/assets/doc/cms/en/site-home.png" width="100%" alt="The home page of the CMS Starter">

## What a site has

| | |
| --- | --- |
| [Pages](pages) | Pages with an address (`/about`), frames (what is around pages: the header, menus, the footer) and global blocks (parts that pages share). Drafts and published versions, revisions, publishing at a time, other languages at `/en/...` |
| [The designer](designer) | Blocks dragged into the page, their content, styles per screen width, events (go to a page, send a form, run a flow …) |
| [Data](data) | Collections (like tables: articles, products, messages) with their fields, rules of who may see and change them, records, and pages made for them (a list, a page of a record, forms) |
| [Flows](flows) | Steps that run on the server: when a form is sent, before or after a record is written, at times, or when another service calls. Checks, records, mail, requests to other servers, conditions and loops |
| [Members](members) | Accounts of visitors: sign up, sign in, pages and records only for them or for some roles |
| [Site settings, media, export](site) | The name, languages and colors of the site, the media library, the whole site as one file |
| [Export as a static site](static) | Chosen pages as static files, for GitHub Pages and other hosts without a server |

Your own blocks, functions, data and flow steps are written in code and appear in the designer next to the built-in ones: [For developers](code).

## Start with the CMS Starter

The quickest start is the template **CMS Starter**: a site with sample pages (home, about, blog, docs, a dashboard, news, an app page, contact, an offer), articles (a collection with a list and a page for each article), a contact form whose flow checks the message and saves it, and examples of pages, data and flows that work together:

- **Examples** (`/examples`): one page that links the examples. Its numbers come from the flow `site-stats`, a data source of the page that runs on the server when the page opens.
- **Events and signups** (`/events`, `/events/:id`; collections `event`, `signup`): the flow `signup` checks the day, the seats left and that each email signs up once, gives a number in turn (E2-001) and saves the signup; `signup-count` runs after each signup is written and keeps the event's `taken` up to date. After its day an event takes no more signups: the page and the flow look at its date.
- **Questions** (`/faq`, `/faq/:cat`; collection `faq`): the categories are fixed values of the page (a static data source); the page of a category filters the collection by `params.cat` of its address.

<img src="/lupine.js/assets/doc/cms/en/site-examples.png" width="100%" alt="The examples page of the CMS Starter">

<img src="/lupine.js/assets/doc/cms/en/site-event.png" width="100%" alt="An event with its signup form">

```bash
npm create lupine@latest my-site
# choose "CMS Starter"
cd my-site
npm install
npm run dev
```

1. In `.env`: `ADMIN_USER` / `ADMIN_PASS` (the editor of the site) and `DEV_ADMIN_USER` / `DEV_ADMIN_PASS` (the developer). The passwords are hashes: the comment above them has the command that makes one.
2. Open the site: the tables are made at the first request, and the starter site is imported.
3. Open `/admin` and sign in. The menu **Site** has Pages, Data, Flows, Members and Export / import.

The same site as an app: `npm run native -- macos --app=<the app> --run` (also `ios`, `android`, `windows`). See [Templates](../guide/templates#cms-starter).

## The admin

<img src="/lupine.js/assets/doc/cms/en/admin.png" width="100%" alt="The admin: Site in the menu, the list of pages">

The admin is the one of lupine.api. The editor (`ADMIN_USER`) sees **Site**; the developer (`DEV_ADMIN_USER`) also sees the tools of the server (database, logs, settings).

| Site › | |
| --- | --- |
| Pages | the pages, frames and global blocks; **Design** opens one in the designer (a window of its own) |
| Data | the collections and their records |
| Flows | the flows of the server, a test run, the log of runs |
| Members | the accounts of visitors |
| Export / import | the site as one file, and a file into the site |

The designer and the admin follow the light and dark theme of the admin, and their language follows the browser (English and Chinese).

## Where to go next

- Make a page: [Pages](pages), then [The designer](designer).
- Show records of a collection on a page: [Data](data).
- Do something when a form is sent: [Flows](flows).
- Call the CMS from your own app or a script: [HTTP API](http-api).
- Put the docs of a project on GitHub Pages: [Export as a static site](static).
