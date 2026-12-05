import assert from 'node:assert';
import { describe, it } from 'node:test';
import { code128, code128Values } from './code128';
import {
  alignmentPositions,
  blockLayout,
  dataCodewordCount,
  encodeQR,
  formatBits,
  gfMul,
  gfPow2,
  interleave,
  qrPath,
  rsRemainder,
  versionBits,
  utf8Bytes,
  ALPHANUMERIC_CHARS,
  EcLevel,
  QRMatrix,
} from './encoder';

const expect = (a: any) => ({
  toBe: (b: any) => assert.strictEqual(a, b),
  toEqual: (b: any) => assert.deepEqual(a, b),
  toMatchObject: (b: any) => assert.deepEqual(Object.fromEntries(Object.keys(b).map((k) => [k, a[k]])), b),
  toThrow: (b?: any) => assert.throws(a, b),
  toBeGreaterThanOrEqual: (b: number) => assert.ok(a >= b),
});

/* ------------------------------------------------------------------ a small independent decoder (test only) */

const EC_FROM_BITS: Record<number, EcLevel> = { 1: 'L', 0: 'M', 3: 'Q', 2: 'H' };
const bin = (s: string) => parseInt(s, 2);

/** read format info copy 1, check its BCH code by brute force over the 32 valid words */
const readFormat = (q: QRMatrix) => {
  const d = (x: number, y: number) => (q.isDark(x, y) ? 1 : 0);
  let bits = 0;
  const pos: [number, number][] = [];
  for (let i = 0; i <= 5; i++) pos.push([8, i]);
  pos.push([8, 7], [8, 8], [7, 8]);
  for (let i = 9; i < 15; i++) pos.push([14 - i, 8]);
  pos.forEach(([x, y], i) => (bits |= d(x, y) << i));
  // second copy must be identical
  let bits2 = 0;
  for (let i = 0; i < 8; i++) bits2 |= d(q.size - 1 - i, 8) << i;
  for (let i = 8; i < 15; i++) bits2 |= d(8, q.size - 15 + i) << i;
  expect(bits2).toBe(bits);
  const raw = bits ^ 0x5412;
  const data = raw >>> 10;
  // valid BCH(15,5): the generator 0x537 divides the 15-bit word
  let rem = raw;
  for (let i = 14; i >= 10; i--) if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
  expect(rem).toBe(0);
  return { ecLevel: EC_FROM_BITS[data >>> 3], mask: data & 7 };
};

const MASK = [
  (x: number, y: number) => (x + y) % 2 === 0,
  (_x: number, y: number) => y % 2 === 0,
  (x: number) => x % 3 === 0,
  (x: number, y: number) => (x + y) % 3 === 0,
  (x: number, y: number) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x: number, y: number) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x: number, y: number) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x: number, y: number) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** function-module map built from the spec rules (finders + separators, timing, alignment, format, version) */
const functionMap = (version: number) => {
  const n = version * 4 + 17;
  const f = new Uint8Array(n * n);
  const mark = (x: number, y: number) => x >= 0 && y >= 0 && x < n && y < n && (f[y * n + x] = 1);
  for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) mark(x, y); // top-left finder + separator + format
  for (let y = 0; y < 9; y++) for (let x = n - 8; x < n; x++) mark(x, y);
  for (let y = n - 8; y < n; y++) for (let x = 0; x < 9; x++) mark(x, y);
  for (let i = 0; i < n; i++) (mark(6, i), mark(i, 6));
  const al = alignmentPositions(version);
  for (const ax of al)
    for (const ay of al) {
      if ((ax < 9 && ay < 9) || (ax < 9 && ay > n - 9) || (ax > n - 9 && ay < 9)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) mark(ax + dx, ay + dy);
    }
  if (version >= 7)
    for (let a = n - 11; a < n - 8; a++)
      for (let b = 0; b < 6; b++) {
        mark(a, b);
        mark(b, a);
      }
  return (x: number, y: number) => f[y * n + x] === 1;
};

