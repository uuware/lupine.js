import { describe, it, beforeEach, afterEach } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { apiCache } from '../api/api-cache';
import { apiStorage } from '../api/api-shared-storage';
import { asyncLocalStorage } from '../api/async-storage';
import { CryptoUtils } from '../lib/utils/crypto';
import {
  DEV_ADMIN_CRYPTO_KEY_NAME,
  DEV_ADMIN_PASS_KEY_NAME,
  DEV_ADMIN_SESSION_EXPIRE_DAYS_KEY_NAME,
  DEV_ADMIN_SESSION_NAME,
  DEV_ADMIN_TYPE,
  DEV_ADMIN_USER_KEY_NAME,
} from '../lib/utils/dev-session';
import { isSafeFilename, isSafeSqlIdentifier, resolveSafePath, validateTargetUrl } from '../lib/utils/safe-path';
import { SimpleStorage } from '../shared/simple-storage';
import { adminApiHelper, clearFailedAttempts, isLockedOut, recordFailedAttempt } from './admin-api-helper';
import { devAdminAuth, devAdminLogout } from './admin-auth';
import { AdminApi } from './admin-api';
import { AdminDb } from './admin-db';
import { AdminImageApi } from './admin-image-api';
import { AdminImageAssetApi } from './admin-image-asset-api';
import { AdminPerformance } from './admin-performance';
import { AdminRelease } from './admin-release';
import { writeWebSetting } from './admin-setting-api';
import { adminTokenHelper } from './admin-token-helper';
import { AdminTokens } from './admin-tokens';
import { AdminTwoStep } from './admin-two-step';
import { ApiHelper } from '../api/api-helper';
import { totpCode, totpCounter } from '../lib/utils/totp';

function createMockReq(opts: {
  method?: string;
  jsonBody?: any;
  rawBody?: Buffer;
  query?: Record<string, string>;
  params?: Record<string, string>;
  cookies?: Record<string, string>;
  headers?: Record<string, string>;
  remoteAddress?: string;
  encrypted?: boolean;
}) {
  const cookieJar: Array<{ name: string; value: string; options: any }> = [];
  const queryParams = new URLSearchParams(opts.query || {});
  const urlParams = new SimpleStorage(opts.params || {});
  const cookiesMap = opts.cookies || {};
  const req: any = {
    method: opts.method || 'POST',
    headers: opts.headers || {},
    socket: {
      remoteAddress: opts.remoteAddress || '127.0.0.10',
      encrypted: Boolean(opts.encrypted),
    },
    locals: {
      query: queryParams,
      urlParameters: urlParams,
      body: opts.rawBody,
      json: () => opts.jsonBody,
      cookies: () => ({
        get: (name: string, def = '') => (cookiesMap[name] !== undefined ? cookiesMap[name] : def),
      }),
      setCookie: (name: string, value: string, options: any) => {
        cookieJar.push({ name, value, options });
      },
    },
    _cookiesSet: cookieJar,
  };
  return req;
}

function createMockRes() {
  let body = '';
  const headers: Record<string, any> = {};
  const res: any = {
    statusCode: 200,
    headersSent: false,
    writableEnded: false,
    setHeader: (k: string, v: any) => {
      headers[k.toLowerCase()] = v;
    },
    writeHead: (code: number, hdrs?: Record<string, any>) => {
      res.statusCode = code;
      res.headersSent = true;
      if (hdrs) {
        for (const [k, v] of Object.entries(hdrs)) {
          headers[k.toLowerCase()] = v;
        }
      }
    },
    write: (chunk: any) => {
      body += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
    },
    end: (chunk?: any) => {
      if (chunk) {
        body += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
      }
      res.writableEnded = true;
    },
    _getStatus: () => res.statusCode,
    _getBody: () => body,
    _getJson: () => (body ? JSON.parse(body) : null),
    _getHeaders: () => headers,
  };
  return res;
}

