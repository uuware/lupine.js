import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { clampCrop, cropRect, fitCrop, moveFrame, resizeFrame, strokesToPath, zoomCrop } from './draw-pad';
import { starsAt } from './controls';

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

describe('cropper frame', () => {
  const bounds = { x: 0, y: 0, w: 300, h: 200 };
  const f = { x: 50, y: 50, w: 100, h: 100 };
  it('a corner: the opposite one stays; the aspect is kept, the side that moved more leads', () => {
    assert.deepEqual(resizeFrame(f, 'br', -40, -10, bounds, 1), { x: 50, y: 50, w: 60, h: 60 });
    assert.deepEqual(resizeFrame(f, 'tl', -20, -5, bounds, 1), { x: 30, y: 30, w: 120, h: 120 });
  });
  it('free: each side by itself; never smaller than min, never out of bounds', () => {
    assert.deepEqual(resizeFrame(f, 'br', 30, -20, bounds), { x: 50, y: 50, w: 130, h: 80 });
    assert.deepEqual(resizeFrame(f, 'br', -200, -200, bounds), { x: 50, y: 50, w: 48, h: 48 });
    assert.deepEqual(resizeFrame(f, 'br', 500, 500, bounds), { x: 50, y: 50, w: 250, h: 150 });
    // the aspect at the bounds: as big as both sides allow
    assert.deepEqual(resizeFrame(f, 'br', 500, 0, bounds, 1), { x: 50, y: 50, w: 150, h: 150 });
  });
  it('moved as far as it stays inside', () => {
    assert.deepEqual(moveFrame(f, 30, -80, bounds), { x: 80, y: 0, w: 100, h: 100 });
    assert.deepEqual(moveFrame(f, 500, 500, bounds), { x: 200, y: 100, w: 100, h: 100 });
  });
});

describe('stars', () => {
  it('the rating under a finger: whole stars or halves, within min and max', () => {
    // 30 wide, 3 apart
    assert.equal(starsAt(10, 30, 3, 5), 1);
    assert.equal(starsAt(40, 30, 3, 5), 2);
    assert.equal(starsAt(40, 30, 3, 5, true), 1.5);
    assert.equal(starsAt(60, 30, 3, 5, true), 2);
    assert.equal(starsAt(500, 30, 3, 5), 5);
    assert.equal(starsAt(-20, 30, 3, 5, true, 0.5), 0.5);
  });
});
