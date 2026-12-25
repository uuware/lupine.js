const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { find, read } = require('./harmony-sign');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sign-'));
const folder = path.join(root, 'dist/cert/harmony');
fs.mkdirSync(folder, { recursive: true });
const put = (name, text = '') => fs.writeFileSync(path.join(folder, name), text);
put('key.p12');
put('debug.cer');
put('com.example.a-debug.p7b');
put('sign-debug.json5', `{ signingConfigs: [{ "material": { "storeFile": "key.p12", storePassword: "00", profile: '{id}-debug.p7b', "certpath": "debug.cer" } }] }`);

test('the file: a name, a path, or what lies in dist/cert', () => {
  assert.equal(find({ wanted: 'debug', root }), path.join(folder, 'sign-debug.json5'));
  assert.throws(() => find({ wanted: 'release', root }), /sign-release/);
  assert.equal(find({ root }), undefined);
  fs.writeFileSync(path.join(root, 'dist/cert/harmony-sign-config.json5'), '');
  assert.equal(find({ root }), path.join(root, 'dist/cert/harmony-sign-config.json5'));
  put('sign-release.json5');
  assert.equal(find({ root }), path.join(folder, 'sign-release.json5'));
  assert.equal(find({ wanted: path.join(folder, 'key.p12'), root }), path.join(folder, 'key.p12'));
});
test('paths are complete, the profile is that of the app', () => {
  const text = read(path.join(folder, 'sign-debug.json5'), 'com.example.a');
  const at = (name) => path.join(folder, name).replace(/\\/g, '/');
  assert.ok(text.includes(`"storeFile": "${at('key.p12')}"`) && text.includes(`profile: '${at('com.example.a-debug.p7b')}'`) && text.includes('storePassword: "00"'));
  assert.throws(() => read(path.join(folder, 'sign-debug.json5'), 'com.example.b'), /no profile for com.example.b/);
});
