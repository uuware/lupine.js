const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { zip, crc32 } = require('./zip');

// what a reader of zips does: from the end to the list, from the list to each file
const read = (file) => {
  const z = fs.readFileSync(file);
  const end = z.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = z.readUInt16LE(end + 10);
  let at = z.readUInt32LE(end + 16);
  assert.equal(at + z.readUInt32LE(end + 12), end, 'the list ends where the end begins');
  const out = {};
  for (let i = 0; i < count; i++) {
    assert.equal(z.readUInt32LE(at), 0x02014b50);
    const flags = z.readUInt16LE(at + 8);
    const method = z.readUInt16LE(at + 10);
    const crc = z.readUInt32LE(at + 16);
    const size = z.readUInt32LE(at + 20);
    const length = z.readUInt32LE(at + 24);
    const name = z.subarray(at + 46, at + 46 + z.readUInt16LE(at + 28)).toString('utf8');
    const local = z.readUInt32LE(at + 42);
    assert.equal(z.readUInt32LE(local), 0x04034b50);
    assert.equal(z.readUInt16LE(local + 6), flags);
    const body = z.subarray(local + 30 + z.readUInt16LE(local + 26) + z.readUInt16LE(local + 28)).subarray(0, size);
    const data = method === 8 ? zlib.inflateRawSync(body) : Buffer.from(body);
    assert.equal(data.length, length);
    assert.equal(crc32(data), crc);
    out[name] = { data, method, utf8: !!(flags & 0x800) };
    at += 46 + z.readUInt16LE(at + 28) + z.readUInt16LE(at + 30) + z.readUInt16LE(at + 32);
  }
  return out;
};

describe('zip', () => {
  it('crc32 as zip and png have it', () => {
    assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
    assert.equal(crc32(Buffer.alloc(0)), 0);
  });

  it('keeps each file, in folders and with names of any language', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zip-'));
    const text = path.join(dir, 'a.txt');
    const noise = path.join(dir, 'b.bin');
    const empty = path.join(dir, 'c');
    fs.writeFileSync(text, 'lupine '.repeat(5000));
    fs.writeFileSync(noise, crypto.randomBytes(3000));
    fs.writeFileSync(empty, '');
    const file = zip([['App/App.exe', text], ['App/ffmpeg/b.bin', noise], ['App/说明.txt', empty]], path.join(dir, 'App.zip'));
    const got = read(file);
    assert.deepEqual(Object.keys(got), ['App/App.exe', 'App/ffmpeg/b.bin', 'App/说明.txt']);
    assert.deepEqual(got['App/App.exe'].data, fs.readFileSync(text));
    assert.equal(got['App/App.exe'].method, 8, 'deflated: smaller');
    assert.deepEqual(got['App/ffmpeg/b.bin'].data, fs.readFileSync(noise));
    assert.equal(got['App/ffmpeg/b.bin'].method, 0, 'stored: deflating makes it no smaller');
    assert.equal(got['App/说明.txt'].data.length, 0);
    assert.ok(Object.values(got).every((e) => e.utf8));
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
