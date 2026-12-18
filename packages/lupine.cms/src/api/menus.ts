// The menus of the site (docs of kind menu) as a visitor gets them: the texts in their language, the addresses
// worked out from the pages (a page's path with the values of its params), without what they may not see (an item
// for others, a page they may not open, a page that isn't published, a link that misses a value), and with the item
// of the page shown (active) and the items above it (trail). An item of records is an item for each record.

import type { CmsNode, MenuItemProps, MenuLink, MenuView, PageDoc, SiteInfo, Value } from '../shared/model';
import { accessOf, isObject, sameLang } from '../shared/model';
import { resolveText, resolveValue, ValueScope } from '../shared/values';
import { walk } from '../shared/tree';
import { findRoute, splitCopy, splitLang } from '../shared/routes';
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

/** the menus that the nodes of a tree name (prop menu of Menu, SideMenu, FooterMenu, MenuButton, Breadcrumb) */
export const menuIdsOf = (root: CmsNode, out: Set<string>) =>
  walk(root, (n) => {
    const m = n.props?.menu;
    if (typeof m === 'string' && m) out.add(m);
  });

/** a doc of the set in the language (a copy 'en:main' first) */
export const pickDoc = (set: DocSet, lang: string, id: string): PageDoc | undefined => set.docs.get(`${lang}:${id}`) || set.docs.get(id);

/** a path of a page with the values of its params ('/news/:id' and { id: 12 }: '/news/12'), or null when one is missing */
export const fillPath = (pattern: string, values: { [name: string]: string }): string | null => {
  const parts: string[] = [];
  for (const part of pattern.split('/').filter(Boolean)) {
    const name = part === '*' ? 'rest' : part[0] === ':' ? part.slice(1) : null;
    if (name === null) parts.push(part);
    else {
      const v = values[name];
      if (v === undefined || v === '') return null;
      parts.push(name === 'rest' ? v.split('/').map(encodeURIComponent).join('/') : encodeURIComponent(v));
    }
  }
  return '/' + parts.join('/');
};

const mayOpen = (doc: PageDoc, user: CmsUser | null) => {
  const access = accessOf(doc);
  if (!access || (!access.login && !access.roles?.length)) return true;
  if (!user) return false;
  const roles = access.roles || [];
  return !roles.length || roles.some((r) => r === 'login' || user.roles?.includes(r));
};

const MAX_DEPTH = 6;

