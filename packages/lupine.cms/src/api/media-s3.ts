// The files of the site (media, app packs) on S3-compatible storage: AWS S3, Cloudflare R2, Aliyun OSS, Tencent COS,
// MinIO … Several servers (pods) then share them. In the api of the app:
//
//   import { useS3Media } from 'lupine.cms/s3';
//   useS3Media(); // MEDIA_S3_ENDPOINT, MEDIA_S3_BUCKET, MEDIA_S3_KEY_ID, MEDIA_S3_SECRET (.env; KEY:<app> first)
//
// Optional: MEDIA_S3_REGION (us-east-1; R2: auto), MEDIA_S3_PREFIX (a folder in the bucket: site1/), MEDIA_S3_PATH_STYLE
// (1: the bucket in the path), MEDIA_PUBLIC_URL (the bucket or its CDN: pages point there, not to the server).

import { S3Client, S3Options } from 'lupine.api/s3';
import { appEnv } from './mail';
import { defineMediaStore, MediaStore } from './media-store';

export type S3MediaOptions = S3Options & {
  /** a folder in the bucket for this site ('site1/'): keys are prefix + media/… */
  prefix?: string;
};

/** a store on S3; the options are read when it is first used (in a request: the settings of its app) */
export const s3MediaStore = (options: S3MediaOptions | (() => S3MediaOptions)): MediaStore => {
  let client: S3Client | null = null;
  let prefix = '';
  const s3 = () => {
    if (!client) {
      const o = typeof options === 'function' ? options() : options;
      prefix = (o.prefix || '').replace(/^\/+/, '');
      if (prefix && !prefix.endsWith('/')) prefix += '/';
      client = new S3Client(o);
    }
    return client;
  };
  const at = (t: string) => (t && !isNaN(Date.parse(t)) ? new Date(t).toISOString() : new Date(0).toISOString());
  return {
    kind: 's3',
    async put(key, data, o = {}) {
      return s3().put(prefix + key, data, {
        contentType: o.contentType,
        onlyNew: o.onlyNew,
        cacheControl: o.immutable ? 'public, max-age=31536000, immutable' : undefined,
      });
    },
    async get(key, range) {
      const r = await s3().get(prefix + key, range);
      return r ? { data: r.data, size: r.size, etag: r.etag } : null;
    },
    async stat(key) {
      const h = await s3().head(prefix + key);
      return h ? { key, size: h.size, at: at(h.lastModified), etag: h.etag } : null;
    },
    async delete(key) {
      await s3().delete(prefix + key);
    },
    async list(p) {
      const s = s3();
      return (await s.list(prefix + p)).map((o) => ({ key: o.key.slice(prefix.length), size: o.size, at: at(o.lastModified), etag: o.etag }));
    },
  };
};

/** the S3 settings of the .env (MEDIA_S3_…) */
export const s3MediaOptionsFromEnv = (): S3MediaOptions => {
  const need = (k: string) => {
    const v = appEnv(k);
    if (!v) throw new Error(`lupine.cms/s3: ${k} is not set`);
    return v;
  };
  const pathStyle = appEnv('MEDIA_S3_PATH_STYLE');
  return {
    endpoint: need('MEDIA_S3_ENDPOINT'),
    bucket: need('MEDIA_S3_BUCKET'),
    accessKeyId: need('MEDIA_S3_KEY_ID'),
    secretAccessKey: need('MEDIA_S3_SECRET'),
    region: appEnv('MEDIA_S3_REGION') || undefined,
    prefix: appEnv('MEDIA_S3_PREFIX') || undefined,
    pathStyle: pathStyle === undefined ? undefined : ['1', 'true', 'yes'].includes(pathStyle.toLowerCase()),
  };
};

/** the files of the site on S3 by the settings of the .env (or these options) */
export const useS3Media = (options?: S3MediaOptions) => defineMediaStore(s3MediaStore(options || s3MediaOptionsFromEnv));
