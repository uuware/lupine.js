import crypto from 'crypto';
import type { TwoStepStore } from './admin-two-step';
import path from 'path';
import { ServerResponse } from 'http';
import {
  ApiHelper,
  AppCacheGlobal,
  AppCacheKeys,
  CryptoUtils,
  ILoginGuard,
  LoginGuardStore,
  Logger,
  ServerRequest,
  getAppCache,
  getClientIp,
  ipLimitKey,
  langHelper,
} from 'lupine.api';
import {
  DEV_ADMIN_CRYPTO_KEY_NAME,
  DEV_ADMIN_PASS_KEY_NAME,
  DEV_ADMIN_SESSION_EXPIRE_DAYS_KEY_NAME,
  DEV_ADMIN_SESSION_INVALID_BEFORE_KEY_NAME,
  DEV_ADMIN_SESSION_NAME,
  DEV_ADMIN_TYPE,
  DEV_ADMIN_USER_KEY_NAME,
  verifyDevAdminToken,
} from '../lib/utils/dev-session';
import { getDefaultLogConfig } from '../models/logger-props';
import { isSessionRevoked } from '../api/session-revoke';

// TEMPORARY_DEV_ADMIN: true turns on the shell (as DEV_ENABLE_SHELL=true) and the server and project files (as
// DEV_ENABLE_FILES=true) of the dev admin, whatever the .env says, and adds the root folder of the machine to the Files
// page (and to byClientUpdate): for a server whose .env can only be changed through the admin. Always false in commits:
// build with true, deploy, do the work, then build with false and deploy again.
export const TEMPORARY_DEV_ADMIN: boolean = false;
/** the shell of the dev admin (Release page "Run cmd", Shell page) */
export const isDevShellEnabled = () => TEMPORARY_DEV_ADMIN || process.env.DEV_ENABLE_SHELL === 'true';
/**
 * the server and project folders and the secret files (.env, keys) on the Files page, and the server and project roots
 * of byClientUpdate (--put). The deploy itself (api, server, .env of byClientUpdate) needs no flag: a dev admin can
 * deploy code, so it can do anything on the server anyway; these flags only keep the pages from showing too much.
 */
export const isDevFilesEnabled = () => TEMPORARY_DEV_ADMIN || process.env.DEV_ENABLE_FILES === 'true';
/** the root folder of the machine (/, or the drive of the server on Windows): only with TEMPORARY_DEV_ADMIN */
export const machineRootDir = () => (TEMPORARY_DEV_ADMIN ? path.parse(process.cwd()).root : '');
/** the folder the logger writes to: LOG_FOLDER (from the folder the server runs in), ./log/ without it */
export const logFolder = () => path.resolve(getDefaultLogConfig().folder);

/*
dev-admin uses different authentication method from frontend.
dev-admin only provides fixed username and password authentication, no user maintenance.
saved cookie name: _token_dev
*/

// DEV_ADMIN_PASS uses layered scrypt2 format; see .env.sample for generation command.
export type DevAdminSessionProps = {
  u: string; // username
  t: string; // type: admin, user
  ip: string;
  h: string; // sha256 of login password
  l?: number; // login time
};

export type AdminLoginLevelProps = {
  isLogin: boolean;
  isAppLogin: boolean;
  isDevAdmin: boolean;
  accesslevel: '0' | '2' | '3' | '9';
  devAdminSession?: DevAdminSessionProps;
  /** the user that AppAdminHookCheckLogin returned for the session of an app admin (when it returned an object) */
  appUser?: Record<string, any>;
};

