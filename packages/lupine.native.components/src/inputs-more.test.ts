import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { applyMask, checkedLabels, keypadDigits, knobAngle, knobValueAt, pressKey, treePath, unmask } from './inputs-more';
import { groupOptions } from './inputs';
import { formatPeriod, periodOf } from './pickers';

const type = (keys: string[], o = {}) => keys.reduce((v, k) => pressKey(v, k, o), '');

describe('number keyboard', () => {
  it('digits, delete, maxLength', () => {
    assert.equal(type(['0', '1', '2']), '012');
    assert.equal(type(['1', '2', 'delete', '3']), '13');
    assert.equal(type(['1', '2', '3', '4', '5'], { maxLength: 4 }), '1234');
    assert.equal(pressKey('', 'delete'), '');
  });
  it('a decimal point: once, 0 before it, a leading 0 replaced, decimals', () => {
    assert.equal(type(['.', '5'], { decimal: true }), '0.5');
    assert.equal(type(['1', '.', '.', '2'], { decimal: true }), '1.2');
    assert.equal(type(['0', '7'], { decimal: true }), '7');
    assert.equal(type(['1', '.', '2', '3', '4'], { decimal: true, decimals: 2 }), '1.23');
    assert.equal(type(['1', '.'], { decimal: true, decimals: 0 }), '1');
    assert.equal(type(['1', '.']), '1');
    assert.equal(type(['1', '2', 'X'], { extraKey: 'X' }), '12X');
  });
  it('the digits in order, or shuffled', () => {
    assert.deepEqual(keypadDigits(), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const random = keypadDigits(true, rnd);
    assert.deepEqual([...random].sort(), ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
    assert.notDeepEqual(random, keypadDigits());
  });
});

describe('mask', () => {
  const phone = '(999) 999-9999';
  it('formats up to the last character typed', () => {
    assert.equal(applyMask(phone, ''), '');
    assert.equal(applyMask(phone, '5'), '(5');
    assert.equal(applyMask(phone, '555'), '(555');
    assert.equal(applyMask(phone, '5551'), '(555) 1');
    assert.equal(applyMask(phone, '5551234567'), '(555) 123-4567');
    assert.equal(applyMask(phone, '555123456789'), '(555) 123-4567');
    assert.equal(applyMask('9999 9999 9999 9999', '42424242'), '4242 4242');
    assert.equal(applyMask('99/99/9999', '1231'), '12/31');
    assert.equal(applyMask('aa-999', 'AB12'), 'AB-12');
    assert.equal(applyMask('aa-999', '1AB2'), 'AB-2');
  });
  it('takes what the mask adds away', () => {
    assert.equal(unmask(phone, '(555) 12'), '55512');
    assert.equal(unmask(phone, '5551234567'), '5551234567');
    assert.equal(unmask(phone, '(555) 1x2'), '55512');
    assert.equal(unmask('99/99/9999', '12/31/2026'), '12312026');
    // a character of the mask is one only where it belongs: a 1 typed first is a digit
    assert.equal(unmask('+1 (999) 999', '1'), '1');
    assert.equal(unmask('+1 (999) 999', '+1 (55'), '55');
    assert.equal(applyMask('+1 (999) 999', '55'), '+1 (55');
  });
  it('typing and deleting', () => {
    let text = '';
    for (const c of '5551234') text = applyMask(phone, unmask(phone, text + c));
    assert.equal(text, '(555) 123-4');
    text = applyMask(phone, unmask(phone, text.slice(0, -1)));
    assert.equal(text, '(555) 123');
  });
});

describe('tree select', () => {
  const items = [
    { key: 'fruit', label: 'Fruit', items: [{ key: 'apple', label: 'Apple' }, { key: 'pear', label: 'Pear' }] },
    { key: 'veg', label: 'Vegetables', items: [{ key: 'kale', label: 'Kale' }, { key: 'leek', label: 'Leek' }] },
  ];
  it('a node with all its leaves checked by its own label', () => {
    assert.deepEqual(checkedLabels(items, new Set(['apple', 'pear', 'kale'])).map((l) => l.label), ['Fruit', 'Kale']);
    assert.deepEqual(checkedLabels(items, new Set()), []);
  });
  it('the path to a node', () => {
    assert.deepEqual(treePath(items, 'leek')?.map((n) => n.key), ['veg', 'leek']);
    assert.equal(treePath(items, 'nope'), null);
  });
});

describe('knob', () => {
  it('angles and values', () => {
    assert.equal(knobAngle(0, 0, 100), -135);
    assert.equal(knobAngle(50, 0, 100), 0);
    assert.equal(knobAngle(200, 0, 100), 135);
    assert.equal(knobValueAt(50, 0, 100, 0, 100), 50); // the top
    assert.equal(knobValueAt(100, 50, 100, 0, 100, 1), 83); // the right: 90°
    assert.equal(knobValueAt(45, 100, 100, 0, 100), 0); // the gap at the bottom, left of the middle
    assert.equal(knobValueAt(55, 100, 100, 0, 100), 100);
  });
});

describe('select groups, periods', () => {
  it('options under their headers, in the order of the groups', () => {
    const groups = groupOptions([
      { label: 'Apple', value: 1, group: 'Fruit' },
      { label: 'Kale', value: 2, group: 'Veg' },
      { label: 'Pear', value: 3, group: 'Fruit' },
      { label: 'Other', value: 4 },
    ]);
    assert.deepEqual(groups.map((g) => [g.title, g.options.map((o) => o.value)]), [['Fruit', [1, 3]], ['Veg', [2]], [undefined, [4]]]);
  });
  it('months, quarters, years', () => {
    const d = new Date(2026, 7, 20, 15);
    assert.deepEqual(periodOf(d, 'quarter').map((x) => x.toDateString()), [new Date(2026, 6, 1).toDateString(), new Date(2026, 9, 1).toDateString()]);
    assert.equal(periodOf(d, 'year')[1].getFullYear(), 2027);
    assert.equal(formatPeriod(d, 'quarter'), 'Q3 2026');
    assert.equal(formatPeriod(d, 'month'), 'August 2026');
    assert.equal(formatPeriod(d, 'year'), '2026');
  });
});
