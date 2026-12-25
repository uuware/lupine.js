// A newer pack of the app (released on the site: api/app-packs.ts). Asked a few seconds after the first page was shown,
// and when the app comes back to the front an hour or more after the last time; downloaded in the background in parts
// (Range: an interrupted download goes on, after a restart too), checked (the SHA-256 the site gave, every entry, its
// name and version), and then used: now if the visitor says so (a sheet from the bottom), or at the next start. A pack
// older than the site's min is replaced at once. A new pack is on trial: if the app starts twice with it without
// showing its pages for 10 seconds, the one before comes back and that version is never taken again.
// A pack as the site released it (its SHA-256) that this app can't read (made with another CMS_PACK_KEY, without the key
// the app has or with one it hasn't, or of a newer lupine.cms) is kept, not downloaded again, and the visitor is told
// to update the app (an app made since then with that key uses the file kept); the site counts the devices that can't.
// Previews: with the preview code of the app (setPackPreview, the PackPreview block) the app asks for previews too and
// takes the newest; without it (or when the code is wrong, or the preview went) it goes back to the release.

import { appState, createSignal, files, packs, storage } from 'lupine.native.core';
import { ActionSheet, MessageBox } from 'lupine.native.components';
import { PACK_FORMAT } from '../shared/page-parts';
import { cmsText } from '../shared/i18n';

export type PackUpdate = 'ask' | 'next-launch' | false;

interface Installed {
  file: string;
  version: number;
  /** on trial: the starts with it so far */
  trial?: boolean;
  tries?: number;
  /** a preview (only while the preview code is set) */
  preview?: boolean;
}
interface PackState {
  /** the pack downloaded last (used when it is newer than the app's own) and the one before */
  current?: Installed;
  previous?: Installed;
  /** versions that didn't get through their trial */
  bad?: number[];
  /** the latest pack of the site, whole, that this app couldn't read (kept for an app that can) */
  cannot?: { file: string; version: number; sha256: string };
  lastCheck?: number;
  /** a name of this device (how many devices use which version: the site's Packs) */
  device?: string;
}
const STATE = 'cms.pack';
const readState = (): PackState => {
  try {
    const s = JSON.parse(storage.get(STATE) || '{}');
    return s && typeof s === 'object' ? s : {};
  } catch {
    return {};
  }
};
const writeState = (s: PackState) => storage.set(STATE, JSON.stringify(s));

// the preview code of this device ('' none) and whether the site took it (undefined: not asked yet)
const PREVIEW = 'cms.preview';
const previewCode = () => storage.get(PREVIEW) || '';
const [previewSignal, setPreviewSignal] = createSignal<{ code: string; ok?: boolean; version: number }>({ code: previewCode(), version: 0 });
const previewNow = () => {
  const s = readState();
  setPreviewSignal({ ...previewSignal(), code: previewCode(), version: s.current?.preview ? s.current.version : 0 });
};

const bootOf = (file: string): { app: string; version: number; format: number } | null => {
  try {
    const b = JSON.parse(packs.read(file, 'boot') || 'null');
    return b && typeof b.version === 'number' ? b : null;
  } catch {
    return null;
  }
};

/**
 * The pack to start with: the app's own (builtIn), or the one downloaded when it is newer and readable. A pack on
 * trial that has had its two starts: the one before (and that version never again).
 */
let builtInFile = '';
export const choosePack = (builtIn: string): string => {
  builtInFile = builtIn;
  const own = bootOf(builtIn);
  if (!own) return builtIn;
  const s = readState();
  // a preview without the code (it was turned off): the release
  if (s.current?.preview && !previewCode()) {
    s.current = s.previous && !s.previous.preview ? s.previous : undefined;
    s.previous = undefined;
  }
  const usable = (i: Installed | undefined) => {
    if (!i || i.version <= own.version) return false;
    const b = bootOf(i.file);
    return !!b && b.app === own.app && b.version === i.version && b.format === PACK_FORMAT;
  };
  if (s.current?.trial && (s.current.tries || 0) >= 2) {
    s.bad = [...new Set([...(s.bad || []), s.current.version])].slice(-20);
    s.current = s.previous;
    s.previous = undefined;
  }
  if (!usable(s.current)) {
    s.current = usable(s.previous) ? s.previous : undefined;
    s.previous = undefined;
  }
  if (s.current?.trial) s.current.tries = (s.current.tries || 0) + 1;
  writeState(s);
  previewNow();
  return s.current ? s.current.file : builtIn;
};

