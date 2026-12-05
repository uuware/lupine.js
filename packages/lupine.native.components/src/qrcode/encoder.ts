// QR Code Model 2 (ISO/IEC 18004): versions 1 to 40, error correction L M Q H, numeric, alphanumeric and byte (UTF-8) mode,
// the mask with the lowest penalty. From lupine-native-components.

export type EcLevel = 'L' | 'M' | 'Q' | 'H';
export type QRMode = 'numeric' | 'alphanumeric' | 'byte';

export type QRMatrix = {
  version: number;
  /** modules per side (17 + 4 × version) */
  size: number;
  ecLevel: EcLevel;
  mask: number;
  mode: QRMode;
  /** row-major, 1 = dark */
  modules: Uint8Array;
  isDark: (x: number, y: number) => boolean;
};

export type QROptions = {
  ecLevel?: EcLevel;
  minVersion?: number;
  maxVersion?: number;
  /** 0–7; default: lowest penalty */
  mask?: number;
  /** default 'auto' */
  mode?: QRMode | 'auto';
  /** use a higher error correction level when it fits in the same version (default false) */
  boostEcLevel?: boolean;
};

const EC_ORDER: EcLevel[] = ['L', 'M', 'Q', 'H'];
/** format-information bits of each level */
const EC_FORMAT: Record<EcLevel, number> = { L: 1, M: 0, Q: 3, H: 2 };

