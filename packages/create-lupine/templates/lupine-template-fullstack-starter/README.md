# Full-stack Starter

One app for iOS, Android, macOS, Windows and the web (lupine.native), a web site that serves the web version of it with admin pages (lupine.web), and an API with a database (lupine.api).

<!-- screenshots macos=1 windows=13 web=/ ios=1,11 android=11,13 -->
<table>
  <tr><th>macOS</th><th>Windows</th><th>Web</th></tr>
  <tr><td><a href="docs/macos-1-home.png"><img src="docs/macos-1-home.png" width="253" alt="macOS"></a></td><td><a href="docs/windows-13-signed-in.png"><img src="docs/windows-13-signed-in.png" width="253" alt="Windows"></a></td><td><a href="docs/web-1.png"><img src="docs/web-1.png" width="253" alt="Web"></a></td></tr>
</table>
<table>
  <tr><th colspan="2">iOS</th><th colspan="2">Android</th></tr>
  <tr><td><a href="docs/ios-1-home.png"><img src="docs/ios-1-home.png" width="183" alt="iOS"></a></td><td><a href="docs/ios-11-dark.png"><img src="docs/ios-11-dark.png" width="183" alt="iOS"></a></td><td><a href="docs/android-11-dark.png"><img src="docs/android-11-dark.png" width="183" alt="Android"></a></td><td><a href="docs/android-13-signed-in.png"><img src="docs/android-13-signed-in.png" width="183" alt="Android"></a></td></tr>
</table>
<!-- /screenshots -->

| Part | |
| --- | --- |
| `app/` | the app: stories (list, search, story page), sign-in with a password or a code by e-mail, registration, new password, the user's pages (mine, favorites, profile, contact), settings (theme, English / Chinese), about. Its settings: `lupineNative` in `app/package.json`; the Chinese texts: `app/src/shell/texts.ts` |
| `web/` | the site: every address is the web version of the app, rendered on the server (`web/src/index.tsx`) |
| `/admin` | the admin pages, an entry of their own in `lupine.json` (`web/src/admin`): an admin of the app sees Site (stories, users, the website); the developer (`DEV_ADMIN_USER` / `DEV_ADMIN_PASS`) sees the tools too (database, logs, settings) |
| `api/` | the API: routes in `api/src/service/api.ts`; sign-in, codes and profile in `user-api.ts`; `admin-api.ts`, `contact-api.ts` |
| `lupine.json` | what `npm run dev` builds; `"nativeApp": "app"` and `"nativeOut": "dist/native"` for `lupine-native` |

The stories are sample data (`app/src/shell/stories.ts`), and the favorites are kept on the device for each user; a real app gets both from its API.

## First start

1. In `.env`: `CRYPTO_KEY`, `ADMIN_USER` / `ADMIN_PASS`, `DEV_ADMIN_USER` / `DEV_ADMIN_PASS`, and for mail `SEND_EMAIL_USER` / `SEND_EMAIL_PASS`. The two passwords are hashes: create-lupine fills in hashes of random passwords that nobody knows, so make hashes of yours with the command in the comment above them.
2. `npm run dev` with `lupine-template-fullstack-starter` in `APPS` and a `DOMAINS:lupine-template-fullstack-starter=...` line, then open `/admin`, sign in as `DEV_ADMIN_USER` and create the tables from `api/resources/install.sqlite.sql` (or `install.mysql.sql`).
3. Sign in at `/login` as `ADMIN_USER`: Mine then shows "Admin pages" (`/admin`). The contact form sends to the address in Settings > API settings of `/admin` (sign in there as `DEV_ADMIN_USER`).

## The apps

In a project of create-lupine (and in the repository of this template) the same is in the scripts: `npm run run-mac`, `run-ios`, `run-android`, `run-exe`; `build-android` (the apk for the store), `bump` (the next version), `icons` (the icons of the site from the icon of the app), `release` (a folder for the server).

