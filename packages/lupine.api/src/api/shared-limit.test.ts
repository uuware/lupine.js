import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { LimitStore } from '../lib/utils/limit-store';
import { apiCache } from './api-cache';
import { fileState } from './lupine-state';
import { sharedLimit } from './shared-limit';

describe('LimitStore', () => {
  it('counts so many within the time, then again from 0; undo and amounts', () => {
    const s = new LimitStore();
    for (let i = 0; i < 3; i++) assert.equal(s.take('a', 3, 1000, 1, 100 + i), 0);
    assert.equal(s.take('a', 3, 1000, 1, 600), 500);
    s.give('a');
    assert.equal(s.take('a', 3, 1000, 1, 600), 0);
    assert.equal(s.take('a', 3, 1000, 1, 1100), 0, 'the time is over');
    assert.equal(s.take('bytes', 100, 1000, 60), 0);
    assert.ok(s.take('bytes', 100, 1000, 60) > 0);
    assert.equal(s.take('bytes', 100, 1000, 40), 0);
    assert.ok(s.take('never', 5, 1000, 6) > 0, 'more than all at once');
  });
  it('remembers a limited number of keys: those that are over go first', () => {
    const s = new LimitStore(3);
    s.take('short', 1, 10, 1, 0);
    s.take('a', 1, 100000, 1, 0);
    s.take('b', 1, 100000, 1, 0);
    s.take('c', 1, 100000, 1, 20000);
    assert.equal(s.size, 3);
    assert.ok(s.take('a', 1, 100000, 1, 20001) > 0);
  });
});

describe('sharedLimit and the states in files', () => {
  let dir = '';
  let prev: any;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lupine-limit-'));
    prev = apiCache.get(apiCache.KEYS.APP_DATA);
    apiCache.set(apiCache.KEYS.APP_DATA, { appName: 'shop', dataPath: dir });
  });
  afterEach(() => {
    apiCache.set(apiCache.KEYS.APP_DATA, prev);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('over, wait, once', async () => {
    assert.equal(await sharedLimit.over('sms', 2, 60), false);
    assert.equal(await sharedLimit.over('sms', 2, 60), false);
    assert.equal(await sharedLimit.over('sms', 2, 60), true);
    assert.equal(await sharedLimit.wait('sms', 2, 60), 60);
    sharedLimit.undo('sms');
    assert.equal(await sharedLimit.over('sms', 2, 60), false);
    const all = await Promise.all([1, 2, 3, 4].map(() => sharedLimit.once('code-1', 60)));
    assert.equal(all.filter(Boolean).length, 1);
  });

  it('a name with dots is kept, found and removed; files of before get their names of now', async () => {
    fs.mkdirSync(path.join(dir, '.lupine-state'));
    const old = 'job:run:nightly:2026-12-20T10:00:00.500Z';
    fs.writeFileSync(path.join(dir, '.lupine-state', encodeURIComponent(old)), '{"id":1}');
    const run = 'job:run:nightly:2026-12-21T10:00:00.123Z';
    await fileState.set(run, '{"id":2}');
    assert.deepEqual((await fileState.names('job:run:nightly:')).sort(), [old, run]);
    assert.equal(await fileState.get(old), '{"id":1}');
    await fileState.remove(old);
    assert.deepEqual(await fileState.names('job:run:nightly:'), [run]);
    await fileState.set('..', 'here');
    assert.equal(await fileState.get('..'), 'here');
    assert.deepEqual(fs.readdirSync(dir), ['.lupine-state']);
  });
});
