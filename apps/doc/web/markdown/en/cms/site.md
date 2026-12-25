---
title: Site settings, media, export
---

# Site settings, media, export

## Site settings

**Site settings** (Site › Pages, and the page panel of the designer):

<img src="/lupine.js/assets/doc/cms/en/site-settings.png" width="100%" alt="Site settings">

| | |
| --- | --- |
| Site name | in each language; the title of pages ends with it |
| Languages | `zh, en`: the first is the default (no prefix in the address), the others at `/en/...` |
| Default frame | the frame of pages that don't choose one, or none |
| Colors (`$name`) | colors of the site, for light and dark: `brand: { light: '#6d28d9', dark: '#a78bfa' }`. Styles use them as `$brand` and they follow the theme |
| Shared texts (`$t`) | texts used in many places (`readMore`, `contact`), in each language. A text field uses one by its name |
| Names of the languages | what the language switch shows: `{ zh: '中文', en: 'English' }` |
| Code in the head | put into the `<head>` of every web page as it is: the script of an ad network, analytics, a verification tag. The apps leave it out. Only devadmin changes it (an import by anyone else keeps what is there) |
| Files at the root | text files served at the root of the site: `app-ads.txt` and `ads.txt` (ad networks check them), `.well-known/security.txt`, a `robots.txt` of your own (instead of the one the CMS makes), `google1234.html` (to verify a site; `.html` and `.xml` files and the `.json` files of `.well-known`, which show who owns the domain, only devadmin writes; all but `.html` are served so that they never run a script). Names of letters, digits, `. _ -`, ending with `.txt`, `.html`, `.xml` or `.json`; 30 files of 64 KB at most. They go into an export of the site and into a static export |
| Plugins | the plugins of the app (`definePlugin`, see [for developers](code)) and what each one brings: data, steps, collections, routes |

A language that is added to the list has no texts yet: pages show the default language until it is translated (the designer's language buttons, then each text).

## Media

**Media** is the library of files: pictures for the Picture and Carousel blocks, the share image of pages, Picture fields of collections.

<img src="/lupine.js/assets/doc/cms/en/media.png" width="100%" alt="The media library">

- **Upload…**, or drop files on it. Big photos are made 2400 pixels at most first.
- Search by name; **Copy address** gives the address of a file (`/api/cms/media/2026-12/hero-x7k2pq.jpg`) for a text or a style.
- **Delete** asks first: pages that show it will miss it.

The fields that take a picture have **Choose…**, which opens the library to pick one or upload one.

### Where the files are kept

By default the media and the files of the app packs are in the data folder of the app (`cms-media/`, `cms-packs/`). A file never changes under its name, so it is sent with `Cache-Control: public, max-age=31536000, immutable`: browsers and CDNs keep it, nothing needs to be purged.

Several servers (pods) must share them. Either the data folder is a shared volume (NFS, EFS, NAS: nothing to change), or the files go to an S3-compatible storage (AWS S3, Cloudflare R2, Aliyun OSS, Tencent COS, MinIO), chosen in the admin or in code.

**In the admin** (dev admin): add the bucket in **Cloud Storage** (+ S3), then choose it under **Where files are kept**. The files are copied there first, then the site uses it; those in the data folder stay as they are. The same way back.

**In code**, with one line in the api of the app (it goes before the choice of the admin):

```ts
import { useS3Media } from 'lupine.cms/s3';
useS3Media();
```

| Key (`.env`, `KEY:<app>` first) | |
| --- | --- |
| `MEDIA_S3_ENDPOINT` | `https://s3.eu-west-1.amazonaws.com`, `https://<account>.r2.cloudflarestorage.com`, `https://oss-cn-hangzhou.aliyuncs.com` … |
| `MEDIA_S3_BUCKET`, `MEDIA_S3_KEY_ID`, `MEDIA_S3_SECRET` | |
| `MEDIA_S3_REGION` | `us-east-1` by default; R2: `auto` |
| `MEDIA_S3_PREFIX` | a folder of the bucket for this site (`site1/`) |
| `MEDIA_S3_PATH_STYLE` | `1`: the bucket in the path (MinIO); by default in the host name, except for an address with a port |
| `MEDIA_PUBLIC_URL` | the bucket (or its CDN) as the public address of the media: `https://media.example.com` serves `media/2026-12/…` of the store. Pages then point there; `/api/cms/media/…` answers with a redirect |

Without `MEDIA_PUBLIC_URL` the server sends the files from the store (ranges, ETag, 304), and a CDN in front keeps them after the first request. The files of a site that moves to S3 with this line: copy `cms-media/` to `<prefix>media/` and `cms-packs/` to `<prefix>packs/` of the bucket. Your own store: `defineMediaStore({ put, get, stat, delete, list })` (`lupine.cms/api`).

Backups of the whole site (Admin › Backups, `lupine-backup`: [Database › The whole site](../lupine.api/database)) take `cms-media/` and `cms-packs/` with the database; with S3 they list the files of the bucket instead (back up the bucket with its own tools, or turn on its versioning). A backup that fails is mailed to `BACKUP_NOTIFY_EMAIL`. `CmsApi({ backups: false })` leaves the CMS out of them.

## Export / import

**Site › Export / import** puts the whole site in one file, to import on another server or into a new app.

<img src="/lupine.js/assets/doc/cms/en/bundle.png" width="100%" alt="Export / import">

**Export**: choose what goes in (the settings and texts of the site; pages, frames, global blocks; collections with their fields and rules; the records; flows; media files), then **Download the file**. Accounts, keys of webhooks, the logs of runs and old versions are not in it. A big site is exported in parts (the records alone, for example). Some pages, collections or flows alone: **Export…** in Pages, Data and Flows (or **Export** of one) makes a file of the same kind.

**Import**: **Choose a file…**; it is checked first, and what happens to each thing is listed (add, replace, keep). **Replace what has the same name** replaces them, otherwise they are kept. It is written when you confirm. Records go only into collections that have none (with their ids, so references stay right).

### Back to the default template

The **Danger zone** under Import (devadmin only) deletes everything of the site: pages, frames, global blocks, collections with their records, flows and their runs, steps written in the admin, media and the site settings. Then it imports the template a new site starts with (as below). Members stay. It asks twice; export the site first if you may need it.

### The site a new installation starts with

The server can start an empty database with such a file: the CMS Starter imports `api/resources/site.cms.json` when it is there, and its starter site otherwise. To start new installations with your own site, export it and put the file there.

To put pages on GitHub Pages instead (files, no server), see [Export as a static site](static).
