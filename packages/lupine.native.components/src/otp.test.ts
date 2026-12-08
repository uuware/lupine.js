import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanCode } from './otp';

describe('otp', () => {
  it('digits: the rest is dropped, at most length', () => {
    assert.equal(cleanCode('123 456', 6), '123456');
    assert.equal(cleanCode('G-123456', 6), '123456');
    assert.equal(cleanCode('1234567', 6), '123456');
    assert.equal(cleanCode('12a', 6), '12');
  });
  it('letters and digits: upper case unless keepCase', () => {
    assert.equal(cleanCode('ab-12 c', 5, 'text'), 'AB12C');
    assert.equal(cleanCode('ab-12 c', 4, 'text', true), 'ab12');
  });
});
