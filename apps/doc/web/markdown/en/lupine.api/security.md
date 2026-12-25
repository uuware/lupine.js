---
title: Security
---

# Security

What lupine.api does for you, what the full-stack templates add, and the keys in `.env` that belong to it.

## Keys and secret files

| Key | Used by | |
| --- | --- | --- |
| `CRYPTO_KEY` | the templates, the settings | encrypts the sessions of users (a new key signs everybody out) and what the admin saves ([below](#what-the-admin-saves-is-encrypted)) |
| `CRYPTO_KEY_OLD` | the settings | the key before a change of `CRYPTO_KEY` (comma separated), so that settings kept with it are still read |
| `ADMIN_USER`, `ADMIN_PASS` | fullstack-starter | the admin of the app; `ADMIN_PASS` is a `scrypt2$...` hash |
| `DEV_ADMIN_USER`, `DEV_ADMIN_PASS` | admin console | the developer; `DEV_ADMIN_PASS` is a `scrypt2$...` hash |
| `DEV_CRYPTO_KEY` | admin console | encrypts its session; without it nobody can sign in there |
| `DEV_TOKEN` | lupine-build, `/debug` | [Overview](overview) |
| `DEV_ENABLE_SHELL`, `DEV_ENABLE_FILES` | admin console | off by default ([Admin console](admin)) |
| `RELEASE_TOKEN` | `lupine-build --deploy` | the key for a server, on the computer that sends ([Deploy](deploy)) |

Make a random key:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Make the hash of a password for `ADMIN_PASS` / `DEV_ADMIN_PASS` (the command is also in the comments of `.env`):

```bash
node -e 'const pwd="YOUR PASSWORD",c=require("crypto"),s=c.randomBytes(16).toString("hex"),k=c.scryptSync(pwd,Buffer.from(s,"hex"),32,{N:16384,r:8,p:1,maxmem:64*1024*1024}).toString("hex");console.log(`scrypt2$${s}$${c.createHash("sha256").update(k).digest("hex")}`)'
```

- create-lupine fills in random keys and hashes of random passwords that nobody knows: make hashes of your own passwords before you sign in.
- Only keys that start with `WEB.` reach the front end. Everything else stays on the server.
- Files with secrets are kept readable by their owner only (mode 0600): `.env` of a new project (create-lupine), the env files and the SSL key that `lupine-build --release` copies, the env files and their backups that a release update writes, the backups and the audit log of the admin console.
- `.env` is in `.gitignore`; `.env.development` and `.env.production` import it and are committed, so they must not hold secrets.

## Passwords

```ts
import { CryptoUtils } from 'lupine.api';

const stored = await CryptoUtils.hashPasswordAsync(password); // "scrypt$<salt>$<hash>"
const valid = await CryptoUtils.verifyPasswordAsync(password, stored); // compared in constant time
```

- scrypt with a random salt (N=16384, r=8, p=1). The `...Async` functions don't block the worker; use them in requests.
- `CryptoUtils.timingSafeEqual(a, b)` compares secrets (codes, tokens) in constant time.
- `hashPasswordLayeredAsync` / `verifyPasswordLayeredAsync` make and check the `scrypt2$` hashes of `.env`. A check returns `{ valid, keyHex }`; the sessions of the admins hold `keyHex`, which the stored hash doesn't reveal.
- Refuse very long passwords before hashing (the templates: at most 256 characters).

## Sessions in the templates

Both full-stack templates keep the session in a token that the server encrypts, and nothing in the database:

```ts
import { CryptoUtils, getSessionExpireDays, isHttpsRequest, isSessionExpired, ServerRequest } from 'lupine.api';

const key = () => process.env['CRYPTO_KEY'] || '';
const days = () => getSessionExpireDays('SESSION_EXPIRE_DAYS', 90);

export const startSession = (req: ServerRequest, user: { id: number; name: string }) => {
  const token = CryptoUtils.encrypt(JSON.stringify({ i: user.id, u: user.name, t: Date.now() }), key());
  req.locals.setCookie('_token', token, { expireDays: days(), path: '/', httpOnly: true, secure: isHttpsRequest(req), sameSite: 'lax' });
  return token;
};

export const sessionOf = (req: ServerRequest) => {
  const token = req.locals.cookies().get('_token', '');
  if (!token || !key()) return null;
  try {
    const s = JSON.parse(CryptoUtils.decrypt(token, key()));
    return isSessionExpired(s.t, days()) ? null : s;
  } catch {
    return null; // not ours, or changed
  }
};
```

- `CryptoUtils.encrypt` is AES-256-CBC with an HMAC-SHA256: a token can't be read or changed without the key.
- The token holds the time of the sign-in, so an old or copied token ends like the cookie does: after `SESSION_EXPIRE_DAYS` (fullstack-note) or `ADMIN_SESSION_EXPIRE_DAYS` (fullstack-starter), 90 days by default.
- fullstack-note also puts a hash of the stored password hash into the token: a new password ends all sessions of before.
- A sign-out ends the session on the server too: the encrypted cookie is remembered as over (`revokeSession`) until it would have ended, so a copy of it is worth nothing. **Account › Sign out the other devices** in the admin ends all other sessions of who is signed in; a change of the two-step sign-in does the same. Your own sessions in a cookie: `revokeSession(kind, session, until)`, `revokeSessionsBefore(kind, who)` and `isSessionRevoked(kind, session, who, started)`.
- fullstack-starter, cms-starter: `ADMIN_SESSION_INVALID_BEFORE` (a time in ms) ends the sessions of `ADMIN_USER` that started before it; `DEV_ADMIN_SESSION_INVALID_BEFORE` does the same for the admin console.
- The cookie `_token` is httpOnly and SameSite=lax; Secure on https, also behind a proxy that sends `X-Forwarded-Proto`.
- Native apps have no cookie store: they get the token in the answer to the sign-in and send it back as `Cookie: _token=...`. The API puts it in the answer only for requests without `Origin`; browsers always send `Origin` with a POST, so scripts of a page never see it.

### Accounts in the templates

- fullstack-note: names of 3 to 50 characters, passwords of 6 to 256. A sign-in answers the same for an unknown name and a wrong password, and takes as long. After five failed sign-ins in a row a name is locked for 15 minutes (table `$__login_failure`, so all workers and restarts know it).
- fullstack-starter: a code by e-mail, to sign in or to set a new password, is good for 30 minutes and five tries, and can be asked for once a minute (10 an hour from one address). The answers don't tell whether an address has an account. More than five wrong passwords lock an account for 15 minutes; a code still works then. Anybody can sign up with any address: the code that activates an account removes its password, unless the same password comes with the code. A new password needs the old one. Mail is sent with `SEND_EMAIL_USER` / `SEND_EMAIL_PASS` (Gmail, an app password).

## The login guard

`loginGuard` counts failed passwords per client address, over all workers (the primary process keeps them):

```ts
import { ApiHelper, CryptoUtils, loginGuard } from 'lupine.api';

api.post('/login', async (req, res) => {
  const { name, password } = readLogin(req);
  if (!(await loginGuard.begin(req, name))) return loginGuard.sendLocked(req, res); // locked: 429
  const user = await findUser(name);
  if (!user || !(await CryptoUtils.verifyPasswordAsync(password, user.password))) {
    return ApiHelper.sendJson(req, res, { status: 'error', message: 'Wrong name or password.' }, 401);
  }
  loginGuard.clear(req, name);
  startSession(req, user);
  return ApiHelper.sendJson(req, res, { status: 'ok' });
});
```

- `begin` counts the try before the password is checked (many at the same time are no more than one after the other), `clear` forgets it after a right one, `undo` takes it back when it was neither right nor wrong.
- `LOGIN_MAX_FAILURES` (5) failures, each less than `LOGIN_LOCK_MINUTES` (10) after the one before, lock that address for `LOGIN_LOCK_MINUTES`. A success forgets those with the same name (give it to `begin`, `clear` and `undo`): an admin who signs in doesn't clear the guesses of somebody else's password.
- Only the address is locked: others can still sign in, and there is no lock per user name (anyone could lock the admin out with it). Sessions that the address already has keep working.
- An IPv6 address counts by its /64 network.
- The admin console, the release endpoints and the `ADMIN_USER` sign-in of fullstack-starter use it.

### Other limits

`sharedLimit` counts what may be done only so often (codes, mails, uploads), over all workers:

```ts
import { sharedLimit } from 'lupine.api';

if (await sharedLimit.over(`code:${phone}`, 5, 3600)) return tooMany(); // the 6th within an hour
const first = await sharedLimit.once(`ticket:${id}`, 600); // true for one caller only
```

`wait` gives the seconds until the next one, `undo` takes one back, a last argument counts amounts (bytes). Several servers (pods) count each for themselves; `SHARED_LIMITS=db` counts in the database.

One address may have 40 requests being processed at the same time in each worker (`MAX_REQUESTS_PER_IP`, 0: no limit), more get 503.

### Behind nginx

Behind a reverse proxy every connection comes from the proxy, so every client would have its address, and one lockout would lock out everybody. `getClientIp(req)` takes the address from a header of the proxy instead, but only when the connection comes from a trusted proxy:

| Key | Default | |
| --- | --- | --- |
| `CLIENT_IP_HEADER` | `x-real-ip` | the header the proxy sets; `x-forwarded-for` (its last address is used); `none`: the address of the connection only |
| `TRUSTED_PROXY_IPS` | loopback and private networks | the addresses of the proxies, comma separated (no networks such as `10.0.0.0/8`: an entry that is no address trusts nobody) |
| `TRUSTED_PROXY_HOPS` | `1` | with `x-forwarded-for`: how many proxies add to it. Client → CDN → load balancer → ingress → server is `3` (the third address from the right is the client's). With fewer addresses in the header the address of the connection is used |

A CDN that sends the address of the client in a header of its own: Akamai `CLIENT_IP_HEADER=true-client-ip`, Cloudflare `cf-connecting-ip`.

nginx must overwrite the header: `proxy_set_header X-Real-IP $remote_addr;` ([Deploy](deploy)). A server in a private network without a proxy: `CLIENT_IP_HEADER=none`, otherwise a client there could choose its address. With a proxy in a network whose other machines are not yours: `TRUSTED_PROXY_IPS` (new projects have `127.0.0.1`; a proxy in front of a container: the address of the gateway, e.g. `172.17.0.1`). The log says at the start where the address comes from, and once when a private address nobody named tells it. `X-Forwarded-Proto` is read only from a trusted proxy too.

Try the lockout on a test server: five wrong passwords lock out your own address for `LOGIN_LOCK_MINUTES`.

## Two-step sign-in

After the password, a code of an authenticator app on the phone (Google Authenticator, Microsoft Authenticator, 1Password …): someone who learns the password can't sign in without the phone. Each admin turns it on for themselves in the admin console, **Account › Two-step sign-in**: scan the QR code, type one code, keep the 10 backup codes (each signs in once without the phone; only their hashes are kept).

- The dev admin's is kept in the app's storage, encrypted with `DEV_CRYPTO_KEY`. Servers in several pods don't share that storage: put the key in the `.env` instead, `DEV_ADMIN_TOTP=<the key in base32>` (the key the page shows).
- A lost phone: a backup code, or `DEV_ADMIN_TOTP=off` in the `.env` of the server (and a restart) turns it off.
- The members of lupine.cms who sign in to the admin (the role `admin`) have theirs in the CMS; with it on, their sign-ins on the site ask for the code too.
- Moving it to another phone, and turning it off, need a code of the one now.
- The code is asked for after a right password only; a wrong code counts as a failed sign-in for the login guard. A code works once.

Your own sign-ins: `secondStep(store, user, code)` after the password, with a store of yours (`get`, `set`; `sealTwoStep` / `openTwoStep` encrypt), and `adminApiHelper.setTwoStepStore(store)` so that the page can turn it on.

## What the admin saves is encrypted

The values in `config.json` (Web Settings, API Settings, the hashes of access tokens), the settings of the backups and the tokens of cloud drives (`.lupine-state`), and in lupine.cms the keys of release targets and of webhooks are encrypted with `CRYPTO_KEY` (`DEV_CRYPTO_KEY` when it isn't set). A copy of these files or of the database doesn't show them without the `.env`; who has the `.env` too can read them, so keep it apart from backups.

- Plain values of an older version are read and encrypted by themselves. An older lupine.api can't read encrypted ones.
- A new `CRYPTO_KEY`: put the old one into `CRYPTO_KEY_OLD`. Without it the settings can't be read; the log names them, and they stay in the file.
- A site that moves to another server takes its `CRYPTO_KEY` along.
- Your own values: `sealValue(value)` and `openValue(text)`.

## POST from other sites

Browsers send cookies with requests from other sites. The templates refuse a POST whose `Origin` is not the site itself or one of its `DOMAINS:`, in the filter of their `/api` router:

```ts
import { ApiHelper, isOwnOrigin } from 'lupine.api';

api.setFilter(async (req, res) => {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS' || isOwnOrigin(req, { corsHosts: true })) return false;
  return ApiHelper.sendJson(req, res, { status: 'error', message: 'Forbidden: invalid request origin.' }, 403);
});
```

`isOwnOrigin(req)`: the `Origin` is the host of the request or one of `DOMAINS:<app>`, or there is none (native apps, programs). A subdomain is another site: name it in `DOMAINS:`, or as `*.example.com`. With `corsHosts` also the hosts of `CORS_HOSTS:<app>`.

### Subdomains of others

`shop.example.com` in `DOMAINS:` also opens the app for `anything.shop.example.com`. When others have subdomains of yours (pages of users, another program), set `STRICT_HOSTS=true`: only the hosts that are named open the app (`*.example.com` for all below), and on https the cookies of the sign-ins are named `__Host-…`, which a subdomain can't set. Everybody signs in again once.

The admin (`/api/admin/*`) takes changes only from its own pages, and sends no CORS headers to other sites.

So: what writes is a POST, and checks the session on the server.

## What the server does

- Security headers and CORS on every answer ([Routes](routes)); WebSockets only from the own site, its `DOMAINS:` or without `Origin` ([Realtime](realtime)).
- Limits of size, count and time per request ([The server](app)).
- Static files only from inside `<app>_web`, links included.
- An error in a handler is answered without its details.
- The pages of the admin run scripts of their own site only (a `Content-Security-Policy` that `AdminFrame` sets): html with a script that got into one doesn't run. A page of yours that loads one from elsewhere: `adminFrameHelper.setScriptSources(['https://cdn.example.com'])` before the frame is made, `false` for no rule.

Helpers for your handlers:

| | |
| --- | --- |
| `resolveSafePath(root, path)` | a path from a user, inside `root`, or `null` |
| `isSafeFilename(name)` | no `..`, no `/`, `\`, control or reserved characters |
| `isSafeSqlIdentifier(name)` | a table or column name |
| `await validateTargetUrl(url)` | before the server fetches a URL for a user: `{ valid, error }`, no private or loopback addresses |
| `await fetchPublic(url, { method, headers, body, timeout, maxBytes })` | the request itself: only to the public internet, checked with the address that the connection uses; no redirects, 1 MB and 10 seconds unless you say otherwise |
| `looksLikeFile('png', data)` | the content starts as such a file does; `parseFormData(req, body, { checkContent: true })` refuses files that aren't what the browser says |
| `sanitizeSvgContent(svg)` | an uploaded SVG, cleaned before it is served; `{ inline: true }` when it goes into a page |

See also: [Admin console](admin), [Deploy](deploy).
