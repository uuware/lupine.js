import test from 'node:test';
import assert from 'node:assert';
import { RateLimit } from './limits';

test('so many a minute from one address; those that stay away are forgotten', () => {
  const l = new RateLimit(10);
  const t = 1_800_000_000_000 - (1_800_000_000_000 % 60000);
  const allowed = (key: string, at: number, times: number) => Array.from({ length: times }, () => l.over(key, at)).filter((x) => !x).length;
  assert.strictEqual(allowed('a', t + 1000, 25), 10);
  assert.strictEqual(allowed('b', t + 1000, 3), 3);
  // not all of them again as soon as a new minute starts: those of the minute before still count in part
  assert.strictEqual(allowed('a', t + 61000, 25), 1);
  assert.strictEqual(allowed('a', t + 90000, 25), 4);
  assert.strictEqual(allowed('a', t + 180000, 25), 10);
  assert.strictEqual(l.size, 1);
  // nobody for a long time: everything is dropped
  assert.strictEqual(allowed('c', t + 3600000, 1), 1);
  assert.strictEqual(l.size, 1);
});

test('many addresses: a limit of what is remembered, and quick', () => {
  const l = new RateLimit(5);
  const t = 1_800_000_000_000;
  const start = Date.now();
  for (let i = 0; i < 200_000; i++) l.over(`ip${i}`, t);
  assert.strictEqual(l.size, 50000);
  assert.ok(Date.now() - start < 2000);
  // those that are remembered are still held to it
  for (let i = 0; i < 4; i++) assert.strictEqual(l.over('ip1', t), false);
  assert.strictEqual(l.over('ip1', t), true);
});
