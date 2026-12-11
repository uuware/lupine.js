const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const weapp = require('./weapp');

const read = (dir, file) => fs.readFileSync(path.join(dir, file), 'utf8');

test('weapp: the project of a mini program', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'weapp-'));
  weapp.project({ dir, config: { name: 'Demo', orientation: 'landscape' }, appid: 'wx123' });
  const app = JSON.parse(read(dir, 'app.json'));
  assert.deepStrictEqual(app.pages, ['pages/index/index']);
  assert.strictEqual(app.renderer, 'skyline');
  assert.strictEqual(app.window.navigationStyle, 'custom');
  assert.strictEqual(app.window.pageOrientation, 'landscape');
  assert.strictEqual(JSON.parse(read(dir, 'project.config.json')).appid, 'wx123');
  const wxml = read(dir, 'components/ln-tree/index.wxml');
  // one template per level, the last one has only components
  for (let k = 0; k < weapp.LEVELS; k++) assert.ok(wxml.includes(`<template name="L${k}">`));
  assert.ok(!wxml.includes(`name="L${weapp.LEVELS}"`));
  assert.ok(wxml.includes('<ln-tree wx:for="{{n.c}}"'));
  assert.ok(read(dir, 'app.js').startsWith("require('./lupine.js')"));
  assert.ok(read(dir, 'pages/index/index.wxml').includes('page-container'));
});

test('weapp: tests start the app when the runner says so', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'weapp-'));
  weapp.project({ dir, config: { name: 'Demo' }, test: true });
  assert.ok(read(dir, 'app.js').includes('__lupineLoad'));
  assert.strictEqual(JSON.parse(read(dir, 'project.config.json')).appid, 'touristappid');
});

test('douyin: the same project with its file types', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'douyin-'));
  weapp.project({ dir, config: { name: 'Demo' }, flavor: 'douyin' });
  const ttml = read(dir, 'components/ln-tree/index.ttml');
  assert.ok(ttml.includes('tt:for') && !ttml.includes('wx:'));
  assert.ok(fs.existsSync(path.join(dir, 'components/ln-tree/index.ttss')));
  assert.strictEqual(JSON.parse(read(dir, 'app.json')).renderer, undefined);
});

test('weapp: the levels are those of the runtime', () => {
  const runtime = fs.readFileSync(path.join(__dirname, '../shells/weapp/src/runtime.ts'), 'utf8');
  assert.strictEqual(Number(/export const LEVELS = (\d+)/.exec(runtime)[1]), weapp.LEVELS);
});

test('douyin: files that use globalThis find the real one first', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'douyin-'));
  weapp.project({ dir, config: { name: 'Demo' }, flavor: 'douyin' });
  for (const f of ['app.js', 'pages/index/index.js', 'components/ln-tree/index.js']) assert.ok(read(dir, f).startsWith('globalThis = (function () { return this; })();'), f);
  fs.writeFileSync(path.join(dir, 'lupine.js'), '"use strict";globalThis.x = 1;');
  weapp.douyinBundle(path.join(dir, 'lupine.js'));
  weapp.douyinBundle(path.join(dir, 'lupine.js'));
  assert.match(read(dir, 'lupine.js'), /^globalThis = .*\n\(function \(\) \{\n"use strict";globalThis\.x = 1;\n\}\)\(\);\n$/);
});

test('weapp: what does not fit in the main package goes to the server', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'weapp-'));
  weapp.project({ dir, config: { name: 'Demo' } });
  fs.mkdirSync(path.join(dir, 'assets/sub'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'assets/big-AAAA.mp3'), Buffer.alloc(1500 * 1024));
  fs.writeFileSync(path.join(dir, 'assets/font-BBBB.ttf.bin'), Buffer.alloc(700 * 1024));
  fs.writeFileSync(path.join(dir, 'assets/small-CCCC.png'), Buffer.alloc(10 * 1024));
  fs.writeFileSync(path.join(dir, 'assets/sub/deep.png'), Buffer.alloc(10 * 1024));
  const files = weapp.remoteAssets(dir, 'https://example.com/api/mini/v1/assets/demo/');
  assert.deepStrictEqual(files, { 'big-AAAA.mp3': 1500 * 1024 });
  assert.ok(fs.existsSync(`${dir}-remote/big-AAAA.mp3`) && !fs.existsSync(path.join(dir, 'assets/big-AAAA.mp3')));
  assert.ok(read(dir, 'app.js').startsWith('globalThis.__lupineRemote = {"base":"https://example.com/api/mini/v1/assets/demo","files":{"big-AAAA.mp3":1536000}};\n'));
  // again (the build again): one line, and nothing moves when it fits
  fs.renameSync(`${dir}-remote/big-AAAA.mp3`, path.join(dir, 'assets/big-AAAA.mp3'));
  fs.writeFileSync(path.join(dir, 'assets/big-AAAA.mp3'), Buffer.alloc(100 * 1024));
  assert.deepStrictEqual(weapp.remoteAssets(dir, 'https://example.com/x'), {});
  assert.ok(!read(dir, 'app.js').includes('__lupineRemote'));
  // the name as the app knows it: without the .bin of assets()
  fs.writeFileSync(path.join(dir, 'assets/font-BBBB.ttf.bin'), Buffer.alloc(2100 * 1024));
  assert.deepStrictEqual(Object.keys(weapp.remoteAssets(dir, 'https://example.com/x')), ['font-BBBB.ttf']);
});

test('weapp: code in subpackages, not in the main package', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'weapp-'));
  weapp.project({ dir, config: { name: 'Demo', weapp: { subpackages: { three: 'src/three/package.ts' } } } });
  assert.deepStrictEqual(JSON.parse(read(dir, 'app.json')).subpackages, [{ root: 'three/', pages: [] }]);
  assert.ok(read(dir, 'app.js').startsWith(`globalThis.__lupineModules = { "three": () => require.async('./three/index.js') };\nrequire('./lupine.js');`));
  // the subpackage doesn't count for the main package
  fs.mkdirSync(path.join(dir, 'three'));
  fs.writeFileSync(path.join(dir, 'three/index.js'), Buffer.alloc(1900 * 1024));
  fs.mkdirSync(path.join(dir, 'assets'));
  fs.writeFileSync(path.join(dir, 'assets/big-AAAA.mp3'), Buffer.alloc(1500 * 1024));
  assert.deepStrictEqual(weapp.remoteAssets(dir, 'https://example.com/x'), {});
  assert.ok(weapp.checkSize(dir) < 2 * 1048576);
  // Douyin: no subpackages of code; names that would be folders of the project are refused
  const douyin = fs.mkdtempSync(path.join(os.tmpdir(), 'douyin-'));
  weapp.project({ dir: douyin, config: { name: 'Demo', weapp: { subpackages: { three: 'x.ts' } } }, flavor: 'douyin' });
  assert.ok(!('subpackages' in JSON.parse(read(douyin, 'app.json'))) && !read(douyin, 'app.js').includes('__lupineModules'));
  assert.throws(() => weapp.subpackagesOf({ weapp: { subpackages: { assets: 'x.ts' } } }), /can't be the name/);
});

test('weapp: a test on a phone knows its build', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'weapp-'));
  weapp.project({ dir, config: { name: 'Demo' }, test: true, report: 'http://127.0.0.1:9431' });
  const app = read(dir, 'app.js');
  const build = /^const build = "([^"]+)";$/m.exec(app);
  assert.ok(build && app.includes("'&build=' + build") && app.includes("answer === 'old'"));
  assert.match(app, /wx\.restartMiniProgram/);
});
