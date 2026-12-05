// Windows apps on a Mac or Linux. Wine has no Segoe UI and no Chinese font of Windows: what it finds here takes their place.
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const doctor = require('./doctor');

const fonts = [
  ['Segoe UI', ['Arial Unicode MS', 'Noto Sans CJK SC', 'WenQuanYi Micro Hei']],
  ['Microsoft YaHei', ['Hiragino Sans GB W3', 'Noto Sans CJK SC', 'WenQuanYi Micro Hei']],
];

/** wine64, which newer versions call wine */
exports.program = () => doctor.wine() || 'wine64';

/** The environment for it; a prefix of its own (~/.wine-lupine) unless WINEPREFIX is set. Made and set up once. */
exports.environment = () => {
  const prefix = process.env.WINEPREFIX || path.join(os.homedir(), '.wine-lupine');
  // no questions about Mono and Gecko
  const env = { WINEDEBUG: '-all', WINEDLLOVERRIDES: 'mscoree,mshtml=', ...process.env, WINEPREFIX: prefix };
  const run = (...list) => execFileSync(exports.program(), list, { env, stdio: 'ignore' });
  const registry = () => (fs.existsSync(path.join(prefix, 'user.reg')) ? fs.readFileSync(path.join(prefix, 'user.reg'), 'utf8') : '');
  const replaced = /\[Software\\\\Wine\\\\Fonts\\\\Replacements\][^[]*/;
  if (!registry()) {
    console.log(`[lupine-native] Wine: ${prefix}`);
    run('wineboot', '-u');
    execFileSync('wineserver', ['-w'], { env });
  }
  const text = registry();
  const done = (replaced.exec(text) || [''])[0];
  let changed = false;
  for (const [name, choices] of fonts) {
    const found = choices.find((c) => text.includes(`"${c} (`) || text.includes(`"${c}"`));
    if (!found || done.includes(`"${name}"=`)) continue;
    run('reg', 'add', 'HKCU\\Software\\Wine\\Fonts\\Replacements', '/v', name, '/d', found, '/f');
    changed = true;
  }
  if (changed) execFileSync('wineserver', ['-w'], { env });
  return env;
};
