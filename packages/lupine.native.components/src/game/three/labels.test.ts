import assert from 'node:assert';
import { it } from 'node:test';
import { atlasGrid } from './labels';

it('the picture of the labels has room for all of them and is about square', () => {
  for (const [count, wide] of [[1, 1], [7, 1], [101, 1.2], [100, 1], [12, 3]]) {
    const { columns, rows } = atlasGrid(count, wide);
    assert.ok(columns * rows >= count && columns * (rows - 1) < count);
  }
  assert.deepEqual(atlasGrid(100), { columns: 10, rows: 10 });
});