/** codeword polynomial evaluated at α^i must be 0 for i < ecc (RS syndromes) */
const syndromesZero = (cw: number[], ecc: number) => {
  for (let i = 0; i < ecc; i++) {
    let s = 0;
    const a = gfPow2(i);
    for (const c of cw) s = gfMul(s, a) ^ c;
    if (s !== 0) return false;
  }
  return true;
};

const decode = (q: QRMatrix) => {
  const version = (q.size - 17) / 4;
  expect(Number.isInteger(version)).toBe(true);
  if (version >= 7) {
    let vb = 0;
    for (let i = 0; i < 18; i++) vb |= (q.isDark(q.size - 11 + (i % 3), Math.floor(i / 3)) ? 1 : 0) << i;
    expect(vb >>> 12).toBe(version);
  }
  const { ecLevel, mask } = readFormat(q);
  const isFn = functionMap(version);
  const bits: number[] = [];
  for (let right = q.size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < q.size; v++)
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? q.size - 1 - v : v;
        if (isFn(x, y)) continue;
        bits.push((q.isDark(x, y) ? 1 : 0) ^ (MASK[mask](x, y) ? 1 : 0));
      }
  }
  const L = blockLayout(version, ecLevel);
  const cws: number[] = [];
  for (let i = 0; i + 8 <= L.totalCodewords * 8; i += 8) cws.push(bin(bits.slice(i, i + 8).join('')));
  // de-interleave
  const blocks: number[][] = L.dataLens.map(() => []);
  let k = 0;
  const maxLen = Math.max(...L.dataLens);
  for (let i = 0; i < maxLen; i++) L.dataLens.forEach((len, b) => i < len && blocks[b].push(cws[k++]));
  for (let i = 0; i < L.eccPerBlock; i++) blocks.forEach((bl) => bl.push(cws[k++]));
  blocks.forEach((bl) => expect(syndromesZero(bl, L.eccPerBlock)).toBe(true));
  const data = blocks.flatMap((bl, b) => bl.slice(0, L.dataLens[b]));
  // parse the bit stream (single segment)
  const ds = data.map((c) => c.toString(2).padStart(8, '0')).join('');
  let p = 0;
  const take = (n: number) => bin(ds.slice(p, (p += n)) || '0');
  const mode = take(4);
  const cc = (m: number) => (m === 1 ? [10, 12, 14] : m === 2 ? [9, 11, 13] : [8, 16, 16])[version <= 9 ? 0 : version <= 26 ? 1 : 2];
  const count = take(cc(mode));
  let text = '';
  if (mode === 1) {
    for (let i = 0; i < count; i += 3) {
      const g = Math.min(3, count - i);
      text += String(take(g * 3 + 1)).padStart(g, '0');
    }
  } else if (mode === 2) {
    for (let i = 0; i < count; i += 2) {
      if (i + 1 < count) {
        const v = take(11);
        text += ALPHANUMERIC_CHARS[Math.floor(v / 45)] + ALPHANUMERIC_CHARS[v % 45];
      } else text += ALPHANUMERIC_CHARS[take(6)];
    }
  } else {
    expect(mode).toBe(4);
    const bytes: number[] = [];
    for (let i = 0; i < count; i++) bytes.push(take(8));
    text = new TextDecoder().decode(new Uint8Array(bytes));
  }
  return { version, ecLevel, mask, mode, text };
};

/* ------------------------------------------------------------------ tests */

it('format information bits (ISO 18004 table C.1)', () => {
  expect(formatBits('L', 0).toString(2).padStart(15, '0')).toBe('111011111000100');
  expect(formatBits('L', 1).toString(2).padStart(15, '0')).toBe('111001011110011');
  expect(formatBits('M', 0).toString(2).padStart(15, '0')).toBe('101010000010010');
  expect(formatBits('Q', 0).toString(2).padStart(15, '0')).toBe('011010101011111');
  expect(formatBits('H', 0).toString(2).padStart(15, '0')).toBe('001011010001001');
  expect(formatBits('H', 7).toString(2).padStart(15, '0')).toBe('000100000111011');
});

