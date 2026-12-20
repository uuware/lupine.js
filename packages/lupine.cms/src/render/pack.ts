// The pages of a pack in an app (lupine-cms app-pack build; setCmsPack): the app finds the page of an address in it and
// shows it without asking for it. Only what the server has comes from the server, in one request (POST
// /api/cms/page-data, with the visitor's rights): the data of the page, the fields of its forms, its menus of records,
// who is signed in when the app doesn't know. A page that needs none of that comes at once. A page that isn't in the
// pack (only for some, newer than the pack) comes from the server as before (/api/cms/route).

import { createSignal, files, packs, Platform, webEnv } from 'lupine.native.core';
import { choosePack, PackUpdate } from './pack-update';
import type { DataSource, MenuView, PageDoc, RouteResult, SiteInfo } from '../shared/model';
import { accessOf, sameLang } from '../shared/model';
import { findRoute, splitLang } from '../shared/routes';
import { hasRecords, MenuUser, menuIdsOf, resolveMenuIn } from '../shared/menus';
import { FormUse, formsIn, MEDIA_PREFIX, PACK_FORMAT, PackBoot, refsOf } from '../shared/page-parts';
import { resolveValue } from '../shared/values';
import { walk } from '../shared/tree';

/** how the entries of a pack are read (packs.read of lupine.native.core; tests: readPack of static/pack.mjs) */
export interface PackReader {
  read(name: string): string | null;
}

let reader: PackReader | null = null;
let boot: PackBoot | null | undefined;
const docs = new Map<string, PageDoc | null>();
/** the file of the pack in use (the app's own, or a newer one it downloaded) */
let packFile: string | null = null;
let updateMode: PackUpdate = 'ask';

const READS_PACKS: string[] = ['android', 'ios', 'macos', 'windows', 'harmony'];
const fromFile = (file: string) => {
  packFile = file;
  reader = { read: (name) => packs.read(file, name) };
  boot = undefined;
  docs.clear();
  void extractMedia(file);
};

// ---- the pictures of the pack: once a version, as files of <cache>/cms-pack-media/<app>-<version> (an Image shows a
// file); until they are there, and those that aren't in the pack, from the site
const [mediaDir, setMediaDir] = createSignal('');
const extractMedia = async (file: string) => {
  setMediaDir('');
  const b = cmsPack();
  if (!b?.media || !Object.keys(b.media).length || !files.cache) return;
  const root = `${files.cache}/cms-pack-media`;
  const dir = `${root}/${b.app}-${b.version}`;
  try {
    await packs.extract(file, 'm/', dir);
    if (packFile !== file) return;
    setMediaDir(dir);
    // those of other versions
    for (const name of await files.list(root)) if (`${root}/${name}` !== dir) await files.remove(`${root}/${name}`);
  } catch (e: any) {
    console.warn(`[lupine.cms] the pictures of the pack: ${e?.message || e}`);
  }
};
/**
 * The file of a picture of the site (/api/cms/media/…) that is in the pack in use, once it is there; undefined: from
 * the site. Reads a signal: a picture shown before the files were there changes to its file.
 */
