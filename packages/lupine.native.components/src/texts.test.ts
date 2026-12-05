import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { lnJa, lnZhHans } from 'lupine.core';

// t('ln.cancel', 'Cancel') of the controls: English is in the code, the other languages in lupine.core/src/locales.
const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sources(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !e.name.includes('.test.') ? [join(dir, e.name)] : [],
  );

describe('texts of the controls', () => {
  it('the same English everywhere; every language has the texts that the controls use', () => {
    const english: { [key: string]: string } = {};
    for (const file of sources(join(process.cwd(), 'src')))
      for (const [, key, text] of readFileSync(file, 'utf8').matchAll(/\btr?\('ln\.(\w+)', '((?:[^'\\]|\\.)*)'/g)) {
        assert.equal(text, english[key] ?? text, `ln.${key} in ${file}`);
        english[key] = text;
      }
    const keys = Object.keys(english).sort();
    assert.ok(keys.length > 30);
    // (and a few for apps: ln.close ...)
    for (const [code, texts] of Object.entries({ lnZhHans, lnJa })) assert.deepEqual(keys.filter((key) => !(key in texts.ln)), [], code);
  });
});
