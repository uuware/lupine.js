import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { activeAnchor, masonryLayout, overflowCount, scrollEdges, stickyAt } from './structure';
import { dashCount, textRows } from './ui';

describe('structure', () => {
  it('masonry: each in the shortest column', () => {
    const m = masonryLayout([100, 50, 30, 40, 10], 2, 100, 10);
    assert.deepEqual(m.x, [0, 110, 110, 110, 0]);
    assert.deepEqual(m.y, [0, 0, 60, 100, 110]);
    assert.equal(m.height, 140);
    assert.deepEqual(masonryLayout([], 3, 50, 10), { x: [], y: [], height: 0 });
    assert.deepEqual(masonryLayout([20, 20], 1, 50, 5).y, [0, 25]);
  });

  it('scroll edges', () => {
    assert.deepEqual(scrollEdges(0, 100, 300, 20), [0, 1]);
    assert.deepEqual(scrollEdges(10, 100, 300, 20), [0.5, 1]);
    assert.deepEqual(scrollEdges(200, 100, 300, 20), [1, 0]);
    assert.deepEqual(scrollEdges(0, 100, 80, 20), [0, 0]);
  });

  it('sticky headers', () => {
    const tops = [50, 300, 600];
    const heights = [40, 40, 40];
    assert.deepEqual(stickyAt(tops, heights, 0), { index: -1, push: 0 });
    assert.deepEqual(stickyAt(tops, heights, 100), { index: 0, push: 0 });
    assert.deepEqual(stickyAt(tops, heights, 280), { index: 0, push: -20 });
    assert.deepEqual(stickyAt(tops, heights, 700), { index: 2, push: 0 });
  });

  it('the part of the page one is in', () => {
    const tops = [0, 400, 900, 1000];
    assert.equal(activeAnchor(tops, 0, 300, 1100), 0);
    assert.equal(activeAnchor(tops, 399, 300, 1100), 1);
    assert.equal(activeAnchor(tops, 700, 300, 1100), 1);
    assert.equal(activeAnchor(tops, 800, 300, 1100), 3); // at the end
    assert.equal(activeAnchor([100, 400], 0, 300, 1100), -1);
    assert.equal(activeAnchor([100, 400], 40, 300, 1100, 60), 0);
    assert.equal(activeAnchor([], 0, 300, 1100), -1);
  });

  it('what fits in a row', () => {
    assert.equal(overflowCount([50, 50, 50], 170, 10, 30), 3);
    assert.equal(overflowCount([50, 50, 50], 160, 10, 30), 2);
    assert.equal(overflowCount([50, 50, 50], 100, 10, 30), 1);
    assert.equal(overflowCount([50, 50, 50], 60, 10, 30), 0);
    assert.equal(overflowCount([], 60, 10, 30), 0);
  });

  it('dashes, lines of a text area', () => {
    assert.equal(dashCount(100, 5, 4), 11);
    assert.equal(dashCount(0, 5, 4), 0);
    const ten = (s: string) => s.length * 10;
    assert.equal(textRows('', 100, ten), 1);
    assert.equal(textRows('a\nb\n', 100, ten), 3);
    assert.equal(textRows('aaaa bbbb cccc', 100, ten), 2); // "aaaa bbbb " fits, "cccc" on the next
    assert.equal(textRows('x'.repeat(25), 100, ten), 3); // a long word in pieces
    assert.equal(textRows('one two', 0, ten), 1);
  });
});
