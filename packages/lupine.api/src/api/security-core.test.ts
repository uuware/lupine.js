import zlib from 'zlib';
import { describe, it, beforeEach, afterEach } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { PassThrough } from 'stream';
import { DebugService } from './debug-service';
import { MiniWebSocket } from './mini-web-socket';
import { MockServerRequest, MockServerResponse } from './service/virtual-request';
import { ApiModule } from './api-module';
import { asyncLocalStorage } from './async-storage';
import { serveStaticFileStream } from './static-server-helper';
import { RuntimeRequire } from '../lib/runtime-require';
import { processDevRequests } from '../server/process-dev-requests';
import { sanitizeSvgContent } from '../lib/utils/sanitize-svg';
import { sanitizeUrlForLog } from '../lib/utils/safe-path';
import { apiCache } from './api-cache';
import { CryptoUtils } from '../lib/utils/crypto';
import {
  verifyDevAdminToken,
  getSessionExpireDays,
  DEV_ADMIN_TYPE,
  DEV_ADMIN_SESSION_NAME,
  DEV_ADMIN_CRYPTO_KEY_NAME,
  DEV_ADMIN_USER_KEY_NAME,
  DEV_ADMIN_PASS_KEY_NAME,
  DEV_ADMIN_SESSION_EXPIRE_DAYS_KEY_NAME,
  DEV_ADMIN_SESSION_INVALID_BEFORE_KEY_NAME,
} from '../lib/utils/dev-session';
import { AppCacheGlobal, AppCacheKeys, getAppCache, IAppCache, setAppCache } from '../models/app-cache-props';
import { SimpleStorage } from '../shared/simple-storage';

