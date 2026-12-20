import { describe, it, before } from 'node:test';
import * as assert from 'node:assert/strict';
import { S3Client, signV4 } from './index';

describe('S3 signature V4', () => {
  it('the example of the AWS documentation (GET object with a range)', () => {
    const h = signV4({
      method: 'GET',
      url: new URL('https://examplebucket.s3.amazonaws.com/test.txt'),
      headers: { range: 'bytes=0-9' },
      payloadHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      region: 'us-east-1',
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      now: new Date('2013-05-24T00:00:00Z'),
    });
    assert.equal(
      h.authorization,
      'AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41'
    );
  });

  it('the example of the AWS documentation (list with a query)', () => {
    const h = signV4({
      method: 'GET',
      url: new URL('https://examplebucket.s3.amazonaws.com/?max-keys=2&prefix=J'),
      headers: {},
      payloadHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      region: 'us-east-1',
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      now: new Date('2013-05-24T00:00:00Z'),
    });
    assert.match(h.authorization, /Signature=34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7$/);
  });

  it('addresses: the bucket in the host name or in the path', () => {
    const o = { bucket: 'site', accessKeyId: 'k', secretAccessKey: 's' };
    assert.equal(new S3Client({ ...o, endpoint: 'https://s3.eu-west-1.amazonaws.com' }).url('media/a b.jpg').href, 'https://site.s3.eu-west-1.amazonaws.com/media/a%20b.jpg');
    assert.equal(new S3Client({ ...o, endpoint: 'http://127.0.0.1:9000' }).url('media/x.jpg').href, 'http://127.0.0.1:9000/site/media/x.jpg');
    assert.equal(new S3Client({ ...o, endpoint: 'https://r2.example.com', pathStyle: true }).url('').href, 'https://r2.example.com/site');
  });
});

// a live server: S3_TEST_ENDPOINT=http://127.0.0.1:9000 S3_TEST_KEY_ID=… S3_TEST_SECRET=… (MinIO)
const endpoint = process.env['S3_TEST_ENDPOINT'];
describe('S3Client (live)', { skip: !endpoint && 'S3_TEST_ENDPOINT is not set' }, () => {
  const s3 = new S3Client({
    endpoint: endpoint || 'http://x',
    bucket: 'lupine-test-' + Date.now().toString(36),
    accessKeyId: process.env['S3_TEST_KEY_ID'] || 'x',
    secretAccessKey: process.env['S3_TEST_SECRET'] || 'x',
  });
  before(() => s3.createBucket());

  it('put, head, get (a range), list, delete', async () => {
    const data = Buffer.from('hello, storage of ünïcode');
    assert.equal(await s3.put('media/2026-12/a b+c.txt', data, { contentType: 'text/plain', cacheControl: 'public, max-age=31536000, immutable' }), true);
    assert.equal(await s3.put('media/2026-12/a b+c.txt', data, { onlyNew: true }), false);
    await s3.put('packs/app/1.lcp', Buffer.alloc(3000, 7));
    const h = await s3.head('media/2026-12/a b+c.txt');
    assert.equal(h?.size, data.length);
    const g = await s3.get('media/2026-12/a b+c.txt');
    assert.equal(g?.data.toString(), data.toString());
    assert.equal(g?.contentType, 'text/plain');
    const part = await s3.get('packs/app/1.lcp', { start: 1000, end: 1999 });
    assert.equal(part?.data.length, 1000);
    assert.equal(part?.size, 3000);
    assert.equal(await s3.get('media/none.txt'), null);
    assert.equal(await s3.head('media/none.txt'), null);
    assert.deepEqual((await s3.list('media/')).map((o) => o.key), ['media/2026-12/a b+c.txt']);
    assert.equal((await s3.list('')).length, 2);
    await s3.delete('media/2026-12/a b+c.txt');
    assert.equal(await s3.head('media/2026-12/a b+c.txt'), null);
    await s3.delete('packs/app/1.lcp');
  });

  it('a list over pages', async () => {
    for (let i = 0; i < 3; i++) await s3.put(`many/${i}.txt`, Buffer.from(String(i)));
    const all = await (s3 as any).list('many/');
    assert.equal(all.length, 3);
    for (const o of all) await s3.delete(o.key);
  });
});