/** a preview given up: the release before it (or the app's own) now, when the preview is in use; else at the next start */
const backToRelease = (u: PackUpdater) => {
  const s = readState();
  if (!s.current?.preview) return false;
  const shown = u.inUse()?.file === s.current.file;
  const release = s.previous && !s.previous.preview && bootOf(s.previous.file) ? s.previous : undefined;
  s.current = release;
  s.previous = undefined;
  writeState(s);
  previewNow();
  if (shown) u.use(release ? release.file : builtInFile);
  return true;
};

/** the pages were shown with the pack in use for a while: it is not on trial any more */
const passed = (file: string) => {
  const s = readState();
  if (s.current?.file === file && s.current.trial) {
    delete s.current.trial;
    delete s.current.tries;
    writeState(s);
  }
};

export interface PackUpdater {
  server: () => string;
  /** the pack in use: its file, name and version */
  inUse: () => { file: string; app: string; version: number } | null;
  /** the pages from another pack, now (the pages shown are loaded again) */
  use: (file: string) => void;
  lang: () => string | undefined;
}

const CHUNK = 256 * 1024;
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
let busy = false;
let started = false;
let offered = 0;

/** the pack is one this app uses: its name and version, a form it knows, every entry read (with the app's key) */
const readable = async (file: string, app: string, version: number) => {
  try {
    const c = await packs.check(file);
    const b = bootOf(file);
    return c.name === app && !!b && b.app === app && b.version === version && b.format === PACK_FORMAT;
  } catch {
    return false;
  }
};

/**
 * A download in parts into <documents>/cms-packs/<app>-<version>.lcp: the file and whether this app reads it (ok:
 * false: as the site released it, but made with another key or by a newer lupine.cms), or null (broken: the next time)
 */
const download = async (server: string, app: string, latest: { version: number; size: number; sha256: string; url: string }): Promise<{ file: string; ok: boolean } | null> => {
  const dir = `${files.documents}/cms-packs`;
  await files.mkdir(dir);
  const target = `${dir}/${app}-${latest.version}.lcp`;
  const part = `${target}.part`;
  const meta = `${part}.json`;
  let m: { version?: number; sha256?: string; etag?: string } = {};
  try {
    m = JSON.parse(await files.readText(meta));
  } catch {
    m = {};
  }
  let at = 0;
  let etag = '';
  if (m.version === latest.version && m.sha256 === latest.sha256) {
    at = (await files.stat(part))?.size || 0;
    etag = m.etag || '';
  } else await files.remove(part);
  const save = () => files.write(meta, JSON.stringify({ version: latest.version, sha256: latest.sha256, etag }));
  await save();
  while (at < latest.size) {
    const end = Math.min(at + CHUNK, latest.size) - 1;
    const res: any = await fetch(server + latest.url, { headers: { Range: `bytes=${at}-${end}` } } as any);
    const tag = String(res.headers?.get?.('etag') || '');
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (res.status === 206) {
      // another file at the same address (it was released again): from the start
      if (etag && tag && tag !== etag) {
        etag = tag;
        at = 0;
        await files.remove(part);
        await save();
        continue;
      }
      await files.append(part, bytes);
      at += bytes.length;
    } else if (res.status === 200) {
      await files.write(part, bytes);
      at = bytes.length;
    } else throw new Error(`pack ${latest.version}: HTTP ${res.status}`);
    if (!bytes.length) throw new Error(`pack ${latest.version}: nothing came`);
    if (tag !== etag) {
      etag = tag;
      await save();
    }
    // the app goes on drawing its frames between the parts
    await pause(30);
  }
  const fail = async () => {
    await files.remove(part);
    await files.remove(meta);
    packs.forget(target);
    await files.remove(target);
    return null;
  };
  if ((await packs.sha256(part)) !== latest.sha256) return fail();
  packs.forget(target);
  await files.remove(target);
  await files.move(part, target);
  await files.remove(meta);
  return { file: target, ok: await readable(target, app, latest.version) };
};

