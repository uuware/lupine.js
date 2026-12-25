import { ServerResponse } from 'http';
import {
  DateUtils,
  CryptoUtils,
  Logger,
  apiCache,
  ServerRequest,
  ApiHelper,
  JsonKeyValue,
  langHelper,
  apiStorage,
  AppAdminHookSetCookieProps,
  AppAdminHookCheckLoginProps,
  AppAdminHookEndOthersProps,
  AppAdminHookLogoutProps,
  adminApiHelper,
  getSessionExpireDays,
  isSessionExpired,
  isSessionRevoked,
  revokeSession,
  revokeSessionsBefore,
  sharedLimit,
  isHttpsRequest,
  DEV_ADMIN_USER_KEY_NAME,
  DEV_ADMIN_PASS_KEY_NAME,
  DEV_ADMIN_SESSION_INVALID_BEFORE_KEY_NAME,
  loginGuard,
  getClientIp,
  ipLimitKey,
} from 'lupine.api';
import { checkEmail, sendEmail } from './send-email';

const PW_RETRY_MAX = 5;
const PW_RETRY_RESET_MINUTES = 15;

/** a user name (the email address) as it is kept: without spaces around it, in lower case: Ada@… and ada@… are one account */
const nameOf = (value: unknown) => (typeof value === 'string' ? value.trim().toLowerCase().slice(0, 150) : '');
/** how many rows an UPDATE changed */
const changed = (r: any) => Number(r?.[0]?.changes ?? r?.[0]?.affectedRows ?? r?.changes ?? r?.affectedRows ?? 0);

// so many requests of one kind from an address in an hour (new accounts, codes by email), of all workers together
const tooOften = (req: ServerRequest, kind: string, max: number) => sharedLimit.over(`${kind}:${ipLimitKey(getClientIp(req))}`, max, 3600);
const sendTooOften = (req: ServerRequest, res: ServerResponse) =>
  ApiHelper.sendJson(req, res, { status: 'error', message: langHelper.getLangWithLangName('shared:too_many_attempts', '', 'Too many attempts. Please try again later.') }, 429);

// A code by email (to sign in or set a new password) is good for CODE_MINUTES from when it was sent, and for CODE_TRIES
// tries. The time and the tries are kept with it, as "code.time.tries" in activation: they have nothing to do with the
// wrong passwords, so who is locked out by those (by anybody who types them) still gets in with a code.
const CODE_MINUTES = 30;
const CODE_TRIES = 5;
const codeOf = (stored: unknown) => {
  const [code, time, tries] = String(stored || '').split('.');
  return { code: code || '', issued: Number(time) || 0, tries: Number(tries) || 0 };
};
/** the code is right. The try is counted before it is compared, so many at the same time are no more than one after the other */
const checkCode = async (username: string, stored: unknown, provided: unknown): Promise<boolean> => {
  const db = apiCache.getDb();
  let now = String(stored || '');
  for (let i = 0; i < CODE_TRIES; i++) {
    const { code, issued, tries } = codeOf(now);
    if (code.length < 6 || Date.now() - issued > CODE_MINUTES * 60 * 1000 || tries >= CODE_TRIES) return false;
    const next = `${code}.${issued}.${tries + 1}`;
    if (changed(await db.execute('UPDATE $__s_user SET activation = ? WHERE username = ? AND activation = ?', [next, username, now]))) {
      return CryptoUtils.timingSafeEqual(code, String(provided || '').trim());
    }
    // another try was counted just now: after that one
    now = String((await db.selectObject('$__s_user', ['activation'], { username }))?.[0]?.activation || '');
  }
  return false;
};

// Wrong passwords: more than PW_RETRY_MAX in a row, then none for PW_RETRY_RESET_MINUTES. Names without an account are
// counted too, so the answers don't tell which names have one.
/** counts one more try of a password before it is checked; false: locked */
const beginTry = async (username: string, known: boolean): Promise<boolean> => {
  const LOCK = PW_RETRY_RESET_MINUTES * 60 * 1000;
  if (!known) return !(await sharedLimit.over(`unknown-name:${username}`, PW_RETRY_MAX + 1, LOCK / 1000));
  const db = apiCache.getDb();
  const cutoff = DateUtils.toJSONString(new Date(Date.now() - LOCK));
  await db.execute('UPDATE $__s_user SET pwretry = 0 WHERE username = ? AND pwretry > ? AND lastvisitdate < ?', [username, PW_RETRY_MAX, cutoff]);
  return !!changed(
    await db.execute('UPDATE $__s_user SET pwretry = pwretry + 1, lastvisitdate = ? WHERE username = ? AND pwretry <= ?', [DateUtils.toJSONString(new Date()), username, PW_RETRY_MAX])
  );
};
// a name without an account is checked against this, so that it takes as long as a wrong password
const NOBODY = CryptoUtils.hashPassword(CryptoUtils.randomString(16));
// a user's session: the cookie and the login time in the token (which the server checks) end after these days
const userSessionDays = () => getSessionExpireDays(ADMIN_SESSION_EXPIRE_DAYS_KEY_NAME, 90);
const logger = new Logger('user-api');

