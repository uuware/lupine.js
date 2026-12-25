// The menus of the site as a visitor gets them (shared/menus.ts), here with the records of their items of records.

import type { MenuView, PageDoc, SiteInfo, Value } from '../shared/model';
import { sameLang } from '../shared/model';
import { resolveValue } from '../shared/values';
import { findRoute, splitLang } from '../shared/routes';
import { fillPath, mayOpen, menuIdsOf, resolveMenuIn } from '../shared/menus';
import { bindFilter, Filter } from '../shared/collections';
import { DocSet, draftSet, getSite, publishedSet } from './store';
import { getCollection, listRecords, Who } from './collections';
import type { CmsUser } from './route';

export interface MenuContext {
  set: DocSet;
  lang: string;
  site: SiteInfo;
  user: CmsUser | null;
  /** the page shown: its id (without a language), its path (without the language) and params */
  pageId?: string;
  path: string;
  params: { [name: string]: string };
  who: () => Promise<Who>;
  /** the designer: items of pages that are not published or not for the editor stay (without an address) */
  editor?: boolean;
}

/** a doc of the set in the language (a copy 'en:main' first) */
export const pickDoc = (set: DocSet, lang: string, id: string): PageDoc | undefined => set.docs.get(`${lang}:${id}`) || set.docs.get(id);

export { fillPath, menuIdsOf };

/** a menu for the visitor; panels: the global blocks its items open (mega menus), added to */
export const resolveMenu = (doc: PageDoc, ctx: MenuContext, panels?: Set<string>): Promise<MenuView> =>
  resolveMenuIn(
    doc,
    {
      pick: (id) => pickDoc(ctx.set, ctx.lang, id),
      lang: ctx.lang,
      site: ctx.site,
      user: ctx.user,
      pageId: ctx.pageId,
      path: ctx.path,
      params: ctx.params,
      editor: ctx.editor,
      records: async (n, p, scope) => {
        const def = p.collection ? await getCollection(p.collection) : undefined;
        if (!def) return { items: [] };
        const filter = p.filter ? (bindFilter(p.filter, scope.scope) as Filter) : undefined;
        const limit = Math.min(Math.max(Math.floor(Number(p.limit) || 10), 1), 50);
        try {
          return { items: (await listRecords(def, { filter, sort: Array.isArray(p.sort) && p.sort.length ? p.sort : undefined, limit }, await ctx.who())).items, titleField: def.titleField };
        } catch (e: any) {
          console.error(`cms menu ${n.id}: ${e?.message || e}`);
          return { items: [] };
        }
      },
    },
    panels,
  );

/** the menus that these docs name, resolved; the global blocks of their panels are added to panels */
export const resolveMenus = async (docs: (PageDoc | undefined)[], ctx: MenuContext, panels?: Set<string>, into: { [id: string]: MenuView } = {}) => {
  const ids = new Set<string>();
  for (const d of docs) if (d) menuIdsOf(d.root, ids);
  for (const id of ids) {
    if (into[id]) continue;
    const doc = pickDoc(ctx.set, ctx.lang, id);
    // (a menu with an access of its own is not there for others)
    if (doc?.kind === 'menu' && (ctx.editor || mayOpen(doc, ctx.user))) into[id] = await resolveMenu(doc, ctx, panels);
  }
  return into;
};

/** the page of a path (without the language) and its params: which item is active in a menu asked for alone */
export const pageOfPath = (set: DocSet, path: string) => {
  const found = findRoute(set.routes, path.split('?')[0] || '/');
  return found ? { pageId: found.item.id, params: found.params } : { pageId: undefined, params: {} };
};

/**
 * One menu alone (an app's code: GET menu?id=main; the designer's canvas: a menu that a block was just given): for a
 * path (which item is active), in a language; with the global blocks that its items open
 */
export const menuAlone = async (
  id: string,
  q: { path?: string; lang?: string; draft?: boolean; pageId?: string; params?: { [name: string]: string } },
  user: CmsUser | null,
): Promise<{ menu: MenuView | null; panels: { [id: string]: PageDoc } }> => {
  const site = await getSite();
  const set = q.draft ? await draftSet() : await publishedSet();
  const split = splitLang((q.path || '/').split('?')[0], site.langs);
  const lang = split.lang || (q.lang && sameLang(site.langs, q.lang)) || site.langs[0];
  const doc = pickDoc(set, lang, id);
  if (doc?.kind !== 'menu' || (!q.draft && !mayOpen(doc, user))) return { menu: null, panels: {} };
  const shown = q.pageId ? { pageId: q.pageId, params: q.params || {} } : pageOfPath(set, split.path);
  const panels = new Set<string>();
  const who = async (): Promise<Who> => ({ user, ...(q.draft ? { editor: true } : {}) });
  const menu = await resolveMenu(doc, { set, lang, site, user, pageId: shown.pageId, path: split.path, params: shown.params, who, editor: !!q.draft }, panels);
  const out: { [id: string]: PageDoc } = {};
  for (const p of panels) {
    const g = pickDoc(set, lang, p);
    if (g && g.kind !== 'menu' && (q.draft || mayOpen(g, user))) out[p] = g;
  }
  return { menu, panels: out };
};
