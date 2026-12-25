import test from 'node:test';
import assert from 'node:assert/strict';
import { HostToPath, splitHostPath } from './host-to-path';
import { HostToPathProps } from '../models';

const createMockProp = (appName: string, hosts: string[], webPath: string = '/web'): HostToPathProps => ({
  appName,
  hosts,
  webPath,
  dataPath: '/data',
  apiPath: '/api',
  dbConfig: {} as any,
});

test('HostToPath Domain Resolution', async (t) => {
  t.beforeEach(() => {
    HostToPath.setHostToPathList([]); // Reset before each test
  });

  await t.test('Should match exact hosts using Array.includes (Line 16)', () => {
    HostToPath.setHostToPathList([
      createMockProp('doc', ['w1.example.com', 'localhost', '127.0.0.1']),
      createMockProp('demo', ['w2.example.com', 'demo.local']),
    ]);

    assert.equal(HostToPath.findHostPath('localhost')?.appName, 'doc');
    assert.equal(HostToPath.findHostPath('127.0.0.1')?.appName, 'doc');
    assert.equal(HostToPath.findHostPath('demo.local')?.appName, 'demo');
  });

  await t.test('STRICT_HOSTS: only the hosts that are named, and *.', () => {
    process.env.STRICT_HOSTS = 'true';
    try {
      HostToPath.setHostToPathList([createMockProp('shop', ['example.com', '*.shop.example.com', 'example.com/s'])]);
      assert.equal(HostToPath.findHostPath('example.com')?.appName, 'shop');
      assert.equal(HostToPath.findHostPath('a.shop.example.com')?.appName, 'shop');
      assert.equal(HostToPath.findHostPath('user1.example.com'), undefined);
      assert.equal(HostToPath.findHostPath('user1.example.com', '/s/1'), undefined);
    } finally {
      delete process.env.STRICT_HOSTS;
    }
    assert.equal(HostToPath.findHostPath('user1.example.com')?.appName, 'shop');
  });

  await t.test('Should match subdomains using string.endsWith (Line 26)', () => {
    HostToPath.setHostToPathList([
      createMockProp('corp', ['internal.company.com']),
      createMockProp('wildcard', ['demo.com', 'sample-domain.com']),
    ]);

    // exact matches
    assert.equal(HostToPath.findHostPath('demo.com')?.appName, 'wildcard');

    // subdomain matches
    assert.equal(HostToPath.findHostPath('api.demo.com')?.appName, 'wildcard');
    assert.equal(HostToPath.findHostPath('w3.sample-domain.com')?.appName, 'wildcard');
    assert.equal(HostToPath.findHostPath('deep.sub.internal.company.com')?.appName, 'corp');
  });

  await t.test('Should fallback to empty hosts app when no match is found (Line 34)', () => {
    HostToPath.setHostToPathList([
      createMockProp('doc', ['w1.example.com']),
      createMockProp('default-app', []),
    ]);

    assert.equal(HostToPath.findHostPath('w1.example.com')?.appName, 'doc');

    // Non-existent hosts should fall back to the app with zero hosts
    assert.equal(HostToPath.findHostPath('unknown.com')?.appName, 'default-app');
    assert.equal(HostToPath.findHostPath('random-host.net')?.appName, 'default-app');
  });

  await t.test('Should return undefined when nothing matches and no empty host fallback exists', () => {
    HostToPath.setHostToPathList([
      createMockProp('app1', ['domain1.com']),
      createMockProp('app2', ['domain2.com']),
    ]);

    assert.equal(HostToPath.findHostPath('domain1.com')?.appName, 'app1');
    assert.equal(HostToPath.findHostPath('unknown-domain.com'), undefined);
  });

  await t.test('Should skip items lacking webPath configuration', () => {
    // Both tests includes and endsWith skip if webPath is falsy
    HostToPath.setHostToPathList([
      createMockProp('hidden-app', ['hidden.com'], ''),
      createMockProp('visible-app', ['visible.com']),
      createMockProp('fallback-hidden', [], ''),
    ]);

    assert.equal(HostToPath.findHostPath('hidden.com'), undefined);
    assert.equal(HostToPath.findHostPath('sub.hidden.com'), undefined);
    assert.equal(HostToPath.findHostPath('unknown.com'), undefined); // empty host has no webPath so it fails

    assert.equal(HostToPath.findHostPath('visible.com')?.appName, 'visible-app');
  });

  await t.test('Should match hosts case-insensitively with whitespace trimmed', () => {
    HostToPath.setHostToPathList([
      createMockProp('site-a', [' Example.COM ']),
    ]);

    assert.equal(HostToPath.findHostPath('EXAMPLE.COM')?.appName, 'site-a');
    assert.equal(HostToPath.findHostPath('Api.Example.Com')?.appName, 'site-a');
  });
  await t.test('An app at a path of a host (host/path): that path and below, the rest to the host app', () => {
    HostToPath.setHostToPathList([
      createMockProp('home', ['*']),
      createMockProp('shops', ['example.com/s', 'localhost/s/']),
      createMockProp('deep', ['example.com/s/deep']),
    ]);

    assert.equal(HostToPath.findHostPath('example.com', '/s')?.appName, 'shops');
    assert.equal(HostToPath.findHostPath('example.com', '/s/')?.appName, 'shops');
    assert.equal(HostToPath.findHostPath('example.com', '/s/cafe/t/abc?x=1')?.appName, 'shops');
    assert.equal(HostToPath.findHostPath('EXAMPLE.com', '/S/cafe')?.appName, 'shops');
    assert.equal(HostToPath.findHostPath('localhost', '/s/api/x')?.appName, 'shops');
    // the longest path wins
    assert.equal(HostToPath.findHostPath('example.com', '/s/deep/1')?.appName, 'deep');
    // not under the path
    assert.equal(HostToPath.findHostPath('example.com', '/shop')?.appName, 'home');
    assert.equal(HostToPath.findHostPath('example.com', '/')?.appName, 'home');
    assert.equal(HostToPath.findHostPath('example.com')?.appName, 'home');
    assert.equal(HostToPath.findHostPath('other.com', '/s/x')?.appName, 'home');
  });

  await t.test('A path entry is not a host of its own', () => {
    HostToPath.setHostToPathList([createMockProp('shops', ['example.com/s']), createMockProp('site', ['example.com'])]);
    assert.equal(HostToPath.findHostPath('example.com', '/x')?.appName, 'site');
    assert.equal(HostToPath.findHostPath('example.com', '/s/x')?.appName, 'shops');
    assert.equal(splitHostPath('Example.com/s/').path, '/s');
    assert.equal(splitHostPath('example.com').path, '');
  });
});
