import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { filterOf, rowsOf } from './filter-rows';
import { compileFilter } from './collections';

const q = (s: string) => `"${s}"`;
const fields = new Set(['title', 'price', 'top', 'cat', 'created_by']);

describe('filter rows', () => {
  it('shows a flat filter as rows, and makes the same filter of them', () => {
    const f = { top: true, price: { _gte: 2, _lt: 10 }, created_by: '$USER', cat: { $bind: 'params.cat' }, title: { _null: false } };
    const r = rowsOf(f)!;
    assert.equal(r.any, false);
    assert.deepEqual(
      r.rows.map((x) => `${x.field} ${x.op}`),
      ['top _eq', 'price _gte', 'price _lt', 'created_by _eq', 'cat _eq', 'title _nnull'],
    );
    assert.deepEqual(filterOf(r.any, r.rows), f);
  });

  it('any of them: _or of one condition each', () => {
    const f = { _or: [{ top: true }, { price: { _lt: 5 } }] };
    const r = rowsOf(f)!;
    assert.equal(r.any, true);
    assert.deepEqual(filterOf(true, r.rows), f);
    // one row: no _or
    assert.deepEqual(filterOf(true, r.rows.slice(0, 1)), { top: true });
  });

  it('nothing: all records; what rows cannot show: null (JSON)', () => {
    assert.deepEqual(rowsOf(undefined), { any: false, rows: [] });
    assert.equal(filterOf(false, []), undefined);
    assert.equal(filterOf(false, [{ field: '', op: '_eq', value: 1 }]), undefined);
    assert.equal(rowsOf({ _not: { top: true } }), null);
    assert.equal(rowsOf({ _or: [{ top: true, price: 1 }] }), null);
    assert.equal(rowsOf({ _or: [{ _and: [{ top: true }] }] }), null);
    assert.equal(rowsOf({ price: { _nin: [1] } }), null);
    assert.equal(rowsOf('top'), null);
  });

  it('what rows make, the server takes', () => {
    const f = filterOf(false, [
      { field: 'price', op: '_lt', value: 100 },
      { field: 'title', op: '_contains', value: 'a' },
      { field: 'cat', op: '_in', value: [1, 2] },
      { field: 'top', op: '_null', value: true },
    ])!;
    const c = compileFilter(f, fields, { quote: q });
    assert.equal(c.sql, '("price" < ? AND "title" LIKE ? ESCAPE \'\\\' AND "cat" IN (?, ?) AND "top" IS NULL)');
    assert.deepEqual(c.params, [100, '%a%', 1, 2]);
  });
});
