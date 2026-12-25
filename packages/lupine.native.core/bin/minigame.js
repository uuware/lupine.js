// lupine-native minigame: a WeChat mini game (a canvas only) that runs a lupine.native app with the runtime of
// shells/minigame (Yoga in yoga.wasm, everything drawn on the canvas). The WeChat DevTools open it (weapp.js has
// their CLI); tests: the game sends its console and its screenshots to a server of the test runner (wx.request),
// because the automator of the DevTools doesn't work with games.
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

/** the port of the test runner's server */
const PORT = 9431;
/**
 * In the address that the test build has: others in the network can't send to the server without it (a line of a test can
 * tap and type on the phone). New for each run of lupine-native.
 */
const KEY = require('crypto').randomBytes(16).toString('hex');
const withKey = (address) => `${address.replace(/\/+$/, '')}/${KEY}`;

/** the test runner for a game on a phone (--device): this computer's address in the local network */
const lanReport = () => {
  // Wi-Fi or Ethernet before the networks of VMs and containers
  const all = Object.entries(os.networkInterfaces()).flatMap(([name, list]) => (list || []).map((a) => ({ ...a, name }))).filter((a) => a.family === 'IPv4' && !a.internal);
  const ip = all.find((a) => /^(en|eth|wl)/.test(a.name)) || all[0];
  if (!ip) throw new Error('--device: this computer has no address in a local network (or --report=http://<its ip>:9431)');
  return `http://${ip.address}:${PORT}`;
};

/**
 * Everything of the game but the bundle (lupine.js, see starter).
 * test: the game reports to the test runner (http://127.0.0.1:port; on a phone: --report=http://<lan ip>:port, see lanReport)
 * @param {{ dir: string, core: string, config: any, release?: boolean, appid?: string, test?: boolean, report?: string }} o
 */
const project = ({ dir, core, config, release, appid, test, report }) => {
  const w = config.minigame || {};
  const orientation = w.orientation || (config.orientation === 'landscape' ? 'landscape' : 'portrait');
  write(path.join(dir, 'game.json'), JSON.stringify({ deviceOrientation: orientation, showStatusBar: false, networkTimeout: { request: 60000 } }, null, 2) + '\n');
  write(
    path.join(dir, 'project.config.json'),
    JSON.stringify(
      {
        appid: appid || w.appid || 'touristappid',
        projectname: config.name,
        compileType: 'game',
        setting: { es6: false, enhance: false, postcss: false, minified: !!release, urlCheck: !!release && !test },
        packOptions: { ignore: [{ type: 'file', value: '.start.js' }] },
        condition: {},
      },
      null,
      2
    ) + '\n'
  );
  // a phone sends to an address of the local network over http: only in the debug mode (vConsole), which then is
  // switched on once (the game starts again)
  const debug = test && report ? 'if (!wx.getAppBaseInfo().enableDebug) wx.setEnableDebug({ enableDebug: true });\n' : '';
  const reporting = test ? `${debug}globalThis.__lupineReport = ${JSON.stringify(withKey(report || `http://127.0.0.1:${PORT}`))};\n` : '';
  write(path.join(dir, 'game.js'), `${reporting}require('./lupine.js');\n`);
  // Yoga: WXWebAssembly takes only a file of the package
  fs.mkdirSync(path.join(dir, 'yoga'), { recursive: true });
  fs.copyFileSync(path.join(core, 'shells/minigame/yoga/yoga.wasm'), path.join(dir, 'yoga/yoga.wasm'));
};

/** the entry of the bundle: the runtime, which starts the app when Yoga is there */
const starter = (dir, entry, core) => {
  const file = path.join(dir, '.start.js');
  write(file, `import { boot } from ${JSON.stringify(path.join(core, 'shells/minigame/src/runtime.ts'))};\nboot(() => require(${JSON.stringify(entry)}));\n`);
  return file;
};

const MB = 1048576;
const sizeOf = (d) => {
  let total = 0;
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'project.private.config.json') continue;
    const f = path.join(d, e.name);
    total += e.isDirectory() ? sizeOf(f) : fs.statSync(f).size;
  }
  return total;
};

/**
 * The main package of a game may have 4 MB, all of it 30 MB. More than 4 MB: assets/ becomes a subpackage, which the
 * runtime loads before the app starts (its game.js is empty). Call it after the assets are copied.
 */
