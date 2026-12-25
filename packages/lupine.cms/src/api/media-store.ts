// Where the files of the site are kept: the media (media/2026-12/hero-x7k2pq.jpg) and the packs of the apps
// (packs/<app>/<version>.lcp), and the private files of records (private/…, private-files.ts: a bucket must not give
// those to the public). By default the data folder of the app (cms-media/…, cms-packs/…, as always); several
// servers (pods) share one store: a shared volume as the data folder, or an object storage (lupine.cms/s3, or a store
// of your own: defineMediaStore), or a storage that the admin added (Admin › Cloud storage › Where files are kept: the
// files are copied there first). Files never change under their names, so a CDN may keep them for good.

import { mkdirSync, promises as fs } from 'fs';
import path from 'path';
import { ServerResponse } from 'http';
import { apiCache, ApiHelper, apiStorage, defaultServerContentType, defineStorageUse, getStorage, resolveSafePath, s3OptionsOf, ServerRequest, setSafeCorsHeaders } from 'lupine.api';
import { appEnv } from './mail';
import { s3MediaStore } from './media-s3';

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

const AREAS = ['media', 'packs', 'private'];
const KEY = /^(media|packs|private)\/[a-z0-9][a-z0-9_./-]*$/i;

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
      if (!AREAS.includes(area)) return [];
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
/** the store of the files of the site (lupine.cms/s3: useS3Media): it goes before the one of the admin */
export const defineMediaStore = (s: MediaStore | null) => (store = s);

// ---- a storage of the admin (Admin › Cloud storage): its id in the settings of the app

const CHOICE = 'storage-use:cms-media';
/** how long a process goes on with the choice it knows */
const CHOICE_MS = 3000;
const local = localMediaStore();
const settings = () => {
  try {
    return apiStorage.getAppSharedStorage();
  } catch {
    return null; // no server (tests)
  }
};
const appName = () => apiCache.getAppData()?.appName || '';
const known = new Map<string, { at: number; store: MediaStore }>();
const opened = new Map<string, { as: string; store: MediaStore }>();
/** the store of a storage ('': the data folder) */
const storeOf = async (id: string): Promise<MediaStore> => {
  if (!id) return local;
  const s = await getStorage(id);
  if (!s) throw new Error('The storage of the media is not there any more (Admin › Cloud storage)');
  const o = s3OptionsOf(s);
  const as = JSON.stringify(o);
  const have = opened.get(id);
  if (have?.as === as) return have.store;
  const made = s3MediaStore(o);
  opened.set(id, { as, store: made });
  return made;
};
const choice = async () => (await settings()?.get(appName(), CHOICE)) || '';
/** where the files are now: of code, of the admin, the data folder */
export const currentStore = async (): Promise<MediaStore> => {
  if (store) return store;
  const app = appName();
  const have = known.get(app);
  if (have && Date.now() - have.at < CHOICE_MS) return have.store;
  const now = await storeOf(await choice());
  known.set(app, { at: Date.now(), store: now });
  return now;
};
/** the current store, whichever it is at each call */
const chosen: MediaStore = {
  kind: 'chosen',
  put: async (...a) => (await currentStore()).put(...a),
  get: async (...a) => (await currentStore()).get(...a),
  stat: async (...a) => (await currentStore()).stat(...a),
  delete: async (...a) => (await currentStore()).delete(...a),
  list: async (...a) => (await currentStore()).list(...a),
};
export const mediaStore = (): MediaStore => store || chosen;

type Copying = { to: string; done: number; total: number; at: number; error?: string };
const COPYING = 'cms-media-copy';
/** a process that stopped while it copied: after this it isn't going on any more */
const COPY_LOST_MS = 10 * 60000;
const copying = async (): Promise<Copying | null> => {
  const v = await apiStorage.getTemp(COPYING).catch(() => undefined);
  return v ? JSON.parse(v) : null;
};

/** the files of one store into another: those that aren't there yet (by their size); how many were copied */
export const copyStore = async (from: MediaStore, to: MediaStore, tell?: (done: number, total: number) => void) => {
  const all = async (s: MediaStore) => (await Promise.all(AREAS.map((a) => s.list(`${a}/`)))).flat();
  const files = await all(from);
  const there = new Map((await all(to)).map((f) => [f.key, f.size]));
  const left = files.filter((f) => there.get(f.key) !== f.size);
  let next = 0;
  let done = 0;
  const one = async () => {
    while (next < left.length) {
      const f = left[next++];
      const got = await from.get(f.key);
      // (deleted meanwhile: not there any more)
      if (got) await to.put(f.key, got.data, { contentType: contentTypeOf(f.key), immutable: f.key.startsWith('media/') });
      tell?.(++done, left.length);
    }
  };
  await Promise.all([one(), one(), one(), one()]);
  return done;
};

