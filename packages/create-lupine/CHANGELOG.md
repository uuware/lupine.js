# Changelog

## 1.3.11 — 2026-12-26

- `--update-version` also brings `lupine.native.plugins` up to date; it was left out without a word.
- New projects ask for lupine.native.core ^1.1.11 and lupine.native.components ^1.1.9 when the npm registry can't be reached.

## 1.3.10 — 2026-12-21

- New projects ask for lupine.cms ^1.2.0 and lupine.api ^1.3.8 when the npm registry can't be reached.
- Doc Starter: a new project no longer has the web analytics script of the template's own demo page. **If you made a project from Doc Starter before, remove the `cloudflareinsights` script from its `web/src/github-pj-name/index.html`.**
- Generated keys use only letters, digits, `-` and `_`, so shells and docker compose read them as they are.
- The server of new projects: cookies are taken from other sites only with `DOMAINS:<app>` or `CORS_HOSTS:<app>` (subdomains by name). `.env` explains `CORS_HOSTS`, `CLIENT_IP_HEADER` and `TRUSTED_PROXY_IPS`.
- Full-stack Starter: a code by mail that activates an account removes the password someone else may have chosen; a new password needs the old one; tries are counted before they are checked and answers don't tell which accounts exist; codes work while the password is locked; limits for new accounts and codes; user names are unique and in lower case; mail needs `SEND_EMAIL_USER` (no default sender); settings and routes that nobody used are gone.
- Full-stack Starter: the code by mail is sent before the answer, so the page says at once when the mail didn't go out (the same for known and unknown addresses).
- Full-stack Note: tries at the same time are limited too. Both full-stack apps keep the session in the secrets of the device.
- CMS Starter: `ADMIN_SESSION_INVALID_BEFORE` ends older sessions of the admin.
- `pg` counts as a database driver: a project that has it doesn't also get `better-sqlite3`.
- New projects: `BIND_IP=127.0.0.1` in `.env.production` (a proxy takes the visitors), `TRUSTED_PROXY_IPS=127.0.0.1`, the developer is `devadmin`.
- Full-stack Starter and CMS Starter: a sign-out ends the session on the server too. The address that gets the contact form is only known to the server (API Settings).

## 1.3.9 — 2026-12-21

- Full-stack Starter: `nodemailer` ^10.6.8 (with `@types/nodemailer` ^8.0.2).

## 1.3.8 — 2026-12-20

- CMS Starter: `cmsRootRoutes` comes before `/api`, so plugins and files at the root of the site work.
- New CMS projects ask for lupine.cms ^1.1.0.

## 1.3.7 — 2026-12-20

- The server of new projects: an app that serves a path of a host uses the host's certificate.
- CMS Starter: `npm run update-docs` uses the port in `.env` (no fixed address); asks for lupine.cms ^1.0.1.

## 1.3.6 — 2026-12-19

- New template: CMS Starter, a site made in the lupine.cms designer, with data and flows, and the same pages as an app.
- CMS Starter: `npm run update-docs` exports the published pages into `docs/` for GitHub Pages; the servers are set in the env files.

## 1.3.5 — 2026-12-13

- New projects get `better-sqlite3` (lupine.api no longer brings a database driver), unless they already have another driver.
- Full-stack Starter: SVG icons instead of the icon font (`icons-font.config.js` and the font files are gone).
- The About pages of the templates name HarmonyOS, WeChat and Douyin.
- Asks for the new package versions (lupine.api 1.3.4, lupine.web 1.3.4, lupine.core 1.1.4, lupine.native.core 1.1.7, lupine.native.components 1.1.5, lupine.press 1.3.4).

## 1.3.4 — 2026-12-12

- Full-stack templates: the sign-in forms pass the form's values to the validation rules (`sameAs` needs them; calling `required(v)` alone was a type error).

## 1.3.3 — 2026-12-12

- The templates use the new icon names of lupine.core 1.1.3.
- Asks for the new package versions and falls back to them without the registry.

## 1.3.2 — 2026-12-06

- New npm scripts in app projects: `build-ios` and `upload-ios` (the `.ipa` for the App Store and TestFlight), `open-ios` and `open-android` (the project in Xcode or Android Studio).
- The `.env` of new projects names the certificate paths `SSL_KEY_PATH` and `SSL_CRT_PATH`, the names the server reads.

## 1.3.1 — 2026-12-06

- First 1.x release: templates for the web, iOS, Android, macOS and Windows, with screenshots: Documentation Starter, CV Starter, App Starter with tabs, App Starter with a side menu, Full-stack Notes and Full-stack Starter.
- The Hello World template is gone.

Earlier versions: see the git history.