export const packedMedia = (src: string): string | undefined => {
  if (!src.startsWith(MEDIA_PREFIX)) return undefined;
  const dir = mediaDir();
  if (!dir) return undefined;
  const name = src.slice(MEDIA_PREFIX.length).split(/[?#]/)[0];
  return cmsPack()?.media?.[name] ? `${dir}/${name}` : undefined;
};

/**
 * The pack of the app: an imported .lcp (asset:/…), a file, or a reader; null: none (every page from the server).
 * Before the app starts (runApp). A web page never uses one (the server renders its pages), nor a mini program (the
 * platform updates it). update: a newer pack released on the site (lupine-cms app-pack release) is downloaded in the
 * background and used: 'ask' (default) now or at the next start, as the visitor chooses; 'next-launch' at the next
 * start; false never. key: of the packs of the site (default CMS_PACK_KEY of the env file of the build, which the app
 * has through "lupineNative": { "env": ["CMS_PACK_KEY"] } of its package.json).
 */
export const setCmsPack = (pack: string | PackReader | null, o: { update?: PackUpdate; key?: string } = {}) => {
  updateMode = o.update ?? 'ask';
  // a file is read in C++ (packs of lupine.native.core): the web and mini programs take every page from the server
  if (typeof pack === 'string' && READS_PACKS.includes(Platform.OS)) {
    packs.key(o.key ?? webEnv('CMS_PACK_KEY', ''));
    fromFile(choosePack(pack));
  } else {
    packFile = null;
    reader = typeof pack === 'string' ? null : pack;
    boot = undefined;
    docs.clear();
  }
};

/** the pages of another pack from now on (a newer one, downloaded) */
export const usePackFile = (file: string) => fromFile(file);
/** the pack in use: its file, name and version (null: none, or not from a file) */
export const packInUse = () => {
  const b = cmsPack();
  return b && packFile ? { file: packFile, app: b.app, version: b.version } : null;
};
export const packUpdateMode = () => updateMode;

/** what the pack starts with (its version, site, paths, docs), null without a pack (or one this version can't read) */
export const cmsPack = (): PackBoot | null => {
  if (boot !== undefined) return boot;
  boot = null;
  if (!reader) return null;
  try {
    const text = reader.read('boot');
    const b = text ? JSON.parse(text) : null;
    if (b && b.format <= PACK_FORMAT && Array.isArray(b.routes) && b.docs && typeof b.docs === 'object' && b.site) boot = b as PackBoot;
    else console.error('[lupine.cms] the pack is of a newer lupine.cms: the pages come from the server');
  } catch (e: any) {
    console.error(`[lupine.cms] pack: ${e?.message || e}`);
  }
  return boot;
};

const docOf = (key: string): PageDoc | undefined => {
  const b = cmsPack();
  if (!b || !b.docs[key]) return undefined;
  if (!docs.has(key)) {
    let d: PageDoc | null = null;
    try {
      const text = reader!.read(`d/${key}`);
      d = text ? (JSON.parse(text) as PageDoc) : null;
    } catch (e: any) {
      console.error(`[lupine.cms] pack ${key}: ${e?.message || e}`);
    }
    docs.set(key, d);
  }
  return docs.get(key) || undefined;
};

/** what an app asks for a page of its pack (POST /api/cms/page-data) */
export interface PageDataAsk {
  path: string;
  lang: string;
  params: { [name: string]: string };
  sources: { [name: string]: DataSource };
  forms: FormUse[];
  menus: string[];
}
/** and what it gets */
export interface PageDataGot {
  data: { [name: string]: unknown };
  missing?: boolean;
  user: RouteResult['user'];
  live?: { [name: string]: number };
  collections?: RouteResult['collections'];
  menus?: { [id: string]: MenuView };
  panels?: { [id: string]: PageDoc };
}

export interface PackedPage {
  /** what the server is asked; none: the page needs nothing of the server */
  ask?: PageDataAsk;
  /** the answer with what came (or what was kept; null: nothing came, the page needs nothing); user: who the app knows */
  finish: (got: PageDataGot | null, user: MenuUser | null, origin: string) => Promise<{ route: RouteResult; site: SiteInfo }>;
}

/**
 * The page of an address (or an id) in the pack, and what it needs of the server; undefined: not in the pack (the
 * server's). userKnown: the app knows who is signed in (else it asks with the page).
 */
export const packedPage = (r: { path?: string; id?: string; lang?: string }, userKnown: boolean): PackedPage | undefined => {
  const b = cmsPack();
  if (!b) return undefined;
  const site = b.site;
  const langs = site.langs;
  const [rawPath, query] = (r.path || '/').split('?');
  const split = splitLang(rawPath, langs);
  const lang = split.lang || (r.lang && sameLang(langs, r.lang)) || langs[0];
  const pick = (id: string) => docOf(`${lang}:${id}`) || docOf(id);
  const params: { [name: string]: string } = {};
  if (query)
    for (const pair of query.split('&'))
      if (pair) {
        try {
          params[decodeURIComponent(pair.split('=')[0])] = decodeURIComponent((pair.split('=')[1] || '').replace(/\+/g, ' '));
        } catch {
          // a broken one: left out
        }
      }
  let page: PageDoc | undefined;
  if (r.id) page = pick(r.id);
  else {
    const found = findRoute(b.routes, split.path);
    if (!found) return undefined;
    page = pick(found.item.id);
    Object.assign(params, found.params);
  }
  // not in the pack, or only for some: the server's
  const access = page ? accessOf(page) : undefined;
  if (!page || (access && (access.login || access.roles?.length))) return undefined;

  /** a page's frame, global blocks (also those that menus open) and menus; undefined: its frame isn't in the pack */
  const partsOf = (doc: PageDoc) => {
    const frameId = doc.kind === 'page' ? doc.frame ?? site.defaultFrame : undefined;
    const frame = frameId && frameId !== 'none' ? pick(frameId) : undefined;
    if (frameId && frameId !== 'none' && !frame) return undefined;
    const globals: { [id: string]: PageDoc } = {};
    const want = new Set<string>();
    refsOf(doc.root, want);
    if (frame) refsOf(frame.root, want);
    const menuIds = new Set<string>();
    for (let guard = 0; want.size && guard < 20; guard++) {
      const next = new Set<string>();
      if (want.has('*')) {
        want.delete('*');
        for (const [key, kind] of Object.entries(b.docs)) if (kind === 'card' && !key.includes(':')) want.add(key);
      }
      for (const id of want) {
        if (globals[id]) continue;
        const g = pick(id);
        if (!g || g.kind === 'menu') continue;
        globals[id] = g;
        refsOf(g.root, next);
      }
      // the blocks that the items of menus open (all of them: some may not be for this visitor)
      for (const d of [doc, frame, ...Object.values(globals)]) if (d) menuIdsOf(d.root, menuIds);
      for (const id of menuIds) {
        const m = pick(id);
        if (m?.kind === 'menu')
          walk(m.root, (n) => {
            const panel = n.props?.panel;
            if (typeof panel === 'string' && panel && !globals[panel]) next.add(panel);
          });
      }
      want.clear();
      for (const id of next) if (!globals[id]) want.add(id);
    }
    for (const d of [doc, frame, ...Object.values(globals)]) if (d) menuIdsOf(d.root, menuIds);
    const local: { id: string; doc: PageDoc }[] = [];
    const remote: string[] = [];
    for (const id of menuIds) {
      const m = pick(id);
      if (m?.kind !== 'menu') continue;
      if (hasRecords(m)) remote.push(id);
      else local.push({ id, doc: m });
    }
    const forms: FormUse[] = [];
    for (const d of [doc, frame, ...Object.values(globals)]) if (d) forms.push(...formsIn(d.root));
    return { frame, globals, local, remote, forms };
  };
  const parts = partsOf(page);
  if (!parts) return undefined;
  const sources = page.data || {};
  const needs = !userKnown || parts.forms.length > 0 || parts.remote.length > 0 || Object.values(sources).some((s) => s && s.from !== 'static');

  /** the data sources that the app works out itself (static), the others null */
  const localData = (from: { [name: string]: DataSource } | undefined, user: MenuUser | null, origin: string) => {
    const data: { [name: string]: unknown } = {};
    const scope = {
      lang,
      defaultLang: lang,
      scope: { params, lang, site: { url: origin }, user: user ? { id: user.id, name: user.name, roles: user.roles || [] } : null, data } as { [k: string]: unknown },
    };
    for (const [name, s] of Object.entries(from || {})) {
      let v: unknown = null;
      try {
        if (s.when !== undefined && s.when !== '' && !resolveValue(s.when, scope)) v = null;
        else if (s.from === 'static') v = resolveValue(s.value, scope);
      } catch {
        v = null;
      }
      data[name] = v;
      scope.scope[name] = v;
    }
    return data;
  };

  return {
    ...(needs ? { ask: { path: split.path, lang, params, sources, forms: parts.forms, menus: parts.remote } } : {}),
    finish: async (got, known, origin) => {
      const user = got ? got.user ?? null : known ? { id: known.id, ...(known.name !== undefined ? { name: known.name } : {}), roles: known.roles || [] } : null;
      let status: RouteResult['status'] = 200;
      let shown = page!;
      let p = parts;
      let data = got ? got.data || {} : localData(sources, user, origin);
      if (got?.missing) {
        status = 404;
        const notFound = pick('404');
        const nfParts = notFound ? partsOf(notFound) : undefined;
        if (notFound && nfParts) {
          shown = notFound;
          p = nfParts;
          data = localData(notFound.data, user, origin);
        }
      }
      const globals = { ...p.globals, ...(got?.panels || {}) };
      const menus: { [id: string]: MenuView } = { ...(got?.menus || {}) };
      for (const m of p.local) menus[m.id] = await resolveMenuIn(m.doc, { pick, lang, site, user, pageId: shown.id, path: split.path, params, editor: false });
      const route: RouteResult = {
        status,
        lang,
        path: split.path,
        params,
        page: shown,
        frame: p.frame,
        globals,
        data,
        user,
        origin,
        ...(got?.live && status === 200 ? { live: got.live } : {}),
        ...(got?.collections ? { collections: got.collections } : {}),
        ...(Object.keys(menus).length ? { menus } : {}),
      };
      return { route, site };
    },
  };
};