// per error correction level, index = version (0 unused) — ISO/IEC 18004 table 9
const ECC_PER_BLOCK: Record<EcLevel, number[]> = {
  L: [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  M: [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  Q: [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  H: [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
};
const BLOCKS: Record<EcLevel, number[]> = {
  L: [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  M: [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  Q: [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  H: [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
};

export const ALPHANUMERIC_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
const MODE_BITS: Record<QRMode, number> = { numeric: 1, alphanumeric: 2, byte: 4 };
const COUNT_BITS: Record<QRMode, [number, number, number]> = { numeric: [10, 12, 14], alphanumeric: [9, 11, 13], byte: [8, 16, 16] };

/** bits of the character count field */
export const charCountBits = (mode: QRMode, version: number) => COUNT_BITS[mode][version <= 9 ? 0 : version <= 26 ? 1 : 2];

/* ------------------------------------------------------------------ geometry tables */

/** centre coordinates of the alignment patterns (both axes) */
export const alignmentPositions = (version: number): number[] => {
  if (version === 1) return [];
  const size = version * 4 + 17;
  const n = Math.floor(version / 7) + 2;
  const step = Math.floor((version * 8 + n * 3 + 5) / (n * 4 - 4)) * 2;
  const out = [6];
  for (let pos = size - 7; out.length < n; pos -= step) out.splice(1, 0, pos);
  return out;
};

/** modules available for data + error correction (incl. remainder bits) */
export const rawDataModules = (version: number) => {
  let r = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const n = Math.floor(version / 7) + 2;
    r -= (25 * n - 10) * n - 55;
    if (version >= 7) r -= 36;
  }
  return r;
};

/** error correction structure of a version + level */
export const blockLayout = (version: number, ecLevel: EcLevel) => {
  const blocks = BLOCKS[ecLevel][version];
  const eccPerBlock = ECC_PER_BLOCK[ecLevel][version];
  const total = Math.floor(rawDataModules(version) / 8);
  const shortLen = Math.floor(total / blocks); // data + ecc of a short block
  const longBlocks = total % blocks;
  const dataLens = Array.from({ length: blocks }, (_, i) => shortLen - eccPerBlock + (i >= blocks - longBlocks ? 1 : 0));
  return { blocks, eccPerBlock, totalCodewords: total, dataCodewords: total - blocks * eccPerBlock, dataLens };
};

export const dataCodewordCount = (version: number, ecLevel: EcLevel) => blockLayout(version, ecLevel).dataCodewords;

/** 15-bit format information (level + mask, BCH(15,5), XOR 0x5412) */
export const formatBits = (ecLevel: EcLevel, mask: number) => {
  const data = (EC_FORMAT[ecLevel] << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
};

/** 18-bit version information (versions ≥ 7, BCH(18,6)) */
export const versionBits = (version: number) => {
  let rem = version;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (version << 12) | rem;
};

/* ------------------------------------------------------------------ Reed–Solomon over GF(256), polynomial 0x11D */

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

export const gfMul = (a: number, b: number) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);
export const gfPow2 = (n: number) => EXP[((n % 255) + 255) % 255];

const divisorCache = new Map<number, number[]>();
/** generator polynomial (x − α^0)…(x − α^(d−1)) without its leading 1, highest power first */
const rsDivisor = (degree: number) => {
  let d = divisorCache.get(degree);
  if (d) return d;
  d = new Array(degree).fill(0);
  d[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      d[j] = gfMul(d[j], root);
      if (j + 1 < degree) d[j] ^= d[j + 1];
    }
    root = gfMul(root, 2);
  }
  divisorCache.set(degree, d);
  return d;
};

/** error correction codewords of one block */
export const rsRemainder = (data: ArrayLike<number>, degree: number): number[] => {
  const div = rsDivisor(degree);
  const r = new Array(degree).fill(0);
  for (let i = 0; i < data.length; i++) {
    const f = data[i] ^ r.shift()!;
    r.push(0);
    if (f) for (let j = 0; j < degree; j++) r[j] ^= gfMul(div[j], f);
  }
  return r;
};

/* ------------------------------------------------------------------ data encoding */

export const utf8Bytes = (s: string): number[] => {
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i);
    if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d < 0xe000) {
        c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
        i++;
      }
    } else if (c >= 0xd800 && c < 0xe000) c = 0xfffd; // lone surrogate
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
};

/** the most compact single mode for a text */
export const detectMode = (text: string): QRMode =>
  /^[0-9]*$/.test(text) ? 'numeric' : [...text].every((ch) => ALPHANUMERIC_CHARS.includes(ch)) ? 'alphanumeric' : 'byte';

class Bits {
  bits: number[] = [];
  put(value: number, len: number) {
    for (let i = len - 1; i >= 0; i--) this.bits.push((value >>> i) & 1);
  }
}

type Payload = { mode: QRMode; count: number; bits: number[] };

const payloadOf = (text: string | Uint8Array, mode: QRMode): Payload => {
  const b = new Bits();
  if (typeof text !== 'string' || mode === 'byte') {
    const bytes = typeof text === 'string' ? utf8Bytes(text) : Array.from(text);
    bytes.forEach((v) => b.put(v, 8));
    return { mode: 'byte', count: bytes.length, bits: b.bits };
  }
  if (mode === 'numeric') {
    if (!/^[0-9]*$/.test(text)) throw new RangeError('QR: not numeric');
    for (let i = 0; i < text.length; i += 3) {
      const g = text.slice(i, i + 3);
      b.put(parseInt(g, 10), g.length * 3 + 1);
    }
  } else {
    for (let i = 0; i < text.length; i += 2) {
      const a = ALPHANUMERIC_CHARS.indexOf(text[i]);
      if (a < 0) throw new RangeError('QR: not alphanumeric');
      if (i + 1 < text.length) {
        const c = ALPHANUMERIC_CHARS.indexOf(text[i + 1]);
        if (c < 0) throw new RangeError('QR: not alphanumeric');
        b.put(a * 45 + c, 11);
      } else b.put(a, 6);
    }
  }
  return { mode, count: text.length, bits: b.bits };
};

const bitsNeeded = (p: Payload, version: number) => 4 + charCountBits(p.mode, version) + p.bits.length;

/** data codewords (mode, count, payload, terminator, padding) for a version + level */
export const dataCodewords = (p: Payload, version: number, ecLevel: EcLevel): number[] => {
  const capacity = dataCodewordCount(version, ecLevel) * 8;
  const b = new Bits();
  b.put(MODE_BITS[p.mode], 4);
  b.put(p.count, charCountBits(p.mode, version));
  b.bits.push(...p.bits);
  if (b.bits.length > capacity) throw new RangeError('QR: data too long');
  b.put(0, Math.min(4, capacity - b.bits.length));
  b.put(0, (8 - (b.bits.length % 8)) % 8);
  for (let pad = 0xec; b.bits.length < capacity; pad ^= 0xec ^ 0x11) b.put(pad, 8);
  const out: number[] = [];
  for (let i = 0; i < b.bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | b.bits[i + j];
    out.push(v);
  }
  return out;
};

/** split into blocks, add error correction, interleave → the final codeword sequence */
export const interleave = (data: number[], version: number, ecLevel: EcLevel): number[] => {
  const L = blockLayout(version, ecLevel);
  const blocks: number[][] = [];
  const eccs: number[][] = [];
  let k = 0;
  for (const len of L.dataLens) {
    const d = data.slice(k, k + len);
    k += len;
    blocks.push(d);
    eccs.push(rsRemainder(d, L.eccPerBlock));
  }
  const out: number[] = [];
  const maxLen = Math.max(...L.dataLens);
  for (let i = 0; i < maxLen; i++) for (const d of blocks) if (i < d.length) out.push(d[i]);
  for (let i = 0; i < L.eccPerBlock; i++) for (const e of eccs) out.push(e[i]);
  return out;
};

/* ------------------------------------------------------------------ matrix */

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];
export const maskAt = (mask: number, x: number, y: number) => MASKS[mask](x, y);

class Grid {
  m: Uint8Array;
  fn: Uint8Array;
  constructor(public size: number) {
    this.m = new Uint8Array(size * size);
    this.fn = new Uint8Array(size * size);
  }
  get = (x: number, y: number) => this.m[y * this.size + x] === 1;
  setFn(x: number, y: number, dark: boolean) {
    this.m[y * this.size + x] = dark ? 1 : 0;
    this.fn[y * this.size + x] = 1;
  }
}

const drawFunctionPatterns = (g: Grid, version: number) => {
  const n = g.size;
  for (let i = 0; i < n; i++) {
    g.setFn(6, i, i % 2 === 0);
    g.setFn(i, 6, i % 2 === 0);
  }
  const finder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= n || y >= n) continue;
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        g.setFn(x, y, d !== 2 && d !== 4);
      }
  };
  finder(3, 3);
  finder(n - 4, 3);
  finder(3, n - 4);
  const al = alignmentPositions(version);
  const last = al.length - 1;
  for (let i = 0; i <= last; i++)
    for (let j = 0; j <= last; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) g.setFn(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  drawFormat(g, 'L', 0); // reserve the areas (overwritten after masking)
  if (version >= 7) {
    const bits = versionBits(version);
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1;
      const a = n - 11 + (i % 3);
      const b = Math.floor(i / 3);
      g.setFn(a, b, dark);
      g.setFn(b, a, dark);
    }
  }
};

