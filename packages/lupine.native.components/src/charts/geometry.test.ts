import assert from 'node:assert';
import { describe, it } from 'node:test';
import { bands, decimalsFor, extent, formatCompact, chartNumber, formatPercent, funnelStages, labelEvery, line, niceNum, niceTicks, pieAngles, placeTooltip, polar, rings, scale, segments, stack, thin, toPolar } from './geometry';

const record = () => {
  const calls: string[] = [];
  const add = (c: string) => (...v: number[]) => void calls.push(c + v.map((x) => Math.round(x * 100) / 100).join(','));
  return { calls, pen: { moveTo: add('M'), lineTo: add('L'), bezierCurveTo: add('C') } };
};

describe('ticks', () => {
  it('nice numbers', () => {
    assert.deepEqual([0.03, 1, 1.2, 2.2, 3, 7, 12].map(niceNum).map((v) => Number(v.toPrecision(6))), [0.05, 1, 2, 2.5, 5, 10, 20]);
    assert.equal(niceNum(0), 1);
  });
  it('ticks', () => {
    assert.deepEqual(niceTicks(0, 97).ticks, [0, 20, 40, 60, 80, 100]);
    assert.deepEqual(niceTicks(-3, 8).ticks, [-5, -2.5, 0, 2.5, 5, 7.5, 10]);
    assert.deepEqual(niceTicks(0, 0.3, 3).ticks, [0, 0.1, 0.2, 0.3]);
    assert.deepEqual(niceTicks(0, 0).ticks, [0, 0.2, 0.4, 0.6, 0.8, 1]);
    const one = niceTicks(100, 100);
    assert.ok(one.min < 100 && one.max > 100 && one.min >= 0);
    assert.ok(niceTicks(-100, -100).max <= 0);
    assert.deepEqual(niceTicks(10, 0).ticks, niceTicks(0, 10).ticks);
    assert.ok(niceTicks(NaN, 3).ticks.length > 1);
  });
  it('extent', () => {
    assert.deepEqual(extent([3, null, 8, undefined, NaN]), [3, 8]);
    assert.deepEqual(extent([3, 8], { zero: true }), [0, 8]);
    assert.deepEqual(extent([]), [0, 0]);
    assert.deepEqual(extent([3, 8], { min: -1, max: 20 }), [-1, 20]);
  });
  it('scales', () => {
    assert.equal(scale(0, 10, 100, 0)(5), 50);
    assert.equal(scale(5, 5, 10, 20)(5), 10);
    const b = bands(4, 10, 400, 0.5);
    assert.deepEqual([b.step, b.band, b.start(0), b.center(1), b.at(0), b.at(215), b.at(9999)], [100, 50, 35, 160, 0, 2, 3]);
    assert.equal(bands(1, 0, 400, 0.3, 40).band, 40);
    assert.equal(labelEvery(50, 30), 1);
    assert.equal(labelEvery(10, 32), 4);
  });
});

describe('stack', () => {
  it('up and down', () => {
    const s = stack([[1, -2, null], [3, -1, 4], [-5, 2, 1]], 3);
    assert.deepEqual(s.low, [[0, -2, 0], [1, -3, 0], [-5, 0, 4]]);
    assert.deepEqual(s.high, [[1, 0, 0], [4, -2, 4], [0, 2, 5]]);
    assert.deepEqual([s.min, s.max], [-5, 5]);
    assert.equal(stack([[0.1], [0.2]], 1).max, 0.3);
  });
});

