import { once } from 'events';
import * as fs from 'fs';
import * as path from 'path';
import { Writable } from 'stream';
import { pipeline } from 'stream/promises';
import zlib from 'zlib';

const BLOCK = 512;
const pad = (size: number) => Buffer.alloc((BLOCK - (size % BLOCK)) % BLOCK);

const header = (name: string, size: number, type: '0' | '5' | 'x', st: fs.Stats) => {
  const h = Buffer.alloc(BLOCK, 0);
  const octal = (value: number, length: number, offset: number) =>
    h.write(Math.min(value, 0o77777777777).toString(8).padStart(length, '0') + '\0', offset);
  h.write(name, 0, 100, 'utf8');
  octal(st.mode & 0o7777, 7, 100);
  octal(0, 7, 108);
  octal(0, 7, 116);
  octal(size, 11, 124);
  octal(Math.floor(st.mtimeMs / 1000), 11, 136);
  h.write('        ' + type, 148);
  h.write('ustar\0' + '00', 257);
  octal(h.reduce((sum, b) => sum + b, 0), 6, 148);
  h.write(' ', 155);
  return h;
};

// one record of a pax header (names over 99 bytes, sizes over 8 GB): its length counts itself
const paxRecord = (key: string, value: string) => {
  const body = ` ${key}=${value}\n`;
  let len = Buffer.byteLength(body) + 1;
  while (String(len).length + Buffer.byteLength(body) !== len) len = String(len).length + Buffer.byteLength(body);
  return len + body;
};

/** Writes a folder as .tar.gz; links, sockets and devices are left out, so nothing outside of the folder gets in. */
export const tarGzFolder = async (dir: string, out: Writable, skip: (name: string) => boolean = () => false) => {
  const gz = zlib.createGzip();
  const done = pipeline(gz, out);
  done.catch(() => {}); // reported by `await done`
  const write = async (b: Buffer) => {
    if (b.length && !gz.write(b)) await Promise.race([once(gz, 'drain'), done]);
  };
  const entry = async (name: string, size: number, type: '0' | '5', st: fs.Stats) => {
    const long = Buffer.byteLength(name) > 99;
    const pax = (long ? paxRecord('path', name) : '') + (size > 0o77777777777 ? paxRecord('size', String(size)) : '');
    if (pax) {
      const data = Buffer.from(pax);
      await write(Buffer.concat([header('PaxHeader', data.length, 'x', st), data, pad(data.length)]));
    }
    await write(header(long ? name.slice(0, 30) : name, size, type, st));
  };
  const walk = async (abs: string, rel: string): Promise<void> => {
    const st = await fs.promises.lstat(abs);
    if (st.isDirectory()) {
      await entry(rel + '/', 0, '5', st);
      for (const n of (await fs.promises.readdir(abs)).sort()) if (!skip(n)) await walk(path.join(abs, n), rel + '/' + n);
    } else if (st.isFile()) {
      await entry(rel, st.size, '0', st);
      let sent = 0;
      if (st.size > 0) {
        for await (const chunk of fs.createReadStream(abs, { end: st.size - 1 })) {
          sent += chunk.length;
          await write(chunk);
        }
      }
      // a file that became smaller meanwhile
      if (sent < st.size) await write(Buffer.alloc(st.size - sent));
      await write(pad(st.size));
    }
  };
  try {
    await walk(dir, path.basename(dir));
    gz.end(Buffer.alloc(BLOCK * 2));
    await done;
  } catch (e) {
    gz.destroy();
    throw e;
  }
};
