import { ServerResponse } from 'http';
import { Logger, ServerRequest, ApiHelper, CryptoUtils, langHelper } from 'lupine.api';
import { adminAudit } from './admin-audit';
import { adminApiHelper, checkEnvNotSet, DevAdminSessionProps, loginGuard } from './admin-api-helper';
import { getClientIp } from '../lib/utils/client-ip';
import { devAdminTwoStep, secondStep } from './admin-two-step';
import { revokeSession, revokeSessionsBefore } from '../api/session-revoke';
import {
  DEV_ADMIN_CRYPTO_KEY_NAME,
  DEV_ADMIN_PASS_KEY_NAME,
  DEV_ADMIN_SESSION_EXPIRE_DAYS_KEY_NAME,
  DEV_ADMIN_SESSION_NAME,
  DEV_ADMIN_TYPE,
  DEV_ADMIN_USER_KEY_NAME,
  getSessionExpireDays,
  isHttpsRequest,
  verifyDevAdminToken,
} from '../lib/utils/dev-session';

const logger = new Logger('admin-auth');

export const needDevAdminSession = async (req: ServerRequest, res: ServerResponse) => {
  const devAdminSession = await adminApiHelper.getDevAdminFromCookie(req, res, true);
  if (!devAdminSession) {
    // return true to skip the rest of the middleware
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:permission_denied'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }
  return false;
};

const setSession = (req: ServerRequest, session: DevAdminSessionProps) =>
  req.locals.setCookie(DEV_ADMIN_SESSION_NAME, CryptoUtils.encrypt(JSON.stringify(session), process.env[DEV_ADMIN_CRYPTO_KEY_NAME] as string), {
    expireDays: getSessionExpireDays(DEV_ADMIN_SESSION_EXPIRE_DAYS_KEY_NAME),
    path: '/',
    httpOnly: true,
    secure: isHttpsRequest(req),
    sameSite: 'strict',
  });

/** the other sessions of who is signed in with req end (this one goes on); false: nobody is signed in */
export const endOtherSessions = async (req: ServerRequest, res: ServerResponse): Promise<boolean> => {
  const dev = await adminApiHelper.getDevAdminFromCookie(req, res, false);
  if (!dev) return (await adminApiHelper.getAppAdminHookEndOthers()?.(req, res)) === true;
  const at = Date.now();
  await revokeSessionsBefore('dev', dev.u, at);
  setSession(req, { ...dev, l: at });
  await adminApiHelper.getAppAdminHookSetCookie()?.(req, res, dev.u, 'dev:' + dev.h);
  return true;
};

// dev admin, for development only
export const devAdminAuth = async (req: ServerRequest, res: ServerResponse) => {
  if (checkEnvNotSet(req, res, DEV_ADMIN_PASS_KEY_NAME)) {
    return true;
  }
  if (checkEnvNotSet(req, res, DEV_ADMIN_CRYPTO_KEY_NAME)) {
    return true;
  }

  const data = req.locals.json();
  if (req.method !== 'POST' || !data || Array.isArray(data) || !data.u || !data.p) {
    // if session already exists, use session data login
    const loginLevel = await adminApiHelper.getLoginLevel(req, res);
    if (!loginLevel.isLogin) {
      const response = {
        status: 'error',
        message: 'Please login to use this system.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    let addLoginResponse = {};
    if (loginLevel.isDevAdmin && loginLevel.devAdminSession) {
      const appAdminHookSetCookie = adminApiHelper.getAppAdminHookSetCookie();
      if (appAdminHookSetCookie) {
        addLoginResponse = await appAdminHookSetCookie(
          req,
          res,
          loginLevel.devAdminSession.u,
          'dev:' + loginLevel.devAdminSession.h
        );
      }
    }

    const response = {
      ...addLoginResponse,
      status: 'ok',
      message: langHelper.getLang('shared:login_success'),
      result: true,
      devLogin: loginLevel.isDevAdmin ? 1 : 0,
      appLogin: loginLevel.isAppLogin ? 1 : (addLoginResponse as any).appLogin,
      ...(loginLevel.appUser ? { user: loginLevel.appUser } : {}),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  const envUser = process.env[DEV_ADMIN_USER_KEY_NAME] || '';
  const envPass = process.env[DEV_ADMIN_PASS_KEY_NAME] || '';
  const username = typeof data.u === 'string' ? data.u : '';
  const password = typeof data.p === 'string' && data.p.length <= 256 ? data.p : '';
  // a password try: only when the address of the client is not locked out (sessions above are not checked)
  // and counted before it is checked; forgotten when it was right
  if (!(await loginGuard.begin(req, username))) return loginGuard.sendLocked(req, res);
  const loginFailed = async (username: string) => {
    logger.info(`dev admin login failed: ${username.substring(0, 30)}`);
    await adminAudit(req, 'login.failed', undefined, username.substring(0, 30) || '?');
    ApiHelper.sendJson(req, res, { status: 'error', message: langHelper.getLang('shared:login_failed') });
    return true;
  };

  // a wrong form (not text, too long) is a failure too: never a session check of the app's hook below
  if (!username || !password) return loginFailed(username);
  const pwCheck = envUser && envPass ? await CryptoUtils.verifyPasswordLayeredAsync(password, envPass) : { valid: false as const };
  if (
    envUser &&
    adminApiHelper.timingSafeEqual(username, envUser) &&
    pwCheck.valid &&
    pwCheck.keyHex
  ) {
    // the code of the authenticator app, when it is on: asked for (no failure), or wrong (a failure)
    const second = await secondStep(devAdminTwoStep, 'dev', data.c);
    if (second) {
      if (second.code === 'wrong_code') await adminAudit(req, 'login.failed', 'two-step', username.substring(0, 30));
      else loginGuard.undo(req, username);
      ApiHelper.sendJson(req, res, second);
      return true;
    }
    loginGuard.clear(req, username);
    logger.info('dev admin logged in');
    await adminAudit(req, 'login', undefined, envUser);
    const devSession: DevAdminSessionProps = {
      u: envUser,
      t: DEV_ADMIN_TYPE,
      ip: getClientIp(req),
      h: pwCheck.keyHex,
      l: Date.now(),
    };
    // if it's dev admin, then set app admin cookie as well
    let addLoginResponse = {};
    const appAdminHookSetCookie = adminApiHelper.getAppAdminHookSetCookie();
    if (appAdminHookSetCookie) {
      addLoginResponse = await appAdminHookSetCookie(req, res, envUser, 'dev:' + pwCheck.keyHex);
    }
    const response = {
      ...addLoginResponse,
      status: 'ok',
      message: langHelper.getLang('shared:login_success'),
      result: true,
      devLogin: 1,
    };
    setSession(req, devSession);
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  // check is app admin
  const appAdminHookCheckLogin = adminApiHelper.getAppAdminHookCheckLogin();
  if (appAdminHookCheckLogin) {
    const signedIn = await appAdminHookCheckLogin(req, res, username, password, true);
    if (signedIn === 'answered' || signedIn === 'failed') {
      if (signedIn === 'answered') loginGuard.undo(req, username);
      else await adminAudit(req, 'login.failed', 'two-step', username.substring(0, 30));
      return true;
    }
    if (signedIn) {
      loginGuard.clear(req, username);
      return true;
    }
  }
  return loginFailed(username);
};

export const devAdminLogout = async (req: ServerRequest, res: ServerResponse) => {
  // the session ends on the server too: a copy of the cookie is worth nothing any more
  const now = verifyDevAdminToken(req.locals.cookies().get(DEV_ADMIN_SESSION_NAME, ''));
  if (now.valid) await revokeSession('dev', now.session, Number(now.session.l) + getSessionExpireDays(DEV_ADMIN_SESSION_EXPIRE_DAYS_KEY_NAME) * 86400000);
  req.locals.setCookie(DEV_ADMIN_SESSION_NAME, '', {
    expireDays: 0,
    path: '/',
    httpOnly: true,
    secure: isHttpsRequest(req),
    sameSite: 'strict',
  });
  await adminApiHelper.getAppAdminHookLogout()?.(req, res);
  ApiHelper.sendJson(req, res, { status: 'ok', message: langHelper.getLang('shared:process_completed') });
  return true;
};
