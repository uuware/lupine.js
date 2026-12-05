const cp = require('child_process');

// The commands of runCmd (the dev server: npm, the loader, the server's processes) end with this tool, whatever
// ends it: Ctrl+C, a closed terminal or editor window, kill, an error. Before, they could be left running, keeping
// the ports (the next "npm run dev" got EADDRINUSE, a browser got the old server).
// macOS / Linux: each command leads its own process group, so one signal reaches all of its processes.
const isWin = process.platform === 'win32';
const children = new Set();
let hooked = false;
let stoppingAt = 0;

// any process of the command still running (its group: npm may be gone while the loader is not)
const isAlive = (child) => {
  if (isWin) return child.exitCode === null && child.signalCode === null;
  try {
    process.kill(-child.pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
};

const signalCmd = (child, signal) => {
  try {
    if (isWin) {
      if (isAlive(child)) cp.spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    } else {
      process.kill(-child.pid, signal);
    }
  } catch {}
};

// resolves true when all processes of the command have ended within waitMs
const waitCmdExit = async (child, waitMs) => {
  const end = Date.now() + waitMs;
  while (isAlive(child)) {
    if (Date.now() >= end) return false;
    await new Promise((r) => setTimeout(r, 100));
  }
  return true;
};

// stops a command: the signal to all of its processes (the server saves its data and exits), SIGKILL after waitMs
const stopCmd = async (child, waitMs = 6000, signal = 'SIGTERM') => {
  if (!child || !isAlive(child)) return true;
  signalCmd(child, signal);
  if (await waitCmdExit(child, waitMs)) return true;
  console.warn(`[dev-server] The server did not stop within ${waitMs / 1000}s, killing it.`);
  signalCmd(child, 'SIGKILL');
  return waitCmdExit(child, 2000);
};

const hookExit = () => {
  if (hooked) return;
  hooked = true;
  // an error or process.exit: only sync calls here; the server still saves its data on SIGTERM
  process.on('exit', () => {
    for (const child of children) signalCmd(child, 'SIGTERM');
  });
  // Ctrl+C, a closed terminal or editor window, kill: the server shuts down first (its messages still show), then
  // this tool ends by the same signal (npm then exits quietly). A second Ctrl+C kills the server at once; the
  // signal that npm forwards right after the first one is not a second one.
  const reRaise = (signal) => {
    for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.removeAllListeners(s);
    process.kill(process.pid, signal);
  };
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(signal, async () => {
      if (stoppingAt) {
        if (Date.now() - stoppingAt < 1500) return;
        for (const child of children) signalCmd(child, 'SIGKILL');
        return reRaise(signal);
      }
      stoppingAt = Date.now();
      const running = [...children].filter(isAlive);
      if (running.length > 0) console.log(`[dev-server] ${signal}: stopping the server...`);
      // SIGHUP: the server's own processes are in another group, they did not get it; SIGTERM is the same to them
      await Promise.all(running.map((child) => stopCmd(child, 6000, signal === 'SIGINT' ? 'SIGINT' : 'SIGTERM')));
      // its last messages, still in the pipes
      await Promise.all(running.map((child) => new Promise((r) => (child.stdout.readableEnded ? r() : (child.once('close', r), setTimeout(r, 500))))));
      children.clear();
      reRaise(signal);
    });
  }
};

exports.runCmd = (cmd) => {
  hookExit();
  const child = cp.spawn(`npm run ${cmd}`, {
    shell: true,
    detached: !isWin,
    windowsHide: true,
    // the server ends by itself when this tool is gone, even after a SIGKILL (lupine.api/server-loader checks it)
    env: { ...process.env, LUPINE_DEV_PARENT_PID: String(process.pid) },
  });
  console.log(`[dev-server] Run: ${cmd}`);
  child.stdout.pipe(process.stdout);
  child.stderr.pipe(process.stderr);
  children.add(child);
  // forgotten when all of its processes are gone (a group id is not reused while one of them runs)
  child.once('exit', () => {
    const forget = () => (isAlive(child) ? setTimeout(forget, 500).unref() : children.delete(child));
    forget();
  });
  return child;
};
// this tool is ending (Ctrl+C, a closed terminal, kill): the server stops on purpose
exports.isStopping = () => stoppingAt > 0;
exports.stopCmd = stopCmd;
exports.waitCmdExit = waitCmdExit;
exports.isCmdAlive = isAlive;
