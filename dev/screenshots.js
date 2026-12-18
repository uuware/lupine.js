#!/usr/bin/env node
// node dev/screenshots.js --app=<name in apps/> [--platforms=web,macos,windows,ios,android] [--size=1000x680]
//   [--vm="Windows 11"] [--serial=<android device>] [--avd=<android emulator>] [--simulator=<iOS simulator>] [--fast]
//   [--choose] [--seconds=<time limit of a test run, default 300>] [--env=<env file of the test builds>] [--site=<url>]
// node dev/screenshots.js --root: the README of lupine.js shows some of the pictures of the apps, copied to docs/screenshots
//   (its marker: <!-- screenshots macos=<app>:<number> ios=<app>:<number>,<app>:<number> ... -->)
// Pictures of an app on the five platforms for its README. The test entry of the app (lupine-native test) prints
// "SHOT <name>" where the runner takes a picture: it runs on macOS, on Windows (Wine, or the Parallels machine of --vm),
// on an iOS simulator and on Android (--serial, or an emulator: the one that runs, or --avd, or the first there is).
// The web picture is the static page of the app (lupine-native web) in headless Chrome; --site: the pages of a site that
// runs (an app whose pages come from its server, as the CMS Starter; --env then tells its apps where it is).
// The README of the app chooses the pictures, in its marker (numbers: the SHOT names that start with them; web: paths):
//   <!-- screenshots macos=1 windows=2 web=/ ios=1,3 android=2,4 -->
//   (the table, written here)
//   <!-- /screenshots -->
// They go, made smaller, to apps/<name>/docs; the README of the repository of a template (dev/github/<name>)
// gets the same table when it has the marker. Every picture of the last run stays in dist/screenshots/<name>/<platform>:
// --choose writes the folder and the tables again from those, after a new choice, without running anything.
// --size: the window of macOS and Windows. --fast: the phones use one native build for all apps (only the scripts change).
const { execFileSync, spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');

const root = path.join(__dirname, '..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => {
  const arg = args.find((a) => a.startsWith(`--${name}=`));
  return arg ? arg.slice(name.length + 3) : fallback;
};
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const quiet = (cmd, list) => {
  try {
    return execFileSync(cmd, list, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return '';
  }
};

const rootMode = flag('root');
const name = option('app', '');
const site = path.resolve(root, 'apps', name);
if (!rootMode && (!name || !fs.existsSync(path.join(site, 'README.md')))) {
  console.error('node dev/screenshots.js --app=<name of an app in apps/, with a README.md>, or --root');
  process.exit(2);
}
const ALL = ['macos', 'windows', 'web', 'ios', 'android'];
const LABEL = { macos: 'macOS', windows: 'Windows', web: 'Web', ios: 'iOS', android: 'Android' };
const DESKTOP = ['macos', 'windows', 'web'];
const platforms = option('platforms', ALL.join(',')).split(',');
for (const p of platforms) if (!ALL.includes(p)) throw new Error(`--platforms: ${ALL.join(', ')}`);
const size = option('size', '1000x680');
const cli = path.join(root, 'packages/lupine.native.core/bin/lupine-native.js');
const cache = path.join(root, 'dist/screenshots', name);
const pictures = path.join(site, 'docs');
const readmes = rootMode ? [path.join(root, 'README.md')] : [path.join(site, 'README.md'), path.join(root, 'dev/github', name, 'README.md')].filter((f) => fs.existsSync(f));

// ---- the choice in the README: <!-- screenshots macos=1 web=/ ... -->
const MARK = /<!-- screenshots([^>]*?)-->[\s\S]*?<!-- \/screenshots -->/;
const choice = (() => {
  const words = (MARK.exec(fs.readFileSync(readmes[0], 'utf8')) || [])[1] || 'macos=1 windows=2 web=/ ios=1,2 android=3,4';
  const result = {};
  for (const word of words.trim().split(/\s+/).filter(Boolean)) {
    const [key, value = ''] = word.split('=');
    if (ALL.includes(key)) result[key] = value.split(',').filter(Boolean);
  }
  return result;
})();

/** Runs lupine-native, with its lines in dist/screenshots/<name>/<platform>.log; the last line that starts with [lupine-native]. */
const lupineNative = (platform, list) =>
  new Promise((done) => {
    fs.mkdirSync(cache, { recursive: true });
    const log = fs.createWriteStream(path.join(cache, `${platform}.log`));
    const child = spawn(process.execPath, [cli, ...list], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    let last = '';
    let rest = '';
    const take = (data) => {
      log.write(data);
      rest += data;
      const lines = rest.split(/\r?\n/);
      rest = lines.pop();
      for (const line of lines) {
        if (line.startsWith('[lupine-native] ')) last = line.slice(16);
        if (/TEST (FAIL|RESULT)|rror:/.test(line)) console.log(`  ${platform}: ${line.trim()}`);
      }
    };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    child.on('exit', (code) => log.end(() => done({ code, last })));
  });

// ---- the phones
const adbPath = path.join(process.env.ANDROID_HOME || path.join(require('os').homedir(), 'Library/Android/sdk'), 'platform-tools/adb');
const androidDevice = async () => {
  if (option('serial', '')) return option('serial', '');
  const running = () => quiet(adbPath, ['devices']).split('\n').map((l) => l.split('\t')).filter(([s, state]) => /^emulator-/.test(s) && state === 'device').map(([s]) => s)[0];
  if (running()) return running();
  const emulator = path.join(path.dirname(path.dirname(adbPath)), 'emulator/emulator');
  const avd = option('avd', quiet(emulator, ['-list-avds']).split('\n').filter(Boolean)[0]);
  if (!avd) throw new Error('no Android emulator: --serial=<device>, or make one in Android Studio (Device Manager)');
  console.log(`starting the emulator ${avd}`);
  spawn(emulator, ['-avd', avd, '-no-snapshot-save', '-no-boot-anim'], { stdio: 'ignore', detached: true }).unref();
  for (let i = 0; i < 180; i++, await sleep(1000)) {
    const serial = running();
    if (serial && quiet(adbPath, ['-s', serial, 'shell', 'getprop', 'sys.boot_completed']).trim() === '1') return serial;
  }
  throw new Error(`the emulator ${avd} didn't start`);
};
/** the bar at the top of the phone: always the same time, full battery */
const androidDemo = (serial, on) => {
  const demo = (...list) => quiet(adbPath, ['-s', serial, 'shell', 'am', 'broadcast', '-a', 'com.android.systemui.demo', '-e', 'command', ...list]);
  if (!on) return demo('exit');
  quiet(adbPath, ['-s', serial, 'shell', 'settings', 'put', 'global', 'sysui_demo_allowed', '1']);
  demo('enter');
  demo('clock', '-e', 'hhmm', '0941');
  demo('battery', '-e', 'level', '100', '-e', 'plugged', 'false');
  demo('network', '-e', 'wifi', 'show', '-e', 'level', '4');
  demo('network', '-e', 'mobile', 'show', '-e', 'datatype', 'none', '-e', 'level', '4');
  demo('notifications', '-e', 'visible', 'false');
};
const simulator = () => {
  const list = Object.entries(JSON.parse(quiet('xcrun', ['simctl', 'list', 'devices', 'available', '--json']) || '{"devices":{}}').devices)
    .filter(([runtime]) => /iOS/.test(runtime))
    .sort(([a], [b]) => b.localeCompare(a, undefined, { numeric: true }))
    .flatMap(([, devices]) => devices);
  const wanted = option('simulator', '');
  const phone = wanted ? list.find((d) => d.name === wanted || d.udid === wanted) : list.find((d) => d.state === 'Booted') || list.find((d) => /^iPhone \d+ Pro$/.test(d.name)) || list.find((d) => /^iPhone/.test(d.name));
  if (!phone) throw new Error(wanted ? `no iOS simulator ${wanted}` : 'no iOS simulator: Xcode, Settings, Components');
  if (phone.state !== 'Booted') {
    console.log(`starting the simulator ${phone.name}`);
    execFileSync('xcrun', ['simctl', 'bootstatus', phone.udid, '-b'], { stdio: 'ignore' });
    execFileSync('open', ['-a', 'Simulator']);
  }
  quiet('xcrun', ['simctl', 'status_bar', phone.udid, 'override', '--time', '9:41', '--dataNetwork', 'wifi', '--wifiMode', 'active', '--wifiBars', '3', '--cellularMode', 'active', '--cellularBars', '4', '--batteryState', 'charged', '--batteryLevel', '100']);
  return phone.udid;
};

/** the test entry of the app on a platform; its pictures to dist/screenshots/<name>/<platform> */
const native = async (platform) => {
  const list = ['test', platform, `--app=${site}`];
  if (platform === 'macos' || platform === 'windows') list.push(`--size=${size}`);
  if (platform === 'windows' && option('vm', '')) list.push(`--vm=${option('vm', '')}`);
  if ((platform === 'ios' || platform === 'android') && flag('fast')) list.push('--fast');
  if (option('seconds', '')) list.push(`--seconds=${option('seconds', '')}`);
  if (option('env', '')) list.push(`--env=${option('env', '')}`);
  let serial = '';
  if (platform === 'ios') serial = simulator();
  if (platform === 'android') androidDemo((serial = await androidDevice()), true);
  if (serial) list.push(`--serial=${serial}`);
  console.log(`${LABEL[platform]}: lupine-native ${list.join(' ')}`);
  const { code, last } = await lupineNative(platform, list);
  if (platform === 'android') androidDemo(serial, false);
  const run = last && path.resolve(root, last);
  const shots = run && fs.existsSync(run) ? fs.readdirSync(run).filter((f) => /^shot-.*\.png$/.test(f)) : [];
  if (!shots.length) return console.log(`  ${platform}: no pictures, see ${path.relative(root, path.join(cache, `${platform}.log`))}`);
  const dir = path.join(cache, platform);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  for (const f of shots) fs.copyFileSync(path.join(run, f), path.join(dir, f.slice(5)));
  console.log(`  ${platform}: ${shots.length} pictures${code ? ' (some checks failed, see the log)' : ''}`);
};

// ---- the web: the static page of the app in headless Chrome
const CHROME = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };
const web = async () => {
  let base = option('site', '').replace(/\/+$/, '');
  let server;
  if (base) console.log(`Web: ${base}`);
  else {
    console.log(`Web: lupine-native web --app=${site}`);
    const { last } = await lupineNative('web', ['web', `--app=${site}`]);
    const page = last.startsWith('done: ') && path.resolve(root, last.slice(6));
    if (!page || !fs.existsSync(page)) return console.log(`  web: not built, see ${path.relative(root, path.join(cache, 'web.log'))}`);
    const dir = path.dirname(page);
    // a file, or the page for any other path (the app has its own router); no server behind it: /api/ is not found
    server = http.createServer((req, res) => {
      if (req.url.startsWith('/api/')) return res.writeHead(404, { 'Content-Type': 'application/json' }), res.end('{"status":"error","message":"no server"}');
      const file = path.join(dir, decodeURIComponent(req.url.split('?')[0]));
      const found = file.startsWith(dir) && fs.existsSync(file) && fs.statSync(file).isFile() ? file : page;
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(found)] || 'application/octet-stream' });
      fs.createReadStream(found).pipe(res);
    });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    base = `http://127.0.0.1:${server.address().port}`;
  }
  const profile = path.join(cache, 'chrome');
  fs.rmSync(profile, { recursive: true, force: true });
  const program = CHROME.find((p) => fs.existsSync(p));
  if (!program) return console.log('  web: no Google Chrome');
  const chrome = spawn(program, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', '--lang=en-US', 'about:blank'], { stdio: 'ignore' });
  try {
    let port;
    for (let i = 0; i < 100 && !port; i++, await sleep(100)) port = fs.existsSync(path.join(profile, 'DevToolsActivePort')) && fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
    let target;
    for (let i = 0; i < 50 && !target; i++, await sleep(100)) target = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => undefined);
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((done) => (ws.onopen = done));
    let id = 0;
    const waiting = new Map();
    ws.onmessage = (m) => {
      const msg = JSON.parse(m.data);
      if (waiting.has(msg.id)) waiting.get(msg.id)(msg.result), waiting.delete(msg.id);
    };
    const send = (method, params = {}) => new Promise((done) => (waiting.set(++id, done), ws.send(JSON.stringify({ id, method, params }))));
    const [width, height] = size.split('x').map(Number);
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    const out = path.join(cache, 'web');
    fs.rmSync(out, { recursive: true, force: true });
    fs.mkdirSync(out, { recursive: true });
    const paths = choice.web?.length ? choice.web : ['/'];
    for (let i = 0; i < paths.length; i++) {
      await send('Page.navigate', { url: `${base}${paths[i]}` });
      await sleep(2500);
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(out, `${i + 1}.png`), Buffer.from(data, 'base64'));
    }
    ws.close();
    console.log(`  web: ${paths.length} pictures`);
  } finally {
    chrome.kill();
    server?.close();
  }
};

