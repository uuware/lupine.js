import { ServerResponse } from 'http';
import { CryptoUtils, getSessionExpireDays, isHttpsRequest, isSessionExpired, isSessionRevoked, Logger, revokeSession, ServerRequest } from 'lupine.api';
import { body, fail, ok } from './answer';
import { db, insertedId, now } from './db';

// Accounts and sessions.
//
// The password is kept as a salted scrypt hash (CryptoUtils.hashPassword: "scrypt$<salt>$<hash>") and compared in
// constant time (CryptoUtils.verifyPassword). A sign-in answers the same for an unknown user name and a wrong password,
// and takes as long (an unknown name is checked against a hash of nothing).
//
// The session is a token encrypted with CRYPTO_KEY of .env (AES-256 and an HMAC: it can't be read or changed without
// the key). It holds the id and the name of the user, the time of the sign-in, and a hash of the stored password hash,
// so a new password ends every session of before. A browser gets it as the httpOnly cookie _token; an app (iOS, Android,
// macOS, Windows: no cookie store) in the answer, and sends it back as the cookie itself. Browsers send Origin with
// every POST and the apps don't, so the token is in the answer only without Origin: a script in a page never sees it.

const logger = new Logger('user-api');

export const COOKIE = '_token';
const NAME_RE = /^[a-z0-9_.@-]{3,50}$/;
const PASSWORD_MIN = 6;
const PASSWORD_MAX = 256;
// failed sign-ins of a user name: after MAX_FAILURES in a row, none for LOCK_MINUTES after the last one. Kept in the
// database, so every worker process and a restart know them; for every name, known or not, so the brake doesn't tell
// which names have an account. Limit the requests in front of the server, too (nginx: limit_req).
const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;
const LOCK_MS = LOCK_MINUTES * 60 * 1000;
// SESSION_EXPIRE_DAYS of .env, 90 days by default
const expireDays = () => getSessionExpireDays('SESSION_EXPIRE_DAYS', 90);

/** a user name as it is kept: without spaces around it, in lower case ("Ada" and "ada" are one account) */
const normalName = (value: unknown) => (typeof value === 'string' ? value.trim().toLowerCase() : '');
const validPassword = (value: unknown): value is string => typeof value === 'string' && value.length >= PASSWORD_MIN && value.length <= PASSWORD_MAX;

// an unknown name is checked against this, so that it takes as long as a wrong password
const NOBODY = CryptoUtils.hashPassword(CryptoUtils.randomString(16));

export type SessionUser = { id: number; username: string };
type Account = { id: number; username: string; password: string };
type Token = { i: number; u: string; t: number; h: string };

const cryptoKey = () => process.env['CRYPTO_KEY'] || '';

/** No CRYPTO_KEY in .env: sessions can't be made or read. Answers that and returns true. */
export const noCryptoKey = (req: ServerRequest, res: ServerResponse) => {
  if (cryptoKey()) return false;
  logger.error('CRYPTO_KEY is not set in .env: no sign-in is possible');
  return fail(req, res, 500, 'no_crypto_key', 'The server has no CRYPTO_KEY in its .env.');
};

/** a hash of the stored password hash: a new password changes it */
const passwordStamp = (a: Account) => CryptoUtils.sha256(`${a.id}:${a.username}:${a.password}`);

const startSession = (req: ServerRequest, res: ServerResponse, a: Account, code: string, message: string) => {
  const token: Token = { i: a.id, u: a.username, t: Date.now(), h: passwordStamp(a) };
  const encrypted = CryptoUtils.encrypt(JSON.stringify(token), cryptoKey());
  req.locals.setCookie(COOKIE, encrypted, { expireDays: expireDays(), path: '/', httpOnly: true, secure: isHttpsRequest(req), sameSite: 'lax' });
  return ok(req, res, code, message, { user: { id: a.id, username: a.username }, token: req.headers.origin ? undefined : encrypted });
};

/** The user of the session (the cookie _token), or null: none, not ours, too old, an account that is gone, a new password. */
export const sessionUser = async (req: ServerRequest): Promise<SessionUser | null> => {
  const encrypted = req.locals.cookies().get(COOKIE, '');
  if (!encrypted || !cryptoKey()) return null;
  let token: Token;
  try {
    token = JSON.parse(CryptoUtils.decrypt(encrypted, cryptoKey()));
  } catch {
    return null;
  }
  if (!token || !Number.isInteger(token.i) || typeof token.u !== 'string' || typeof token.h !== 'string' || isSessionExpired(token.t, expireDays())) return null;
  if (await isSessionRevoked('note', token, String(token.i), token.t)) return null; // signed out: a copy of it is over too
  const [a] = await (await db()).select<Account>('SELECT id, username, password FROM $__account WHERE id = ?', [token.i]);
  if (!a || a.username !== token.u || !CryptoUtils.timingSafeEqual(passwordStamp(a), token.h)) return null;
  return { id: Number(a.id), username: a.username };
};

/** The user of the session, or answers not_signed_in (or no_crypto_key) and returns null. */
export const needSession = async (req: ServerRequest, res: ServerResponse): Promise<SessionUser | null> => {
  if (noCryptoKey(req, res)) return null;
  const user = await sessionUser(req);
  if (!user) fail(req, res, 401, 'not_signed_in', 'Not signed in.');
  return user;
};

// ---- the brake on failed sign-ins

