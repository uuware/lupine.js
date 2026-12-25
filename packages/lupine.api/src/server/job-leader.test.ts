import test from 'node:test';
import assert from 'node:assert/strict';
import { JobLeaderStore, JobLeaderWorker } from './job-leader';

test('one worker of the server runs the jobs', async () => {
  const s = new JobLeaderStore();
  const alive = new Set([1, 2, 3]);
  const ask = (id: number, now: number) => s.ask(id, (x) => alive.has(x), now);
  assert.deepEqual([ask(2, 0), ask(1, 1), ask(3, 2), ask(2, 30000)], [true, false, false, true]);
  // it ended: the next one that asks
  alive.delete(2);
  assert.deepEqual([ask(3, 40000), ask(1, 40001)], [true, false]);
  // it hangs (doesn't ask any more)
  assert.deepEqual([ask(1, 100000), ask(1, 40000 + 3 * 60000 + 1), ask(3, 230000)], [false, true, false]);
  // a process without a primary (tests, one process)
  assert.equal(await new JobLeaderWorker().isLeader(), true);
});
