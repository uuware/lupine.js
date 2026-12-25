// A small client of S3-compatible storage: AWS S3, Cloudflare R2, Aliyun OSS, Tencent COS, MinIO, Backblaze B2 …
// Signature V4 with node's crypto (no SDK). Import it from 'lupine.api/s3': a server that doesn't use it doesn't bundle it.
//
//   const s3 = new S3Client({ endpoint: 'https://s3.eu-west-1.amazonaws.com', region: 'eu-west-1', bucket: 'my-site',
//     accessKeyId: process.env.S3_KEY_ID!, secretAccessKey: process.env.S3_SECRET! });
//   await s3.put('media/2026-12/a.jpg', bytes, { contentType: 'image/jpeg' });

import crypto from 'crypto';
import * as fs from 'fs/promises';

export interface S3Options {
  /** https://s3.<region>.amazonaws.com, https://<account>.r2.cloudflarestorage.com, https://oss-cn-hangzhou.aliyuncs.com,
   * https://cos.ap-shanghai.myqcloud.com, http://127.0.0.1:9000 (MinIO) */
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** us-east-1 by default; R2: auto */
  region?: string;
  /** the bucket in the path (http://host/bucket/key) instead of the host name (https://bucket.host/key). Default: in
   * the path for an address with a port or an IP (MinIO), else in the host name (AWS, OSS, COS, R2) */
  pathStyle?: boolean;
  /** a token of temporary keys (STS) */
  sessionToken?: string;
  /** ms, 30 s by default */
  timeout?: number;
}

export interface S3Object {
  key: string;
  size: number;
  etag: string;
  /** ISO time */
  lastModified: string;
}

export class S3Error extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

const EMPTY_HASH = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const hmac = (key: crypto.BinaryLike, data: string) => crypto.createHmac('sha256', key).update(data).digest();
const sha256 = (data: crypto.BinaryLike) => crypto.createHash('sha256').update(data).digest('hex');
/** encodeURIComponent of RFC 3986 (also ! ' ( ) *) */
export const uriEncode = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());

/**
 * Signs a request (AWS Signature Version 4): adds x-amz-date, x-amz-content-sha256, host and authorization to headers.
 * url: its path already encoded; headers: names in lower case.
 */
