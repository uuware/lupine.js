import test from 'node:test';
import assert from 'node:assert';
import { S3Client } from 'lupine.api/s3';
import { deleteMedia, listMedia, mediaPath, mediaStat, putMedia, readMedia, saveMedia, sendMedia } from './media';
import { defineMediaStore, sendStored } from './media-store';
import { s3MediaStore } from './media-s3';

const PNG = Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.alloc(2000, 1)]);

const fakeRes = () => {
  const out: { status: number; headers: { [k: string]: string }; body: Buffer } = { status: 200, headers: {}, body: Buffer.alloc(0) };
  const res: any = {
    setHeader: (k: string, v: string) => (out.headers[k.toLowerCase()] = String(v)),
    writeHead: (s: number, h: { [k: string]: string } = {}) => {
      out.status = s;
      for (const [k, v] of Object.entries(h)) out.headers[k.toLowerCase()] = String(v);
    },
    end: (b?: Buffer) => b && (out.body = Buffer.from(b)),
  };
  return { res, out };
};
const reqOf = (headers: { [k: string]: string } = {}): any => ({ method: 'GET', headers, locals: { hostPath: { hosts: [] } } });

// a live server: S3_TEST_ENDPOINT=http://127.0.0.1:9000 S3_TEST_KEY_ID=… S3_TEST_SECRET=…
const endpoint = process.env['S3_TEST_ENDPOINT'];
test('media and packs on S3: saved, listed, read, sent with ranges and 304, deleted', { skip: !endpoint && 'S3_TEST_ENDPOINT is not set' }, async (t) => {
  const o = { endpoint: endpoint!, bucket: 'cms-test-' + Date.now().toString(36), accessKeyId: process.env['S3_TEST_KEY_ID']!, secretAccessKey: process.env['S3_TEST_SECRET']! };
  await new S3Client(o).createBucket();
  defineMediaStore(s3MediaStore({ ...o, prefix: 'site1' }));
  t.after(() => defineMediaStore(null));

  const saved = await saveMedia('Hero Picture.png', PNG);
  assert.ok('file' in saved);
  const name = (saved as any).file.name as string;
  assert.match(name, /^\d{4}-\d{2}\/hero-picture-[a-z0-9]{6}\.png$/);
  assert.strictEqual(mediaPath(name), null); // not on this computer
  assert.deepStrictEqual((await listMedia()).map((m) => m.name), [name]);
  assert.strictEqual((await mediaStat(name))?.size, PNG.length);
  assert.deepStrictEqual(await readMedia(name), PNG);
  assert.deepStrictEqual(await putMedia(name, PNG), { exists: true });
  const bad = await saveMedia('x.png', Buffer.from('<html>'));
  assert.ok('error' in bad);
  // the keys in the bucket have the prefix of the site
  assert.deepStrictEqual((await new S3Client(o).list('')).map((x) => x.key), [`site1/media/${name}`]);

  let r = fakeRes();
  assert.strictEqual(await sendMedia(reqOf(), r.res, name), true);
  assert.strictEqual(r.out.status, 200);
  assert.strictEqual(r.out.headers['content-type'], 'image/png');
  assert.strictEqual(r.out.headers['cache-control'], 'public, max-age=31536000, immutable');
  assert.deepStrictEqual(r.out.body, PNG);
  const etag = r.out.headers['etag'];
  r = fakeRes();
  await sendMedia(reqOf({ 'if-none-match': etag }), r.res, name);
  assert.strictEqual(r.out.status, 304);
  r = fakeRes();
  await sendMedia(reqOf({ range: 'bytes=8-15' }), r.res, name);
  assert.strictEqual(r.out.status, 206);
  assert.strictEqual(r.out.headers['content-range'], `bytes 8-15/${PNG.length}`);
  assert.deepStrictEqual(r.out.body, PNG.subarray(8, 16));
  r = fakeRes();
  await sendMedia(reqOf({ range: 'bytes=-10' }), r.res, name);
  assert.deepStrictEqual(r.out.body, PNG.subarray(PNG.length - 10));
  r = fakeRes();
  await sendMedia(reqOf({ range: 'bytes=99999-' }), r.res, name);
  assert.strictEqual(r.out.status, 416);
  assert.strictEqual(await sendMedia(reqOf(), fakeRes().res, '2026-01/none-aaaaaa.png'), false);

  // a pack file: the same store
  const { mediaStore } = await import('./media-store');
  await mediaStore().put('packs/shop/3.lcp', Buffer.alloc(5000, 3), { contentType: 'application/octet-stream' });
  r = fakeRes();
  await sendStored(reqOf({ range: 'bytes=4000-' }), r.res, 'packs/shop/3.lcp', { contentType: 'application/octet-stream' });
  assert.strictEqual(r.out.status, 206);
  assert.strictEqual(r.out.body.length, 1000);
  assert.deepStrictEqual((await mediaStore().list('packs/')).map((x) => x.key), ['packs/shop/3.lcp']);
  await mediaStore().delete('packs/shop/3.lcp');

  assert.strictEqual(await deleteMedia(name), true);
  assert.strictEqual(await deleteMedia(name), false);
  assert.deepStrictEqual(await listMedia(), []);
});
