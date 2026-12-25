---
title: HTTP API
---

# HTTP API

The pages of the site call the server at `/api/cms/...`. Your own app, a script or another site can call the same addresses. This page lists them: what each one takes, what it answers, who may call it.

All addresses below start with `https://example.com/api/cms`. A path such as `/data/list` means `https://example.com/api/cms/data/list`.

## The answers

Every answer is JSON (except files, CSV, XML and a few pages, noted below):

```json
{ "status": "ok", "code": "ok", "message": "OK.", "items": [], "total": 0 }
```

```json
{ "status": "error", "code": "sign_in", "message": "Sign in first." }
```

- `status` is `ok` or `error`. The other fields of an answer that is `ok` are on the same level (`items`, `user`, `token` …).
- An error has a `code` to test in your code and a `message` in English for people. Its HTTP status says what kind it is:

| HTTP | Means | Codes (examples) |
| --- | --- | --- |
| 400 | what was sent is not right | `invalid`, `bad_filter`, `bad_sort`, `empty`, `too_big` |
| 401 | sign in first | `sign_in`, `wrong_login`, `two_step`, `wrong_code`, `wrong_token` |
| 403 | not allowed | `forbidden`, `disabled`, `no_signup`, `forbidden_origin` |
| 404 | not there (or switched off) | `not_found`, `no_collection`, `no_record`, `no_flow`, `no_members` |
| 409 | someone else changed it first, or it is taken | `conflict`, `invalid` (an email that has an account), `email_not_shown` |
| 429 | too many at once | `too_many` |
| 500 | an error of the server | `server_error` |

- `500` `mail_failed`: a mail of the request didn't go out, and nothing was saved. An answer that is `ok` with `warnings: [{ code: 'mail_failed', message }]`: it is saved, but the mail didn't go out.
- A value that is not right comes with `errors`, by field: `{ "email": { "error": "email" }, "password": { "error": "too_short", "params": { "min": 8 } } }`. A form shows them under its fields.
- An address that is not there answers `404` `not_found`.

Send a JSON body with `POST` (`Content-Type: application/json`). A body that is not JSON counts as `{}`. Answers are not cached (`Cache-Control: no-store`), except public pages of `/route` and `/menu` (10 seconds).

### Size

A request takes at most 5 MB (the web server of lupine.api; `setMaxRequestSize` changes it). A bigger one is refused with `403` before it reaches the CMS. An upload takes at most 4.8 MB.

### Calls from other sites

A `POST` with an `Origin` header of another site is refused when it could carry the visitor's cookies: `403` `forbidden_origin`. Allowed are:

- the domains of the app itself (`DOMAINS:<app>`, `CORS_HOSTS:<app>`; a subdomain only as `*.example.com`);
- a request with its own key, `Authorization: Bearer <member token>`, and no cookies (`fetch` of another site sends none unless `credentials: 'include'`): the browser adds nothing to it by itself, so nothing can be forged. To read the answer, that page needs CORS of the app (`CORS_HOSTS:<app>` in the `.env`);
- servers, scripts and native apps, which send no `Origin`.

Cookies of the member are never accepted from a page of another site; such a page signs the member in with `/member/login` and keeps the token.

## Who calls

The server knows the caller in one of these ways:

