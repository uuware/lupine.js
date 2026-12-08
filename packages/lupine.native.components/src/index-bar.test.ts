import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { firstLetter, groupByLetter, letterAt, sectionAt, sectionRow, sectionTops } from './index-bar';

describe('index bar', () => {
  it('first letters', () => {
    assert.deepEqual(['ada', ' Émile', 'Øyvind', '42', '', '张伟'].map(firstLetter), ['A', 'E', '#', '#', '#', '#']);
  });
  it('groups by letter, # last, names in order', () => {
    const people = ['bob', 'Alice', '007', 'adam', 'Émile', 'Ben'];
    const sections = groupByLetter(people, (x) => x);
    assert.deepEqual(sections.map((s) => s.key), ['A', 'B', 'E', '#']);
    assert.deepEqual(sections[0].items, ['adam', 'Alice']);
    assert.deepEqual(sections[1].items, ['Ben', 'bob']);
    assert.deepEqual(groupByLetter(['x1', 'y2'], (x) => x, (name) => name.slice(1)).map((s) => s.key), ['1', '2']);
  });
  it('where the parts are', () => {
    const tops = sectionTops([2, 0, 3], 40, 20);
    assert.deepEqual(tops, [0, 100, 120, 260]);
    assert.deepEqual([0, 99, 100, 119, 120, 500, -5].map((y) => sectionAt(tops, y)), [0, 0, 1, 1, 2, 2, 0]);
    assert.equal(sectionAt([0], 10), 0);
  });
  it('rows of a SectionList', () => {
    assert.deepEqual([0, 1, 2, 3].map((i) => sectionRow([2, 0, 3], i)), [0, 3, 4, 8]);
  });
  it('the letter under the finger', () => {
    assert.deepEqual([-10, 0, 15.9, 16, 1000].map((y) => letterAt(y, 16, 5)), [0, 0, 0, 1, 4]);
  });
});