describe('lines', () => {
  const p = (x: number, y: number) => ({ x, y });
  it('gaps', () => assert.deepEqual(segments([null, p(1, 1), p(2, 2), null, p(3, 3)]), [[p(1, 1), p(2, 2)], [p(3, 3)]]));
  it('straight', () => {
    const r = record();
    line(r.pen, [p(0, 0), p(5, 5), p(10, 0)]);
    assert.deepEqual(r.calls, ['M0,0', 'L5,5', 'L10,0']);
  });
  it('curved stays inside of the values', () => {
    const r = record();
    line(r.pen, [p(0, 0), p(10, 10), p(20, 10), p(30, 0)], true);
    assert.equal(r.calls.length, 4);
    for (const c of r.calls.slice(1)) {
      const ys = c.slice(1).split(',').map(Number).filter((_, i) => i % 2);
      assert.ok(ys.every((y) => y >= 0 && y <= 10), c);
    }
    // flat between equal values
    assert.equal(r.calls[2], 'C13.33,10,16.67,10,20,10');
  });
  it('many points', () => {
    const many = Array.from({ length: 10000 }, (_, i) => (i === 5000 ? null : p(i, i === 777 ? 99 : Math.sin(i))));
    const some = thin(many, 100);
    assert.ok(some.length <= 201 && some.some((q) => q?.y === 99) && some.filter((q) => !q).length === 1);
    assert.ok(some.every((q, i) => !q || !some[i - 1] || q.x > some[i - 1]!.x));
    assert.equal(thin(many.slice(0, 50), 100).length, 50);
  });
});

describe('circles', () => {
  it('polar', () => {
    const q = polar(10, 10, 5, 90);
    assert.ok(Math.abs(q.x - 15) < 1e-9 && Math.abs(q.y - 10) < 1e-9);
    const back = toPolar(10, 10, polar(10, 10, 5, 250));
    assert.ok(Math.abs(back.angle - 250) < 1e-9 && Math.abs(back.r - 5) < 1e-9);
  });
  it('pie', () => {
    const a = pieAngles([1, 0, 3, -2, null]);
    assert.deepEqual(a.map((x) => [x.index, x.start, x.end]), [[0, 0, 90], [2, 90, 360]]);
    assert.deepEqual(pieAngles([0, 0]), []);
  });
});

describe('texts', () => {
  it('numbers', () => {
    assert.deepEqual([12345.678, -0.001, 1000, -2.5].map((v) => chartNumber(v)), ['12,345.68', '0', '1,000', '-2.5']);
    assert.deepEqual([1500, 15000, 2e6, 2.5e6, 0.25].map((v) => formatCompact(v, v / 5)), ['1,500', '15k', '2M', '2.5M', '0.25']);
    assert.equal(formatPercent(0.123), '12.3%');
    assert.deepEqual([0.25, 5, 0.1].map(decimalsFor), [2, 0, 1]);
  });
  it('tooltip', () => {
    const b = { x: 0, y: 0, w: 200, h: 100 };
    assert.deepEqual(placeTooltip({ x: 50, y: 50 }, 60, 40, b), { x: 60, y: 30 });
    assert.deepEqual(placeTooltip({ x: 180, y: 5 }, 60, 40, b), { x: 110, y: 0 });
  });
});

describe('funnel and rings', () => {
  it('stages', () => {
    const s = funnelStages([1000, 500, null, 250], { width: 200, height: 106, gap: 2, minWidth: 10 });
    assert.deepEqual(s.map((x) => x.top), [200, 100, 10, 50]);
    assert.deepEqual(s.map((x) => x.bottom), [100, 10, 10, 50]);
    assert.deepEqual(s.map((x) => x.y), [0, 27, 54, 81]);
    assert.equal(s[0].h, 25);
    assert.deepEqual(s.map((x) => x.ofFirst), [1, 0.5, 0, 0.25]);
    assert.deepEqual(s.map((x) => x.ofPrevious), [1, 0.5, 0, 0]);
    assert.deepEqual(funnelStages([4, 2], { width: 100, height: 10, narrow: false }).map((x) => x.bottom), [100, 50]);
    assert.deepEqual(funnelStages([], { width: 100, height: 10 }), []);
  });
  it('rings', () => {
    assert.deepEqual(rings(2, 100, 20, 0.5), [{ r: 80, width: 20, step: 40 }, { r: 40, width: 20, step: 40 }]);
  });
});