/*
dev admin has more permissions than app admin, and the dashboard also supports for app admin only users.
app admin is supposed to manage the application, not the site, and may have different fields in cookie.
This is a sample how to set login process for app admin.

export const appAdminHookSetCookie: AppAdminHookSetCookieProps = async (
  req: ServerRequest,
  res: ServerResponse,
  username: string
) => {
  const cryptoKey = process.env['CRYPTO_KEY'];
  const u = process.env['ADMIN_USER'];
  const p = process.env['ADMIN_PASS'];
  if (!cryptoKey || !u || !p) {
    return {};
  }

  const specialToken = CryptoUtils.hash((u + ':' + p) as string);
  const loginJson: LoginJsonProps = {
    ip: '',
    id: 0,
    u: u,
    t: 'admin',
    h: specialToken,
  };

  const token = JSON.stringify(loginJson);
  const tokenCookie = CryptoUtils.encrypt(token, cryptoKey);
  const response = {
    status: 'ok',
    message: langHelper.getLang('shared:login_success'),
    result: tokenCookie,
    user: {
      u: loginJson.u,
      t: loginJson.t,
    },
  };

  // sameSite: 'none' needs secure=true
  req.locals.setCookie('_token', tokenCookie, {
    expireDays: 360,
    path: '/',
    httpOnly: false,
    secure: true,
    sameSite: 'none',
  });
  return response;
};

export const appAdminHookCheckLogin: AppAdminHookCheckLoginProps = async (
  req: ServerRequest,
  res: ServerResponse,
  username: string,
  password: string
) => {
  // ADMIN_PASS of .env: scrypt2$<salt>$<hash> (see .env-sample)
  if (process.env['ADMIN_PASS'] && username === process.env['ADMIN_USER'] && (await CryptoUtils.verifyPasswordLayeredAsync(password, process.env['ADMIN_PASS'])).valid) {
    const appAdminResponse = await appAdminHookSetCookie(req, res, username);
    ApiHelper.sendJson(req, res, appAdminResponse);
    return true;
  }
  return false;
};

adminHelper.setAppAdminHookSetCookie(appAdminHookSetCookie);
adminHelper.setAppAdminHookCheckLogin(appAdminHookCheckLogin);
*/

// Brute force protection: failed logins per client address (getClientIp: behind nginx the address that the proxy tells,
// IPv6 by its /64), of all workers together (the primary keeps them: appCache LOGIN_GUARD). LOGIN_MAX_FAILURES (5)
// failures, each less than LOGIN_LOCK_MINUTES (10) after the one before, lock that address for LOGIN_LOCK_MINUTES; a
// success forgets those with its own name (a try is counted with the name it was for: an admin who signs in doesn't
// clear the guesses of the dev admin's password). Other addresses are not locked, and there is no lock per user name (anyone could lock the admin
// out with it). Only password tries are checked: a locked address keeps the sessions it has.
const logger = new Logger('login-guard');
const localLoginGuard = new LoginGuardStore();
const loginGuardOf = (): ILoginGuard =>
  getAppCache()?.get(AppCacheGlobal, AppCacheKeys.LOGIN_GUARD) || {
    // a server without the shared guard (an older server bundle, tests): this worker only
    lockedFor: async (key: string) => localLoginGuard.lockedFor(key),
    fail: async (key: string, who?: string) => localLoginGuard.fail(key, Date.now(), who),
    undo: (key: string, who?: string) => localLoginGuard.undo(key, who),
    clear: (key: string, who?: string) => localLoginGuard.clear(key, who),
  };
/** the name of a try, for the count (the same in clear and undo) */
const whoOf = (who?: string) => String(who || '').trim().toLowerCase().slice(0, 60);
const loginGuardKey = (req: { socket?: { remoteAddress?: string }; headers?: any }) => ipLimitKey(getClientIp(req));

export const loginGuard = {
  /** true when the client of req may not try a password now */
  async isLocked(req: ServerRequest): Promise<boolean> {
    return (await loginGuardOf().lockedFor(loginGuardKey(req))) > 0;
  },
  /**
   * Before a password is checked: counts the try as a failure at once, so that many at the same time are no more than
   * one after the other. false: locked, don't check it (sendLocked). Then clear() when it was right, undo() when it
   * was neither right nor wrong, nothing when it was wrong. who: the name that is tried, the same in all three.
   */
  async begin(req: ServerRequest, who?: string): Promise<boolean> {
    const key = loginGuardKey(req);
    const guard = loginGuardOf();
    if ((await guard.lockedFor(key)) > 0) return false;
    const lockMs = await guard.fail(key, whoOf(who));
    if (lockMs) {
      // the last try of the row: it is still checked
      logger.warn(`${key} locked out for ${Math.round(lockMs / 60000)} minutes after too many failed logins`);
      return true;
    }
    return (await guard.lockedFor(key)) === 0;
  },
  /** the try of begin() was no failure (the password is right, the code of the second step is asked for) */
  undo(req: ServerRequest, who?: string): void {
    loginGuardOf().undo?.(loginGuardKey(req), whoOf(who));
  },
  /** a wrong password from the client of req */
  async fail(req: ServerRequest, who?: string): Promise<void> {
    const key = loginGuardKey(req);
    const lockMs = await loginGuardOf().fail(key, whoOf(who));
    if (lockMs) logger.warn(`${key} locked out for ${Math.round(lockMs / 60000)} minutes after too many failed logins`);
  },
  /** the client of req signed in as who: its failures with this name are forgotten */
  clear(req: ServerRequest, who?: string): void {
    loginGuardOf().clear(loginGuardKey(req), whoOf(who));
  },
  /** the answer to a locked client (HTTP 429) */
  sendLocked(req: ServerRequest, res: ServerResponse) {
    ApiHelper.sendJson(
      req,
      res,
      { status: 'error', message: langHelper.getLangWithLangName('shared:too_many_attempts', '', 'Too many failed attempts. Please try again later.') },
      429
    );
    return true;
  },
};

