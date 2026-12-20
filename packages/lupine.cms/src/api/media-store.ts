// Where the files of the site are kept: the media (media/2026-12/hero-x7k2pq.jpg) and the packs of the apps
// (packs/<app>/<version>.lcp). By default the data folder of the app (cms-media/…, cms-packs/…, as always); several
// servers (pods) share one store: a shared volume as the data folder, or an object storage (lupine.cms/s3, or a store
// of your own: defineMediaStore). Files never change under their names, so a CDN may keep them for good.

import { mkdirSync, promises as fs } from 'fs';
import path from 'path';
import { ServerResponse } from 'http';
import { apiCache, ApiHelper, defaultServerContentType, resolveSafePath, ServerRequest, setSafeCorsHeaders } from 'lupine.api';
import { appEnv } from './mail';

export interface StoredFile {
  /** media/2026-12/hero-x7k2pq.jpg */
  key: string;
  size: number;
  /** ISO time */
  at: string;
  etag?: string;
}

export interface MediaStore {
  /** 'local', 's3' … */
  kind: string;
  /** writes a file; onlyNew: not over one that is there (false) */
  put(key: string, data: Buffer, o?: { contentType?: string; onlyNew?: boolean; immutable?: boolean }): Promise<boolean>;
  /** a file, or the bytes start..end (both in) of it; size: of the whole file */
  get(key: string, range?: { start: number; end: number }): Promise<{ data: Buffer; size: number; etag?: string } | null>;
  stat(key: string): Promise<StoredFile | null>;
  delete(key: string): Promise<void>;
  /** the files whose keys start with prefix ('media/', 'packs/app/') */
  list(prefix: string): Promise<StoredFile[]>;
  /** the file on this computer (the local store): sent by the server itself */
  localPath?(key: string): string | null;
}

const KEY = /^(media|packs)\/[a-z0-9][a-z0-9_./-]*$/i;

/** the files in the data folder of the app: media/… in cms-media/…, packs/… in cms-packs/… */
export const localMediaStore = (): MediaStore => {
  const made = new Set<string>();
  const rootOf = (area: string) => {
    const dir = path.join(apiCache.getAppData().dataPath, `cms-${area}`);
    if (!made.has(dir)) {
      mkdirSync(dir, { recursive: true });
      made.add(dir);
    }
    return dir;
  };
  const pathOf = (key: string) => {
    if (!KEY.test(key) || key.includes('..')) return null;
    const i = key.indexOf('/');
    return resolveSafePath(rootOf(key.slice(0, i)), key.slice(i + 1), { allowRoot: false }) || null;
  };
  /** the folders of a key first (a path is checked against folders that are there) */
  const pathMade = async (key: string) => {
    if (!KEY.test(key) || key.includes('..')) return null;
    const i = key.indexOf('/');
    const rest = key.slice(i + 1);
    if (rest.includes('/')) await fs.mkdir(path.join(rootOf(key.slice(0, i)), path.dirname(rest)), { recursive: true });
    return pathOf(key);
  };
  return {
    kind: 'local',
    localPath: pathOf,
    async put(key, data, o = {}) {
      const file = await pathMade(key);
      if (!file) throw new Error(`Not a name of a file: ${key}`);
      if (o.onlyNew) {
        try {
          await fs.writeFile(file, data, { flag: 'wx' });
          return true;
        } catch (e: any) {
          if (e?.code === 'EEXIST') return false;
          throw e;
        }
      }
      await fs.writeFile(file + '.new', data);
      await fs.rename(file + '.new', file);
      return true;
    },
    async get(key, range) {
      const file = pathOf(key);
      const st = file ? await fs.stat(file).catch(() => null) : null;
      if (!file || !st?.isFile()) return null;
      if (!range) return { data: await fs.readFile(file), size: st.size };
      const h = await fs.open(file, 'r');
      try {
        const len = Math.max(0, Math.min(range.end, st.size - 1) - range.start + 1);
        const data = Buffer.alloc(len);
        await h.read(data, 0, len, range.start);
        return { data, size: st.size };
      } finally {
        await h.close();
      }
    },
    async stat(key) {
      const file = pathOf(key);
      const st = file ? await fs.stat(file).catch(() => null) : null;
      return st?.isFile() ? { key, size: st.size, at: st.mtime.toISOString() } : null;
    },
    async delete(key) {
      const file = pathOf(key);
      if (file) await fs.rm(file, { force: true });
    },
    async list(prefix) {
      const area = prefix.split('/')[0];
      if (area !== 'media' && area !== 'packs') return [];
      const root = rootOf(area);
      const out: StoredFile[] = [];
      const walk = async (dir: string, rel: string) => {
        for (const e of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
          const r = rel ? `${rel}/${e.name}` : e.name;
          if (e.isDirectory()) await walk(path.join(dir, e.name), r);
          else if (e.isFile() && !e.name.endsWith('.new')) {
            const key = `${area}/${r}`;
            if (!key.startsWith(prefix)) continue;
            const st = await fs.stat(path.join(dir, e.name)).catch(() => null);
            if (st) out.push({ key, size: st.size, at: st.mtime.toISOString() });
          }
        }
      };
      await walk(root, '');
      return out;
    },
  };
};

