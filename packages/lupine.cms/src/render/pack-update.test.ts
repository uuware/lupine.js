// A newer pack of an app (render/pack-update.ts) with the files and packs of a phone played by node: downloaded in
// parts and going on after an interruption, offered (later / now), on trial (two starts without its pages shown: the
// one before comes back and that version is never taken again), a changed byte refused, a pack of another key and one
// without a key not read (the visitor is told to update the app; the file is kept for an app made since with that key),
// and a version that must be used at once (the site's min); previews with the preview code (taken, given up, made the
// release, turned off). The packs are made with the key of the site (LCP2).
import test from 'node:test';
import assert from 'node:assert';
import zlib from 'node:zlib';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { installServices } from 'lupine.native.core/services';
import { packs } from 'lupine.native.core';
import { ActionSheet, MessageBox } from 'lupine.native.components';
import { makePack, readPack } from '../static/pack.mjs';
import { PACK_FORMAT } from '../shared/page-parts';
import { checkPack, choosePack, PackUpdater, packPreview, setPackPreview, startPackUpdates } from './pack-update';
import { packedMedia, usePackFile } from './pack';
import { imageUrl, setCmsServer } from './client';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-pack-update-'));
const docs = path.join(dir, 'documents');
fs.mkdirSync(docs);
const memory = new Map<string, string>();
// the key of the packs (packs.key, as the C++ of the phone keeps it)
const KEY = 'the-key-of-the-shop';
let packKey = '';
const packOf = (file: string) => readPack(new Uint8Array(fs.readFileSync(file)), (b) => zlib.inflateRawSync(b), packKey);
const bytesOf = (data: string | ArrayBuffer) => (typeof data === 'string' ? Buffer.from(data) : Buffer.from(new Uint8Array(data)));
const sync = (name: string, ...a: any[]): any => {
  if (name === 'pack.read') return packOf(a[0]).text(a[1]);
  if (name === 'pack.forget') return undefined;
  if (name === 'pack.key') return void (packKey = a[0]);
  throw new Error(`${name}?`);
};
installServices({
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string | null) => void (v === null ? memory.delete(k) : memory.set(k, v)),
  on: () => () => {},
  documents: docs,
  cache: path.join(dir, 'cache'),
  callSync: sync,
  call: async (name: string, ...a: any[]): Promise<any> => {
    switch (name) {
      case 'fs.readText':
        return fs.readFileSync(a[0], 'utf8');
      case 'fs.write':
        return fs.writeFileSync(a[0], bytesOf(a[1]));
      case 'fs.append':
        return fs.appendFileSync(a[0], bytesOf(a[1]));
      case 'fs.remove':
        return fs.rmSync(a[0], { recursive: true, force: true });
      case 'fs.mkdir':
        return fs.mkdirSync(a[0], { recursive: true });
      case 'fs.move':
        return fs.renameSync(a[0], a[1]);
      case 'fs.list':
        return fs.existsSync(a[0]) ? fs.readdirSync(a[0]).join('\n') : '';
      case 'fs.stat': {
        const s = fs.statSync(a[0], { throwIfNoEntry: false });
        return s ? `${s.size},${s.mtimeMs},${s.isDirectory() ? 1 : 0}` : undefined;
      }
      case 'pack.check': {
        const p = packOf(a[0]);
        for (const n of p.names()) p.read(n);
        return `${p.name}\n${p.names().length}`;
      }
      case 'pack.extract': {
        const p = packOf(a[0]);
        let n = 0;
        for (const name of p.names().filter((x) => x.startsWith(a[1]))) {
          const target = path.join(a[2], name.slice(a[1].length));
          fs.mkdirSync(path.dirname(target), { recursive: true });
          fs.writeFileSync(target, p.read(name)!);
          n++;
        }
        return n;
      }
      case 'pack.sha256':
        return crypto.createHash('sha256').update(fs.readFileSync(a[0])).digest('hex');
      default:
        return sync(name, ...a);
    }
  },
} as any);

// packs of the app 'shop': version n, with a big entry that deflate can't make smaller (several parts of 256 KB)
const pack = (version: number, key = KEY) => {
  const boot = { format: PACK_FORMAT, app: 'shop', version, made: new Date().toISOString(), site: 'https://shop.example.com', routes: [], docs: {} };
  return Buffer.from(makePack('shop', [['boot', JSON.stringify(boot)], ['d/big', crypto.randomBytes(400 * 1024)]], (b) => zlib.deflateRawSync(b), { key }));
};
packs.key(KEY);
const builtIn = path.join(dir, 'built-in.lcp');
fs.writeFileSync(builtIn, pack(1));