/** @deprecated nothing to clean up now */
export function scheduleCleanup() {}
/** @deprecated use loginGuard.isLocked(req): this worker only, and the caller chooses the address */
export function isLockedOut(ip: string): boolean {
  return localLoginGuard.lockedFor(ipLimitKey(ip)) > 0;
}
/** @deprecated use loginGuard.fail(req) */
export function recordFailedAttempt(ip: string) {
  localLoginGuard.fail(ipLimitKey(ip));
}
/** @deprecated use loginGuard.clear(req) */
export function clearFailedAttempts(ip: string) {
  localLoginGuard.forget(ipLimitKey(ip));
}

// If env not set, send error message to client, and return true
export const checkEnvNotSet = (req: ServerRequest, res: ServerResponse, envName: string) => {
  if (!process.env[envName]) {
    const msg = 'Admin login is not configured';
    ApiHelper.sendJson(req, res, {
      status: 'error',
      message: msg,
    });
    return true;
  }
  return false;
}

export type AppAdminHookSetCookieProps = (req: ServerRequest, res: ServerResponse, username?: string, singleHash?: string) => Promise<any>;
/**
 * With username and password: a login, the hook sends the answer itself and returns true, or returns false (wrong: the
 * admin answers). It may also answer without a sign-in: 'answered' when that is no failure (it asks for the code of the
 * second step), 'failed' when it is one (a wrong code): the failed tries of the client stay counted.
 * With empty ones: the session (cookie) of an app admin, checked by getLoginLevel for every protected call, so it must
 * not send anything: true, or the user (an object, sent by /api/admin/auth as `user`), or false.
 */
export type AppAdminHookCheckLoginProps = (
  req: ServerRequest,
  res: ServerResponse,
  username: string,
  password: string,
  sendResponseWhenError: boolean,
) => Promise<boolean | 'answered' | 'failed' | Record<string, any>>;
/** the other sessions of the app admin signed in with req end, this one stays; false: nobody is */
export type AppAdminHookEndOthersProps = (req: ServerRequest, res: ServerResponse) => Promise<boolean>;
export type AppAdminHookLogoutProps = (req: ServerRequest, res: ServerResponse) => Promise<void>;

export class AdminApiHelper {
  private static instance: AdminApiHelper;
  private logger = new Logger('admin-api');

  private constructor() { }

  public static getInstance(): AdminApiHelper {
    if (!AdminApiHelper.instance) {
      AdminApiHelper.instance = new AdminApiHelper();
    }
    return AdminApiHelper.instance;
  }

  private AppAdminHookSetCookie?: AppAdminHookSetCookieProps;
  setAppAdminHookSetCookie(hook: AppAdminHookSetCookieProps) {
    this.AppAdminHookSetCookie = hook;
  }
  getAppAdminHookSetCookie() {
    return this.AppAdminHookSetCookie;
  }

  private AppAdminHookCheckLogin?: AppAdminHookCheckLoginProps;
  setAppAdminHookCheckLogin(hook: AppAdminHookCheckLoginProps) {
    this.AppAdminHookCheckLogin = hook;
  }
  getAppAdminHookCheckLogin() {
    return this.AppAdminHookCheckLogin;
  }

  private TwoStepStore?: TwoStepStore;
  /** where the two-step sign-in of app admins is kept (by the id of the user that AppAdminHookCheckLogin answers) */
  setTwoStepStore(store: TwoStepStore | undefined) {
    this.TwoStepStore = store;
  }
  getTwoStepStore() {
    return this.TwoStepStore;
  }

