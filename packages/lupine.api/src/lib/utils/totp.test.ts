import test from 'node:test';
import assert from 'node:assert';
import { base32Decode, base32Encode, checkTwoStep, newBackupCodes, newTotpSecret, otpauthUrl, totpCode, totpCounter, TwoStep, useBackupCode, verifyTotp } from './totp';
import { secondStep, sealTwoStep, openTwoStep, TwoStepStore } from '../../admin-api/admin-two-step';

test('totp: the codes of RFC 6238 (SHA-1), base32, a step before and after, no second use', () => {
  // the secret of the RFC: "12345678901234567890"
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  assert.strictEqual(secret, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  assert.strictEqual(base32Decode(secret.toLowerCase().replace(/(.{4})/g, '$1 '))!.toString(), '12345678901234567890');
  assert.strictEqual(base32Decode('not base32!'), null);
  // (the RFC's 8 digits: 94287082, 07081804, 89005924, 69279037: their last 6)
  assert.strictEqual(totpCode(secret, totpCounter(59 * 1000)), '287082');
  assert.strictEqual(totpCode(secret, totpCounter(1111111109 * 1000)), '081804');
  assert.strictEqual(totpCode(secret, totpCounter(1234567890 * 1000)), '005924');
  assert.strictEqual(totpCode(secret, totpCounter(2000000000 * 1000)), '279037');

  const now = 1700000000000;
  const step = totpCounter(now);
  assert.strictEqual(verifyTotp(secret, totpCode(secret, step), { now }), step);
  assert.strictEqual(verifyTotp(secret, totpCode(secret, step - 1), { now }), step - 1, 'the clock of the phone a little behind');
  assert.strictEqual(verifyTotp(secret, totpCode(secret, step + 1), { now }), step + 1);
  assert.strictEqual(verifyTotp(secret, totpCode(secret, step - 3), { now }), null, 'too old');
  assert.strictEqual(verifyTotp(secret, totpCode(secret, step), { now, last: step }), null, 'used already');
  assert.strictEqual(verifyTotp(secret, '12345', { now }), null);
  assert.strictEqual(verifyTotp(secret, 'abcdef', { now }), null);

  const s2 = newTotpSecret();
  assert.match(s2, /^[A-Z2-7]{32}$/);
  assert.notStrictEqual(s2, newTotpSecret());
  assert.strictEqual(otpauthUrl('example.com', 'ann@example.com', s2), `otpauth://totp/example.com:ann%40example.com?secret=${s2}&issuer=example.com&algorithm=SHA1&digits=6&period=30`);
});

test('backup codes: each once; the state after a code', () => {
  const { codes, hashes } = newBackupCodes();
  assert.strictEqual(codes.length, 10);
  assert.match(codes[0], /^[a-z2-7]{4}-[a-z2-7]{4}$/);
  assert.ok(!hashes.some((h) => codes.includes(h)), 'only hashes are kept');
  const left = useBackupCode(hashes, codes[3].toUpperCase().replace('-', ' '));
  assert.strictEqual(left!.length, 9);
  assert.strictEqual(useBackupCode(left!, codes[3]), null, 'used');
  assert.strictEqual(useBackupCode(hashes, 'aaaa-aaaa'), null);

  const secret = newTotpSecret();
  const now = Date.now();
  const t: TwoStep = { secret, backups: hashes, at: '' };
  const a = checkTwoStep(t, totpCode(secret, totpCounter(now)), now)!;
  assert.strictEqual(a.last, totpCounter(now));
  assert.strictEqual(checkTwoStep(a, totpCode(secret, totpCounter(now)), now), null, 'the same code again');
  const b = checkTwoStep(a, codes[0], now)!;
  assert.strictEqual(b.backups.length, 9);
});

test('secondStep: asked for, wrong, right; kept sealed', async () => {
  const kept = new Map<string, string>();
  const store: TwoStepStore = {
    get: async (u) => openTwoStep(kept.get(u)),
    set: async (u, t) => void (t ? kept.set(u, sealTwoStep(t)) : kept.delete(u)),
  };
  assert.strictEqual(await secondStep(store, 'm1', undefined), null, 'off: on it goes');
  const secret = newTotpSecret();
  const { codes, hashes } = newBackupCodes();
  process.env['DEV_CRYPTO_KEY'] = process.env['DEV_CRYPTO_KEY'] || 'a-key-for-the-test-only';
  await store.set('m1', { secret, backups: hashes, at: new Date().toISOString() });
  assert.ok(kept.get('m1')!.startsWith('enc:'), 'encrypted');
  assert.ok(!kept.get('m1')!.includes(secret));
  assert.strictEqual((await secondStep(store, 'm1', ''))?.code, 'two_step');
  assert.strictEqual((await secondStep(store, 'm1', '000000'))?.code === 'wrong_code' || totpCode(secret, totpCounter()) === '000000', true);
  const code = totpCode(secret, totpCounter());
  assert.strictEqual(await secondStep(store, 'm1', code), null);
  assert.strictEqual((await secondStep(store, 'm1', code))?.code, 'wrong_code', 'no second use');
  assert.strictEqual(await secondStep(store, 'm1', codes[9]), null);
  assert.strictEqual((await store.get('m1'))!.backups.length, 9);
});
