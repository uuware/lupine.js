// The packs of the apps, released on the site: an app asks a while after it started whether there is a newer one (GET
// /api/cms/app/update), downloads it in parts (GET /api/cms/app/pack/<app>/<version>, with Range: an interrupted
// download goes on), checks it and uses it, then or at its next start (render/pack-update.ts). For each app: its
// versions (the setting app-packs:<app>) and their files (cms-packs/<app>/<version>.lcp, which never change).
//
// Made here (buildAppPack: the pages published now, with the options of the app) or by lupine-cms app-pack build and
// released (putAppPack). A version may be withdrawn (apps that have it keep it), deleted (its file goes) or be a preview
// (only apps that give the preview code of the app get it, until it is made the release). A rollback releases the pages
// of an older version as a new one (apps only take newer versions). Kept: the files of the last 10 releases, those that
// devices use and the previews newer than the release; the others go (their records stay). Counted: downloads by day,
// and the devices that use each version or can't read it (another key, or an older lupine.cms).

import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { sharedLimit } from 'lupine.api';
import { makePack, packHead, readPack } from '../static/pack.mjs';
import { changed, db } from './db';
import { appEnv } from './mail';
import { accessOf, isObject, PageDoc, SiteInfo } from '../shared/model';
import { PACK_FORMAT, PackBoot, PagePlan } from '../shared/page-parts';
import { errorsOf, validateDoc } from '../shared/validate';
import { changeSetting, getSetting, publishedSet, setSetting } from './store';
import { appPackEntries, AppPackQuery } from './app-pack';
import { keepPlans, plansOf } from './page-plans';
import { readMedia } from './media';
import { mediaStore } from './media-store';
import type { CmsUser } from './route';

export interface AppPackVersion {
  version: number;
  sha256: string;
  size: number;
  /** when it was made (ISO) and released, and by whom */
  made: string;
  at: string;
  by: string;
  /** not given to apps any more (a mistake): the next older one is the latest */
  withdrawn?: boolean;
  /** made here (admin), by lupine-cms (cli), a file released in the designer (file), or the pages of from again */
  how?: 'admin' | 'cli' | 'file' | 'rollback';
  from?: number;
  /** what changed, for the editors */
  note?: string;
  /** its docs, pictures and languages */
  pages?: number;
  media?: number;
  langs?: string[];
  /** which key it is made with (keyIdOf; '' none): apps read only packs of the key they were built with */
  keyId?: string;
  /** only for apps with the preview code, until it is made the release */
  preview?: boolean;
  /** its file went: deleted by an editor, or not kept any more (the newest releases are kept) */
  deleted?: { at: string; by: string };
  pruned?: string;
}
export interface AppPackOptions {
  include?: string[];
  exclude?: string[];
  langs?: string[];
  media?: boolean;
}
export interface AppPackInfo {
  app: string;
  versions: AppPackVersion[];
  /** the oldest version an app may go on using: one older takes the latest at once (no "next start") */
  min?: number;
  /** @deprecated the devices are in the table cms_app_device (moved there) */
  seen?: { [device: string]: { v: number; at: number; c?: number; p?: 1 } };
  /** what goes into a pack made here (the pages, languages, pictures) */
  options?: AppPackOptions;
  /** the code of the previews (8 letters and digits; 4 digits before 1.2; none: no previews given) */
  preview?: string;
  /** how many releases keep their files (default 10) */
  keep?: number;
}

export class AppPackError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

const APP = /^[A-Za-z0-9._-]{1,60}$/;
const MAX = 200 * 1024 * 1024;
const LIST = 'app-packs';
const ADMINS = 'app-packs-admins';
const KEEP = 10;
const settingOf = (app: string) => `app-packs:${app}`;
const statsOf = (app: string) => `app-packs-stats:${app}`;
/** the file of a version in the store of the site (packs/<app>/<version>.lcp; locally cms-packs/<app>/…) */
const keyOf = (app: string, version: number) => `packs/${app}/${version}.lcp`;
const readFileOf = async (app: string, version: number) => (await mediaStore().get(keyOf(app, version)).catch(() => null))?.data ?? null;
const removeFileOf = (app: string, version: number) => mediaStore().delete(keyOf(app, version));
const now = () => new Date().toISOString();
const day = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

const checkApp = (app: unknown): string => {
  if (typeof app !== 'string' || !APP.test(app)) throw new AppPackError(400, 'bad_app', 'The name of an app: letters, digits, . _ - (60 at most).');
  return app;
};

/** what the server unpacks of a pack: never more than the pack says it is */
const inflate = (x: Uint8Array, length: number) => zlib.inflateRawSync(x, { maxOutputLength: Math.max(1, length) });

// the changes of an app's record one after the other; another process that was first: fn runs again with what is there now
class Changed extends Error {}
const locks = new Map<string, Promise<unknown>>();
const withApp = <T>(app: string, fn: () => Promise<T>): Promise<T> => {
  const again = async (): Promise<T> => {
    for (let i = 0; ; i++) {
      try {
        return await fn();
      } catch (e) {
        if (!(e instanceof Changed) || i >= 20) throw e;
        await new Promise((r) => setTimeout(r, 5 + Math.random() * 30));
      }
    }
  };
  const run = (locks.get(app) || Promise.resolve()).then(again, again);
  locks.set(
    app,
    run.catch(() => undefined)
  );
  return run;
};