export type LoginJsonProps = {
  id: number; // user id
  u: string; // username
  t: string; // type: admin, user
  ip: string;
  h: string; // hash of name+pass
  l?: number; // login time
  r?: any; // record, user info after verification
};

const ADMIN_SESSION_INVALID_BEFORE_KEY_NAME = 'ADMIN_SESSION_INVALID_BEFORE';
const ADMIN_SESSION_EXPIRE_DAYS_KEY_NAME = 'ADMIN_SESSION_EXPIRE_DAYS';

// The token of a sign-in is in the answer only for the apps (iOS, Android, macOS, Windows): they have no cookies and
// send it back in a Cookie header. A browser keeps it in its httpOnly cookie alone, where the scripts of a page can't
// read it. Browsers send Origin with every POST, the apps don't.
const tokenForApps = (req: ServerRequest, token: string) => (req.headers.origin ? undefined : token);

export const appAdminHookSetCookie: AppAdminHookSetCookieProps = async (
  req: ServerRequest,
  res: ServerResponse,
  username?: string,
  adminKeyHex?: string
) => {
  const cryptoKey = process.env['CRYPTO_KEY'];
  const u = username || process.env['ADMIN_USER'];
  if (!cryptoKey || !u || !adminKeyHex) {
    return false;
  }

  const loginJson: LoginJsonProps = {
    ip: '',
    id: 0,
    u: u,
    t: 'admin',
    h: adminKeyHex,
    l: Date.now(),
  };

  const token = JSON.stringify(loginJson);
  const tokenCookie = CryptoUtils.encrypt(token, cryptoKey);
  const response = {
    status: 'ok',
    message: langHelper.getLang('shared:login_success'),
    appLogin: 1,
    user: {
      nickname: loginJson.u,
      admin: loginJson.t === 'admin' ? '1' : '0',
      u: loginJson.u,
      t: loginJson.t,
    },
  };

  // sameSite: 'none' needs secure=true
  req.locals.setCookie('_token', tokenCookie, {
    expireDays: getSessionExpireDays(ADMIN_SESSION_EXPIRE_DAYS_KEY_NAME),
    path: '/',
    httpOnly: true,
    secure: isHttpsRequest(req),
    sameSite: 'lax',
  });
  return response;
};

export const appAdminHookCheckLogin: AppAdminHookCheckLoginProps = async (
  req: ServerRequest,
  res: ServerResponse,
  username: string,
  password: string,
  sendResponseWhenError: boolean
) => {
  if (!username || !password) {
    // the session check (of every call of the admin): nothing is sent; the user goes into the answer of /api/admin/auth,
    // whose user.admin the admin pages look for
    const json = await getUserFromCookie(req, res, false);
    if (json && json.t === 'admin' && json.h) return { nickname: json.u, admin: '1', u: json.u, t: json.t };
    return false;
  }

  const adminUser = process.env['ADMIN_USER'] || '';
  const adminPass = process.env['ADMIN_PASS'] || '';
  const pwCheck =
    username && password && password.length <= 256 && adminUser && adminPass
      ? await CryptoUtils.verifyPasswordLayeredAsync(password, adminPass)
      : { valid: false as const };
  if (
    adminUser &&
    adminApiHelper.timingSafeEqual(username, adminUser) &&
    pwCheck.valid &&
    pwCheck.keyHex
  ) {
    const appAdminResponse = await appAdminHookSetCookie(req, res, username, pwCheck.keyHex);
    sendResponseWhenError && ApiHelper.sendJson(req, res, appAdminResponse);
    return true;
  }
  return false;
};

