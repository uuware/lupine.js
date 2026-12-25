import test from 'node:test';
import assert from 'node:assert/strict';
import { canSeal, isSealed, openValue, openValues, sealValue, sealValues } from './sealed';

test('values the admin saves: encrypted with CRYPTO_KEY, an older key, no key', (t) => {
  const saved = { a: process.env.CRYPTO_KEY, b: process.env.DEV_CRYPTO_KEY, c: process.env.CRYPTO_KEY_OLD };
  t.after(() => {
    for (const [k, v] of [['CRYPTO_KEY', saved.a], ['DEV_CRYPTO_KEY', saved.b], ['CRYPTO_KEY_OLD', saved.c]] as const) v === undefined ? delete process.env[k] : (process.env[k] = v);
  });
  delete process.env.DEV_CRYPTO_KEY;
  delete process.env.CRYPTO_KEY_OLD;
  process.env.CRYPTO_KEY = 'one';
  for (const v of ['smtp-password', '', 5, null, false, { a: [1, '你'] }]) {
    const s = sealValue(v);
    assert.ok(isSealed(s) && !String(s).includes('smtp'));
    assert.deepEqual(openValue(s), v);
  }
  assert.equal(openValue('plain'), 'plain', 'as an older version kept it');
  const file: any = { ...sealValues({ 'API.key': 'secret', 'WEB.title': 'T' }), 'API.hand': 'written' };
  assert.deepEqual(openValues(file), { values: { 'API.key': 'secret', 'WEB.title': 'T', 'API.hand': 'written' }, unreadable: {}, plain: true });
  // another key: not read, not lost
  process.env.CRYPTO_KEY = 'two';
  const r = openValues(file);
  assert.deepEqual([r.values, Object.keys(r.unreadable)], [{ 'API.hand': 'written' }, ['API.key', 'WEB.title']]);
  const again: any = sealValues({ ...r.values, 'WEB.title': 'New' }, r.unreadable);
  assert.equal(again['API.key'], file['API.key']);
  assert.equal(openValue(again['WEB.title']), 'New');
  process.env.CRYPTO_KEY_OLD = 'zero, one';
  assert.equal(openValue(again['API.key']), 'secret');
  // without a key: as they are
  for (const k of ['CRYPTO_KEY', 'CRYPTO_KEY_OLD']) delete process.env[k];
  assert.equal(canSeal(), false);
  assert.equal(sealValue('x'), 'x');
});