/** the apps that have packs */
export const appPackApps = async (): Promise<string[]> => (await getSetting<string[]>(LIST)) || [];

export const appPackInfo = async (app: string): Promise<AppPackInfo> => {
  const saved = await getSetting<AppPackInfo>(settingOf(checkApp(app)));
  const info = saved && Array.isArray(saved.versions) ? saved : { app, versions: [] };
  readAs.set(info, saved ? JSON.stringify(saved) : '');
  return info;
};
/** what was read, to see whether another process has changed it since (saveInfo) */
const readAs = new WeakMap<AppPackInfo, string>();
/** (within withApp: when it was changed by another process, everything runs again) */
const saveInfo = async (info: AppPackInfo) => {
  const was = readAs.get(info);
  const text = JSON.stringify(info);
  await changeSetting<AppPackInfo>(settingOf(info.app), (now) => {
    if (was !== undefined && was !== (now ? JSON.stringify(now) : '')) throw new Changed();
    return info;
  });
  readAs.set(info, text);
  await changeSetting<string[]>(LIST, (apps) => (apps?.includes(info.app) ? undefined : [...(apps || []), info.app].sort()));
};
const versionOf = (info: AppPackInfo, version: number) => {
  const v = info.versions.find((x) => x.version === version);
  if (!v) throw new AppPackError(404, 'no_version', `${info.app} has no version ${version}.`);
  return v;
};
const hasFile = (v: AppPackVersion) => !v.deleted && !v.pruned;

/** the newest release that apps get (previews aside) */
export const latestPack = (info: AppPackInfo): AppPackVersion | undefined =>
  info.versions.filter((v) => !v.withdrawn && !v.preview && hasFile(v)).sort((a, b) => b.version - a.version)[0];
/** the newest preview, when it is newer than the release */
export const latestPreview = (info: AppPackInfo): AppPackVersion | undefined => {
  const release = latestPack(info)?.version || 0;
  return info.versions.filter((v) => v.preview && !v.withdrawn && hasFile(v) && v.version > release).sort((a, b) => b.version - a.version)[0];
};
const newestOf = (info: AppPackInfo) => Math.max(0, ...info.versions.map((v) => v.version));

/** the key of the packs of this site (CMS_PACK_KEY, or CMS_PACK_KEY:<app>): '' none (LCP1) */
export const packKeyOf = () => appEnv('CMS_PACK_KEY') || '';
/** which key (not the key): 8 hex of its SHA-256; '' none */
export const keyIdOf = (key: string) => (key ? crypto.createHash('sha256').update(`lupine.pack.id:${key}`).digest('hex').slice(0, 8) : '');
/** a pack kept here, read (an old one made without a key: without it); null: it can't be (another key) */
const readKept = (bytes: Buffer) => {
  try {
    const b = new Uint8Array(bytes);
    return readPack(b, inflate, packHead(b)?.keyed ? packKeyOf() : '');
  } catch {
    return null;
  }
};
const keptPack = async (app: string, v: AppPackVersion | undefined) => {
  if (!v || !hasFile(v)) return null;
  const bytes = await readFileOf(app, v.version);
  return bytes ? readKept(bytes) : null;
};
type Kept = NonNullable<ReturnType<typeof readKept>>;
const bootOf = (pack: Kept) => JSON.parse(pack.text('boot') || '{}') as PackBoot;

/** the key the packs are made with now differs from the one of the latest pack (apps built with that can't read them) */
const keyChange = (info: AppPackInfo, keyId: string) => {
  const last = [...info.versions].sort((a, b) => b.version - a.version).find((v) => v.keyId !== undefined);
  return !!last && last.keyId !== keyId;
};

export interface PutOptions {
  how?: AppPackVersion['how'];
  from?: number;
  note?: string;
  preview?: boolean;
  /** false: a change of the key throws key_changed (the designer asks first); true: confirmed; none: not checked */
  confirmKey?: boolean;
}

/**
 * What a pack holds, whoever made the file: the app of its name (it goes into the paths of files on the devices), docs
 * that are right, entries of docs and pictures only, and plans that are those of its docs. Gives the plans.
 */
