// The benchmarks of apps/native-bench: node apps/native-bench/scripts/run.js <target ...> [--times=3] [--vm="Windows 11"] [--llvm-mingw=<dir>] [--android=<serial>] [--iphone=<udid> --team=<id>] [--tag=<name>]
// What the targets are: see below and README.md. Results: apps/native-bench/results/<target>.json, which charts.js makes pictures of.
const { spawnSync, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '../../..');
const args = process.argv.slice(2);
const option = (name, fallback) => (args.find((a) => a.startsWith(`--${name}=`)) || `--${name}=${fallback}`).slice(name.length + 3);
const vm = `--vm=${option('vm', 'Windows 11')}`;
const mingw = option('llvm-mingw', '') ? [`--llvm-mingw=${path.resolve(option('llvm-mingw', ''))}`] : [];
const windows = ['windows', '--one-file', ...mingw];
const software = '--env=LUPINE_RENDERER=software';

const targets = {
  // the engines, all with the same drawing
  'macos-hermes': ['macos'],
  'macos-hermes-prebuilt': ['macos', '--hermes=prebuilt'],
  'macos-quickjs': ['macos', '--engine=quickjs'],
  // the app as machine code (Static Hermes), experimental
  'macos-hermes-aot': ['macos', '--aot'],
  'windows-hermes-aot': [...windows, vm, '--aot'],
  'windows-hermes': [...windows, vm],
  'windows-hermes-prebuilt': [...windows, vm, '--hermes=prebuilt'],
  'windows-quickjs': [...windows, vm, '--engine=quickjs'],
  // the drawing, all with the same engine (windows-hermes is Direct2D)
  'windows-software': [...windows, vm, software],
  wine: [...windows],
  // a browser: Chromium without a window (playwright-core), V8 with its JIT; no times of painting
  web: ['web'],
  // other devices
  'ios-simulator': ['ios'],
  iphone: ['ios', '--device', `--serial=${option('iphone', '')}`, `--team=${option('team', '')}`, ...(option('iphone-id', '') ? [`--id=${option('iphone-id', '')}`] : [])],
  android: ['android', `--serial=${option('android', '')}`, '--abis=arm64-v8a', ...(option('android-id', '') ? [`--id=${option('android-id', '')}`] : [])],
  'ios-simulator-aot': ['ios', '--aot'],
  'iphone-aot': ['ios', '--aot', '--device', `--serial=${option('iphone', '')}`, `--team=${option('team', '')}`, ...(option('iphone-id', '') ? [`--id=${option('iphone-id', '')}`] : [])],
  'android-aot': ['android', '--aot', `--serial=${option('android', '')}`, '--abis=arm64-v8a', ...(option('android-id', '') ? [`--id=${option('android-id', '')}`] : [])],
};
const build = (t) => t.filter((a) => !a.startsWith('--env=') && !a.startsWith('--vm=')).join(' ');

const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
/** the web: built once, opened in Chromium; the lines of the console as a log of the test runner */
const runWeb = async (out) => {
  const built = spawnSync('node', [path.join(root, 'packages/lupine.native.core/bin/lupine-native.js'), 'web', '--release', '--app=apps/native-bench', `--out=${out}`], { cwd: root, encoding: 'utf8' });
  if (built.status) throw new Error(`web: ${(built.stdout + built.stderr).slice(-800)}`);
  let pw;
  try {
    pw = require.resolve('playwright-core', { paths: [root, process.cwd()] });
  } catch {
    throw new Error('web: npm i -D playwright-core && npx playwright install chromium-headless-shell');
  }
  return require('./web-run')(out, Number(option('seconds', '240')), require(pw));
};

const run = async (name) => {
  const target = targets[name];
  if (!target) throw new Error(`no ${name}; there are ${Object.keys(targets).join(', ')}`);
  // the same program for the targets that differ only in how it is started
  const folder = Object.keys(targets).find((k) => build(targets[k]) === build(target));
  const out = path.join(root, 'dist/native/bench', folder);
  const times = Number(option('times', '3'));
  const all = [];
  for (let i = 0; i < times; i++) {
    let text = '';
    let output = '';
    if (name === 'web') text = await runWeb(out);
    else {
      const { stdout, stderr } = spawnSync('node', [path.join(root, 'packages/lupine.native.core/bin/lupine-native.js'), 'test', ...target, '--release', '--app=apps/native-bench', '--jobs=4', '--seconds=240', `--out=${out}`], { cwd: root, encoding: 'utf8', maxBuffer: 1e9 });
      const log = path.join(out, 'test-run/log.txt');
      text = fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '';
      output = stdout + stderr;
    }
    const lines = [...text.matchAll(/TEST BENCH (\{.*\})/g)].map((m) => JSON.parse(m[1]));
    if (!/RESULT PASSED/.test(text)) throw new Error(`${name}: ${(output || text).slice(-800)}`);
    all.push(lines);
    console.log(`[bench] ${name} ${i + 1}/${times}, load ${os.loadavg()[0].toFixed(1)}`);
  }
  const values = {};
  for (const lines of all)
    for (const l of lines) {
      if (l.suite === 'about') continue;
      for (const [k, v] of Object.entries(l)) if (k !== 'suite' && k !== 'name') ((values[l.suite] ||= {})[l.name] ||= {})[k] = [...(values[l.suite][l.name][k] || []), v];
    }
  const result = { target: name, date: new Date().toISOString().slice(0, 16), host: `${os.cpus()[0].model.trim()}, load ${os.loadavg().map((n) => n.toFixed(1)).join(' ')}`, times, about: all[0].find((l) => l.suite === 'about') };
  for (const suite in values) {
    result[suite] = {};
    for (const n in values[suite]) {
      result[suite][n] = {};
      for (const k in values[suite][n]) result[suite][n][k] = { median: median(values[suite][n][k]), min: Math.min(...values[suite][n][k]), max: Math.max(...values[suite][n][k]) };
    }
  }
  const file = path.join(__dirname, '../results', `${name}${option('tag', '') && `-${option('tag', '')}`}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(result, null, 1) + '\n');
};

const wanted = args.filter((a) => !a.startsWith('--'));
if (!wanted.length) console.log(`node apps/native-bench/scripts/run.js <${Object.keys(targets).join(' | ')}> ...`);
(async () => {
  for (const name of wanted) {
    try {
      await run(name);
    } catch (e) {
      console.error(`[bench] ${e.message}`);
      process.exitCode = 1;
    }
  }
})();