  private AppAdminHookLogout?: AppAdminHookLogoutProps;
  setAppAdminHookLogout(hook: AppAdminHookLogoutProps) {
    this.AppAdminHookLogout = hook;
  }
  getAppAdminHookLogout() {
    return this.AppAdminHookLogout;
  }

  private AppAdminHookEndOthers?: AppAdminHookEndOthersProps;
  /** "sign out the other devices" of an app admin (the Account page; also after a change of the two-step sign-in) */
  setAppAdminHookEndOthers(hook: AppAdminHookEndOthersProps) {
    this.AppAdminHookEndOthers = hook;
  }
  getAppAdminHookEndOthers() {
    return this.AppAdminHookEndOthers;
  }

  decryptJson(text: string, cryptoKey?: string) {
    cryptoKey = cryptoKey || process.env[DEV_ADMIN_CRYPTO_KEY_NAME];
    if (cryptoKey && text) {
      try {
        const deCrypto = CryptoUtils.decrypt(text, cryptoKey);
        const json = JSON.parse(deCrypto);
        return json;
      } catch (error: any) {
        this.logger.error(error.message);
      }
    }
    return null;
  }

  encryptJson(jsonOrText: string | object, cryptoKey?: string) {
    cryptoKey = cryptoKey || process.env[DEV_ADMIN_CRYPTO_KEY_NAME];
    if (cryptoKey && jsonOrText) {
      try {
        const text = typeof jsonOrText === 'string' ? jsonOrText : JSON.stringify(jsonOrText);
        const encryptText = CryptoUtils.encrypt(text, cryptoKey);
        return encryptText;
      } catch (error: any) {
        this.logger.error(error.message);
      }
    }
    return null;
  }

  async getDevAdminFromCookie(
    req: ServerRequest,
    res: ServerResponse,
    sendResponseWhenError = true
  ): Promise<DevAdminSessionProps | false> {
    try {
      const cookies = req.locals.cookies();
      const token = cookies.get(DEV_ADMIN_SESSION_NAME, '');
      if (token) {
        const verified = verifyDevAdminToken(token);
        if (verified.valid) {
          // (signed out, or ended from another device: a copy of the cookie is over too)
          if (!(await isSessionRevoked('dev', verified.session, verified.session.u, verified.session.l))) return verified.session as DevAdminSessionProps;
        } else if (verified.reason === 'wrong_data') {
          if (sendResponseWhenError) {
            const response = {
              status: 'error',
              message: 'Wrong session data, contact site admin please.',
            };
            ApiHelper.sendJson(req, res, response);
          }
          return false;
        }
      }
    } catch (error: any) {
      this.logger.error(error.message);
    }
    if (sendResponseWhenError) {
      const response = {
        status: 'error',
        message: 'Please login to use this system.',
      };
      ApiHelper.sendJson(req, res, response);
    }
    return false;
  }

  async getLoginLevel(req: ServerRequest, res: ServerResponse): Promise<AdminLoginLevelProps> {
    const devAdminSession = await this.getDevAdminFromCookie(req, res, false);
    if (devAdminSession) {
      return {
        isLogin: true,
        isAppLogin: false,
        isDevAdmin: true,
        accesslevel: '9',
        devAdminSession,
      };
    }

    const appUser = this.AppAdminHookCheckLogin ? await this.AppAdminHookCheckLogin(req, res, '', '', false) : false;
    if (appUser === true || (appUser && typeof appUser === 'object')) {
      return {
        isLogin: true,
        isAppLogin: true,
        isDevAdmin: false,
        accesslevel: '3',
        ...(typeof appUser === 'object' ? { appUser } : {}),
      };
    }

    return {
      isLogin: false,
      isAppLogin: false,
      isDevAdmin: false,
      accesslevel: '0',
    };
  }

  /** Timing-safe string comparison to prevent timing attacks */
  timingSafeEqual(a: string, b: string): boolean {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) {
      // Compare against self to keep constant time, then return false
      crypto.timingSafeEqual(bufA, bufA);
      return false;
    }
    return crypto.timingSafeEqual(bufA, bufB);
  }
}

// add comment for tree shaking
export const adminApiHelper = /* @__PURE__ */ AdminApiHelper.getInstance();
