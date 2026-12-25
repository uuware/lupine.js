// lupine-native dev <macos|ios|android|windows> --app=...: a build of the app that loads its new code from the dev server
// of the app (lupine.api, lupine-build --dev=1, on HTTP_PORT of its env file) whenever a source changes: hot reload, the
// whole app again (what it had in memory is lost). See runDev in lupine-native.js; what the app does: src/dev.ts.
const { spawn, spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

/** in the bundle in place of the version, which is known only when esbuild is done */
const PLACEHOLDER = '@@LUPINE_DEV_VERSION@@';
exports.PLACEHOLDER = PLACEHOLDER;

/** The version of a build (a hash of what esbuild made) goes in place of the placeholder. */
exports.stamp = (jsFile) => {
  const text = fs.readFileSync(jsFile, 'utf8');
  const version = crypto.createHash('sha1').update(text).digest('hex').slice(0, 12);
  fs.writeFileSync(jsFile, text.split(PLACEHOLDER).join(version));
  return version;
};

/**
 * the addresses of this computer an iPhone may reach: its local network (Wi-Fi, Ethernet) and the USB cable of the phone
 * (169.254.x.x); the app tries them all and keeps the first that answers. Networks of VMs and containers are not tried.
 */
exports.addresses = () => {
  const all = Object.entries(os.networkInterfaces())
    .flatMap(([name, list]) => (list || []).map((a) => ({ ...a, name })))
    .filter((a) => a.family === 'IPv4' && !a.internal);
  const wanted = all.filter((a) => /^(en|eth|wl)/.test(a.name));
  const list = (wanted.length ? wanted : all).map((a) => a.address);
  if (!list.length) throw new Error('dev: this computer has no address in a local network (--host=<its address>)');
  // the local network first, the cable after it
  return [...list.filter((a) => !a.startsWith('169.254.')), ...list.filter((a) => a.startsWith('169.254.'))];
};

/** what the asset folder has: name -> size (a new or changed asset is only in a new installation) */
exports.assetList = (dir) => {
  const list = {};
  if (!fs.existsSync(dir)) return list;
  for (const name of fs.readdirSync(dir, { recursive: true })) {
    const stat = fs.statSync(path.join(dir, name));
    if (stat.isFile()) list[name] = stat.size;
  }
  return list;
};

/**
 * The dev server of the app gets the builds (in parts: a request there has at most 5 MB) and the errors, and tells the
 * apps. When it isn't there, the newest one is sent again every 2 seconds.
 * @param {{ port: number, token: string, key: string }} o token: sha256 of DEV_TOKEN, as lupine-build sends it
 */
/** what the app shows the dev server to get a build (not DEV_TOKEN itself, which may also restart the server) */
exports.secretOf = (devToken) => {
  const sha = (s) => require('crypto').createHash('sha256').update(s).digest('hex');
  return sha(`lupine native|${sha(devToken)}`).slice(0, 32);
};

exports.connect = ({ port, token, key }) => {
  const base = `http://127.0.0.1:${port}`;
  const post = async (where, body) => {
    const reply = await fetch(base + where, { method: 'POST', headers: { 'x-dev-token': token, 'content-type': 'application/octet-stream' }, body });
    if (!reply.ok) throw new Error(`${reply.status} ${(await reply.text()).slice(0, 200)}`);
  };
  let pending = null;
  let busy = false;
  let timer = null;
  let away = false;
  const pump = async () => {
    if (busy) return;
    busy = true;
    while (pending) {
      const job = pending;
      try {
        await job();
        if (pending === job) pending = null;
        if (away) console.log(`[lupine-native] dev: the server is there (${base})`);
        away = false;
      } catch (e) {
        if (!away) console.warn(`[lupine-native] dev: the dev server of the app does not answer at ${base} (${e.cause?.code || e.message}); start it (lupine-build --dev=1): it is tried again`);
        away = true;
        busy = false;
        if (!timer) timer = setTimeout(() => ((timer = null), pump()), 2000);
        return;
      }
    }
    busy = false;
  };
  const queue = (job) => {
    pending = job;
    pump();
  };
  const query = (more) => `?key=${encodeURIComponent(key)}${more}`;
  // a server that was started again has no build: the newest one goes there again (the server says which one it has)
  let latest = null;
  const watch = () => {
    // Node (22): a refused connection has an error, but no close
    let again = false;
    const retry = () => {
      if (again) return;
      again = true;
      try {
        ws.close();
      } catch {}
      setTimeout(watch, 2000);
    };
    const ws = new WebSocket(`ws://127.0.0.1:${port}/debug/client`);
    ws.onopen = () => ws.send(JSON.stringify({ message: 'native-version', key }));
    ws.onmessage = (e) => {
      let m = {};
      try {
        m = JSON.parse(String(e.data));
      } catch {}
      if (m.message === 'native' && m.key === key && latest && m.version !== latest.version && pending !== latest.job) queue(latest.job);
    };
    ws.onerror = retry;
    ws.onclose = retry;
  };
  if (typeof WebSocket === 'function') watch();
  return {
    /** a new build: every app with this key loads it */
    build(file, version, times) {
      // again: to a server that was started again
      const send = (again) => async () => {
        const started = Date.now();
        const data = fs.readFileSync(file);
        const size = 1 << 20;
        const parts = Math.max(1, Math.ceil(data.length / size));
        for (let i = 0; i < parts; i++)
          await post(`/debug/native${query(`&version=${version}&file=${encodeURIComponent(path.basename(file))}&part=${i}&parts=${parts}`)}`, data.subarray(i * size, (i + 1) * size));
        const note = again ? '; again, the server was started again' : times ? `; ${times}` : '';
        console.log(`[lupine-native] dev: version ${version} (${(data.length / 1024).toFixed(0)} KB${note}; sent in ${Date.now() - started} ms) is on the server`);
      };
      latest = { version, job: send(true) };
      queue(send(false));
    },
    /** what went wrong in the build, on the screens of the apps; '': gone */
    error(text) {
      queue(() => post(`/debug/native-error${query('')}`, Buffer.from(text)));
    },
  };
};

/** programs that run along (the app, its log): they end with lupine-native dev */
const children = new Set();
exports.background = (cmd, list, options = {}) => {
  console.log(`[lupine-native] ${[cmd, ...list].join(' ')}`);
  const child = spawn(cmd, list, { stdio: 'inherit', ...options });
  children.add(child);
  child.on('exit', () => children.delete(child));
  return child;
};
const stopAll = () => children.forEach((c) => c.kill());
process.on('exit', stopAll);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => (stopAll(), process.exit(130)));

/** adb reverse: the phone (or emulator) reaches the port of this computer as its own 127.0.0.1 */
exports.reverse = (adb, serial, port) => {
  const r = spawnSync(adb, ['-s', serial, 'reverse', `tcp:${port}`, `tcp:${port}`], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`adb reverse tcp:${port}: ${r.stderr || r.stdout}`);
};