/** the pack downloaded becomes the one of the next start (on trial); the others go (the one before stays) */
const install = async (file: string, version: number, preview = false) => {
  const s = readState();
  if (s.current?.file !== file) {
    // a preview after a preview keeps the release before them
    if (s.current && !(preview && s.current.preview && s.previous)) s.previous = { file: s.current.file, version: s.current.version, ...(s.current.preview ? { preview: true } : {}) };
    s.current = { file, version, trial: true, tries: 0, ...(preview ? { preview: true } : {}) };
  }
  // a pack this app couldn't read and that this one replaces: not kept any more
  if (s.cannot && (s.cannot.file === file || s.cannot.version <= version)) delete s.cannot;
  writeState(s);
  const dir = `${files.documents}/cms-packs`;
  const keep = new Set([s.current?.file, s.previous?.file, s.cannot?.file].filter(Boolean));
  for (const name of await files.list(dir)) {
    const path = `${dir}/${name}`;
    if (!keep.has(path) && !name.endsWith('.part') && !name.endsWith('.part.json')) {
      packs.forget(path);
      await files.remove(path);
    }
  }
};

/** the site has a newer pack than this app can read: the visitor is told to update the app (once a run) */
let told = 0;
const tellOld = async (u: PackUpdater, version: number) => {
  if (told === version) return;
  told = version;
  await MessageBox.alert({ message: cmsText('pack.old', 'The content on the server has been upgraded: update the app to use it.', u.lang() || '') });
};

/** asks the site for a newer pack: downloads it, installs it, offers it (now or at the next start) */
/** now: used at once when it is there (the visitor asked for it: a page that is outdated) */
export const checkPack = async (u: PackUpdater, mode: PackUpdate, now = false): Promise<void> => {
  if (busy || mode === false) return;
  let own = u.inUse();
  const server = u.server();
  if (!own || !server) return;
  busy = true;
  try {
    const s = readState();
    s.lastCheck = Date.now();
    s.device ||= Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
    writeState(s);
    const code = previewCode();
    const extra = (code ? `&preview=${encodeURIComponent(code)}` : '') + (s.cannot ? `&cannot=${s.cannot.version}` : '');
    const res: any = await fetch(`${server}/api/cms/app/update?app=${encodeURIComponent(own.app)}&have=${own.version}&device=${s.device}${extra}`, { headers: { Accept: 'application/json' } } as any);
    const a: any = await res.json();
    const latest = a?.status === 'ok' ? a.latest : null;
    if (code && a?.status === 'ok') setPreviewSignal({ ...previewSignal(), ok: a.preview === true });
    // the preview in use: made the release since (the same version), or not given any more (the code is wrong or gone,
    // the preview withdrawn): back to the release
    const cur = readState().current;
    if (cur?.preview && a?.status === 'ok') {
      if (latest && !latest.preview && latest.version === cur.version) {
        const t = readState();
        if (t.current) delete t.current.preview;
        writeState(t);
        previewNow();
      } else if (!(latest?.preview && latest.version >= cur.version)) {
        backToRelease(u);
        own = u.inUse();
        if (!own) return;
      }
    }
    if (!latest || !(latest.version > own.version) || (s.bad || []).includes(latest.version)) return;
    const must = !latest.preview && own.version < (Number(a.min) || 0);
    const have = s.current;
    const kept = s.cannot;
    let file: string;
    if (have && have.version === latest.version && bootOf(have.file)) file = have.file;
    else if (kept && kept.version === latest.version && kept.sha256 === latest.sha256 && (await files.exists(kept.file))) {
      // not read by this app before: by this one (made since with the key)?
      packs.forget(kept.file);
      if (!(await readable(kept.file, own.app, latest.version))) return void (await tellOld(u, latest.version));
      file = kept.file;
    } else {
      const got = await download(server, own.app, latest);
      if (!got) return;
      if (!got.ok) {
        const t = readState();
        if (t.cannot && t.cannot.file !== got.file) {
          packs.forget(t.cannot.file);
          await files.remove(t.cannot.file);
        }
        t.cannot = { file: got.file, version: latest.version, sha256: latest.sha256 };
        writeState(t);
        return void (await tellOld(u, latest.version));
      }
      file = got.file;
    }
    await install(file, latest.version, latest.preview === true);
    previewNow();
    if (now) {
      offered = latest.version;
      u.use(file);
      setTimeout(() => passed(file), 10000);
      return;
    }
    if (mode === 'next-launch' && !must && !latest.preview) return;
    // once a run (or again when it must)
    if (offered === latest.version && !must) return;
    offered = latest.version;
    const lang = u.lang() || '';
    const chosen = await ActionSheet.select({
      title: must
        ? cmsText('pack.must', 'The app has new content: it loads it now.', lang)
        : latest.preview
          ? cmsText('pack.preview', 'A preview of the content ({version}) is here.', lang, { version: latest.version })
          : cmsText('pack.updated', 'The app has new content.', lang),
      options: [{ label: cmsText('pack.now', 'Load it now', lang), value: 'now' }, ...(must ? [] : [{ label: cmsText('pack.later', 'At the next start', lang), value: 'later' }])],
    });
    if (chosen === 'now' || must) {
      u.use(file);
      setTimeout(() => passed(file), 10000);
    }
  } catch (e: any) {
    // offline, the site busy: the next time
    console.warn(`[lupine.cms] pack update: ${e?.message || e}`);
  } finally {
    busy = false;
  }
};

