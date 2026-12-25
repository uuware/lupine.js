import { createReadStream, createWriteStream } from 'fs';
import * as fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { once } from 'events';
import { Readable, Writable } from 'stream';
import { finished } from 'stream/promises';

// A small tar (ustar, with pax headers for long names), enough for backups that any tar program opens:
// tar -xzf <file>. Files only (folders are made from the paths).

const BLOCK = 512;
const MAX_SIZE = 8 ** 11 - 1; // 11 octal digits

const header = (name: string, size: number, type = '0', mtime = Date.now()) => {
  const h = Buffer.alloc(BLOCK);
  h.write(name.slice(0, 100), 0, 'utf8');
  h.write('0000644\0', 100);
  h.write('0000000\0', 108);
  h.write('0000000\0', 116);
  h.write(size.toString(8).padStart(11, '0') + '\0', 124);
  h.write(Math.floor(mtime / 1000).toString(8).padStart(11, '0') + '\0', 136);
  h.write('        ', 148);
  h.write(type, 156);
  h.write('ustar\0' + '00', 257);
  let sum = 0;
  for (const b of h) sum += b;
  h.write(sum.toString(8).padStart(6, '0') + '\0 ', 148);
  return h;
};

/** a pax record "<len> path=<name>\n" (the length counts itself) */
const paxRecord = (key: string, value: string) => {
  const body = ` ${key}=${value}\n`;
  const bodyLen = Buffer.byteLength(body);
  let len = bodyLen + 1;
  while (String(len).length + bodyLen !== len) len = String(len).length + bodyLen;
  return `${len}${body}`;
};

const pad = (size: number) => Buffer.alloc((BLOCK - (size % BLOCK)) % BLOCK);

/** writes entries into a stream (a gzip, a file); sha256 and size of each file come back */
export class TarWriter {
  constructor(private out: Writable) {}

  private async write(b: Buffer) {
    if (!this.out.write(b)) await once(this.out, 'drain');
  }

  private async head(name: string, size: number, mtime?: number) {
    if (size > MAX_SIZE) throw new Error(`tar: ${name} is too big`);
    let short = name;
    if (Buffer.byteLength(name) > 100) {
      const pax = Buffer.from(paxRecord('path', name));
      await this.write(header('PaxHeader', pax.length, 'x'));
      await this.write(Buffer.concat([pax, pad(pax.length)]));
      short = name.slice(-99).replace(/^\/+/, '');
    }
    await this.write(header(short, size, '0', mtime));
  }

  /** a buffer as a file */
  async addBuffer(name: string, data: Buffer) {
    await this.head(name, data.length);
    await this.write(data);
    await this.write(pad(data.length));
    return { size: data.length, sha256: crypto.createHash('sha256').update(data).digest('hex') };
  }

  /** a file of the disk: its size when it is opened (a file that grows is cut, one that shrinks is padded with 0) */
  async addFile(name: string, file: string) {
    const st = await fs.stat(file);
    const size = st.size;
    await this.head(name, size, st.mtimeMs);
    const hash = crypto.createHash('sha256');
    let left = size;
    if (size > 0) {
      for await (const chunk of createReadStream(file, { start: 0, end: size - 1 })) {
        const b = chunk as Buffer;
        hash.update(b);
        left -= b.length;
        await this.write(b);
      }
    }
    if (left > 0) {
      const zeros = Buffer.alloc(left);
      hash.update(zeros);
      await this.write(zeros);
    }
    await this.write(pad(size));
    return { size, sha256: hash.digest('hex'), changed: left > 0 };
  }

  /** the two empty blocks at the end; the stream is ended */
  async end() {
    await this.write(Buffer.alloc(BLOCK * 2));
    this.out.end();
  }
}

const field = (h: Buffer, start: number, len: number) => h.subarray(start, start + len).toString('utf8').replace(/\0.*$/s, '');
const octal = (h: Buffer, start: number, len: number) => {
  const text = field(h, start, len).trim() || '0';
  // (another way to write a size, or a damaged header: the rest would be read at the wrong places)
  if (!/^[0-7]+$/.test(text)) throw new Error('tar: a damaged header');
  return parseInt(text, 8);
};
const MAX_PAX = 64 * 1024;