// ---- the chosen pictures, smaller, and the tables of the READMEs
const choose = () => {
  fs.mkdirSync(pictures, { recursive: true });
  const chosen = {};
  for (const platform of ALL) {
    const dir = path.join(cache, platform);
    const own = fs.readdirSync(pictures).filter((f) => f.startsWith(`${platform}-`));
    if (!fs.existsSync(dir)) {
      // not taken this time: those of before stay
      chosen[platform] = own;
      continue;
    }
    own.forEach((f) => fs.rmSync(path.join(pictures, f)));
    const files = fs.readdirSync(dir).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const wanted = platform === 'web' ? (choice.web || ['/']).map((_, i) => `${i + 1}`) : choice[platform] || [];
    chosen[platform] = [];
    for (const w of wanted) {
      const file = files.find((f) => f === `${w}.png` || f.startsWith(`${w}-`) || f === w);
      if (!file) {
        console.log(`  ${platform}: no picture ${w} (there are: ${files.join(' ')})`);
        continue;
      }
      const to = `${platform}-${file}`;
      fs.copyFileSync(path.join(dir, file), path.join(pictures, to));
      // macOS: sips makes it smaller (elsewhere it stays as it is)
      if (process.platform === 'darwin') quiet('sips', ['--resampleWidth', DESKTOP.includes(platform) ? '1000' : '400', path.join(pictures, to)]);
      chosen[platform].push(to);
    }
  }
  if (!fs.readdirSync(pictures).length) fs.rmdirSync(pictures);
  for (const readme of readmes) {
    const rel = path.relative(path.dirname(readme), readme.startsWith(path.join(root, 'dev/github')) ? path.join(path.dirname(readme), 'apps', name, 'docs') : pictures).split(path.sep).join('/');
    write(readme, (list) => list.flatMap((p) => chosen[p].map((f) => ({ platform: p, src: `${rel}/${f}` }))));
  }
  console.log(`${path.relative(root, pictures)}: ${Object.values(chosen).flat().length} pictures`);
};