const checkContent = (app: string, pack: Kept, boot: PackBoot | null): Map<string, PagePlan> => {
  if (!boot || Number(boot.format) < PACK_FORMAT) return new Map();
  const bad = (message: string) => new AppPackError(400, 'bad_pack', message);
  if (boot.app !== app) throw bad(`Its pages are those of ${String(boot.app).slice(0, 60)}, not of ${app}.`);
  if (!isObject(boot.docs) || !isObject(boot.plans) || !isObject(boot.site) || !Array.isArray((boot.site as SiteInfo).langs)) throw bad('A pack without its docs.');
  const docs = new Map<string, PageDoc>();
  for (const name of pack.names()) {
    if (name === 'boot') continue;
    if (name.startsWith('m/')) {
      if (!/^m\/[A-Za-z0-9][\w./-]*$/.test(name) || name.includes('..')) throw bad(`Not the name of a picture: ${name.slice(0, 80)}`);
      continue;
    }
    const key = name.startsWith('d/') ? name.slice(2) : '';
    if (!key || !(key in boot.docs)) throw bad(`Not known: ${name.slice(0, 80)}`);
    const doc = JSON.parse(pack.text(name) || 'null') as PageDoc;
    const wrong = errorsOf(validateDoc(doc, { langs: boot.site.langs }))[0];
    if (wrong) throw bad(`${key}: ${wrong.message}`);
    docs.set(key, doc);
  }
  const { ids, plans } = plansOf(docs, boot.site);
  if (Object.keys(ids).length !== Object.keys(boot.plans).length || Object.keys(ids).some((k) => ids[k] !== boot.plans[k])) throw bad('Its plans are not those of its pages: build the pack again.');
  return plans;
};

/** a pack released: it must be one of this app, of the version it says, whole, and newer than those released */
export const putAppPack = async (appName: unknown, bytes: Buffer, by: string, o: PutOptions = {}): Promise<AppPackVersion & { keyChanged?: boolean }> => {
  const app = checkApp(appName);
  if (!bytes.length || bytes.length > MAX) throw new AppPackError(400, 'bad_size', 'A pack of 200 MB at most.');
  let boot: PackBoot | null = null;
  let plans = new Map<string, PagePlan>();
  // a site with a key (CMS_PACK_KEY; its apps have it) takes only packs made with it: a pack without one is plain to
  // whoever has lupine.cms
  const key = packKeyOf();
  if (key && packHead(new Uint8Array(bytes))?.keyed === false) throw new AppPackError(400, 'no_pack_key', 'This site packs with a key (CMS_PACK_KEY): build the pack with it (lupine-cms app-pack build --env=<the .env with it>).');
  try {
    const pack = readPack(new Uint8Array(bytes), inflate, key);
    if (pack.name !== app) throw new AppPackError(400, 'other_app', `It is a pack of ${pack.name}, not of ${app}.`);
    boot = JSON.parse(pack.text('boot') || 'null');
    for (const name of pack.names()) pack.read(name);
    plans = checkContent(app, pack, boot);
  } catch (e) {
    if (e instanceof AppPackError) throw e;
    throw new AppPackError(400, 'bad_pack', `Not a pack, or a broken one: ${(e as Error)?.message || e}`);
  }
  if (boot && Number(boot.format) < PACK_FORMAT) throw new AppPackError(400, 'old_pack', 'A pack of an older lupine.cms: build it again.');
  if (!boot || !Number.isInteger(boot.version) || boot.version < 1 || !boot.format || boot.format > PACK_FORMAT) throw new AppPackError(400, 'bad_pack', 'A pack without its version, or of a newer lupine.cms.');
  const b = boot;
  const version = b.version;
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  return withApp(app, async () => {
    const info = await appPackInfo(app);
    const same = info.versions.find((v) => v.version === version);
    if (same) {
      if (same.sha256 === sha256) return same;
      throw new AppPackError(409, 'version_taken', `${app} ${version} is released already (another file): build the pack again (its version goes up).`);
    }
    const newest = newestOf(info);
    if (version < newest) throw new AppPackError(409, 'older', `${app} ${newest} is released: a pack must be newer (this one is ${version}).`);
    const keyId = keyIdOf(key);
    const changed = keyChange(info, keyId);
    if (changed && o.confirmKey === false)
      throw new AppPackError(409, 'key_changed', 'The key of the packs (CMS_PACK_KEY) is not the one of the latest pack: apps built with that one can\'t read this one (they ask their visitors to update the app).');
    await keepPlans(plans);
    await mediaStore().put(keyOf(app, version), bytes, { contentType: 'application/octet-stream' });
    const v: AppPackVersion = {
      version,
      sha256,
      size: bytes.length,
      made: String(b.made || ''),
      at: now(),
      by,
      how: o.how || 'cli',
      ...(o.from ? { from: o.from } : {}),
      ...(o.note ? { note: String(o.note).slice(0, 500) } : {}),
      pages: Object.keys(b.docs || {}).length,
      media: Object.keys(b.media || {}).length,
      langs: b.site?.langs || [],
      keyId,
      ...(o.preview ? { preview: true } : {}),
    };
    info.versions.push(v);
    pruneFiles(info, await usedVersions(info));
    await saveInfo(info);
    await removePruned(info);
    return { ...v, ...(changed ? { keyChanged: true } : {}) };
  });
};

/** the options of the packs of an app made here (lupine-cms app-pack build sends those of the app's package.json) */
export const setAppPackOptions = (appName: unknown, o: AppPackOptions) => {
  const app = checkApp(appName);
  const list = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string' && !!s).slice(0, 200) : undefined);
  const options: AppPackOptions = {};
  if (list(o.include)?.length) options.include = list(o.include);
  if (list(o.exclude)?.length) options.exclude = list(o.exclude);
  if (list(o.langs)?.length) options.langs = list(o.langs);
  if (o.media === false) options.media = false;
  return withApp(app, async () => {
    const info = await appPackInfo(app);
    info.options = options;
    await saveInfo(info);
    return info;
  });
};

