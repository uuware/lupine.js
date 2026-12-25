// Packs (.lcp): the pages of a site in an app, named entries in one file. Plain JavaScript, so that node (bin/lupine-cms.mjs
// app-pack) and the app use the same. The format (lupine.native.core cpp/lupine/pack.h reads it on the device):
//
//   'LCP1'  u8 n  name (n bytes, UTF-8)                          as they are
//   u32 size of the index, the index, the entries              XOR the stream of seedOf('lupine.pack:' + name)
//   index: u32 count, then each: u16 n, its name, u32 at (from the start of the file), u32 size (deflated),
//          u32 length, u32 crc32 (of the bytes as they were)
//
//   'LCP2'  u8 n  name  12 bytes (a nonce, new for each file)    as they are
//   the rest as in LCP1                                         XOR ChaCha20 (RFC 8439) of the key
//                                                              SHA-256('lupine.pack:' + name + '\n' + key) and the nonce
//
// Little endian; the entries are raw deflate. Both streams go by the place in the file (LCP1: each 4 bytes from their
// number; LCP2: each 64 bytes, block number place / 64), so an entry is read alone. LCP1 only makes the file not plain to
// whoever opens it (the code is open: its stream is that of the name), for a site without a key (CMS_PACK_KEY empty:
// not encrypted). LCP2 is made with a key of the site (CMS_PACK_KEY): without it the file can't be read; the app has the
// key too (it reads the file), so it keeps the pages from whoever doesn't take the key out of the app. With a key only
// LCP2 is made, taken by the site and read by the app.

const MAGIC = [0x4c, 0x43, 0x50, 0x31]; // LCP1
const MAGIC2 = [0x4c, 0x43, 0x50, 0x32]; // LCP2
const NONCE = 12;

/** FNV-1a of a text (its UTF-8): the start of a stream */
export const seedOf = (text) => {
  let h = 0x811c9dc5;
  for (const b of utf8(text)) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return h >>> 0;
};

