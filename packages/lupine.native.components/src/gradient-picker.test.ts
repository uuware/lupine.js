import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { gradientCss, parseGradient } from './gradient-picker';

describe('gradients', () => {
  it('reads a linear-gradient', () => {
    assert.deepEqual(parseGradient('linear-gradient(76deg, #f2f2f2 0%, rgba(255, 171, 87, 0.5) 77%, #fff5f5 100%);'), {
      angle: 76,
      stops: [{ color: '#f2f2f2', at: 0 }, { color: 'rgba(255, 171, 87, 0.5)', at: 77 }, { color: '#fff5f5', at: 100 }],
    });
  });
  it('places colours without a place evenly, takes sides and theme colours', () => {
    const g = parseGradient('linear-gradient(to right, red, var(--primary-bg-color), #00f)');
    assert.equal(g?.angle, 90);
    assert.deepEqual(g?.stops.map((s) => [s.color, s.at]), [['red', 0], ['var(--primary-bg-color)', 50], ['#00f', 100]]);
    assert.equal(parseGradient('linear-gradient(#000, #fff)')?.angle, 180);
  });
  it('a colour alone is two stops of it; anything else is null', () => {
    assert.deepEqual(parseGradient('#ff0000')?.stops, [{ color: '#ff0000', at: 0 }, { color: '#ff0000', at: 100 }]);
    assert.equal(parseGradient('url(x.png)'), null);
    assert.equal(parseGradient(''), null);
  });
  it('writes the stops in order, with colours resolved', () => {
    const g = { angle: 135.4, stops: [{ color: '#fff', at: 100 }, { color: 'var(--x)', at: 0 }] };
    assert.equal(gradientCss(g), 'linear-gradient(135deg, var(--x) 0%, #fff 100%)');
    assert.equal(gradientCss(g, (c) => (c === 'var(--x)' ? '#000' : c)), 'linear-gradient(135deg, #000 0%, #fff 100%)');
  });
});
