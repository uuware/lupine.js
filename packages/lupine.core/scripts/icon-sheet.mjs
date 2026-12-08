// A picture of icons to look at (Chrome, headless): each at 24 and 48 px with its name, and an outline of the 2 px margin
// at 48 px. node scripts/icon-sheet.mjs <folder or files ...> --out=sheet.png [--dark] [--columns=8]
// --compact: all of icons/ by category (icons/categories.json), each icon at 28 px without its name (the picture of the docs).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';

const args = process.argv.slice(2);
const option = (name, fallback) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const out = resolve(option('out', 'icon-sheet.png'));
const dark = args.includes('--dark');
const columns = Number(option('columns', '8'));
const files = args
  .filter((a) => !a.startsWith('--'))
  .flatMap((a) => (statSync(a).isDirectory() ? readdirSync(a, { recursive: true }).filter((f) => String(f).endsWith('.svg')).map((f) => join(a, String(f))) : [a]))
  .sort((a, b) => basename(a).localeCompare(basename(b)));
const cell = (file) => {
  const svg = readFileSync(file, 'utf8');
  const big = svg.replace('<svg ', '<svg width="48" height="48" ');
  const small = svg.replace('<svg ', '<svg width="24" height="24" ');
  return `<div class="c"><div class="i"><div class="g">${big}</div>${small}</div><div class="n">${basename(file, '.svg')}</div></div>`;
};
const compact = args.includes('--compact');
const fg = dark ? '#e8e8ec' : '#1c1c1e';
const categoryHtml = () => {
  const root = join(import.meta.dirname, '..', 'icons');
  const list = JSON.parse(readFileSync(join(root, 'categories.json'), 'utf8'));
  return list
    .filter(({ id }) => existsSync(join(root, id)))
    .map(({ id, en }) => {
      const svgs = readdirSync(join(root, id)).filter((f) => f.endsWith('.svg')).sort();
      const cells = svgs.map((f) => `<span title="${f.slice(0, -4)}">${readFileSync(join(root, id, f), 'utf8').replace('<svg ', '<svg width="28" height="28" ')}</span>`).join('');
      return `<h3>${en} <small>${svgs.length}</small></h3><div class="k">${cells}</div>`;
    })
    .join('');
};
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;padding:16px;font:11px -apple-system,Helvetica,sans-serif;background:${dark ? '#17181c' : '#fff'};color:${dark ? '#e8e8ec' : '#1c1c1e'}}
.w{display:grid;grid-template-columns:repeat(${columns},118px);gap:10px}
.c{border:1px solid ${dark ? '#2c2d33' : '#eee'};border-radius:8px;padding:8px 6px 6px;text-align:center}
.i{display:flex;align-items:center;justify-content:center;gap:14px;height:52px}
.g{position:relative;width:48px;height:48px;background:${dark ? 'transparent' : 'repeating-linear-gradient(0deg,transparent 0 3.9px,#f4f4f8 3.9px 4px),repeating-linear-gradient(90deg,transparent 0 3.9px,#f4f4f8 3.9px 4px)'}}
.g::after{content:'';position:absolute;left:4px;top:4px;right:4px;bottom:4px;border:1px dashed ${dark ? '#3a3b44' : '#d8d8e0'};pointer-events:none}
.n{margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
h3{margin:14px 0 6px;font-size:13px;font-weight:600}h3 small{color:#999;font-weight:400}
.k{display:flex;flex-wrap:wrap;gap:10px 14px;color:${fg}}
</style></head><body>${compact ? categoryHtml() : `<div class="w">${files.map(cell).join('')}</div>`}</body></html>`;
const dir = mkdtempSync(join(tmpdir(), 'icon-sheet-'));
const page = join(dir, 'sheet.html');
writeFileSync(page, html);
const rows = Math.ceil(files.length / columns);
// --compact: 760 wide, 17 icons a row, a heading for each category
const compactHeight = () => {
  const root = join(import.meta.dirname, '..', 'icons');
  return 24 + JSON.parse(readFileSync(join(root, 'categories.json'), 'utf8'))
    .filter(({ id }) => existsSync(join(root, id)))
    .reduce((h, { id }) => h + 31 + Math.ceil(readdirSync(join(root, id)).filter((f) => f.endsWith('.svg')).length / 17) * 40, 0);
};
const size = compact ? `760,${compactHeight()}` : `${32 + columns * 128},${32 + rows * 106}`;
const chrome = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'google-chrome', 'chromium'].find((c) => !c.startsWith('/') || existsSync(c));
execFileSync(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', ...(compact ? ['--force-device-scale-factor=2'] : []), `--screenshot=${out}`, `--window-size=${size}`, `file://${page}`], { stdio: 'ignore' });
console.log(compact ? out : `${out}: ${files.length} icons`);
