import test from 'node:test';
import assert from 'node:assert';
import { CryptoUtils } from './crypto';

test('CryptoUtils', async (t) => {
  await t.test('encrypts and decrypts text with the same key', () => {
    const key = 'test-secret-key';
    const text = 'hello 中文 🚀';

    const encrypted = CryptoUtils.encrypt(text, key);

    assert.notStrictEqual(encrypted, text);
    assert.strictEqual(CryptoUtils.decrypt(encrypted, key), text);
  });

  await t.test('uses a random nonce so the same plaintext encrypts differently', () => {
    const key = 'test-secret-key';
    const text = 'same plaintext';

    const encrypted1 = CryptoUtils.encrypt(text, key);
    const encrypted2 = CryptoUtils.encrypt(text, key);

    assert.notStrictEqual(encrypted1, encrypted2);
    assert.strictEqual(CryptoUtils.decrypt(encrypted1, key), text);
    assert.strictEqual(CryptoUtils.decrypt(encrypted2, key), text);
  });

  await t.test('rejects ciphertext modified after encryption', () => {
    const key = 'test-secret-key';
    const encrypted = CryptoUtils.encrypt('protected text', key);
    const buf = Buffer.from(encrypted, 'base64');

    buf[CryptoUtils.ALGORITHM_NONCE_SIZE] ^= 1;

    assert.throws(
      () => CryptoUtils.decrypt(buf.toString('base64'), key),
      /Invalid encrypted data signature\./
    );
  });

  await t.test('rejects MAC modified after encryption', () => {
    const key = 'test-secret-key';
    const encrypted = CryptoUtils.encrypt('protected text', key);
    const buf = Buffer.from(encrypted, 'base64');

    buf[buf.length - 1] ^= 1;

    assert.throws(
      () => CryptoUtils.decrypt(buf.toString('base64'), key),
      /Invalid encrypted data signature\./
    );
  });

  await t.test('rejects a wrong decryption key', () => {
    const encrypted = CryptoUtils.encrypt('protected text', 'right-key');

    assert.throws(
      () => CryptoUtils.decrypt(encrypted, 'wrong-key'),
      /Invalid encrypted data signature\./
    );
  });

  await t.test('rejects data that is too short', () => {
    assert.throws(
      () => CryptoUtils.decrypt(Buffer.from('short').toString('base64'), 'key'),
      /Invalid encrypted data\./
    );
  });

  await t.test('hash and sha256 return expected hex digests', () => {
    assert.strictEqual(CryptoUtils.hash('abc'), '900150983cd24fb0d6963f7d28e17f72');
    assert.strictEqual(
      CryptoUtils.sha256('abc'),
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
  });

  await t.test('randomString returns hex with double requested byte length', () => {
    const value = CryptoUtils.randomString(16);

    assert.match(value, /^[0-9a-f]+$/);
    assert.strictEqual(value.length, 32);
  });

  await t.test('randomNumberString returns requested digit length for normal lengths', () => {
    const value = CryptoUtils.randomNumberString(6);

    assert.match(value, /^\d{6}$/);
  });

  await t.test('randomCharNumberString starts with a letter', () => {
    const value = CryptoUtils.randomCharNumberString(12);

    assert.match(value, /^[A-Za-z][A-Za-z0-9]{11}$/);
  });

  await t.test('uuid returns a valid UUID string', () => {
    assert.match(
      CryptoUtils.uuid(),
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    );
  });

  await t.test('timingSafeEqual compares strings in constant-length manner', () => {
    assert.strictEqual(CryptoUtils.timingSafeEqual('secret123', 'secret123'), true);
    assert.strictEqual(CryptoUtils.timingSafeEqual('secret123', 'secret124'), false);
    assert.strictEqual(CryptoUtils.timingSafeEqual('short', 'much-longer-string'), false);
  });

  await t.test('hashPasswordLayered and verifyPasswordLayered/verifyPasswordLayeredKey protect intermediate key', () => {
    const stored = CryptoUtils.hashPasswordLayered('my-strong-password');
    assert.match(stored, /^scrypt2\$[0-9a-f]{32}\$[0-9a-f]{64}$/);

    const ok = CryptoUtils.verifyPasswordLayered('my-strong-password', stored);
    assert.strictEqual(ok.valid, true);
    assert.ok(ok.keyHex && /^[0-9a-f]{64}$/.test(ok.keyHex));
    assert.notStrictEqual(ok.keyHex, stored.split('$')[2]);

    assert.strictEqual(CryptoUtils.verifyPasswordLayeredKey(ok.keyHex!, stored), true);
    assert.strictEqual(CryptoUtils.verifyPasswordLayeredKey(stored.split('$')[2], stored), false);
    assert.strictEqual(CryptoUtils.verifyPasswordLayered('wrong-password', stored).valid, false);
    assert.strictEqual(CryptoUtils.verifyPasswordLayered('my-strong-password', 'scrypt$legacy$hash').valid, false);
  });

  await t.test('an old sha256(sha256(password)) hash is refused', () => {
    const single = CryptoUtils.sha256('old-password');
    const stored = CryptoUtils.sha256(single);
    assert.strictEqual(CryptoUtils.verifyPasswordLayered('old-password', stored).valid, false);
    assert.strictEqual(CryptoUtils.verifyPasswordLayeredKey(single, stored), false);
  });
  await t.test('async scrypt: the same hashes as the sync functions, without blocking the event loop', async () => {
    const layered = await CryptoUtils.hashPasswordLayeredAsync('pw-1');
    assert.match(layered, /^scrypt2\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
    const sync = CryptoUtils.verifyPasswordLayered('pw-1', layered);
    const async1 = await CryptoUtils.verifyPasswordLayeredAsync('pw-1', layered);
    assert.strictEqual(async1.valid, true);
    assert.strictEqual(async1.keyHex, sync.keyHex);
    assert.strictEqual((await CryptoUtils.verifyPasswordLayeredAsync('pw-1', CryptoUtils.hashPasswordLayered('pw-1'))).valid, true);
    assert.strictEqual((await CryptoUtils.verifyPasswordLayeredAsync('pw-2', layered)).valid, false);
    assert.strictEqual(CryptoUtils.verifyPasswordLayeredKey(async1.keyHex!, layered), true);

    const plain = await CryptoUtils.hashPasswordAsync('pw-1');
    assert.strictEqual(CryptoUtils.verifyPassword('pw-1', plain), true);
    assert.strictEqual(await CryptoUtils.verifyPasswordAsync('pw-1', CryptoUtils.hashPassword('pw-1')), true);
    assert.strictEqual(await CryptoUtils.verifyPasswordAsync('pw-2', plain), false);

    // bad stored values and inputs: false, never an exception
    for (const stored of ['', 'scrypt2$zz$' + '0'.repeat(64), 'scrypt2$00$' + '0'.repeat(64), 'scrypt$x', undefined as any, 5 as any]) {
      assert.strictEqual((await CryptoUtils.verifyPasswordLayeredAsync('pw', stored)).valid, false);
      assert.strictEqual(await CryptoUtils.verifyPasswordAsync('pw', stored), false);
    }
    assert.strictEqual((await CryptoUtils.verifyPasswordLayeredAsync(123 as any, layered)).valid, false);
    assert.strictEqual(await CryptoUtils.verifyPasswordAsync({} as any, plain), false);

    // timers run while 8 hashes are worked out in the thread pool
    let ticks = 0;
    const timer = setInterval(() => ticks++, 1);
    await Promise.all(Array.from({ length: 8 }, () => CryptoUtils.verifyPasswordLayeredAsync('pw-1', layered)));
    clearInterval(timer);
    assert.ok(ticks > 3, 'ticks ' + ticks);
  });
});