// The server keeps no list of the sessions, only of those that ended before their time (lupine.api's session-revoke)
const sessionKind = (s: LoginJsonProps) => (String(s.h).startsWith('dev:') ? 'dev' : s.t === 'admin' && !s.id ? 'admin' : 'user');
const sessionOf = ({ r, ...s }: LoginJsonProps) => s;
/** signs out: the session ends on the server too, a copy of the cookie is worth nothing any more */
const endSession = async (req: ServerRequest) => {
  const token = req.locals.cookies().get('_token', '');
  const s = token ? (adminApiHelper.decryptJson(token, process.env['CRYPTO_KEY']) as LoginJsonProps) : null;
  if (s?.u && s.l) await revokeSession(sessionKind(s), s, s.l + userSessionDays() * 86400000);
};
/** Account › "Sign out the other devices" of ADMIN_USER in the admin */
export const appAdminHookEndOthers: AppAdminHookEndOthersProps = async (req, res) => {
  const s = await getUserFromCookie(req, res, false);
  if (!s || sessionKind(s) !== 'admin') return false;
  await revokeSessionsBefore('admin', s.u);
  await appAdminHookSetCookie(req, res, s.u, s.h);
  return true;
};

export const appAdminHookLogout: AppAdminHookLogoutProps = async (req: ServerRequest, res: ServerResponse) => {
  await endSession(req);
  req.locals.setCookie('_token', '', {
    expireDays: 0,
    path: '/',
    httpOnly: true,
    secure: isHttpsRequest(req),
    sameSite: 'lax',
  });
};

/** what a session holds of the password: a new password ends the sessions of before */
const sessionHash = (username: string, storedPassword: string): string => CryptoUtils.sha256(`${username}:${storedPassword}`);

const verifyUserPassword = async (plainPassword: unknown, storedPassword: string): Promise<boolean> => {
  if (typeof plainPassword !== 'string' || !plainPassword || plainPassword.length > 256 || !storedPassword) return false;
  return CryptoUtils.verifyPasswordAsync(plainPassword, storedPassword);
};

export const getUserFromCookie = async (
  req: ServerRequest,
  res: ServerResponse,
  sendResponseWhenError = true
): Promise<LoginJsonProps | false> => {
  try {
    const cookies = req.locals.cookies();
    const token = cookies.get('_token', '');
    if (token) {
      // encrypted with CRYPTO_KEY by the sign-in (decryptJson takes DEV_CRYPTO_KEY without a key)
      const json = adminApiHelper.decryptJson(token, process.env['CRYPTO_KEY']) as LoginJsonProps;
      if (!json || !json.u) {
        if (sendResponseWhenError) {
          const response = {
            status: 'error',
            message: langHelper.getLang('shared:not_logged_in'),
          };
          ApiHelper.sendJson(req, res, response);
        }
        return false;
      }
      if (await isSessionRevoked(sessionKind(json), sessionOf(json), sessionKind(json) === 'user' ? String(json.id) : json.u, json.l)) {
        if (sendResponseWhenError) ApiHelper.sendJson(req, res, { status: 'error', message: langHelper.getLang('shared:not_logged_in') });
        return false;
      }
      // if it's special admin or dev-admin delegated session
      const expireDays = getSessionExpireDays(ADMIN_SESSION_EXPIRE_DAYS_KEY_NAME);
      if (json.h && !isSessionExpired(json.l, expireDays)) {
        const hashStr = String(json.h);
        let validAdmin = false;
        if (hashStr.startsWith('dev:')) {
          const devUser = process.env[DEV_ADMIN_USER_KEY_NAME] || '';
          const devPass = process.env[DEV_ADMIN_PASS_KEY_NAME] || '';
          const devInvalidBefore = Number(process.env[DEV_ADMIN_SESSION_INVALID_BEFORE_KEY_NAME] || 0);
          if (
            devUser &&
            devPass &&
            (devInvalidBefore <= 0 || (json.l && json.l >= devInvalidBefore)) &&
            adminApiHelper.timingSafeEqual(String(json.u), devUser) &&
            CryptoUtils.verifyPasswordLayeredKey(hashStr.slice(4), devPass)
          ) {
            validAdmin = true;
          }
        } else {
          const adminUser = process.env['ADMIN_USER'] || '';
          const adminPass = process.env['ADMIN_PASS'] || '';
          const invalidBefore = Number(process.env[ADMIN_SESSION_INVALID_BEFORE_KEY_NAME] || 0);
          if (
            adminUser &&
            adminPass &&
            (invalidBefore <= 0 || (json.l && json.l >= invalidBefore)) &&
            adminApiHelper.timingSafeEqual(String(json.u), adminUser) &&
            CryptoUtils.verifyPasswordLayeredKey(hashStr, adminPass)
          ) {
            validAdmin = true;
          }
        }
        if (validAdmin) {
          json.r = {
            id: 0,
            email: json.u,
            username: json.u,
            nickname: json.u,
            usertype: json.t,
          };
          return json;
        }
      }

      // a user's token carries its login time: an old (or copied) token ends like the cookie does
      if (isSessionExpired(json.l, userSessionDays())) {
        if (sendResponseWhenError) {
          ApiHelper.sendJson(req, res, { status: 'error', message: langHelper.getLang('shared:not_logged_in') });
        }
        return false;
      }

      // verify whether the user is blocked
      const db = apiCache.getDb();
      const record = await db.selectObject('$__s_user', ['*'], {
        username: json.u,
      });
      if (!record || record.length !== 1 || record[0].block === '1') {
        const msg =
          !record || record.length !== 1
            ? langHelper.getLang('shared:user_not_found')
            : langHelper.getLang('shared:user_locked');
        if (sendResponseWhenError) {
          const response = {
            status: 'error',
            message: msg,
          };
          ApiHelper.sendJson(req, res, response);
        }
        return false;
      }

      // when user changes password, the cookie info will be invalid
      const hashMatches = CryptoUtils.timingSafeEqual(String(json.h || ''), sessionHash(String(record[0].username), String(record[0].password)));
      if (!hashMatches) {
        if (sendResponseWhenError) {
          const response = {
            status: 'error',
            message: langHelper.getLang('shared:wrong_hash'),
          };
          ApiHelper.sendJson(req, res, response);
        }
        return false;
      }
      // Do not trust identity/permission fields from the encrypted cookie.
      // If CRYPTO_KEY is leaked, an attacker may tamper with id/t and re-encrypt the token.
      // After the password-derived hash is verified, restore trusted fields from DB.
      json.id = record[0].id;
      json.t = record[0].usertype;
      json.r = record[0];
      return json;
    }
  } catch (error: any) {
    logger.error(error.message);
  }
  if (sendResponseWhenError) {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:not_logged_in'),
    };
    ApiHelper.sendJson(req, res, response);
  }
  return false;
};