let cleaned = 0;
const changed = (r: any) => Number(r?.[0]?.changes ?? r?.[0]?.affectedRows ?? r?.changes ?? r?.affectedRows ?? 0);
/**
 * Before a password is checked: counts the try as a failure (a right password forgets them all), in one step of the
 * database, so that many tries at the same time are no more than one after the other. The minutes until the name may
 * try again, or 0: it may.
 */
const beginTry = async (username: string): Promise<number> => {
  const d = await db();
  const at = Date.now();
  // a failure long after the last one starts counting again
  await d.execute('DELETE FROM $__login_failure WHERE username = ? AND last_at < ?', [username, at - LOCK_MS]);
  const count = async () => changed(await d.execute('UPDATE $__login_failure SET failures = failures + 1, last_at = ? WHERE username = ? AND failures < ?', [at, username, MAX_FAILURES]));
  if (!(await count())) {
    try {
      await d.execute('INSERT INTO $__login_failure (username, failures, last_at) VALUES (?, ?, ?)', [username, 1, at]);
    } catch {
      // there is one: locked, or another request inserted it just now
      if (!(await count())) {
        const [row] = await d.select('SELECT last_at FROM $__login_failure WHERE username = ?', [username]);
        return Math.max(1, Math.ceil((Number(row?.last_at || at) + LOCK_MS - at) / 60000));
      }
    }
  }
  // the names nobody tried for a while (now and then)
  if (at - cleaned > LOCK_MS) {
    cleaned = at;
    await d.execute('DELETE FROM $__login_failure WHERE last_at < ?', [at - LOCK_MS]);
  }
  return 0;
};

// ---- the routes

/** POST /api/register { username, password }: a new account, signed in at once */
export const register = async (req: ServerRequest, res: ServerResponse) => {
  if (noCryptoKey(req, res)) return true;
  const data = body(req);
  if (!data) return fail(req, res, 400, 'bad_request', 'Wrong data.');
  const username = normalName(data.username);
  if (!NAME_RE.test(username)) return fail(req, res, 400, 'bad_username', 'User name: 3 to 50 characters (letters, digits, _ . @ -).');
  if (!validPassword(data.password)) return fail(req, res, 400, 'bad_password', `Password: ${PASSWORD_MIN} to ${PASSWORD_MAX} characters.`);
  const d = await db();
  const taken = () => fail(req, res, 409, 'username_taken', 'This user name is taken.');
  if ((await d.select('SELECT id FROM $__account WHERE username = ?', [username])).length) return taken();
  const password = await CryptoUtils.hashPasswordAsync(data.password);
  let id: number;
  try {
    id = insertedId(await d.execute('INSERT INTO $__account (username, password, created_at) VALUES (?, ?, ?)', [username, password, now()]));
  } catch (e) {
    // UNIQUE: registered by another request at the same moment
    if ((await d.select('SELECT id FROM $__account WHERE username = ?', [username])).length) return taken();
    throw e;
  }
  if (!Number.isInteger(id) || id <= 0) {
    const [row] = await d.select('SELECT id FROM $__account WHERE username = ?', [username]);
    id = Number(row.id);
  }
  logger.info(`new account ${id}`);
  return startSession(req, res, { id, username, password }, 'registered', 'Account created.');
};

/** POST /api/login { username, password } */
export const login = async (req: ServerRequest, res: ServerResponse) => {
  if (noCryptoKey(req, res)) return true;
  const data = body(req);
  if (!data) return fail(req, res, 400, 'bad_request', 'Wrong data.');
  const username = normalName(data.username);
  const password = data.password;
  const failed = () => fail(req, res, 401, 'login_failed', 'Wrong user name or password.');
  // such a name has no account, and a password that long is never checked (scrypt of megabytes)
  if (!NAME_RE.test(username) || typeof password !== 'string' || !password || password.length > PASSWORD_MAX) return failed();
  const minutes = await beginTry(username);
  if (minutes) return fail(req, res, 429, 'too_many_attempts', `Too many failed sign-ins. Try again in ${minutes} minutes.`, { minutes });
  const d = await db();
  const [a] = await d.select<Account>('SELECT id, username, password FROM $__account WHERE username = ?', [username]);
  const valid = await CryptoUtils.verifyPasswordAsync(password, a ? String(a.password) : NOBODY);
  if (!a || !valid) return failed();
  await d.execute('DELETE FROM $__login_failure WHERE username = ?', [username]);
  return startSession(req, res, { id: Number(a.id), username: a.username, password: String(a.password) }, 'signed_in', 'Signed in.');
};

/** POST /api/logout: the session ends here too, not only in the browser (or the app) that forgets it */
export const logout = async (req: ServerRequest, res: ServerResponse) => {
  try {
    const token: Token = JSON.parse(CryptoUtils.decrypt(req.locals.cookies().get(COOKIE, ''), cryptoKey()));
    await revokeSession('note', token, token.t + expireDays() * 86400000);
  } catch {
    // no session of ours
  }
  req.locals.setCookie(COOKIE, '', { expireDays: -1, path: '/', httpOnly: true, secure: isHttpsRequest(req), sameSite: 'lax' });
  return ok(req, res, 'signed_out', 'Signed out.');
};

/** GET /api/me: who is signed in */
export const me = async (req: ServerRequest, res: ServerResponse) => {
  const user = await needSession(req, res);
  return user ? ok(req, res, 'ok', 'Signed in.', { user }) : true;
};
