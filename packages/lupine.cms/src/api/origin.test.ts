// A POST from a page of another site: refused when the browser could have added the visitor's cookies; let through
// when it carries its own key (Authorization: Bearer) and no cookies (an app, a script, another site's page with its
// member's token).
import test from 'node:test';
import assert from 'node:assert';
import { apiCache, asyncLocalStorage } from 'lupine.api';
import { CmsApi } from './index';
import { testDb } from './test-db';

test('POSTs from other sites: cookies refused, a token of its own let through', async (t) => {
  apiCache.set(apiCache.KEYS.DB, await testDb('or_'));
  t.after(() => apiCache.set(apiCache.KEYS.DB, undefined));
  const router = new CmsApi({ langs: ['en'], backups: false }).getRouter();
  const post = async (headers: Record<string, string>) => {
    const url = '/push/device/remove';
    const raw = Buffer.from(JSON.stringify({ token: 'none-of-these-0000' }));
    const req: any = {
      method: 'POST', url, headers: { host: 'shop.example.com', ...headers }, socket: { remoteAddress: '10.2.0.1' },
      locals: { urlWithoutQuery: url, query: new URLSearchParams(), hostPath: { hosts: ['example.com', '*.news.example.com'], corsHosts: ['partner.test'] }, cookies: () => ({ get: (_k: string, d: string) => d }), body: raw, json: () => JSON.parse(raw.toString()) },
    };
    const out = { status: 200, code: '' };
    const res: any = { headersSent: false, writableEnded: false, destroyed: false, setHeader() {}, getHeader() {}, writeHead(s: number) { out.status = s; this.headersSent = true; }, end(x?: unknown) { out.code = x ? JSON.parse(String(x)).code || 'ok' : ''; this.writableEnded = true; } };
    await asyncLocalStorage.run({ uuid: 't', appName: 'origin-test', lang: 'en', hostPath: {} as any, locals: req.locals, req }, () => router.handleRequest(url, req, res));
    return `${out.status} ${out.code}`;
  };
  const bearer = { authorization: 'Bearer abc123' };
  assert.strictEqual(await post({ origin: 'https://evil.test' }), '403 forbidden_origin', 'another site, the cookies of the browser');
  assert.strictEqual(await post({ origin: 'https://evil.test', cookie: 'cms_member=x' }), '403 forbidden_origin');
  assert.strictEqual(await post({ origin: 'https://other.test', ...bearer }), '200 ok', 'its own token, no cookies');
  assert.strictEqual(await post({ origin: 'https://other.test', ...bearer, cookie: 'cms_member=x' }), '403 forbidden_origin', 'a token and cookies');
  assert.strictEqual(await post({ origin: 'https://other.test', authorization: 'Bearer ' }), '403 forbidden_origin', 'an empty token');
  assert.strictEqual(await post({ origin: 'https://shop.example.com', cookie: 'cms_member=x' }), '200 ok', 'its own site');
  for (const h of ['example.com', 'a.news.example.com', 'partner.test']) assert.strictEqual(await post({ origin: `https://${h}`, cookie: 'cms_member=x' }), '200 ok', h);
  assert.strictEqual(await post({ origin: 'https://blog.example.com', cookie: 'cms_member=x' }), '403 forbidden_origin', 'a subdomain is another site');
  assert.strictEqual(await post({ cookie: 'cms_member=x' }), '200 ok', 'no Origin (not a page of a browser)');
});