/** the tables of a README: the desktops, then the phones; cells(platforms) gives { platform, src, note } */
const write = (readme, cells) => {
  const table = (list) => {
    const all = cells(list);
    if (!all.length) return '';
    const width = Math.min(DESKTOP.includes(list[0]) ? 420 : 220, Math.floor((840 - 27 * all.length) / all.length));
    const heads = list.map((p) => [p, all.filter((c) => c.platform === p).length]).filter(([, n]) => n).map(([p, n]) => `<th${n > 1 ? ` colspan="${n}"` : ''}>${LABEL[p]}</th>`);
    // a click shows the picture itself
    const images = all.map((c) => `<td><a href="${c.src}"><img src="${c.src}" width="${width}" alt="${LABEL[c.platform]}${c.note ? `, ${c.note}` : ''}"></a></td>`);
    const notes = all.some((c) => c.note) ? `\n  <tr>${all.map((c) => `<td align="center"><sub>${c.note || ''}</sub></td>`).join('')}</tr>` : '';
    return `<table>\n  <tr>${heads.join('')}</tr>\n  <tr>${images.join('')}</tr>${notes}\n</table>\n`;
  };
  const words = ALL.filter((p) => choice[p]).map((p) => `${p}=${choice[p].join(',')}`).join(' ');
  const block = `<!-- screenshots ${words} -->\n${table(DESKTOP)}${table(['ios', 'android'])}<!-- /screenshots -->`;
  const text = fs.readFileSync(readme, 'utf8');
  if (MARK.test(text)) fs.writeFileSync(readme, text.replace(MARK, () => block));
  else if (readme === readmes[0]) console.log(`${path.relative(root, readme)} has no <!-- screenshots --> ... <!-- /screenshots -->: the table isn't written`);
};