const checkSize = (dir) => {
  const total = sizeOf(dir);
  const assets = path.join(dir, 'assets');
  const game = path.join(dir, 'game.json');
  const json = JSON.parse(fs.readFileSync(game, 'utf8'));
  delete json.subpackages;
  let main = total;
  if (total > 4 * MB && fs.existsSync(assets)) {
    write(path.join(assets, 'game.js'), '// the files of the game that are not in its main package (lupine-native minigame)\n');
    json.subpackages = [{ name: 'assets', root: 'assets/' }];
    main = total - sizeOf(assets);
  }
  write(game, JSON.stringify(json, null, 2) + '\n');
  const entry = path.join(dir, 'game.js');
  const code = fs.readFileSync(entry, 'utf8').replace(/^globalThis\.__lupineSubpackages = .*\n/m, '');
  write(entry, (json.subpackages ? `globalThis.__lupineSubpackages = ["assets"];\n` : '') + code);
  const mb = (n) => (n / MB).toFixed(2);
  const parts = json.subpackages ? `, main package ${mb(main)} MB, assets ${mb(total - main)} MB (a subpackage)` : '';
  const warn = main > 4 * MB ? ' — the main package has more than 4 MB' : total > 30 * MB ? ' — more than the 30 MB of a game' : '';
  console.log(`[lupine-native] mini game package: ${mb(total)} MB${parts}${warn}`);
  return total;
};

const cli = (cliPath, args, ms = 180000) =>
  new Promise((resolve) => execFile(cliPath, args, { timeout: ms }, (error, stdout, stderr) => resolve({ error, out: String(stdout) + String(stderr) })));

/**
 * The tests of the game in the DevTools: the game sends its console (and screenshots) here.
 * device: on the phone of the DevTools' account instead (auto-preview; the build has --report, see lanReport); a mini
 * program does the same there (weapp.js, reportingApp). adb: SHOT lines are screenshots of the phone (a mini program
 * can't take its own), FINGER lines a real finger or keyboard (adb shell input). local: only this computer (and a phone
 * on USB, adb reverse) reaches the server
 * @param {{ cli: string, dir: string, out: string, seconds: number, device?: boolean, adb?: string, local?: boolean }} o
 */
/** the build of a mini program's test version (app.js of reportingApp in weapp.js) */
const buildOf = (dir) => {
  const app = path.join(dir, 'app.js');
  const m = fs.existsSync(app) && /^const build = "([^"]+)";$/m.exec(fs.readFileSync(app, 'utf8'));
  return m ? m[1] : '';
};

/** fn() true within ms (checked twice a second) */
const waitFor = async (fn, ms) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 500))) if (fn()) return true;
  return fn();
};

