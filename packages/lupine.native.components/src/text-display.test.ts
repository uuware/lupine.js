import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatCountdown, formatTimePieces, splitMatches, splitTime } from './text-display';

const h = 3600000;
describe('countdown', () => {
  it('splits a time', () => {
    assert.deepEqual(splitTime(2 * 86400000 + 3 * h + 4 * 60000 + 5 * 1000 + 678), { total: 2 * 86400000 + 3 * h + 4 * 60000 + 5678, days: 2, hours: 3, minutes: 4, seconds: 5, ms: 678 });
    assert.equal(splitTime(-5).total, 0);
  });
  it('formats', () => {
    assert.equal(formatCountdown('HH:mm:ss', 3723000), '01:02:03');
    assert.equal(formatCountdown('mm:ss', 2 * h + 5000), '120:05');
    assert.equal(formatCountdown('HH:mm:ss', 2 * 86400000 + h), '49:00:00');
    assert.equal(formatCountdown('D [days] HH:mm:ss', 2 * 86400000 + h + 1000), '2 days 01:00:01');
    assert.equal(formatCountdown('ss.SSS', 65432), '65.432');
    assert.equal(formatCountdown('mm:ss.SS', 65432), '01:05.43');
    assert.equal(formatCountdown('s.S', 1999), '1.9');
    assert.equal(formatCountdown('H [h] m [min]', 2 * h + 60000), '2 h 1 min');
    assert.equal(formatCountdown('[Done in] ss', 0), 'Done in 00');
  });
  it('pieces for blocks', () => {
    assert.deepEqual(formatTimePieces('D [days] HH:mm', 86400000 + 2 * h + 3 * 60000), [
      { text: '1', unit: true },
      { text: ' days ', unit: false },
      { text: '02', unit: true },
      { text: ':', unit: false },
      { text: '03', unit: true },
    ]);
  });
});

describe('highlight', () => {
  const marked = (text: string, words: string | string[], cs?: boolean) => splitMatches(text, words, cs).map((x) => (x.match ? `[${x.text}]` : x.text)).join('');
  it('marks the words, case-insensitive', () => {
    assert.equal(marked('Signals make signals fast', 'signal'), '[Signal]s make [signal]s fast');
    assert.equal(marked('Signals make signals fast', 'signal', true), 'Signals make [signal]s fast');
    assert.equal(marked('a category of cats', ['cat', 'category']), 'a [category] of [cat]s');
  });
  it('words that are not regular expressions; nothing to mark', () => {
    assert.equal(marked('costs $5.00 (or more)', ['$5.00', '(or']), 'costs [$5.00] [(or] more)');
    assert.equal(marked('a.b', '.'), 'a[.]b');
    assert.deepEqual(splitMatches('text', []), [{ text: 'text', match: false }]);
    assert.deepEqual(splitMatches('text', ''), [{ text: 'text', match: false }]);
    assert.deepEqual(splitMatches('', 'x'), []);
    assert.equal(marked('漢字とかな', 'とか'), '漢字[とか]な');
  });
});
