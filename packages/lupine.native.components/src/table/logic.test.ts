import assert from 'node:assert';
import { describe, it } from 'node:test';
import { cellText, columnWidths, compareText, filterRows, nextSort, pageOf, sortRows, treeRows } from './logic';

const rows = [
  { id: 1, name: 'Item 10', price: 5, tag: 'x' },
  { id: 2, name: 'item 2', price: undefined, tag: 'y' },
  { id: 3, name: 'Émile', price: -3, tag: 'x' },
  { id: 4, name: '', price: 5, tag: 'x' },
];
const columns = [{ key: 'name' }, { key: 'price' }, { key: 'tag' }];
const ids = (list: readonly { id: number }[]) => list.map((r) => r.id).join();

describe('table', () => {
  it('sort', () => {
    assert.equal(ids(sortRows(rows, columns, { key: 'price', dir: 'asc' })), '3,1,4,2');
    assert.equal(ids(sortRows(rows, columns, { key: 'price', dir: 'desc' })), '1,4,3,2');
    assert.equal(ids(sortRows(rows, columns, { key: 'name', dir: 'asc' })), '2,1,3,4');
    assert.equal(ids(sortRows(rows, columns, null)), '1,2,3,4');
    assert.equal(ids(sortRows(rows, [{ key: 'id', compare: (a, b) => b.id - a.id }], { key: 'id', dir: 'asc' })), '4,3,2,1');
    assert.deepEqual(['a10', 'a2', 'a', 'B1'].sort(compareText), ['a', 'a2', 'a10', 'B1']);
    assert.deepEqual(nextSort(nextSort(nextSort(null, 'a'), 'a'), 'a'), null);
  });
  it('filter', () => {
    assert.equal(ids(filterRows(rows, columns, 'ITEM')), '1,2');
    assert.equal(ids(filterRows(rows, columns, 'emile')), '3');
    assert.equal(ids(filterRows(rows, columns, 'item y')), '2');
    assert.equal(ids(filterRows(rows, columns, '', { tag: 'x', price: '5' })), '1,4');
    assert.equal(filterRows(rows, columns, ' '), rows);
  });
  it('pages', () => {
    assert.deepEqual(pageOf(45, 2, 20), { page: 2, pages: 3, from: 20, to: 40 });
    assert.deepEqual(pageOf(45, 9, 20), { page: 3, pages: 3, from: 40, to: 45 });
    assert.deepEqual(pageOf(45, 1, 0), { page: 1, pages: 1, from: 0, to: 45 });
    assert.deepEqual(pageOf(0, 1, 20), { page: 1, pages: 1, from: 0, to: 0 });
  });
  it('widths', () => {
    assert.deepEqual(columnWidths([{ width: 100 }, {}, { flex: 2 }], 700), [100, 200, 400]);
    assert.deepEqual(columnWidths([{ width: 100 }, {}, {}], 150), [100, 90, 90]);
    assert.deepEqual(columnWidths([{ minWidth: 200 }, {}, {}], 400), [200, 100, 100]);
  });
  it('text', () => {
    assert.equal(cellText(true), '✓');
    assert.equal(cellText(new Date('2026-01-02T00:00:00Z')), '2026-01-02');
    assert.equal(cellText(null), '');
  });

  it('tree rows', () => {
    type N = { id: string; size: number; kids?: N[] };
    const tree: N[] = [
      { id: 'b', size: 3, kids: [{ id: 'b2', size: 9 }, { id: 'b1', size: 1, kids: [{ id: 'x', size: 5 }] }] },
      { id: 'a', size: 2 },
    ];
    const base = { childRows: (r: N) => r.kids, keyOf: (r: N) => r.id };
    const list = (o: Partial<Parameters<typeof treeRows<N>>[1]>) => treeRows(tree, { ...base, open: new Set(), ...o }).map((e) => `${e.key}${e.depth}${e.kids ? (e.open ? '-' : '+') : ''}`).join(' ');
    assert.equal(list({}), 'b0+ a0');
    assert.equal(list({ open: new Set(['b']) }), 'b0- b21 b11+ a0');
    assert.equal(list({ open: new Set(['b', 'b1']) }), 'b0- b21 b11- x2 a0');
    // a closed parent hides what is open below it
    assert.equal(list({ open: new Set(['b1']) }), 'b0+ a0');
    const bySize = (rows: readonly N[]) => sortRows(rows, [{ key: 'size' }], { key: 'size', dir: 'asc' });
    assert.equal(list({ open: new Set(['b', 'b1']), arrange: bySize }), 'a0 b0- b11- x2 b21');
    // a search: what matches and the rows above it, open
    assert.equal(list({ match: (r) => r.id === 'x' }), 'b0- b11- x2');
    assert.equal(list({ match: (r) => r.id === 'b' }), 'b0+');
    assert.equal(list({ match: () => false }), '');
  });
});
