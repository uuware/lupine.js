import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { RealtimeHub } from './realtime-hub';

describe('RealtimeHub', () => {
  it('limits the sockets of an app and of an address', () => {
    const hub = new RealtimeHub({ maxConnections: 3, maxPerIp: 2 });
    assert.equal(hub.reserve(1, 'a', 'ip1'), true);
    assert.equal(hub.reserve(2, 'a', 'ip1'), true);
    assert.equal(hub.reserve(1, 'a', 'ip1'), false, 'two from one address');
    assert.equal(hub.reserve(1, 'a', 'ip2'), true);
    assert.equal(hub.reserve(1, 'a', 'ip3'), false, 'three of the app');
    assert.equal(hub.reserve(1, 'b', 'ip3'), true, 'another app');
    hub.release(2, 'a', 'ip1');
    assert.equal(hub.connectionCount('a'), 2);
    assert.equal(hub.reserve(1, 'a', 'ip3'), true);
    hub.release(9, 'a', 'ip3'); // not of worker 9: nothing
    assert.equal(hub.connectionCount('a'), 3);
  });

  it('keeps the members of rooms and the workers that have them', () => {
    const hub = new RealtimeHub({ maxConnections: 10, maxPerIp: 10 });
    assert.equal(hub.join(1, 'a', 'board:x', { id: 'm1', info: { name: 'A' } }, 2), true);
    assert.equal(hub.join(2, 'a', 'board:x', { id: 'm2' }, 2), true);
    assert.equal(hub.join(3, 'a', 'board:x', { id: 'm3' }, 2), false, 'full');
    assert.equal(hub.join(3, 'b', 'board:x', { id: 'm3' }, 2), true, 'the same room of another app');
    assert.deepEqual(hub.members('a', 'board:x'), [{ id: 'm1', info: { name: 'A' } }, { id: 'm2', info: undefined }]);
    assert.deepEqual(hub.workersOf('a', 'board:x').sort(), [1, 2]);
    assert.equal(hub.leave('a', 'board:x', 'm2'), true);
    assert.equal(hub.leave('a', 'board:x', 'm2'), false);
    assert.deepEqual(hub.workersOf('a', 'board:x'), [1]);
  });

  it('forgets what a dead worker had', () => {
    const hub = new RealtimeHub({ maxConnections: 10, maxPerIp: 10 });
    hub.reserve(1, 'a', 'ip');
    hub.reserve(1, 'a', 'ip');
    hub.reserve(2, 'a', 'ip');
    hub.join(1, 'a', 'r1', { id: 'm1' }, 10);
    hub.join(2, 'a', 'r1', { id: 'm2' }, 10);
    hub.join(1, 'a', 'r2', { id: 'm3' }, 10);
    assert.deepEqual(hub.removeWorker(1), [
      { appName: 'a', channel: 'r1' },
      { appName: 'a', channel: 'r2' },
    ]);
    assert.equal(hub.connectionCount('a'), 1);
    assert.deepEqual(hub.members('a', 'r1'), [{ id: 'm2', info: undefined }]);
    assert.deepEqual(hub.members('a', 'r2'), []);
  });
});
