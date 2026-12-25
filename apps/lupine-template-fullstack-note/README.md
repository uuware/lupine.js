# Full-stack Notes

An app for iOS, Android, macOS, Windows and the web (lupine.native) with accounts and notes kept in the database of its server: the web site that serves the web version of the app (lupine.web), and the API (lupine.api).

<!-- screenshots macos=1 windows=17 web=/ ios=1,22 android=4,8 -->
<table>
  <tr><th>macOS</th><th>Windows</th><th>Web</th></tr>
  <tr><td><a href="docs/macos-1-home.png"><img src="docs/macos-1-home.png" width="253" alt="macOS"></a></td><td><a href="docs/windows-17-notes.png"><img src="docs/windows-17-notes.png" width="253" alt="Windows"></a></td><td><a href="docs/web-1.png"><img src="docs/web-1.png" width="253" alt="Web"></a></td></tr>
</table>
<table>
  <tr><th colspan="2">iOS</th><th colspan="2">Android</th></tr>
  <tr><td><a href="docs/ios-1-home.png"><img src="docs/ios-1-home.png" width="183" alt="iOS"></a></td><td><a href="docs/ios-22-home-dark.png"><img src="docs/ios-22-home-dark.png" width="183" alt="iOS"></a></td><td><a href="docs/android-4-chinese.png"><img src="docs/android-4-chinese.png" width="183" alt="Android"></a></td><td><a href="docs/android-8-components.png"><img src="docs/android-8-components.png" width="183" alt="Android"></a></td></tr>
</table>
<!-- /screenshots -->

| Part | |
| --- | --- |
| `app/` | the app: tabs, a side menu, a list, the notes of the user (`/notes`), sign-in and new accounts (`/login`), settings (theme, language, the server), components, inbox, details. Its settings: `lupineNative` in `app/package.json`; the client of the API: `app/src/shell/api.ts`; the Chinese and Japanese texts: `app/src/shell/locales` |
| `web/` | the site: `web/src/index.tsx` imports the web version of the app (one bundle) and keeps it in the frame of its router; the server renders the page of the address (with the theme and the language of the cookies); pages of the site itself go into that router |
| `api/` | the API: routes in `api/src/service/api.ts`; accounts and sessions in `user-api.ts`, notes in `notes-api.ts`, the tables in `db.ts` |
| `api/resources/` | the tables as SQL (`install.sqlite.sql`, `install.mysql.sql`), for a database made by hand; copied to `data/resources` of the build |
| `lupine.json` | what `npm run dev` builds; `"nativeApp": "app"` and `"nativeOut": "dist/native"` for `lupine-native` |

## First start

1. In `.env`: `CRYPTO_KEY`, the key of the sessions (create-lupine fills in a random one; to make one: `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`). Without it the API answers every sign-in with the code `no_crypto_key`, and the app says so. A new key signs everybody out.
2. `npm run dev` with `lupine-template-fullstack-note` in `APPS` and a `DOMAINS:lupine-template-fullstack-note=...` line (empty in a new project: the app gets every host), then open the site (`http://lupine-template-fullstack-note.app.localhost:<HTTP_PORT>/`), Me → Sign in → Create a new account.
3. Nothing to install: the API creates its tables when they are first needed, in the database of the app (`DB_TYPE` of `.env`; sqlite by default: `sqlite3.db` in `dist/server_root/lupine-template-fullstack-note_data`). For MySQL / MariaDB too; another database: create them from `api/resources/install.*.sql`.

Optional in `.env`: `SESSION_EXPIRE_DAYS` (90 by default).

## The apps

In a project of create-lupine (and in the repository of this template) the same is in the scripts: `npm run run-mac`, `run-ios`, `run-android`, `run-exe`; `build-android` (the apk for the store), `bump` (the next version), `icons` (the icons of the site from the icon of the app), `release` (a folder for the server).

```bash
npm run native -- macos   --app=lupine-template-fullstack-note --run
npm run native -- ios     --app=lupine-template-fullstack-note --run
npm run native -- android --app=lupine-template-fullstack-note --run
npm run native -- windows --app=lupine-template-fullstack-note --run
npm run native -- web     --app=lupine-template-fullstack-note --watch   # the app alone, as a static page
npm run native -- test macos --app=lupine-template-fullstack-note        # app/src/index.test.tsx
# the apps for the stores, which call your server (WEB.API_BASE_URL of .env.mobile)
npm run native -- android --app=lupine-template-fullstack-note --release --env=.env.mobile
npm run native -- ios     --app=lupine-template-fullstack-note --release --env=.env.mobile
```

