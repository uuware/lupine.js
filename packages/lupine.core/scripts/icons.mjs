// Makes src/icon-set.ts and src/icon-catalog.ts from icons/<category>/<name>.svg (24 x 24, strokes): the path data of
// each icon, made once here with svgToPath of lupine.native.core, so that an app has only the icons that it uses; and
// the categories with their icons and words to search by (icons/categories.json, icons/<category>/tags.json) for the
// icon browser. Run it after an icon is added or changed: npm run icons
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkIcons, root } from './icon-check.mjs';

const list = checkIcons();
const bad = list.filter((icon) => icon.errors.length);
if (bad.length) {
  for (const icon of bad) for (const e of icon.errors) console.log(`✗ ${icon.category}/${icon.name}: ${e}`);
  console.log(`${bad.length} icons are wrong (node scripts/icon-check.mjs), nothing made`);
  process.exit(1);
}

const camel = (name) => name.replace(/-(\w)/g, (_, c) => c.toUpperCase());
const byName = [...list].sort((a, b) => a.name.localeCompare(b.name));
const lines = byName.map(({ name, path }) => `export const ${camel(name)} = { ${name.includes('-') ? `'${name}'` : name}: '${path}' };`);
writeFileSync(
  join(root, 'src/icon-set.ts'),
  `// Made by scripts/icons.mjs from icons/<category>/*.svg (npm run icons), don't change it here.
// { name: path data }: <Icon name={icons.chevronLeft} /> (import * as icons from 'lupine.core/icons'); a page has
// only those that it uses.
${lines.join('\n')}
`,
);

const categories = JSON.parse(readFileSync(join(root, 'icons/categories.json'), 'utf8'));
const known = new Set(categories.map((c) => c.id));
for (const icon of list) if (!known.has(icon.category)) throw new Error(`icons/${icon.category}: not in icons/categories.json`);
const catalog = categories
  .map(({ id, en, zh }) => {
    const tagFile = join(root, 'icons', id, 'tags.json');
    const tags = existsSync(tagFile) ? JSON.parse(readFileSync(tagFile, 'utf8')) : {};
    const icons = list.filter((icon) => icon.category === id).map(({ name }) => (tags[name] ? [name, tags[name]] : [name]));
    return { id, en, zh, icons };
  })
  .filter((c) => c.icons.length);
writeFileSync(
  join(root, 'src/icon-catalog.ts'),
  `// Made by scripts/icons.mjs from icons/categories.json and icons/<category>/ (npm run icons), don't change it here.
// The icons of lupine.core/icons by category, each [name, words to search by] (for an icon browser; an app that
// only shows icons doesn't need it): import { iconCatalog } from 'lupine.core/icon-catalog';
export type IconCategory = { id: string; en: string; zh: string; icons: [name: string, tags?: string][] };
export const iconCatalog: IconCategory[] = [
${catalog.map((c) => `  ${JSON.stringify(c)},`).join('\n')}
];
`,
);
console.log(`src/icon-set.ts: ${lines.length} icons; src/icon-catalog.ts: ${catalog.length} categories`);
