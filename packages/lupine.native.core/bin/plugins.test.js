const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { it } = require('node:test');
const plugins = require('./plugins');

it('httpHosts: only the hosts that are named, on Android and Apple', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lupine-plugins-'));
  const xml = path.join(dir, 'plugins/res/xml/lupine_network.xml');
  const config = { name: 'x', httpHosts: ['Books.example.com', 'example.org'] };
  assert.match(plugins.android([], dir, config, false).manifest.attributes, /networkSecurityConfig="@xml\/lupine_network"/);
  let text = fs.readFileSync(xml, 'utf8');
  assert.match(text, /<base-config cleartextTrafficPermitted="false" \/>/);
  assert.deepEqual([...text.matchAll(/<domain includeSubdomains="true">(.*?)<\/domain>/g)].map((m) => m[1]), ['books.example.com', 'example.org']);
  plugins.android([], dir, config, true);
  assert.match(fs.readFileSync(xml, 'utf8'), /<base-config cleartextTrafficPermitted="true" \/>/);
  // without any: as before, and the file is gone
  assert.equal(plugins.android([], dir, { name: 'x' }, false).manifest.attributes, '');
  assert.equal(fs.existsSync(xml), false);

  await plugins.apple([], dir, config, 'ios');
  text = fs.readFileSync(path.join(dir, 'plugins/hosts.xml'), 'utf8');
  assert.equal((text.match(/NSExceptionAllowsInsecureHTTPLoads<\/key><true\/>/g) || []).length, 2);
  await plugins.apple([], dir, { name: 'x' }, 'ios');
  assert.equal(fs.readFileSync(path.join(dir, 'plugins/hosts.xml'), 'utf8'), '');
  for (const wrong of ['http://example.com', '*', 'com', 'a.b"/>']) assert.throws(() => plugins.android([], dir, { httpHosts: [wrong] }, false), /httpHosts/);
  fs.rmSync(dir, { recursive: true });
});