/** --root: pictures of the apps (those of their READMEs) in docs/screenshots, for the README of lupine.js */
const chooseRoot = () => {
  const docs = path.join(root, 'docs/screenshots');
  fs.rmSync(docs, { recursive: true, force: true });
  fs.mkdirSync(docs, { recursive: true });
  const found = {};
  for (const platform of ALL) {
    found[platform] = [];
    for (const item of choice[platform] || []) {
      const [app, number] = item.split(':');
      const dir = path.join(root, 'apps', app, 'docs');
      const file = fs.existsSync(dir) && fs.readdirSync(dir).find((f) => f.startsWith(`${platform}-${number}-`) || f === `${platform}-${number}.png`);
      if (!file) {
        console.log(`  ${platform}: apps/${app}/docs has no ${platform}-${number}: node dev/screenshots.js --app=${app} first`);
        continue;
      }
      fs.copyFileSync(path.join(dir, file), path.join(docs, `${app}-${file}`));
      found[platform].push({ platform, src: `docs/screenshots/${app}-${file}`, note: app.replace(/^lupine-template-/, '') });
    }
  }
  write(readmes[0], (list) => list.flatMap((p) => found[p]));
  console.log(`docs/screenshots: ${Object.values(found).flat().length} pictures`);
};

(async () => {
  if (rootMode) return chooseRoot();
  if (!flag('choose')) {
    for (const platform of platforms) {
      try {
        await (platform === 'web' ? web() : native(platform));
      } catch (e) {
        console.log(`  ${platform}: ${e.message || e}`);
      }
    }
  }
  choose();
})();
