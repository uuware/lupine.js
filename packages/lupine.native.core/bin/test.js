// lupine-native test <macos|ios|android|windows> --app=dir [--device] [--serial=...] [--seconds=300] [--fast]
//   --vm="Windows 11": in this virtual machine of Parallels instead of Wine
//   [--size=414x896] [--slow-shots]
// Builds an app with its test entry, runs it and shows its checks. The app writes lines: "TEST ok name", "TEST FAIL name",
// "TEST RESULT PASSED|FAILED ...", "SHOT name" (the runner takes a picture) and "TEST RESTART" (starts it once more).
// --size: what is inside the window, macOS and Windows. --slow-shots: the app sees __SLOW_SHOTS__ and waits after a picture
// as long as on phones (checks that depend on time fail there otherwise).
const { execFileSync, spawn } = require('child_process');
const EventEmitter = require('events');
const fs = require('fs');
const path = require('path');

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const quiet = (cmd, list, options) => {
  try {
    return execFileSync(cmd, list, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28, ...options });
  } catch {
    return Buffer.alloc(0);
  }
};

/** Runs a command, its output into the file if there is one; it ends when the command ends. */
const capture = (cmd, list, file) =>
  new Promise((done) => {
    const fd = file ? fs.openSync(file, 'w') : 'ignore';
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      if (file) fs.closeSync(fd);
      done();
    };
    const child = spawn(cmd, list, { stdio: ['ignore', fd, 'ignore'] });
    child.on('exit', end);
    child.on('error', end);
  });

const newest = (dir) => {
  let time = 0;
  for (const e of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) {
    if (['node_modules', '.deps', 'build', '.cxx', '.gradle', 'bin'].includes(e.name)) continue;
    const file = path.join(dir, e.name);
    time = Math.max(time, e.isDirectory() ? newest(file) : /\.(cpp|c|h|mm|m|kt|txt|cmake|kts|xml|in)$/.test(e.name) ? fs.statSync(file).mtimeMs : 0);
  }
  return time;
};
/** Is what was built from the native sources up to date? */
const upToDate = (result, core, platform) =>
  fs.existsSync(result) && fs.statSync(result).mtimeMs > Math.max(...['cpp', 'apple'].map((d) => newest(path.join(core, d))), newest(path.join(core, 'shells', platform)));

const signature = (app) => {
  const text = execFileSync('bash', ['-c', `codesign -dvv "$0" 2>&1`, app]).toString();
  return (/^Authority=(Apple Development.*)$/m.exec(text) || [])[1];
};

