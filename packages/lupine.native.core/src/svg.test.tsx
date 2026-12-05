import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePath, svgToPath } from './svg';

describe('svg', () => {
  it('lines, relative and repeated commands', () => {
    assert.equal(normalizePath('M6 6l12 12M18 6 6 18'), 'M6 6L18 18M18 6L6 18');
    assert.equal(normalizePath('m4 6.5h16v-2H4z'), 'M4 6.5L20 6.5L20 4.5L4 4.5Z');
    assert.equal(normalizePath('M15 4.5 7.5 12l7.5 7.5'), 'M15 4.5L7.5 12L15 19.5');
    assert.equal(normalizePath('M1 1zl2 2'), 'M1 1ZL3 3');
  });
  it('numbers without separators, and compact arc flags', () => {
    assert.equal(normalizePath('M.5.5L-1-.5'), 'M0.5 0.5L-1 -0.5');
    const a = normalizePath('M4 12a8 8 0 1 1 16 0');
    assert.equal(normalizePath('M4 12a8 8 0 1116 0'), a);
    assert.match(a, /^M4 12C.* 20 12$/);
    assert.equal(normalizePath('M0 0a.5.5,0,0,1-.5-.5.5.5 0 011-1'), normalizePath('M0 0a0.5 0.5 0 0 1 -0.5 -0.5a0.5 0.5 0 0 1 1 -1'));
  });
  it('a quarter arc is one curve with the known control distance', () => {
    assert.equal(normalizePath('M10 0A10 10 0 0 1 0 10'), 'M10 0C10 5.523 5.523 10 0 10');
  });
  it('smooth and quadratic curves', () => {
    assert.equal(normalizePath('M0 0C1 1 2 1 3 0s2-1 3 0'), 'M0 0C1 1 2 1 3 0C4 -1 5 -1 6 0');
    assert.equal(normalizePath('M0 0Q3 3 6 0'), 'M0 0C2 2 4 2 6 0');
  });
  it('shapes', () => {
    assert.equal(svgToPath('<svg><line x1="1" y1="2" x2="3" y2="4"/><polyline points="1,1 2,2 3,1"/></svg>'), 'M1 2L3 4M1 1L2 2L3 1');
    assert.match(svgToPath('<circle cx="12" cy="12" r="3"/>'), /^M9 12(C[^CZ]+){4}Z$/);
    assert.match(svgToPath('<rect x="4" y="4" width="6.5" height="6.5" rx="1"/>'), /^M5 4L9.5 4C.*Z$/);
  });
});
