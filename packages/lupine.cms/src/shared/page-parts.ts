// What a page needs besides itself (the server for a page it sends, an app for a page of its pack): the global blocks
// and cards it shows, its forms, the collections its live data sources follow.
import type { ActionDef, CmsNode, DataSource, DocKind, PageDoc, SiteInfo } from './model';
import { hasRecords, menuIdsOf } from './menus';
import { walk } from './tree';

/** the global blocks and cards a document shows; a card chosen by the data ({{ group.card }}): '*' (every card) */
export const refsOf = (root: CmsNode, out: Set<string>) =>
  walk(root, (n) => {
    if (n.type === '$ref' && n.ref) out.add(n.ref);
    const card = n.props?.card;
    if (typeof card === 'string' && card) out.add(card.includes('{{') ? '*' : card);
    else if (card && typeof card === 'object') out.add('*');
  });

/** a form (or a board) of a page: its collection, and the flow it sends to */
export interface FormUse {
  collection: string;
  flow?: string;
}
/** the forms and boards in the nodes of a document */
export const formsIn = (root: CmsNode): FormUse[] => {
  const out: FormUse[] = [];
  walk(root, (n) => {
    if ((n.type !== 'Form' && n.type !== 'Board') || typeof n.props?.collection !== 'string' || !n.props.collection) return;
    // a board: the options of its field are its columns, and who may move a card
    const flow = n.type === 'Form' && typeof n.props.flow === 'string' && n.props.flow ? n.props.flow : '';
    out.push({ collection: n.props.collection, ...(flow ? { flow } : {}) });
  });
  return out;
};

/**
 * What a page sends from its nodes: a form or a button, the flow or the collection it sends to, and the names of the
 * values it gives (the fields of the form, the input of the action): a page in an app may be older than what the flow
 * needs now (api/page-plans.ts).
 */
export interface Sends {
  flow?: string;
  collection?: string;
  gives: string[];
}
export const sendsOf = (root: CmsNode): Sends[] => {
  const out: Sends[] = [];
  const actions = (list: ActionDef[] | undefined) => {
    for (const a of Array.isArray(list) ? list : []) {
      if (a?.action === 'if') {
        actions(a.then);
        actions(a.else);
      }
      if (a?.action !== 'flow.run') continue;
      if (typeof a.flow === 'string' && a.flow) out.push({ flow: a.flow, gives: Object.keys(a.input || {}).sort() });
      actions(a.onSuccess);
      actions(a.onError);
    }
  };
  walk(root, (n) => {
    for (const list of Object.values(n.events || {})) actions(list);
    if (n.type !== 'Form' || n.props?.account) return;
    const p = n.props || {};
    const flow = typeof p.flow === 'string' ? p.flow : '';
    const collection = typeof p.collection === 'string' ? p.collection : '';
    // a form that changes a record: what it doesn't show stays as it is
    if (!flow && (!collection || (p.id !== undefined && p.id !== 0 && p.id !== ''))) return;
    const gives = new Set<string>(Object.keys(p.extra && typeof p.extra === 'object' ? p.extra : {}));
    if (p.id !== undefined) gives.add('id');
    walk(n, (f) => void (f.type === 'FormField' && typeof f.props?.field === 'string' && gives.add(f.props.field)));
    out.push({ ...(flow ? { flow } : { collection }), gives: [...gives].sort() });
  });
  return out;
};

