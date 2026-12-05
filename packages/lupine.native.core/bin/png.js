// Pictures without a dependency: PNG <-> { width, height, data: RGBA }, other sizes.
const zlib = require('zlib');

const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

exports.decode = (file) => {
  if (!file.subarray(0, 8).equals(signature)) throw new Error('not a PNG file');
  let head;
  let palette;
  let transparent;
  const parts = [];
  for (let at = 8; at < file.length; ) {
    const size = file.readUInt32BE(at);
    const type = file.toString('latin1', at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + size);
    if (type === 'IHDR') head = { width: body.readUInt32BE(0), height: body.readUInt32BE(4), depth: body[8], color: body[9], interlaced: body[12] };
    else if (type === 'PLTE') palette = body;
    else if (type === 'tRNS') transparent = body;
    else if (type === 'IDAT') parts.push(body);
    at += 12 + size;
  }
  const { width, height, depth, color, interlaced } = head;
  if (interlaced) throw new Error('an interlaced PNG: save it without interlacing');
  const raw = zlib.inflateSync(Buffer.concat(parts));
  const n = channels[color];
  const stride = Math.ceil((width * n * depth) / 8);
  const step = Math.max(1, (n * depth) >> 3);
  const data = new Uint8Array(width * height * 4);
  let before = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = Uint8Array.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= step ? line[i - step] : 0;
      const b = before[i];
      const c = i >= step ? before[i - step] : 0;
      if (filter === 1) line[i] += a;
      else if (filter === 2) line[i] += b;
      else if (filter === 3) line[i] += (a + b) >> 1;
      else if (filter === 4) {
        const [pa, pb, pc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)];
        line[i] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
    }
    // 16 bits: the upper half of them
    const sample = (i) => (depth === 8 ? line[i] : depth === 16 ? line[i * 2] : (line[(i * depth) >> 3] >> (8 - depth - ((i * depth) & 7))) & ((1 << depth) - 1));
    const scale = color === 3 || depth >= 8 ? 1 : 255 / ((1 << depth) - 1);
    for (let x = 0; x < width; x++) {
      const v = [0, 1, 2, 3].map((k) => (k < n ? sample(x * n + k) * scale : 0));
      let rgba;
      if (color === 3) rgba = [palette[v[0] * 3], palette[v[0] * 3 + 1], palette[v[0] * 3 + 2], transparent && v[0] < transparent.length ? transparent[v[0]] : 255];
      else if (color === 0 || color === 4) rgba = [v[0], v[0], v[0], color === 4 ? v[1] : transparent && depth <= 8 && sample(x) === transparent[1] ? 0 : 255];
      else rgba = [v[0], v[1], v[2], color === 6 ? v[3] : transparent && depth === 8 && v[0] === transparent[1] && v[1] === transparent[3] && v[2] === transparent[5] ? 0 : 255];
      data.set(rgba, (y * width + x) * 4);
    }
    before = line;
  }
  return { width, height, data };
};

const table = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc = (bytes) => {
  let c = 0xffffffff;
  for (const b of bytes) c = table[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, body) => {
  const out = Buffer.alloc(12 + body.length);
  out.writeUInt32BE(body.length, 0);
  out.write(type, 4, 'latin1');
  body.copy(out, 8);
  out.writeUInt32BE(crc(out.subarray(4, 8 + body.length)), 8 + body.length);
  return out;
};

/** opaque: without an alpha channel */
exports.encode = ({ width, height, data }, opaque = false) => {
  const n = opaque ? 3 : 4;
  const raw = Buffer.alloc(height * (width * n + 1));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let k = 0; k < n; k++) raw[y * (width * n + 1) + 1 + x * n + k] = data[(y * width + x) * 4 + k];
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  head[9] = opaque ? 2 : 6;
  return Buffer.concat([signature, chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
};

// How much each pixel of the source counts for each of the result: areas, or the two next ones if it gets larger.
const weights = (from, to) =>
  Array.from({ length: to }, (_, i) => {
    const k = from / to;
    const list = [];
    if (k > 1) for (let s = Math.floor(i * k); s < Math.min(from, Math.ceil((i + 1) * k)); s++) list.push([s, Math.min(s + 1, (i + 1) * k) - Math.max(s, i * k)]);
    else {
      const at = Math.max(0, Math.min(from - 1, (i + 0.5) * k - 0.5));
      const s = Math.floor(at);
      list.push([s, 1 - (at - s)]);
      if (at > s) list.push([s + 1, at - s]);
    }
    return list;
  });

const pass = (source, width, height, to, horizontal) => {
  const from = horizontal ? width : height;
  const lines = horizontal ? height : width;
  const out = new Float64Array(to * lines * 4);
  const all = weights(from, to);
  for (let i = 0; i < to; i++) {
    const sum = all[i].reduce((n, [, w]) => n + w, 0);
    for (let line = 0; line < lines; line++)
      for (const [s, w] of all[i])
        for (let k = 0; k < 4; k++) out[(horizontal ? line * to + i : i * lines + line) * 4 + k] += (source[(horizontal ? line * width + s : s * width + line) * 4 + k] * w) / sum;
  }
  return out;
};

exports.resize = (image, width, height) => {
  // colors count as much as they are visible
  const source = Float64Array.from(image.data, (v, i) => (i % 4 === 3 ? v : (v * image.data[i - (i % 4) + 3]) / 255));
  const out = pass(pass(source, image.width, image.height, width, true), width, image.height, height, false);
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    const a = out[i + 3];
    data[i + 3] = Math.round(a);
    for (let k = 0; k < 3; k++) data[i + k] = a > 0 ? Math.min(255, Math.round((out[i + k] * 255) / a)) : 0;
  }
  return { width, height, data };
};

/** In the middle of an empty picture (or one of a color: [r, g, b]), as large as it can be in a square of this size. */
exports.place = (image, width, height, size, color) => {
  const k = size / Math.max(image.width, image.height);
  const small = exports.resize(image, Math.max(1, Math.round(image.width * k)), Math.max(1, Math.round(image.height * k)));
  const data = new Uint8Array(width * height * 4);
  if (color) for (let i = 0; i < data.length; i += 4) data.set([...color, 255], i);
  const [left, top] = [(width - small.width) >> 1, (height - small.height) >> 1];
  for (let y = 0; y < small.height; y++)
    for (let x = 0; x < small.width; x++) {
      const from = (y * small.width + x) * 4;
      const to = ((y + top) * width + x + left) * 4;
      const a = small.data[from + 3] / 255;
      for (let k2 = 0; k2 < 3; k2++) data[to + k2] = color ? Math.round(small.data[from + k2] * a + data[to + k2] * (1 - a)) : small.data[from + k2];
      if (!color) data[to + 3] = small.data[from + 3];
    }
  return { width, height, data };
};

/** Round corners. */
exports.round = (image, radius) => {
  const data = Uint8Array.from(image.data);
  for (let y = 0; y < image.height; y++)
    for (let x = 0; x < image.width; x++) {
      const dx = Math.max(radius - x - 0.5, x + 0.5 - (image.width - radius), 0);
      const dy = Math.max(radius - y - 0.5, y + 0.5 - (image.height - radius), 0);
      const inside = Math.max(0, Math.min(1, radius + 0.5 - Math.hypot(dx, dy)));
      data[(y * image.width + x) * 4 + 3] *= inside;
    }
  return { ...image, data };
};