// the site: its latest version and min, the file (Range), and what goes wrong
interface Site {
  latest?: { version: number; bytes: Buffer; sha256: string };
  /** a preview, given with the code */
  preview?: { version: number; bytes: Buffer; sha256: string };
  code?: string;
  min?: number;
  served: Buffer | null;
  failAfter: number;
  ranges: string[];
}
const site: Site = { served: null, failAfter: Infinity, ranges: [] };
const release = (version: number, change?: (b: Buffer) => Buffer, key = KEY) => {
  const bytes = pack(version, key);
  site.latest = { version, bytes, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
  site.served = change ? change(Buffer.from(bytes)) : bytes;
};
const fetched: string[] = [];
(globalThis as any).fetch = async (url: string, init?: any) => {
  fetched.push(url);
  if (url.includes('/api/cms/app/update?')) {
    const code = new URL(url).searchParams.get('preview');
    const ok = !!code && code === site.code;
    const p = ok && site.preview && site.preview.version > (site.latest?.version || 0) ? site.preview : undefined;
    const l = p || site.latest;
    const body = {
      status: 'ok',
      min: site.min || 0,
      latest: l ? { version: l.version, size: l.bytes.length, sha256: l.sha256, url: `/api/cms/app/pack/shop/${l.version}`, ...(p ? { preview: true } : {}) } : null,
      ...(code ? { preview: ok } : {}),
    };
    return { status: 200, headers: { get: () => null }, json: async () => body };
  }
  if (site.failAfter-- <= 0) throw new Error('the network went away');
  const range = String(init?.headers?.Range || '');
  site.ranges.push(range);
  const [, from, to] = /bytes=(\d+)-(\d+)/.exec(range)!.map(Number);
  const one = site.preview && url.endsWith(`/${site.preview.version}`) ? site.preview : null;
  const part = (one ? one.bytes : site.served!).subarray(from, to + 1);
  const sha = (one || site.latest)!.sha256;
  return { status: 206, headers: { get: (h: string) => (h === 'etag' ? `"${sha.slice(0, 16)}"` : null) }, arrayBuffer: async () => part.buffer.slice(part.byteOffset, part.byteOffset + part.length) };
};

// the app: the pack in use; what the sheet answers
let inUse = builtIn;
const used: string[] = [];
const u: PackUpdater = {
  server: () => 'https://shop.example.com',
  inUse: () => {
    const b = JSON.parse(packOf(inUse).text('boot')!);
    return { file: inUse, app: b.app, version: b.version };
  },
  use: (file) => (used.push(file), (inUse = file)),
  lang: () => 'en',
};
const sheets: { title: string; options: string[] }[] = [];
let answer: string | null = 'later';
(ActionSheet as any).select = async (p: any) => (sheets.push({ title: p.title, options: p.options.map((o: any) => o.value) }), answer);
const alerts: string[] = [];
(MessageBox as any).alert = async (p: any) => void alerts.push(p.message);
const OLD = 'The content on the server has been upgraded: update the app to use it.';
const state = () => JSON.parse(memory.get('cms.pack') || '{}');
const packsDir = path.join(docs, 'cms-packs');

test('pack update: in parts, later, trial and back, a changed byte, must', async () => {
  // nothing downloaded: the app's own
  assert.equal(choosePack(builtIn), builtIn);

  // version 2, the network gone after the first part: what came stays, the next check goes on from there
  release(2);
  site.failAfter = 1;
  await checkPack(u, 'ask');
  assert.equal(sheets.length, 0);
  assert.equal(fs.statSync(path.join(packsDir, 'shop-2.lcp.part')).size, 256 * 1024);
  site.failAfter = Infinity;
  site.ranges = [];
  await checkPack(u, 'ask');
  assert.ok(site.ranges[0].startsWith(`bytes=${256 * 1024}-`), 'goes on after what came');
  const v2 = path.join(packsDir, 'shop-2.lcp');
  assert.ok(fs.readFileSync(v2).equals(site.latest!.bytes));
  assert.ok(!fs.existsSync(v2 + '.part') && !fs.existsSync(v2 + '.part.json'));
  assert.deepEqual(sheets.pop(), { title: 'The app has new content.', options: ['now', 'later'] });
  assert.deepEqual(used, [], 'later: not now');
  assert.deepEqual(state().current, { file: v2, version: 2, trial: true, tries: 0 });
  assert.ok(fetched[0].includes('have=1') && /device=\w+/.test(fetched[0]));

  // the next start takes it (on trial); asked again with it in use: nothing to download
  assert.equal(choosePack(builtIn), v2);
  inUse = v2;
  site.ranges = [];
  await checkPack(u, 'ask');
  assert.deepEqual(site.ranges, []);

  // two starts without its pages shown for 10 seconds: the app's own again, and 2 is never taken again
  assert.equal(choosePack(builtIn), v2);
  assert.equal(choosePack(builtIn), builtIn);
  inUse = builtIn;
  assert.deepEqual(state().bad, [2]);
  fetched.length = 0;
  await checkPack(u, 'ask');
  assert.equal(fetched.length, 1, 'only asked: 2 is bad');

  // version 3 with a changed byte: refused, nothing kept
  release(3, (b) => ((b[b.length - 100] ^= 1), b));
  await checkPack(u, 'ask');
  assert.equal(sheets.length, 0);
  assert.ok(!fs.existsSync(path.join(packsDir, 'shop-3.lcp')) && !fs.existsSync(path.join(packsDir, 'shop-3.lcp.part')));

  assert.equal(alerts.length, 0);

  // version 3 whole but made with another key (as the site says, SHA-256 and all): this app can't read it. The visitor
  // is told to update the app, once a run; the file is kept (for an app made since with that key), not downloaded again
  release(3, undefined, 'the-key-of-another-site');
  await checkPack(u, 'ask');
  assert.equal(sheets.length, 0);
  assert.deepEqual(alerts.splice(0), [OLD]);
  const v3 = path.join(packsDir, 'shop-3.lcp');
  assert.ok(fs.existsSync(v3) && !fs.existsSync(v3 + '.part'));
  assert.equal(state().cannot.file, v3);
  site.ranges = [];
  await checkPack(u, 'ask');
  assert.deepEqual(site.ranges, [], 'not downloaded again');
  assert.deepEqual(alerts, [], 'told once a run');

  // version 4 made without a key (not encrypted): an app with a key reads only packs made with it; the 3 kept goes
  release(4, undefined, '');
  await checkPack(u, 'ask');
  assert.equal(sheets.length, 0);
  assert.deepEqual(alerts.splice(0), [OLD]);
  assert.ok(!fs.existsSync(v3));
  assert.equal(state().cannot.file, path.join(packsDir, 'shop-4.lcp'));

  // version 5 whole, and the app's 1 older than the site's min: one choice, used at once (even "next start" apps)
  release(5);
  site.min = 5;
  answer = null;
  await checkPack(u, 'next-launch');
  const v5 = path.join(packsDir, 'shop-5.lcp');
  assert.deepEqual(sheets.pop(), { title: 'The app has new content: it loads it now.', options: ['now'] });
  assert.deepEqual(used, [v5]);
  assert.equal(choosePack(builtIn), v5);
  // the one before (2, which failed) and the 4 this app couldn't read went
  assert.equal(state().cannot, undefined);
  assert.deepEqual(fs.readdirSync(packsDir).sort(), ['shop-5.lcp']);
  assert.equal(alerts.length, 0);
});

test('pack update: a pack this app cannot read is kept for an app made since with its key', async () => {
  // a fresh phone with the app made with KEY; the site's 6 is made with another key
  memory.delete('cms.pack');
  fs.rmSync(packsDir, { recursive: true, force: true });
  inUse = builtIn;
  site.min = 0;
  release(6, undefined, 'the-key-of-another-site');
  await checkPack(u, 'ask');
  assert.deepEqual(alerts.splice(0), [OLD]);
  const v6 = path.join(packsDir, 'shop-6.lcp');
  assert.equal(state().cannot.file, v6);
  // the app made since with that key (its own pack too): the file kept is used, nothing downloaded
  const builtIn2 = path.join(dir, 'built-in-2.lcp');
  fs.writeFileSync(builtIn2, pack(1, 'the-key-of-another-site'));
  packs.key('the-key-of-another-site');
  inUse = builtIn2;
  site.ranges = [];
  answer = 'later';
  try {
    await checkPack(u, 'ask');
    assert.deepEqual(site.ranges, [], 'nothing downloaded');
    assert.deepEqual(alerts, []);
    assert.deepEqual(sheets.pop(), { title: 'The app has new content.', options: ['now', 'later'] });
    assert.equal(state().current.file, v6);
    assert.equal(state().cannot, undefined);
    assert.equal(choosePack(builtIn2), v6);
  } finally {
    packs.key(KEY);
    inUse = builtIn;
  }
});

test('pack update: previews with the preview code', async () => {
  memory.delete('cms.pack');
  fs.rmSync(packsDir, { recursive: true, force: true });
  inUse = builtIn;
  used.length = 0;
  site.min = 0;
  site.code = '1234';
  const previewOf = (version: number) => {
    const bytes = pack(version);
    return { version, bytes, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
  };
  const file = (v: number) => path.join(packsDir, `shop-${v}.lcp`);
  // the app's updater, as startPackUpdates keeps it (its timers not run here)
  const st = globalThis.setTimeout;
  (globalThis as any).setTimeout = () => 0;
  try {
    startPackUpdates(u, false);
  } finally {
    globalThis.setTimeout = st;
  }

  // the release 2, in use
  release(2);
  site.preview = previewOf(3);
  answer = 'now';
  await checkPack(u, 'ask');
  assert.deepEqual([sheets.pop()?.title, inUse], ['The app has new content.', file(2)], 'no code: the release');

  // a wrong code: the release; the right one: the preview, offered at once (also for "next start" apps)
  assert.deepEqual(await setPackPreview('9999'), { code: '9999', ok: false, version: 0 });
  assert.equal(inUse, file(2));
  assert.deepEqual(await setPackPreview('1234'), { code: '1234', ok: true, version: 3 });
  assert.deepEqual([sheets.pop()?.title, inUse], ['A preview of the content (3) is here.', file(3)]);
  assert.deepEqual(state().current.preview, true);
  assert.deepEqual(state().previous, { file: file(2), version: 2 });

  // the preview withdrawn on the site: back to the release
  site.preview = undefined;
  await checkPack(u, 'next-launch');
  assert.equal(inUse, file(2));
  assert.equal(state().current.file, file(2));
  assert.equal(packPreview().version, 0);

  // again (offered once a run: the code applied again offers it again), then made the release (the same version): it
  // stays, as the release
  site.preview = previewOf(3);
  await checkPack(u, 'next-launch');
  assert.deepEqual([inUse, state().current.file], [file(2), file(3)], 'offered already: at the next start');
  await setPackPreview('1234');
  assert.equal(inUse, file(3));
  site.latest = site.preview;
  site.served = site.preview.bytes;
  site.preview = undefined;
  await checkPack(u, 'ask');
  assert.deepEqual([inUse, state().current.version, state().current.preview], [file(3), 3, undefined]);

  // a preview downloaded but not shown yet ("later"), then the code is wrong: it is not taken at the next start
  site.preview = previewOf(4);
  answer = 'later';
  await checkPack(u, 'ask');
  assert.deepEqual([inUse, state().current.file], [file(3), file(4)]);
  site.code = '5678';
  await checkPack(u, 'ask');
  assert.equal(packPreview().ok, false);
  assert.equal(choosePack(builtIn), file(3));

  // the code taken away (the switch of the PackPreview block off): the release at once
  site.code = '1234';
  answer = 'now';
  await setPackPreview('1234');
  assert.equal(inUse, file(4));
  assert.deepEqual(await setPackPreview(''), { code: '', version: 0 });
  assert.equal(inUse, file(3));
  assert.equal(memory.has('cms.preview'), false);
  // without the code a preview kept is not chosen either
  assert.equal(choosePack(builtIn), file(3));
  inUse = builtIn;
  site.preview = undefined;
});

test('pack pictures: as files once, used by imageUrl', async () => {
  const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
  const boot = { format: PACK_FORMAT, app: 'pics', version: 7, made: '', site: { langs: ['en'] }, routes: [], docs: {}, media: { '2026-12/a-b1.png': png.length } };
  const file = path.join(dir, 'pics.lcp');
  fs.writeFileSync(file, makePack('pics', [['boot', JSON.stringify(boot)], ['m/2026-12/a-b1.png', png]], (b) => zlib.deflateRawSync(b), { key: packKey }));
  // an older version's files go
  fs.mkdirSync(path.join(dir, 'cache', 'cms-pack-media', 'pics-6'), { recursive: true });
  setCmsServer('https://shop.example.com');
  usePackFile(file);
  const src = '/api/cms/media/2026-12/a-b1.png';
  assert.equal(imageUrl(src), 'https://shop.example.com' + src, 'from the site until the file is there');
  for (let i = 0; i < 100 && !packedMedia(src); i++) await new Promise((r) => setTimeout(r, 10));
  const local = path.join(dir, 'cache', 'cms-pack-media', 'pics-7', '2026-12', 'a-b1.png');
  assert.equal(imageUrl(src), local);
  assert.deepEqual(new Uint8Array(fs.readFileSync(local)), png);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'cache', 'cms-pack-media')), ['pics-7']);
  assert.equal(imageUrl('/api/cms/media/2026-12/other-c2.png'), 'https://shop.example.com/api/cms/media/2026-12/other-c2.png', 'not in the pack');
  assert.equal(imageUrl('/assets/logo.png'), 'https://shop.example.com/assets/logo.png');
});

test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
