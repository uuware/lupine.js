const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const esbuild = require('esbuild');
const minigame = require('./minigame');

const core = path.join(__dirname, '..');
const read = (dir, file) => fs.readFileSync(path.join(dir, file), 'utf8');

test('minigame: the project of a game', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'minigame-'));
  minigame.project({ dir, core, config: { name: 'Demo', orientation: 'landscape' }, appid: 'wx123' });
  assert.strictEqual(JSON.parse(read(dir, 'game.json')).deviceOrientation, 'landscape');
  const project = JSON.parse(read(dir, 'project.config.json'));
  assert.strictEqual(project.compileType, 'game');
  assert.strictEqual(project.appid, 'wx123');
  assert.strictEqual(read(dir, 'game.js'), "require('./lupine.js');\n");
  assert.ok(fs.statSync(path.join(dir, 'yoga/yoga.wasm')).size > 50000);
});

test('minigame: a test build reports to the runner', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'minigame-'));
  minigame.project({ dir, core, config: { name: 'Demo' }, test: true });
  assert.match(read(dir, 'game.js'), /__lupineReport = "http:\/\/127\.0\.0\.1:9431\/[0-9a-f]{32}"/);
  assert.strictEqual(JSON.parse(read(dir, 'project.config.json')).setting.urlCheck, false);
});

test('minigame: the starter waits for the runtime', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'minigame-'));
  const file = minigame.starter(dir, '/app/src/index.tsx', core);
  assert.match(read(dir, path.basename(file)), /boot\(\(\) => require\("\/app\/src\/index\.tsx"\)\)/);
});

test('minigame: more than 4 MB puts assets/ in a subpackage', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'minigame-'));
  minigame.project({ dir, core, config: { name: 'Demo' }, test: true });
  fs.mkdirSync(path.join(dir, 'assets'));
  fs.writeFileSync(path.join(dir, 'assets/a.mp3'), Buffer.alloc(1024));
  minigame.checkSize(dir);
  assert.strictEqual(JSON.parse(read(dir, 'game.json')).subpackages, undefined);
  assert.doesNotMatch(read(dir, 'game.js'), /__lupineSubpackages/);
  fs.writeFileSync(path.join(dir, 'assets/b.mp3'), Buffer.alloc(5 * 1048576));
  minigame.checkSize(dir);
  minigame.checkSize(dir);
  assert.deepStrictEqual(JSON.parse(read(dir, 'game.json')).subpackages, [{ name: 'assets', root: 'assets/' }]);
  assert.ok(fs.existsSync(path.join(dir, 'assets/game.js')));
  // once, before the reporting of the test build and the bundle
  assert.match(read(dir, 'game.js'), /^globalThis\.__lupineSubpackages = \["assets"\];\nglobalThis\.__lupineReport = [^\n]+\nrequire\('\.\/lupine\.js'\);\n$/);
});

// shells/minigame/src/yoga.ts with yoga.wasm, as the game uses them
const loadYoga = () => {
  const { outputFiles } = esbuild.buildSync({ entryPoints: [path.join(core, 'shells/minigame/src/yoga.ts')], bundle: true, format: 'cjs', write: false, platform: 'neutral' });
  const m = { exports: {} };
  new Function('module', 'exports', outputFiles[0].text)(m, m.exports);
  const bytes = fs.readFileSync(path.join(core, 'shells/minigame/yoga/yoga.wasm'));
  return m.exports.loadYoga((imports) => WebAssembly.instantiate(bytes, imports).then((r) => r.instance));
};

test('minigame: Yoga lays out as the native shells', async () => {
  const y = await loadYoga();
  const root = y.node();
  const a = y.node();
  const b = y.node();
  const text = y.node();
  y.style(root, 'flexDirection', 'row');
  y.style(root, 'padding', 10);
  y.style(root, 'gap', 5);
  y.style(a, 'width', '25%');
  y.style(b, 'flex', 1);
  y.style(b, 'marginTop', 'auto');
  y.measure(text, (w) => ({ width: Math.min(isNaN(w) ? 999 : w, 120), height: 30 }));
  y.insert(root, a, 0);
  y.insert(root, b, 1);
  y.insert(b, text, 0);
  y.layout(root, 400, 300);
  assert.deepStrictEqual(y.frame(a), { x: 10, y: 10, width: 95, height: 280 });
  assert.deepStrictEqual(y.frame(b), { x: 110, y: 260, width: 280, height: 30 });
  assert.strictEqual(y.fresh(a), true);
  assert.strictEqual(y.fresh(a), false);
  y.style(a, 'display', 'none');
  y.layout(root, 400, 300);
  assert.deepStrictEqual(y.frame(b), { x: 10, y: 260, width: 380, height: 30 });
  assert.strictEqual(y.style(a, 'color', 'red'), false);
});