/** what a pack made now would be: its version, pages, pictures, languages, key, and the pages changed since the latest */
export const planAppPack = async (appName: unknown) => {
  const app = checkApp(appName);
  const info = await appPackInfo(app);
  const version = newestOf(info) + 1;
  const a = await appPackEntries({ app, version, ...(info.options || {}) } as AppPackQuery);
  const keyId = keyIdOf(packKeyOf());
  return {
    app,
    version,
    pages: Object.keys(a.boot.docs || {}).length,
    left: a.left,
    media: a.media.length,
    mediaSize: a.media.reduce((n, m) => n + m.size, 0),
    mediaLeft: a.mediaLeft,
    langs: a.boot.site?.langs || [],
    keyId,
    keyChanged: keyChange(info, keyId),
    changes: await changesSince(app, info),
  };
};

export interface BuildOptions {
  note?: string;
  preview?: boolean;
  /** apps with an older pack load this one at once (min) */
  must?: boolean;
  confirmKey?: boolean;
}

/** a pack of the pages published now, made here with the options of the app, and released */
export const buildAppPack = async (appName: unknown, by: string, o: BuildOptions = {}) => {
  const app = checkApp(appName);
  const info = await appPackInfo(app);
  const version = newestOf(info) + 1;
  const a = await appPackEntries({ app, version, ...(info.options || {}) } as AppPackQuery);
  const entries: [string, string | Uint8Array][] = [...a.entries];
  for (const m of a.media) {
    const bytes = await readMedia(m.name);
    if (bytes) entries.push([`m/${m.name}`, new Uint8Array(bytes)]);
  }
  const bytes = Buffer.from(makePack(app, entries, (x) => zlib.deflateRawSync(x, { level: 9 }), { key: packKeyOf() }));
  const v = await putAppPack(app, bytes, by, { how: 'admin', note: o.note, preview: o.preview, confirmKey: o.confirmKey ?? false });
  if (o.must && !o.preview) await setAppPackMin(app, v.version);
  return v;
};

/**
 * The pages of an older version released again as a new one (apps only take newer versions): withdraw: versions that
 * apps should not get any more (the ones that went wrong); must: apps load it at once.
 */
export const rollbackAppPack = async (appName: unknown, from: number, by: string, o: { withdraw?: number[]; must?: boolean; note?: string; confirmKey?: boolean } = {}) => {
  const app = checkApp(appName);
  const info = await appPackInfo(app);
  const old = versionOf(info, from);
  if (!hasFile(old)) throw new AppPackError(410, 'no_file', `The file of ${app} ${from} is not kept any more.`);
  const bytes = await readFileOf(app, from);
  const pack = bytes ? readKept(bytes) : null;
  if (!pack) throw new AppPackError(400, 'other_key', `${app} ${from} is made with another key (CMS_PACK_KEY): this site can't read it.`);
  const version = newestOf(info) + 1;
  // (the plans again: a pack of an older lupine.cms has none)
  const was = bootOf(pack);
  const docs = new Map(pack.names().filter((n) => n.startsWith('d/')).map((n) => [n.slice(2), JSON.parse(pack.text(n) || 'null') as PageDoc]));
  const boot = { ...was, format: PACK_FORMAT, version, made: now(), plans: plansOf(docs, was.site).ids };
  const entries: [string, string | Uint8Array][] = [['boot', JSON.stringify(boot)]];
  for (const name of pack.names()) if (name !== 'boot') entries.push([name, pack.read(name)!]);
  const made = Buffer.from(makePack(app, entries, (x) => zlib.deflateRawSync(x, { level: 9 }), { key: packKeyOf() }));
  const v = await putAppPack(app, made, by, { how: 'rollback', from, note: o.note, confirmKey: o.confirmKey ?? false });
  for (const w of o.withdraw || []) if (Number.isInteger(w) && w !== v.version) await withdrawAppPack(app, w, true).catch(() => undefined);
  if (o.must) await setAppPackMin(app, v.version);
  return v;
};

/** a version withdrawn (apps that have it keep it until the next) or given back */
export const withdrawAppPack = (app: string, version: number, withdrawn: boolean) =>
  withApp(checkApp(app), async () => {
    const info = await appPackInfo(app);
    const v = versionOf(info, version);
    if (!withdrawn && !hasFile(v)) throw new AppPackError(410, 'no_file', `The file of ${app} ${version} is not kept any more.`);
    if (withdrawn) v.withdrawn = true;
    else delete v.withdrawn;
    await saveInfo(info);
    return info;
  });