it('version information bits (ISO 18004 table D.1)', () => {
  expect(versionBits(7).toString(2).padStart(18, '0')).toBe('000111110010010100');
  expect(versionBits(8).toString(2).padStart(18, '0')).toBe('001000010110111100');
  expect(versionBits(40).toString(2).padStart(18, '0')).toBe('101000110001101001');
});

it('alignment pattern positions (ISO 18004 annex E)', () => {
  expect(alignmentPositions(1)).toEqual([]);
  expect(alignmentPositions(2)).toEqual([6, 18]);
  expect(alignmentPositions(7)).toEqual([6, 22, 38]);
  expect(alignmentPositions(25)).toEqual([6, 32, 58, 84, 110]);
  expect(alignmentPositions(32)).toEqual([6, 34, 60, 86, 112, 138]);
  expect(alignmentPositions(40)).toEqual([6, 30, 58, 86, 114, 142, 170]);
});

it('capacity tables: data codewords per version/level', () => {
  expect([dataCodewordCount(1, 'L'), dataCodewordCount(1, 'M'), dataCodewordCount(1, 'Q'), dataCodewordCount(1, 'H')]).toEqual([19, 16, 13, 9]);
  expect(dataCodewordCount(10, 'M')).toBe(216);
  expect(dataCodewordCount(40, 'L')).toBe(2956);
  expect(dataCodewordCount(40, 'H')).toBe(1276);
  expect(blockLayout(5, 'Q').dataLens).toEqual([15, 15, 16, 16]);
});

it('"01234567" 1-M codewords (ISO 18004 annex I)', () => {
  const qr = encodeQR('01234567', { ecLevel: 'M' });
  expect(qr.version).toBe(1);
  expect(qr.mode).toBe('numeric');
  const full = interleave(encodeData('01234567', 1, 'M'), 1, 'M');
  expect(full.slice(0, 16)).toEqual([16, 32, 12, 86, 97, 128, 236, 17, 236, 17, 236, 17, 236, 17, 236, 17]);
  expect(full.slice(16)).toEqual([165, 36, 212, 193, 237, 54, 199, 135, 44, 85]);
});

it('"HELLO WORLD" 1-Q codewords (thonky.com tutorial)', () => {
  const qr = encodeQR('HELLO WORLD', { ecLevel: 'Q' });
  expect(qr.version).toBe(1);
  expect(qr.mode).toBe('alphanumeric');
  const d = encodeData('HELLO WORLD', 1, 'Q');
  expect(d).toEqual([32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236]);
  expect(rsRemainder(d, 13)).toEqual([168, 72, 22, 82, 217, 54, 156, 0, 46, 15, 180, 122, 16]);
});

/** data codewords through the public encoder path (mode auto) */
function encodeData(text: string, version: number, ec: EcLevel) {
  const qr = encodeQR(text, { ecLevel: ec, minVersion: version, maxVersion: version, mask: 0 });
  const dec = decode(qr);
  expect(dec.text).toBe(text);
  // re-read the raw data codewords of the matrix (single block at version 1)
  const L = blockLayout(version, ec);
  const isFn = functionMap(version);
  const bits: number[] = [];
  for (let right = qr.size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < qr.size; v++)
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? qr.size - 1 - v : v;
        if (!isFn(x, y)) bits.push((qr.isDark(x, y) ? 1 : 0) ^ (MASK[0](x, y) ? 1 : 0));
      }
  }
  const out: number[] = [];
  for (let i = 0; i < L.dataCodewords * 8; i += 8) out.push(bin(bits.slice(i, i + 8).join('')));
  return out;
}