/** Another app in the shell of one that was built before: only its scripts and files change. */
const swap = (platform, shell, bundle, work, config, sdk) => {
  fs.mkdirSync(work, { recursive: true });
  const assets = path.join(path.dirname(bundle), 'assets');
  if (platform === 'android') {
    const apk = path.join(work, 'unsigned.apk');
    const tree = path.join(work, 'tree');
    fs.rmSync(tree, { recursive: true, force: true });
    fs.mkdirSync(path.join(tree, 'assets'), { recursive: true });
    fs.copyFileSync(bundle, path.join(tree, 'assets', path.basename(bundle)));
    if (fs.existsSync(assets)) fs.cpSync(assets, path.join(tree, 'assets/assets'), { recursive: true });
    fs.copyFileSync(shell, apk);
    quiet('zip', ['-q', '-d', apk, 'assets/*']);
    execFileSync('zip', ['-q', '-r', '-0', apk, 'assets'], { cwd: tree });
    const tools = path.join(sdk, 'build-tools', fs.readdirSync(path.join(sdk, 'build-tools')).sort().pop());
    const result = path.join(work, 'test.apk');
    execFileSync(path.join(tools, 'zipalign'), ['-f', '-p', '4', apk, result]);
    execFileSync(path.join(tools, 'apksigner'), ['sign', '--ks', path.join(require('os').homedir(), '.android/debug.keystore'), '--ks-pass', 'pass:android', result]);
    fs.rmSync(apk);
    return result;
  }
  const result = path.join(work, platform === 'windows' ? 'app' : 'Test.app');
  fs.rmSync(result, { recursive: true, force: true });
  execFileSync('cp', ['-R', platform === 'windows' ? path.dirname(shell) : shell, result]);
  const resources = platform === 'macos' ? path.join(result, 'Contents/Resources') : result;
  fs.rmSync(path.join(resources, 'assets'), { recursive: true, force: true });
  ['app.js', 'app.hbc', 'app.qbc'].forEach((f) => fs.rmSync(path.join(resources, f), { force: true }));
  fs.copyFileSync(bundle, path.join(resources, path.basename(bundle)));
  if (fs.existsSync(assets)) fs.cpSync(assets, path.join(resources, 'assets'), { recursive: true });
  if (platform === 'windows') return path.join(result, path.basename(shell));
  if (platform === 'macos') {
    // its own storage
    execFileSync('/usr/libexec/PlistBuddy', ['-c', `Set :CFBundleIdentifier ${config.id}`, path.join(result, 'Contents/Info.plist')]);
    execFileSync('codesign', ['--force', '--sign', '-', result], { stdio: 'ignore' });
  } else {
    const identity = signature(shell);
    const entitlements = path.join(work, 'entitlements.plist');
    if (identity) fs.writeFileSync(entitlements, quiet('codesign', ['-d', '--entitlements', ':-', shell]));
    execFileSync('codesign', ['--force', '--sign', identity || '-', ...(identity ? ['--entitlements', entitlements] : []), result], { stdio: 'ignore' });
  }
  return result;
};

/**
 * Windows in Parallels: the app is copied there and runs on its desktop. The home folder must be shared with it.
 * Commands run hidden: each console would be a window of Windows Terminal, which doesn't always go away again. prlctl
 * doesn't wait for programs without a console, so a command says with a file that it has ended (dir: a folder that both see).
 */