const runTest = async ({ cli: cliPath, dir, out, seconds, device = false, adb = '', local = !device }) => {
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const log = [];
  let result = null;
  let started = false;
  /** the app asked for /start since the last auto-preview */
  let contact = false;
  /** that start of the app (a mini program on a phone: /shown of another one is an app of an earlier run) */
  let current = '';
  let restart = false;
  let fresh = true;
  let finish = () => {};
  let fingers = Promise.resolve();
  const server = http.createServer((req, res) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => ((size += c.length) > 64 * MB ? req.destroy() : chunks.push(c)));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      const url = new URL(req.url, 'http://x');
      if (!url.pathname.startsWith(`/${KEY}/`)) return res.writeHead(404).end();
      url.pathname = url.pathname.slice(KEY.length + 1);
      if (url.pathname === '/log') {
        started = true;
        for (const line of JSON.parse(body.toString('utf8') || '[]')) {
          log.push(line);
          if (/^(TEST|SHOT)\b/.test(line) || /^\[error\]/.test(line)) console.log(line.split('\n').slice(0, 6).join('\n'));
          // a real finger or keyboard (a test asks: FINGER swipe x1 y1 x2 y2 ms | tap x y | text abc | key code; pixels of the screen)
          const want = adb && /^FINGER (swipe|tap|text|key) ?(.*)$/.exec(line);
          if (want) fingers = fingers.then(() => new Promise((r) => execFile(adb, ['shell', 'input', want[1] === 'key' ? 'keyevent' : want[1], ...(want[1] === 'text' ? [want[2].replace(/ /g, '%s')] : want[2].split(/\s+/))], () => r())));
          const shot = adb && /^SHOT (.+)$/.exec(line);
          if (shot) execFile(adb, ['exec-out', 'screencap', '-p'], { encoding: 'buffer', maxBuffer: 64 * 1048576 }, (e, png) => !e && fs.writeFileSync(path.join(out, `${shot[1].replace(/[^\w.-]/g, '_')}.png`), png));
          const m = /^TEST RESULT (\w+)/.exec(line);
          if (m) {
            result = line;
            finish();
          }
          // the app is started once more (its storage stays)
          if (/^TEST RESTART/.test(line)) {
            restart = true;
            finish();
          }
        }
      } else if (url.pathname === '/start') {
        // a mini program on a phone: WeChat may start the version of an earlier run first, then this one
        const build = url.searchParams.get('build');
        if (build && build !== buildOf(dir)) {
          console.log('[lupine-native] the phone started the version of an earlier run: it waits for this one');
          res.writeHead(200, { 'Content-Type': 'text/plain' });
          return res.end('old');
        }
        contact = true;
        current = url.searchParams.get('run') || '';
        // the first start of the game has an empty storage; a start after TEST RESTART keeps it
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        return res.end(fresh ? ((fresh = false), 'fresh') : 'keep');
      } else if (url.pathname === '/shown') {
        // WeChat showed an app again: one of an earlier run starts again (wx.restartMiniProgram), as a new one
        const again = url.searchParams.get('run') !== current;
        if (again) console.log('[lupine-native] the phone showed the app of an earlier run: it starts again');
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        return res.end(again ? 'restart' : 'ok');
      } else if (url.pathname === '/shot') {
        const name = (url.searchParams.get('name') || 'shot').replace(/[^\w.-]/g, '_');
        fs.writeFileSync(path.join(out, `${name}.png`), Buffer.from(body.toString('utf8').replace(/^data:image\/png;base64,/, ''), 'base64'));
      }
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('ok');
    });
  });
  await new Promise((resolve, reject) => server.listen(PORT, local ? '127.0.0.1' : '0.0.0.0', resolve).on('error', reject));
  try {
    for (let round = 0; round < 2; round++) {
      restart = false;
      started = false;
      const finished = new Promise((r) => (finish = r));
      if (device) {
        // the phone: WeChat opens the game (a new start each time); now and then it does not, then it is sent again
        for (let tries = 1; ; tries++) {
          contact = false;
          current = '';
          // (the CLI may fail with exit code 0: its output says so)
          const sent = await cli(cliPath, ['auto-preview', '--project', dir], 180000);
          const why = /Error: (.*?)(, \[rid|\n|$)/.exec(sent.out);
          // "System error, error code:-80418" now and then: the next one goes
          const passing = !why || /System error/.test(why[1]);
          if ((why && !passing) || ((sent.error || why) && tries === 3)) throw new Error(`auto-preview: ${why ? why[1] : sent.out.split('\n').slice(-5).join('\n')}`);
          // now and then it doesn't come back (the phone was busy): once more
          if (sent.error || why) {
            console.log('[lupine-native] auto-preview did not finish: again');
            continue;
          }
          if (tries === 3 || (await waitFor(() => contact, 60000))) break;
          console.log('[lupine-native] the phone did not open it within 60 s: auto-preview again');
        }
      } else {
        // a new start of the game: close the project, open it again
        await cli(cliPath, ['close', '--project', dir], 60000);
        // the DevTools close it 3 seconds after they say so
        await new Promise((r) => setTimeout(r, 6000));
        const opened = await cli(cliPath, ['open', '--project', dir]);
        if (opened.error) console.log(`[lupine-native] open: ${opened.out.split('\n').slice(-5).join('\n')}`);
      }
      const timer = setTimeout(finish, seconds * 1000);
      const quiet = setInterval(() => {
        if (!started) console.log(`[lupine-native] waiting for the ${device ? 'phone' : 'game'} ...`);
      }, 20000);
      await finished;
      clearTimeout(timer);
      clearInterval(quiet);
      if (!restart || result) break;
      console.log('[lupine-native] the game starts again');
      // the DevTools write the storage to the disk a little later: what was stored last is lost when it is closed at once
      await new Promise((r) => setTimeout(r, 8000));
    }
  } finally {
    server.close();
  }
  if (!result) {
    console.log(`[lupine-native] no TEST RESULT within ${seconds} s${started ? '' : ' (the game sent nothing: is urlCheck off, is the port free?)'}`);
    log.push(`TEST RESULT FAILED no result after ${seconds} s`);
  }
  fs.writeFileSync(path.join(out, 'log.txt'), log.join('\n') + '\n');
  const last = log.filter((l) => /TEST RESULT/.test(l)).pop() || '';
  return { lines: log, failed: !/RESULT PASSED/.test(last) || log.some((l) => /TEST FAIL /.test(l)) };
};

module.exports = { PORT, KEY, withKey, lanReport, project, starter, checkSize, runTest };
