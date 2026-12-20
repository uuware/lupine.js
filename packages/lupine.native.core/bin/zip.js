// A .zip, as Explorer, Expand-Archive and unzip open it: what is handed out of a Windows program that needs files next to
// it. Names in UTF-8; each file deflated where that makes it smaller; no zip64 (under 4 GB, 65535 files).
const fs = require('fs');
const zlib = require('zlib');

const table = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc32 = (data) => {
  if (zlib.crc32) return zlib.crc32(data) >>> 0; // Node 20.15
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = table[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

// MS-DOS time and date, as zip has them
const dos = (d) => [(d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), (Math.max(0, d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()];

/** Writes the zip `to` of [name in it (folders with /), file]. */
const zip = (entries, to) => {
  if (entries.length > 0xffff) throw new Error(`zip: ${entries.length} files are too many`);
  const parts = [];
  const central = [];
  let at = 0;
  for (const [name, file] of entries) {
    const data = fs.readFileSync(file);
    const packed = zlib.deflateRawSync(data, { level: 9 });
    const stored = packed.length >= data.length;
    const body = stored ? data : packed;
    const title = Buffer.from(name.replace(/\\/g, '/'), 'utf8');
    const [time, date] = dos(fs.statSync(file).mtime);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed: 2.0
    local.writeUInt16LE(0x0800, 6); // names in UTF-8
    local.writeUInt16LE(stored ? 0 : 8, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(title.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4); // made by: MS-DOS, 2.0
    entry.writeUInt16LE(20, 6);
    local.copy(entry, 8, 6, 30); // flags to the length of the name, as in the local header
    entry.writeUInt32LE(0x20, 38); // a file (archive)
    entry.writeUInt32LE(at, 42);
    parts.push(local, title, body);
    central.push(entry, title);
    at += local.length + title.length + body.length;
    if (at > 0xffffffff) throw new Error('zip: over 4 GB');
  }
  const size = central.reduce((sum, b) => sum + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(at, 16);
  fs.writeFileSync(to, Buffer.concat([...parts, ...central, end]));
  return to;
};

module.exports = { zip, crc32 };
