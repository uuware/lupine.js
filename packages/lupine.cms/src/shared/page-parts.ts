// What a page needs besides itself (the server for a page it sends, an app for a page of its pack): the global blocks
// and cards it shows, its forms, the collections its live data sources follow.
import type { CmsNode, DataSource, DocKind, SiteInfo } from './model';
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

/** the collections of the live data sources (a record read by its secret: its own signed name, on the server) */
export const liveNamesOf = (sources: { [name: string]: DataSource } | undefined): string[] =>
  [...new Set(Object.values(sources || {}).flatMap((s: any) => (!s ? [] : Array.isArray(s.live) ? s.live.filter((x: unknown) => typeof x === 'string') : s.live && typeof s.collection === 'string' && !s.key ? [s.collection] : [])))] as string[];

// ---- the pack of an app (lupine-cms app-pack build: api/app-pack.ts makes it, render/pack.ts reads it)

/** the version of what a pack holds (boot, d/<key>): an app reads the packs of its version and older */
export const PACK_FORMAT = 1;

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
  /** the pictures the pages show (entries m/<name>, of /api/cms/media/<name>) and their sizes */
  media?: { [name: string]: number };
}
/** where the files of the site's media are (a page points to /api/cms/media/2026-12/hero-x7k2pq.jpg) */
export const MEDIA_PREFIX = '/api/cms/media/';
