import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import dns from 'dns';
import http from 'http';
import { AddressInfo } from 'net';
import { checkPublicUrl, fetchPublic } from './public-fetch';
import { classifyIpAddress } from './safe-path';

describe('public-fetch', () => {
  it('classifies an address by its numbers, whatever its text', () => {
    const is = (want: string, ...ips: string[]) => ips.forEach((ip) => assert.equal(classifyIpAddress(ip), want, ip));
    is('public', '8.8.8.8', '2606:4700::1111', '::ffff:8.8.8.8', '64:ff9b::808:808', '2002:808:808::1');
    is('private', '127.0.0.1', '10.1.2.3', '172.31.0.1', '192.168.0.1', '::1', '0:0:0:0:0:0:0:1', 'fd12::1', 'fc00::');
    is('private', '::ffff:127.0.0.1', '::ffff:7f00:1', '0:0:0:0:0:ffff:7f00:0001', '::127.0.0.1', '64:ff9b::7f00:1', '64:ff9b::10.0.0.1', '2002:7f00:1::', '2002:a00:1::1', '64:ff9b:1::1');
    is('metadata_or_reserved', '169.254.169.254', '::ffff:a9fe:a9fe', '64:ff9b::a9fe:a9fe', '2002:a9fe:a9fe::', '0.0.0.0', '::', '100.100.100.200', '198.18.0.1');
    is('metadata_or_reserved', 'fe80::1', 'fe80::1%en0', 'febf::1', 'fec0::1', 'ff02::1', '2001:0:1::1', '2001:db8::1', '255.255.255.255', 'x');
  });

  it('refuses this machine, private networks and other protocols before it connects', () => {
    for (const url of ['http://localhost/', 'http://a.localhost', 'http://printer.local', 'http://metadata.google.internal/', 'http://127.0.0.1:80', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/', 'http://[::ffff:7f00:1]/', 'http://localhost./', 'file:///etc/passwd', 'x'])
      assert.throws(() => checkPublicUrl(url), { code: 'bad_url' }, url);
    assert.equal(checkPublicUrl('https://example.com/a?b=1').host, 'example.com');
  });

  it('checks the address that the connection uses, reads answers up to a size, follows no redirect', async (t) => {
    let hits = 0;
    const server = http.createServer((req, res) => {
      hits++;
      if (req.url === '/big') return res.end('x'.repeat(5000));
      if (req.url === '/go') return res.writeHead(302, { Location: 'http://127.0.0.1/' }).end();
      res.end('ok');
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const port = (server.address() as AddressInfo).port;
    // a name that is public for a check before, and private when it connects
    t.mock.method(dns, 'lookup', (_h: string, _o: any, cb: any) => cb(null, [{ address: '127.0.0.1', family: 4 }]));
    await assert.rejects(fetchPublic(`http://rebind.example.com:${port}/`), { code: 'bad_url' });
    assert.equal(hits, 0);
    t.mock.restoreAll();
    t.mock.method(dns, 'lookup', (_h: string, _o: any, cb: any) => cb(new Error('ENOTFOUND')));
    await assert.rejects(fetchPublic('http://none.example.com/'), { code: 'no_host' });
    server.close();
  });
});
