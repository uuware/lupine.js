import assert from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { svgToPath } from 'lupine.native.core';
import * as icons from 'lupine.core/icons';
import { addIcons, iconPath } from './icons';
// what npm run icons does after svgToPath: a shape inside another one goes the other way (a hole when filled)
import { orientHoles } from '../../lupine.core/src/icon-holes';

describe('icons', () => {
  it('lupine.core/icons is made from lupine.core/icons/<category>/*.svg (npm run icons there)', () => {
    const dir = join(process.cwd(), '../lupine.core/icons');
    const files = readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.svg'));
    const set = icons as { [key: string]: { [name: string]: string } };
    assert.strictEqual(Object.keys(set).length, files.length);
    for (const file of files) {
      const name = file.split('/').pop()!.slice(0, -4);
      const svg = readFileSync(join(dir, file), 'utf8');
      const key = name.replace(/-(\w)/g, (_, c) => c.toUpperCase());
      assert.deepStrictEqual(set[key], { [name]: orientHoles(svgToPath(svg.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>')))) }, file);
    }
  });

  it('an icon itself, a name of addIcons, and an icon of the app over one of the controls', () => {
    const warn = console.warn;
    const warned: string[] = [];
    console.warn = (s: string) => warned.push(s);
    try {
      assert.strictEqual(iconPath(icons.chevronRight), icons.chevronRight['chevron-right']);
      assert.strictEqual(iconPath('chevron-right'), '');
      assert.strictEqual(iconPath('chevron-right'), '');
      assert.strictEqual(warned.length, 1);
      assert.match(warned[0], /addIcons\(icons\.chevronRight\)/);
      addIcons(icons.chevronRight, { mine: 'M4 4L20 20' });
      assert.strictEqual(iconPath('chevron-right'), icons.chevronRight['chevron-right']);
      assert.strictEqual(iconPath('mine'), 'M4 4L20 20');
      addIcons({ 'chevron-right': 'M1 1L2 2' });
      assert.strictEqual(iconPath(icons.chevronRight), 'M1 1L2 2');
      addIcons({ bad: '<path d="M1 1"/>' });
      assert.strictEqual(warned.length, 2);
      assert.strictEqual(iconPath(''), '');
      assert.strictEqual(iconPath(undefined), '');
    } finally {
      console.warn = warn;
    }
  });
});
