import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { clampCrop, cropRect, fitCrop, strokesToPath, zoomCrop } from './draw-pad';

describe('signature', () => {
  it('strokes as SVG path data', () => {
    assert.equal(strokesToPath([]), '');
    assert.equal(strokesToPath([[5, 6]]), 'M5 6l0 0');
    assert.equal(strokesToPath([[0, 0, 10, 0]]), 'M0 0L10 0');
    assert.equal(strokesToPath([[0, 0, 10, 0, 10, 10]]), 'M0 0Q10 0 10 5L10 10');
    assert.equal(strokesToPath([[1.234, 2, 3, 4], [7, 8]]), 'M1.2 2L3 4M7 8l0 0');
  });
});

describe('cropper', () => {
  it('fits: the picture covers the frame, in the middle', () => {
    assert.deepEqual(fitCrop(400, 200, 100, 100), { scale: 0.5, x: -50, y: 0 });
    assert.deepEqual(cropRect(fitCrop(400, 200, 100, 100), 100, 100), { x: 100, y: 0, width: 200, height: 200 });
  });
  it('it can be moved and zoomed only so far', () => {
    const s = fitCrop(400, 200, 100, 100);
    assert.deepEqual(clampCrop({ ...s, x: 20 }, 400, 200, 100, 100), { scale: 0.5, x: 0, y: 0 });
    assert.deepEqual(clampCrop({ ...s, x: -500 }, 400, 200, 100, 100), { scale: 0.5, x: -100, y: 0 });
    assert.equal(clampCrop({ ...s, scale: 0.1 }, 400, 200, 100, 100).scale, 0.5);
    assert.equal(clampCrop({ ...s, scale: 10 }, 400, 200, 100, 100, 4).scale, 2);
  });
  it('zooms around a point, which stays', () => {
    const s = zoomCrop({ scale: 0.5, x: -50, y: 0 }, 2, 50, 50);
    assert.deepEqual(s, { scale: 1, x: -150, y: -50 });
    // the middle of the frame shows the same pixel of the picture
    assert.equal((50 - s.x) / s.scale, (50 - -50) / 0.5);
    assert.deepEqual(cropRect(s, 100, 100), { x: 150, y: 50, width: 100, height: 100 });
  });
});
