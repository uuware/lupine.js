// Pictures and tables out of apps/native-bench/results: docs/bench/*.svg (light and dark) and what is between the marks of README.md
//   node apps/native-bench/scripts/charts.js
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '../../..');
const read = (name) => {
  const file = path.join(__dirname, '../results', `${name}.json`);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
};
const out = path.join(root, 'docs/bench');
fs.mkdirSync(out, { recursive: true });

// Okabe and Ito: can be told apart with any colour vision. One series has one colour in all charts.
const modes = {
  light: { ink: '#1f2328', soft: '#59636e', line: '#d1d9e0', surface: '#ffffff', series: ['#0072b2', '#e69f00', '#009e73'] },
  dark: { ink: '#f0f6fc', soft: '#9198a1', line: '#3d444d', surface: '#0d1117', series: ['#56a8e0', '#e6a817', '#2fb88f'] },
};
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** Horizontal bars in groups. groups: [{ label, values: [number | null ...] }], as many values as series */
const bars = (file, { title, note, series, groups, format }) => {
  const [left, width, bar, gap, between] = [150, 820, 16, 3, 18];
  const top = 78;
  const right = 90;
  const largest = Math.max(...groups.flatMap((g) => g.values.filter((v) => v !== null)));
  const heights = groups.map((g) => g.values.filter((v) => v !== null).length * (bar + gap) - gap);
  // a line of the note for each sentence
  const lines = note ? note.split(/(?<=\.) /) : [];
  const height = top + heights.reduce((a, b) => a + b + between, 0) + 4 + lines.length * 18;
  for (const mode in modes) {
    const c = modes[mode];
    const text = (x, y, s, more = '') => `<text x="${x}" y="${y}" ${more}>${esc(s)}</text>`;
    let y = top;
    let body = text(0, 20, title, `font-size="17" font-weight="600" fill="${c.ink}"`);
    let x = 0;
    series.forEach((s, i) => {
      body += `<rect x="${x}" y="38" width="12" height="12" rx="3" fill="${c.series[i]}"/>` + text(x + 18, 49, s, `font-size="13" fill="${c.soft}"`);
      x += 34 + s.length * 7.4;
    });
    groups.forEach((g, k) => {
      body += text(left - 12, y + heights[k] / 2 + 4.5, g.label, `font-size="13" text-anchor="end" fill="${c.ink}"`);
      g.values.forEach((v, i) => {
        if (v === null) return;
        const w = Math.max(3, ((width - left - right) * v) / largest);
        body += `<path d="M${left} ${y}h${(w - 4).toFixed(1)}a4 4 0 0 1 4 4v${bar - 8}a4 4 0 0 1 -4 4H${left}z" fill="${c.series[i]}"><title>${esc(`${g.label}, ${series[i]}: ${format(v)}`)}</title></path>`;
        body += text(left + w + 7, y + 12.5, format(v), `font-size="12.5" fill="${c.ink}"`);
        y += bar + gap;
      });
      y += between - gap;
    });
    body += `<path d="M${left} ${top - 6}V${y - between + 8}" stroke="${c.line}"/>`;
    lines.forEach((line, i) => (body += text(0, height - 4 - (lines.length - 1 - i) * 18, line, `font-size="12" fill="${c.soft}"`)));
    fs.writeFileSync(path.join(out, `${file}-${mode}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}" font-family="-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif"><rect width="100%" height="100%" fill="${c.surface}"/>${body}</svg>\n`);
  }
  return `<picture><source media="(prefers-color-scheme: dark)" srcset="docs/bench/${file}-dark.svg"><img alt="${title}" src="docs/bench/${file}-light.svg" width="820"></picture>`;
};
const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map((_, i) => (i ? ' ---: |' : ' --- |')).join('')}`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
const n = (v, digits = 0) => (v === null || v === undefined || Number.isNaN(v) ? '–' : v.toFixed(digits));
const get = (r, suite, name, key) => r?.[suite]?.[name]?.[key]?.median ?? null;

const parts = [];
const size = read('size');
if (size) {
  const mb = (k) => (size[k] ? size[k].bytes / 1048576 : null);
  parts.push('### Size', bars('size', {
    title: 'A small app, release build (MB)', series: ['Hermes from source (default)', 'Hermes prebuilt (.dll / .so / .framework)', 'QuickJS'], format: (v) => v.toFixed(1),
    groups: [['iOS (simulator)', 'ios'], ['Android arm64 (apk)', 'android'], ['macOS', 'macos'], ['Windows x64', 'windows']].map(([label, k]) => ({ label, values: [mb(k), mb(`${k}-prebuilt`), mb(`${k}-quickjs`)] })),
    note: (() => {
      // with lupine.web instead of the native components: less by what lupine.native's web renderer adds to lupine.web
      const pages = read('web-size') || [];
      const of = (name) => pages.find((x) => x.name === name);
      const plain = of('lupine.web: signals, TSX, rendering'), drawn = of('lupine.native as a web page');
      const less = plain && drawn ? ` (written with lupine.web instead: about ${((size.web.bytes - drawn.bytes + plain.bytes) / 1024).toFixed(0)} KB, ${((size['web-gzip'].bytes - drawn.gzip + plain.gzip) / 1024).toFixed(1)} KB)` : '';
      return `The same app as a web page: ${(size.web.bytes / 1024).toFixed(0)} KB, ${(size['web-gzip'].bytes / 1024).toFixed(1)} KB compressed${less}. Windows: one exe (prebuilt: with hermes.dll).`;
    })(),
  }));
}
const scenes = ['list', 'fade', 'move', 'canvas', 'still', 'gl'];
const w = { gpu: read('windows-hermes'), soft: read('windows-software'), wine: read('wine') };
if (w.gpu && w.soft) {
  parts.push('### Drawing on Windows', bars('windows-drawing', {
    title: 'Frames per second, six scenes (more is better)', series: ['Windows, Direct2D (default)', 'Windows, software', 'Wine on a Mac, software'], format: (v) => v.toFixed(0),
    groups: scenes.map((s) => ({ label: s, values: [get(w.gpu, 'draw', s, 'fps'), get(w.soft, 'draw', s, 'fps'), get(w.wine, 'draw', s, 'fps')] })),
    note: 'Windows runs in a virtual machine, whose graphics are slow; Wine runs on the Mac itself. So Wine is faster here, which says nothing about Windows on a computer of its own. Software: DirectWrite for text, the rasterizer of lupine.native for the rest, shown with GDI. What is in a scene: apps/native-bench/README.md.',
  }));
  parts.push(table(['ms to paint a frame', ...scenes], [['Windows, Direct2D (default)', ...scenes.map((s) => n(get(w.gpu, 'draw', s, 'paint'), 1))], ['Windows, software', ...scenes.map((s) => n(get(w.soft, 'draw', s, 'paint'), 1))], ['Wine, software', ...scenes.map((s) => n(get(w.wine, 'draw', s, 'paint'), 1))]]));
}
const e = { source: read('windows-hermes'), prebuilt: read('windows-hermes-prebuilt'), quickjs: read('windows-quickjs') };
if (e.source && e.prebuilt && e.quickjs) {
  const names = Object.keys(e.source.js).filter((x) => x !== 'all');
  parts.push('### JavaScript engines', bars('engines', {
    title: 'The engine alone on Windows, ms (less is better)', series: ['Hermes from source (default)', 'Hermes prebuilt (dll)', 'QuickJS'], format: (v) => v.toFixed(0),
    groups: names.map((s) => ({ label: s, values: [get(e.source, 'js', s, 'ms'), get(e.prebuilt, 'js', s, 'ms'), get(e.quickjs, 'js', s, 'ms')] })),
  }));
  const m = { source: read('macos-hermes'), prebuilt: read('macos-hermes-prebuilt'), quickjs: read('macos-quickjs') };
  const memory = read('memory') || {};
  const row = (label, f) => [label, f(e.source, m.source, 'static'), f(e.prebuilt, m.prebuilt, 'dll'), f(e.quickjs, m.quickjs, 'quickjs')];
  parts.push(table(['', 'Hermes from source', 'Hermes prebuilt', 'QuickJS'], [
    row('Windows: all of it, ms', (x) => n(get(x, 'js', 'all', 'ms'))),
    row('Windows: longest step while 400 000 objects live, ms', (x) => n(get(x, 'js', 'garbage', 'longest'), 1)),
    row('macOS: all of it, ms', (x, y) => n(get(y, 'js', 'all', 'ms'))),
    row('macOS: longest step, ms', (x, y) => n(get(y, 'js', 'garbage', 'longest'), 1)),
    ...(read('web') ? [['web, Chromium (V8 with its JIT): all of it, ms', n(get(read('web'), 'js', 'all', 'ms')), '', '']] : []),
    ...(memory.static ? [row('Windows: window is there after, ms', (x, y, k) => n(memory[k].shown)), row('Windows: private memory, MB', (x, y, k) => n(memory[k].private))] : []),
  ]));
}
const devices = [['iPhone XR', 'iphone'], ['REDMI Note 15 Pro', 'android'], ['Huawei nova 7', 'android-huawei'], ['macOS', 'macos-hermes'], ['Windows (VM)', 'windows-hermes'], ['Chromium (web)', 'web']].map(([label, k]) => [label, read(k)]).filter(([, r]) => r);
if (devices.length) {
  parts.push('### The framework on devices', 'The iPhone XR is a phone of 2018 (A12), the REDMI Note 15 Pro an Android phone of 2025 (MediaTek MT6878, Android 16), the Huawei nova 7 one of 2020 (Kirin 985, Android 12), all with release builds; macOS the laptop above, Windows a virtual machine on it (Parallels, 4 cores, 20 GB), Chromium runs without a window on the laptop. The iPhone XR, the Huawei and Chromium stop at 60 frames per second, the REDMI at 120. The platforms do different work, too: iOS, Android and macOS make a view of the system for each element, Windows draws them (only text fields are controls of Windows), the browser makes DOM elements. Compare a platform with itself.', table(['', ...devices.map(([l]) => l)], [
    ...Object.keys(devices[0][1].ui).map((name) => [`${name}, ms`, ...devices.map(([, r]) => n(get(r, 'ui', name, 'ms'), 1))]),
    ...scenes.map((s) => [`${s}, frames per second`, ...devices.map(([, r]) => n(get(r, 'draw', s, 'fps')))]),
  ]));
}
const web = read('web-size');
if (web) parts.push('### On the web', table(['', 'KB', 'KB compressed'], web.map((x) => [x.name, n(x.bytes / 1024, 1), n(x.gzip / 1024, 1)])));

// --aot (experimental): the app as machine code (Static Hermes) against bytecode, results of run.js --tag=cmp and size.js
const aot = [['macOS', 'macos-hermes'], ['Windows (VM)', 'windows-hermes'], ['Huawei nova 7', 'android'], ['iPhone XR', 'iphone']].map(([label, k]) => [label, read(`${k}-cmp`), read(`${k}-aot-cmp`)]).filter(([, x, y]) => x && y);
if (size && size['macos-aot'] && aot.length) {
  const mb = (k) => (size[k] ? size[k].bytes / 1048576 : null);
  const series = ['Bytecode (default)', 'Machine code (--aot)'];
  parts.push('### JavaScript compiled to machine code (--aot, experimental)', '`--aot` compiles the JavaScript of the app to machine code with Static Hermes (JavaScript → C → the C compiler of the platform) and links it into the program; the engine stays the same Hermes. It is not for speed: an app of views and signals spends its time in the native views, not in JavaScript, and the program grows. It is an option when the JavaScript must be protected as well as possible, with no bytecode in the package to take apart, only machine code of the platform, and the whole app as one binary. More in [JavaScript as machine code](https://uuware.github.io/lupine.js/en/articles/js-machine-code).', bars('aot-size', {
    title: 'A small app, release build (MB)', series, format: (v) => v.toFixed(1),
    groups: [['iOS (simulator)', 'ios'], ['Android arm64 (apk)', 'android'], ['macOS', 'macos'], ['Windows x64', 'windows']].map(([label, k]) => ({ label, values: [mb(k), mb(`${k}-aot`)] })),
    note: 'The machine code of an app is about six times its bytecode: 1.2 MB more for this one (133 KB of JavaScript).',
  }));
  const phone = aot.find(([label]) => label === 'Huawei nova 7') || aot[0];
  const measures = [['loops', 'js', 'loops'], ['floats', 'js', 'floats'], ['objects', 'js', 'objects'], ['strings', 'js', 'strings'], ['signals', 'js', 'signals'], ['create 1000 rows', 'ui', 'create 1000 rows'], ['remove 1000 rows', 'ui', 'remove 1000 rows']];
  parts.push(bars('aot-speed', {
    title: `${phone[0]}, ms (less is better)`, series, format: (v) => v.toFixed(0),
    groups: measures.map(([label, suite, name]) => ({ label, values: [get(phone[1], suite, name, 'ms'), get(phone[2], suite, name, 'ms')] })),
    note: 'Loops become much faster, regular expressions slower (bytecode has them compiled already, machine code parses them again). All of the JavaScript together, and the work of the framework, stay about the same.',
  }));
  const pct = (x, y) => (x && y ? `${((y / x - 1) * 100).toFixed(0).replace(/^-0$/, '0').replace(/^(?![-0])/, '+')} %` : '–');
  const rows = [['js: loops', 'js', 'loops'], ['js: strings (regular expressions)', 'js', 'strings'], ['js: all of it', 'js', 'all'], ['ui: create 1000 rows', 'ui', 'create 1000 rows'], ['ui: remove 1000 rows', 'ui', 'remove 1000 rows']];
  parts.push(table(['time with machine code', ...aot.map(([label]) => label)], rows.map(([label, suite, name]) => [label, ...aot.map(([, x, y]) => pct(get(x, suite, name, 'ms'), get(y, suite, name, 'ms')))])));
}

const readme = path.join(root, 'README.md');
const text = fs.readFileSync(readme, 'utf8');
const [from, to] = ['<!-- bench -->', '<!-- /bench -->'];
if (!text.includes(from)) throw new Error(`README.md has no ${from}`);
fs.writeFileSync(readme, text.slice(0, text.indexOf(from) + from.length) + '\n\n' + parts.join('\n\n') + '\n\n' + text.slice(text.indexOf(to)));
console.log(`${parts.length} parts, pictures in docs/bench`);