export const signV4 = (o: {
  method: string;
  url: URL;
  headers: { [name: string]: string };
  payloadHash: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
  service?: string;
  now?: Date;
}) => {
  const service = o.service || 's3';
  const amzDate = (o.now || new Date()).toISOString().replace(/[:-]|\.\d{3}/g, '');
  const day = amzDate.slice(0, 8);
  const h = o.headers;
  h['host'] = o.url.host;
  h['x-amz-date'] = amzDate;
  h['x-amz-content-sha256'] = o.payloadHash;
  if (o.sessionToken) h['x-amz-security-token'] = o.sessionToken;
  const names = Object.keys(h).sort();
  const canonicalHeaders = names.map((n) => `${n}:${String(h[n]).trim().replace(/\s+/g, ' ')}\n`).join('');
  const signedHeaders = names.join(';');
  const query = [...o.url.searchParams.entries()]
    .map(([k, v]) => [uriEncode(k), uriEncode(v)])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');
  const canonical = [o.method, o.url.pathname || '/', query, canonicalHeaders, signedHeaders, o.payloadHash].join('\n');
  const scope = `${day}/${o.region}/${service}/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n');
  const key = hmac(hmac(hmac(hmac('AWS4' + o.secretAccessKey, day), o.region), service), 'aws4_request');
  const signature = crypto.createHmac('sha256', key).update(toSign).digest('hex');
  h['authorization'] = `AWS4-HMAC-SHA256 Credential=${o.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  return h;
};

const xmlText = (s: string) =>
  s.replace(/&(lt|gt|quot|apos|amp|#(\d+)|#x([0-9a-f]+));/gi, (_m, n, d, x) =>
    d ? String.fromCodePoint(Number(d)) : x ? String.fromCodePoint(parseInt(x, 16)) : ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' } as any)[n.toLowerCase()]
  );
const tag = (xml: string, name: string) => {
  const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(xml);
  return m ? xmlText(m[1]) : '';
};

export class S3Client {
  private base: URL;
  private pathStyle: boolean;
  readonly region: string;

  constructor(private o: S3Options) {
    if (!o.endpoint || !o.bucket || !o.accessKeyId || !o.secretAccessKey) throw new Error('S3: endpoint, bucket, accessKeyId and secretAccessKey are needed');
    this.base = new URL(o.endpoint.replace(/\/+$/, ''));
    this.region = o.region || 'us-east-1';
    this.pathStyle = o.pathStyle ?? (!!this.base.port || /^(\d+\.){3}\d+$|^\[|^localhost$/.test(this.base.hostname));
  }

  /** the address of a key (encoded), with a query */
  url(key: string, query: { [k: string]: string } = {}) {
    // the address would lose them (a/../b is b): another key than the one that was meant
    if (key.split('/').some((part) => part === '.' || part === '..')) throw new Error(`S3: not a key: ${key}`);
    const path = key ? '/' + key.split('/').map(uriEncode).join('/') : '';
    const u = this.pathStyle
      ? new URL(`${this.base.protocol}//${this.base.host}${this.base.pathname.replace(/\/$/, '')}/${this.o.bucket}${path}`)
      : new URL(`${this.base.protocol}//${this.o.bucket}.${this.base.host}${this.base.pathname.replace(/\/$/, '')}${path || '/'}`);
    for (const [k, v] of Object.entries(query)) u.searchParams.set(k, v);
    return u;
  }

  private async send(method: string, key: string, o: { query?: { [k: string]: string }; headers?: { [k: string]: string }; body?: Buffer; timeout?: number } = {}) {
    const url = this.url(key, o.query);
    const headers: { [k: string]: string } = {};
    for (const [k, v] of Object.entries(o.headers || {})) headers[k.toLowerCase()] = v;
    if (o.body) headers['content-length'] = String(o.body.length);
    signV4({
      method,
      url,
      headers,
      payloadHash: o.body ? sha256(o.body) : EMPTY_HASH,
      region: this.region,
      accessKeyId: this.o.accessKeyId,
      secretAccessKey: this.o.secretAccessKey,
      sessionToken: this.o.sessionToken,
    });
    delete headers['host'];
    return fetch(url, { method, headers, body: o.body ? new Uint8Array(o.body) : undefined, signal: AbortSignal.timeout(o.timeout ?? this.o.timeout ?? 30000) });
  }

  private async fail(res: Response, what: string): Promise<never> {
    const text = await res.text().catch(() => '');
    const code = tag(text, 'Code') || String(res.status);
    throw new S3Error(res.status, code, `S3 ${what}: ${res.status} ${code}${tag(text, 'Message') ? ' ' + tag(text, 'Message') : ''}`);
  }

  /** writes an object; onlyNew: not when the key is there already (false) */
  async put(key: string, body: Buffer, o: { contentType?: string; cacheControl?: string; onlyNew?: boolean } = {}): Promise<boolean> {
    if (o.onlyNew && (await this.head(key))) return false;
    const headers: { [k: string]: string } = { 'content-type': o.contentType || 'application/octet-stream' };
    if (o.cacheControl) headers['cache-control'] = o.cacheControl;
    const res = await this.send('PUT', key, { headers, body });
    if (!res.ok) await this.fail(res, `put ${key}`);
    await res.arrayBuffer().catch(() => undefined);
    return true;
  }

  /** an object (range: bytes start..end, both in), or null */
  async get(key: string, range?: { start: number; end?: number }) {
    const headers: { [k: string]: string } = {};
    if (range) headers['range'] = `bytes=${range.start}-${range.end ?? ''}`;
    const res = await this.send('GET', key, { headers });
    if (res.status === 404) {
      await res.arrayBuffer().catch(() => undefined);
      return null;
    }
    if (!res.ok) await this.fail(res, `get ${key}`);
    const data = Buffer.from(await res.arrayBuffer());
    const total = /\/(\d+)$/.exec(res.headers.get('content-range') || '');
    return {
      data,
      /** the size of the whole object */
      size: total ? Number(total[1]) : data.length,
      etag: res.headers.get('etag') || '',
      lastModified: res.headers.get('last-modified') || '',
      contentType: res.headers.get('content-type') || '',
    };
  }

  /** size, etag, time of an object, or null */
  async head(key: string): Promise<{ size: number; etag: string; lastModified: string } | null> {
    const res = await this.send('HEAD', key);
    if (res.status === 404) return null;
    if (!res.ok) await this.fail(res, `head ${key}`);
    return { size: Number(res.headers.get('content-length') || 0), etag: res.headers.get('etag') || '', lastModified: res.headers.get('last-modified') || '' };
  }

  async delete(key: string): Promise<void> {
    const res = await this.send('DELETE', key);
    if (!res.ok && res.status !== 404) await this.fail(res, `delete ${key}`);
    await res.arrayBuffer().catch(() => undefined);
  }

  /** the objects whose keys start with prefix (all pages) */
  async list(prefix = ''): Promise<S3Object[]> {
    const out: S3Object[] = [];
    let token = '';
    for (;;) {
      const query: { [k: string]: string } = { 'list-type': '2', prefix };
      if (token) query['continuation-token'] = token;
      const res = await this.send('GET', '', { query });
      if (!res.ok) await this.fail(res, `list ${prefix}`);
      const xml = await res.text();
      for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
        out.push({ key: tag(m[1], 'Key'), size: Number(tag(m[1], 'Size') || 0), etag: tag(m[1], 'ETag'), lastModified: tag(m[1], 'LastModified') });
      }
      token = tag(xml, 'IsTruncated') === 'true' ? tag(xml, 'NextContinuationToken') : '';
      if (!token) return out;
    }
  }

  /**
   * writes a file of the disk: in one request up to partSize (16 MB), else in parts of that size (multipart upload;
   * a failed one is aborted). Large backups go so, without being in memory at once.
   */
  async putFile(key: string, file: string, o: { contentType?: string; partSize?: number } = {}): Promise<void> {
    const partSize = Math.max(5 * 1024 * 1024, o.partSize || 16 * 1024 * 1024);
    const h = await fs.open(file, 'r');
    try {
      const size = (await h.stat()).size;
      const read = async (start: number, len: number) => {
        const b = Buffer.alloc(len);
        const { bytesRead } = await h.read(b, 0, len, start);
        if (bytesRead !== len) throw new Error(`S3 put ${key}: the file changed`);
        return b;
      };
      if (size <= partSize) {
        await this.put(key, await read(0, size), { contentType: o.contentType });
        return;
      }
      const headers = { 'content-type': o.contentType || 'application/octet-stream' };
      const started = await this.send('POST', key, { query: { uploads: '' }, headers });
      if (!started.ok) await this.fail(started, `start ${key}`);
      const uploadId = tag(await started.text(), 'UploadId');
      if (!uploadId) throw new Error(`S3 put ${key}: no UploadId`);
      try {
        const etags: string[] = [];
        for (let n = 1, start = 0; start < size; n++, start += partSize) {
          const body = await read(start, Math.min(partSize, size - start));
          let res: Response | null = null;
          for (let tries = 0; tries < 3; tries++) {
            res = await this.send('PUT', key, { query: { partNumber: String(n), uploadId }, body, timeout: 300000 }).catch(() => null);
            if (res?.ok) break;
          }
          if (!res?.ok) return res ? await this.fail(res, `part ${n} of ${key}`) : Promise.reject(new Error(`S3 part ${n} of ${key}: network error`));
          etags.push(res.headers.get('etag') || '');
          await res.arrayBuffer().catch(() => undefined);
        }
        const xml = `<CompleteMultipartUpload>${etags.map((e, i) => `<Part><PartNumber>${i + 1}</PartNumber><ETag>${e}</ETag></Part>`).join('')}</CompleteMultipartUpload>`;
        const done = await this.send('POST', key, { query: { uploadId }, body: Buffer.from(xml), headers: { 'content-type': 'application/xml' }, timeout: 300000 });
        const text = await done.text();
        // an error can come with 200 (the body says it)
        if (!done.ok || /<Error>/.test(text)) throw new S3Error(done.status, tag(text, 'Code') || String(done.status), `S3 complete ${key}: ${tag(text, 'Message') || done.status}`);
      } catch (e) {
        await this.send('DELETE', key, { query: { uploadId } }).then((r) => r.arrayBuffer()).catch(() => undefined);
        throw e;
      }
    } finally {
      await h.close();
    }
  }

  /** an object into a file, in parts of partSize (16 MB); false: there is none */
  async getFile(key: string, file: string, o: { partSize?: number } = {}): Promise<boolean> {
    const partSize = o.partSize || 16 * 1024 * 1024;
    const h = await fs.open(file, 'w', 0o600);
    try {
      for (let start = 0, size = Infinity; start < size; ) {
        const part = await this.get(key, { start, end: start + partSize - 1 });
        if (!part) return false;
        size = part.size;
        await h.write(part.data, 0, part.data.length, start);
        start += part.data.length;
        if (!part.data.length) break;
      }
      return true;
    } finally {
      await h.close();
    }
  }

  /** makes the bucket (a test server); one that is there already is fine */
  async createBucket(): Promise<void> {
    const res = await this.send('PUT', '');
    if (!res.ok && res.status !== 409) await this.fail(res, 'create bucket');
    await res.arrayBuffer().catch(() => undefined);
  }
}