let store: MediaStore | null = null;
/** the store of the files of the site (lupine.cms/s3: useS3Media) */
export const defineMediaStore = (s: MediaStore | null) => (store = s);
export const mediaStore = (): MediaStore => (store ??= localMediaStore());

/** MEDIA_PUBLIC_URL: the address of the media on a bucket or a CDN of their own (https://media.example.com: its
 * media/… is that of the store); pages name the files there, not on the server */
export const mediaPublicUrl = () => (appEnv('MEDIA_PUBLIC_URL') || '').trim().replace(/\/+$/, '');

/** the type of a file by its extension */
export const contentTypeOf = (key: string) => defaultServerContentType[path.extname(key).slice(1).toLowerCase()] || 'application/octet-stream';

/**
 * Sends a file of the store: the local one as files are (ranges, ETag, 304), another one read from it (ranges by the
 * store, ETag, 304). immutable: a file that never changes under its name (media): a year, CDNs keep it.
 */
export const sendStored = async (req: ServerRequest, res: ServerResponse, key: string, o: { contentType?: string; immutable?: boolean } = {}): Promise<boolean> => {
  const s = mediaStore();
  const local = s.localPath?.(key);
  if (local !== undefined) {
    if (!local || !(await fs.stat(local).catch(() => null))?.isFile()) return false;
    await ApiHelper.sendFile(req, res, local, o.contentType, { immutable: o.immutable });
    return true;
  }
  const st = await s.stat(key);
  if (!st) return false;
  setSafeCorsHeaders(req, res, false);
  const type = o.contentType || contentTypeOf(key);
  res.setHeader('Content-Type', type);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (type === 'image/svg+xml') res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
  res.setHeader('Cache-Control', o.immutable ? 'public, max-age=31536000, immutable' : 'public, max-age=86400');
  res.setHeader('Accept-Ranges', 'bytes');
  const etag = st.etag || `W/"${st.size.toString(16)}-${Date.parse(st.at).toString(16)}"`;
  res.setHeader('ETag', etag);
  const inm = String(req.headers['if-none-match'] || '');
  if (inm && inm.split(',').some((t) => t.trim().replace(/^W\//, '') === etag.replace(/^W\//, ''))) {
    res.writeHead(304);
    res.end();
    return true;
  }
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || '').trim());
  if (m && (m[1] || m[2])) {
    const start = m[1] ? Number(m[1]) : Math.max(0, st.size - Number(m[2]));
    const end = m[1] && m[2] ? Math.min(Number(m[2]), st.size - 1) : st.size - 1;
    if (start >= st.size || end < start) {
      res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
      res.end();
      return true;
    }
    const part = await s.get(key, { start, end });
    if (!part) return false;
    res.writeHead(206, { 'Content-Range': `bytes ${start}-${start + part.data.length - 1}/${st.size}`, 'Content-Length': String(part.data.length) });
    res.end(req.method === 'HEAD' ? undefined : part.data);
    return true;
  }
  const all = await s.get(key);
  if (!all) return false;
  res.writeHead(200, { 'Content-Length': String(all.data.length) });
  res.end(req.method === 'HEAD' ? undefined : all.data);
  return true;
};