export const getUserInfo = async (req: ServerRequest, res: ServerResponse) => {
  const loginJson = await getUserFromCookie(req, res, true);
  if (!loginJson) {
    return true;
  }

  const user = loginJson.r;
  const response = {
    status: 'ok',
    results: {
      id: user.id,
      email: user.email,
      username: user.username,
      nickname: user.nickname,
      usertype: user.usertype,
      // no password yet (signed in with a code): the profile asks for a new one without the old
      hasPassword: user.id === 0 || !!user.password,
    },
  };
  ApiHelper.sendJson(req, res, response);
  return true;
};

export const getUserList = async (req: ServerRequest, res: ServerResponse) => {
  const db = apiCache.getDb();
  const loginJson = await getUserFromCookie(req, res, true);
  if (!loginJson) {
    return true;
  }
  if (loginJson.t !== 'admin') {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:permission_denied'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  const users = await db.selectObject(
    '$__s_user',
    ['id', 'username', 'nickname', 'email', 'usertype', 'level', 'activated', 'block', 'registerdate', 'lastvisitdate'],
    undefined
  );
  const response = {
    status: 'ok',
    results: users,
  };
  ApiHelper.sendJson(req, res, response);
  return true;
};

export const needLoginSession = async (req: ServerRequest, res: ServerResponse) => {
  const cryptoKey = process.env['CRYPTO_KEY'];
  if (!cryptoKey) {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:name_not_set', {
        name: 'ENV CRYPTO_KEY',
      }),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  const json = await getUserFromCookie(req, res, false);
  if (json && json.u) {
    // the session has logged in info, so continue to process the request
    return false;
  }

  const response = {
    status: 'error',
    message: langHelper.getLang('shared:not_logged_in'),
  };
  ApiHelper.sendJson(req, res, response);
  return true;
};