```bash
npm run native -- macos   --app=apps/lupine-template-fullstack-starter --run
npm run native -- ios     --app=apps/lupine-template-fullstack-starter --run
npm run native -- android --app=apps/lupine-template-fullstack-starter --run
npm run native -- windows --app=apps/lupine-template-fullstack-starter --run
npm run native -- web     --app=apps/lupine-template-fullstack-starter --watch   # the app alone, as a static page
npm run native -- test macos --app=apps/lupine-template-fullstack-starter        # app/src/index.test.tsx
# the apps for the stores, which call your server (WEB.API_BASE_URL of .env.mobile)
npm run native -- android --app=apps/lupine-template-fullstack-starter --release --env=.env.mobile
```

The builds are in `dist/native/lupine-template-fullstack-starter-app/<platform>`.

## The address of the API

The native apps call `WEB.API_BASE_URL` of the env file they are built with (`--env=`; `.env.development` by default, `.env.production` with `--release`), or `lupine-template-fullstack-starter.WEB.API_BASE_URL` for this app alone. Put the address of your server (`https://example.com/`) into `.env.mobile` and build the apps for the stores with `--release --env=.env.mobile`: it imports `.env`, and the site, built with `.env.production`, doesn't get the address. The key goes into the bundle, so it is public.

Without it the app calls `http://lupine-template-fullstack-starter.app.localhost:<WEB.API_PORT>`: the server of `npm run dev` on the same computer. The Android emulator uses `http://10.0.2.2:<WEB.API_PORT>` instead. The server finds the app by the host name, so add `lupine-template-fullstack-starter.app.localhost` and `10.0.2.2` to its `DOMAINS:` line, unless that line is empty (as in a new project: the app gets every host) or `*`. A phone needs an address of the computer in the network. Settings shows the address the app uses. Release builds for Android refuse plain `http://`.

In the browser the app always calls the site it comes from, and `WEB.API_BASE_URL` is not used.

## Sessions and security

- In the browser the API sets the httpOnly cookie `_token` when you sign in, so the scripts of the page never hold the token.
- A native app has no cookie store. It keeps the token from the sign-in answer in the secrets of the device (Keychain, Keystore …; `keptSecret`) and sends it as `Cookie: _token=...`. The API puts the token in the answer only for requests without `Origin`, which browsers always send with a POST, so a script in a page can't get it from there either. Signing out removes it and calls `/api/logout`.
- The admin pages are web only. On a phone "Admin pages" opens the site in the browser, where you sign in again.
- A session lasts `ADMIN_SESSION_EXPIRE_DAYS` of `.env` (90 days without it): the token carries its sign-in time and the API checks it, so a copied token ends too. A new password ends all sessions of before.
- Writing routes are POST only and check the session. Uploads check the type and the size. A code by e-mail can be asked for once a minute and is good for 30 minutes and five tries; one that activates an account removes the password it was made with, unless that password comes with the code (anybody can sign up with any address). A new password in the profile needs the old one; the answers to asking for a code and to setting a new password don't tell whether the address has an account. The contact form takes five messages an hour from an address (per worker process, so limit it in front of the server too).
- Requests from native apps have no `Origin` header, so the CSRF check of the API lets them through. It still checks browsers.

## Dropped from the web-only version

- `/demo`: the demos of lupine.web.components are still at `/admin/demo`.
- The demo pages of nested frames (`/frame1`, `/frame2`, `/page1`, `/page2`, `/user1`).
- The lupine.web user pages (`/user/...`, `/login-code`, `/reset-pw`) and the copies in Chinese (`login-zh.tsx` and the others). The app has these pages now, with the Chinese texts in `app/src/shell/texts.ts`.
- The icon font (`web/icons-font.config.js`): all icons are SVG paths now, `lupine.core/icons` (`<Icon name={icons.x} />`) and a small set in the admin pages of lupine.api.
