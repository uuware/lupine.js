// How large a page gets: node apps/native-bench/scripts/web.mjs
import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.join(import.meta.dirname, '../../..');
const web = `import { createSignal } from 'lupine.core'; import { mountInnerComponent } from 'lupine.web';`;
const native = `import { createSignal } from 'lupine.core'; import { runApp } from 'lupine.native.core/web';`;
const pages = [
  ['apps/hello-world: the smallest page, a counter', { file: 'apps/hello-world/web/src/index.tsx' }],
  ['lupine.web: signals, TSX, rendering', `${web} globalThis.x = [createSignal, mountInnerComponent]`],
  ['lupine.web, with a button of lupine.web.components', `${web} import { WebButton } from 'lupine.web.components'; globalThis.x = [createSignal, mountInnerComponent, WebButton]`],
  ['lupine.native as a web page', `${native} globalThis.x = [createSignal, runApp]`],
  ['lupine.native as a web page, with a button', `${native} import { Button } from 'lupine.native.components'; globalThis.x = [createSignal, runApp, Button]`],
  ['lupine.native as a web page, with a pie chart', `${native} import { PieChart } from 'lupine.native.components/charts'; globalThis.x = [createSignal, runApp, PieChart]`],
  ['a lupine.web page that contains a button of lupine.native', `${web} import { runApp } from 'lupine.native.core/web'; import { Button } from 'lupine.native.components'; globalThis.x = [createSignal, mountInnerComponent, runApp, Button]`],
];
const result = [];
for (const [name, contents] of pages) {
  const r = await esbuild.build({ ...(contents.file ? { entryPoints: [path.join(root, contents.file)] } : { stdin: { contents, resolveDir: path.join(root, 'apps/native-bench'), loader: 'tsx' } }), jsx: 'automatic', jsxImportSource: 'lupine.web', resolveExtensions: ['.web.tsx', '.tsx', '.web.ts', '.ts', '.js', '.json'], bundle: true, minify: true, write: false, format: 'iife', target: 'es2020', logLevel: 'error', loader: { '.svg': 'text', '.css': 'empty', '.png': 'empty' }, outdir: 'x' });
  const js = r.outputFiles.find((f) => f.path.endsWith('.js')).contents;
  // it can be opened, too
  if (contents.file) fs.mkdirSync(path.join(root, 'dist/hello-world'), { recursive: true }), fs.writeFileSync(path.join(root, 'dist/hello-world/app.js'), js), fs.writeFileSync(path.join(root, 'dist/hello-world/index.html'), '<!doctype html><meta charset="utf-8"><title>Hello World</title><div class="lupine-root"></div><script src="app.js"></script>\n');
  result.push({ name, bytes: js.length, gzip: zlib.gzipSync(js, { level: 9 }).length });
  console.log(name.padEnd(62), (js.length / 1024).toFixed(1), 'KB,', (result.at(-1).gzip / 1024).toFixed(1), 'KB compressed');
}
fs.writeFileSync(path.join(import.meta.dirname, '../results/web-size.json'), JSON.stringify(result, null, 1) + '\n');
