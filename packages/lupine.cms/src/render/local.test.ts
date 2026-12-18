import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { changeList } from './local';

describe('list actions (a cart on the device)', () => {
  const tea = { id: 1, opt: 'big', qty: 1 };
  it('add adds up the same item, toggle, update, remove, clear', () => {
    let l = changeList(undefined, { op: 'add', item: tea, key: ['id', 'opt'], sum: 'qty' });
    l = changeList(l, { op: 'add', item: { ...tea, qty: 2 }, key: ['id', 'opt'], sum: 'qty' });
    l = changeList(l, { op: 'add', item: { ...tea, opt: 'small' }, key: ['id', 'opt'], sum: 'qty' });
    assert.deepEqual(l, [{ id: 1, opt: 'big', qty: 3 }, { id: 1, opt: 'small', qty: 1 }]);
    l = changeList(l, { op: 'update', index: 0, item: { qty: 0 }, sum: 'qty' });
    assert.deepEqual(l, [{ id: 1, opt: 'small', qty: 1 }]);
    assert.deepEqual(changeList(['a'], { op: 'toggle', item: 'a' }), []);
    assert.deepEqual(changeList(['a'], { op: 'toggle', item: 'b' }), ['a', 'b']);
    assert.deepEqual(changeList([tea], { op: 'remove', item: { id: 1, opt: 'big' }, key: ['id', 'opt'] }), []);
    assert.deepEqual(changeList([1, 2, 3], { op: 'add', item: 4, max: 3 }), [2, 3, 4]);
    assert.deepEqual(changeList([1, 2], { op: 'clear' }), []);
  });
});
