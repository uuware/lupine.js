// Checks the icons of icons/<category>/<name>.svg against the house style, and gives their path data:
//   node scripts/icon-check.mjs [category ...]     the problems, or "ok"
// The style: <svg> with exactly the attributes of HEAD; only path circle ellipse rect line polyline polygon in it,
// with no fill, stroke or style of their own; the drawing in 3 … 21 (2.5 … 21.5 at the most), so that with the
// line of 2 the icon keeps 2 px of the 24 free around it; a name in kebab-case, once in all the categories.
import { buildSync } from 'esbuild';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const code = buildSync({ entryPoints: [join(root, '../lupine.native.core/src/svg.ts')], bundle: true, format: 'esm', write: false }).outputFiles[0].text;
export const { svgToPath } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
// a shape inside another goes the other way round: filled, it is a hole (src/icon-holes.ts)
const holes = buildSync({ entryPoints: [join(root, 'src/icon-holes.ts')], bundle: true, format: 'esm', write: false }).outputFiles[0].text;
const { orientHoles } = await import(`data:text/javascript;base64,${Buffer.from(holes).toString('base64')}`);

export const HEAD = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">';
const RESERVED = new Set('break case catch class const continue debugger default delete do else enum export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield await arguments eval'.split(' '));
const SHAPES = new Set(['path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon']);
const GEOMETRY = new Set(['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height', 'x1', 'y1', 'x2', 'y2', 'points']);

/** [{ category, name, file }] of icons/<category>/<name>.svg, by category and name */
export const iconFiles = (only = []) => {
  const dir = join(root, 'icons');
  return readdirSync(dir)
    .filter((c) => statSync(join(dir, c)).isDirectory() && (!only.length || only.includes(c)))
    .sort()
    .flatMap((category) =>
      readdirSync(join(dir, category))
        .filter((f) => f.endsWith('.svg'))
        .sort()
        .map((f) => ({ category, name: f.slice(0, -4), file: join(dir, category, f) })),
    );
};

/** the problems of one icon: { errors, warnings, path } */
export const checkIcon = (file) => {
  const errors = [];
  const warnings = [];
  const svg = readFileSync(file, 'utf8').trim();
  const name = file.split('/').pop().slice(0, -4);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) errors.push('the name is not kebab-case');
  if (RESERVED.has(name.replace(/-(\w)/g, (_, c) => c.toUpperCase()))) errors.push('a word of JavaScript, it can\'t be the name of an export');
  if (!svg.startsWith(HEAD)) errors.push('the <svg> is not the one of the house style (HEAD)');
  if (!svg.endsWith('</svg>')) errors.push('no </svg> at the end');
  const inner = svg.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>'));
  for (const [, tag, attrs] of inner.matchAll(/<\/?([a-zA-Z]+)([^>]*)>/g)) {
    if (!SHAPES.has(tag)) {
      errors.push(`<${tag}> (only ${[...SHAPES].join(' ')})`);
      continue;
    }
    for (const [, attr] of attrs.matchAll(/([a-zA-Z:-]+)\s*=/g)) if (!GEOMETRY.has(attr)) errors.push(`${attr}= on <${tag}>`);
  }
  if (/<!--/.test(inner)) warnings.push('a comment');
  let path = '';
  try {
    path = orientHoles(svgToPath(inner));
  } catch (e) {
    errors.push(`svgToPath: ${e.message}`);
  }
  if (!path) errors.push('nothing drawn');
  // the box of what is drawn: the ends of lines, and points along the curves (not their control points)
  const tokens = path.match(/[MLCQZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) || [];
  const xs = [];
  const ys = [];
  let cmd = '';
  let x = 0;
  let y = 0;
  const at = (px, py) => (xs.push(px), ys.push(py));
  for (let i = 0; i < tokens.length; ) {
    if (/[A-Za-z]/.test(tokens[i])) cmd = tokens[i++].toUpperCase();
    if (cmd === 'Z') continue;
    const n = cmd === 'C' ? 6 : cmd === 'Q' ? 4 : 2;
    const v = tokens.slice(i, i + n).map(Number);
    i += n;
    if (cmd === 'C' || cmd === 'Q') {
      for (let k = 1; k <= 16; k++) {
        const t = k / 16;
        const u = 1 - t;
        if (cmd === 'C') at(u * u * u * x + 3 * u * u * t * v[0] + 3 * u * t * t * v[2] + t * t * t * v[4], u * u * u * y + 3 * u * u * t * v[1] + 3 * u * t * t * v[3] + t * t * t * v[5]);
        else at(u * u * x + 2 * u * t * v[0] + t * t * v[2], u * u * y + 2 * u * t * v[1] + t * t * v[3]);
      }
    } else at(v[0], v[1]);
    x = v[n - 2];
    y = v[n - 1];
  }
  const nums = [...xs, ...ys];
  const round = (v) => Math.round(v * 100) / 100;
  let min = 24;
  let max = 0;
  for (const v of nums) {
    min = round(Math.min(min, v));
    max = round(Math.max(max, v));
  }
  if (nums.length && (min < 2.5 - 1e-6 || max > 21.5 + 1e-6)) errors.push(`drawn in ${min} … ${max}, out of 2.5 … 21.5`);
  else if (nums.length && (min < 3 - 1e-6 || max > 21 + 1e-6)) warnings.push(`drawn in ${min} … ${max} (3 … 21 is the box; only round shapes go further)`);
  return { errors, warnings, path };
};

/** all the icons checked: [{ category, name, file, path, errors, warnings }], with the names that are there twice */
export const checkIcons = (only = []) => {
  const list = iconFiles(only).map((icon) => ({ ...icon, ...checkIcon(icon.file) }));
  const seen = new Map();
  const paths = new Map();
  for (const icon of list) {
    if (seen.has(icon.name)) icon.errors.push(`also in ${seen.get(icon.name)}`);
    else seen.set(icon.name, icon.category);
    if (icon.path && paths.has(icon.path)) icon.warnings.push(`the same drawing as ${paths.get(icon.path)}`);
    else paths.set(icon.path, icon.name);
  }
  return list;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const only = process.argv.slice(2);
  if (existsSync(join(root, 'icons')) && readdirSync(join(root, 'icons')).some((f) => f.endsWith('.svg')))
    console.log('icons/*.svg: an icon belongs in icons/<category>/');
  const list = checkIcons(only);
  let bad = 0;
  for (const icon of list) {
    if (icon.errors.length) bad++;
    for (const e of icon.errors) console.log(`✗ ${icon.category}/${icon.name}: ${e}`);
    for (const w of icon.warnings) console.log(`  ${icon.category}/${icon.name}: ${w}`);
  }
  console.log(bad ? `${bad} of ${list.length} icons are wrong` : `ok: ${list.length} icons`);
  process.exit(bad ? 1 : 0);
}