/** the 4 bytes of the stream at block n (murmur3's finalizer of seed + n·golden) */
const block = (seed, n) => {
  let x = (seed + Math.imul(n, 0x9e3779b9)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
};

/** bytes XOR the stream of seed, from the place at (a byte of the whole file); the same call reads them back */
export const xorStream = (bytes, seed, at = 0) => {
  const out = new Uint8Array(bytes.length);
  let n = -1;
  let word = 0;
  for (let i = 0; i < bytes.length; i++) {
    const pos = at + i;
    const b = Math.floor(pos / 4);
    if (b !== n) {
      n = b;
      word = block(seed, b >>> 0);
    }
    out[i] = bytes[i] ^ ((word >>> ((pos & 3) * 8)) & 0xff);
  }
  return out;
};

export const utf8 = (text) => {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text);
  const out = [];
  for (const ch of text) {
    const c = ch.codePointAt(0);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return new Uint8Array(out);
};

export const fromUtf8 = (bytes) => {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(bytes);
  let s = '';
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i++];
    let c = b;
    if (b >= 0xf0) c = ((b & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
    else if (b >= 0xe0) c = ((b & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
    else if (b >= 0xc0) c = ((b & 31) << 6) | (bytes[i++] & 63);
    s += String.fromCodePoint(c);
  }
  return s;
};

let crcTable;
/** CRC-32 (that of zip and zlib) */
export const crc32 = (bytes) => {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

// ---- SHA-256 (FIPS 180-4) and ChaCha20 (RFC 8439), for LCP2: plain JavaScript (the app bundles this file too)
const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be,
  0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa,
  0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85,
  0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3,
  0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f,
  0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
/** SHA-256 of bytes: 32 bytes */
export const sha256 = (data) => {
  const len = data.length;
  const padded = new Uint8Array(((len + 9 + 63) >> 6) << 6);
  padded.set(data);
  padded[len] = 0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(padded.length - 8, Math.floor(len / 0x20000000), false);
  dv.setUint32(padded.length - 4, (len * 8) >>> 0, false);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, k] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (k + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K256[i] + w[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      k = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    [a, b, c, d, e, f, g, k].forEach((v, i) => (h[i] = (h[i] + v) >>> 0));
  }
  const out = new Uint8Array(32);
  const ov = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) ov.setUint32(i * 4, h[i], false);
  return out;
};

const words = (bytes) => {
  const w = new Uint32Array(bytes.length >> 2);
  for (let i = 0; i < w.length; i++) w[i] = (bytes[i * 4] | (bytes[i * 4 + 1] << 8) | (bytes[i * 4 + 2] << 16) | (bytes[i * 4 + 3] << 24)) >>> 0;
  return w;
};
/** the 64 bytes of ChaCha20 at block counter (key: 8 words, nonce: 3 words) */
const chachaBlock = (key, counter, nonce, out) => {
  const s = new Uint32Array(16);
  s[0] = 0x61707865;
  s[1] = 0x3320646e;
  s[2] = 0x79622d32;
  s[3] = 0x6b206574;
  s.set(key, 4);
  s[12] = counter >>> 0;
  s.set(nonce, 13);
  const x = s.slice();
  const qr = (a, b, c, d) => {
    x[a] += x[b];
    x[d] ^= x[a];
    x[d] = (x[d] << 16) | (x[d] >>> 16);
    x[c] += x[d];
    x[b] ^= x[c];
    x[b] = (x[b] << 12) | (x[b] >>> 20);
    x[a] += x[b];
    x[d] ^= x[a];
    x[d] = (x[d] << 8) | (x[d] >>> 24);
    x[c] += x[d];
    x[b] ^= x[c];
    x[b] = (x[b] << 7) | (x[b] >>> 25);
  };
  for (let i = 0; i < 10; i++) {
    qr(0, 4, 8, 12);
    qr(1, 5, 9, 13);
    qr(2, 6, 10, 14);
    qr(3, 7, 11, 15);
    qr(0, 5, 10, 15);
    qr(1, 6, 11, 12);
    qr(2, 7, 8, 13);
    qr(3, 4, 9, 14);
  }
  for (let i = 0; i < 16; i++) {
    const v = (x[i] + s[i]) >>> 0;
    out[i * 4] = v & 255;
    out[i * 4 + 1] = (v >>> 8) & 255;
    out[i * 4 + 2] = (v >>> 16) & 255;
    out[i * 4 + 3] = v >>> 24;
  }
};
/**
 * bytes XOR ChaCha20 of key (32 bytes) and nonce (12 bytes) from the place at (a byte of the whole file: block at / 64);
 * the same call reads them back
 */
export const chacha20 = (bytes, key, nonce, at = 0) => {
  const k = words(key);
  const n = words(nonce);
  const block = new Uint8Array(64);
  const out = new Uint8Array(bytes.length);
  let have = -1;
  for (let i = 0; i < bytes.length; i++) {
    const pos = at + i;
    const b = Math.floor(pos / 64);
    if (b !== have) {
      chachaBlock(k, b, n, block);
      have = b;
    }
    out[i] = bytes[i] ^ block[pos & 63];
  }
  return out;
};
/** the key of ChaCha20 of a pack: SHA-256 of its name and the key of the site */
const packKey = (name, key) => sha256(utf8('lupine.pack:' + name + '\n' + key));

const packSeed = (name) => seedOf('lupine.pack:' + name);
/** how the bytes after the header are read and written: XOR the stream of the pack (LCP1: of its name; LCP2: its key) */
const streamOf = (name, key, nonce) => {
  if (!nonce) {
    const seed = packSeed(name);
    return (bytes, at) => xorStream(bytes, seed, at);
  }
  const k = packKey(name, key);
  return (bytes, at) => chacha20(bytes, k, nonce, at);
};


/**
 * A pack of entries (texts or bytes) by its name (the app's: different apps, different bytes). deflate: raw deflate
 * (node: zlib.deflateRawSync). key: of the site (CMS_PACK_KEY): an LCP2 that only that key reads; none: an LCP1. nonce:
 * 12 bytes (tests; default random).
 */
export const makePack = (name, entries, deflate, o = {}) => {
  const key = o.key || '';
  const nameBytes = utf8(name);
  if (!nameBytes.length || nameBytes.length > 255) throw new Error('the name of a pack: 1 to 255 bytes');
  const list = entries.map(([key, value]) => {
    const raw = typeof value === 'string' ? utf8(value) : value;
    const k = utf8(key);
    if (!k.length || k.length > 65535) throw new Error(`the name of an entry: ${key}`);
    return { key: k, raw, z: new Uint8Array(deflate(raw)), crc: crc32(raw) };
  });
  const nonce = key ? o.nonce || globalThis.crypto.getRandomValues(new Uint8Array(NONCE)) : null;
  if (nonce && nonce.length !== NONCE) throw new Error(`the nonce of a pack: ${NONCE} bytes`);
  const head = 5 + nameBytes.length + (nonce ? NONCE : 0);
  const indexSize = 4 + list.reduce((n, e) => n + 2 + e.key.length + 16, 0);
  let at = head + 4 + indexSize;
  const out = new Uint8Array(at + list.reduce((n, e) => n + e.z.length, 0));
  const view = new DataView(out.buffer);
  out.set(nonce ? MAGIC2 : MAGIC, 0);
  out[4] = nameBytes.length;
  out.set(nameBytes, 5);
  if (nonce) out.set(nonce, 5 + nameBytes.length);
  view.setUint32(head, indexSize, true);
  let p = head + 4;
  view.setUint32(p, list.length, true);
  p += 4;
  for (const e of list) {
    view.setUint16(p, e.key.length, true);
    out.set(e.key, p + 2);
    p += 2 + e.key.length;
    view.setUint32(p, at, true);
    view.setUint32(p + 4, e.z.length, true);
    view.setUint32(p + 8, e.raw.length, true);
    view.setUint32(p + 12, e.crc, true);
    p += 16;
    out.set(e.z, at);
    at += e.z.length;
  }
  out.set(streamOf(name, key, nonce)(out.subarray(head), head), head);
  return out;
};

/** the name of a pack and whether it needs a key (LCP2), from its first bytes; null: not a pack */
export const packHead = (bytes) => {
  const v = MAGIC.slice(0, 3).every((m, i) => bytes[i] === m) ? bytes[3] : 0;
  if ((v !== 0x31 && v !== 0x32) || bytes.length < 6 || !bytes[4] || bytes.length < 5 + bytes[4]) return null;
  return { name: fromUtf8(bytes.subarray(5, 5 + bytes[4])), keyed: v === 0x32 };
};

/**
 * A pack read (node, tests; the apps read with pack.read of lupine.native.core): its name, the names of its entries and
 * each entry (null: none of that name). Throws when it is not a pack or is broken (or an LCP2 read without its key, or
 * with another one, or an LCP1 read with a key). inflate: raw inflate. key: of the site (CMS_PACK_KEY): with it only an
 * LCP2; '' only an LCP1.
 */
// what a pack may be unpacked (a small file can hold a very big one)
const MOST_ENTRIES = 20000;
const MOST_BYTES = 512 * 1024 * 1024;

export const readPack = (bytes, inflate, key = '') => {
  const u32 = (b, p) => (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)) >>> 0;
  const h = bytes.length >= 10 ? packHead(bytes) : null;
  if (!h) throw new Error('not a pack');
  const { name } = h;
  const nonce = h.keyed ? bytes.subarray(5 + bytes[4], 5 + bytes[4] + NONCE) : null;
  if (h.keyed && !key) throw new Error('the pack needs its key (CMS_PACK_KEY)');
  // with a key only a pack made with it (one made before the key was set: build it again)
  if (!h.keyed && key) throw new Error('the pack has no key (build it again with CMS_PACK_KEY)');
  const head = 5 + bytes[4] + (nonce ? NONCE : 0);
  if (head + 8 > bytes.length) throw new Error('broken pack');
  const stream = streamOf(name, key, nonce);
  const size = u32(stream(bytes.subarray(head, head + 4), head), 0);
  if (size < 4 || head + 4 + size > bytes.length) throw new Error(h.keyed ? 'broken pack (or another key)' : 'broken pack');
  const index = stream(bytes.subarray(head + 4, head + 4 + size), head + 4);
  const entries = new Map();
  const count = u32(index, 0);
  if (count > MOST_ENTRIES) throw new Error('broken pack (too many entries)');
  let all = 0;
  let p = 4;
  for (let i = 0; i < count; i++) {
    if (p + 2 > index.length) throw new Error('broken pack');
    const n = index[p] | (index[p + 1] << 8);
    if (p + 2 + n + 16 > index.length) throw new Error('broken pack');
    const key = fromUtf8(index.subarray(p + 2, p + 2 + n));
    p += 2 + n;
    const e = { at: u32(index, p), size: u32(index, p + 4), length: u32(index, p + 8), crc: u32(index, p + 12) };
    p += 16;
    if (e.at + e.size > bytes.length) throw new Error('broken pack');
    all += e.length;
    if (all > MOST_BYTES) throw new Error('broken pack (too big unpacked)');
    entries.set(key, e);
  }
  // each entry has its own bytes: many names for the same few would unpack to any size
  let end = 0;
  for (const e of [...entries.values()].filter((x) => x.size).sort((a, b) => a.at - b.at)) {
    if (e.at < end) throw new Error('broken pack');
    end = e.at + e.size;
  }
  const read = (key) => {
    const e = entries.get(key);
    if (!e) return null;
    let raw;
    try {
      raw = e.length ? new Uint8Array(inflate(stream(bytes.subarray(e.at, e.at + e.size), e.at), e.length)) : new Uint8Array(0);
    } catch {
      throw new Error('broken pack');
    }
    if (raw.length !== e.length || crc32(raw) !== e.crc) throw new Error('broken pack');
    return raw;
  };
  return {
    name,
    keyed: h.keyed,
    names: () => [...entries.keys()],
    read,
    text: (key) => {
      const raw = read(key);
      return raw ? fromUtf8(raw) : null;
    },
  };
};