/** the docs a page is put together from: by an id, in the language of the page (its copy first) */
export interface DocPicker {
  pick: (id: string) => PageDoc | undefined;
  /** the ids of all the cards (a card chosen by the data) */
  cards: () => Iterable<string>;
  defaultFrame?: string;
}
export interface PageParts {
  frame?: PageDoc;
  globals: { [id: string]: PageDoc };
  /** its menus: those made of the docs, and those with records (only the server has them) */
  local: { id: string; doc: PageDoc }[];
  remote: string[];
  forms: FormUse[];
  sends: Sends[];
}
/** a page's frame, global blocks (also those that menus open), menus and forms; undefined: its frame isn't there */
export const partsOf = (doc: PageDoc, p: DocPicker): PageParts | undefined => {
  const { pick } = p;
  const frameId = doc.kind === 'page' ? doc.frame ?? p.defaultFrame : undefined;
  const frame = frameId && frameId !== 'none' ? pick(frameId) : undefined;
  if (frameId && frameId !== 'none' && !frame) return undefined;
  const globals: { [id: string]: PageDoc } = {};
  const want = new Set<string>();
  refsOf(doc.root, want);
  if (frame) refsOf(frame.root, want);
  const menuIds = new Set<string>();
  const all = () => [doc, frame, ...Object.values(globals)].filter((d): d is PageDoc => !!d);
  for (let guard = 0; want.size && guard < 20; guard++) {
    const next = new Set<string>();
    if (want.has('*')) {
      want.delete('*');
      for (const id of p.cards()) want.add(id);
    }
    for (const id of want) {
      if (globals[id]) continue;
      const g = pick(id);
      if (!g || g.kind === 'menu') continue;
      globals[id] = g;
      refsOf(g.root, next);
    }
    // the blocks that the items of menus open (all of them: some may not be for this visitor)
    for (const d of all()) menuIdsOf(d.root, menuIds);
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
  for (const d of all()) menuIdsOf(d.root, menuIds);
  const local: { id: string; doc: PageDoc }[] = [];
  const remote: string[] = [];
  for (const id of menuIds) {
    const m = pick(id);
    if (m?.kind !== 'menu') continue;
    if (hasRecords(m)) remote.push(id);
    else local.push({ id, doc: m });
  }
  return { frame, globals, local, remote, forms: all().flatMap((d) => formsIn(d.root)), sends: all().flatMap((d) => sendsOf(d.root)) };
};

/**
 * What the server works out for a page of a pack: its data sources, forms, menus of records. The site keeps it by its
 * id when the pack is made; an app sends only the id, so nobody sends the server expressions of their own.
 */
export interface PagePlan {
  sources: { [name: string]: DataSource };
  forms: FormUse[];
  menus: string[];
  sends: Sends[];
}
export const planOf = (doc: PageDoc, parts: PageParts): PagePlan => ({ sources: doc.data || {}, forms: parts.forms, menus: parts.remote, sends: parts.sends });

/** the collections of the live data sources (a record read by its secret: its own signed name, on the server) */
export const liveNamesOf = (sources: { [name: string]: DataSource } | undefined): string[] =>
  [...new Set(Object.values(sources || {}).flatMap((s: any) => (!s ? [] : Array.isArray(s.live) ? s.live.filter((x: unknown) => typeof x === 'string') : s.live && typeof s.collection === 'string' && !s.key ? [s.collection] : [])))] as string[];

// ---- the pack of an app (lupine-cms app-pack build: api/app-pack.ts makes it, render/pack.ts reads it)

/** the version of what a pack holds (boot, d/<key>): an app reads the packs of its version (2: plans) */
export const PACK_FORMAT = 2;

/** what an app starts with (the entry boot of a pack) */
export interface PackBoot {
  format: number;
  /** the name of the pack (of the app) */
  app: string;
  version: number;
  /** when it was made (ISO) */
  made: string;
  site: SiteInfo;
  /** the paths of all the pages published (most specific first): a page not in the pack comes from the server */
  routes: { path: string; id: string }[];
  /** the docs in the pack (entries d/<key>) and their kinds: { home: 'page', 'en:home': 'page', main: 'menu' } */
  docs: { [key: string]: DocKind };
  /** what the site knows the data of a page by (PagePlan): by the id of the page, and in a language where it differs ('zh:home') */
  plans: { [key: string]: string };
  /** the pictures the pages show (entries m/<name>, of /api/cms/media/<name>) and their sizes */
  media?: { [name: string]: number };
}
/** the name of an app's pack: it goes into the names of files and folders */
export const PACK_APP = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,59}$/;
/** where the files of the site's media are (a page points to /api/cms/media/2026-12/hero-x7k2pq.jpg) */
export const MEDIA_PREFIX = '/api/cms/media/';