/** a preview made the release (the same file and version): only when no newer release came since */
export const releasePreview = (app: string, version: number) =>
  withApp(checkApp(app), async () => {
    const info = await appPackInfo(app);
    const v = versionOf(info, version);
    if (!v.preview) throw new AppPackError(400, 'not_preview', `${app} ${version} is not a preview.`);
    if (!hasFile(v) || v.withdrawn) throw new AppPackError(410, 'no_file', `${app} ${version} is withdrawn or not kept.`);
    if ((latestPack(info)?.version || 0) > version) throw new AppPackError(409, 'older', `A newer version of ${app} is released: make a new pack.`);
    delete v.preview;
    pruneFiles(info, await usedVersions(info));
    await saveInfo(info);
    await removePruned(info);
    return info;
  });

/** the file of a version deleted (its record stays): not the release apps get now */
export const deleteAppPack = (app: string, version: number, by: string) =>
  withApp(checkApp(app), async () => {
    const info = await appPackInfo(app);
    const v = versionOf(info, version);
    if (v.version === latestPack(info)?.version) throw new AppPackError(409, 'latest', `${app} ${version} is what apps get now: withdraw it first, or release a newer one.`);
    if (!hasFile(v)) return info;
    v.deleted = { at: now(), by };
    v.withdrawn = true;
    await saveInfo(info);
    await removeFileOf(app, version);
    return info;
  });

/** the oldest version that may go on being used (0: any) */
export const setAppPackMin = (app: string, min: number) =>
  withApp(checkApp(app), async () => {
    const info = await appPackInfo(app);
    if (!Number.isInteger(min) || min < 0) throw new AppPackError(400, 'bad_min', 'A version (0: any).');
    if (min) info.min = min;
    else delete info.min;
    await saveInfo(info);
    return info;
  });

/** the code of the previews (6 to 20 letters and digits) or '' (none: apps get no previews, those that have one go back to the release) */
export const setPreviewCode = (app: string, code: string) =>
  withApp(checkApp(app), async () => {
    const info = await appPackInfo(app);
    // (one of 4 digits, set before, may stay: a new one can't be tried out)
    if (code && code !== info.preview && !/^[A-Za-z0-9]{6,20}$/.test(code)) throw new AppPackError(400, 'bad_code', 'The preview code: 6 to 20 letters and digits.');
    if (code) info.preview = code;
    else delete info.preview;
    await saveInfo(info);
    return info;
  });

/** how many releases keep their files (1 to 100) */
export const setAppPackKeep = (app: string, keep: number) =>
  withApp(checkApp(app), async () => {
    if (!Number.isInteger(keep) || keep < 1 || keep > 100) throw new AppPackError(400, 'bad_keep', 'From 1 to 100.');
    const info = await appPackInfo(app);
    info.keep = keep;
    pruneFiles(info, await usedVersions(info));
    await saveInfo(info);
    await removePruned(info);
    return info;
  });

/** a new app, before its first pack (its options) */
export const addApp = async (appName: unknown, o: AppPackOptions = {}) => {
  const app = checkApp(appName);
  if ((await appPackApps()).includes(app)) throw new AppPackError(409, 'app_taken', `${app} is there already.`);
  return setAppPackOptions(app, o);
};

// the files kept: the newest releases (keep), the versions devices use, the previews newer than the release; the
// others are marked pruned here and their files removed after the record is saved (removePruned)
const pruneFiles = (info: AppPackInfo, used: Set<number>) => {
  const releases = info.versions.filter((v) => !v.preview && !v.deleted).sort((a, b) => b.version - a.version);
  const keep = new Set(releases.slice(0, info.keep || KEEP).map((v) => v.version));
  const release = latestPack(info)?.version || 0;
  for (const v of info.versions) {
    if (!hasFile(v) || keep.has(v.version) || used.has(v.version) || (v.preview && v.version > release)) continue;
    // a preview made the release later is counted with the releases; older previews go unless used
    v.pruned = now();
  }
};
const removePruned = async (info: AppPackInfo) => {
  for (const v of info.versions) if (v.pruned) await removeFileOf(info.app, v.version);
};