/** a menu for the visitor; panels: the global blocks its items open (mega menus), added to */
export const resolveMenu = async (doc: PageDoc, ctx: MenuContext, panels?: Set<string>): Promise<MenuView> => {
  const scope: ValueScope = {
    lang: ctx.lang,
    defaultLang: ctx.site.langs[0] || ctx.lang,
    texts: ctx.site.texts,
    scope: { user: ctx.user ? { id: ctx.user.id, name: ctx.user.name, roles: ctx.user.roles || [] } : null, params: ctx.params, lang: ctx.lang, path: ctx.path },
  };
  const text = (v: Value | undefined) => (v === undefined || v === null ? '' : resolveText(v, scope));
  const sees = (n: CmsNode, p: MenuItemProps) => {
    if (n.hidden) return false;
    if (p.show === 'guests' && ctx.user) return false;
    if (p.show === 'members' && !ctx.user) return false;
    if (Array.isArray(p.roles) && p.roles.length && !p.roles.some((r) => ctx.user?.roles?.includes(r))) return false;
    if (n.when !== undefined && n.when !== '' && !resolveValue(n.when, scope)) return false;
    return true;
  };
  // the address of a page with values; null: no such page (or not for the visitor), or a value missing
  const pageHref = (id: string | undefined, values: { [name: string]: string }, query?: string, hash?: string): string | null => {
    const page = id ? pickDoc(ctx.set, ctx.lang, id) : undefined;
    if (!page || page.kind !== 'page' || !page.path) return null;
    if (!ctx.editor && !mayOpen(page, ctx.user)) return null;
    const path = fillPath(page.path, values);
    if (path === null) return null;
    return path + (query ? `?${query.replace(/^\?/, '')}` : '') + (hash ? `#${hash.replace(/^#/, '')}` : '');
  };
  const baseId = (id?: string) => (id ? splitCopy(id).base : '');
  const shownId = baseId(ctx.pageId);

  const records = async (n: CmsNode, p: MenuItemProps): Promise<MenuLink[]> => {
    const def = p.collection ? await getCollection(p.collection) : undefined;
    if (!def) return [];
    const filter = p.filter ? (bindFilter(p.filter, (v) => resolveValue(v as Value, scope)) as Filter) : undefined;
    const limit = Math.min(Math.max(Math.floor(Number(p.limit) || 10), 1), 50);
    let items: any[] = [];
    try {
      items = (await listRecords(def, { filter, sort: Array.isArray(p.sort) && p.sort.length ? p.sort : undefined, limit }, await ctx.who())).items;
    } catch (e: any) {
      console.error(`cms menu ${n.id}: ${e?.message || e}`);
      return [];
    }
    const field = p.labelField || def.titleField || 'id';
    const param = p.recordParam || 'id';
    const page = p.recordPage;
    const out: MenuLink[] = [];
    for (const r of items) {
      const href = page ? pageHref(page, { [param]: String(r[param === 'id' ? 'id' : param] ?? r.id) }) : null;
      if (page && href === null && !ctx.editor) continue;
      const active = !!page && shownId === baseId(page) && String(ctx.params[param] ?? '') === String(r[param === 'id' ? 'id' : param] ?? r.id);
      out.push({ id: `${n.id}-${r.id}`, label: text(r[field] as Value) || String(r.id), ...(href ? { href } : {}), ...(active ? { active, trail: true } : {}), items: [] });
    }
    return out;
  };

  const items = async (list: CmsNode[] | undefined, depth: number): Promise<MenuLink[]> => {
    const out: MenuLink[] = [];
    if (!list || depth > MAX_DEPTH) return out;
    for (const n of list) {
      if (!isObject(n) || n.type !== 'MenuItem') continue;
      const p = (n.props || {}) as MenuItemProps;
      if (!sees(n, p)) continue;
      const to = p.to || (p.page ? 'page' : p.url ? 'url' : 'none');
      const label = text(p.label);
      const link: MenuLink = { id: n.id, label, items: [] };
      if (to === 'page') {
        const values: { [name: string]: string } = {};
        for (const [k, v] of Object.entries(p.params || {})) values[k] = text(v);
        const href = pageHref(p.page, values, p.query, p.hash);
        if (href === null && !ctx.editor) continue;
        if (href !== null) link.href = href;
        if (p.page && shownId === baseId(p.page) && Object.entries(values).every(([k, v]) => String(ctx.params[k] ?? '') === v)) link.active = true;
      } else if (to === 'url') {
        const url = String(p.url || '').trim();
        if (!url && !ctx.editor) continue;
        if (url) {
          link.href = url;
          if (/^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith('//')) link.external = true;
          else if (url.split(/[?#]/)[0] === ctx.path) link.active = true;
        }
      } else if (to === 'logout') {
        if (!ctx.user && !ctx.editor) continue;
        link.action = 'logout';
      } else if (to === 'records') {
        const found = await records(n, p);
        // without a label the records are in its place
        if (!label) {
          out.push(...found);
          continue;
        }
        link.items = found;
      }
      if (p.newWindow) link.newWindow = true;
      if (p.icon !== undefined && p.icon !== '' && p.icon !== null) link.icon = p.icon;
      const description = text(p.description);
      if (description) link.description = description;
      const badge = text(p.badge);
      if (badge) link.badge = badge;
      if (typeof p.panel === 'string' && p.panel) {
        link.panel = p.panel;
        panels?.add(p.panel);
      }
      if (to !== 'records') link.items = await items(n.slots?.default, depth + 1);
      if (link.active || link.items.some((x) => x.trail)) link.trail = true;
      out.push(link);
    }
    return out;
  };
  const title = text(doc.meta?.title);
  return { id: splitCopy(doc.id).base, ...(title ? { title } : {}), items: await items(doc.root.slots?.default, 0) };
};

/** the menus that these docs name, resolved; the global blocks of their panels are added to panels */
export const resolveMenus = async (docs: (PageDoc | undefined)[], ctx: MenuContext, panels?: Set<string>, into: { [id: string]: MenuView } = {}) => {
  const ids = new Set<string>();
  for (const d of docs) if (d) menuIdsOf(d.root, ids);
  for (const id of ids) {
    if (into[id]) continue;
    const doc = pickDoc(ctx.set, ctx.lang, id);
    if (doc?.kind === 'menu') into[id] = await resolveMenu(doc, ctx, panels);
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
  if (doc?.kind !== 'menu') return { menu: null, panels: {} };
  const shown = q.pageId ? { pageId: q.pageId, params: q.params || {} } : pageOfPath(set, split.path);
  const panels = new Set<string>();
  const who = async (): Promise<Who> => ({ user, ...(q.draft ? { editor: true } : {}) });
  const menu = await resolveMenu(doc, { set, lang, site, user, pageId: shown.pageId, path: split.path, params: shown.params, who, editor: !!q.draft }, panels);
  const out: { [id: string]: PageDoc } = {};
  for (const p of panels) {
    const g = pickDoc(set, lang, p);
    if (g && g.kind !== 'menu') out[p] = g;
  }
  return { menu, panels: out };
};
