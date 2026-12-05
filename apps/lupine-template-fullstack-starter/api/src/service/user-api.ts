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
  AppAdminHookLogoutProps,
  adminApiHelper,
  getSessionExpireDays,
  isSessionExpired,
  isHttpsRequest,
  DEV_ADMIN_USER_KEY_NAME,
  DEV_ADMIN_PASS_KEY_NAME,
  DEV_ADMIN_SESSION_INVALID_BEFORE_KEY_NAME,
  loginGuard,
  getClientIp,
} from 'lupine.api';
import { sendEmail, sendSiteEmail } from './send-email';

const PW_RETRY_MAX = 5;
const PW_RETRY_RESET_MINUTES = 15;

// A code by email (to sign in or set a new password) is good for CODE_MINUTES from when it was sent. The time is kept
// with it, as "code.time" in activation: lastvisitdate moves with every wrong try, so it can't tell the age of a code
const CODE_MINUTES = 30;
const codeIssuedAt = (stored: unknown): number => Number(String(stored || '').split('.')[1]) || 0;
const codeMatches = (stored: unknown, provided: unknown): boolean => {
  const code = String(stored || '').split('.')[0];
  const issued = codeIssuedAt(stored);
  return (
    code.length >= 6 &&
    issued > 0 &&
    Date.now() - issued <= CODE_MINUTES * 60 * 1000 &&
    CryptoUtils.timingSafeEqual(code, String(provided || ''))
  );
};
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
    const json = await getUserFromCookie(req, res, false);
    if (json && json.t === 'admin' && json.h) {
      if (sendResponseWhenError) {
        ApiHelper.sendJson(req, res, {
          status: 'ok',
          message: langHelper.getLang('shared:login_success'),
          appLogin: 1,
          user: {
            nickname: json.u,
            admin: json.t === 'admin' ? '1' : '0',
            u: json.u,
            t: json.t,
          },
        });
      }
      return true;
    }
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

export const appAdminHookLogout: AppAdminHookLogoutProps = async (req: ServerRequest, res: ServerResponse) => {
  req.locals.setCookie('_token', '', {
    expireDays: 0,
    path: '/',
    httpOnly: true,
    secure: isHttpsRequest(req),
    sameSite: 'lax',
  });
};

const computeUserSessionHash = (username: string, storedPassword: string): string => {
  if (storedPassword.startsWith('scrypt$')) {
    return CryptoUtils.sha256(`${username}:${storedPassword}`);
  }
  return CryptoUtils.hash(`${username}:${storedPassword}`);
};