describe('Core API & Utility Security Hardening', () => {
  const savedEnv: Record<string, string | undefined> = {};
  const envKeys = [
    DEV_ADMIN_CRYPTO_KEY_NAME,
    DEV_ADMIN_USER_KEY_NAME,
    DEV_ADMIN_PASS_KEY_NAME,
    DEV_ADMIN_SESSION_EXPIRE_DAYS_KEY_NAME,
    DEV_ADMIN_SESSION_INVALID_BEFORE_KEY_NAME,
    'DEV_TOKEN',
    'DEV_ENABLE_SHELL',
    'DEV_ALLOW_DEBUG_RESTART',
    'DEV_ALLOW_REMOTE_DEBUG',
  ];
  let prevAppCache: IAppCache | null = null;

  beforeEach(() => {
    for (const k of envKeys) {
      savedEnv[k] = process.env[k];
    }
    prevAppCache = getAppCache();
  });

  afterEach(() => {
    for (const k of envKeys) {
      if (savedEnv[k] === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = savedEnv[k];
      }
    }
    setAppCache(prevAppCache as any);
  });

  it('sanitizeSvgContent strips scripts, event handlers, foreignObject, and obfuscated javascript URIs', () => {
    const dirtySvg = `
      <svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">
        <script>alert('xss')</script>
        <foreignObject width="100" height="100"><body xmlns="http://www.w3.org/1999/xhtml"><img src=x onerror=alert(2)></body></foreignObject>
        <style>@import url('https://evil.test/x.css'); .a { background: expression(alert(3)); fill: red; }</style>
        <a xlink:href="&#106;avascript:alert(4)" href="  java\tscript:alert(5)">
          <circle cx="10" cy="10" r="5" style="width:expression(alert(6))" />
        </a>
        <rect x="0" y="0" width="20" height="20" fill="#00f" />
      </svg>
    `;
    const clean = sanitizeSvgContent(dirtySvg);

    assert.equal(clean.toLowerCase().includes('<script'), false);
    assert.equal(clean.toLowerCase().includes('<foreignobject'), false);
    assert.equal(clean.toLowerCase().includes('onload='), false);
    assert.equal(clean.toLowerCase().includes('javascript:'), false);
    assert.equal(clean.toLowerCase().includes('@import'), false);
    assert.equal(clean.toLowerCase().includes('expression('), false);
    assert.ok(clean.includes('<circle cx="10" cy="10" r="5"'));
    assert.ok(clean.includes('<rect x="0" y="0" width="20" height="20" fill="#00f" />'));
  });

  it('verifyDevAdminToken enforces scrypt2 intermediate key, invalidBefore, and 90-day default expiry', () => {
    process.env[DEV_ADMIN_CRYPTO_KEY_NAME] = 'test-dev-crypto-key-32-characters';
    process.env[DEV_ADMIN_USER_KEY_NAME] = 'devadmin';
    const storedHash = CryptoUtils.hashPasswordLayered('super-secret-dev-pw');
    process.env[DEV_ADMIN_PASS_KEY_NAME] = storedHash;
    delete process.env[DEV_ADMIN_SESSION_EXPIRE_DAYS_KEY_NAME];
    delete process.env[DEV_ADMIN_SESSION_INVALID_BEFORE_KEY_NAME];

    assert.equal(getSessionExpireDays(DEV_ADMIN_SESSION_EXPIRE_DAYS_KEY_NAME), 90);

    const loginCheck = CryptoUtils.verifyPasswordLayered('super-secret-dev-pw', storedHash);
    assert.equal(loginCheck.valid, true);
    assert.ok(loginCheck.keyHex);

    const validCookie = CryptoUtils.encrypt(
      JSON.stringify({ u: 'devadmin', t: DEV_ADMIN_TYPE, h: loginCheck.keyHex, l: Date.now() }),
      process.env[DEV_ADMIN_CRYPTO_KEY_NAME]!
    );
    const verified = verifyDevAdminToken(validCookie);
    assert.equal(verified.valid, true);

    // Forged cookie using the raw storedHash verifier hex instead of scrypt derived keyHex must fail
    const verifierHex = storedHash.split('$')[2];
    const forgedFromLeakedEnv = CryptoUtils.encrypt(
      JSON.stringify({ u: 'devadmin', t: DEV_ADMIN_TYPE, h: verifierHex, l: Date.now() }),
      process.env[DEV_ADMIN_CRYPTO_KEY_NAME]!
    );
    assert.equal(verifyDevAdminToken(forgedFromLeakedEnv).valid, false);

    // Expired > 90 days ago must fail
    const ninetyOneDaysAgo = Date.now() - 91 * 24 * 3600000;
    const expiredCookie = CryptoUtils.encrypt(
      JSON.stringify({ u: 'devadmin', t: DEV_ADMIN_TYPE, h: loginCheck.keyHex, l: ninetyOneDaysAgo }),
      process.env[DEV_ADMIN_CRYPTO_KEY_NAME]!
    );
    assert.equal(verifyDevAdminToken(expiredCookie).valid, false);

    // Custom expire days override works
    process.env[DEV_ADMIN_SESSION_EXPIRE_DAYS_KEY_NAME] = '100';
    assert.equal(verifyDevAdminToken(expiredCookie).valid, true);

    // DEV_ADMIN_SESSION_INVALID_BEFORE invalidates older tokens
    process.env[DEV_ADMIN_SESSION_INVALID_BEFORE_KEY_NAME] = String(Date.now() + 60000);
    assert.equal(verifyDevAdminToken(validCookie).valid, false);
  });

  it('MockServerRequest strips accept-encoding, resets urlParameters, and supports Buffer/JSON body', async () => {
    const parentReq: any = {
      socket: null,
      headers: { 'accept-encoding': 'gzip, deflate, br', 'x-custom': 'yes' },
      connection: {},
      locals: {
        urlParameters: new SimpleStorage({ leaked: 'value' }),
      },
    };
    const mockReq = new MockServerRequest(parentReq, '/api/demo/item?q=1', { hello: 'world' });
    assert.equal(mockReq.headers['accept-encoding'], undefined);
    assert.equal(mockReq.headers['x-custom'], 'yes');
    assert.equal(mockReq.locals.urlParameters.get('leaked'), undefined);
    assert.deepEqual(mockReq.locals.json(), { hello: 'world' });
    assert.equal(await mockReq.locals.text(), '{"hello":"world"}');

    let resolved = '';
    const mockRes = new MockServerResponse(
      mockReq,
      (v) => {
        resolved = v;
      },
      () => {}
    );
    mockRes.write(Buffer.from('Hello ', 'utf8'));
    mockRes.end('世界');
    assert.equal(resolved, 'Hello 世界');
  });

  it('MiniWebSocket rejects 64-bit length frames exceeding 32-bit or MAX_WS_PAYLOAD', () => {
    const ws = new MiniWebSocket(() => {});
    const socket = new PassThrough() as any;
    const written: Buffer[] = [];
    const origWrite = socket.write.bind(socket);
    socket.write = (chunk: any, ...rest: any[]) => {
      written.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      return origWrite(chunk, ...rest);
    };

    const fakeReq: any = {
      headers: {
        'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==',
        upgrade: 'websocket',
        connection: 'Upgrade',
      },
    };
    ws.handleUpgrade(fakeReq, socket, Buffer.alloc(0));

    // Craft frame: FIN+TEXT (0x81), MASK + 127 (0xff), high32=1, low32=0, 4-byte mask
    const frame = Buffer.alloc(14);
    frame[0] = 0x81;
    frame[1] = 0xff;
    frame.writeUInt32BE(1, 2);
    frame.writeUInt32BE(0, 6);
    socket.emit('data', frame);

    assert.equal(socket.destroyed, true);
  });

  it('DebugService enforces Origin, authentication, and DEV_ENABLE_SHELL=true', () => {
    let debug = false;
    setAppCache({
      get: (_app: string, key: string) => (key === AppCacheKeys.APP_DEBUG ? debug : undefined),
      set: () => {},
      clear: () => {},
      clearTemplateCache: () => {},
    });
    process.env[DEV_ADMIN_CRYPTO_KEY_NAME] = 'test-dev-crypto-key-32-characters';
    process.env[DEV_ADMIN_USER_KEY_NAME] = 'devadmin';
    const storedHash = CryptoUtils.hashPasswordLayered('pw-123');
    process.env[DEV_ADMIN_PASS_KEY_NAME] = storedHash;
    process.env.DEV_TOKEN = 'dev-secret-token';

    // Mismatched origin -> 403
    const badOrigin = DebugService.isUpgradeAuthorized({
      url: '/debug/client?t=dev-secret-token',
      headers: { host: 'example.com', origin: 'https://evil.com' },
    } as any);
    assert.deepEqual({ allowed: badOrigin.allowed, status: badOrigin.status }, { allowed: false, status: 403 });

    // Unauthenticated in non-debug mode -> 401
    const unauth = DebugService.isUpgradeAuthorized({
      url: '/debug/client',
      headers: { host: 'example.com', origin: 'https://example.com' },
    } as any);
    assert.deepEqual({ allowed: unauth.allowed, status: unauth.status }, { allowed: false, status: 401 });

    // DEV_TOKEN is for the tools of a dev server: not in production
    const withToken = {
      url: '/debug/client',
      headers: { host: 'example.com', origin: 'https://example.com', 'x-dev-token': 'dev-secret-token' },
    } as any;
    assert.equal(DebugService.isUpgradeAuthorized(withToken).allowed, false);
    debug = true;

    // Valid x-dev-token header on /debug/client upgrade -> allowed + isDevAdmin
    const headerUpgradeAuth = DebugService.isUpgradeAuthorized({
      url: '/debug/client',
      headers: {
        host: 'example.com',
        origin: 'https://example.com',
        'x-dev-token': 'dev-secret-token',
      },
    } as any);
    assert.equal(headerUpgradeAuth.allowed, true);
    assert.equal(headerUpgradeAuth.isDevAdmin, true);
    debug = false;

    // Valid _token_dev cookie with same origin -> allowed + isDevAdmin
    const keyHex = CryptoUtils.verifyPasswordLayered('pw-123', storedHash).keyHex!;
    const devToken = CryptoUtils.encrypt(
      JSON.stringify({ u: 'devadmin', t: DEV_ADMIN_TYPE, h: keyHex, l: Date.now() }),
      process.env[DEV_ADMIN_CRYPTO_KEY_NAME]!
    );
    const cookieAuth = DebugService.isUpgradeAuthorized({
      url: '/debug/client',
      headers: {
        host: 'example.com',
        origin: 'https://example.com',
        cookie: `${DEV_ADMIN_SESSION_NAME}=${encodeURIComponent(devToken)}`,
      },
    } as any);
    assert.equal(cookieAuth.allowed, true);
    assert.equal(cookieAuth.isDevAdmin, true);

    // Shell command must be blocked unless DEV_ENABLE_SHELL=true
    delete process.env.DEV_ENABLE_SHELL;
    const mockSocket = new PassThrough() as any;
    const sentFrames: Buffer[] = [];
    mockSocket.write = (chunk: any) => {
      sentFrames.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      return true;
    };
    DebugService.socketAuthMap.set(mockSocket, { isDebug: false, isDevAdmin: true });
    DebugService.onMessage(JSON.stringify({ message: 'shell', cmd: 'echo should-not-run' }), mockSocket);
    const combined = Buffer.concat(sentFrames).toString('utf8');
    assert.ok(combined.includes('shell-error'));
  });

  it('serveStaticFileStream sets nosniff + restrictive CSP on SVG and uses 404 on ENOENT', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lupine-static-sec-'));
    const svgPath = path.join(tmpDir, 'icon.svg');
    fs.writeFileSync(svgPath, '<svg xmlns="http://www.w3.org/2000/svg"><circle cx="1" cy="1" r="1"/></svg>');

    try {
      const headers: Record<string, string> = {};
      const chunks: Buffer[] = [];
      const mockRes: any = {
        statusCode: 0,
        setHeader: (k: string, v: string) => {
          headers[k.toLowerCase()] = String(v);
        },
        write: (c: any) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)),
        end: (c?: any) => {
          if (c) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
        },
        on: () => {},
        once: () => {},
        emit: () => {},
        writeHead: (code: number) => {
          mockRes.statusCode = code;
        },
      };
      await serveStaticFileStream({ headers: {} } as any, mockRes, svgPath, '/icon.svg');
      assert.equal(headers['x-content-type-options'], 'nosniff');
      assert.equal(headers['content-security-policy'], "default-src 'none'; style-src 'unsafe-inline'; sandbox");

      const notFoundRes: any = {
        statusCode: 0,
        body: '',
        setHeader: () => {},
        writeHead: (code: number) => {
          notFoundRes.statusCode = code;
        },
        end: (data?: any) => {
          if (data) notFoundRes.body += String(data);
        },
      };
      await serveStaticFileStream({ headers: {} } as any, notFoundRes, path.join(tmpDir, 'missing.txt'), '/missing.txt');
      assert.equal(notFoundRes.statusCode, 404);

      const dirRes: any = {
        statusCode: 0,
        body: '',
        setHeader: () => {},
        writeHead: (code: number) => {
          dirRes.statusCode = code;
        },
        end: (data?: any) => {
          if (data) dirRes.body += String(data);
        },
      };
      await serveStaticFileStream({ method: 'GET', headers: {} } as any, dirRes, tmpDir, '/subdir');
      assert.equal(dirRes.statusCode, 404);

      const headChunks: Buffer[] = [];
      const headHeaders: Record<string, string> = {};
      const headRes: any = {
        statusCode: 0,
        writableEnded: false,
        setHeader: (k: string, v: any) => {
          headHeaders[k.toLowerCase()] = String(v);
        },
        write: (c: any) => headChunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)),
        writeHead: (code: number, hdrs?: Record<string, any>) => {
          headRes.statusCode = code;
          if (hdrs) {
            for (const [k, v] of Object.entries(hdrs)) {
              headHeaders[k.toLowerCase()] = String(v);
            }
          }
        },
        end: (c?: any) => {
          if (c) headChunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
          headRes.writableEnded = true;
        },
      };
      await serveStaticFileStream({ method: 'HEAD', headers: {} } as any, headRes, svgPath, '/icon.svg');
      assert.equal(headRes.statusCode, 200);
      assert.equal(headRes.writableEnded, true);
      assert.equal(headChunks.length, 0);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('RuntimeRequire provides Web globals without crashing when globalThisObj is omitted', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lupine-runtime-req-'));
    const modPath = path.join(tmpDir, 'bundle.js');
    fs.writeFileSync(
      modPath,
      `globalThis._lupineJs = () => ({
        bytes: Array.from(new TextEncoder().encode(atob(btoa('hi')))),
        hasInterval: typeof setInterval === 'function',
        hasAbort: typeof AbortController === 'function',
      });`
    );
    try {
      const exported = await RuntimeRequire.loadModuleIsolated(modPath);
      const res = exported._lupineJs();
      assert.deepEqual(JSON.parse(JSON.stringify(res)), { bytes: [104, 105], hasInterval: true, hasAbort: true });
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('ApiModule isolates overlapping ALS contexts by req identity and unloads cleanly', async () => {
    const prevDb = apiCache.get(apiCache.KEYS.DB);
    const seenReqs: any[] = [];
    let closed = false;
    const mod = new ApiModule({
      getRouter: () => ({
        handleRequest: async () => {
          seenReqs.push(asyncLocalStorage.getStore()?.req);
          return true;
        },
      }),
    } as any);

    const reqOuter: any = { id: 'outer' };
    const reqInner: any = { id: 'inner' };
    try {
      await asyncLocalStorage.run(
        { uuid: 'same-uuid', appName: 'a', lang: 'en', hostPath: {} as any, locals: {} as any, req: reqOuter },
        async () => {
          const ok = await mod.processApi(
            { uuid: 'same-uuid', appName: 'a', lang: 'en', hostPath: {} as any, locals: {} as any, req: reqInner },
            '/test',
            reqInner,
            {} as any
          );
          assert.equal(ok, true);
        }
      );
      assert.equal(seenReqs[0], reqInner);

      apiCache.set(apiCache.KEYS.DB, {
        close: async () => {
          closed = true;
        },
      } as any);
      await mod.unloadApi();
      assert.equal(closed, true);
      assert.equal(apiCache.getDb(), undefined);
    } finally {
      apiCache.set(apiCache.KEYS.DB, prevDb);
    }
  });

  it('SimpleStorage blocks prototype pollution keys (__proto__, constructor, prototype)', () => {
    const parsed = JSON.parse('{"__proto__":{"polluted":"yes"},"constructor":"bad","safe":"ok"}');
    const store = new SimpleStorage(parsed);
    assert.equal(store.get('safe', ''), 'ok');
    assert.equal(store.contains('__proto__'), false);
    assert.equal(store.contains('constructor'), false);
    store.set('__proto__', 'pwn');
    store.set('prototype', 'pwn');
    assert.equal(({} as any).polluted, undefined);
    assert.equal(store.size(), 1);
  });

  it('lupine-native dev builds: sent in parts with the dev token from localhost, given out only in debug mode', async () => {
    const makeRes = () => {
      const r: any = {
        statusCode: 200,
        body: Buffer.alloc(0),
        setHeader: () => {},
        headers: {},
        writeHead: (c: number, h?: any) => {
          r.statusCode = c;
          r.headers = h || {};
        },
        end: (d?: any) => {
          if (d) r.body = Buffer.concat([r.body, Buffer.from(d)]);
        },
      };
      return r;
    };
    const token = 'secret-dev-token';
    const send = async (query: string, body: Buffer, from = '127.0.0.1', t = token) => {
      const res = makeRes();
      await processDevRequests(
        { method: 'POST', headers: { 'x-dev-token': t }, socket: { remoteAddress: from }, locals: { urlWithoutQuery: '/debug/native', query: new URLSearchParams(query), body } } as any,
        res,
        '/debug',
        true,
        token
      );
      return res;
    };
    // the secret that lupine-native dev builds into the app
    const secret = CryptoUtils.sha256(`lupine native|${token}`).slice(0, 32);
    const get = async (debug: boolean, headers = {}, given = secret) => {
      const res = makeRes();
      await processDevRequests({ method: 'GET', headers: { ...headers, 'x-dev-secret': given }, socket: { remoteAddress: '192.168.1.50' }, locals: { urlWithoutQuery: '/debug/native', query: new URLSearchParams('key=test-os') } } as any, res, '/debug', debug, token);
      return res;
    };

    assert.equal((await send('key=test-os&version=v1&part=0&parts=2', Buffer.from('ab'), '127.0.0.1', 'wrong')).statusCode, 403);
    assert.equal((await send('key=test-os&version=v1&part=0&parts=2', Buffer.from('ab'), '192.168.1.50')).statusCode, 403);
    assert.equal((await send('key=test-os&version=v1&part=0&parts=2', Buffer.from('ab'))).statusCode, 200);
    assert.equal((await get(true)).statusCode, 404); // not complete yet
    assert.equal((await send('key=test-os&version=v1&part=1&parts=2', Buffer.from('cd'))).statusCode, 200);
    const got = await get(true);
    assert.equal(got.statusCode, 200);
    assert.equal(got.body.toString(), 'abcd');
    assert.equal(got.headers['Content-Encoding'], undefined);
    // smaller on the way, for clients that unpack it
    const packed = await get(true, { 'accept-encoding': 'gzip, deflate' });
    assert.equal(packed.headers['Content-Encoding'], 'gzip');
    assert.equal(zlib.gunzipSync(packed.body).toString(), 'abcd');
    assert.equal((await get(false)).statusCode, 403);
    assert.equal((await get(true, {}, '')).statusCode, 403); // somebody else in the local network
    assert.equal((await get(true, {}, token)).statusCode, 403);
    assert.equal((await send('key=test-os&version=v2&part=1&parts=2', Buffer.from('x'))).statusCode, 400); // part 0 missing
    assert.equal((await send('key=test-os&version=v3&file=../x&part=0&parts=1', Buffer.from('x'))).statusCode, 400);
  });

  it('processDevRequests rejects empty/empty-sha256 DEV_TOKEN and blocks /debug/restart unless opted in', async () => {
    const emptySha256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
    const makeRes = () => {
      const r: any = {
        statusCode: 200,
        body: '',
        setHeader: () => {},
        writeHead: (c: number) => {
          r.statusCode = c;
        },
        end: (d?: any) => {
          if (d) r.body += String(d);
        },
      };
      return r;
    };

    const resEmptySha = makeRes();
    await processDevRequests(
      { locals: { urlWithoutQuery: '/debug/refresh', query: new URLSearchParams(`t=${emptySha256}`) } } as any,
      resEmptySha,
      '/debug',
      true,
      emptySha256
    );
    assert.equal(resEmptySha.statusCode, 403);

    delete process.env.DEV_ALLOW_DEBUG_RESTART;
    const resNonDebugRestart = makeRes();
    await processDevRequests(
      { locals: { urlWithoutQuery: '/debug/restart', query: new URLSearchParams('t=secret-dev-token') } } as any,
      resNonDebugRestart,
      '/debug',
      false,
      'secret-dev-token'
    );
    assert.equal(resNonDebugRestart.statusCode, 403);

    // Non-loopback and reverse-proxied external requests are blocked in debug mode by default
    delete process.env.DEV_ALLOW_REMOTE_DEBUG;
    const resLanDenied = makeRes();
    await processDevRequests(
      {
        headers: { 'x-dev-token': 'secret-dev-token' },
        socket: { remoteAddress: '192.168.1.50' },
        locals: { urlWithoutQuery: '/debug/refresh', query: new URLSearchParams() },
      } as any,
      resLanDenied,
      '/debug',
      true,
      'secret-dev-token'
    );
    assert.equal(resLanDenied.statusCode, 403);

    const resProxyDenied = makeRes();
    await processDevRequests(
      {
        headers: { 'x-dev-token': 'secret-dev-token', 'x-forwarded-for': '203.0.113.5' },
        socket: { remoteAddress: '127.0.0.1' },
        locals: { urlWithoutQuery: '/debug/refresh', query: new URLSearchParams() },
      } as any,
      resProxyDenied,
      '/debug',
      true,
      'secret-dev-token'
    );
    assert.equal(resProxyDenied.statusCode, 403);

    // Direct loopback with x-dev-token header succeeds (and DEV_ALLOW_REMOTE_DEBUG=true unlocks LAN)
    const resLoopbackOk = makeRes();
    await processDevRequests(
      {
        headers: { 'x-dev-token': 'secret-dev-token' },
        socket: { remoteAddress: '::ffff:127.0.0.1' },
        locals: { urlWithoutQuery: '/debug/refresh', query: new URLSearchParams() },
      } as any,
      resLoopbackOk,
      '/debug',
      true,
      'secret-dev-token'
    );
    assert.equal(resLoopbackOk.statusCode, 200);

    process.env.DEV_ALLOW_REMOTE_DEBUG = 'true';
    const resRemoteAllowed = makeRes();
    await processDevRequests(
      {
        headers: { 'x-dev-token': 'secret-dev-token' },
        socket: { remoteAddress: '192.168.1.50' },
        locals: { urlWithoutQuery: '/debug/refresh', query: new URLSearchParams() },
      } as any,
      resRemoteAllowed,
      '/debug',
      true,
      'secret-dev-token'
    );
    assert.equal(resRemoteAllowed.statusCode, 200);
  });

  it('sendRequest forwards POST/header options and redacts ?t= tokens from error logs', async () => {
    const { sendRequest } = require('../../dev/send-request.js');
    const origFetch = globalThis.fetch;
    const origErr = console.error;
    let seenUrl = '';
    let seenInit: any = null;
    const logged: string[] = [];
    try {
      globalThis.fetch = (async (url: any, init: any) => {
        seenUrl = String(url);
        seenInit = init;
        return { ok: true } as any;
      }) as any;
      await sendRequest('http://127.0.0.1:8080/debug/refresh', 0, {
        method: 'POST',
        headers: { 'x-dev-token': 'header-secret' },
      });
      assert.equal(seenUrl, 'http://127.0.0.1:8080/debug/refresh');
      assert.equal(seenInit?.method, 'POST');
      assert.equal(seenInit?.headers?.['x-dev-token'], 'header-secret');

      globalThis.fetch = (async () => {
        throw new Error('connect ECONNREFUSED');
      }) as any;
      console.error = (...args: any[]) => logged.push(args.join(' '));
      await sendRequest('http://127.0.0.1:8080/debug/shutdown?t=super-secret-sha256', 0);
      assert.ok(logged.some((msg) => msg.includes('t=***') && !msg.includes('super-secret-sha256')));
    } finally {
      globalThis.fetch = origFetch;
      console.error = origErr;
    }
  });

  it('sanitizeUrlForLog strips CRLF and redacts tokens, passwords, codes, and keys in query strings', () => {
    assert.equal(
      sanitizeUrlForLog('/debug/client?t=my-secret&page=2\r\nInjected: bad'),
      '/debug/client?t=***&page=2 Injected: bad'
    );
    assert.equal(
      sanitizeUrlForLog('/api/reset?u=alice&code=123456&password=pw1&accessToken=tok#sec'),
      '/api/reset?u=alice&code=***&password=***&accessToken=***#sec'
    );
  });
});
