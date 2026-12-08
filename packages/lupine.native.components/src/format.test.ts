import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { addTexts, setLang, setLanguages } from 'lupine.core';
import { formatFileSize, formatNumber, relativeParts, relativeRefresh, relativeTime } from './format';

const min = 60000;
const hour = 60 * min;
const day = 24 * hour;

describe('format', () => {
  it('numbers', () => {
    assert.equal(formatNumber(1234567.891), '1,234,567.891');
    assert.equal(formatNumber(-1234.5), '-1,234.5');
    assert.deepEqual([12345.678, -0.001, 1000, -2.5, 0.5].map((v) => formatNumber(v, { maxDecimals: 2 })), ['12,345.68', '0', '1,000', '-2.5', '0.5']);
    assert.equal(formatNumber(0.1 + 0.2), '0.3');
    assert.equal(formatNumber(1234.5, { decimals: 2 }), '1,234.50');
    assert.equal(formatNumber(1234.5, { decimals: 0, separator: ' ' }), '1 235');
    assert.equal(formatNumber(1234.5, { separator: '.', point: ',' }), '1.234,5');
    assert.equal(formatNumber(999, { compact: true }), '999');
    assert.equal(formatNumber(1234, { compact: true }), '1.2K');
    assert.equal(formatNumber(1000, { compact: true }), '1K');
    assert.equal(formatNumber(999999, { compact: true }), '1M');
    assert.equal(formatNumber(-2500000, { compact: true }), '-2.5M');
    assert.equal(formatNumber(7.2e9, { compact: true }), '7.2B');
    assert.equal(formatNumber(1.5e15, { compact: true }), '1,500T');
    assert.equal(formatNumber(-0.0001, { decimals: 0 }), '0');
    assert.equal(formatNumber(NaN), 'NaN');
  });

  it('file sizes', () => {
    assert.equal(formatFileSize(0), '0 B');
    assert.equal(formatFileSize(1000), '1000 B');
    assert.equal(formatFileSize(1536), '1.5 KB');
    assert.equal(formatFileSize(1.5 * 1024 * 1024), '1.5 MB');
    assert.equal(formatFileSize(1500000, { si: true }), '1.5 MB');
    assert.equal(formatFileSize(3 * 1024 ** 3, { decimals: 2 }), '3 GB');
    assert.equal(formatFileSize(-2048), '-2 KB');
  });

  it('parts of relative times', () => {
    assert.deepEqual(relativeParts(-30 * 1000), { value: 0, unit: 'second' });
    assert.deepEqual(relativeParts(-50 * 1000), { value: -1, unit: 'minute' });
    assert.deepEqual(relativeParts(-3 * min), { value: -3, unit: 'minute' });
    assert.deepEqual(relativeParts(50 * min), { value: 1, unit: 'hour' });
    assert.deepEqual(relativeParts(-23 * hour), { value: -1, unit: 'day' });
    assert.deepEqual(relativeParts(2 * day), { value: 2, unit: 'day' });
    assert.deepEqual(relativeParts(-10 * day), { value: -1, unit: 'week' });
    assert.deepEqual(relativeParts(-45 * day), { value: -1, unit: 'month' });
    assert.deepEqual(relativeParts(-800 * day), { value: -2, unit: 'year' });
    assert.equal(relativeRefresh(-5 * min), 10000);
    assert.equal(relativeRefresh(-5 * hour), 5 * min);
  });

  it('relative times in words', () => {
    setLanguages(['en', 'zh-Hans']);
    setLang('en');
    const now = Date.UTC(2026, 0, 10);
    const words = (ms: number) => relativeTime(now + ms, { now, words: true });
    assert.equal(words(-10 * 1000), 'just now');
    assert.equal(words(-1 * min), '1 minute ago');
    assert.equal(words(-3 * min), '3 minutes ago');
    assert.equal(words(2 * day), 'in 2 days');
    assert.equal(words(-365 * day), '1 year ago');
    assert.equal(relativeTime(new Date(now - 2 * hour), { now, words: true }), '2 hours ago');
    assert.equal(relativeTime('not a date'), '');
    addTexts('zh-Hans', { ln: { relAgo: '{t}前', relIn: '{t}后', relMinutes: '{n} 分钟', relMinute: '{n} 分钟' } });
    setLang('zh-Hans');
    assert.equal(words(-3 * min), '3 分钟前');
    // Intl where there is one (node)
    assert.equal(relativeTime(now - 3 * min, { now }), '3分钟前');
    setLang('en');
    assert.equal(relativeTime(now + 2 * day, { now }), 'in 2 days');
    assert.equal(relativeTime(now - day, { now }), 'yesterday');
  });
});
