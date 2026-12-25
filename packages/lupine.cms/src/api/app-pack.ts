// The pages of a pack (lupine-cms app-pack build, with the release key): what is published, as the app needs it to
// show the pages without asking for them. The pages everybody may see (those with access go on coming from the server)
// and what they show: their frames, global blocks (in each other too), cards, menus and the blocks those open, the
// language copies of the languages chosen, the pages 404 and 403, the pictures they show (files of the media up to
// 1 MB, 10 MB in all; the CLI downloads them). The data never: the app asks page-data for it.

import { accessOf, DocKind, isObject, PageDoc } from '../shared/model';
import { splitCopy } from '../shared/routes';
import { menuIdsOf } from '../shared/menus';
import { PACK_FORMAT, PackBoot, PagePlan, refsOf } from '../shared/page-parts';
import { walk } from '../shared/tree';
import { mediaStat } from './media';
import { plansOf } from './page-plans';
import { getSite, publishedSet } from './store';

export interface AppPackQuery {
  /** the name of the pack (of the app): cms-shop */
  app?: string;
  version?: number;
  /** the pages: their paths ('/p/:id'), a start of paths ('/p/*'), or ids; none: all */
  include?: string[];
  exclude?: string[];
  /** the languages (their copies); none: all of the site */
  langs?: string[];
  /** false: no pictures (the app downloads them from the site) */
  media?: boolean;
}

export interface AppPackAnswer {
  boot: PackBoot;
  /** what the pages need of the server, by the ids in boot.plans: the site keeps them (keepPlans) when the pack is used */
  plans: Map<string, PagePlan>;
  /** the entries: boot and d/<key>, as texts */
  entries: [string, string][];
  /** the pages left out and why: access (only for some), excluded, not chosen (include) */
  left: { id: string; path?: string; why: 'access' | 'excluded' | 'not_included' }[];
  /** the files of the media the pages show that go in (m/<name>: the CLI downloads them), and those that don't */
  media: { name: string; size: number }[];
  mediaLeft: { name: string; why: 'too_big' | 'too_much' | 'missing' }[];
}

/** the most of a file of the media in a pack, and of all of them */
export const PACK_MEDIA_FILE = 1024 * 1024;
export const PACK_MEDIA_ALL = 10 * 1024 * 1024;
// /api/cms/media/<name> in a doc (MEDIA_PREFIX)
const MEDIA_URL = /\/api\/cms\/media\/([A-Za-z0-9][\w./-]*\.[A-Za-z0-9]+)/g;

/** a page by a pattern: its path, a start of paths ('/p/*': '/p/…'), its id */
const matches = (doc: PageDoc, pattern: string) => {
  const base = splitCopy(doc.id).base;
  if (pattern === base || pattern === doc.path) return true;
  if (pattern.endsWith('/*') && doc.path) {
    const start = pattern.slice(0, -1);
    return doc.path.startsWith(start) || doc.path === pattern.slice(0, -2);
  }
  return false;
};

const strings = (v: unknown): string[] | undefined => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x).slice(0, 500) : undefined);

