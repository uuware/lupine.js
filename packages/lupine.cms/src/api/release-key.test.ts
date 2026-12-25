import test from 'node:test';
import assert from 'node:assert';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { apiCache, apiStorage, asyncLocalStorage, CryptoUtils, DbHelper, DEV_ADMIN_PASS_KEY_NAME, DEV_ADMIN_USER_KEY_NAME } from 'lupine.api';
import { CmsApi } from './index';
import { testDb } from './test-db';

const router = new CmsApi({ langs: ['en'] }).getRouter();

/** a request to /api/cms/<url> with the key (Authorization: Bearer) from an address, and what was answered */
const call = async (key: string | null, ip: string, url = '/release/packages') => {
  const req: any = {
    method: 'GET',
    url,
    headers: key === null ? {} : { authorization: `Bearer ${key}` },
    socket: { remoteAddress: ip },
    locals: { urlWithoutQuery: url, json: () => null },
  };
  const out: { status: number; body: any } = { status: 0, body: undefined };
  const res: any = {
    headersSent: false,
    writableEnded: false,
    destroyed: false,
    setHeader() {},
    getHeader() {},
    writeHead(status: number) {
      out.status = status;
      this.headersSent = true;
    },
    end(b?: unknown) {
      out.body = b ? JSON.parse(String(b)) : undefined;
      this.writableEnded = true;
    },
  };
  await asyncLocalStorage.run({ uuid: 't', appName: 'test-release', lang: 'en', hostPath: {} as any, locals: {} as any, req }, () => router.handleRequest(url, req, res));
  return out;
};

test('releases: the key is a token of the Access tokens page or <DEV_ADMIN_USER>:<password>', async (t) => {
  const db = await testDb('r_');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cms-release-'));
  apiCache.set(apiCache.KEYS.DB, db);
  apiCache.set(apiCache.KEYS.APP_DATA, { dataPath: dir } as any);
  const TOKEN = 'tok_release_0123456789abcdef';
  const store: { [k: string]: string } = { 'access-tokens': JSON.stringify([{ id: '1', token: CryptoUtils.sha256(TOKEN), description: 'release' }]) };
  apiStorage.setAppSharedStorage({
    getApi: async (_app: string, k: string) => store[k] || '',
    setApi: (_app: string, k: string, v: any) => void (v === undefined ? delete store[k] : (store[k] = String(v))),
    getWithPrefix: async (_app: string, prefix: string) => Object.fromEntries(Object.keys(store).filter((k) => `API.${k}`.startsWith(prefix)).map((k) => [`API.${k}`, store[k]])),
    save: async () => {},
  } as any);
  const env = { user: process.env[DEV_ADMIN_USER_KEY_NAME], pass: process.env[DEV_ADMIN_PASS_KEY_NAME], old: process.env.CMS_RELEASE_KEY };
  process.env[DEV_ADMIN_USER_KEY_NAME] = 'devadmin';
  process.env[DEV_ADMIN_PASS_KEY_NAME] = CryptoUtils.hashPasswordLayered('Rel#Pass1');
  // the key of before means nothing now
  process.env.CMS_RELEASE_KEY = 'an-old-release-key-0123456789';
  t.after(async () => {
    apiCache.set(apiCache.KEYS.DB, undefined);
    await (db as any).close?.();
    await fs.rm(dir, { recursive: true, force: true });
    for (const [k, v] of [[DEV_ADMIN_USER_KEY_NAME, env.user], [DEV_ADMIN_PASS_KEY_NAME, env.pass], ['CMS_RELEASE_KEY', env.old]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  const none = await call(null, '10.0.1.1');
  assert.strictEqual(none.status, 403);
  assert.strictEqual(none.body.code, 'bad_key');
  assert.strictEqual((await call('an-old-release-key-0123456789', '10.0.1.2')).status, 403);
  assert.strictEqual((await call('devadmin:wrong', '10.0.1.3')).status, 403);
  const byToken = await call(TOKEN, '10.0.1.4');
  assert.strictEqual(byToken.status, 200, JSON.stringify(byToken.body));
  assert.deepStrictEqual(byToken.body.packages, []);
  assert.strictEqual((await call('devadmin:Rel#Pass1', '10.0.1.3')).status, 200);
  assert.strictEqual((await call(TOKEN + 'x', '10.0.1.4')).status, 403);
  // too many wrong keys: that address is locked out, the right key too; another address is not
  for (let i = 0; i < 12; i++) await call('devadmin:nope', '10.0.1.5');
  const locked = await call(TOKEN, '10.0.1.5');
  assert.strictEqual(locked.status, 429);
  assert.strictEqual(locked.body.code, 'locked');
  assert.strictEqual((await call(TOKEN, '10.0.1.6')).status, 200);
});