// ---- the devices that asked (how many use which version: cms_app_device, a row each), and the downloads by day: written
// 10 seconds after the first one not written yet (a restart loses at most those)
const seenAt = new Map<string, { at: number; say: string }>();
const SEEN_DAYS = 30;
const STATS_DAYS = 90;
const SEEN_MAX = 20000;
/** new devices that one address may bring in an hour (a device names itself: made-up ones would spoil the counts) */
const NEW_DEVICES = 100;
type Seen = { v: number; at: number; c?: number; p?: 1; who?: string };
const pending = new Map<string, { [device: string]: Seen }>();
const pendingStats = new Map<string, { [day: string]: { [version: string]: [number, number] } }>();
let timer: ReturnType<typeof setTimeout> | undefined;
const later = () => {
  if (timer) return;
  timer = setTimeout(() => void flush().catch((e) => console.error(`cms app packs: ${e?.message || e}`)), 10000);
  (timer as any).unref?.();
};
const writeDevice = async (app: string, device: string, s: Seen, mayAdd: () => Promise<boolean>) => {
  const d = await db();
  const values = [s.v, s.c || 0, s.p || 0, s.at];
  if (changed(await d.execute('UPDATE $__cms_app_device SET version = ?, cannot = ?, preview = ?, seen_at = ? WHERE app = ? AND device = ?', [...values, app, device]))) return;
  if (await mayAdd()) await d.insertObject('$__cms_app_device', { app, device, version: s.v, cannot: s.c || 0, preview: s.p || 0, seen_at: s.at }).catch(() => undefined);
};
/** those of the record of the app (before 1.2) into the table */
const moveSeen = async (info: AppPackInfo) => {
  if (!info.seen) return;
  for (const [device, s] of Object.entries(info.seen)) await writeDevice(info.app, device, s, async () => true);
  await withApp(info.app, async () => {
    const now = await appPackInfo(info.app);
    if (!now.seen) return;
    delete now.seen;
    await saveInfo(now);
  });
};
const usedVersions = async (info: AppPackInfo) => {
  const rows = await (await db()).select<{ version: number }>('SELECT DISTINCT version FROM $__cms_app_device WHERE app = ? AND seen_at > ?', [info.app, Date.now() - SEEN_DAYS * 86400000]);
  return new Set([...rows.map((r) => Number(r.version)), ...Object.values(info.seen || {}).map((s) => s.v)]);
};
const flush = async () => {
  timer = undefined;
  const all = [...pending];
  pending.clear();
  for (const [app, devices] of all) {
    const d = await db();
    await d.execute('DELETE FROM $__cms_app_device WHERE app = ? AND seen_at < ?', [app, Date.now() - SEEN_DAYS * 86400000]);
    let room = SEEN_MAX - Number((await d.select<{ n: number }>('SELECT COUNT(*) AS n FROM $__cms_app_device WHERE app = ?', [app]))[0]?.n || 0);
    for (const [device, s] of Object.entries(devices))
      await writeDevice(app, device, s, async () => room > 0 && !(s.who && (await sharedLimit.over(`new-device:${s.who}`, NEW_DEVICES, 3600))) && !!room--);
  }
  const stats = [...pendingStats];
  pendingStats.clear();
  for (const [app, days] of stats)
    await changeSetting<{ days: { [day: string]: { [version: string]: [number, number] } } }>(statsOf(app), (old) => {
      const s = old || { days: {} };
      for (const [d, versions] of Object.entries(days)) {
        const to = (s.days[d] ||= {});
        for (const [v, [a, b]] of Object.entries(versions)) {
          const n = (to[v] ||= [0, 0]);
          n[0] += a;
          n[1] += b;
        }
      }
      const oldest = day(Date.now() - STATS_DAYS * 86400000);
      for (const d of Object.keys(s.days)) if (d < oldest) delete s.days[d];
      return s;
    });
};
/** written now (tests; the timer otherwise) */
export const flushAppPackSeen = () => (timer ? (clearTimeout(timer), flush()) : Promise.resolve());

/** a download of a pack file: started (from its first byte) and done (up to its last), counted by day */
export const countDownload = (app: string, version: number, size: number, range: string) => {
  const m = /^bytes=(\d+)-(\d*)$/.exec(range.trim());
  const from = m ? Number(m[1]) : 0;
  const to = m && m[2] ? Number(m[2]) : size - 1;
  const started = from === 0 ? 1 : 0;
  const done = to >= size - 1 ? 1 : 0;
  if (!started && !done) return;
  const days = pendingStats.get(app) || {};
  const n = ((days[day()] ||= {})[String(version)] ||= [0, 0]);
  n[0] += started;
  n[1] += done;
  pendingStats.set(app, days);
  later();
};

// wrong preview codes: 10 an hour for a device and for an address (a device names itself), 100 for the app from everywhere
const previewOk = async (info: AppPackInfo, code: string, who: string[]) => {
  if (!code) return false;
  const counts: [string, number][] = [...who.filter(Boolean).map((k): [string, number] => [`preview:${k}`, 10]), [`preview-of:${info.app}`, 100]];
  const right = !!info.preview && code === info.preview;
  for (let i = 0; i < counts.length; i++) {
    if (await sharedLimit.over(counts[i][0], counts[i][1], 3600)) {
      for (const [k] of counts.slice(0, i)) sharedLimit.undo(k);
      // (the many wrong ones of others keep nobody out who has the right one)
      return right && i === counts.length - 1;
    }
  }
  if (right) for (const [k] of counts) sharedLimit.undo(k);
  return right;
};

/**
 * What an app with version have of its pack is told: the latest (none: nothing released) and min; with the preview
 * code of the app, the newest preview when there is one (preview: whether the code is right). cannot: the version it
 * couldn't read (counted).
 */
