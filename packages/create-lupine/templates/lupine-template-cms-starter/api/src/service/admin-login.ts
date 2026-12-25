import { ServerResponse } from 'http';
import {
  adminApiHelper,
  ApiHelper,
  AppAdminHookCheckLoginProps,
  AppAdminHookEndOthersProps,
  AppAdminHookLogoutProps,
  AppAdminHookSetCookieProps,
  CryptoUtils,
  DEV_ADMIN_PASS_KEY_NAME,
  DEV_ADMIN_SESSION_INVALID_BEFORE_KEY_NAME,
  DEV_ADMIN_USER_KEY_NAME,
  getSessionExpireDays,
  isHttpsRequest,
  isSessionExpired,
  isSessionRevoked,
  revokeSession,
  revokeSessionsBefore,
  ServerRequest,
} from 'lupine.api';

// The editor of the site signs in at /admin with ADMIN_USER and ADMIN_PASS of .env (ADMIN_PASS: a scrypt2$… hash, never
// the password itself). An app with accounts of its own puts its check here instead (these hooks), the CMS asks
// lupine.api's admin. The developer (DEV_ADMIN_USER / DEV_ADMIN_PASS) edits pages too, and has the tools of the server.
// The session is the cookie _token, encrypted with CRYPTO_KEY; it holds a key made from the password, so a new
// ADMIN_PASS ends the sessions of the old one. The login form, its brake (failed tries) and the cookie of the developer
// are those of lupine.api (/api/admin/auth); these hooks are the app's part.

const COOKIE = '_token';
const EXPIRE_DAYS = 'ADMIN_SESSION_EXPIRE_DAYS';

type Session = { u: string; t: 'admin'; h: string; l: number };

const setCookie = (req: ServerRequest, value: string, days: number) =>
  req.locals.setCookie(COOKIE, value, { expireDays: days, path: '/', httpOnly: true, secure: isHttpsRequest(req), sameSite: 'lax' });

const answer = (u: string) => ({ status: 'ok', message: 'Signed in.', appLogin: 1, user: { nickname: u, admin: '1', u, t: 'admin' } });

/** the session of the cookie, when it is still that of ADMIN_USER / ADMIN_PASS (or of the developer) */
export const siteAdmin = async (req: ServerRequest): Promise<Session | null> => {
  const key = process.env['CRYPTO_KEY'];
  const token = req.locals.cookies().get(COOKIE, '');
  if (!key || !token) return null;
  const s = adminApiHelper.decryptJson(token, key) as Session | undefined;
  if (!s || s.t !== 'admin' || !s.u || !s.h || isSessionExpired(s.l, getSessionExpireDays(EXPIRE_DAYS))) return null;
  const dev = String(s.h).startsWith('dev:');
  // ADMIN_SESSION_INVALID_BEFORE (DEV_ADMIN_SESSION_INVALID_BEFORE) of .env, a time in ms: sessions of before are over
  const before = Number(process.env[dev ? DEV_ADMIN_SESSION_INVALID_BEFORE_KEY_NAME : 'ADMIN_SESSION_INVALID_BEFORE'] || 0);
  if (before > 0 && !(Number(s.l) >= before)) return null;
  const user = process.env[dev ? DEV_ADMIN_USER_KEY_NAME : 'ADMIN_USER'] || '';
  const pass = process.env[dev ? DEV_ADMIN_PASS_KEY_NAME : 'ADMIN_PASS'] || '';
  const ok = user && pass && adminApiHelper.timingSafeEqual(String(s.u), user) && CryptoUtils.verifyPasswordLayeredKey(dev ? s.h.slice(4) : s.h, pass);
  // signed out (here, a copy of the cookie is over too), or ended from another device
  return ok && !(await isSessionRevoked(dev ? 'dev' : 'admin', s, s.u, s.l)) ? s : null;
};

/** after a sign-in (also the developer's, with 'dev:' before the key) */
const hookSetCookie: AppAdminHookSetCookieProps = async (req, res, username, keyHex) => {
  const key = process.env['CRYPTO_KEY'];
  if (!key || !username || !keyHex) return {};
  const session: Session = { u: username, t: 'admin', h: keyHex, l: Date.now() };
  setCookie(req, CryptoUtils.encrypt(JSON.stringify(session), key), getSessionExpireDays(EXPIRE_DAYS));
  return answer(username);
};

/** without a name: is the cookie a session? With a name and password: the sign-in of the editor */
const hookCheckLogin: AppAdminHookCheckLoginProps = async (req: ServerRequest, res: ServerResponse, username: string, password: string, sendResponse: boolean) => {
  if (!username || !password) {
    // the session check (of every call of the admin): nothing is sent; the user goes into the answer of /api/admin/auth,
    // whose user.admin the admin pages look for
    const s = await siteAdmin(req);
    return s ? answer(s.u).user : false;
  }
  const user = process.env['ADMIN_USER'] || '';
  const pass = process.env['ADMIN_PASS'] || '';
  if (!user || !pass || password.length > 256 || !adminApiHelper.timingSafeEqual(username, user)) return false;
  const check = await CryptoUtils.verifyPasswordLayeredAsync(password, pass);
  if (!check.valid || !check.keyHex) return false;
  const response = await hookSetCookie(req, res, username, check.keyHex);
  if (sendResponse) ApiHelper.sendJson(req, res, response);
  return true;
};

const hookLogout: AppAdminHookLogoutProps = async (req) => {
  const s = await siteAdmin(req);
  if (s) await revokeSession(s.h.startsWith('dev:') ? 'dev' : 'admin', s, s.l + getSessionExpireDays(EXPIRE_DAYS) * 86400000);
  setCookie(req, '', 0);
};

/** Account › "Sign out the other devices": this session goes on, as one of now */
const hookEndOthers: AppAdminHookEndOthersProps = async (req, res) => {
  const s = await siteAdmin(req);
  if (!s || s.h.startsWith('dev:')) return false;
  await revokeSessionsBefore('admin', s.u);
  await hookSetCookie(req, res, s.u, s.h);
  return true;
};

export const useSiteAdminLogin = () => {
  adminApiHelper.setAppAdminHookSetCookie(hookSetCookie);
  adminApiHelper.setAppAdminHookCheckLogin(hookCheckLogin);
  adminApiHelper.setAppAdminHookLogout(hookLogout);
  adminApiHelper.setAppAdminHookEndOthers(hookEndOthers);
};