const drawFormat = (g: Grid, ecLevel: EcLevel, mask: number) => {
  const bits = formatBits(ecLevel, mask);
  const bit = (i: number) => ((bits >>> i) & 1) === 1;
  const n = g.size;
  // first copy around the top-left finder
  for (let i = 0; i <= 5; i++) g.setFn(8, i, bit(i));
  g.setFn(8, 7, bit(6));
  g.setFn(8, 8, bit(7));
  g.setFn(7, 8, bit(8));
  for (let i = 9; i < 15; i++) g.setFn(14 - i, 8, bit(i));
  // second copy: bottom-left (column 8) + top-right (row 8)
  for (let i = 0; i < 8; i++) g.setFn(n - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) g.setFn(8, n - 15 + i, bit(i));
  g.setFn(8, n - 8, true); // the always-dark module
};

/** the zig-zag placement order of the data modules (shared with decoders) */
export const dataModuleOrder = (size: number, isFunction: (x: number, y: number) => boolean): [number, number][] => {
  const out: [number, number][] = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let v = 0; v < size; v++) {
      const y = upward ? size - 1 - v : v;
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        if (!isFunction(x, y)) out.push([x, y]);
      }
    }
  }
  return out;
};

const PN1 = 3;
const PN2 = 3;
const PN3 = 40;
const PN4 = 10;

/** penalty score of a finished matrix (ISO 18004 §7.8.3: runs, 2×2 blocks, finder-like patterns, dark balance) */
export const penaltyScore = (size: number, dark: (x: number, y: number) => boolean) => {
  let result = 0;
  const line = (get: (i: number) => boolean) => {
    let runColor = false;
    let run = 0;
    const hist = [0, 0, 0, 0, 0, 0, 0];
    const addHist = (len: number) => {
      if (hist[0] === 0) len += size; // light border before the first run
      hist.pop();
      hist.unshift(len);
    };
    const countFinder = () => {
      const c = hist[1];
      const core = c > 0 && hist[2] === c && hist[3] === c * 3 && hist[4] === c && hist[5] === c;
      return (core && hist[0] >= c * 4 && hist[6] >= c ? 1 : 0) + (core && hist[6] >= c * 4 && hist[0] >= c ? 1 : 0);
    };
    for (let i = 0; i < size; i++) {
      const v = get(i);
      if (v === runColor) {
        run++;
        if (run === 5) result += PN1;
        else if (run > 5) result++;
      } else {
        addHist(run);
        if (!runColor) result += countFinder() * PN3;
        runColor = v;
        run = 1;
      }
    }
    if (runColor) {
      addHist(run);
      run = 0;
    }
    addHist(run + size); // light border after the last run
    result += countFinder() * PN3;
  };
  for (let y = 0; y < size; y++) line((x) => dark(x, y));
  for (let x = 0; x < size; x++) line((y) => dark(x, y));
  let darkCount = 0;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const c = dark(x, y);
      if (c) darkCount++;
      if (x < size - 1 && y < size - 1 && c === dark(x + 1, y) && c === dark(x, y + 1) && c === dark(x + 1, y + 1)) result += PN2;
    }
  const total = size * size;
  const k = Math.ceil(Math.abs(darkCount * 20 - total * 10) / total) - 1;
  return result + k * PN4;
};

