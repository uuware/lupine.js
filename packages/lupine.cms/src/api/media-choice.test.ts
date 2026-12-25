// The media of the site in a storage of the admin (Cloud storage › Where files are kept): wrong keys are said at once,
// the files are copied before it is used, and back again; a small S3 server here (path style, no signature check but
// the key id).
import test from 'node:test';
import assert from 'node:assert';
import { promises as fs } from 'fs';
import http from 'http';
import net from 'net';
import os from 'os';
import path from 'path';
import { apiCache, apiStorage, saveStorage, storageUses } from 'lupine.api';
import { appStorage } from 'lupine.api/server';
import { listMedia, readMedia, saveMedia } from './media';
import { currentStore, defineMediaStore, defineMediaUse, mediaStore } from './media-store';

const fakeS3 = async () => {
  const files = new Map<string, Buffer>();
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const u = new URL(req.url!, 'http://x');
      const key = decodeURIComponent(u.pathname.replace(/^\/bucket\/?/, ''));
      if (!/Credential=GOOD\//.test(String(req.headers.authorization))) {
        res.statusCode = 403;
        return res.end('<Error><Code>InvalidAccessKeyId</Code><Message>No such key</Message></Error>');
      }
      if (req.method === 'PUT') files.set(key, Buffer.concat(chunks));
      else if (req.method === 'DELETE') files.delete(key);
      else if (!key) {
        const prefix = u.searchParams.get('prefix') || '';
        return res.end(`<ListBucketResult>${[...files].filter(([k]) => k.startsWith(prefix)).map(([k, b]) => `<Contents><Key>${k}</Key><Size>${b.length}</Size></Contents>`).join('')}</ListBucketResult>`);
      } else if (!files.has(key)) res.statusCode = 404;
      else return res.end(req.method === 'HEAD' ? undefined : files.get(key));
      res.end();
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  return { files, url: `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`, close: () => server.close() };
};
const PNG = Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.alloc(500, 1)]);

test('the media in a storage of the admin: copied first, then used; and back', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cms-choice-'));
  const s3 = await fakeS3();
  const key = process.env.CRYPTO_KEY;
  t.after(async () => {
    s3.close();
    apiStorage.setAppSharedStorage(undefined as any);
    apiCache.set(apiCache.KEYS.APP_DATA, undefined as any);
    if (key === undefined) delete process.env.CRYPTO_KEY;
    else process.env.CRYPTO_KEY = key;
    await fs.rm(dir, { recursive: true, force: true });
  });
  process.env.CRYPTO_KEY = 'a-key-of-the-test';
  apiCache.set(apiCache.KEYS.APP_DATA, { appName: 'site', dataPath: dir } as any);
  await fs.writeFile(path.join(dir, 'config.json'), '{}');
  await appStorage.load('site', dir);
  apiStorage.setAppSharedStorage(appStorage);
  defineMediaStore(null);
  defineMediaUse();
  const use = storageUses().find((u) => u.name === 'cms-media')!;
  const settled = async () => {
    for (let i = 0; i < 200; i++) {
      const s = await use.get();
      if (!s.busy) return s;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('still busy');
  };

  const one = ((await saveMedia('one.png', PNG)) as any).file.name;
  await mediaStore().put('packs/shop/1.lcp', Buffer.from('pack'));
  assert.strictEqual((await currentStore()).kind, 'local');

  const options = { endpoint: s3.url, bucket: 'bucket', accessKeyId: 'BAD', secretAccessKey: 's', prefix: 'site1', pathStyle: 'true' };
  const storage = await saveStorage({ kind: 's3', label: 'Bucket', options });
  await assert.rejects(use.set(storage.id), /InvalidAccessKeyId/);
  assert.deepStrictEqual(await use.get(), { id: '' });

  await saveStorage({ id: storage.id, options: { ...options, accessKeyId: 'GOOD' } });
  await use.set(storage.id);
  await assert.rejects(use.set(''), /being copied/);
  assert.deepStrictEqual(await settled(), { id: storage.id });
  assert.deepStrictEqual([...s3.files.keys()].sort(), [`site1/media/${one}`, 'site1/packs/shop/1.lcp']);
  assert.strictEqual((await currentStore()).kind, 's3');
  const two = ((await saveMedia('two.png', PNG)) as any).file.name;
  assert.ok(s3.files.has(`site1/media/${two}`));
  assert.deepStrictEqual(await readMedia(one), PNG);
  assert.strictEqual((await listMedia()).length, 2);

  // back to the data folder, with what came meanwhile
  await use.set('');
  assert.deepStrictEqual(await settled(), { id: '' });
  assert.deepStrictEqual(await readMedia(two), PNG);
  assert.strictEqual((await currentStore()).kind, 'local');

  // a store of code goes first, the admin can't change it
  defineMediaStore({ ...(await currentStore()), kind: 'mine' });
  assert.strictEqual((await use.get()).busy, true);
  await assert.rejects(use.set(storage.id), /code/);
  defineMediaStore(null);
});
