import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { clampRange, outsideDays, pickRange, presetRanges, rangeDay, sameRange } from './date-range';

const d = (m: number, day: number) => new Date(2026, m, day);
const day = (x: Date | null) => (x ? `${x.getMonth() + 1}/${x.getDate()}` : null);
const show = (r: { start: Date | null; end: Date | null }) => [day(r.start), day(r.end)];

describe('date range', () => {
  it('the first tap is the start, the second the end, the third starts again', () => {
    let r = pickRange(null, new Date(2026, 2, 10, 15, 30));
    assert.deepEqual(show(r), ['3/10', null]);
    assert.equal(r.start!.getHours(), 0);
    r = pickRange(r, d(2, 14));
    assert.deepEqual(show(r), ['3/10', '3/14']);
    r = pickRange(r, d(2, 20));
    assert.deepEqual(show(r), ['3/20', null]);
  });
  it('an earlier second day: they change places; the same day twice is one day', () => {
    assert.deepEqual(show(pickRange({ start: d(2, 10), end: null }, d(1, 27))), ['2/27', '3/10']);
    assert.deepEqual(show(pickRange({ start: d(2, 10), end: null }, d(2, 10))), ['3/10', '3/10']);
  });
  it('what a day is in a range', () => {
    const r = { start: d(2, 10), end: d(2, 14) };
    assert.equal(rangeDay(r, d(2, 10)), 'start');
    assert.equal(rangeDay(r, new Date(2026, 2, 12, 23)), 'between');
    assert.equal(rangeDay(r, d(2, 14)), 'end');
    assert.equal(rangeDay(r, d(2, 15)), 'none');
    assert.equal(rangeDay({ start: d(2, 10), end: null }, d(2, 10)), 'single');
    assert.equal(rangeDay({ start: d(2, 10), end: null }, d(2, 11)), 'none');
    assert.equal(rangeDay({ start: d(2, 10), end: d(2, 10) }, d(2, 10)), 'single');
    assert.equal(rangeDay(null, d(2, 10)), 'none');
  });
  it('presets', () => {
    const now = new Date(2026, 2, 5, 18, 0);
    assert.deepEqual(show(presetRanges.today(now)), ['3/5', '3/5']);
    assert.deepEqual(show(presetRanges.yesterday(now)), ['3/4', '3/4']);
    assert.deepEqual(show(presetRanges.last7Days(now)), ['2/27', '3/5']);
    assert.deepEqual(show(presetRanges.last30Days(now)), ['2/4', '3/5']);
    assert.deepEqual(show(presetRanges.thisMonth(now)), ['3/1', '3/31']);
    assert.deepEqual(show(presetRanges.lastMonth(now)), ['2/1', '2/28']);
    assert.deepEqual(show(presetRanges.lastMonth(new Date(2026, 0, 15))), ['12/1', '12/31']);
  });
  it('min and max; the same range', () => {
    assert.deepEqual(show(clampRange({ start: d(1, 1), end: d(2, 31) }, d(1, 10), new Date(2026, 2, 5, 12))), ['2/10', '3/5']);
    assert.ok(sameRange({ start: d(2, 1), end: new Date(2026, 2, 3, 9) }, { start: d(2, 1), end: d(2, 3) }));
    assert.ok(!sameRange({ start: d(2, 1), end: null }, { start: d(2, 1), end: d(2, 3) }));
  });
  it('min and max count by day, not by the time of day', () => {
    const min = new Date(2026, 2, 5, 18, 0);
    const max = new Date(2026, 2, 10, 9, 0);
    assert.equal(outsideDays(d(2, 5), min, max), false); // midnight of the day of min
    assert.equal(outsideDays(new Date(2026, 2, 10, 23, 30), min, max), false); // later on the day of max
    assert.equal(outsideDays(d(2, 10), min, max), false);
    assert.equal(outsideDays(new Date(2026, 2, 4, 23, 59), min, max), true);
    assert.equal(outsideDays(d(2, 11), min, max), true);
    assert.equal(outsideDays(d(2, 11)), false);
    assert.deepEqual(show(clampRange({ start: new Date(2026, 2, 10, 20), end: new Date(2026, 2, 12, 8) }, min, max)), ['3/10', '3/10']);
    assert.equal(clampRange({ start: d(2, 1), end: d(2, 3) }, min, max).start.getHours(), 0);
  });
});