export const appPackUpdate = async (appName: unknown, have: number, device?: string, o: { preview?: string; cannot?: number; who?: string } = {}) => {
  const app = checkApp(appName);
  const info = await appPackInfo(app);
  const code = typeof o.preview === 'string' ? o.preview.trim() : '';
  const ok = code ? await previewOk(info, code, [device ? `d:${device}` : '', o.who ? `a:${o.who}` : '']) : false;
  const latest = (ok && latestPreview(info)) || latestPack(info);
  if (device && /^[A-Za-z0-9_-]{8,64}$/.test(device) && Number.isInteger(have) && have > 0) {
    const key = `${app}\u0000${device}`;
    const cannot = Number.isInteger(o.cannot) && Number(o.cannot) > 0 ? Number(o.cannot) : 0;
    // once an hour a device (at once when it says something new)
    const say = `${have} ${cannot} ${ok}`;
    const last = seenAt.get(key);
    if (!last || last.at < Date.now() - 3600000 || last.say !== say) {
      if (seenAt.size > 100000) seenAt.clear();
      seenAt.set(key, { at: Date.now(), say });
      pending.set(app, { ...(pending.get(app) || {}), [device]: { v: have, at: Date.now(), ...(cannot ? { c: cannot } : {}), ...(ok ? { p: 1 as const } : {}), who: o.who } });
      later();
    }
  }
  return {
    app,
    latest: latest ? { version: latest.version, size: latest.size, sha256: latest.sha256, made: latest.made, url: `/api/cms/app/pack/${encodeURIComponent(app)}/${latest.version}${latest.preview ? `?preview=${encodeURIComponent(code)}` : ''}`, ...(latest.preview ? { preview: true } : {}) } : null,
    min: info.min || 0,
    ...(code ? { preview: ok } : {}),
  };
};

/** the file of a version that apps may have (not withdrawn, kept; a preview: with the code of the app), or null */
export const appPackFile = async (appName: unknown, version: number, o: { preview?: string; who?: string } = {}): Promise<{ key: string; size: number } | null> => {
  let app: string;
  try {
    app = checkApp(appName);
  } catch {
    return null;
  }
  const info = await appPackInfo(app);
  const v = info.versions.find((x) => x.version === version);
  if (!v || v.withdrawn || !hasFile(v)) return null;
  if (v.preview && !(await previewOk(info, String(o.preview || '').trim(), [o.who ? `a:${o.who}` : '']))) return null;
  const st = await mediaStore().stat(keyOf(app, version)).catch(() => null);
  return st ? { key: st.key, size: st.size } : null;
};
/** the file (its key in the store) of any version kept (the designer downloads it) */
export const appPackFileAny = async (app: string, version: number) => {
  const v = versionOf(await appPackInfo(checkApp(app)), version);
  if (!hasFile(v)) throw new AppPackError(410, 'no_file', `The file of ${app} ${version} is not kept any more.`);
  return keyOf(app, version);
};

const docsOf = (pack: Kept) => {
  const boot = bootOf(pack);
  const docs = new Map<string, string>();
  for (const k of Object.keys(boot.docs || {})) docs.set(k, pack.text(`d/${k}`) || '');
  return { boot, docs };
};
const diff = (a: Map<string, string>, b: Map<string, string>) => ({
  changed: [...b.keys()].filter((k) => a.has(k) && a.get(k) !== b.get(k)),
  added: [...b.keys()].filter((k) => !a.has(k)),
  removed: [...a.keys()].filter((k) => !b.has(k)),
});

// the pages changed since the latest pack (published now against it)
const changesSince = async (app: string, info: AppPackInfo) => {
  const latest = latestPreview(info) || latestPack(info);
  const pack = await keptPack(app, latest);
  if (!pack) return null;
  const boot = bootOf(pack);
  const set = await publishedSet();
  const same = (a: PageDoc | undefined, b: PageDoc | undefined) => JSON.stringify(a) === JSON.stringify(b);
  const inPack = Object.keys(boot.docs || {});
  return {
    version: latest!.version,
    changed: inPack.filter((k) => set.docs.has(k) && !same(set.docs.get(k), JSON.parse(pack.text(`d/${k}`) || 'null'))),
    removed: inPack.filter((k) => !set.docs.has(k)),
    // pages published since that everybody may see (those for some come from the server anyway)
    added: [...set.docs.entries()].filter(([k, d]) => d.kind === 'page' && !boot.docs[k] && !(accessOf(d)?.login || accessOf(d)?.roles?.length)).map(([k]) => k),
  };
};

const statsSince = async (app: string, days: number) => {
  const s = (await getSetting<{ days: { [day: string]: { [version: string]: [number, number] } } }>(statsOf(app))) || { days: {} };
  // what has not been written yet too
  const add = pendingStats.get(app) || {};
  const all: { [day: string]: { [version: string]: [number, number] } } = JSON.parse(JSON.stringify(s.days));
  for (const [d, vs] of Object.entries(add))
    for (const [v, [a, b]] of Object.entries(vs)) {
      const n = ((all[d] ||= {})[v] ||= [0, 0]);
      n[0] += a;
      n[1] += b;
    }
  const from = day(Date.now() - (days - 1) * 86400000);
  return Object.fromEntries(Object.entries(all).filter(([d]) => d >= from));
};

/**
 * What an editor sees of an app's packs: its versions (the devices that use each and those that can't read it, the
 * downloads of the last 30 days), the pages changed since the latest, the downloads by day, its options; the preview
 * code only for those who may change packs (admin).
 */
