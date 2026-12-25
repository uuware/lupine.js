import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { appStorage } from './app-shared-storage';

test('config.json: the values are encrypted in the file, plain ones are taken over', async (t) => {
  const before = process.env.CRYPTO_KEY;
  t.after(() => void (before === undefined ? delete process.env.CRYPTO_KEY : (process.env.CRYPTO_KEY = before)));
  process.env.CRYPTO_KEY = 'key-of-the-server';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'config-'));
  const file = path.join(dir, 'config.json');
  const text = () => fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, JSON.stringify({ 'API.smtp': 'top-secret', 'WEB.pageLimit': 15 }));
  await appStorage.load('sealed', dir);
  await appStorage.save('sealed');
  assert.deepEqual(Object.keys(JSON.parse(text())), ['API.smtp', 'WEB.pageLimit']);
  assert.doesNotMatch(text(), /top-secret|15/);
  await appStorage.load('sealed', dir);
  assert.equal(await appStorage.getApi('sealed', 'smtp'), 'top-secret');
  appStorage.setApi('sealed', 'smtp', 'changed');
  await appStorage.save('sealed');
  assert.doesNotMatch(text(), /changed/);

  // another key: not read, but not lost when something else is saved
  process.env.CRYPTO_KEY = 'another';
  await appStorage.load('sealed', dir);
  assert.equal(await appStorage.getApi('sealed', 'smtp'), '');
  appStorage.setWeb('sealed', 'title', 'T');
  await appStorage.save('sealed');
  process.env.CRYPTO_KEY = 'another';
  process.env.CRYPTO_KEY_OLD = 'key-of-the-server';
  await appStorage.load('sealed', dir);
  assert.deepEqual([await appStorage.getApi('sealed', 'smtp'), await appStorage.getWeb('sealed', 'title')], ['changed', 'T']);
  delete process.env.CRYPTO_KEY_OLD;
  fs.rmSync(dir, { recursive: true, force: true });
});