describe('Admin API Security Hardening Suite', () => {
  let tmpRoot = '';
  let prevAppData: any;
  let prevDb: any;
  const savedEnv: Record<string, string | undefined> = {};
  const envKeys = [
    DEV_ADMIN_USER_KEY_NAME,
    DEV_ADMIN_PASS_KEY_NAME,
    DEV_ADMIN_CRYPTO_KEY_NAME,
    DEV_ADMIN_SESSION_EXPIRE_DAYS_KEY_NAME,
    'RELEASE_TOKEN_EXPIRE_DAYS',
    'DEV_ENABLE_SHELL',
    'DEV_ALLOW_LOCAL_RELEASE',
    'DEV_RELEASE_ALLOWED_HOSTS',
  ];

  let storeApiData: Record<string, string> = {};
  let storeWebData: Record<string, string> = {};
  let storeTemp: Record<string, string> = {};

  const withAls = <T>(fn: () => Promise<T>): Promise<T> => {
    return asyncLocalStorage.run(
      {
        uuid: 'sec-test-uuid',
        appName: 'test-sec',
        lang: 'en',
        hostPath: {} as any,
        locals: {} as any,
        req: {} as any,
      },
      fn
    );
  };

  beforeEach(() => {
    for (const k of envKeys) {
      savedEnv[k] = process.env[k];
    }
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lupine-admin-sec-'));
    fs.mkdirSync(path.join(tmpRoot, 'web'), { recursive: true });
    fs.mkdirSync(path.join(tmpRoot, 'data', 'img_upload'), { recursive: true });
    fs.mkdirSync(path.join(tmpRoot, 'server', 'server'), { recursive: true });
    fs.mkdirSync(path.join(tmpRoot, 'log'), { recursive: true });

    prevAppData = apiCache.get(apiCache.KEYS.APP_DATA);
    prevDb = apiCache.get(apiCache.KEYS.DB);

    apiCache.set(apiCache.KEYS.APP_DATA, {
      appName: 'test-sec',
      webPath: path.join(tmpRoot, 'web'),
      dataPath: path.join(tmpRoot, 'data'),
      apiPath: path.join(tmpRoot, 'server', 'server'),
      appRoot: tmpRoot,
      isDev: true,
    });

    storeApiData = {};
    storeWebData = {};
    storeTemp = {};
    apiStorage.setAppSharedStorage({
      get: async (_app: string, k: string) => storeApiData[k] || '',
      set: async (_app: string, k: string, v: any) => {
        storeApiData[k] = String(v);
      },
      getWeb: async (_app: string, k: string) => storeWebData[k] || '',
      setWeb: async (_app: string, k: string, v: any) => {
        storeWebData[k] = String(v);
      },
      getApi: async (_app: string, k: string) => storeApiData[k] || '',
      setApi: async (_app: string, k: string, v: any) => {
        if (v === undefined) delete storeApiData[k];
        else storeApiData[k] = String(v);
      },
      getWebAll: async () => ({ ...storeWebData }),
      getApiAll: async () => ({ ...storeApiData }),
      getWithPrefix: async (_app: string, prefix: string) =>
        Object.fromEntries(Object.entries(storeApiData).flatMap(([k, v]) => ('API.' + k).startsWith(prefix) ? [['API.' + k, v]] : [])),
      getTemp: async (_app: string, k: string) => storeTemp[k],
      setTemp: (_app: string, k: string, v: string | undefined) => {
        if (v === undefined) delete storeTemp[k];
        else storeTemp[k] = v;
      },
      save: async () => {},
    } as any);
  });

  afterEach(() => {
    for (const k of envKeys) {
      if (savedEnv[k] === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = savedEnv[k];
      }
    }
    apiCache.set(apiCache.KEYS.APP_DATA, prevAppData);
    apiCache.set(apiCache.KEYS.DB, prevDb);
    clearFailedAttempts('127.0.0.10');
    clearFailedAttempts('127.0.0.1');
    if (tmpRoot && fs.existsSync(tmpRoot)) {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('resolveSafePath & validateTargetUrl enforce directory confinement and SSRF policy', async () => {
    const webDir = path.join(tmpRoot, 'web');
    const outsideDir = path.join(tmpRoot, 'secret');
    fs.mkdirSync(outsideDir, { recursive: true });
    fs.writeFileSync(path.join(outsideDir, 'leak.txt'), 'top-secret');

    assert.equal(resolveSafePath(webDir, '../../secret/leak.txt'), null);
    assert.equal(resolveSafePath(webDir, 'C:\\Windows\\System32'), null);
    assert.equal(resolveSafePath(webDir, 'sub\0file.txt'), null);
    assert.equal(isSafeFilename('a<b>.png'), false);
    assert.equal(isSafeSqlIdentifier('users; DROP TABLE x'), false);
    assert.equal(isSafeSqlIdentifier('$__s_page'), true);

    // Symlink escape detection
    const symlinkPath = path.join(webDir, 'escape-link');
    fs.symlinkSync(outsideDir, symlinkPath);
    assert.equal(resolveSafePath(webDir, '/escape-link/leak.txt'), null);

    // Valid nested path inside webDir
    const okSub = path.join(webDir, 'assets');
    fs.mkdirSync(okSub, { recursive: true });
    assert.ok(resolveSafePath(webDir, '/assets/logo.png'));

    // SSRF checks
    delete process.env.DEV_ALLOW_LOCAL_RELEASE;
    delete process.env.DEV_RELEASE_ALLOWED_HOSTS;
    assert.equal((await validateTargetUrl('file:///etc/passwd')).valid, false);
    assert.equal((await validateTargetUrl('http://169.254.169.254/latest/meta-data')).valid, false);
    assert.equal((await validateTargetUrl('http://metadata.google.internal/computeMetadata')).valid, false);
    assert.equal((await validateTargetUrl('http://127.0.0.1:8080')).valid, false);
    assert.equal((await validateTargetUrl('http://10.0.0.5:8080')).valid, false);
    assert.equal((await validateTargetUrl('https://release.example.com:8443')).valid, true);

    // Explicit opt-in allows loopback/private LAN, while STILL blocking cloud metadata link-local
    process.env.DEV_ALLOW_LOCAL_RELEASE = 'true';
    assert.equal((await validateTargetUrl('http://127.0.0.1:8080')).valid, true);
    assert.equal((await validateTargetUrl('http://169.254.169.254/latest/meta-data')).valid, false);

    // Host allowlist check
    process.env.DEV_RELEASE_ALLOWED_HOSTS = 'deploy.example.com';
    assert.equal((await validateTargetUrl('https://evil.example.com')).valid, false);
    assert.equal((await validateTargetUrl('https://deploy.example.com')).valid, true);
  });

  it('devAdminAuth requires POST for login, verifies scrypt2 hash, sets 90-day cookie, and clears on POST logout', () => withAls(async () => {
    process.env[DEV_ADMIN_USER_KEY_NAME] = 'devadmin';
    process.env[DEV_ADMIN_CRYPTO_KEY_NAME] = 'dev-crypto-key-0123456789abcdef01';
    process.env[DEV_ADMIN_PASS_KEY_NAME] = CryptoUtils.hashPasswordLayered('DevPass#2026');
    delete process.env[DEV_ADMIN_SESSION_EXPIRE_DAYS_KEY_NAME];

    // GET request carrying u/p must NOT log in with credentials
    const getReq = createMockReq({
      method: 'GET',
      jsonBody: { u: 'devadmin', p: 'DevPass#2026' },
    });
    const getRes = createMockRes();
    await devAdminAuth(getReq, getRes);
    assert.equal(getRes._getJson().status, 'error');
    assert.equal(getReq._cookiesSet.length, 0);

    // POST over plain HTTP sets _token_dev with secure=false and 90-day expiry
    const postReq = createMockReq({
      method: 'POST',
      jsonBody: { u: 'devadmin', p: 'DevPass#2026' },
    });
    const postRes = createMockRes();
    await devAdminAuth(postReq, postRes);
    assert.equal(postRes._getJson().status, 'ok');
    assert.equal(postRes._getJson().devLogin, 1);
    assert.equal(postReq._cookiesSet.length, 1);
    const issued = postReq._cookiesSet[0];
    assert.equal(issued.name, DEV_ADMIN_SESSION_NAME);
    assert.equal(issued.options.expireDays, 90);
    assert.equal(issued.options.httpOnly, true);
    assert.equal(issued.options.sameSite, 'strict');
    assert.equal(issued.options.secure, false);

    // POST over HTTPS sets secure=true
    const httpsReq = createMockReq({
      method: 'POST',
      headers: { 'x-forwarded-proto': 'https' },
      jsonBody: { u: 'devadmin', p: 'DevPass#2026' },
    });
    await devAdminAuth(httpsReq, createMockRes());
    assert.equal(httpsReq._cookiesSet[0].options.secure, true);

    // Cookie verification succeeds with issued token
    const verifyReq = createMockReq({
      cookies: { [DEV_ADMIN_SESSION_NAME]: issued.value },
    });
    const session = await adminApiHelper.getDevAdminFromCookie(verifyReq, createMockRes(), false);
    assert.ok(session && session.u === 'devadmin' && session.t === DEV_ADMIN_TYPE);

    // AdminApi /logout rejects GET and accepts POST
    const adminApi = new AdminApi();
    const logoutGetRes = createMockRes();
    await adminApi.getRouter().handleRequest('/logout', createMockReq({ method: 'GET' }), logoutGetRes);
    assert.equal(logoutGetRes._getStatus(), 404);

    const logoutReq = createMockReq({ method: 'POST' });
    const logoutRes = createMockRes();
    await devAdminLogout(logoutReq, logoutRes);
    assert.equal(logoutRes._getJson().status, 'ok');
    assert.equal(logoutReq._cookiesSet[0].options.expireDays, 0);

    // Brute force lockout triggers at 5 failures
    for (let i = 0; i < 5; i++) {
      recordFailedAttempt('10.10.10.5');
    }
    assert.equal(isLockedOut('10.10.10.5'), true);
    clearFailedAttempts('10.10.10.5');
  }));

  it('AdminImageApi & AdminImageAssetApi reject <>, path escape, root deletion, and sanitize SVG assets', () => withAls(async () => {
    const imgApi = new AdminImageApi();
    assert.equal(imgApi.isSafeFilename('bad<xss>.png'), false);
    assert.equal(imgApi.isSafeFilename('good-image_1.png'), true);

    const assetApi = new AdminImageAssetApi();
    assert.equal(assetApi.isSafeFilename('bad<xss>.svg'), false);

    // Root directory deletion blocked
    const delRootRes = createMockRes();
    await assetApi.delDir(createMockReq({ query: { p: '/' } }), delRootRes);
    assert.equal(delRootRes._getJson().status, 'error');
    assert.equal(fs.existsSync(path.join(tmpRoot, 'web')), true);

    // renameDir traversal blocked
    const rnTraversalRes = createMockRes();
    await assetApi.renameDir(createMockReq({ query: { p: '/../data', n: 'pwned' } }), rnTraversalRes);
    assert.equal(rnTraversalRes._getJson().status, 'error');

    // Uploaded SVG into assets is sanitized cleanly across multi-chunk upload too
    fs.mkdirSync(path.join(tmpRoot, 'web', 'icons'), { recursive: true });
    const upRes = createMockRes();
    await assetApi.upload(
      createMockReq({
        method: 'POST',
        query: { p: '/icons', f: 'icon.svg', chunkNumber: '0', totalChunks: '1' },
        rawBody: Buffer.from('<svg><script>alert(1)</script><path d="M0 0"/></svg>'),
      }),
      upRes
    );
    assert.equal(upRes._getJson().status, 'ok');
    const savedAssetSvg = fs.readFileSync(path.join(tmpRoot, 'web', 'icons', 'icon.svg'), 'utf8');
    assert.equal(savedAssetSvg.includes('<script'), false);
    assert.ok(savedAssetSvg.includes('<path d="M0 0"/>'));

    // Multi-chunk new file upload & replay protection
    process.env[DEV_ADMIN_CRYPTO_KEY_NAME] = 'dev-crypto-key-0123456789abcdef01';
    const c0Res = createMockRes();
    await assetApi.upload(
      createMockReq({
        method: 'POST',
        query: { p: '/icons', f: 'multi.svg', chunkNumber: '0', totalChunks: '2' },
        rawBody: Buffer.from('<svg><script>bad()</script>'),
      }),
      c0Res
    );
    assert.equal(c0Res._getJson().status, 'ok');
    const chunkKey = c0Res._getJson().key;
    assert.ok(chunkKey);

    const c1Res = createMockRes();
    await assetApi.upload(
      createMockReq({
        method: 'POST',
        query: { p: '/icons', f: 'multi.svg', chunkNumber: '1', totalChunks: '2', key: chunkKey },
        rawBody: Buffer.from('<rect width="5"/></svg>'),
      }),
      c1Res
    );
    assert.equal(c1Res._getJson().status, 'ok');
    const multiSvg = fs.readFileSync(path.join(tmpRoot, 'web', 'icons', 'multi.svg'), 'utf8');
    assert.equal(multiSvg.includes('<script'), false);
    assert.ok(multiSvg.includes('<rect width="5"/>'));

    // Replaying the same chunkKey must be rejected
    const replayRes = createMockRes();
    await assetApi.upload(
      createMockReq({
        method: 'POST',
        query: { p: '/icons', f: 'multi.svg', chunkNumber: '1', totalChunks: '2', key: chunkKey, force: '1' },
        rawBody: Buffer.from('<rect width="5"/></svg>'),
      }),
      replayRes
    );
    assert.equal(replayRes._getJson().status, 'error');
  }));

  it('AdminRelease gates shell with DEV_ENABLE_SHELL=true, validates scrypt2 accessToken, and blocks path traversal', () => withAls(async () => {
    const release = new AdminRelease();
    process.env[DEV_ADMIN_USER_KEY_NAME] = 'devadmin';
    process.env[DEV_ADMIN_PASS_KEY_NAME] = CryptoUtils.hashPasswordLayered('RelSecret#9');

    delete process.env.DEV_ENABLE_SHELL;
    const shellRes = createMockRes();
    await release.shell(createMockReq({ method: 'POST', jsonBody: { isLocal: true, cmd: 'id' } }), shellRes);
    assert.equal(shellRes._getStatus(), 403);
    assert.equal(shellRes._getJson().status, 'error');

    const byClientShellRes = createMockRes();
    await release.byClientShell(
      createMockReq({
        method: 'POST',
        jsonBody: { accessToken: 'devadmin:RelSecret#9', targetUrl: 'https://deploy.example.com', cmd: 'id' },
      }),
      byClientShellRes
    );
    assert.equal(byClientShellRes._getStatus(), 403);

    // chkData remote credential verification with scrypt2
    const okChk = await release.chkData(
      { accessToken: 'devadmin:RelSecret#9', targetUrl: 'https://deploy.example.com' },
      createMockReq({}),
      createMockRes(),
      true
    );
    assert.ok(okChk);

    const badChkRes = createMockRes();
    const badChk = await release.chkData(
      { accessToken: 'devadmin:wrong', targetUrl: 'https://deploy.example.com' },
      createMockReq({}),
      badChkRes,
      true
    );
    assert.equal(badChk, false);

    // SSRF rejection when chkCredential=false
    delete process.env.DEV_ALLOW_LOCAL_RELEASE;
    const ssrfRes = createMockRes();
    const ssrfChk = await release.chkData(
      { accessToken: 'devadmin:RelSecret#9', targetUrl: 'http://169.254.169.254' },
      createMockReq({}),
      ssrfRes,
      false
    );
    assert.equal(ssrfChk, false);

    // Log & update path traversal blocked
    const logTailErr = await release.readLogTail({ logName: '../../secret.txt' });
    assert.equal(logTailErr.status, 'error');

    const updateTraversalRes = createMockRes();
    await release.byClientUpdate(
      createMockReq({
        method: 'POST',
        rawBody: Buffer.from(
          JSON.stringify({
            accessToken: 'devadmin:RelSecret#9',
            targetUrl: 'https://deploy.example.com',
            toList: '../evil',
            chkOption: 'api',
            index: 0,
            totalChunks: 1,
          }) + '\n\nhello'
        ),
      }),
      updateTraversalRes
    );
    assert.equal(updateTraversalRes._getJson().status, 'error');
  }));

  it('AdminRelease byClientUpdate writes an env file and its backup for the owner only (0600)', () => withAls(async () => {
    if (process.platform === 'win32') return;
    const release = new AdminRelease();
    process.env[DEV_ADMIN_USER_KEY_NAME] = 'devadmin';
    process.env[DEV_ADMIN_PASS_KEY_NAME] = CryptoUtils.hashPasswordLayered('RelSecret#9');
    // the project of this test: <tmpRoot>/proj, with the api at proj/dist/server_root/app_api
    const proj = path.join(tmpRoot, 'proj');
    fs.mkdirSync(path.join(proj, 'dist', 'server_root', 'app_api'), { recursive: true });
    fs.writeFileSync(path.join(proj, '.env'), 'A=1\n', { mode: 0o644 });
    fs.chmodSync(path.join(proj, '.env'), 0o644);
    apiCache.set(apiCache.KEYS.APP_DATA, { ...apiCache.get(apiCache.KEYS.APP_DATA), apiPath: path.join(proj, 'dist', 'server_root', 'app_api') });

    const res = createMockRes();
    await release.byClientUpdate(
      createMockReq({
        method: 'POST',
        rawBody: Buffer.from(
          JSON.stringify({
            accessToken: 'devadmin:RelSecret#9',
            targetUrl: 'https://deploy.example.com',
            toList: 'app',
            chkOption: '.env',
            chkBackup: true,
            index: 0,
            totalChunks: 1,
          }) + '\n\nA=2\n'
        ),
      }),
      res
    );
    assert.equal(res._getJson().status, 'ok', JSON.stringify(res._getJson()));
    assert.equal(fs.readFileSync(path.join(proj, '.env'), 'utf8'), 'A=2\n');
    assert.equal(fs.statSync(path.join(proj, '.env')).mode & 0o777, 0o600);
    const baks = fs.readdirSync(proj).filter((f) => f.startsWith('.env.bak-'));
    assert.equal(baks.length, 1);
    assert.equal(fs.readFileSync(path.join(proj, baks[0]), 'utf8'), 'A=1\n');
    assert.equal(fs.statSync(path.join(proj, baks[0])).mode & 0o777, 0o600);
  }));

  it('AdminDb, AdminTokens, and writeWebSetting enforce strict input safety', () => withAls(async () => {
    let lastSql = '';
    const mockDb: any = {
      getAllTableNames: async () => ['$__s_page', '$__s_menu', 'items'],
      getTableInfo: async () => [{ name: 'pageid', pk: 1 }, { name: 'name', pk: 0 }],
      escapeId: (id: string) => `"${id}"`,
      execute: async (sql: string) => {
        lastSql = sql;
        return {};
      },
      selectOneResult: async () => 0,
      selectObject: async () => [],
      select: async (sql: string) => {
        lastSql = sql;
        if (sql.includes('count(*)')) return [{ count: 0 }];
        return [];
      },
    };
    apiCache.set(apiCache.KEYS.DB, mockDb);

    // AdminDb rejects SQLi/unknown table names
    const adminDb = new AdminDb();
    const dropRes = createMockRes();
    await adminDb.tableDrop(createMockReq({ params: { tableName: 'items; DROP TABLE x' } }), dropRes);
    assert.equal(dropRes._getJson().status, 'error');
    assert.equal(lastSql, '');

    // AdminTokens rejects short tokens and preserves concurrent writes
    const tokensCtrl = new AdminTokens();
    const shortRes = createMockRes();
    await tokensCtrl.add(createMockReq({ method: 'POST', jsonBody: { token: 'too-short', description: 'x' } }), shortRes);
    assert.equal(shortRes._getJson().status, 'error');

    const t1 = adminTokenHelper.generate();
    const t2 = adminTokenHelper.generate();
    await Promise.all([
      adminTokenHelper.add({ token: t1, description: 'first' }),
      adminTokenHelper.add({ token: t2, description: 'second' }),
    ]);
    assert.equal(await adminTokenHelper.validateToken(t1), true);
    assert.equal(await adminTokenHelper.validateToken(t2), true);
    assert.equal(await adminTokenHelper.validateToken('wrong-token-of-sufficient-length'), false);

    // writeWebSetting skips prototype pollution keys
    const settingRes = createMockRes();
    const maliciousPayload = JSON.parse('{"theme":"dark","__proto__":{"polluted":true},"constructor":"bad"}');
    await writeWebSetting(createMockReq({ method: 'POST', jsonBody: maliciousPayload }), settingRes);
    assert.equal(settingRes._getJson().status, 'ok');
    assert.equal(storeWebData['theme'], 'dark');
    assert.equal(Object.hasOwn(storeWebData, '__proto__'), false);
    assert.equal(Object.hasOwn(storeWebData, 'constructor'), false);
    assert.equal(({} as any).polluted, undefined);

    // AdminPerformance properly awaits async session verification when called directly
    const perf = new AdminPerformance();
    const unauthPerfRes = createMockRes();
    const perfHandled = await perf.performanceData(createMockReq({}), unauthPerfRes);
    assert.equal(perfHandled, true);
    assert.equal(unauthPerfRes._getJson().status, 'error');
  }));

  it('AdminRelease seals and unseals enc_v1 tokens bound to dev-admin user and TTL', () => withAls(async () => {
    const release = new AdminRelease();
    process.env[DEV_ADMIN_USER_KEY_NAME] = 'devadmin';
    process.env[DEV_ADMIN_CRYPTO_KEY_NAME] = 'dev-crypto-key-0123456789abcdef01';
    process.env[DEV_ADMIN_PASS_KEY_NAME] = CryptoUtils.hashPasswordLayered('DevPass#2026');
    process.env.RELEASE_TOKEN_EXPIRE_DAYS = '1';

    // Issue valid dev-admin session cookie
    const loginReq = createMockReq({ method: 'POST', jsonBody: { u: 'devadmin', p: 'DevPass#2026' } });
    await devAdminAuth(loginReq, createMockRes());
    const cookieVal = loginReq._cookiesSet[0].value;
    const authCookies = { [DEV_ADMIN_SESSION_NAME]: cookieVal };

    // Unauthenticated sealToken returns 401
    const unauthRes = createMockRes();
    await release.sealToken(
      createMockReq({ method: 'POST', jsonBody: { accessToken: 'devadmin:RemoteSecret#1' } }),
      unauthRes
    );
    assert.equal(unauthRes._getStatus(), 401);

    // Missing DEV_CRYPTO_KEY fails closed (cookie verification rejects -> 401)
    const savedCrypto = process.env[DEV_ADMIN_CRYPTO_KEY_NAME];
    delete process.env[DEV_ADMIN_CRYPTO_KEY_NAME];
    const noKeyRes = createMockRes();
    await release.sealToken(
      createMockReq({
        method: 'POST',
        cookies: authCookies,
        jsonBody: { accessToken: 'devadmin:RemoteSecret#1' },
      }),
      noKeyRes
    );
    assert.equal(noKeyRes._getStatus(), 401);
    process.env[DEV_ADMIN_CRYPTO_KEY_NAME] = savedCrypto;

    // Authenticated sealToken returns opaque enc_v1 payload + masked label + future expiry
    const sealRes = createMockRes();
    await release.sealToken(
      createMockReq({
        method: 'POST',
        cookies: authCookies,
        jsonBody: { accessToken: 'devadmin:RemoteSecret#1' },
      }),
      sealRes
    );
    const sealed = sealRes._getJson();
    assert.equal(sealed.status, 'ok');
    assert.ok(sealed.encToken.startsWith('enc_v1:'));
    assert.equal(sealed.encToken.includes('RemoteSecret#1'), false);
    assert.equal(sealed.masked, 'devadmin:••••');
    assert.ok(sealed.expiresAt > Date.now());

    // Refuses to double-seal an already encrypted token
    const doubleSealRes = createMockRes();
    await release.sealToken(
      createMockReq({
        method: 'POST',
        cookies: authCookies,
        jsonBody: { accessToken: sealed.encToken },
      }),
      doubleSealRes
    );
    assert.equal(doubleSealRes._getJson().status, 'error');

    // Local chkData (chkCredential=false) unseals enc_v1 for same authenticated dev-admin user
    const unsealedData = await release.chkData(
      { targetUrl: 'https://deploy.example.com', accessToken: sealed.encToken },
      createMockReq({ cookies: authCookies }),
      createMockRes(),
      false
    );
    assert.ok(unsealedData);
    assert.equal(unsealedData.accessToken, 'devadmin:RemoteSecret#1');

    // Local chkData rejects enc_v1 without cookie
    const noCookieRes = createMockRes();
    assert.equal(
      await release.chkData(
        { targetUrl: 'https://deploy.example.com', accessToken: sealed.encToken },
        createMockReq({}),
        noCookieRes,
        false
      ),
      false
    );

    // Local chkData rejects appended trailing bytes (non-canonical base64) and flipped ciphertext/MAC bits
    const midIdx = sealed.encToken.length - 6;
    const flippedEnc =
      sealed.encToken.slice(0, midIdx) +
      (sealed.encToken[midIdx] === 'A' ? 'B' : 'A') +
      sealed.encToken.slice(midIdx + 1);
    for (const badEnc of [sealed.encToken + 'tamper', flippedEnc]) {
      assert.equal(
        await release.chkData(
          { targetUrl: 'https://deploy.example.com', accessToken: badEnc },
          createMockReq({ cookies: authCookies }),
          createMockRes(),
          false
        ),
        false
      );
    }

    // Local chkData rejects enc_v1 created by a different dev-admin user
    process.env[DEV_ADMIN_USER_KEY_NAME] = 'otheradmin';
    process.env[DEV_ADMIN_PASS_KEY_NAME] = CryptoUtils.hashPasswordLayered('OtherPass#2026');
    const otherLoginReq = createMockReq({ method: 'POST', jsonBody: { u: 'otheradmin', p: 'OtherPass#2026' } });
    await devAdminAuth(otherLoginReq, createMockRes());
    const otherCookies = { [DEV_ADMIN_SESSION_NAME]: otherLoginReq._cookiesSet[0].value };
    assert.equal(
      await release.chkData(
        { targetUrl: 'https://deploy.example.com', accessToken: sealed.encToken },
        createMockReq({ cookies: otherCookies }),
        createMockRes(),
        false
      ),
      false
    );
    process.env[DEV_ADMIN_USER_KEY_NAME] = 'devadmin';
    process.env[DEV_ADMIN_PASS_KEY_NAME] = CryptoUtils.hashPasswordLayered('DevPass#2026');

    // Local chkData rejects expired enc_v1 token
    const realNow = Date.now;
    try {
      Date.now = () => realNow() + 2 * 24 * 3600 * 1000;
      assert.equal(
        await release.chkData(
          { targetUrl: 'https://deploy.example.com', accessToken: sealed.encToken },
          createMockReq({ cookies: authCookies }),
          createMockRes(),
          false
        ),
        false
      );
    } finally {
      Date.now = realNow;
    }

    // Remote chkData (chkCredential=true) never accepts sealed enc_v1 blobs
    const remoteRes = createMockRes();
    assert.equal(
      await release.chkData(
        { targetUrl: 'https://deploy.example.com', accessToken: sealed.encToken },
        createMockReq({ cookies: authCookies }),
        remoteRes,
        true
      ),
      false
    );
  }));

  it('AdminRelease byClient checks enforce brute-force lockout and mask dbConfig.password', () =>
    withAls(async () => {
      process.env[DEV_ADMIN_USER_KEY_NAME] = 'devadmin';
      process.env[DEV_ADMIN_PASS_KEY_NAME] = CryptoUtils.hashPasswordLayered('DevPass#2026');
      process.env[DEV_ADMIN_CRYPTO_KEY_NAME] = 'test-dev-crypto-key-32-characters';

      const release = new AdminRelease();
      const prev = apiCache.get(apiCache.KEYS.APP_DATA);
      apiCache.set(apiCache.KEYS.APP_DATA, {
        ...prev,
        dbConfig: { type: 'mysql', host: 'db.local', user: 'root', password: 'super-secret-db-password' },
      });

      const validToken = 'valid-release-token-secret';
      await adminTokenHelper.add({ token: validToken, description: 'release-test' });
      const okRes = createMockRes();
      await release.byClientCheck(
        createMockReq({
          jsonBody: { targetUrl: 'https://deploy.example.com', accessToken: validToken },
          remoteAddress: '127.0.0.1',
        }),
        okRes
      );
      const okJson = okRes._getJson();
      assert.equal(okJson.status, 'ok');
      assert.equal(okJson.appData?.dbConfig?.password, '******');

      // 5 bad attempts trigger lockout (429 on 6th attempt)
      for (let i = 0; i < 5; i++) {
        const failRes = createMockRes();
        const ok = await release.chkData(
          { targetUrl: 'https://deploy.example.com', accessToken: 'wrong-token-' + i },
          createMockReq({ remoteAddress: '127.0.0.10' }),
          failRes,
          true
        );
        assert.equal(ok, false);
        assert.notEqual(failRes._getStatus(), 429);
      }

      const lockedRes = createMockRes();
      const locked = await release.chkData(
        { targetUrl: 'https://deploy.example.com', accessToken: validToken },
        createMockReq({ remoteAddress: '127.0.0.10' }),
        lockedRes,
        true
      );
      assert.equal(locked, false);
      assert.equal(lockedRes._getStatus(), 429);
    }));

  it('getLoginLevel and devAdminAuth pass on the user that AppAdminHookCheckLogin returns for a session', () =>
    withAls(async () => {
      process.env[DEV_ADMIN_USER_KEY_NAME] = 'devadmin';
      process.env[DEV_ADMIN_CRYPTO_KEY_NAME] = 'dev-crypto-key-0123456789abcdef01';
      process.env[DEV_ADMIN_PASS_KEY_NAME] = CryptoUtils.hashPasswordLayered('DevPass#2026');
      const prevHook = adminApiHelper.getAppAdminHookCheckLogin();
      const appUser = { id: 7, username: 'ann', nickname: 'Ann', admin: '1' };
      try {
        // a session check (empty user and password) answers with the user, and sends nothing
        adminApiHelper.setAppAdminHookCheckLogin(async (_req, _res, u, p) => (!u && !p ? appUser : false));
        const levelRes = createMockRes();
        const level = await adminApiHelper.getLoginLevel(createMockReq({}), levelRes);
        assert.equal(level.isLogin, true);
        assert.equal(level.isAppLogin, true);
        assert.deepEqual(level.appUser, appUser);
        assert.equal(levelRes._getBody(), '');

        // /api/admin/auth without u/p (the page checks the session): the user goes to the page
        const authRes = createMockRes();
        await devAdminAuth(createMockReq({ method: 'GET' }), authRes);
        const json = authRes._getJson();
        assert.equal(json.status, 'ok');
        assert.equal(json.appLogin, 1);
        assert.equal(json.devLogin, 0);
        assert.deepEqual(json.user, appUser);

        // a hook that returns true (as before) still logs in, without a user
        adminApiHelper.setAppAdminHookCheckLogin(async () => true);
        const level2 = await adminApiHelper.getLoginLevel(createMockReq({}), createMockRes());
        assert.equal(level2.isAppLogin, true);
        assert.equal(level2.appUser, undefined);
      } finally {
        adminApiHelper.setAppAdminHookCheckLogin(prevHook as any);
      }
    }));

  it('login failures are counted per client address (X-Real-IP behind a proxy), sessions are not blocked', () =>
    withAls(async () => {
      process.env[DEV_ADMIN_USER_KEY_NAME] = 'devadmin';
      process.env[DEV_ADMIN_CRYPTO_KEY_NAME] = 'dev-crypto-key-0123456789abcdef01';
      process.env[DEV_ADMIN_PASS_KEY_NAME] = CryptoUtils.hashPasswordLayered('DevPass#2026');
      // nginx on the same machine: the connection is 127.0.0.1, the client is in X-Real-IP
      const viaProxy = (realIp: string, jsonBody?: any, method = 'POST', cookies?: Record<string, string>) =>
        createMockReq({ method, jsonBody, remoteAddress: '127.0.0.1', headers: { 'x-real-ip': realIp }, cookies });
      const login = async (realIp: string, p: any) => {
        const res = createMockRes();
        await devAdminAuth(viaProxy(realIp, { u: 'devadmin', p }), res);
        return res;
      };
      // a session of the attacker's address, made before the failures
      const okRes = createMockRes();
      const okReq = viaProxy('203.0.113.50', { u: 'devadmin', p: 'DevPass#2026' });
      await devAdminAuth(okReq, okRes);
      assert.equal(okRes._getJson().devLogin, 1);
      const sessionCookie = okReq._cookiesSet.find((c: any) => c.name === DEV_ADMIN_SESSION_NAME).value;

      for (let i = 0; i < 5; i++) assert.equal((await login('203.0.113.50', 'wrong-' + i))._getJson().status, 'error');
      const locked = await login('203.0.113.50', 'DevPass#2026');
      assert.equal(locked._getStatus(), 429);
      // another client behind the same proxy is not locked out
      assert.equal((await login('203.0.113.51', 'DevPass#2026'))._getJson().devLogin, 1);
      // the session of the locked address still works (only password tries are blocked)
      const sessRes = createMockRes();
      await devAdminAuth(viaProxy('203.0.113.50', undefined, 'GET', { [DEV_ADMIN_SESSION_NAME]: sessionCookie }), sessRes);
      assert.equal(sessRes._getJson().devLogin, 1);
    }));

  it('a password that is too long or not text is a failure and never reaches the app hook as a session check', () =>
    withAls(async () => {
      process.env[DEV_ADMIN_USER_KEY_NAME] = 'devadmin';
      process.env[DEV_ADMIN_CRYPTO_KEY_NAME] = 'dev-crypto-key-0123456789abcdef01';
      process.env[DEV_ADMIN_PASS_KEY_NAME] = CryptoUtils.hashPasswordLayered('DevPass#2026');
      const prevHook = adminApiHelper.getAppAdminHookCheckLogin();
      const hookCalls: string[][] = [];
      // the hooks of the apps: an empty password is a session check, true for an app admin's cookie
      adminApiHelper.setAppAdminHookCheckLogin(async (_req, _res, u, p) => {
        hookCalls.push([u, p]);
        return !u || !p;
      });
      try {
        const ip = '198.51.100.77';
        for (const p of ['A'.repeat(300), 12345, { x: 1 }, 'A'.repeat(300), 'A'.repeat(300)]) {
          const res = createMockRes();
          await devAdminAuth(createMockReq({ jsonBody: { u: 'x', p }, remoteAddress: ip }), res);
          assert.equal(res._getJson().status, 'error');
        }
        assert.deepEqual(hookCalls, []);
        const res = createMockRes();
        await devAdminAuth(createMockReq({ jsonBody: { u: 'devadmin', p: 'DevPass#2026' }, remoteAddress: ip }), res);
        assert.equal(res._getStatus(), 429);
      } finally {
        adminApiHelper.setAppAdminHookCheckLogin(prevHook as any);
      }
    }));

  it('tries at the same time are no more than one after the other', () =>
    withAls(async () => {
      process.env[DEV_ADMIN_USER_KEY_NAME] = 'devadmin';
      process.env[DEV_ADMIN_CRYPTO_KEY_NAME] = 'dev-crypto-key-0123456789abcdef01';
      process.env[DEV_ADMIN_PASS_KEY_NAME] = CryptoUtils.hashPasswordLayered('DevPass#2026');
      const all = await Promise.all(
        Array.from({ length: 12 }, async (_, i) => {
          const res = createMockRes();
          await devAdminAuth(createMockReq({ jsonBody: { u: 'devadmin', p: 'wrong' + i }, remoteAddress: '198.51.100.78' }), res);
          return res._getStatus();
        })
      );
      assert.ok(all.filter((s) => s === 429).length >= 7, String(all));
    }));

  it('an app hook that asks for the second code does not clear the failed tries, a wrong code is one', () =>
    withAls(async () => {
      process.env[DEV_ADMIN_USER_KEY_NAME] = 'devadmin';
      process.env[DEV_ADMIN_CRYPTO_KEY_NAME] = 'dev-crypto-key-0123456789abcdef01';
      process.env[DEV_ADMIN_PASS_KEY_NAME] = CryptoUtils.hashPasswordLayered('DevPass#2026');
      const prevHook = adminApiHelper.getAppAdminHookCheckLogin();
      let answer: any = 'answered';
      adminApiHelper.setAppAdminHookCheckLogin(async (req, res, u, p) => {
        if (!u || !p) return false;
        ApiHelper.sendJson(req, res, { status: 'error', code: answer === 'answered' ? 'two_step' : 'wrong_code' });
        return answer;
      });
      const ask = async () => {
        const res = createMockRes();
        await devAdminAuth(createMockReq({ jsonBody: { u: 'editor', p: 'right' }, remoteAddress: '198.51.100.79' }), res);
        return res._getStatus();
      };
      try {
        for (let i = 0; i < 8; i++) assert.equal(await ask(), 200, 'asking for the code is no failure');
        answer = 'failed';
        for (let i = 0; i < 4; i++) assert.equal(await ask(), 200);
        answer = 'answered';
        assert.equal(await ask(), 200);
        answer = 'failed';
        assert.equal(await ask(), 200);
        assert.equal(await ask(), 429, 'the wrong codes count');
      } finally {
        adminApiHelper.setAppAdminHookCheckLogin(prevHook as any);
      }
    }));

  it('two-step sign-in: another phone needs a code of the one now, wrong codes count', () =>
    withAls(async () => {
      process.env[DEV_ADMIN_CRYPTO_KEY_NAME] = 'dev-crypto-key-0123456789abcdef01';
      const prevHook = adminApiHelper.getAppAdminHookCheckLogin();
      const prevStore = adminApiHelper.getTwoStepStore();
      const kept = new Map<string, any>();
      adminApiHelper.setAppAdminHookCheckLogin(async (_req, _res, u, p) => (!u && !p ? { id: 'dev', u: 'editor' } : false));
      adminApiHelper.setTwoStepStore({ get: async (u) => kept.get(u) || null, set: async (u, t) => void (t ? kept.set(u, t) : kept.delete(u)) });
      const api = new AdminTwoStep();
      const call = async (name: 'start' | 'confirm' | 'off', body: any = {}) => {
        const res = createMockRes();
        await api[name](createMockReq({ jsonBody: body, remoteAddress: '198.51.100.80' }), res);
        return { status: res._getStatus(), ...res._getJson() };
      };
      try {
        const first = await call('start');
        assert.equal((await call('confirm', { code: totpCode(first.secret, totpCounter()) })).status, 'ok');
        assert.equal((await call('start')).code, 'wrong_code', 'a session alone is not enough');
        assert.equal(kept.get('dev').secret, first.secret);
        // a code of the phone now (the next step: this one is used)
        const second = await call('start', { code: totpCode(first.secret, totpCounter() + 1) });
        assert.ok(second.secret && second.secret !== first.secret);
        for (let i = 0; i < 5; i++) assert.equal((await call('off', { code: 'aaaa-bbbb' })).code, 'wrong_code');
        const res = createMockRes();
        await api.off(createMockReq({ jsonBody: { code: 'aaaa-bbbb' }, remoteAddress: '198.51.100.80' }), res);
        assert.equal(res._getStatus(), 429);
      } finally {
        adminApiHelper.setAppAdminHookCheckLogin(prevHook as any);
        adminApiHelper.setTwoStepStore(prevStore);
      }
    }));

  const signedIn = async (user: string, password: string, ip: string, cookies = {}) => {
    const req = createMockReq({ jsonBody: { u: user, p: password }, remoteAddress: ip, cookies });
    const res = createMockRes();
    await devAdminAuth(req, res);
    return { ...res._getJson(), http: res._getStatus(), cookie: req._cookiesSet.find((c: any) => c.name === DEV_ADMIN_SESSION_NAME)?.value };
  };

  it("an admin who signs in doesn't clear the guesses of the dev admin's password", () =>
    withAls(async () => {
      process.env[DEV_ADMIN_USER_KEY_NAME] = 'devadmin';
      process.env[DEV_ADMIN_PASS_KEY_NAME] = CryptoUtils.hashPasswordLayered('DevPass#2026');
      process.env[DEV_ADMIN_CRYPTO_KEY_NAME] = 'dev-crypto-key-0123456789abcdef01';
      const prevHook = adminApiHelper.getAppAdminHookCheckLogin();
      adminApiHelper.setAppAdminHookCheckLogin(async (req, res, u, p) => {
        if (u !== 'editor' || p !== 'own-password') return false;
        ApiHelper.sendJson(req, res, { status: 'ok' });
        return true;
      });
      try {
        let guesses = 0;
        for (let i = 0; i < 40; i++) {
          if (i % 4 === 3) await signedIn('editor', 'own-password', '198.51.100.81');
          if ((await signedIn('devadmin', 'guess' + i, '198.51.100.81')).http === 429) break;
          guesses++;
        }
        assert.equal(guesses, 5);
        // one's own typing errors are forgotten by one's own sign-in
        for (let round = 0; round < 3; round++) {
          for (let i = 0; i < 4; i++) assert.notEqual((await signedIn('devadmin', 'typo', '198.51.100.82')).http, 429);
          assert.equal((await signedIn('devadmin', 'DevPass#2026', '198.51.100.82')).status, 'ok');
        }
      } finally {
        adminApiHelper.setAppAdminHookCheckLogin(prevHook as any);
      }
    }));

  it('a session ends on the server: signed out, or ended from another device', () =>
    withAls(async () => {
      process.env[DEV_ADMIN_USER_KEY_NAME] = 'devadmin';
      process.env[DEV_ADMIN_PASS_KEY_NAME] = CryptoUtils.hashPasswordLayered('DevPass#2026');
      process.env[DEV_ADMIN_CRYPTO_KEY_NAME] = 'dev-crypto-key-0123456789abcdef01';
      const valid = async (cookie: string) => !!(await adminApiHelper.getDevAdminFromCookie(createMockReq({ cookies: { [DEV_ADMIN_SESSION_NAME]: cookie } }), createMockRes(), false));
      const a = await signedIn('devadmin', 'DevPass#2026', '198.51.100.83');
      await new Promise((r) => setTimeout(r, 5));
      const b = await signedIn('devadmin', 'DevPass#2026', '198.51.100.83');
      assert.ok((await valid(a.cookie)) && (await valid(b.cookie)));

      await devAdminLogout(createMockReq({ cookies: { [DEV_ADMIN_SESSION_NAME]: a.cookie } }), createMockRes());
      assert.equal(await valid(a.cookie), false, 'a copy of the cookie is worth nothing');
      assert.equal(await valid(b.cookie), true);
      // the same session, encrypted again, is the same session
      const again = CryptoUtils.encrypt(CryptoUtils.decrypt(a.cookie, process.env[DEV_ADMIN_CRYPTO_KEY_NAME]!), process.env[DEV_ADMIN_CRYPTO_KEY_NAME]!);
      assert.equal(await valid(again), false);

      await new Promise((r) => setTimeout(r, 5));
      const req = createMockReq({ cookies: { [DEV_ADMIN_SESSION_NAME]: b.cookie } });
      const res = createMockRes();
      await new AdminTwoStep().endOthers(req, res);
      assert.equal(res._getJson().status, 'ok');
      assert.equal(await valid(b.cookie), false, 'the others end');
      assert.equal(await valid(req._cookiesSet.find((c: any) => c.name === DEV_ADMIN_SESSION_NAME).value), true, 'this one goes on');
      const nobody = createMockRes();
      await new AdminTwoStep().endOthers(createMockReq({}), nobody);
      assert.equal(nobody._getJson().status, 'error');
    }));

  it('access tokens: each is kept by itself; the list of before is taken apart', () =>
    withAls(async () => {
      storeApiData['access-tokens'] = JSON.stringify([{ id: 'old1', description: 'old', token: CryptoUtils.sha256('old-token-0123456789'), timestamp: 1 }]);
      assert.equal(await adminTokenHelper.validateToken('old-token-0123456789'), true);
      assert.equal(storeApiData['access-tokens'], undefined);
      await Promise.all([adminTokenHelper.add({ token: 'new-token-0123456789', description: 'new' }), adminTokenHelper.remove('old1')]);
      assert.deepEqual((await adminTokenHelper.list()).map((t) => t.description), ['new']);
      assert.equal(await adminTokenHelper.validateToken('old-token-0123456789'), false);
      assert.equal(await adminTokenHelper.validateToken('new-token-0123456789'), true);
    }));

  it('the admin takes changes only from its own pages', async () => {
    const router = new AdminApi().getRouter();
    await withAls(async () => {
      const ask = async (origin?: string) => {
        const res = createMockRes();
        const req = createMockReq({ method: 'POST', jsonBody: {}, headers: { host: 'shop.example.com', ...(origin && { origin }) } });
        await router.handleRequest('/logout', req, res);
        return res._getStatus();
      };
      assert.equal(await ask(), 200);
      assert.equal(await ask('https://shop.example.com'), 200);
      assert.equal(await ask('https://blog.example.com'), 403);
    });
  });
});