export const appPackReport = async (app: string, admin = false) => {
  const info = await appPackInfo(app);
  const devices: { [version: number]: number } = {};
  const cannot: { [version: number]: number } = {};
  let previewing = 0;
  await moveSeen(info);
  const rows = await (await db()).select<{ version: number; cannot: number; preview: number; n: number }>(
    'SELECT version, cannot, preview, COUNT(*) AS n FROM $__cms_app_device WHERE app = ? AND seen_at > ? GROUP BY version, cannot, preview',
    [app, Date.now() - SEEN_DAYS * 86400000],
  );
  for (const r of rows) {
    const n = Number(r.n);
    devices[Number(r.version)] = (devices[Number(r.version)] || 0) + n;
    if (Number(r.cannot)) cannot[Number(r.cannot)] = (cannot[Number(r.cannot)] || 0) + n;
    if (Number(r.preview)) previewing += n;
  }
  const days = await statsSince(app, 30);
  const downloads: { [version: string]: [number, number] } = {};
  for (const vs of Object.values(days))
    for (const [v, [a, b]] of Object.entries(vs)) {
      const n = (downloads[v] ||= [0, 0]);
      n[0] += a;
      n[1] += b;
    }
  const daily = Object.entries(days)
    .map(([d, vs]) => ({ day: d, done: Object.values(vs).reduce((n, x) => n + x[1], 0) }))
    .sort((a, b) => a.day.localeCompare(b.day));
  const keyId = keyIdOf(packKeyOf());
  return {
    app,
    min: info.min || 0,
    latest: latestPack(info)?.version || 0,
    preview: latestPreview(info)?.version || 0,
    ...(admin ? { previewCode: info.preview || '' } : {}),
    previewing,
    options: info.options || {},
    keep: info.keep || KEEP,
    keyId,
    versions: [...info.versions]
      .sort((a, b) => b.version - a.version)
      .map((v) => ({
        ...v,
        devices: devices[v.version] || 0,
        cannot: cannot[v.version] || 0,
        downloads: downloads[String(v.version)]?.[1] || 0,
        started: downloads[String(v.version)]?.[0] || 0,
        file: hasFile(v),
      })),
    daily,
    changes: await changesSince(app, info),
  };
};

/** one version: its pages (id, kind, path) and what changed against the one before (that is kept), its downloads by day */
export const appPackVersion = async (app: string, version: number) => {
  const info = await appPackInfo(checkApp(app));
  const v = versionOf(info, version);
  const pack = await keptPack(app, v);
  const mine = pack ? docsOf(pack) : null;
  const paths = new Map((mine?.boot.routes || []).map((r) => [r.id, r.path]));
  const before = [...info.versions].filter((x) => x.version < version && hasFile(x)).sort((a, b) => b.version - a.version)[0];
  const old = before ? await keptPack(app, before) : null;
  const days = await statsSince(app, 30);
  return {
    app,
    version: v,
    pages: mine ? Object.entries(mine.boot.docs || {}).map(([id, kind]) => ({ id, kind, path: paths.get(id) || '' })) : null,
    media: mine ? Object.keys(mine.boot.media || {}).length : 0,
    before: before?.version || 0,
    changes: mine && old ? diff(docsOf(old).docs, mine.docs) : null,
    daily: Object.entries(days)
      .map(([d, vs]) => ({ day: d, started: vs[String(version)]?.[0] || 0, done: vs[String(version)]?.[1] || 0 }))
      .sort((a, b) => a.day.localeCompare(b.day)),
  };
};

// ---- who may change packs: devadmin, and the editors devadmin allows (the users come from the app's hooks: the site
// remembers the editors who opened App packs, devadmin ticks them)
interface Admins {
  admins: string[];
  editors: { id: string; name: string; at: string }[];
}
const admins = async (): Promise<Admins> => {
  const a = await getSetting<Admins>(ADMINS);
  return { admins: Array.isArray(a?.admins) ? a!.admins : [], editors: Array.isArray(a?.editors) ? a!.editors : [] };
};
export const mayChangePacks = async (user: CmsUser) => !!user.roles?.includes('devadmin') || (await admins()).admins.includes(user.id);
/** an editor who opened App packs (devadmin can let them change packs) */
export const noteEditor = async (user: CmsUser) => {
  if (user.roles?.includes('devadmin') || user.id === 'mcp') return;
  const a = await admins();
  const known = a.editors.find((e) => e.id === user.id);
  if (known && known.name === (user.name || user.id) && Date.parse(known.at) > Date.now() - 86400000) return;
  a.editors = [{ id: user.id, name: user.name || user.id, at: now() }, ...a.editors.filter((e) => e.id !== user.id)].slice(0, 50);
  await setSetting(ADMINS, a);
};
export const packAdmins = admins;
/** devadmin: who may change packs */
export const setPackAdmins = async (ids: string[]) => {
  const a = await admins();
  a.admins = [...new Set(ids.filter((x) => typeof x === 'string' && x))].slice(0, 50);
  await setSetting(ADMINS, a);
  return a;
};
