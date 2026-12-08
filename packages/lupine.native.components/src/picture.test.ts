import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { nearWindow } from './picture';

describe('picture', () => {
  it('near the window', () => {
    assert.equal(nearWindow(100, 50, 800, 0), true);
    assert.equal(nearWindow(1000, 50, 800, 300), true);
    assert.equal(nearWindow(1200, 50, 800, 300), false);
    assert.equal(nearWindow(-400, 50, 800, 300), false);
  });
});
