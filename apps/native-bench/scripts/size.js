// What comes out of a release build of a small app (apps/lupine-template-fullstack-note: tabs, pages, themes, languages):
// node apps/native-bench/scripts/size.js [--app=apps/lupine-template-fullstack-note] [--llvm-mingw=<dir>] [web macos macos-prebuilt macos-quickjs windows windows-prebuilt windows-quickjs ios android android-prebuilt android-quickjs macos-aot ios-aot android-aot windows-aot]
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const root = path.join(__dirname, '../../..');
const args = process.argv.slice(2);
const option = (name, fallback) => (args.find((a) => a.startsWith(`--${name}=`)) || `--${name}=${fallback}`).slice(name.length + 3);
const app = option('app', 'apps/lupine-template-fullstack-note');
const mingw = option('llvm-mingw', '') ? [`--llvm-mingw=${path.resolve(option('llvm-mingw', ''))}`] : [];
const kinds = {
  web: ['web'],
  macos: ['macos'],
  'macos-prebuilt': ['macos', '--hermes=prebuilt'],
  'macos-quickjs': ['macos', '--engine=quickjs'],
  windows: ['windows', ...mingw],
  'windows-prebuilt': ['windows', ...mingw, '--hermes=prebuilt'],
  'windows-quickjs': ['windows', ...mingw, '--engine=quickjs'],
  ios: ['ios'],
  'ios-prebuilt': ['ios', '--hermes=prebuilt'],
  'ios-quickjs': ['ios', '--engine=quickjs'],
  android: ['android', '--abis=arm64-v8a'],
  'android-prebuilt': ['android', '--abis=arm64-v8a', '--hermes=prebuilt'],
  'android-quickjs': ['android', '--abis=arm64-v8a', '--engine=quickjs'],
  // the app as machine code (Static Hermes), experimental
  'macos-aot': ['macos', '--aot'],
  'ios-aot': ['ios', '--aot'],
  'android-aot': ['android', '--abis=arm64-v8a', '--aot'],
  'windows-aot': ['windows', ...mingw, '--aot'],
};
const total = (p) => {
  const s = fs.lstatSync(p);
  return s.isDirectory() ? fs.readdirSync(p).reduce((n, f) => n + total(path.join(p, f)), 0) : s.size;
};
const find = (dir, test) => fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, f)).filter(test);
const wanted = args.filter((a) => !a.startsWith('--'));
const file = path.join(__dirname, '../results', 'size.json');
const result = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
for (const name of wanted.length ? wanted : Object.keys(kinds)) {
  const out = path.join(root, 'dist/native/bench-size', name);
  const { status, stdout, stderr } = spawnSync('node', [path.join(root, 'packages/lupine.native.core/bin/lupine-native.js'), ...kinds[name], '--release', `--app=${app}`, '--jobs=4', `--out=${out}`], { cwd: root, encoding: 'utf8', maxBuffer: 1e9 });
  if (status) {
    console.error(`[bench] ${name}: ${(stdout + stderr).slice(-600)}`);
    continue;
  }
  let bytes;
  if (name === 'web') {
    const js = fs.readFileSync(path.join(out, 'app.js'));
    bytes = js.length;
    result['web-gzip'] = { bytes: zlib.gzipSync(js, { level: 9 }).length };
  } else if (name.startsWith('windows')) bytes = fs.readdirSync(path.join(out, 'build')).filter((f) => /\.(exe|dll)$/.test(f) && f !== 'WebView2Loader.dll').reduce((n, f) => n + fs.statSync(path.join(out, 'build', f)).size, 0);
  else if (name.startsWith('android')) bytes = total(find(out, (f) => /release\/.*\.apk$/.test(f))[0]);
  else bytes = total(find(out, (f) => f.endsWith('.app'))[0]);
  result[name] = { bytes };
  console.log(`[bench] ${name}: ${(bytes / 1048576).toFixed(2)} MB`);
  fs.writeFileSync(file, JSON.stringify(result, null, 1) + '\n');
}