/** the media and app packs go to another storage: copied first, then used; copied again, what came meanwhile */
const moveTo = async (id: string, from: MediaStore, to: MediaStore) => {
  const say = (c: Partial<Copying>) => apiStorage.setTemp(COPYING, JSON.stringify({ to: id, done: 0, total: 0, at: Date.now(), ...c }), 24 * 3600);
  let told = 0;
  const tell = (done: number, total: number) => {
    if (Date.now() - told < 1000) return;
    told = Date.now();
    say({ done, total });
  };
  say({});
  try {
    await copyStore(from, to, tell);
    const s = settings()!;
    s.set(appName(), CHOICE, id || undefined);
    await s.save(appName());
    known.delete(appName());
    // the other processes know it a moment later
    await new Promise((r) => setTimeout(r, CHOICE_MS + 1000));
    await copyStore(from, to, tell);
    apiStorage.setTemp(COPYING, undefined);
  } catch (e: any) {
    console.error(`cms media to ${id || 'the data folder'}: ${e?.stack || e}`);
    say({ error: String(e?.message || e).slice(0, 300) });
  }
};

/** in Admin › Cloud storage: where the media are (CmsApi) */
export const defineMediaUse = () =>
  defineStorageUse({
    name: 'cms-media',
    label: 'Media and app packs of the CMS',
    none: 'The data folder of the server',
    hint: 'In a bucket (S3) several servers share them. With MEDIA_PUBLIC_URL pages name the files at that address: it has to be the one of the bucket.',
    kinds: ['s3'],
    get: async () => {
      if (store) return { id: '', note: "The server's code chooses it (defineMediaStore, useS3Media)", busy: true };
      const c = await copying();
      const id = await choice();
      if (c?.error) return { id, note: `Not all files were copied: ${c.error}` };
      if (c && Date.now() - c.at < COPY_LOST_MS) return { id, note: c.total ? `Copying: ${c.done} of ${c.total} files` : 'Copying the files …', busy: true };
      return { id };
    },
    set: async (id) => {
      if (store) throw new Error("The server's code chooses the storage of the media");
      const c = await copying();
      if (c && !c.error && Date.now() - c.at < COPY_LOST_MS) throw new Error('The files are being copied: wait until it is done');
      if (id === (await choice())) return;
      // (wrong keys, no such bucket: said now)
      const to = await storeOf(id);
      await to.list('media/');
      void moveTo(id, await currentStore(), to);
    },
  });

/** MEDIA_PUBLIC_URL: the address of the media on a bucket or a CDN of their own (https://media.example.com: its
 * media/… is that of the store); pages name the files there, not on the server */
export const mediaPublicUrl = () => (appEnv('MEDIA_PUBLIC_URL') || '').trim().replace(/\/+$/, '');

/** the type of a file by its extension */
export const contentTypeOf = (key: string) => defaultServerContentType[path.extname(key).slice(1).toLowerCase()] || 'application/octet-stream';

/**
 * Sends a file of the store: the local one as files are (ranges, ETag, 304), another one read from it (ranges by the
 * store, ETag, 304). immutable: a file that never changes under its name (media): a year, CDNs keep it.
 */
export const sendStored = async (req: ServerRequest, res: ServerResponse, key: string, o: { contentType?: string; immutable?: boolean; private?: boolean } = {}): Promise<boolean> => {
  const s = await currentStore();
  const file = o.private ? undefined : s.localPath?.(key);
  if (file !== undefined) {
    if (!file || !(await fs.stat(file).catch(() => null))?.isFile()) return false;
    await ApiHelper.sendFile(req, res, file, o.contentType, { immutable: o.immutable });
    return true;
  }
  const st = await s.stat(key);
  if (!st) return false;
  setSafeCorsHeaders(req, res, false);
  const type = o.contentType || contentTypeOf(key);
  res.setHeader('Content-Type', type);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (type === 'image/svg+xml') res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
  res.setHeader('Cache-Control', o.private ? 'private, max-age=3600' : o.immutable ? 'public, max-age=31536000, immutable' : 'public, max-age=86400');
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

