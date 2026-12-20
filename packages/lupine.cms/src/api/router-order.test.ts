// The router of lupine.api takes the first route whose path is the address or starts it ('/comment' takes
// '/comment/edit'): a route registered after a shorter one of the same start would never be reached.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import path from 'path';

test('no route of the CMS API is hidden by one registered before it', () => {
  const file = [path.join(__dirname, '../../src/api/index.ts'), path.join(__dirname, 'index.ts')].find((f) => fs.existsSync(f))!;
  const routes = [...fs.readFileSync(file, 'utf8').matchAll(/\br\.(get|post|put|delete|all|use)\('([^']+)'/g)].map((m) => ({ method: m[1], path: m[2] }));
  assert.ok(routes.length > 50, 'the routes are read');
  const hidden: string[] = [];
  routes.forEach((b, i) =>
    routes.slice(0, i).forEach((a) => {
      if ((a.method === b.method || a.method === 'use' || a.method === 'all') && b.path.startsWith(a.path + '/')) hidden.push(`${b.method} ${b.path} (by ${a.path})`);
    })
  );
  assert.deepStrictEqual(hidden, []);
});
