import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

// Every component that the package exports has an example (with its test, shown in the browser of the examples):
// a new component without one fails here. Run from the package (npm test).
const src = path.resolve('src');
const read = (file: string) => fs.readFileSync(path.join(src, file), 'utf8');
const source = (name: string) => ['.ts', '.tsx'].map((e) => name + e).find((f) => fs.existsSync(path.join(src, f)));

/** the names that index.ts exports as values and that start with a capital: the components (and objects like Toast) */
const exported = () => {
  const index = read('index.ts');
  const names = new Set<string>();
  for (const m of index.matchAll(/export\s*\{([^}]+)\}/g)) for (const part of m[1].split(',')) names.add(part.trim().split(/\s+as\s+/).pop()!);
  for (const m of index.matchAll(/export \* from '\.\/([^']+)'/g)) {
    const file = source(m[1]);
    if (file) for (const d of read(file).matchAll(/export (?:const|function|class) ([A-Za-z0-9_]+)/g)) names.add(d[1]);
  }
  return [...names].filter((n) => /^[A-Z]/.test(n) && !/^[A-Z0-9_]+$/.test(n));
};
const examples = () => {
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\.ts$/.test(e.name) && e.name !== 'code.ts' ? [path.join(dir, e.name)] : []));
  return walk(path.join(src, 'examples')).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
};

describe('examples', () => {
  it('every exported component is in an example', () => {
    const names = exported();
    assert.ok(names.length > 150, `found ${names.length} components`);
    const all = examples();
    const missing = names.filter((n) => !new RegExp(`\\b${n}\\b`).test(all));
    assert.deepEqual(missing, []);
  });
});
