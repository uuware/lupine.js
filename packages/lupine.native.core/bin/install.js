// lupine-native <android|ios> --install: puts a build on a connected phone.
//   --serial=<id or part of the name>  which device; otherwise the only one, or a question when there are several
//   --rebuild / --no-build             build again / take the build that is there (built when there is none), without asking
//   --in=<folder or file>              another output folder (that of --out), or an .apk / .app; nothing is built
//   --run                              also start it and show what it writes
// lupine-native devices: the connected phones and tablets
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const interactive = () => !!(process.stdin.isTTY && process.stdout.isTTY);

const ask = (question) =>
  new Promise((done) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => {
      rl.close();
      done(answer.trim());
    });
  });

const run = (cmd, list, opts) => execFileSync(cmd, list, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts });

const MARKET_PROPS = [
  'ro.product.marketname',
  'ro.product.vendor.marketname',
  'ro.product.odm.marketname',
  'ro.config.marketing_name',
  'ro.vendor.oplus.market.name',
  'ro.oplus.market.name',
  'ro.oppo.market.name',
  'ro.vivo.market.name',
  'ro.semc.product.name',
  'persist.sys.device_name',
  'persist.sys.market_name',
];

const parseProps = (exports.parseProps = (out) => {
  const props = {};
  for (const m of out.replace(/\r/g, '').matchAll(/^\[([^\]]+)\]: \[([^\]]*)\]$/gm)) props[m[1]] = m[2].trim();
  return props;
});