/** the smallest version (in range) that holds the payload at a level, or 0 */
const fitVersion = (p: Payload, ecLevel: EcLevel, min: number, max: number) => {
  for (let v = min; v <= max; v++) if (bitsNeeded(p, v) <= dataCodewordCount(v, ecLevel) * 8) return v;
  return 0;
};

/** encode text (or raw bytes) into a QR matrix */
export const encodeQR = (input: string | Uint8Array, o: QROptions = {}): QRMatrix => {
  let ecLevel: EcLevel = o.ecLevel || 'M';
  const min = Math.max(1, o.minVersion ?? 1);
  const max = Math.min(40, o.maxVersion ?? 40);
  if (min > max) throw new RangeError('QR: invalid version range');
  if (o.mask != null && (o.mask < 0 || o.mask > 7)) throw new RangeError('QR: mask must be 0–7');
  const mode: QRMode = typeof input !== 'string' ? 'byte' : !o.mode || o.mode === 'auto' ? detectMode(input) : o.mode;
  const p = payloadOf(input, mode);
  const version = fitVersion(p, ecLevel, min, max);
  if (!version) throw new RangeError('QR: data too long');
  if (o.boostEcLevel)
    for (const lv of EC_ORDER.slice(EC_ORDER.indexOf(ecLevel) + 1)) if (bitsNeeded(p, version) <= dataCodewordCount(version, lv) * 8) ecLevel = lv;

  const codewords = interleave(dataCodewords(p, version, ecLevel), version, ecLevel);
  const size = version * 4 + 17;
  const g = new Grid(size);
  drawFunctionPatterns(g, version);
  const order = dataModuleOrder(size, (x, y) => g.fn[y * size + x] === 1);
  order.forEach(([x, y], i) => {
    // remainder modules (past the last codeword) stay light
    const cw = i >> 3;
    g.m[y * size + x] = cw < codewords.length ? (codewords[cw] >>> (7 - (i & 7))) & 1 : 0;
  });

  const applyMask = (mask: number) => {
    for (const [x, y] of order) if (MASKS[mask](x, y)) g.m[y * size + x] ^= 1;
  };
  let mask = o.mask ?? -1;
  if (mask < 0) {
    let best = Infinity;
    for (let k = 0; k < 8; k++) {
      applyMask(k);
      drawFormat(g, ecLevel, k);
      const score = penaltyScore(size, g.get);
      if (score < best) {
        best = score;
        mask = k;
      }
      applyMask(k); // undo (XOR)
    }
  }
  applyMask(mask);
  drawFormat(g, ecLevel, mask);
  const modules = g.m;
  return { version, size, ecLevel, mask, mode: p.mode, modules, isDark: (x, y) => x >= 0 && y >= 0 && x < size && y < size && modules[y * size + x] === 1 };
};

/** one SVG path for the dark modules (horizontal runs), offset by a quiet zone of `margin` modules */
export const qrPath = (qr: Pick<QRMatrix, 'size' | 'isDark'>, margin = 0): string => {
  const parts: string[] = [];
  for (let y = 0; y < qr.size; y++) {
    let start = -1;
    for (let x = 0; x <= qr.size; x++) {
      const dark = x < qr.size && qr.isDark(x, y);
      if (dark && start < 0) start = x;
      else if (!dark && start >= 0) {
        parts.push(`M${start + margin} ${y + margin}h${x - start}v1h${start - x}z`);
        start = -1;
      }
    }
  }
  return parts.join('');
};