const virtualMachine = (vm, result, dir) => {
  const home = require('os').homedir();
  const name = path.basename(result, '.exe');
  const shared = (dir) => {
    if (!dir.startsWith(`${home}/`)) throw new Error(`${dir} isn't in the home folder, which the virtual machine sees`);
    return `\\\\Mac\\Home${dir.slice(home.length).replace(/\//g, '\\')}`;
  };
  const folder = `%TEMP%\\lupine-test\\${name}`;
  let count = 0;
  /** @returns a child process as far as `run` needs one */
  const start = (line) => {
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${++count}`);
    const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), kill: () => clearInterval(timer) });
    ['.done', '.txt'].forEach((end) => fs.rmSync(file + end, { force: true }));
    fs.writeFileSync(`${file}.cmd`, `@chcp 65001 >nul\r\n@${line}\r\n`);
    fs.writeFileSync(
      `${file}.vbs`,
      `p = Left(WScript.ScriptFullName, Len(WScript.ScriptFullName) - 4)\r
CreateObject("WScript.Shell").Run "cmd /c """"" & p & ".cmd"" > """ & p & ".txt"" 2>&1""", 0, True\r
CreateObject("Scripting.FileSystemObject").CreateTextFile p & ".done"\r
`
    );
    let offset = 0;
    const read = () => {
      if (!fs.existsSync(`${file}.txt`)) return;
      const data = fs.readFileSync(`${file}.txt`).subarray(offset);
      offset += data.length;
      if (data.length) child.stdout.emit('data', data);
    };
    const timer = setInterval(() => {
      const done = fs.existsSync(`${file}.done`);
      read();
      if (!done) return;
      clearInterval(timer);
      child.emit('exit');
    }, 100);
    // Parallels lets it sleep when nobody uses it, such as while something is built
    if (/paused|suspended/.test(execFileSync('prlctl', ['list', vm, '-o', 'status'], { encoding: 'utf8' }))) {
      execFileSync('prlctl', ['resume', vm], { stdio: 'ignore' });
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 8000);
    }
    execFileSync('prlctl', ['exec', vm, '--current-user', 'wscript.exe', '//B', '//Nologo', `${shared(file)}.vbs`], { stdio: ['ignore', 'ignore', 'inherit'] });
    return child;
  };
  const command = (line, seconds) =>
    new Promise((resolve, reject) => {
      const child = start(line);
      let text = '';
      child.stdout.on('data', (data) => (text += data));
      const timer = setTimeout(() => (child.kill(), reject(new Error(`no answer of ${vm} after ${seconds} s: ${line}`))), seconds * 1000);
      child.on('exit', () => (clearTimeout(timer), resolve(text)));
    });
  return {
    command,
    copy: () => command(`robocopy "${shared(path.dirname(result))}" "${folder}" /MIR /XD core CMakeFiles /XF CMakeCache.txt Makefile *.cmake /NFL /NDL /NJH /NJS`, 600),
    start: (variables) => start(`${Object.entries(variables).map(([k, v]) => `set "${k}=${v}" & `).join('')}cd /d "${folder}" && ${name}.exe`),
    stop: () => command(`taskkill /IM ${name}.exe /F`, 60),
    pictures: (out) => command(`robocopy "${folder}" "${shared(out)}" *.png *.txt /NFL /NDL /NJH /NJS`, 120),
  };
};

/** @returns {Promise<{ lines: string[], failed: boolean }>} */
const run = async ({ platform, device, serial, result, id, out, seconds, sdk, vm, size, variables = {} }) => {
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const adb = (...list) => [path.join(sdk || '', 'platform-tools/adb'), [...(serial ? ['-s', serial] : []), ...list]];
  const target = serial || 'booted';
  const simulator = platform === 'ios' && !device;
  if (platform === 'android') {
    execFileSync(...adb('install', '-r', '-d', result), { stdio: ['ignore', 'ignore', 'inherit'] });
    quiet(...adb('shell', 'pm', 'clear', id));
    quiet(...adb('logcat', '-G', '8M'));
  } else if (simulator) {
    if (!serial) require('./doctor').bootSimulator();
    quiet('xcrun', ['simctl', 'uninstall', target, id]);
    execFileSync('xcrun', ['simctl', 'install', target, result]);
  } else if (platform === 'ios') {
    // installed over, not uninstalled: the permissions (the local network) stay; the app's data goes (--lupine-fresh)
    execFileSync('xcrun', ['devicectl', 'device', 'install', 'app', '--device', serial, result], { stdio: 'ignore' });
  }
  const own = { ...variables, ...(size && { LUPINE_TEST_SIZE: size }) };
  const env = { ...process.env, ...own };
  const machine = vm ? virtualMachine(vm, result, path.join(out, 'vm')) : null;
  if (machine) {
    await machine.stop();
    await machine.copy();
  }
  // a run that is broken off doesn't leave the app working on the phone
  const leave = () => {
    quiet(...adb('shell', 'am', 'force-stop', id));
    process.exit(1);
  };
  if (platform === 'android') for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, leave);
  const all = [];
  for (let start = 0; start < 2; start++) {
    const lines = [];
    let rest = '';
    const take = (data) => {
      rest += data;
      const list = rest.split(/\r?\n/);
      rest = list.pop();
      for (const l of list) if (/TEST |SHOT |rror|warn/i.test(l)) lines.push(l.replace(/^.*?\[lupine\] |^.*lupine\s*: /, ''));
    };
    let child;
    if (platform === 'android') {
      quiet(...adb('logcat', '-c'));
      quiet(...adb('shell', 'am', 'force-stop', id));
      // with the screen off nothing is laid out or drawn: wake it, and take away a lock screen without a password
      quiet(...adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'));
      quiet(...adb('shell', 'wm', 'dismiss-keyguard'));
      quiet(...adb('shell', 'am', 'start', '-W', '-n', `${id}/com.uuware.lupine.MainActivity`));
      // only what this app writes: another test app that was left running writes under the same name
      let pid = '';
      try {
        pid = execFileSync(...adb('shell', 'pidof', id), { encoding: 'utf8' }).trim().split(/\s+/)[0];
      } catch {}
      child = spawn(...adb('logcat', ...(/^\d+$/.test(pid) ? [`--pid=${pid}`] : []), '-s', 'lupine:V', 'AndroidRuntime:E'));
    } else if (simulator) child = spawn('xcrun', ['simctl', 'launch', '--console-pty', '--terminate-running-process', target, id]);
    else if (platform === 'ios') child = spawn('xcrun', ['devicectl', 'device', 'process', 'launch', '--console', '--terminate-existing', '--device', serial, id, ...(start === 0 ? ['--lupine-fresh'] : [])]);
    else if (platform === 'macos') child = spawn(path.join(result, 'Contents/MacOS', fs.readdirSync(path.join(result, 'Contents/MacOS'))[0]), [], { cwd: out, env });
    else if (machine) child = machine.start(own);
    else child = process.platform === 'win32' ? spawn(result, [], { cwd: out, env }) : spawn(require('./wine').program(), [result], { cwd: out, env: { ...env, ...require('./wine').environment() } });
    let ended = false;
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    child.on('exit', () => (ended = true));
    const until = Date.now() + seconds * 1000;
    let shots = 0;
    const pictures = [];
    const over = () => lines.some((l) => /TEST (RESULT|RESTART)/.test(l));
    while (!over() && !ended && Date.now() < until) {
      const name = lines.filter((l) => /^SHOT /.test(l))[shots];
      if (name) {
        shots++;
        const file = path.join(out, `shot-${name.slice(5).trim()}.png`);
        // in the background: a picture can take seconds, and one after the other they would come later and later
        if (platform === 'android')
          pictures.push(
            (async () => {
              // an emulator takes the picture itself: its screencap sometimes gives a frame of before
              if (/^emulator-/.test(serial)) await capture(...adb('emu', 'screenrecord', 'screenshot', file));
              if (!fs.existsSync(file) || !fs.statSync(file).size) await capture(...adb('exec-out', 'screencap', '-p'), file);
            })(),
          );
        else if (simulator) pictures.push(capture('xcrun', ['simctl', 'io', target, 'screenshot', file]));
      }
      await sleep(100);
    }
    await Promise.all(pictures);
    await sleep(200);
    if (machine) {
      await machine.stop();
      for (let i = 0; i < 100 && !ended; i++) await sleep(100);
    }
    child.kill();
    if (platform === 'android') quiet(...adb('shell', 'am', 'force-stop', id));
    if (!over()) lines.push(`TEST RESULT FAILED ${ended ? 'the app ended' : `no result after ${seconds} s`}`);
    all.push(...lines);
    if (!lines.some((l) => /TEST RESTART/.test(l))) break;
  }
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.removeListener(signal, leave);
  await machine?.pictures(out);
  fs.writeFileSync(path.join(out, 'log.txt'), all.join('\n') + '\n');
  const last = all.filter((l) => /TEST RESULT/.test(l)).pop() || '';
  return { lines: all, failed: !/RESULT PASSED/.test(last) || all.some((l) => /TEST FAIL /.test(l)) };
};

const show = ({ lines }) => lines.filter((l) => /TEST (FAIL|RESULT|RESTART)|per second|AndroidRuntime/.test(l)).forEach((l) => console.log(l));

/** A command in the virtual machine, and its output. */
const vmCommand = async (vm, dir, line) => {
  const machine = virtualMachine(vm, 'command', dir);
  process.stdout.write(await machine.command(line, 1800));
};

module.exports = { vmCommand, virtualMachine, swap, run, show, upToDate };