const verifyUserPassword = async (plainPassword: string, storedPassword: string): Promise<boolean> => {
  if (!plainPassword || plainPassword.length > 256 || !storedPassword) {
    return false;
  }
  if (storedPassword.startsWith('scrypt$')) {
    return await CryptoUtils.verifyPasswordAsync(plainPassword, storedPassword);
  }
  return CryptoUtils.timingSafeEqual(CryptoUtils.hash(plainPassword), storedPassword);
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
      const expectedShaHash = CryptoUtils.sha256(`${record[0].username}:${record[0].password}`);
      const expectedLegacyHash = computeUserSessionHash(String(record[0].username), String(record[0].password));
      const providedHash = String(json.h || '');
      const hashMatches =
        CryptoUtils.timingSafeEqual(providedHash, expectedShaHash) ||
        (!String(record[0].password || '').startsWith('scrypt$') &&
          CryptoUtils.timingSafeEqual(providedHash, expectedLegacyHash));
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

  // ADMIN_USER of .env: failed tries are counted per client address (loginGuard), and the password is only checked
  // (scrypt) for this user name
  const adminUser = process.env['ADMIN_USER'] || '';
  const adminPass = process.env['ADMIN_PASS'] || '';
  const isAdminName = !!adminUser && !!adminPass && typeof data.u === 'string' && adminApiHelper.timingSafeEqual(data.u, adminUser);
  if (isAdminName && (await loginGuard.isLocked(req))) return loginGuard.sendLocked(req, res);
  const adminPwCheck =
    isAdminName && typeof data.p === 'string' && data.p.length <= 256
      ? await CryptoUtils.verifyPasswordLayeredAsync(data.p, adminPass)
      : { valid: false as const };
  if (isAdminName && (!adminPwCheck.valid || !adminPwCheck.keyHex)) {
    await loginGuard.fail(req);
    ApiHelper.sendJson(req, res, { status: 'error', message: langHelper.getLang('shared:login_failed') });
    return true;
  }
  if (isAdminName && adminPwCheck.keyHex) {
    loginGuard.clear(req);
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

  const result = await db.selectObject(
    '$__s_user',
    ['id', 'username', 'password', 'level', 'usertype', 'pwretry', 'activation', 'activated', 'lastvisitdate', 'block'],
    { username: data.u as string }
  );
  if (result && result.length === 1 && result[0].username === data.u) {
    if (result[0].block === '1') {
      const response = {
        status: 'error',
        action: 'block',
        message: langHelper.getLang('shared:user_locked'),
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    const checkRetryLockout = async (): Promise<boolean> => {
      if (result[0].pwretry > PW_RETRY_MAX) {
        const lastvisitdate = DateUtils.fromJSONString(result[0].lastvisitdate);
        if (lastvisitdate && Date.now() - lastvisitdate.getTime() < 1000 * 60 * PW_RETRY_RESET_MINUTES) {
          const response = {
            status: 'error',
            action: 'pwretry',
            message: langHelper.getLang('shared:login_failed_too_many_times', {
              minutes: PW_RETRY_RESET_MINUTES,
            }),
          };
          ApiHelper.sendJson(req, res, response);
          return true;
        }
        // reset pwretry and lastvisitdate time
        result[0].pwretry = 0;
        await db.updateObject(
          '$__s_user',
          { pwretry: 0, lastvisitdate: DateUtils.toJSONString(new Date()) },
          { username: data.u as string }
        );
      }
      return false;
    };

    const recordUserRetry = async () => {
      await db.updateObject(
        '$__s_user',
        {
          pwretry: (Number(result[0].pwretry) || 0) + 1,
          lastvisitdate: DateUtils.toJSONString(new Date()),
        },
        { username: data.u as string }
      );
    };

    let loginOk = false;
    if (result[0].activated !== '1') {
      if (!data.c) {
        const response = {
          status: 'error',
          action: 'activate',
          message: langHelper.getLang('shared:user_not_activated'),
        };
        ApiHelper.sendJson(req, res, response);
        return true;
      }
      if (await checkRetryLockout()) {
        return true;
      }
      if (!codeMatches(result[0].activation, data.c)) {
        await recordUserRetry();
        const response = {
          status: 'error',
          message: langHelper.getLang('shared:wrong_activation'),
        };
        ApiHelper.sendJson(req, res, response);
        return true;
      }
      loginOk = true;
    } else if (data.c) {
      if (await checkRetryLockout()) {
        return true;
      }
      if (!codeMatches(result[0].activation, data.c)) {
        await recordUserRetry();
        const response = {
          status: 'error',
          message: langHelper.getLang('shared:wrong_activation'),
        };
        ApiHelper.sendJson(req, res, response);
        return true;
      }
      loginOk = true;
    }

    // if retries exceed, don't allow login
    if (!loginOk && (await checkRetryLockout())) {
      return true;
    }

    if (!loginOk && !(await verifyUserPassword(String(data.p || ''), String(result[0].password || '')))) {
      await recordUserRetry();
      const response = {
        status: 'error',
        message: langHelper.getLang('shared:login_failed'),
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    let activePasswordHash = String(result[0].password || '');
    const updateLoginObj: any = {
      pwretry: 0,
      activation: '',
      activated: '1',
      lastvisitdate: DateUtils.toJSONString(new Date()),
    };
    if (!loginOk && typeof data.p === 'string' && activePasswordHash && !activePasswordHash.startsWith('scrypt$')) {
      activePasswordHash = await CryptoUtils.hashPasswordAsync(data.p);
      updateLoginObj.password = activePasswordHash;
    }

    await db.updateObject('$__s_user', updateLoginObj, { username: data.u as string });
    const nameAndPassHash = CryptoUtils.sha256(`${result[0].username}:${activePasswordHash}`);
    const loginJson: LoginJsonProps = {
      ip: getClientIp(req),
      id: result[0].id,
      u: result[0].username,
      t: result[0].usertype,
      h: nameAndPassHash,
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
    req.locals.setCookie('_token', tokenCookie, {
      expireDays: userSessionDays(),
      path: '/',
      httpOnly: true,
      secure: isHttpsRequest(req),
      sameSite: 'lax',
    });
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  const response = {
    status: 'error',
    message: langHelper.getLang('shared:login_failed'),
  };
  ApiHelper.sendJson(req, res, response);
  return true;
};

export const userLogout = async (req: ServerRequest, res: ServerResponse) => {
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
  const re =
    /^(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;
  if (!re.test(data.u as string)) {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:wrong_email_format'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  const result = await db.selectObject('$__s_user', ['username'], {
    username: data.u as string,
  });
  if (result && result.length > 0) {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:register_username_exists'),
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

  const lastvisitdate = DateUtils.toJSONString(new Date());
  // const random = CryptoUtils.randomString(16);
  const result2 = await db.insertObject('$__s_user', {
    nickname: data.preferredName as string,
    username: data.u as string,
    email: data.u as string,
    password: await CryptoUtils.hashPasswordAsync(data.p),
    gender: data.sex as string,
    usertype: 'user',
    registerdate: lastvisitdate,
    lastvisitdate: lastvisitdate,
    activated: '0', // '' or 0: not activated, 1: activated
    activation: '',
  });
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
  const json = req.locals.json() as JsonKeyValue;
  const userEmail = json.u as string;
  if (!userEmail) {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:wrong_data'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  const db = apiCache.getDb();
  const result = await db.selectObject('$__s_user', ['id', 'activation'], {
    username: userEmail,
  });
  // the same answer whether the address is known or not: nobody learns who has an account here
  const answer = () => ApiHelper.sendJson(req, res, { status: 'ok', message: langHelper.getLang('shared:send_and_copy_activation') });
  if (!result || result.length !== 1) {
    answer();
    return true;
  }
  // one code a minute: the form can't be used to flood a mailbox
  if (Date.now() - codeIssuedAt(result[0].activation) < 60 * 1000) {
    answer();
    return true;
  }

  const random = CryptoUtils.randomNumberString(8);
  await db.updateObject('$__s_user', { activation: `${random}.${Date.now()}` }, { username: userEmail });

  const siteUrl = (await apiStorage.getWeb('siteUrl')) || 'https://your-site.com';
  const emailTitle = 'Authentication code';
  const body = `This is the authentication code [${random}] for your account at ${siteUrl}. Please copy this Authentication code to login or reset your password.`;
  sendEmail(userEmail, emailTitle, body);
  const response = {
    status: 'ok',
    message: langHelper.getLang('shared:send_and_copy_activation'),
  };
  ApiHelper.sendJson(req, res, response);
  return true;
};

export const userResetPw = async (req: ServerRequest, res: ServerResponse) => {
  const json = req.locals.json() as JsonKeyValue;
  const userEmail = json.u as string;
  const pass = json.p as string;
  const activation = json.a as string;
  if (!userEmail || !activation || activation.length < 6 || !pass || pass.length < 6 || pass.length > 256) {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:wrong_data'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  const db = apiCache.getDb();
  const result = await db.selectObject('$__s_user', ['id', 'activation', 'pwretry', 'lastvisitdate'], {
    username: userEmail,
  });
  // the answer of a wrong code: nobody learns here who has an account
  if (!result || result.length !== 1) {
    ApiHelper.sendJson(req, res, { status: 'error', message: langHelper.getLang('shared:wrong_activation') });
    return true;
  }

  if (result[0].pwretry > PW_RETRY_MAX) {
    const lastvisitdate = DateUtils.fromJSONString(result[0].lastvisitdate);
    if (lastvisitdate && Date.now() - lastvisitdate.getTime() < 1000 * 60 * PW_RETRY_RESET_MINUTES) {
      ApiHelper.sendJson(req, res, {
        status: 'error',
        action: 'pwretry',
        message: langHelper.getLang('shared:login_failed_too_many_times', {
          minutes: PW_RETRY_RESET_MINUTES,
        }),
      });
      return true;
    }
  }

  if (!codeMatches(result[0].activation, activation)) {
    await db.updateObject(
      '$__s_user',
      { pwretry: (Number(result[0].pwretry) || 0) + 1, lastvisitdate: DateUtils.toJSONString(new Date()) },
      { username: userEmail }
    );
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:wrong_activation'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }
  await db.updateObject(
    '$__s_user',
    { activation: '', activated: '1', pwretry: 0, password: await CryptoUtils.hashPasswordAsync(pass) },
    { username: userEmail }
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
  const nickname = json.nickname as string;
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
    if (password.length < 6 || password.length > 256) {
      const response = {
        status: 'error',
        message: langHelper.getLang('shared:password_length_wrong', { len: 6 }),
      };
      ApiHelper.sendJson(req, res, response);
      return true;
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

export const sendUserNote = async (req: ServerRequest, res: ServerResponse) => {
  const loginJson = await getUserFromCookie(req, res, true);
  if (!loginJson) {
    return true;
  }

  const ty = req.locals.query.get('ty');
  const db = apiCache.getDb();
  const user = await db.selectObject('$__s_user', undefined, {
    id: loginJson.id,
  });
  if (!user || user.length !== 1 || !ty) {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:user_not_found'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  if (ty === 'deposit') {
    await sendSiteEmail(`user: ${user[0].username} has done a Deposit`, `user: ${user[0].username} has done a Deposit`);
  }
  if (ty === 'withdraw') {
    const points = req.locals.query.get('points');
    const account = req.locals.query.get('account');
    await sendSiteEmail(
      `user: ${user[0].username} requires Withdraw`,
      `user: ${user[0].username} requires Withdraw points: ${points} to account: ${account}`
    );
  }

  const response = {
    status: 'ok',
    message: langHelper.getLang('shared:send_email_notification'),
  };
  ApiHelper.sendJson(req, res, response);
  return true;
};