/** Friendly Android device label: brand + marketing name (and model code when different). */
const formatAndroidName = (exports.formatAndroidName = (props, deviceName, fallback) => {
  const brandRaw = (props['ro.product.brand'] || props['ro.product.vendor.brand'] || '').trim();
  const makerRaw = (props['ro.product.manufacturer'] || props['ro.product.vendor.manufacturer'] || '').trim();
  const brand = brandRaw && makerRaw && brandRaw.toLowerCase() === makerRaw.toLowerCase() ? makerRaw : brandRaw || makerRaw;
  const model = (props['ro.product.model'] || props['ro.product.vendor.model'] || fallback || '').trim();
  const market =
    MARKET_PROPS.map((k) => (props[k] || '').trim()).find(Boolean) ||
    (deviceName && deviceName.trim() && deviceName.trim() !== 'null' ? deviceName.trim() : '');

  const norm = (s) => s.toLowerCase().replace(/[\s_-]+/g, '');
  const base = market || model;
  if (!base) return brand || '';
  const withBrand = brand && !base.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${base}` : base;
  return model && !norm(withBrand).includes(norm(model)) ? `${withBrand} (${model})` : withBrand;
});

const androidName = (adb, id, fallback) => {
  try {
    const props = parseProps(run(adb, ['-s', id, 'shell', 'getprop'], { timeout: 3000 }));
    let deviceName = '';
    if (!MARKET_PROPS.some((k) => props[k])) {
      try {
        deviceName = run(adb, ['-s', id, 'shell', 'settings', 'get', 'global', 'device_name'], { timeout: 2000 }).trim();
      } catch {}
    }
    return formatAndroidName(props, deviceName, fallback) || fallback || id;
  } catch {
    return fallback || id;
  }
};

/** Phones and tablets that are connected: { id, name, ready, note } */
const devices = (exports.devices = (platform, adb) => {
  if (platform === 'android') {
    return run(adb, ['devices', '-l'])
      .split('\n')
      .slice(1)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [id, state, ...rest] = line.split(/\s+/);
        const model = (rest.find((p) => p.startsWith('model:')) || '').slice(6).replace(/_/g, ' ');
        const notes = { unauthorized: 'allow USB debugging on the phone', offline: 'offline: plug it in again' };
        const ready = state === 'device';
        return { id, name: (ready ? androidName(adb, id, model) : model) || id, ready, note: notes[state] || (ready ? '' : state) };
      });
  }
  // iOS: devices paired with this Mac; "disconnected" ones are reached when needed, "unavailable" ones not
  const file = path.join(require('os').tmpdir(), `lupine-devices-${process.pid}.json`);
  try {
    run('xcrun', ['devicectl', 'list', 'devices', '--json-output', file]);
    return JSON.parse(fs.readFileSync(file, 'utf8')).result.devices.map((d) => ({
      id: d.identifier,
      name: `${d.deviceProperties?.name || d.identifier} (${d.hardwareProperties?.marketingName || d.hardwareProperties?.deviceType || ''})`,
      ready: d.connectionProperties?.pairingState === 'paired' && d.connectionProperties?.tunnelState !== 'unavailable',
      note: d.connectionProperties?.pairingState !== 'paired' ? 'not paired: open Xcode, Window, Devices' : d.connectionProperties?.tunnelState === 'unavailable' ? 'not reachable' : '',
      udid: d.hardwareProperties?.udid,
    }));
  } finally {
    fs.rmSync(file, { force: true });
  }
});

/** lupine-native devices: what is connected, Android and (on a Mac) iOS */
exports.show = (adb) => {
  const rows = [];
  const notes = [];
  for (const platform of ['android', 'ios']) {
    if (platform === 'ios' && process.platform !== 'darwin') continue;
    try {
      if (platform === 'android' && !adb) throw new Error('no Android SDK');
      for (const d of devices(platform, adb)) rows.push([platform, d.name, d.id, d.ready ? 'ready' : d.note]);
    } catch (e) {
      notes.push(`${platform}: ${String(e.message || e).split('\n')[0]}`);
    }
  }
  if (!rows.length) console.log('no devices');
  const width = [0, 1, 2].map((i) => Math.max(...rows.map((r) => r[i].length)));
  for (const r of rows) console.log(r.map((c, i) => (i < 3 ? c.padEnd(width[i]) : c)).join('  '));
  for (const n of notes) console.log(`(${n})`);
};

/** --in=<folder or file>: the build to install; a folder is an output folder (of --out) */
exports.given = (value, inFolder) => {
  const file = path.resolve(value);
  if (!fs.existsSync(file)) throw new Error(`--in=${value}: not there`);
  if (/\.(apk|app)$/i.test(file)) return file;
  if (!fs.statSync(file).isDirectory()) throw new Error(`--in=${value}: an .apk, an .app or an output folder`);
  const found = inFolder(file);
  if (!found) throw new Error(`--in=${value}: no build in it`);
  return found;
};

/** The device to install on: --serial, the only one, or one that is chosen. Throws when there is none. */
exports.chooseDevice = async (platform, adb, wanted) => {
  const list = devices(platform, adb);
  const show = (d, i) => `  ${i === undefined ? '' : `${i + 1}) `}${d.name}  ${d.id}${d.note ? `  (${d.note})` : ''}`;
  if (wanted) {
    const w = wanted.toLowerCase();
    const found = list.filter((d) => d.id === wanted || d.udid === wanted || d.name.toLowerCase().includes(w));
    if (found.length !== 1) throw new Error(`--serial=${wanted}: ${found.length ? 'more than one device fits' : 'no such device'}\n${list.map((d) => show(d)).join('\n') || '  (none connected)'}`);
    if (!found[0].ready) throw new Error(`${found[0].name}: ${found[0].note}`);
    return found[0];
  }
  const ready = list.filter((d) => d.ready);
  if (!ready.length) {
    const hint = platform === 'android' ? 'USB debugging on, a cable that carries data; after a restart of the computer `adb devices` once' : 'connected, unlocked and paired with this Mac (Xcode, Window, Devices)';
    throw new Error(`no device to install on (${hint})${list.length ? `\n${list.map((d) => show(d)).join('\n')}` : ''}`);
  }
  if (ready.length === 1) return ready[0];
  if (!interactive()) throw new Error(`more than one device, choose one with --serial=<id or name>:\n${ready.map((d) => show(d)).join('\n')}`);
  console.log('[lupine-native] devices:');
  ready.forEach((d, i) => console.log(show(d, i)));
  for (;;) {
    const answer = await ask(`which one (1-${ready.length})? `);
    const n = Number(answer);
    if (n >= 1 && n <= ready.length) return ready[n - 1];
  }
};

const newest = (dir) => {
  let time = 0;
  if (!fs.existsSync(dir)) return time;
  for (const name of fs.readdirSync(dir, { recursive: true })) {
    const stat = fs.statSync(path.join(dir, name));
    if (stat.isFile() && stat.mtimeMs > time) time = stat.mtimeMs;
  }
  return time;
};

/** how long ago: 3 min ago, 2 h ago, 4 days ago */
const ago = (time) => {
  const age = Math.round((Date.now() - time) / 60000);
  return age < 1 ? 'just now' : age < 60 ? `${age} min ago` : age < 2880 ? `${Math.round(age / 60)} h ago` : `${Math.round(age / 1440)} days ago`;
};
/** the bytes of a file, or of all in a folder (an .app) */
const sizeOf = (file) => {
  const stat = fs.statSync(file);
  if (!stat.isDirectory()) return stat.size;
  let size = 0;
  for (const name of fs.readdirSync(file, { recursive: true })) {
    const s = fs.statSync(path.join(file, name));
    if (s.isFile()) size += s.size;
  }
  return size;
};
/** a build, where it is: its whole path, its size, and (with age) when it was made */
exports.describe = (file, age = true) => {
  if (typeof file !== 'string' || !fs.existsSync(file)) return String(file);
  const mb = `${(sizeOf(file) / 1048576).toFixed(1)} MB`;
  return `${path.resolve(file)} (${mb}${age ? `, built ${ago(fs.statSync(file).mtimeMs)}` : ''})`;
};

/** true: build again. Asks when a build is there and neither --rebuild nor --no-build says it; with none, it builds. */
exports.shouldBuild = async (result, appDir, { rebuild, noBuild }) => {
  const there = fs.existsSync(result);
  if (noBuild && !there) console.log(`[lupine-native] --no-build: there is no build yet, it is built first`);
  if (!there || rebuild) return true;
  if (noBuild) return false;
  const built = fs.statSync(result).mtimeMs;
  const changed = newest(path.join(appDir, 'src')) > built;
  console.log(`[lupine-native] there is a build from ${ago(built)}: ${path.relative(process.cwd(), result)}${changed ? '\n[lupine-native] the source of the app has changed since then' : ''}`);
  if (!interactive()) return changed;
  console.log('  1) use it\n  2) build again');
  for (;;) {
    const answer = await ask(`1 or 2? [${changed ? 2 : 1}] `);
    if (!answer) return changed;
    if (answer === '1' || answer === '2') return answer === '2';
  }
};

/** Installs, and with run also starts it and shows what it writes. */
exports.install = (platform, { adb, device, result, id, run: start, sh }) => {
  // which file goes onto the phone (with --run its log follows, this stays above it)
  console.log(`[lupine-native] installing: ${exports.describe(result)}`);
  if (platform === 'android') {
    const on = ['-s', device.id];
    try {
      sh(adb, [...on, 'install', '-r', result]);
    } catch (e) {
      // the most common case: the app is there, signed with another key (a debug build over a released one)
      console.error(`[lupine-native] ${device.name}: not installed. If it says INSTALL_FAILED_UPDATE_INCOMPATIBLE, the app on the phone is signed with another key: uninstall it there first (its data goes with it).`);
      throw e;
    }
    if (start) {
      sh(adb, [...on, 'shell', 'am', 'start', '-n', `${id}/com.uuware.lupine.MainActivity`]);
      // only what this start of the app writes: logcat begins with all it has kept, other apps included (a test build
      // of the same app, an earlier run)
      let pid = '';
      for (let i = 0; i < 30 && !pid; i++) {
        try {
          pid = execFileSync(adb, [...on, 'shell', 'pidof', id], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split(/\s+/)[0];
        } catch {}
        if (!pid) execFileSync('sleep', ['0.1']);
      }
      sh(adb, [...on, 'logcat', ...(pid ? [`--pid=${pid}`] : ['-T', '1']), '-s', 'lupine']);
    }
  } else {
    sh('xcrun', ['devicectl', 'device', 'install', 'app', '--device', device.id, result]);
    if (start) sh('xcrun', ['devicectl', 'device', 'process', 'launch', '--console', '--terminate-existing', '--device', device.id, id]);
  }
  console.log(`[lupine-native] installed on ${device.name}`);
};
