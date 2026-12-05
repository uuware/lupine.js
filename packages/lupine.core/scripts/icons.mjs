// Makes src/icon-set.ts from icons/*.svg (24 x 24, strokes): the path data of each icon, made once here with svgToPath
// of lupine.native.core, so that an app has only the icons that it uses. Run it after an icon is added or changed:
// npm run icons
import { buildSync } from 'esbuild';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const code = buildSync({ entryPoints: [join(root, '../lupine.native.core/src/svg.ts')], bundle: true, format: 'esm', write: false }).outputFiles[0].text;
const { svgToPath } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

export const iconPaths = () =>
  readdirSync(join(root, 'icons'))
    .filter((file) => file.endsWith('.svg'))
    .sort()
    .map((file) => {
      const svg = readFileSync(join(root, 'icons', file), 'utf8');
      const inner = svg.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>'));
      return [file.slice(0, -4), svgToPath(inner)];
    });

const camel = (name) => name.replace(/-(\w)/g, (_, c) => c.toUpperCase());
const lines = iconPaths().map(([name, path]) => `export const ${camel(name)} = { ${name.includes('-') ? `'${name}'` : name}: '${path}' };`);
writeFileSync(
  join(root, 'src/icon-set.ts'),
  `// Made by scripts/icons.mjs from icons/*.svg (npm run icons), don't change it here.
// { name: path data }: <Icon name={icons.back} /> (import * as icons from 'lupine.core/icons'); a page has
// only those that it uses.
${lines.join('\n')}
`,
);
console.log(`src/icon-set.ts: ${lines.length} icons`);
