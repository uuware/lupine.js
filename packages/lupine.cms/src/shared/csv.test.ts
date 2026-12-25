import test from 'node:test';
import assert from 'node:assert';
import { cellOf, parseCsv, toCsv, valueOf } from './csv';
import type { CollectionField } from './collections';

test('csv: quotes, lines, a BOM, tabs; there and back', () => {
  const rows = [
    ['id', 'name', 'note'],
    ['1', 'Ann', 'two\nlines'],
    ['2', 'a, b', 'say "hi"'],
    ['3', ' padded ', ''],
  ];
  const text = toCsv(rows);
  assert.ok(text.startsWith('\uFEFFid,name,note\r\n1,Ann,"two\nlines"\r\n2,"a, b","say ""hi"""\r\n3," padded ",\r\n'));
  assert.deepStrictEqual(parseCsv(text), rows);
  assert.deepStrictEqual(parseCsv('a,b\n1,2\n\n3,4'), [['a', 'b'], ['1', '2'], ['3', '4']]);
  assert.deepStrictEqual(parseCsv('a\tb\r\n1\t2'), [['a', 'b'], ['1', '2']]);
  assert.deepStrictEqual(parseCsv('a,b\r\n1,'), [['a', 'b'], ['1', '']]);
  assert.deepStrictEqual(parseCsv(''), []);
});

test('csv: cells of the fields, a formula guarded, values back', () => {
  const f = (type: CollectionField['type']): CollectionField => ({ name: 'x', type });
  assert.strictEqual(cellOf(f('text'), '=1+1'), "'=1+1");
  assert.strictEqual(cellOf(f('text'), '-x'), "'-x");
  assert.strictEqual(cellOf(f('number'), -5), '-5');
  assert.strictEqual(cellOf(f('bool'), true), 'true');
  assert.strictEqual(cellOf(f('ref'), { id: 7, title: 'Fruit' }), '7');
  assert.strictEqual(cellOf(f('i18n'), { zh: '你好', en: 'Hi' }), '{"zh":"你好","en":"Hi"}');
  assert.strictEqual(cellOf(f('text'), null), '');
  assert.strictEqual(valueOf(f('text'), "'=1+1"), '=1+1');
  assert.strictEqual(valueOf(f('text'), "it's"), "it's");
  assert.strictEqual(valueOf(f('number'), '1,234.5'), 1234.5);
  assert.strictEqual(valueOf(f('int'), 'many'), 'many');
  assert.strictEqual(valueOf(f('bool'), '是'), true);
  assert.strictEqual(valueOf(f('bool'), 'No'), false);
  assert.strictEqual(valueOf(f('bool'), ''), null);
  assert.deepStrictEqual(valueOf(f('i18n'), '{"zh":"你好"}'), { zh: '你好' });
  assert.strictEqual(valueOf(f('i18n'), 'plain'), 'plain');
  assert.deepStrictEqual(valueOf(f('json'), '[1,2]'), [1, 2]);
  assert.strictEqual(cellOf(f('tags'), ['js', 'web']), 'js, web');
  assert.strictEqual(cellOf(f('tags'), ['=HYPERLINK(1)', 'x']), "'=HYPERLINK(1), x");
  assert.strictEqual(valueOf(f('tags'), 'js, web'), 'js, web');
  assert.deepStrictEqual(valueOf(f('tags'), '["js"]'), ['js']);
  assert.strictEqual(valueOf(f('json'), 'not json'), 'not json');
});
