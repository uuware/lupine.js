import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatClock } from './players';

describe('players', () => {
  it('times', () => {
    assert.equal(formatClock(0), '0:00');
    assert.equal(formatClock(75.9), '1:15');
    assert.equal(formatClock(3725), '1:02:05');
    assert.equal(formatClock(-3), '0:00');
    assert.equal(formatClock(NaN), '0:00');
  });
});