The builds are in `dist/native/lupine-template-fullstack-note-app/<platform>`. The test needs no server: it calls an address where nobody answers, then a fake of the API.

## The address of the API

The native apps call `WEB.API_BASE_URL` of the env file they are built with (`--env=`; `.env.development` by default, `.env.production` with `--release`), or `lupine-template-fullstack-note.WEB.API_BASE_URL` for this app alone. Put the address of your server (`https://example.com/`) into `.env.mobile` and build the apps for the stores with `--release --env=.env.mobile`: it imports `.env`, and the site, built with `.env.production`, doesn't use it. The key goes into the bundle, so it is public.

Without it the app calls `http://lupine-template-fullstack-note.app.localhost:<WEB.API_PORT>`: the server of `npm run dev` on the same computer. The Android emulator uses `http://10.0.2.2:<WEB.API_PORT>` instead. The server finds the app by the host name, so add `lupine-template-fullstack-note.app.localhost` and `10.0.2.2` to its `DOMAINS:` line, unless that line is empty or `*`. A phone needs an address of the computer in the network. Settings shows the address the app uses. Release builds for Android refuse plain `http://`.

In the browser the app always calls the site it comes from, and `WEB.API_BASE_URL` is not used.

| Route | |
| --- | --- |
| `POST /api/register` | `{ username, password }`: a new account, signed in at once |
| `POST /api/login` | `{ username, password }` |
| `POST /api/logout` | the browser forgets the cookie |
| `GET /api/me` | who is signed in |
| `GET /api/notes?before=<id>` | the notes of the user, newest first, 100 at a time (`more`: there are older ones; `before`: the id of the last one shown) |
| `POST /api/notes/add` | `{ text }` |
| `POST /api/notes/update` | `{ id, text }` (in `api.updateNote` of the app; the page has no editing) |
| `POST /api/notes/delete` | `{ id }` |

Every answer is `{ status: 'ok' | 'error', code, message }`, with an HTTP status that fits (400, 401, 404, 409, 429, 500). The message is English, for logs and curl; the app shows its own text for each code (`messageOf` in `app/src/shell/api.ts`, in the languages of `app/src/shell/locales`), and `offline` when the server isn't reached.

## Sessions and security

- User names: 3 to 50 characters (letters, digits, `_ . @ -`), kept in lower case. Passwords: 6 to 256 characters, kept as a salted scrypt hash (`CryptoUtils.hashPassword` of lupine.api) and compared in constant time.
- A sign-in answers the same for an unknown name and a wrong password (`login_failed`), and takes as long. A new account has to tell that a name is taken.
- After five failed sign-ins in a row a name can't sign in for 15 minutes (`too_many_attempts`). The failures are kept in the database (`$__login_failure`), for every name tried, so the brake works across worker processes and restarts and doesn't tell which names have an account. Someone could keep an account locked this way, and nothing limits new accounts: limit the requests to `/api/login` and `/api/register` in front of the server too (nginx: `limit_req`).
- The session is a token encrypted with `CRYPTO_KEY` (AES-256 and an HMAC): the id and the name of the user, the time of the sign-in, and a hash of the stored password hash, so a new password ends every session of before. It expires after `SESSION_EXPIRE_DAYS`.
- In the browser the API sets the httpOnly cookie `_token` (SameSite=lax; Secure on https, also behind a proxy that sends `X-Forwarded-Proto`), so the scripts of the page never hold the token.
- A native app has no cookie store. It keeps the token from the sign-in answer in the secrets of the device (Keychain, Keystore …; `keptSecret`) and sends it as `Cookie: lang=...; _token=...`. The API puts the token in the answer only for requests without `Origin`, which browsers always send with a POST, so a script in a page can't get it from there either. Signing out removes it from the device and calls `/api/logout`; the token itself is valid until it expires or the password changes.
- What writes is a POST. A POST with the `Origin` of another site is refused (`forbidden_origin`); the apps send no `Origin`, so they pass, and browsers are still checked. The notes need a session.
- Every query of the notes has the id of the user in its `WHERE`, so nobody reaches the notes of another user, not even with their ids. A note has 1 to 2000 characters, a user at most 500 notes.
- An error of the server (the database ...) is logged and answered with `server_error`, without its details.

See [Getting started](https://uuware.github.io/lupine.js/en/native/started).
