# Changelog

## 1.2.0 — 2026-12-21

- Members can delete their own account (with their password, or a sign-in in the last minutes). Each collection's `memberDeleted` decides whether their records are kept or deleted; comments, notices and sign-ins are removed. Hook: `onMemberDeleted`.
- Sign-in with Apple and Google (ID tokens checked against their keys), WeChat (app and mini program), Douyin mini programs, and a code by SMS (`defineSmsSender`, with limits per phone and address). New action `member.with` and `site.logins`.
- Two-step sign-in for admins who are members, whichever way they sign in: a password, Apple, Google, a phone (`POST /member/two-step`), and before a new password by mail is taken.
- Two flows that start each other through records no longer stop after a few runs (`loop`) on MySQL, MariaDB and PostgreSQL. How many records have each tag (`tags:each`) works on MySQL. `CMS_TEST_MYSQL` runs the tests on MySQL or MariaDB.
- Google sign-in through the browser of a phone: a token with the hash of a nonce (`s256.`) is taken only with that nonce. `code()` always uses the random numbers of the system.
- PostgreSQL: tables, collections (indexes, grouping by tag and time) and the Table tab. `testDb` and `CMS_TEST_PG` run the tests on PostgreSQL.
- Payments with Stripe (Checkout, signed webhook), Alipay (page and wap pay) and WeChat Pay (API v3, H5 and a QR code on `/api/cms/pay/qr`), each on its own import path (`lupine.cms/pay-stripe`, `pay-alipay`, `pay-wechat`), no SDK. Several providers at once (`CMS_PAYMENT=wechat,alipay`, and the step's "Pay with"); `PAY_ORIGIN`; callbacks are checked for the amount.
- `lupine.cms/revenuecat`: member roles from in-app purchases. New `defineCmsWebhook` (`/api/cms/hook/<name>`) and `changeMemberRoles`.
- Site files (media and app packs) in a store: the data folder by default, as before, or your own (`defineMediaStore`). `lupine.cms/s3` (`useS3Media`, `MEDIA_S3_*`) keeps them in S3-compatible storage. Files are sent with ranges, ETag and immutable caching from any store.
- The dev admin can move the media and app packs to a bucket (Admin > Cloud Storage > Where files are kept): the files are copied first, then used, and back the same way.
- Mails go out at once, while the page waits: no queue, no tries later (`retry` of a mail step does nothing now). A mail that fails is told right away: a form gets `mail_failed` and its writes are undone; a flow that goes on after the error, or runs after a record was written, puts `warnings` in the answer, and forms and buttons show them. Also for a forgotten password. At most 20 at a time and 30 seconds each; what the mail server said is in Runs.
- `/route` and `/page-data` take 300 requests a minute from one address (each process counts; `CMS_PAGES_PER_MINUTE`, 0 = no limit). The counts by the minute drop old addresses by themselves and remember a limited number of them.
- `MEDIA_PUBLIC_URL`: pages point to the bucket or its CDN, and `/api/cms/media/...` redirects there.
- Whole-site backups (lupine.api 1.3.8) include the media and app packs (with S3: the list of files in the bucket). A failed backup is mailed to `BACKUP_NOTIFY_EMAIL`. Turn this off with `CmsApi({ backups: false })`.
- Push to the site's apps: devices register with `POST /api/cms/push/device` (owned by the signed-in member) and `/push/device/remove`. New flow step `push.send` (members or all), `notify` with push, `pushTo` in each device's language. Gone tokens are forgotten; a deleted member's devices are removed. `lupine.cms/push` (`usePush`: `APNS_*`, `FCM_SERVICE_ACCOUNT`, `HARMONY_PUSH_*`) and `definePushSender`.
- `setPushDevice` sends the app's device to the site when the app starts and after each sign-in or sign-out; `cmsPushDevice`.
- Fixed: editing, deleting, hiding and showing comments (`/comment/edit`, `/delete`, `/status` were taken by `POST /comment`).
- The limits per minute count the client address given by the trusted proxies (`CLIENT_IP_HEADER`, `TRUSTED_PROXY_HOPS`), not `X-Forwarded-For` as the client sent it.
- A `POST` from a page of another site is let through when it carries its own `Authorization: Bearer` token and no cookies; with cookies it is still refused (`forbidden_origin`).
- Scheduled flows run as jobs of lupine.api (Admin > Jobs): one server of the site runs each time. Scheduled pages are published or taken offline when the site is next asked for a page after their time (no job looks for them any more).
- A flow's schedule can be limited to days of the week (`days`) or of the month (`monthDays`, -1 = the last) and given a time zone (`tz`); `every` is 5 to 1440 minutes, counted from midnight. **Upgrade:** a flow with `every` over 1440 now runs daily; give it `at` and `days` or `monthDays` instead.
- Documentation of the HTTP API.
- Code modules in place of the block `Html`: devadmin writes html with its scripts and the parameters it takes (Site › Code modules), pages show it with the block `CodeModule` and fill the parameters in. A value never becomes code: no `{{ }}` in scripts, styles, event attributes (refused when saved and when shown), escaped elsewhere, addresses checked, each value held to its parameter. Versions that never change; another version stands in for one that went wrong, or it is switched off. In exports and packages; `lupineModule()` for scripts; a slot for what the apps show instead.
- Code is the devadmin's (code modules, the head, `.html` root files, steps), also in imports. `.txt`, `.xml` and `.json` root files are sent with a sandbox: no script runs in them. A release target with another address needs its key again.
- Mail: a line break in an address (To, Reply-To, From) is refused; a value of a form (`replyTo: {{input.email}}`) could add headers of its own (Bcc: the site's mail as a relay for spam).
- Sign-in with Apple or Google links to the member with the same email only when that member has shown the email is theirs (a new password by a code sent to it, or an account made by Apple or Google with it). Anyone may sign up with any email and a password; such an account would have got the sign-in of the email's owner and kept its password. Otherwise the answer is `email_not_shown` (set a new password by email first). Apple's email counts only when the token says it is verified.
- Sign-ins: tries are counted before the password or code is checked; 8 wrong ones lock an account for that address only (60 from everywhere), so nobody can lock others out. Email addresses are checked strictly. A new password also ends the push notifications to the devices signed in before. The nonce of a Google token is checked when the app gives it.
- Phone numbers are kept as `+<country><number>`; `MEMBER_PHONE_COUNTRY` for numbers without a country code, `MEMBER_SMS_PER_HOUR` for the whole site.
- On a site without mail, an account whose email nobody showed goes to the one Apple or Google say owns it.
- Mail: a recipient from a form (`{{input.email}}`) is one address, values in the html of a mail are escaped, and the app's own `mail` gets the same checks as `CMS_MAIL`.
- `http.request` checks the address the connection uses (also IPv4 inside IPv6, and names that change their address), never this machine or a private network.
- Uploaded files get 20 random letters in their names; uploads are limited to 200 MB a day for a member or address (`CMS_UPLOAD_MB_PER_DAY`). Tries to guess records by their secret are limited.
- Only devadmin sets release targets and releases to them, writes `.xml` files and the `.json` files of `.well-known` at the root, removes code with an import, and sees the code of steps.
- Pages that follow their data (`live`) no longer take the places of other requests; at most 60 wait from one address.
- Stripe: currencies with three decimals (KWD, BHD, JOD …) are charged in full. RevenueCat: a transfer that names no entitlements moves the roles of `roles`.
- Comments: an approved comment that is changed waits for approval again, a member has one rating for a record, and no answers to hidden comments.
- A record that may not be changed as sent is put back whole. Two flows that write each other's records stop after 20 runs. Tags starting with `=` are guarded in CSV files. Search works on MySQL.
- The address of the site (payments, sitemap) no longer comes from an `X-Forwarded-Host` that a visitor can send.
- App links: values inside the addresses are encoded. The file of a preview pack needs the preview code.
- Apps keep the member's token in the secrets of the device (Keychain, Keystore …); one kept by an older version moves over. Links of pages open only `http(s)`, `mailto`, `tel`, `sms` and the schemes of `allowLinkSchemes`, on phones too.
- The keys of release targets and webhooks are encrypted with `CRYPTO_KEY` in the database.
- Starter site: an event takes no signups after its day by its date, in the page and in the flow; the nightly flow `close-events` is gone.
- Expressions have limits: 200,000 steps each, 1,000,000 for the data of a page, 5,000,000 for a run of a flow, 10,000 characters of source, texts of a million characters. Over it the value is empty and the log says which one. Before, one request with nested lists could hold the server for minutes.
- Only what is written in a page, a flow or a collection is an expression, never data: a `{{ }}` in a record that a List passes to its card stays a text, and a value sent to a flow can't bring operators into a filter (`{ "code": "{{input.code}}" }` with `{ "_neq": "" }` is refused: `bad_filter`).
- The styles of a page are checked when it is saved: names of styles and plain values.
- `plain()` takes the same time for any text.
- Checks of a collection (`rules`, in the designer: Checks): what a record must be, whoever writes it: the checks of flows, some only when a condition is true. A form shows their messages before it sends; one that sends to a flow runs the checks the flow starts with (a condition only with `client: true`). The server runs them all.
- Forms without scripts: `form.values`, `form.errors`, `form.valid` in expressions (a field shown only sometimes is not sent while it is hidden); `readOnly`, `compute`, `optionsFilter` and the events `change` and `blur` of a field; `offWhen` of the send button; the actions `if`, `form.set`, `form.check` (also on the server: `POST /api/cms/data/check`) and `form.reset`.
- `{ _inc: n }` stays between the min and max of its field and never changes a rollup, a computed field or a count of views.
- Asking a flow or a collection only to check is limited to 60 a minute from one address.
- The pages of an app's pack ask for their data by an id (`POST /api/cms/page-data` with `{ plan, path, lang, params }`): the site keeps what each page needs when the pack is made or released, and works out nothing else that a visitor sends. A page whose form can't be sent any more (its flow or collection needs a new value), or that the site doesn't know, answers `page_outdated`: the app shows "This page has a new version" and loads it.
- A pack that is released is checked: the app of its name, its docs, its pictures and its plans.
- A flow that gives a page its data doesn't answer after a check it passed over (checks run when a form is checked or sent): put the condition in an `if`, or the `respond` before the checks.
- The fields of a collection come with a form that sends to a flow only when the visitor may run that flow.
- Fixed: the designer didn't offer the blocks for charts, boards, calendars, schedules, comments, notices, app links and app packs, and showed them as unknown on the canvas.
- **Upgrade:** purchases of the RevenueCat sandbox count only with `NODE_ENV=development` or `sandbox: true`.
- **Upgrade:** an app whose pages open another app's scheme (`weixin://`) calls `allowLinkSchemes('weixin')` (lupine.native.core) once.
- **Upgrade:** a choice with `transitions` is emptied only where its list has `''`.
- **Upgrade:** the block `Html` is gone: make its html a code module and add the block Code module.
- **Upgrade:** build the packs of your apps again (`lupine-cms app-pack build`; format 2). An app with an older pack takes its pages from the server.
- **Upgrade:** the second argument of `map`, `filter`, `find`, `sumOf` and `countOf` is a text in quotes (`"sumOf(rows, 'price * qty')"`), not a value worked out.
- Private files: a picture or file field with `private: true` gives signed addresses that end after an hour or two, only to who may read the field.
- A check for people before new accounts, codes and forms of visitors: `defineHumanCheck`, `turnstile`, `window.cmsHuman`.
- Limits for codes, uploads, comments, mails and tries count over all processes of the server. Where an account signed in lately, it still can while others try its password. A code asked for again while it is good is the same code; 5 wrong tries from one address, 20 from all, 100 a day.
- New limits: changes and deletions of members (60 a minute with the checks), CSV exports (5 a minute, one at a time, sent in parts), mails to addresses that visitors wrote (5 an hour each, `CMS_MAIL_PER_HOUR` 300).
- `POST /member/nonce`: Apple, Google and WeChat sign-ins can be bound to one attempt (`setMemberProof` gives the nonce, `MEMBER_NONCE=required`).
- RevenueCat: with `REVENUECAT_SECRET_KEY` the roles follow what the member really has now. `purchaseId` of `/member/me` is an app user id that nobody can guess.
- Stripe: UGX is charged in full (Stripe takes it with two decimals). WeChat Pay callbacks are checked for the app id too.
- App packs: devices have a table of their own (moved by itself), changes of two processes don't undo each other, packs are unpacked only up to their stated size. The preview code has 6 to 20 letters and digits; one of 4 digits works until it is changed. Only devadmin uploads a pack file.
- Uploads that no record has after a day are named in the log, and deleted with `CMS_UPLOAD_CLEAN=1`.
- A rule of `create` is asked before the hooks run too, so a refused record starts nothing. **Upgrade:** what such a rule asks for must be sent, not filled in by a hook.
- Routes of plugins refuse a POST from a page of another site. **Upgrade:** a route that other sites call says `r.post(path, { crossSite: true }, fn)`.
- Menus with an access of their own are only sent to those. Bookings: a day with more than 200 is counted whole; no times until the resource is chosen (`need`).
- The designer and agents are warned about a public flow that writes the whole input.
- `setCmsServer` refuses `http://` outside of the local network in apps. The static export leaves out names that would leave its folder.

## 1.1.0 — 2026-12-20

- Plugins: `definePlugin` adds data, flow steps, hooks, collections, a setup and routes at the root of the site.
- New `cmsRootRoutes`: the routes of plugins, files at the root, sitemap, RSS and robots.txt.
- Files at the root of the site (such as `app-ads.txt`, `.well-known/security.txt`; `.html` files by devadmin only).
- Code in the head of the web pages (devadmin), set in the site settings.
- New blocks: `Html` (devadmin) and `App links` (store badges, open the app, a QR code on computers; opens the app once per visit).
- New action `theme` (light, dark, as the device, or toggle; `{{theme}}` is the mode shown).
- `go` to `#anchor` or `/page#anchor` scrolls to the block with that anchor.
- Twitter meta tags. The site name is not added to a title that already has it.
- Site settings, exports and static exports carry the new settings.
- **Upgrade:** to use plugins and root files, call `cmsRootRoutes(router)` before your `/api` routes, in place of `cmsSeoRoutes(router)`.

## 1.0.2 — 2026-12-20

- Exported sites on GitHub Pages: an address with a slash at the end (`/en/about/`) shows the page `/en/about`.
- On a page that doesn't exist, the language switch goes to the same address in the other language.

## 1.0.1 — 2026-12-20

- `lupine-cms export --url=<address>`: the exported pages use the address where the files will live (`og:url`, `site.url`); also in the admin's "Export as a static site".
- Without `--site`, `lupine-cms export` asks the local server at `HTTP_PORT` of `.env`, so it works on any port.

## 1.0.0 — 2026-12-20

- App pages: the pages of a site inside an app. A page loads its data before it is shown; the first page loads behind the splash screen.
- `lupine-cms app-pack` builds the site's pages, texts, menus and pictures into a pack (`.lcp`, encrypted with `CMS_PACK_KEY`) that the app carries.
- The site offers newer packs; the app downloads them in parts (Range, SHA-256) and applies them now or at the next start (`--must`: at once). An app only reads packs of its key, and asks for an app update when it can't.
- Site > App packs: build and release on the server, versions with downloads (30-day chart) and the devices using them, rollback as a new version, withdraw, delete, oldest allowed version, files of 10 versions kept, a warning when the key changed.
- Previews on devices with a 4-digit code (`PackPreview` block; wrong codes are limited).
- Devadmin chooses which editors may change app packs; changes go to the audit log (`cms.app-pack.*`).
- `lupine-cms app-pack list` and `rollback`.
- Menus and page parts are shared by the site and the app.
- **Upgrade:** releases now use an access token of the site (`RELEASE_TOKEN` or `--token-file`) or devadmin. `CMS_RELEASE_KEY` is no longer used.

## 0.1.0 — 2026-12-19

- First release: a CMS whose pages are made in a visual designer and rendered by lupine native: on the web (server-rendered first), in the apps and in mini programs.
- Designer: blocks of the designer and of the app, styles per screen width, actions, cards with layouts and swatches.
- Data sources: collections, the app's functions, flows and fixed values; live data sources that reload when a collection changes.
- Collections with access rules and team rules, rollups and computed fields, `_inc`, tags, Markdown fields, search, history, allowed transitions; counts, sums and charts (`aggregate`).
- Members: sign-in, forgotten password by mail, uploads, comments and notices (`notify`, `NoticeBell`, `NoticeList`).
- Flows: checks, records, logic, mail, numbering, requests to other servers; after a write and on a schedule.
- Blocks: Board, Calendar, Schedule, Chart, QrCode; free time slots without overlap; forms that work offline; limits and a honeypot on web forms.
- Media, versions and publishing at a set time.
- Payments: `payment.create`, `definePaymentProvider`, `CMS_PAYMENT`, a mock provider in development.
- SEO: `sitemap.xml`, RSS and meta tags (`cmsSeoRoutes` puts them at the root of the site).
- Packages and releases (`lupine-cms release`), export and import of a site, and the export of a static site (`lupine-cms export`).
- MCP for AI agents; `cmsTestSite` for tests.
- English in the code; other languages are files of keys (`addCmsTexts`, `addCmsAdmin({ lang })`). Language keys ignore case (`zh-CN` is `zh-cn`). The designer follows the browser's language.
