// The engines of the Windows version, with one app: sizes, start, memory, and the app's own tests. See README.md.
// node apps/native-bench/engines/windows.js --app=<dir> --vm="Windows 11" --llvm-mingw=<dir> [--variants=dll,static,quickjs] [--starts=10] [--no-tests] [--no-build]
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '../../..');
const cli = path.join(root, 'packages/lupine.native.core/bin/lupine-native.js');
const { virtualMachine } = require(path.join(root, 'packages/lupine.native.core/bin/test.js'));

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => (args.find((a) => a.startsWith(`--${name}=`)) || `--${name}=${fallback}`).slice(name.length + 3);
// the folder of the app, or that of its site (apps/native-demo: lupine.json, the app in "nativeApp", default app/)
const site = path.resolve(option('app', 'apps/native-demo'));
const nativeApp = fs.existsSync(path.join(site, 'lupine.json')) ? JSON.parse(fs.readFileSync(path.join(site, 'lupine.json'), 'utf8')).nativeApp || 'app' : '.';
const app = fs.existsSync(path.join(site, 'package.json')) ? site : path.join(site, nativeApp);
const vm = option('vm', 'Windows 11');
const { llvmMingw } = require('../../../packages/lupine.native.core/bin/deps');
const given = option('llvm-mingw', '');
const starts = Number(option('starts', '10'));
const config = JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8')).lupineNative;
const out = path.join(root, 'dist/native/bench-engines', config.name);
// not the id of the released app: its data isn't touched
const common = [`--app=${app}`, ...(given ? [`--llvm-mingw=${path.resolve(given)}`] : []), `--id=${config.id}.bench`, '--jobs=4', '--release', '--one-file'];
const variants = { dll: ['--hermes=prebuilt'], static: ['--hermes=source'], quickjs: ['--engine=quickjs'] };
const names = option('variants', Object.keys(variants).join()).split(',');

const sum = (dir, test) => fs.readdirSync(dir).filter(test).reduce((n, f) => n + fs.statSync(path.join(dir, f)).size, 0);
const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
const range = (list, digits = 0) => `${median(list).toFixed(digits)} (${Math.min(...list).toFixed(digits)} - ${Math.max(...list).toFixed(digits)})`;

(async () => {
  const launch = path.join(out, 'launch.exe');
  fs.mkdirSync(out, { recursive: true });
  execFileSync(path.join(given ? path.resolve(given) : await llvmMingw(), 'bin/x86_64-w64-mingw32-clang'), ['-O2', '-static', path.join(__dirname, 'launch.c'), '-o', launch, '-lpsapi']);
  const result = {};
  for (const name of names) {
    const dir = path.join(out, name);
    if (!flag('no-build')) {
      console.log(`[bench] building ${name}`);
      const { status, stdout, stderr } = spawnSync('node', [cli, 'windows', ...common, ...variants[name], `--out=${dir}`], { cwd: root, encoding: 'utf8', maxBuffer: 1e9 });
      if (status) throw new Error(`${name}: ${(stdout + stderr).slice(-2000)}`);
    }
    const build = path.join(dir, 'build');
    const engine = name === 'dll' ? sum(build, (f) => f === 'hermes.dll') : 0;
    result[name] = { exe: sum(build, (f) => f === `${config.name}.exe`), engine, code: sum(dir, (f) => (name === 'quickjs' ? /\.qbc$/ : /\.hbc$/).test(f)), list: [] };
    fs.copyFileSync(launch, path.join(build, 'launch.exe'));
    // the copy in Windows has the name of the variant
    const machine = virtualMachine(vm, path.join(build, `bench-${name}.exe`), path.join(dir, 'vm'));
    await machine.copy();
    result[name].command = (line) => machine.command(`cd /d %TEMP%\\lupine-test\\bench-${name} && ${line}`, 600);
  }
  // in turns: what else the computers do hits all of them
  for (let i = 0; i < starts; i++) {
    for (const name of names) {
      const text = await result[name].command(`launch.exe ${config.name}.exe 1`);
      const line = text.split(/\r?\n/).find((l) => l.startsWith('{'));
      if (!line) throw new Error(`${name}: ${text}`);
      result[name].list.push(JSON.parse(line));
    }
    process.stdout.write('.');
  }
  console.log('');
  if (!flag('no-tests')) {
    for (const name of names) {
      console.log(`[bench] testing ${name}`);
      const { stdout, stderr } = spawnSync('node', [cli, 'test', 'windows', `--vm=${vm}`, ...common, ...variants[name], '--seconds=900', `--out=${path.join(out, `${name}-test`)}`], { cwd: root, encoding: 'utf8', maxBuffer: 1e9 });
      const lines = (stdout + stderr).split('\n');
      result[name].tests = lines.filter((l) => /^TEST (FAIL|RESULT)|per second/.test(l)).map((l) => l.replace(/^TEST /, ''));
      const log = path.join(out, `${name}-test/test-run/log.txt`);
      if (fs.existsSync(log)) result[name].times = fs.readFileSync(log, 'utf8').split('\n').filter((l) => /\d ms\b|\d s\b/.test(l)).slice(0, 40);
    }
  }
  const mb = (n) => (n / 1048576).toFixed(1);
  const row = (title, value) => `| ${title} | ${names.map((n) => value(result[n])).join(' | ')} |`;
  const host = `${os.cpus()[0].model.trim()}, load ${os.loadavg().map((n) => n.toFixed(1)).join(' ')}`;
  const text = `# ${option('name', config.name)}, ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC

Mac: ${host}; ${vm} in Parallels; ${starts} starts of each in turns; median (smallest - largest)

| | ${names.join(' | ')} |
| --- | ${names.map(() => '---').join(' | ')} |
${[
  row('exe, MB', (r) => mb(r.exe)),
  row('dll of the engine, MB', (r) => mb(r.engine)),
  row('both, MB', (r) => mb(r.exe + r.engine)),
  row('bytecode (in the exe), MB', (r) => mb(r.code)),
  row('window shown after, ms', (r) => range(r.list.map((x) => x.shown))),
  row('private memory after 5 s, MB', (r) => range(r.list.map((x) => x.private), 1)),
  row('working set after 5 s, MB', (r) => range(r.list.map((x) => x.workingSet), 1)),
  row('CPU in 5 s, ms', (r) => range(r.list.map((x) => x.cpu))),
].join('\n')}
${names.filter((n) => result[n].tests).map((n) => `\n## Tests, ${n}\n\n${[...result[n].tests, ...result[n].times].map((l) => `- ${l}`).join('\n')}\n`).join('')}
Every start: ${JSON.stringify(Object.fromEntries(names.map((n) => [n, result[n].list])))}
`;
  // for bench/charts.js
  if (option('json', '')) fs.writeFileSync(path.join(__dirname, '../results', `${option('json', '')}.json`), JSON.stringify(Object.fromEntries(names.map((n) => [n, Object.fromEntries(['shown', 'private', 'workingSet'].map((k) => [k, median(result[n].list.map((x) => x[k]))]))])), null, 1) + '\n');
  const file = path.join(__dirname, 'results', `${new Date().toISOString().slice(0, 10)}-windows-${option('name', config.name)}.md`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  console.log(text.split('\nEvery start')[0], `\n[bench] ${path.relative(process.cwd(), file)}`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
