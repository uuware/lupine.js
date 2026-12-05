import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { hexToHsl, hslToHex } from './color-picker';
import { snapTo, toOptions } from './controls';
import { createForm, rules } from './inputs';
import { formatDate } from './pickers';
import { placeNear } from './popups';

describe('controls', () => {
  it('options', () => {
    assert.deepEqual(toOptions(['a', { label: 'B', value: 'b' }]), [{ label: 'a', value: 'a' }, { label: 'B', value: 'b' }]);
  });
  it('steps', () => {
    assert.equal(snapTo(0.31, 0, 1, 0.1), 0.3);
    assert.equal(snapTo(12, 5, 20, 5), 10);
    assert.equal(snapTo(99, 0, 20, 5), 20);
  });
});

describe('colors', () => {
  it('there and back', () => {
    for (const c of ['#000000', '#ffffff', '#1e88e5', '#43a047', '#f4511e', '#80808080']) assert.equal(hslToHex(hexToHsl(c)), c);
    assert.deepEqual(hexToHsl('#ff0000'), { h: 0, s: 1, l: 0.5, a: 1 });
  });
});

describe('form', () => {
  const { email, max, min, pattern, required } = rules;
  const make = () => createForm({ name: '', mail: '', age: 10, tags: [] as string[] }, { name: [required(), min(2), max(5)], mail: email(), age: [min(18), max(99)], tags: required('some') });
  it('shows an error once a field was touched', () => {
    const f = make();
    assert.equal(f.error('name'), '');
    assert.equal(f.valid(), false);
    f.text('name').onChangeText('x');
    assert.equal(f.error('name'), 'At least 2 characters');
    f.set('name', 'too long');
    assert.equal(f.error('name'), 'At most 5 characters');
    f.set('name', 'Ada');
    assert.equal(f.error('name'), '');
  });
  it('validates everything', () => {
    const f = make();
    assert.equal(f.validate(), false);
    assert.deepEqual((['name', 'mail', 'age', 'tags'] as const).map(f.error), ['Required', '', 'At least 18', 'some']);
    f.set('mail', 'a@');
    assert.equal(f.error('mail'), 'Not valid');
    f.set('mail', 'a@b.c');
    f.set('name', 'Ada');
    f.set('age', 20);
    f.set('tags', ['x']);
    assert.equal(f.validate(), true);
    assert.deepEqual(f.values(), { name: 'Ada', mail: 'a@b.c', age: 20, tags: ['x'] });
    f.reset();
    assert.deepEqual([f.value('name'), f.error('name')], ['', '']);
  });
  it('pattern leaves an empty text alone', () => {
    assert.equal(!!pattern(/^\d+$/)(''), false);
    assert.equal(!!pattern(/^\d+$/)('a'), true);
  });
});

describe('dates', () => {
  it('format', () => {
    const d = new Date(2026, 2, 5, 9, 7);
    assert.equal(formatDate(d), 'Mar 5, 2026');
    assert.equal(formatDate(d, 'time'), '09:07');
    assert.equal(formatDate(d, 'datetime'), 'Mar 5, 2026 09:07');
  });
});

describe('placeNear', () => {
  const area = { width: 400, height: 800 };
  const size = { width: 100, height: 50 };
  it('on the wanted side, in the middle', () => {
    assert.deepEqual(placeNear({ x: 200, y: 300, width: 40, height: 20 }, size, area, 'top'), { side: 'top', x: 170, y: 242, arrow: 50 });
  });
  it('on the other side without room', () => {
    assert.equal(placeNear({ x: 200, y: 10, width: 40, height: 20 }, size, area, 'top').side, 'bottom');
    assert.equal(placeNear({ x: 350, y: 300, width: 40, height: 20 }, size, area, 'right').side, 'left');
  });
  it('inside the window; the arrow points at the anchor', () => {
    const p = placeNear({ x: 380, y: 300, width: 20, height: 20 }, size, area, 'bottom');
    assert.deepEqual([p.x, p.arrow], [292, 86]);
    assert.equal(placeNear({ x: 300, y: 300, width: 60, height: 20 }, size, area, 'bottom', { align: 'end' }).x, 260);
  });
});
