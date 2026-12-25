import { describe, it, afterEach } from 'node:test';
import * as assert from 'node:assert/strict';
import { getClientIp, ipLimitKey, isTrustedProxyIp, normalizeIp } from './client-ip';
import { isHttpsRequest } from './dev-session';

const req = (remoteAddress: string, headers: Record<string, string | string[]> = {}) => ({ socket: { remoteAddress }, headers });

describe('client-ip', () => {
  const saved = { header: process.env.CLIENT_IP_HEADER, proxies: process.env.TRUSTED_PROXY_IPS };
  afterEach(() => {
    if (saved.header === undefined) delete process.env.CLIENT_IP_HEADER;
    else process.env.CLIENT_IP_HEADER = saved.header;
    if (saved.proxies === undefined) delete process.env.TRUSTED_PROXY_IPS;
    else process.env.TRUSTED_PROXY_IPS = saved.proxies;
  });

  it('normalizeIp keeps addresses only', () => {
    assert.equal(normalizeIp('::ffff:203.0.113.5'), '203.0.113.5');
    assert.equal(normalizeIp(' 2001:DB8::1 '), '2001:db8::1');
    assert.equal(normalizeIp('[2001:db8::1]'), '2001:db8::1');
    assert.equal(normalizeIp('fe80::1%eth0'), 'fe80::1');
    assert.equal(normalizeIp('not-an-ip'), '');
    assert.equal(normalizeIp('1.2.3.4<script>'), '');
    assert.equal(normalizeIp(undefined), '');
  });

  it('trusts loopback and private networks by default, only TRUSTED_PROXY_IPS when set', () => {
    delete process.env.TRUSTED_PROXY_IPS;
    for (const ip of ['127.0.0.1', '::1', '::ffff:127.0.0.1', '172.17.0.1', '10.0.0.2', '192.168.1.1', 'fd00::1', 'fe80::1'])
      assert.equal(isTrustedProxyIp(ip), true, ip);
    for (const ip of ['203.0.113.5', '172.32.0.1', '2001:db8::1', '']) assert.equal(isTrustedProxyIp(ip), false, ip);
    process.env.TRUSTED_PROXY_IPS = '198.51.100.7, 2001:db8::9';
    assert.equal(isTrustedProxyIp('198.51.100.7'), true);
    assert.equal(isTrustedProxyIp('2001:db8::9'), true);
    assert.equal(isTrustedProxyIp('127.0.0.1'), false);
    // nothing in it is an address: nobody is trusted, not everyone private
    process.env.TRUSTED_PROXY_IPS = '10.0.0.0/8';
    assert.equal(isTrustedProxyIp('10.0.0.2'), false);
  });

  it('isHttpsRequest: x-forwarded-proto only from a proxy', () => {
    delete process.env.TRUSTED_PROXY_IPS;
    assert.equal(isHttpsRequest(req('127.0.0.1', { 'x-forwarded-proto': 'https' }) as any), true);
    assert.equal(isHttpsRequest(req('203.0.113.5', { 'x-forwarded-proto': 'https' }) as any), false);
  });

  it('behind nginx (loopback or the docker gateway): the X-Real-IP of the proxy', () => {
    assert.equal(getClientIp(req('127.0.0.1', { 'x-real-ip': '203.0.113.5' })), '203.0.113.5');
    assert.equal(getClientIp(req('::ffff:172.17.0.1', { 'x-real-ip': '203.0.113.6' })), '203.0.113.6');
    assert.equal(getClientIp(req('127.0.0.1')), '127.0.0.1');
    // not an address: the connection's
    assert.equal(getClientIp(req('127.0.0.1', { 'x-real-ip': 'evil' })), '127.0.0.1');
  });

  it('a client on the internet cannot choose its address with the headers', () => {
    assert.equal(getClientIp(req('203.0.113.5', { 'x-real-ip': '1.1.1.1', 'x-forwarded-for': '1.1.1.1' })), '203.0.113.5');
  });

  it('CLIENT_IP_HEADER: x-forwarded-for uses the last address (the one the proxy added), none the connection', () => {
    process.env.CLIENT_IP_HEADER = 'x-forwarded-for';
    assert.equal(getClientIp(req('127.0.0.1', { 'x-forwarded-for': '9.9.9.9, 203.0.113.5' })), '203.0.113.5');
    process.env.CLIENT_IP_HEADER = 'none';
    assert.equal(getClientIp(req('127.0.0.1', { 'x-real-ip': '203.0.113.5' })), '127.0.0.1');
  });

  it('TRUSTED_PROXY_HOPS: the address the first of several proxies added', () => {
    process.env.CLIENT_IP_HEADER = 'x-forwarded-for';
    process.env.TRUSTED_PROXY_HOPS = '3';
    try {
      // the client sent 6.6.6.6; the CDN added the client, the balancer the CDN, the ingress the balancer
      const xff = '6.6.6.6, 203.0.113.5, 198.51.100.1, 10.0.0.7';
      assert.equal(getClientIp(req('10.0.0.9', { 'x-forwarded-for': xff })), '203.0.113.5');
      assert.equal(getClientIp(req('10.0.0.9', { 'x-forwarded-for': '203.0.113.5' })), '10.0.0.9', 'fewer than the proxies: what is there, the client may have written');
    } finally {
      delete process.env.TRUSTED_PROXY_HOPS;
    }
  });

  it('ipLimitKey groups IPv6 by its /64', () => {
    assert.equal(ipLimitKey('203.0.113.5'), '203.0.113.5');
    assert.equal(ipLimitKey('2001:db8:1:2:aaaa::1'), '2001:db8:1:2::/64');
    assert.equal(ipLimitKey('2001:db8:1:2:bbbb:cccc:dddd:eeee'), '2001:db8:1:2::/64');
    assert.equal(ipLimitKey('2001:db8::1'), '2001:db8:0:0::/64');
    assert.equal(ipLimitKey('::1'), '0:0:0:0::/64');
    assert.equal(ipLimitKey(''), 'unknown');
  });
});