const HOUR = 3600000;
/**
 * After the first page was shown: the pack in use passes its trial after 10 s; a newer one is asked for after 5 s,
 * then each time the app comes to the front an hour after the last time (watch: in an owner of the app's lifetime).
 */
let active: { u: PackUpdater; mode: PackUpdate } | null = null;
export const startPackUpdates = (u: PackUpdater, mode: PackUpdate) => {
  active = { u, mode };
  if (started) return;
  started = true;
  const own = u.inUse();
  if (own) setTimeout(() => passed(own.file), 10000);
  if (mode === false) return;
  setTimeout(() => void checkPack(u, mode), 5000);
};
/** when the app comes to the front: asks again an hour after the last time */
export const packOnFront = (u: PackUpdater, mode: PackUpdate) => {
  if (!started || mode === false || appState() !== 'active') return;
  if (Date.now() - (readState().lastCheck || 0) >= HOUR) void checkPack(u, mode);
};

/** a newer pack now (the visitor asked: a page that is outdated); true: its pages are used */
export const updatePackNow = async (): Promise<boolean> => {
  if (!active || active.mode === false) return false;
  const u = active.u;
  // one on its way: after it
  for (let i = 0; busy && i < 300; i++) await pause(200);
  const before = u.inUse()?.version || 0;
  await checkPack(u, 'ask', true);
  return (u.inUse()?.version || 0) > before;
};

/** the preview of the content on this device: its code ('' none), whether the site took it, the preview version in use */
export const packPreview = () => previewSignal();
/**
 * The preview code of the app ('' none): with it the app asks the site for previews too (the site's App packs: the
 * preview code); without it a preview in use goes and the release comes back at once. Asks the site now.
 */
export const setPackPreview = async (code: string) => {
  const c = String(code || '').trim();
  storage.set(PREVIEW, c || null);
  setPreviewSignal({ code: c, version: previewSignal().version });
  if (!active) return packPreview();
  if (!c) backToRelease(active.u);
  told = 0;
  offered = 0;
  // asked now (also when the app doesn't take updates by itself: the visitor asked for a preview)
  await checkPack(active.u, 'ask');
  previewNow();
  return packPreview();
};