/** the path of a pax header: records "<their length> <key>=<value>\n" */
const paxPath = (data: Buffer) => {
  for (let at = 0; at < data.length; ) {
    const space = data.indexOf(32, at);
    const len = space > at ? Number(data.toString('latin1', at, space)) : 0;
    if (!Number.isInteger(len) || len <= space - at + 1 || at + len > data.length) throw new Error('tar: a damaged header');
    const record = data.toString('utf8', space + 1, at + len - 1);
    if (record.startsWith('path=')) return record.slice(5);
    at += len;
  }
  return '';
};

/** a path that stays in the folder (no .., no absolute ones) */
export const safeTarPath = (name: string) => {
  const p = name.replace(/\\/g, '/').replace(/^\.\//, '');
  if (!p || p.startsWith('/') || p.split('/').some((s) => s === '..' || s === '') || /^[A-Za-z]:/.test(p)) return '';
  return p;
};

/**
 * Reads the files of a tar stream into a folder (made when needed), each with its sha256 and size; other entries
 * (folders, links) are skipped. Paths that would leave the folder make it fail, and more than the options say (a small
 * file can hold a very big one).
 */
export const extractTar = async (input: Readable, dir: string, { maxBytes = Infinity, maxFiles = 1000000 }: { maxBytes?: number; maxFiles?: number } = {}) => {
  let bytes = 0;
  const files: { path: string; size: number; sha256: string }[] = [];
  let buf: Buffer = Buffer.alloc(0);
  let longName = '';
  // the entry being read
  let entry: { name: string; type: string; left: number; padding: number; out?: Writable; hash?: crypto.Hash; pax?: Buffer[] } | null = null;
  let ended = false;
  const finishEntry = async () => {
    const e = entry!;
    if (e.out) {
      e.out.end();
      await finished(e.out);
      files[files.length - 1].sha256 = e.hash!.digest('hex');
    }
    if (e.pax) longName = paxPath(Buffer.concat(e.pax));
    entry = null;
  };
  for await (const chunk of input) {
    buf = buf.length ? Buffer.concat([buf, chunk as Buffer]) : (chunk as Buffer);
    for (;;) {
      if (ended) break;
      if (entry) {
        if (entry.left > 0) {
          if (!buf.length) break;
          const part = buf.subarray(0, Math.min(entry.left, buf.length));
          buf = buf.subarray(part.length);
          entry.left -= part.length;
          if (entry.out) {
            entry.hash!.update(part);
            if (!entry.out.write(part)) await once(entry.out, 'drain');
          } else if (entry.pax) entry.pax.push(Buffer.from(part));
          if (entry.left > 0) break;
        }
        if (buf.length < entry.padding) break;
        buf = buf.subarray(entry.padding);
        await finishEntry();
        continue;
      }
      if (buf.length < BLOCK) break;
      const h = buf.subarray(0, BLOCK);
      buf = buf.subarray(BLOCK);
      if (h.every((b) => b === 0)) {
        ended = true;
        break;
      }
      const size = octal(h, 124, 12);
      const type = field(h, 156, 1) || '0';
      const prefix = field(h, 345, 155);
      const name = longName || (prefix ? `${prefix}/${field(h, 0, 100)}` : field(h, 0, 100));
      if (type !== 'x' && type !== 'g') longName = '';
      else if (size > MAX_PAX) throw new Error('tar: a damaged header');
      if ((bytes += size) > maxBytes || files.length >= maxFiles) throw new Error('tar: there is more in it than may be unpacked');
      entry = { name, type, left: size, padding: (BLOCK - (size % BLOCK)) % BLOCK };
      if (type === 'x') entry.pax = [];
      else if (type === '0' || type === '7') {
        const rel = safeTarPath(name);
        if (!rel) throw new Error('tar: a path that leaves the folder: ' + name);
        const file = path.join(dir, rel);
        await fs.mkdir(path.dirname(file), { recursive: true });
        entry.out = createWriteStream(file, { mode: 0o600 });
        entry.hash = crypto.createHash('sha256');
        files.push({ path: rel, size, sha256: '' });
      }
      if (entry.left === 0 && buf.length >= entry.padding) {
        buf = buf.subarray(entry.padding);
        await finishEntry();
      }
    }
  }
  if (entry) throw new Error('tar: the file is cut short');
  return files;
};
