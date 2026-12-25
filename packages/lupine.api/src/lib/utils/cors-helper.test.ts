import test from 'node:test';
import assert from 'node:assert';
import { ServerResponse } from 'http';
import { IncomingMessage } from 'http';
import {
  extractHostFromOrigin,
  isAdminPath,
  isHostTrusted,
  isOwnOrigin,
  setSafeCorsHeaders,
} from './cors-helper';
import { ServerRequest } from '../../models/locals-props';
import { corsMiddleware, setAccessControlAllowHost } from '../../server/middlewares/cors';

const createMockReq = (origin: string | undefined, hosts: string[]): ServerRequest => {
  return {
    headers: { origin },
    locals: { hostPath: { hosts } },
  } as unknown as ServerRequest;
};

const createMockRes = () => {
  const headers: Record<string, string> = {};
  return {
    setHeader: (name: string, value: string) => {
      headers[name.toLowerCase()] = value;
    },
    _getHeader: (name: string) => headers[name.toLowerCase()],
    _headers: headers,
  } as unknown as ServerResponse & { _getHeader: (n: string) => string | undefined };
};

test('cors-helper', async (t) => {
  await t.test('extractHostFromOrigin parses host and port', () => {
    assert.strictEqual(extractHostFromOrigin('https://example.com'), 'example.com');
    assert.strictEqual(extractHostFromOrigin('http://localhost:8080'), 'localhost:8080');
    assert.strictEqual(extractHostFromOrigin('https://sub.example.com'), 'sub.example.com');
    assert.strictEqual(extractHostFromOrigin('null'), undefined);
    assert.strictEqual(extractHostFromOrigin(undefined), undefined);
    assert.strictEqual(extractHostFromOrigin('not-a-url'), undefined);
  });

  await t.test('isHostTrusted: the host itself, its subdomains only when the list says so', () => {
    assert.strictEqual(isHostTrusted('example.com', ['example.com']), true);
    assert.strictEqual(isHostTrusted('sub.example.com', ['example.com']), false);
    assert.strictEqual(isHostTrusted('a.b.example.com', ['*.example.com']), true);
    assert.strictEqual(isHostTrusted('example.com', ['*.example.com']), false);
    assert.strictEqual(isHostTrusted('notexample.com', ['*.example.com']), false);
    assert.strictEqual(isHostTrusted('Example.com', ['example.com/s']), true);
    assert.strictEqual(isHostTrusted('evil.com', ['example.com']), false);
    assert.strictEqual(isHostTrusted('notexample.com', ['example.com']), false);
    assert.strictEqual(isHostTrusted('example.com.evil.com', ['example.com']), false);
    assert.strictEqual(isHostTrusted('anything', []), false);
    assert.strictEqual(isHostTrusted('anything', ['*']), true);
  });

  await t.test('isOwnOrigin: the same host, a host of the app, no page at all', () => {
    const ask = (headers: Record<string, string>, hosts: string[] = [], corsHosts: string[] = [], opts = {}) =>
      isOwnOrigin({ headers: { host: 'shop.example.com', ...headers }, locals: { hostPath: { hosts, corsHosts } } }, opts);
    assert.strictEqual(ask({}), true);
    assert.strictEqual(ask({ origin: 'https://shop.example.com' }), true);
    assert.strictEqual(ask({ origin: 'https://blog.example.com' }, ['example.com']), false);
    assert.strictEqual(ask({ origin: 'https://www.example.com' }, ['www.example.com', 'shop.example.com']), true);
    assert.strictEqual(ask({ origin: 'null' }), false);
    assert.strictEqual(ask({ origin: 'https://shop.example.com', host: '127.0.0.1:11080', 'sec-fetch-site': 'same-origin' }), true, 'a proxy changed Host');
    assert.strictEqual(ask({ origin: 'https://partner.com' }, [], ['partner.com']), false);
    assert.strictEqual(ask({ origin: 'https://partner.com' }, [], ['partner.com'], { corsHosts: true }), true);
  });

  await t.test('the admin answers no other site, also not a trusted one', async () => {
    for (const url of ['/api/admin/auth', '/api/cms/admin/data', '/api/admin']) {
      const req = createMockReq('https://partner.com', ['partner.com']);
      (req.locals as any).urlWithoutQuery = url;
      const res = createMockRes();
      setSafeCorsHeaders(req, res, true);
      await corsMiddleware(req, res, async () => {});
      assert.strictEqual(res._getHeader('access-control-allow-origin'), undefined, url);
    }
    assert.strictEqual(isAdminPath('/api/shop/administration'), false);
    assert.strictEqual(isAdminPath('/api/orders'), false);
  });

  await t.test('cors middleware: the hosts of the app, not those of another app of the server', async () => {
    const ask = async (origin: string) => {
      const res = createMockRes();
      await corsMiddleware(createMockReq(origin, ['shop.example.com']), res, async () => {});
      return res._getHeader('access-control-allow-credentials');
    };
    assert.strictEqual(await ask('https://shop.example.com'), 'true');
    assert.strictEqual(await ask('https://blog.example.com'), undefined);
    setAccessControlAllowHost(['localhost']);
    assert.strictEqual(await ask('http://localhost'), 'true');
    assert.strictEqual(await ask('https://shop.example.com'), 'true', 'the hosts of the app stay');
    setAccessControlAllowHost([]);
  });

  await t.test('reflects trusted origin with credentials', () => {
    const req = createMockReq('https://example.com', ['example.com']);
    const res = createMockRes();
    setSafeCorsHeaders(req, res, true);
    assert.strictEqual(res._getHeader('access-control-allow-origin'), 'https://example.com');
    assert.strictEqual(res._getHeader('access-control-allow-credentials'), 'true');
  });

  await t.test('does NOT reflect untrusted origin (security fix)', () => {
    const req = createMockReq('https://evil.com', ['example.com']);
    const res = createMockRes();
    setSafeCorsHeaders(req, res, true);
    assert.strictEqual(res._getHeader('access-control-allow-origin'), undefined);
    assert.strictEqual(res._getHeader('access-control-allow-credentials'), undefined);
  });

  await t.test('allows public wildcard when no Origin header is present', () => {
    const req = createMockReq(undefined, ['example.com']);
    const res = createMockRes();
    setSafeCorsHeaders(req, res, true);
    assert.strictEqual(res._getHeader('access-control-allow-origin'), '*');
    assert.strictEqual(res._getHeader('access-control-allow-credentials'), undefined);
  });

  await t.test('does not set credentials header when allowCredentials is false', () => {
    const req = createMockReq('https://example.com', ['example.com']);
    const res = createMockRes();
    setSafeCorsHeaders(req, res, false);
    assert.strictEqual(res._getHeader('access-control-allow-origin'), 'https://example.com');
    assert.strictEqual(res._getHeader('access-control-allow-credentials'), undefined);
  });

  await t.test('always sets Vary: Origin', () => {
    const req = createMockReq('https://evil.com', ['example.com']);
    const res = createMockRes();
    setSafeCorsHeaders(req, res, true);
    assert.strictEqual(res._getHeader('vary'), 'Origin');
  });

  await t.test('wildcard hosts do not enable Allow-Credentials even with Origin header', () => {
    const req = createMockReq('https://evil.com', ['*']);
    const res = createMockRes();
    setSafeCorsHeaders(req, res, true);
    assert.strictEqual(res._getHeader('access-control-allow-origin'), '*');
    assert.strictEqual(res._getHeader('access-control-allow-credentials'), undefined);
    assert.strictEqual(res._getHeader('vary'), 'Origin');
  });
});