export const appPackEntries = async (q: AppPackQuery): Promise<AppPackAnswer> => {
  const site = await getSite();
  const set = await publishedSet();
  const app = typeof q.app === 'string' && /^[A-Za-z0-9._-]{1,60}$/.test(q.app) ? q.app : 'app';
  const version = Number.isInteger(q.version) && Number(q.version) > 0 ? Number(q.version) : 1;
  const include = strings(q.include);
  const exclude = strings(q.exclude) || [];
  const langs = (strings(q.langs) || site.langs).filter((l) => site.langs.includes(l));
  const left: AppPackAnswer['left'] = [];

  // the docs of a base id in the languages chosen: the doc itself and its copies
  const copies = new Map<string, string[]>();
  for (const key of set.docs.keys()) {
    const { lang, base } = splitCopy(key);
    if (lang && !langs.includes(lang)) continue;
    copies.set(base, [...(copies.get(base) || []), key]);
  }
  const keys = new Set<string>();
  const queue: string[] = [];
  const add = (base: string) => {
    for (const key of copies.get(base) || []) {
      if (keys.has(key)) continue;
      keys.add(key);
      queue.push(key);
    }
  };

  // the pages
  for (const [key, doc] of set.docs) {
    if (doc.kind !== 'page' || splitCopy(key).lang) continue;
    const access = accessOf(doc);
    const special = doc.id === '404' || doc.id === '403';
    if (access && (access.login || access.roles?.length)) left.push({ id: doc.id, ...(doc.path ? { path: doc.path } : {}), why: 'access' });
    else if (!special && exclude.some((p) => matches(doc, p))) left.push({ id: doc.id, ...(doc.path ? { path: doc.path } : {}), why: 'excluded' });
    else if (!special && include && !include.some((p) => matches(doc, p))) left.push({ id: doc.id, ...(doc.path ? { path: doc.path } : {}), why: 'not_included' });
    else add(doc.id);
  }

  // what they show, and what that shows
  const cards = () => {
    for (const [key, d] of set.docs) if (d.kind === 'card' && !splitCopy(key).lang) add(d.id);
  };
  for (let guard = 0; queue.length && guard < 100000; guard++) {
    const doc = set.docs.get(queue.shift()!);
    if (!doc) continue;
    if (doc.kind === 'page') {
      const frame = doc.frame ?? site.defaultFrame;
      if (frame && frame !== 'none') add(frame);
    }
    const refs = new Set<string>();
    refsOf(doc.root, refs);
    for (const r of refs) if (r === '*') cards();
    else add(r);
    const menus = new Set<string>();
    menuIdsOf(doc.root, menus);
    for (const m of menus) add(m);
    // a menu: the blocks its items open (mega menus)
    if (doc.kind === 'menu')
      walk(doc.root, (n) => {
        const panel = isObject(n.props) ? n.props.panel : undefined;
        if (typeof panel === 'string' && panel) add(panel);
      });
  }

  const sorted = [...keys].sort();
  const docs: { [key: string]: DocKind } = {};
  for (const k of sorted) docs[k] = set.docs.get(k)!.kind;
  // the pictures they show, the smaller first while there is room
  const media: AppPackAnswer['media'] = [];
  const mediaLeft: AppPackAnswer['mediaLeft'] = [];
  if (q.media !== false) {
    const names = new Set<string>();
    for (const k of sorted) for (const m of JSON.stringify(set.docs.get(k)).matchAll(MEDIA_URL)) names.add(m[1]);
    const found: { name: string; size: number }[] = [];
    for (const name of names) {
      const size = (await mediaStat(name))?.size || 0;
      if (!size) mediaLeft.push({ name, why: 'missing' });
      else if (size > PACK_MEDIA_FILE) mediaLeft.push({ name, why: 'too_big' });
      else found.push({ name, size });
    }
    let total = 0;
    for (const f of found.sort((a, b) => a.size - b.size || a.name.localeCompare(b.name)))
      if (total + f.size > PACK_MEDIA_ALL) mediaLeft.push({ name: f.name, why: 'too_much' });
      else (total += f.size), media.push(f);
    media.sort((a, b) => a.name.localeCompare(b.name));
  }
  const { ids, plans } = plansOf(new Map(sorted.map((k) => [k, set.docs.get(k)!])), site);
  const boot: PackBoot = { format: PACK_FORMAT, app, version, made: new Date().toISOString(), site, routes: set.routes, docs, plans: ids };
  if (media.length) boot.media = Object.fromEntries(media.map((m) => [m.name, m.size]));
  const entries = [['boot', JSON.stringify(boot)], ...sorted.map((k): [string, string] => [`d/${k}`, JSON.stringify(set.docs.get(k))])] as [string, string][];
  return { boot, plans, entries, left, media, mediaLeft };
};
