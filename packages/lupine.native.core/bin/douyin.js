// The Douyin DevTools (抖音开发者工具) from the command line: their own CLI, douyinide, which they install in their app.
//   open: the project in a window; run tests: compile, start the app, read its console (TEST and SHOT lines), screenshots.
// The first command of a client waits until the user allows it in the DevTools (客户端授权).
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const CLIENT = 'lupine-native';

/** the CLI of the DevTools: --douyinide, DOUYINIDE, or the one in the app */
const cliPath = (given) => {
  const list = [
    given,
    process.env.DOUYINIDE,
    '/Applications/抖音开发者工具.app/Contents/Resources/douyin-ide-skill/douyinide',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'douyin-devtools', 'resources', 'douyin-ide-skill', 'douyinide.cmd'),
  ];
  return list.find((p) => p && fs.existsSync(p)) || '';
};

/** one command; its answer is JSON. ms: how long it may take */
const run = (cli, args, ms = 120000) =>
  new Promise((done, fail) => {
    if (!cli) return fail(new Error('the Douyin DevTools are not installed (https://developer.open-douyin.com, 抖音开发者工具), or --douyinide=<its douyinide>'));
    const child = spawn(cli, ['-c', CLIENT, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    const late = setTimeout(() => {
      child.kill();
      fail(new Error(`douyinide ${args[0]}: no answer after ${ms / 1000} s — allow ${CLIENT} in the DevTools (客户端授权)?`));
    }, ms);
    child.on('close', (code) => {
      clearTimeout(late);
      let json = null;
      try {
        json = JSON.parse(out.slice(out.indexOf('{')));
      } catch {}
      if (code !== 0 || (json && json.ok === false)) return fail(new Error(`douyinide ${args[0]}: ${out.trim().slice(-400)}`));
      done(json ?? out);
    });
  });

const open = (cli, dir) => run(cli, ['open-project-window', '--path', path.resolve(dir), '--type', 'app']);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** the text of a console message, whatever its shape */
const textOf = (m) => (typeof m === 'string' ? m : m.messageText ?? m.text ?? (m.args ? m.args.map((a) => (typeof a === 'string' ? a : a.value ?? JSON.stringify(a))).join(' ') : JSON.stringify(m)));

/**
 * The tests of the app in the simulator: as runTest of weapp.js, with the CLI of the Douyin DevTools.
 * @returns {Promise<{ lines: string[], failed: boolean }>}
 */
const runTest = async ({ cli, dir, out, seconds = 300 }) => {
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const project = path.resolve(dir);
  await open(cli, project);
  await run(cli, ['simulator-compile', '--project-path', project]);
  // (a test build starts at once, with empty storage: miniapp-execute-js doesn't run in the app's context)
  const lines = [];
  const seen = new Set();
  const until = Date.now() + seconds * 1000;
  const over = () => lines.some((l) => /TEST (RESULT|RESTART)/.test(l));
  while (!over() && Date.now() < until) {
    await sleep(2000);
    const answer = await run(cli, ['miniapp-get-console-messages', '--project-path', project]).catch(() => null);
    const list = (answer && (answer.result || answer.messages || answer.data || answer.logs)) || [];
    for (const [i, m] of list.entries()) {
      const key = `${i}:${textOf(m)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      for (const l of textOf(m).split('\n')) {
        if (!/TEST |SHOT |rror/i.test(l)) continue;
        lines.push(l);
        console.log(l);
        if (/^SHOT /.test(l)) await run(cli, ['miniapp-image-screenshot', '--project-path', project, '--file-name', path.join(out, `shot-${l.slice(5).trim()}.png`)]).catch((e) => lines.push(`warn: screenshot: ${e.message}`));
      }
    }
  }
  if (!over()) lines.push(`TEST RESULT FAILED no result after ${seconds} s`);
  fs.writeFileSync(path.join(out, 'log.txt'), lines.join('\n') + '\n');
  const last = lines.filter((l) => /TEST RESULT/.test(l)).pop() || '';
  return { lines, failed: !/RESULT PASSED/.test(last) || lines.some((l) => /TEST FAIL /.test(l)) };
};

module.exports = { cliPath, run, open, runTest };
