import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { LoginGuardStore } from './login-guard-store';

const MIN = 60 * 1000;

describe('LoginGuardStore', () => {
  it('5 failures lock the key for 10 minutes, other keys are free', () => {
    const store = new LoginGuardStore({ maxFailures: 5, lockMinutes: 10 });
    const t = 1_000_000;
    for (let i = 0; i < 4; i++) assert.equal(store.fail('a', t + i), 0);
    assert.equal(store.lockedFor('a', t + 4), 0);
    assert.equal(store.fail('a', t + 5), 10 * MIN);
    assert.equal(store.lockedFor('a', t + 6), 10 * MIN - 1);
    assert.equal(store.lockedFor('b', t + 6), 0);
    // failures while locked don't make it longer
    assert.equal(store.fail('a', t + 7), 0);
    assert.equal(store.lockedFor('a', t + 5 + 10 * MIN), 0);
    // and then it starts again from 0
    assert.equal(store.fail('a', t + 11 * MIN), 0);
  });

  it('undo() takes a failure back, and the lock that it made', () => {
    const store = new LoginGuardStore({ maxFailures: 2, lockMinutes: 10 });
    store.fail('a', 0);
    assert.equal(store.fail('a', 1), 10 * MIN);
    store.undo('a');
    assert.equal(store.lockedFor('a', 2), 0);
    assert.equal(store.fail('a', 3), 10 * MIN);
    store.undo('b');
  });

  it('the count starts again when the last failure is older than the lock time, clear() forgets', () => {
    const store = new LoginGuardStore({ maxFailures: 3, lockMinutes: 10 });
    store.fail('a', 0);
    store.fail('a', 1);
    assert.equal(store.fail('a', 1 + 11 * MIN), 0);
    assert.equal(store.fail('a', 2 + 11 * MIN), 0);
    assert.equal(store.fail('a', 3 + 11 * MIN), 10 * MIN);
    store.clear('a');
    assert.equal(store.lockedFor('a', 4 + 11 * MIN), 0);
  });

  it('a full map drops the expired and the not locked ones before the locked ones', () => {
    const store = new LoginGuardStore({ maxFailures: 2, lockMinutes: 10, maxEntries: 3 });
    store.fail('locked', 0);
    store.fail('locked', 1);
    store.fail('x', 2);
    store.fail('y', 3);
    store.fail('z', 4);
    store.fail('w', 5);
    assert.ok(store.size <= 3);
    assert.ok(store.lockedFor('locked', 6) > 0);
  });
});
