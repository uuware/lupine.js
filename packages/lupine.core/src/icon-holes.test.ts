import { test } from 'node:test';
import assert from 'node:assert/strict';
import { iconNegative, orientHoles } from './icon-holes';

const circle = 'M3 12C3 7.029 7.029 3 12 3C16.971 3 21 7.029 21 12C21 16.971 16.971 21 12 21C7.029 21 3 16.971 3 12Z';
const square = 'M10 9L14 9C14.552 9 15 9.448 15 10L15 14C15 14.552 14.552 15 14 15L10 15C9.448 15 9 14.552 9 14L9 10C9 9.448 9.448 9 10 9Z';

/** the signed area of each subpath (the polygon of the points it is drawn through, curves by their ends) */
const areas = (d: string) =>
  d
    .split('M')
    .filter(Boolean)
    .map((s) => {
      const n = (s.match(/-?[\d.]+/g) ?? []).map(Number);
      const pts: number[][] = [];
      for (const part of ('M' + s).match(/[MLC][^MLCZ]*/g) ?? []) {
        const v = (part.match(/-?[\d.]+/g) ?? []).map(Number);
        pts.push(v.slice(-2));
      }
      let a = 0;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]);
      return n.length ? a / 2 : 0;
    });

/** the segments it is drawn with, whatever their direction: the same drawing */
const segments = (d: string) => {
  const out: string[] = [];
  for (const s of d.split('M').filter(Boolean)) {
    let at = '';
    for (const part of ('M' + s).match(/[MLCZ][^MLCZ]*/g) ?? []) {
      const v = (part.match(/-?[\d.]+/g) ?? []).map(Number);
      if (part[0] === 'M') at = v.join(' ');
      else if (part[0] === 'Z') continue;
      else {
        const end = v.slice(-2).join(' ');
        const mid = part[0] === 'C' ? [v.slice(0, 2).join(' '), v.slice(2, 4).join(' ')] : [];
        const fwd = [at, ...mid, end].join('|');
        const rev = [end, ...[...mid].reverse(), at].join('|');
        if (at !== end) out.push(fwd < rev ? fwd : rev);
        at = end;
      }
    }
  }
  return out.sort();
};

test('orientHoles: a shape inside another goes the other way (a hole when filled)', () => {
  const d = orientHoles(circle + square);
  const [outer, inner] = areas(d);
  assert.ok(outer * inner < 0, d);
  assert.deepEqual(segments(d), segments(circle + square));
  // the inner one keeps its start
  assert.ok(d.includes('ZM10 9'), d);
});

test('orientHoles: already right, lines, single shapes: unchanged', () => {
  const play = circle + 'M10 8L10 16L16 12Z';
  assert.equal(orientHoles(play), play);
  assert.equal(orientHoles('M6 6L18 18M18 6L6 18'), 'M6 6L18 18M18 6L6 18');
  assert.equal(orientHoles(circle), circle);
  // a line inside a circle has no area, an open one (an arrow) is no hole: nothing to do
  assert.equal(orientHoles(circle + 'M12 8L12 16'), circle + 'M12 8L12 16');
  const arrow = circle + 'M8 13L12 9L16 13';
  assert.equal(orientHoles(arrow), arrow);
});

test('orientHoles: once is enough', () => {
  const once = orientHoles(circle + square);
  assert.equal(orientHoles(once), once);
});

test('orientHoles: a ring inside a hole is filled again', () => {
  const small = 'M11 12C11 11.448 11.448 11 12 11C12.552 11 13 11.448 13 12C13 12.552 12.552 13 12 13C11.448 13 11 12.552 11 12Z';
  const [a, b, c] = areas(orientHoles(circle + square + small));
  assert.ok(a * b < 0 && a * c > 0);
});

test('iconNegative: the outline is the body, the lines inside are cut', () => {
  const n = iconNegative(circle + 'M12 8L12 16M8 12L16 12');
  assert.equal(n.body, circle);
  assert.equal(n.edge, circle);
  assert.equal(n.cut, 'M12 8L12 16M8 12L16 12');
});

test('iconNegative: a line going out of the outline is drawn, a shape inside is cut', () => {
  const lens = 'M4 10.5C4 6.91 6.91 4 10.5 4C14.09 4 17 6.91 17 10.5C17 14.09 14.09 17 10.5 17C6.91 17 4 14.09 4 10.5Z';
  const n = iconNegative(lens + 'M15.25 15.25L20 20');
  assert.deepEqual(n, { body: lens, edge: lens + 'M15.25 15.25L20 20', cut: '' });
  assert.equal(iconNegative(circle + square).cut, square);
});

test('iconNegative: no outline, in a circle', () => {
  const n = iconNegative('M12 5L12 19M5 12L19 12');
  assert.match(n.body, /^M12 1C/);
  assert.equal(n.edge, '');
  assert.equal(n.cut, 'M12 5L12 19M5 12L19 12');
});