export const userLogin = async (req: ServerRequest, res: ServerResponse) => {
  const db = apiCache.getDb();
  const cryptoKey = process.env['CRYPTO_KEY'];
  if (!cryptoKey) {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:name_not_set', {
        name: 'ENV CRYPTO_KEY',
      }),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  // when login without username and password, use cookie info
  const data = req.locals.json();
  if (!data || Array.isArray(data) || !data.u || (!data.p && !data.c)) {
    const cookies = req.locals.cookies();
    const token = cookies.get('_token', '');
    if (token) {
      const loginJson = await getUserFromCookie(req, res, false);
      if (loginJson) {
        const response = {
          status: 'ok',
          message: langHelper.getLang('shared:login_success'),
          result: tokenForApps(req, token),
          user: {
            nickname: loginJson.u,
            admin: loginJson.t === 'admin' ? '1' : '0',
            u: loginJson.u,
            t: loginJson.t,
          },
        };
        ApiHelper.sendJson(req, res, response);
        return true;
      }
    }
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:not_logged_in'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  // ADMIN_USER of .env: tries are counted per client address before they are checked (loginGuard), and the password is only checked
  // (scrypt) for this user name
  const adminUser = process.env['ADMIN_USER'] || '';
  const adminPass = process.env['ADMIN_PASS'] || '';
  const isAdminName = !!adminUser && !!adminPass && typeof data.u === 'string' && adminApiHelper.timingSafeEqual(data.u, adminUser);
  if (isAdminName && !(await loginGuard.begin(req, adminUser))) return loginGuard.sendLocked(req, res);
  const adminPwCheck =
    isAdminName && typeof data.p === 'string' && data.p.length <= 256
      ? await CryptoUtils.verifyPasswordLayeredAsync(data.p, adminPass)
      : { valid: false as const };
  if (isAdminName && (!adminPwCheck.valid || !adminPwCheck.keyHex)) {
    ApiHelper.sendJson(req, res, { status: 'error', message: langHelper.getLang('shared:login_failed') });
    return true;
  }
  if (isAdminName && adminPwCheck.keyHex) {
    loginGuard.clear(req, adminUser);
    const loginJson: LoginJsonProps = {
      ip: getClientIp(req),
      id: 0,
      u: data.u as string,
      t: 'admin',
      h: adminPwCheck.keyHex,
      l: Date.now(),
    };

    const token = JSON.stringify(loginJson);
    const tokenCookie = CryptoUtils.encrypt(token, cryptoKey);
    const response = {
      status: 'ok',
      message: langHelper.getLang('shared:login_success'),
      result: tokenForApps(req, tokenCookie),
      user: {
        nickname: loginJson.u,
        admin: loginJson.t === 'admin' ? '1' : '0',
        u: loginJson.u,
        t: loginJson.t,
      },
    };

    // sameSite: 'none' needs secure=true
    req.locals.setCookie('_token', tokenCookie, {
      expireDays: getSessionExpireDays(ADMIN_SESSION_EXPIRE_DAYS_KEY_NAME),
      path: '/',
      httpOnly: true,
      secure: isHttpsRequest(req),
      sameSite: 'lax',
    });
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  const username = nameOf(data.u);
  const failed = (message: string, action?: string) => {
    ApiHelper.sendJson(req, res, { status: 'error', message, ...(action ? { action } : {}) });
    return true;
  };
  const [account] = (await db.selectObject('$__s_user', ['id', 'username', 'password', 'usertype', 'activation', 'activated', 'block'], { username })) || [];

  // with a code of the email, or with the password. What an account is (not activated, blocked) is told only after it
  let password = String(account?.password || '');
  let passwordVoid = false;
  if (data.c) {
    if (!account || !(await checkCode(username, account.activation, data.c))) return failed(langHelper.getLang('shared:wrong_activation'));
    // Anybody can make an account with any email address and a password of their own. The code shows whose address it
    // is: the password of a new account stays only when it comes with the code, else it goes (a new one: the profile)
    if (account.activated !== '1' && !(await verifyUserPassword(data.p, password))) {
      password = '';
      passwordVoid = true;
    }
  } else {
    if (!(await beginTry(username, !!account)))
      return failed(langHelper.getLang('shared:login_failed_too_many_times', { minutes: PW_RETRY_RESET_MINUTES }), 'pwretry');
    const right = await verifyUserPassword(data.p, password || NOBODY);
    if (!account || !password || !right) return failed(langHelper.getLang('shared:login_failed'));
    if (account.activated !== '1') {
      await db.updateObject('$__s_user', { pwretry: 0 }, { username });
      return failed(langHelper.getLang('shared:user_not_activated'), 'activate');
    }
  }
  if (account.block === '1') return failed(langHelper.getLang('shared:user_locked'), 'block');

  await db.updateObject(
    '$__s_user',
    { pwretry: 0, activation: '', activated: '1', lastvisitdate: DateUtils.toJSONString(new Date()), ...(passwordVoid ? { password: '' } : {}) },
    { username }
  );
  const loginJson: LoginJsonProps = {
    ip: getClientIp(req),
    id: account.id,
    u: account.username,
    t: account.usertype,
    h: sessionHash(account.username, password),
    l: Date.now(),
  };

  const tokenCookie = CryptoUtils.encrypt(JSON.stringify(loginJson), cryptoKey);
  req.locals.setCookie('_token', tokenCookie, {
    expireDays: userSessionDays(),
    path: '/',
    httpOnly: true,
    secure: isHttpsRequest(req),
    sameSite: 'lax',
  });
  ApiHelper.sendJson(req, res, {
    status: 'ok',
    message: langHelper.getLang('shared:login_success'),
    result: tokenForApps(req, tokenCookie),
    // the app asks for a password of their own
    ...(passwordVoid ? { passwordVoid: true } : {}),
    user: {
      nickname: loginJson.u,
      admin: loginJson.t === 'admin' ? '1' : '0',
      u: loginJson.u,
      t: loginJson.t,
    },
  });
  return true;
};

export const userLogout = async (req: ServerRequest, res: ServerResponse) => {
  await endSession(req);
  req.locals.setCookie('_token', '', {
    expireDays: -1,
    path: '/',
    httpOnly: true,
    secure: isHttpsRequest(req),
    sameSite: 'lax',
  });
  ApiHelper.sendJson(req, res, { status: 'ok', message: 'Logged out.' });
  return true;
};

export const userReg = async (req: ServerRequest, res: ServerResponse) => {
  const db = apiCache.getDb();
  const cryptoKey = process.env['CRYPTO_KEY'];
  if (!cryptoKey) {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:name_not_set', {
        name: 'ENV CRYPTO_KEY',
      }),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  const data = req.locals.json();
  if (!data || Array.isArray(data) || !data.u || !data.p || !data.preferredName || !data.sex) {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:wrong_data'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }
  if (req.locals.body && req.locals.body.length > 1024) {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:wrong_data'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }
  const username = nameOf(data.u);
  // (one plain address: it goes into the header of a mail)
  if (!/^[^<>()[\]\\,;:\s@"]+@([a-z0-9-]+\.)+[a-z]{2,}$/.test(username)) {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:wrong_email_format'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  if (typeof data.p !== 'string' || data.p.length < 6 || data.p.length > 256) {
    ApiHelper.sendJson(req, res, {
      status: 'error',
      message: langHelper.getLang('shared:password_length_wrong', { len: 6 }),
    });
    return true;
  }

  if (await tooOften(req, 'register', 20)) {
    sendTooOften(req, res);
    return true;
  }
  const taken = async () => ((await db.selectObject('$__s_user', ['username'], { username })) || []).length > 0;
  const sendTaken = () => {
    ApiHelper.sendJson(req, res, { status: 'error', message: langHelper.getLang('shared:register_username_exists') });
    return true;
  };
  if (await taken()) return sendTaken();

  const lastvisitdate = DateUtils.toJSONString(new Date());
  // const random = CryptoUtils.randomString(16);
  const user = {
    nickname: String(data.preferredName).slice(0, 100),
    username,
    email: username.slice(0, 100),
    password: await CryptoUtils.hashPasswordAsync(data.p),
    gender: String(data.sex).slice(0, 10),
    usertype: 'user',
    registerdate: lastvisitdate,
    lastvisitdate: lastvisitdate,
    activated: '0', // '' or 0: not activated, 1: activated
    activation: '',
  };
  let result2: any;
  try {
    result2 = await db.insertObject('$__s_user', user);
  } catch (e) {
    // UNIQUE: registered by another request at the same moment
    if (await taken()) return sendTaken();
    throw e;
  }
  if (!result2) {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:register_failed'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  // const currentSettings = AppConfig.get(AppConfig.WEB_SETTINGS_KEY);
  // const siteUrl = currentSettings['siteUrl'] || 'https://your-site.com';
  // const siteUrl = (await apiStorage.getWeb('siteUrl')) || 'https://your-site.com';

  // const regEmailTitle = 'activate your account';
  // const body = `Please click the link to activate your account: ${siteUrl}/api/user-activate?u=${data.u}&a=${random}`;
  // sendEmail(data.u as string, regEmailTitle, body);
  const response = {
    status: 'ok',
    message: langHelper.getLang('shared:register_success'),
  };
  ApiHelper.sendJson(req, res, response);
  return true;
};

// // Response is HTML page
// export const userActivation = async (req: ServerRequest, res: ServerResponse) => {
//   const userEmail = req.locals.query.get('u');
//   const activation = req.locals.query.get('a');
//   if (!userEmail || !activation || activation.length !== 32) {
//     const response = 'Wrong data.';
//     ApiHelper.sendHtml(req, res, response);
//     return true;
//   }

//   const db = apiCache.getDb();
//   const result = await db.selectObject('$__s_user', ['id', 'activation'], {
//     username: userEmail,
//   });
//   if (!result || result.length !== 1) {
//     const response = '<meta charset="utf-8" />Activation failed. User does not exist, please contact admin.';
//     ApiHelper.sendHtml(req, res, response);
//     return true;
//   }

//   if (result[0].activation !== activation) {
//     const response = '<meta charset="utf-8" />Activation failed. Activation code is incorrect, please contact admin.';
//     ApiHelper.sendHtml(req, res, response);
//     return true;
//   }

//   await db.updateObject('$__s_user', { activation: '' }, { username: userEmail });
//   const response = '<meta charset="utf-8" />Activation successful, please <a href="/login">login</a>.';
//   ApiHelper.sendHtml(req, res, response);
//   return true;
// };

export const userResetCode = async (req: ServerRequest, res: ServerResponse) => {
  const json = (req.locals.json() || {}) as JsonKeyValue;
  const username = nameOf(json.u);
  if (!username) {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:wrong_data'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }
  if (await tooOften(req, 'code', 10)) {
    sendTooOften(req, res);
    return true;
  }

  const db = apiCache.getDb();
  const [account] = (await db.selectObject('$__s_user', ['id', 'email', 'activation', 'block'], { username })) || [];
  // The mail goes out now, and the page hears at once when it doesn't. The same answer whether the address is known or
  // not (nobody learns who has an account here): for an unknown one the mail server is asked too, nothing is sent, and
  // both answers take whole half seconds.
  const started = Date.now();
  let failed = false;
  try {
    if (account && account.block !== '1') await mailCode(username, String(account.activation || ''));
    else await checkEmail();
  } catch (e: any) {
    failed = true;
    logger.error(`the code could not be sent: ${e?.message || e}`);
  }
  await new Promise((r) => setTimeout(r, 500 - ((Date.now() - started) % 500)));
  ApiHelper.sendJson(
    req,
    res,
    failed
      ? { status: 'error', message: langHelper.getLang('shared:mail_failed') }
      : { status: 'ok', message: langHelper.getLang('shared:send_and_copy_activation') }
  );
  return true;
};

const mailCode = async (username: string, activation: string) => {
  const db = apiCache.getDb();
  // one mail a minute: the form can't be used to flood a mailbox
  const now = codeOf(activation);
  const age = Date.now() - now.issued;
  if (age < 60 * 1000) return;
  // asked again while the last one is good: the same code (or anybody could make a code useless that was just sent)
  const again = now.code.length >= 6 && now.tries < CODE_TRIES && age < (CODE_MINUTES * 60 * 1000) / 2;
  if (again && (mailed.get(username) || 0) > Date.now() - 60 * 1000) return;
  const code = again ? now.code : CryptoUtils.randomNumberString(8);
  if (!again) await db.updateObject('$__s_user', { activation: `${code}.${Date.now()}.0` }, { username });
  if (mailed.size > 10000) mailed.clear();
  mailed.set(username, Date.now());

  const siteUrl = (await apiStorage.getWeb('siteUrl')) || 'https://your-site.com';
  const emailTitle = 'Authentication code';
  const body = `This is the authentication code [${code}] for your account at ${siteUrl}. Please copy this Authentication code to login or reset your password.`;
  try {
    await sendEmail(username, emailTitle, body);
  } catch (e) {
    // nobody got it: asked again at once is all right
    mailed.delete(username);
    if (!again) await db.updateObject('$__s_user', { activation }, { username });
    throw e;
  }
};
/** when a code was last mailed to a name */
const mailed = new Map<string, number>();

export const userResetPw = async (req: ServerRequest, res: ServerResponse) => {
  const json = (req.locals.json() || {}) as JsonKeyValue;
  const username = nameOf(json.u);
  const pass = json.p;
  const activation = json.a;
  if (!username || typeof activation !== 'string' || activation.length < 6 || typeof pass !== 'string' || pass.length < 6 || pass.length > 256) {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:wrong_data'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  const db = apiCache.getDb();
  const [account] = (await db.selectObject('$__s_user', ['id', 'activation'], { username })) || [];
  // the answer of a wrong code: nobody learns here who has an account
  if (!account || !(await checkCode(username, account.activation, activation))) {
    ApiHelper.sendJson(req, res, { status: 'error', message: langHelper.getLang('shared:wrong_activation') });
    return true;
  }
  await db.updateObject(
    '$__s_user',
    { activation: '', activated: '1', pwretry: 0, password: await CryptoUtils.hashPasswordAsync(pass) },
    { username }
  );
  const response = {
    status: 'ok',
    message: langHelper.getLang('shared:password_reset_success'),
  };
  ApiHelper.sendJson(req, res, response);
  return true;
};

export const updateUser = async (req: ServerRequest, res: ServerResponse) => {
  const loginJson = await getUserFromCookie(req, res, true);
  if (!loginJson || loginJson.t !== 'admin') {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:permission_denied'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  const json = req.locals.json() as JsonKeyValue;
  const id = json.id as number;
  const usertype = json.usertype as string;
  const password = json.password as string;
  const db = apiCache.getDb();
  if (!id) {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:wrong_data'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  const updateObj: any = { usertype: usertype };
  if (password) {
    if (typeof password !== 'string' || password.length < 6 || password.length > 256) {
      ApiHelper.sendJson(req, res, { status: 'error', message: langHelper.getLang('shared:password_length_wrong', { len: 6 }) });
      return true;
    }
    updateObj['password'] = await CryptoUtils.hashPasswordAsync(password);
  }
  // clear activation, only admin can update
  updateObj['activation'] = '';
  updateObj['activated'] = '1';
  updateObj['pwretry'] = 0;
  const result = await db.updateObject('$__s_user', updateObj, { id: id });
  const response = {
    status: 'ok',
    results: result,
    message: `Updated user.`,
  };
  ApiHelper.sendJson(req, res, response);
  return true;
};

export const updateProfile = async (req: ServerRequest, res: ServerResponse) => {
  const loginJson = await getUserFromCookie(req, res, true);
  if (!loginJson) {
    const response = {
      status: 'error',
      message: 'Permission denied.',
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }
  // when special admin updates, nothing will be updated
  if (loginJson.t === 'admin' && loginJson.id === 0) {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:no_update_for_special_user'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  const json = req.locals.json() as JsonKeyValue;
  const nickname = String(json.nickname || '').trim().slice(0, 100);
  const password = json.password as string;
  const db = apiCache.getDb();
  if (!nickname) {
    const response = {
      status: 'error',
      message: 'Wrong data.',
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  const updateObj: any = { nickname };
  if (password) {
    if (typeof password !== 'string' || password.length < 6 || password.length > 256) {
      const response = {
        status: 'error',
        message: langHelper.getLang('shared:password_length_wrong', { len: 6 }),
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }
    // the password now: a session left open is not enough (an account without one, signed in with a code, sets its first)
    const stored = String(loginJson.r?.password || '');
    if (stored) {
      if (!(await beginTry(loginJson.u, true))) {
        ApiHelper.sendJson(req, res, { status: 'error', action: 'pwretry', message: langHelper.getLang('shared:login_failed_too_many_times', { minutes: PW_RETRY_RESET_MINUTES }) });
        return true;
      }
      if (!(await verifyUserPassword(json.old, stored))) {
        ApiHelper.sendJson(req, res, { status: 'error', action: 'old', message: langHelper.getLang('shared:wrong_old_password') });
        return true;
      }
      updateObj.pwretry = 0;
    }
    updateObj['password'] = await CryptoUtils.hashPasswordAsync(password);
  }
  const result = await db.updateObject('$__s_user', updateObj, {
    id: loginJson.id,
  });
  const response = {
    status: 'ok',
    results: result,
    message: langHelper.getLang('shared:updated_profile'),
  };
  ApiHelper.sendJson(req, res, response);
  return true;
};

export const blockUser = async (req: ServerRequest, res: ServerResponse) => {
  const id = req.locals.query.get('id');
  const block = req.locals.query.get('block');
  const db = apiCache.getDb();
  const loginJson = await getUserFromCookie(req, res, true);
  if (!id || typeof block === 'undefined' || block === null || !loginJson || loginJson.t !== 'admin') {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:permission_denied'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  const result = await db.updateObject('$__s_user', { block: block }, { id: id });
  const response = {
    status: 'ok',
    results: result,
    message: `User lock updated to [${block}].`,
  };
  ApiHelper.sendJson(req, res, response);
  return true;
};