| Who | How |
| --- | --- |
| A visitor | nothing is sent; only what the rules give to `public` |
| A member in a browser | the cookie `cms_member` (set by sign-in; scripts can't read it) |
| A member in an app or a script | the header `Authorization: Bearer <token>`; the token is in the answer of every sign-in |
| An editor | the sign-in of the admin (`/admin`): the devadmin, the `ADMIN_USER` of `.env`, or a member with the role `admin` (`memberAdmins`) |

- A token lasts 30 days after it was last used (`members: { days }`). Sign out (`/member/logout`) ends it. A new password ends the other sign-ins of the member.
- Members have roles (`member`, `vip` …). The rules of collections and flows say which roles may do what ([Data](data#rules-who-may-do-what), [Flows](flows)). `public` is everybody, `login` is any member.
- A member whose role is in `memberAdmins` is also an editor, with the cookie or the token.
- The key of agents and releases (a token of **Access › Tokens**) is not a member's token: `/data/...` does not know it.

### Limits

| What | At most |
| --- | --- |
| Sign up, other sign-ins (`/member/external`, `/member/phone`), new records of visitors and members, flows run (save), push devices | 20 a minute from one address, counted together |
| Wrong passwords or codes (sign in, second step, reset, password, delete) | 8 for one account from one address, 60 for one account, 30 from one address, in 15 minutes. The 60 don't count where the account signed in in the last 30 days, so nobody can lock its owner out |
| A code (reset, SMS) | 5 wrong tries from one address, 20 from all, 100 a day for one account |
| Changes and deletions of members, checks (`/data/update`, `/data/delete`, `/data/check`) | 60 a minute from one address, counted together |
| CSV exports | 5 a minute for one person, one at a time |
| Mails of a flow to an address that a visitor wrote | 5 an hour for one address, 300 an hour for the site (`CMS_MAIL_PER_HOUR`) |
| Codes to reset a password | 3 for one email, 10 from one address, in 15 minutes |
| Codes by SMS | 1 a minute and 5 an hour for one phone, 20 an hour from one address, 300 an hour for the site (`MEMBER_SMS_PER_HOUR`) |
| Comments | 10 a minute for one member |
| Uploads | 30 a minute from one address; 200 MB a day for one member or address (`CMS_UPLOAD_MB_PER_DAY`) |
| Records read by their secret (`byKey`) that aren't there | 60 from one address in 15 minutes, then none is found |
| Live requests that wait | 60 from one address |
| Pages and their data (`/route`, `/page-data`) | 300 a minute from one address, counted together by each process; `CMS_PAGES_PER_MINUTE` in `.env` for another number, `0` for none. Behind a CDN the server has to know the visitor's address (`CLIENT_IP_HEADER`, `TRUSTED_PROXY_HOPS`), or all visitors of one CDN node count as one |
| Apps that ask for a newer pack | 120 a minute from one address |
| Webhooks | 120 a minute from one address |
| A collection's own `limit` | `{ max, minutes }` records of one member |

Over a limit the answer is `429` `too_many`. The addresses are kept in memory only, and forgotten after two minutes at most (limits by the minute). Limits for longer count over all processes of the server ([Security](../lupine.api/security)). An editor who runs a flow is not counted; members with the role `admin` are not held to a collection's `limit`.

### Is it a person?

A check of a service before what costs money or fills the site: a new account, codes by SMS or mail, what a visitor who isn't signed in sends with a form or a flow. The site has none until the app defines one:

```ts
import { defineHumanCheck, turnstile } from 'lupine.cms/api';

defineHumanCheck(turnstile(process.env.TURNSTILE_SECRET!)); // or (token, { ip, action }) => boolean of your own
```

The page gives the token: `window.cmsHuman = async (action) => token` (`action`: `register`, `phone`, `forgot`, `form`), in the head of the site or a code module that shows the widget; it goes along as the header `X-Human`. Without a good token: `403` `not_human`. Native apps have no such page: leave out what they need (`{ actions: ['form'] }`).

### The honeypot

A form of the site has a hidden field `_hp`. When it is filled (a bot), the answer is `ok` and nothing is done. Don't send `_hp` from your code. It is checked by `/member/register`, `/member/forgot`, `/member/phone-code`, `/data/create` and `/flow/run`.

## Members

When the site has no members (`CmsApi({ members })` is off), every route here answers `404` `no_members`. All are `POST` except `/member/me`.

Every sign-in answers `{ user, token }` and sets the cookie. `user` is `{ id: 'm12', name, roles, email?, phone? }`. An app keeps the `token`.

| Route | Takes | Answers | Who |
| --- | --- | --- | --- |
| `GET /member/me` | | `{ user, signup, reset, logins }`; `user` is `null` when not signed in | anybody |
| `/member/register` | `{ email, password, password2?, name? }` | `{ user, token }` | anybody, when `signup` is on |
| `/member/login` | `{ email, password, code? }` | `{ user, token }` | anybody |
| `/member/two-step` | `{ step, code }` | `{ user, token }` | who got the `step` |
| `/member/logout` | | `{}` | anybody (ends the token or cookie sent) |
| `/member/password` | `{ old, password, password2? }` | `{ user }` | a member |
| `/member/profile` | `{ name }` | `{ user }` | a member |
| `/member/forgot` | `{ email, lang? }` | `{ email }` | anybody |
| `/member/reset` | `{ email, code, password, password2?, second? }` | `{ user, token }` | anybody with the code |
| `/member/delete` | `{ password }` | `{}` | a member |
| `/member/external` | `{ provider, token, nonce?, name? }` or `{ provider, code }` | `{ user, token, created }` | anybody |
| `/member/phone-code` | `{ phone, lang? }` | `{ phone }` | anybody |
| `/member/phone` | `{ phone, code }` | `{ user, token, created }` | anybody with the code |

- **me**: `signup` says if visitors may sign up, `reset` if the site can send mail (codes to reset a password), `logins` the other ways to sign in (`apple`, `google`, `wechat`, `weapp`, `douyin`, `phone`).
- **register**: a password has 8 to 200 characters, a name at most 60. An email that has an account: `409` `invalid` with `errors.email`. Signing up closed: `403` `no_signup`.
- **login**: wrong email or password: `401` `wrong_login`. A switched-off account: `403` `disabled`.
- **Two-step sign-in**: a member who turned it on in the admin is asked for the code of the authenticator app, however they sign in. The first try answers `401` `two_step`. After `/member/login` send the same request again with `code`, after `/member/reset` with `second`. After `/member/external` and `/member/phone` the answer has a `step`, good for 5 minutes: send `{ step, code }` to `/member/two-step` (too late: `401` `too_late`). A wrong code: `401` `wrong_code`.
- **password**: an account without a password (signed in with Apple, a phone …) sets one without `old`. Wrong `old`: `400` `invalid`.
- **forgot**: a code of 6 digits goes by mail; it works for 15 minutes and 5 tries. The answer is the same whether the email has an account or not. The mail goes out before the answer; when it doesn't: `500` `mail_failed` (also the same for every email). A site without mail: `404` `no_mail`.
- **reset**: sets the new password, ends every sign-in of the member and the push notifications to their devices, and starts this one. A wrong or old code: `400` `invalid` with `errors.code`.
- **delete**: deletes the account and what is the member's ([Members](members#deleting-the-account)). An account without a password needs a sign-in of the last 10 minutes instead; else `403` `sign_in_again`.
- **external**: `provider` is `apple`, `google` (the id token, and the nonce that the app gave Apple or Google: a token made for another sign-in is refused), `wechat`, `weapp` or `douyin` (the code of the app or mini program). The first time makes a member (`created: true`). Not set up: `404` `no_login`; a token that is not valid: `401` `wrong_token`; the service can't be reached: `502` `provider_down`. The email of a member who has not shown it is theirs (signed up with a password only): `409` `email_not_shown`, until they set a new password by email. On a site without mail the account goes to the one Apple or Google say owns the email: the password and the sign-ins of whoever made it end.
- **phone-code**, **phone**: a number has its country code (`+8613800000000`), or the site has `MEMBER_PHONE_COUNTRY`. The code has 6 digits and works for 10 minutes and 5 tries. A site without an SMS sender: `404` `no_sms`.

## Pages

| Route | Takes | Answers | Who |
| --- | --- | --- | --- |
| `GET /route` | `?path=/en/news/12` or `?id=home`; `lang`, `draft=1` | `{ route, site }` | anybody; `draft=1`: editors |
| `POST /page-data` | `{ plan, path, lang, params }` | `{ data, missing, user, live?, collections?, menus?, panels? }` | anybody |
| `GET /site` | | `{ site }` | anybody |
| `GET /menu` | `?id=main&path=/en/news&lang=en` | `{ menu, panels }` | anybody |
| `GET /files` | | `{ names }` (the text files at the root of the site) | anybody |

- **route** finds the page of an address, as the site does. `route` has `status` (`200`, `404` or `403`), `lang`, `path`, `params` (of the path and the query), `page`, `frame`, `globals` (global blocks), `data` (the data sources of the page, read with the caller's rights), `user`, `menus`, `collections` (the fields that the caller may fill in on its forms), `live`. A page that isn't there, or that the caller may not see, still answers HTTP 200: `route.status` is `404` or `403` and `route.page` is the page `404` or `403` of the site.
- **page-data**: an app that has its pages in a pack asks only for their data. `plan` is the id of what the page needs (its data sources, forms and menus), which the site keeps when the pack is made or released; the app sends no sources or expressions of its own. They run with the caller's rights. `409 page_outdated`: the site doesn't know the id, or the page's form no longer gives what its flow or collection needs; the app offers the new page. `missing` is true when a record a source needs is not there.
- **menu**: a menu as the caller sees it. `path` marks the active item. No such menu: `404` `no_menu`.

## Collections

The records of collections. The rules of each collection decide who may list, get, create, update, delete and export, which records (a filter such as "created by `$USER`") and which fields ([Data](data#rules-who-may-do-what)). Not allowed: `401` `sign_in` when nobody is signed in, else `403` `forbidden`. No collection `c`: `404` `no_collection`.

`c` may be in the query or in the body.

| Route | Takes | Answers |
| --- | --- | --- |
| `GET /data/list` | `?c=news&filter={…}&sort=-id&limit=20&offset=0&fields=title,author&expand=author` | `{ items, total, limit, offset }` |
| `GET /data/get` | `?c=news&id=12&expand=author` | `{ item }` |
| `POST /data/create` | `{ c, data }` | `{ item }` |
| `POST /data/update` | `{ c, id, data, base? }` | `{ item }` |
| `POST /data/check` | `{ c, id?, data }` | `{ errors }`: what would be wrong with it; nothing is written |
| `POST /data/delete` | `{ c, id }` | `{ done }` |
| `GET /data/csv` | `?c=news&filter={…}` | a CSV file |

**list**:

- `filter` is JSON (encode it in the address): `{ "top": true }` (equal), `{ "price": { "_gte": 10 } }`, `{ "_or": [ … ] }`, `{ "_not": { … } }`. Operators: `_eq`, `_neq`, `_lt`, `_lte`, `_gt`, `_gte`, `_in`, `_nin` (a list, 200 at most), `_null` (`true` or `false`), `_contains`, `_starts`, `_ends`, `_has` (a tags field has the value). Values `$USER` (the caller's id), `$NOW`, `$TODAY`. At most 60 conditions, 8 levels. Only fields the caller may read.
- `sort`: fields with commas, `-` for the newest first (`-created_at,title`). Default: the collection's sort, else `-id`.
- `limit`: default 20, at most 200. `total` is the number of all records that match.
- `fields`: only these (and `id`). `expand`: ref fields come as `{ id, title }` instead of the id.
- A record has `id`, its fields, and `created_at`, `updated_at`, `created_by`, `updated_by` (unless the rules give only some fields).
- A wrong filter: `400` `bad_filter`; a wrong sort: `400` `bad_sort`.

**get**: a record that isn't there, or that the rules don't give to the caller: `404` `no_record`.

**create** and **update**:

- `data` has the values by field name. Values that are not right: `400` `invalid` with `errors`. A field the caller may not write, or that isn't there, is refused too (its error is `unknown`); `id`, `created_at` and the other fields of the system are left out. Values that would make a record they may not add or change: `403` `forbidden`.
- A number field takes `{ "_inc": 1 }`: one more (counters, stock).
- `base` (update): the `updated_at` of the record when it was opened. When someone saved it after that: `409` `conflict` with `base`, `at`, `by`.
- Records of the caller are counted: `429` `too_many` past the collection's `limit`.

**delete**: `{ done: true }`. Not there, or not theirs: `404` `no_record`.

**csv**: the records by the rules of `export` (a member: their own, the fields it allows), at most 100 000 rows, as a download (`text/csv`).

## Uploads

`POST /upload?c=<collection>&f=<field>` puts a picture or a file into an image or file field. The body is a form (`multipart/form-data`, its part `file`) or the bytes alone with `&name=photo.jpg`. Answer: `{ url, name, size }`; save `url` in the field with `/data/create` or `/data/update`.

- Who: those whose rules let them create or update that field, or who may run a form flow into that collection.
- What: the field's `accept`, else pictures (`.jpg .jpeg .png .gif .webp .avif`) or the usual files (`.pdf .zip .docx .xlsx .txt .csv .mp3 .mp4` …). Never `.svg`. Wrong kind: `400` `bad_type`.
- How large: the field's `maxSize` (default 5 MB for pictures, 10 MB for files), never more than 4.8 MB. Bigger: `400` `too_big`; empty: `400` `empty`.
- No such field: `400` `no_field`.

`GET /media/<name>` sends an uploaded file to whoever has its address: the name has 20 random letters that nobody can guess, and it never changes, so browsers keep it. When the media are on a bucket or a CDN (`MEDIA_PUBLIC_URL`), it answers `301` to there. No file: `404` `no_file`.

### Private files

A picture or file field with **Private** (`private: true`): only who may read the field gets the file. The address in a record is signed and ends after an hour or two (`/api/cms/file/…?e=…&s=…`); who loses the right gets no new one. Save the address as you got it: from others than editors only one that is signed now, or the one that is there already, is taken. Files uploaded before stay public. They are kept in `cms-private` of the data folder, or under `private/` of the bucket, which must not be public there.

Uploads that no record has after a day are listed in the log each night, and deleted with `CMS_UPLOAD_CLEAN=1`.

## Flows

`POST /flow/run` runs a flow by its name: `{ flow, input, mode }`.

- `input` is an object: what a form would send.
- `mode` is `save` (default: every step) or `check` (only the checks; nothing is written).
- Answer: `{ output }`, what the flow answers (its **Answer** step), or `null`.
- Who: flows started **by hand** or **from a form** only, by their **Who may run it** (`public`, `login`, roles). A flow with no roles is for editors only. Not allowed: `401` `sign_in` or `403` `forbidden`. No such flow: `404` `no_flow`.
- A check that fails: `400` `invalid` with `errors` by field. A **Refuse** step answers its own status and code. Any other error of a step: `500` `The flow failed.` (the editor sees the step in **Runs**).

## Webhooks

`POST /hook/<name>` is for other services (a payment, another site, a bot):

- First, a hook of the app's code of that name (`defineCmsWebhook(name, handler)`, also `lupine.cms/revenuecat`) answers. It checks the call itself (a secret, a signature).
- Else a flow of that name whose start is **Called from outside** runs, as the server. Its key is in the query (`?key=…`) or the header `X-Cms-Key`; the address with the key is shown in the flow after it is saved. No such flow and a wrong key both answer `404` `no_flow`.
- The input of the flow is the body: a JSON object (a list comes as `{ items }`), a form (`a=1&b=2`), or `{ text }`. The flow also sees `trigger.query` (without `key`), `trigger.headers` (`content-type`, `user-agent`, `x-…` and signature headers; never cookies or `Authorization`) and `trigger.body` (the body as it came, up to 256 KB).
- An answer that is a text is sent as `text/plain` (some services want `success`); others as `{ status: 'ok', output }`.

## Comments

For collections with **Comments**. Whoever may get the record sees its comments; comments that wait for a moderator, or are hidden, only their author and the moderators.

| Route | Takes | Answers | Who |
| --- | --- | --- | --- |
| `GET /comments` | `?c=post&id=12&limit=30&before=<comment id>` | `{ items, more, total, rating, may }` | whoever may get the record |
| `POST /comment` | `{ c, id, body, rating?, parent?, lang? }` | `{ item }` | members with the collection's comment roles (default `login`) |
| `POST /comment/edit` | `{ c, comment, body }` | `{ item }` | the author |
| `POST /comment/delete` | `{ c, comment }` | `{ done }` | the author, moderators |
| `POST /comment/status` | `{ c, comment, status: 'shown' \| 'hidden' }` | `{ done }` | moderators (default `admin`) |

- `items` are the newest first, each with its `replies` (oldest first). `more`: there are older ones (`before`). `rating` is `{ avg, n }` or `null`. `may` says what the caller may do: `{ comment, moderate, rating }`.
- `parent` makes a reply (one level). `rating` is 1 to 5, only when the collection has ratings, and not on a reply. A text has at most 4000 characters.
- Errors: `404` `no_comments` (the collection has none), `no_record`, `no_comment`.

## Notices

A member's notices (from flows and comments).

| Route | Takes | Answers | Who |
| --- | --- | --- | --- |
| `GET /notices` | `?limit=30&before=<id>&lang=en` | `{ items, unread }` | a member (`401` `sign_in` else) |
| `POST /notices/read` | `{ ids? }` | `{ done }` | a member |

- `items`: `{ id, kind, title, body, link, read, created_at }`, the newest first; a text kept in each language comes in `lang`. `limit` at most 100; `limit=0`: only `unread`.
- `ids` marks those as read; without it, all of them.

## Live

`GET /live` waits until something changes (a long poll):

```
/live?names=task,comment:task,$notice&since={"task":3,"comment:task":0,"$notice":7}&client=<id>
```

- `names` (20 at most): collections (`task`), their comments (`comment:task`), the caller's notices (`$notice`), or a record's signed name that a page got in `route.live`. Names the caller may not follow (a collection they may neither list nor get) are left out; when none is left, `403` `nothing_to_follow` at once.
- `since` has the numbers the caller has. A name missing from `since` answers at once: the first call gets the numbers.
- Answer: `{ changes: { task: 4, … } }` as soon as a number grows, or after 25 seconds (`wait` in ms makes it shorter). Then load the data again and ask again with the new numbers.
- `client` (8 to 40 letters and digits): one id for each page or app. A new request with the same id ends the one that waits.

## Push devices

| Route | Takes | Answers | Who |
| --- | --- | --- | --- |
| `POST /push/device` | `{ platform, token, app?, lang? }` | `{ member, platforms }` | anybody |
| `POST /push/device/remove` | `{ token }` | `{ done }` | anybody |

- `platform` is `ios`, `android` or `harmony`; `token` the device token of the platform (16 to 255 characters). Otherwise `400` `bad_device`.
- The member signed in (the token or the cookie) owns the device: `member` is `m12`, or `null` for a visitor. Send it again after each sign-in and sign-out.
- `platforms` are those the server can send to (they have their keys). `lang` is the language of the notifications.
- `remove`: when push is turned off in the app.

How the server sends: [Push to the apps](apps#push-to-the-apps).

## Payments

| Route | Takes | Answers |
| --- | --- | --- |
| `GET /pay/status` | `?t=<payment token>` | `{ status, back }` |
| `GET /pay/qr` | `?t=<payment token>` | an HTML page with the code to scan (WeChat Native pay) |
| `POST /pay/notify/<provider>` | the provider's own call | the provider's answer (text) |
| `GET /pay/mock` | `?t=<payment token>` | the test page (Pay, Fail, Cancel) |
| `POST /pay/mock` | `{ t, result: 'paid' \| 'failed' \| 'cancelled' }` | `{ status, back }` |

- A payment starts in a flow (the step `payment.create`); the page opens the address it gives. The token `t` is in that address: whoever has it may ask how the payment goes.
- **status**: `pending`, `paid`, `failed` or `cancelled`; `back` (the path to come back to) only when it is paid. Unknown token: `404` `no_payment`.
- **notify** is for the provider (Stripe, Alipay, WeChat Pay, your own): its signature is checked by the provider's code, and its amount and currency must be the payment's (`400` `bad_amount`). Not a call of the provider: `400` `bad_notify`; unknown provider: `404` `no_provider`.
- **mock** is there only when the site has no provider in development (`NODE_ENV=development`). No money moves.

More: [Payments](apps#payments).

## App packs

For apps that load newer pages without a new version of the app ([The pages in the app](code#the-pages-in-the-app)):

| Route | Takes | Answers |
| --- | --- | --- |
| `GET /app/update` | `?app=<name>&have=<version>&device=<id>`; `preview=<code>`, `cannot=<version>` | `{ app, latest, min, preview? }` |
| `GET /app/pack/<app>/<version>` | | the file (`Range` goes on where a download stopped) |

`latest` is `{ version, size, sha256, made, url }`, or `null` when nothing was released. `min`: apps with an older pack must load the latest one first.

## Search engines

`GET /sitemap.xml`, `GET /rss.xml`, `GET /robots.txt` (also at the root of the site with `cmsSeoRoutes` or `cmsRootRoutes` of `lupine.cms/api`). `rss.xml` answers `404` when the site has no feed. More: [Search engines and feeds](apps#search-engines-and-feeds).

## AI agents

`/mcp` is the MCP server for AI agents, with a key of its own: [AI agents (MCP)](agents).

## The routes of the designer

`/admin/...` (pages, collections, records of `/admin/data/...` without the rules, flows, members, media, packages) are for the designer and the admin, with an editor's sign-in; `/release/...` are for releases from another site, with an access key. They are not described here.

## Examples

Sign in, and keep the token:

```bash
curl -s https://example.com/api/cms/member/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"ann@example.com","password":"a long password"}'
# {"status":"ok","code":"ok","message":"OK.","user":{"id":"m12","name":"Ann","roles":["member"],"email":"ann@example.com"},"token":"..."}

TOKEN=$(curl -s https://example.com/api/cms/member/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"ann@example.com","password":"a long password"}' | jq -r .token)
```

List records with a filter (the member's open tasks, the newest first):

```bash
curl -s -G https://example.com/api/cms/data/list \
  -H "Authorization: Bearer $TOKEN" \
  --data-urlencode 'c=task' \
  --data-urlencode 'filter={"created_by":"$USER","status":{"_neq":"done"}}' \
  --data-urlencode 'sort=-created_at' \
  --data-urlencode 'limit=20'
# {"status":"ok",...,"items":[{"id":7,"title":"...","status":"open",...}],"total":1,"limit":20,"offset":0}
```

Run a flow (a contact form; `check` first to see the errors without saving):

```bash
curl -s https://example.com/api/cms/flow/run \
  -H 'Content-Type: application/json' \
  -d '{"flow":"contact","mode":"save","input":{"name":"Ann","email":"ann@example.com","text":"Hello"}}'
# {"status":"ok",...,"output":{"id":31,...}}
# or {"status":"error","code":"invalid","message":"Some values are not valid.","errors":{"email":{"error":"email"}}}
```

Register the device of an app for push (the member of the token owns it):

```bash
curl -s https://example.com/api/cms/push/device \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"platform":"android","token":"<the FCM token of the device>","lang":"en"}'
# {"status":"ok",...,"member":"m12","platforms":["ios","android"]}
```