it('round trip: every level, many versions, all three modes, forced masks', () => {
  const versions = new Set<number>();
  const cases: [string, EcLevel][] = [];
  const levels: EcLevel[] = ['L', 'M', 'Q', 'H'];
  const samples = ['', '7', 'HELLO WORLD', '0123456789012345678901234567890', 'https://example.com/path?q=1&r=two', '中文 / 日本語 / 한국어 😀', 'A'.repeat(300), '9'.repeat(2000), 'x'.repeat(1200)];
  for (const s of samples) for (const lv of levels) cases.push([s, lv]);
  for (const [s, lv] of cases) {
    let qr: QRMatrix;
    try {
      qr = encodeQR(s, { ecLevel: lv });
    } catch {
      continue; // too long for this level
    }
    versions.add(qr.version);
    expect(qr.size).toBe(qr.version * 4 + 17);
    expect(qr.modules.length).toBe(qr.size * qr.size);
    const d = decode(qr);
    expect(d).toMatchObject({ text: s, ecLevel: lv, mask: qr.mask, version: qr.version });
  }
  expect(versions.size).toBeGreaterThanOrEqual(8);
  expect(Math.max(...versions)).toBeGreaterThanOrEqual(20);
  for (let m = 0; m < 8; m++) expect(decode(encodeQR('mask test', { mask: m })).mask).toBe(m);
});

it('module counts, finder patterns, version 40 limit, errors', () => {
  const v40 = encodeQR('a'.repeat(2953), { ecLevel: 'L' });
  expect(v40.version).toBe(40);
  expect(v40.size).toBe(177);
  expect(() => encodeQR('a'.repeat(2954), { ecLevel: 'L' })).toThrow(/too long/);
  expect(() => encodeQR('abc', { maxVersion: 1, minVersion: 2 })).toThrow();
  // finder: 7x7 ring + centre at the three corners
  const q = encodeQR('finder');
  const finder = (ox: number, oy: number) => {
    for (let y = 0; y < 7; y++)
      for (let x = 0; x < 7; x++) {
        const d = Math.max(Math.abs(x - 3), Math.abs(y - 3));
        expect(q.isDark(ox + x, oy + y)).toBe(d !== 2);
      }
  };
  finder(0, 0);
  finder(q.size - 7, 0);
  finder(0, q.size - 7);
  expect(q.isDark(8, q.size - 8)).toBe(true); // dark module
  // byte mode uses UTF-8
  expect(utf8Bytes('é😀')).toEqual([0xc3, 0xa9, 0xf0, 0x9f, 0x98, 0x80]);
  expect(encodeQR('é').mode).toBe('byte');
  expect(encodeQR(new Uint8Array([1, 2, 3])).mode).toBe('byte');
  expect(encodeQR('x', { ecLevel: 'L', boostEcLevel: true }).ecLevel).toBe('H');
});

it('qrPath: one sub-path per dark run, offset by the margin', () => {
  const tiny = { size: 3, isDark: (x: number, y: number) => (y === 0 ? x < 2 : y === 2 && x !== 1) };
  expect(qrPath(tiny, 0)).toBe('M0 0h2v1h-2zM0 2h1v1h-1zM2 2h1v1h-1z');
  expect(qrPath(tiny, 4).startsWith('M4 4h2')).toBe(true);
  const q = encodeQR('path');
  let dark = 0;
  for (let i = 0; i < q.modules.length; i++) dark += q.modules[i];
  const area = [...qrPath(q).matchAll(/h(\d+)v1/g)].reduce((s, m) => s + Number(m[1]), 0);
  expect(area).toBe(dark);
});

describe('code 128', () => {
  it('values and check sum', () => {
    // the known example PJJ123C has 54 with start A (103), so 55 with start B
    assert.deepEqual(code128Values('PJJ123C'), [104, 48, 42, 42, 17, 18, 19, 35, 55, 106]);
    assert.deepEqual(code128Values('1234'), [105, 12, 34, (105 + 12 + 68) % 103, 106]);
    assert.deepEqual(code128Values('AB12345').slice(0, 6), [104, 33, 34, 99, 12, 34]);
    assert.throws(() => code128Values('é'));
    assert.throws(() => code128Values(''));
  });
  it('bars', () => {
    const bars = code128('A');
    assert.equal(bars.reduce((a, b) => a + b, 0), 11 * 3 + 13);
    assert.equal(bars.length % 2, 1);
  });
});
