// A menu (a doc of kind menu) as a visitor gets it: the texts in their language, the addresses worked out from the
// pages (a page's path with the values of its params), without what they may not see (an item for others, a page they
// may not open, a page that isn't published, a link that misses a value), and with the item of the page shown (active)
// and the items above it (trail). An item of records is an item for each record: the server reads them (records),
// an app with the pages of a pack asks the server for such a menu (hasRecords).

import type { CmsNode, MenuItemProps, MenuLink, MenuView, PageDoc, SiteInfo, Value } from './model';
import { accessOf, isObject } from './model';
import { resolveText, resolveValue, ValueScope } from './values';
import { walk } from './tree';
import { splitCopy } from './routes';

export interface MenuUser {
  id: string;
  name?: string;
  roles?: string[];
}

export interface MenuEnv {
  /** a doc in the language of the menu (a language copy first) */
  pick: (id: string) => PageDoc | undefined;
  lang: string;
  site: SiteInfo;
  user: MenuUser | null;
  /** the page shown: its id (without a language), its path (without the language) and params */
  pageId?: string;
  path: string;
  params: { [name: string]: string };
  /** the designer: items of pages that are not published or not for the editor stay (without an address) */
  editor?: boolean;
  /** the records of an item of records ({ to: 'records' }) and the field of their titles; none: no items */
  records?: (n: CmsNode, p: MenuItemProps, scope: ValueScope) => Promise<{ items: any[]; titleField?: string }>;
}

/** the menus that the nodes of a tree name (prop menu of Menu, SideMenu, FooterMenu, MenuButton, Breadcrumb) */
export const menuIdsOf = (root: CmsNode, out: Set<string>) =>
  walk(root, (n) => {
    const m = n.props?.menu;
    if (typeof m === 'string' && m) out.add(m);
  });

/** a menu with an item of records (only the server has them) */
export const hasRecords = (doc: PageDoc): boolean => {
  let found = false;
  walk(doc.root, (n) => {
    if (n.type === 'MenuItem' && (n.props as MenuItemProps | undefined)?.to === 'records') found = true;
  });
  return found;
};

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

/** may the visitor open the page (its access: signed in, roles) */
export const mayOpen = (doc: PageDoc, user: MenuUser | null) => {
  const access = accessOf(doc);
  if (!access || (!access.login && !access.roles?.length)) return true;
  if (!user) return false;
  const roles = access.roles || [];
  return !roles.length || roles.some((r) => r === 'login' || user.roles?.includes(r));
};

const MAX_DEPTH = 6;

/** a menu for the visitor; panels: the global blocks its items open (mega menus), added to */
export const resolveMenuIn = async (doc: PageDoc, env: MenuEnv, panels?: Set<string>): Promise<MenuView> => {
  const scope: ValueScope = {
    lang: env.lang,
    defaultLang: env.site.langs[0] || env.lang,
    texts: env.site.texts,
    scope: { user: env.user ? { id: env.user.id, name: env.user.name, roles: env.user.roles || [] } : null, params: env.params, lang: env.lang, path: env.path },
  };
  const text = (v: Value | undefined) => (v === undefined || v === null ? '' : resolveText(v, scope));
  const sees = (n: CmsNode, p: MenuItemProps) => {
    if (n.hidden) return false;
    if (p.show === 'guests' && env.user) return false;
    if (p.show === 'members' && !env.user) return false;
    if (Array.isArray(p.roles) && p.roles.length && !p.roles.some((r) => env.user?.roles?.includes(r))) return false;
    if (n.when !== undefined && n.when !== '' && !resolveValue(n.when, scope)) return false;
    return true;
  };
  // the address of a page with values; null: no such page (or not for the visitor), or a value missing
  const pageHref = (id: string | undefined, values: { [name: string]: string }, query?: string, hash?: string): string | null => {
    const page = id ? env.pick(id) : undefined;
    if (!page || page.kind !== 'page' || !page.path) return null;
    if (!env.editor && !mayOpen(page, env.user)) return null;
    const path = fillPath(page.path, values);
    if (path === null) return null;
    return path + (query ? `?${query.replace(/^\?/, '')}` : '') + (hash ? `#${hash.replace(/^#/, '')}` : '');
  };
  const baseId = (id?: string) => (id ? splitCopy(id).base : '');
  const shownId = baseId(env.pageId);

  const records = async (n: CmsNode, p: MenuItemProps): Promise<MenuLink[]> => {
    const got = env.records ? await env.records(n, p, scope) : undefined;
    if (!got) return [];
    const field = p.labelField || got.titleField || 'id';
    const param = p.recordParam || 'id';
    const page = p.recordPage;
    const out: MenuLink[] = [];
    for (const r of got.items) {
      const href = page ? pageHref(page, { [param]: String(r[param === 'id' ? 'id' : param] ?? r.id) }) : null;
      if (page && href === null && !env.editor) continue;
      const active = !!page && shownId === baseId(page) && String(env.params[param] ?? '') === String(r[param === 'id' ? 'id' : param] ?? r.id);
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
        if (href === null && !env.editor) continue;
        if (href !== null) link.href = href;
        if (p.page && shownId === baseId(p.page) && Object.entries(values).every(([k, v]) => String(env.params[k] ?? '') === v)) link.active = true;
      } else if (to === 'url') {
        const url = String(p.url || '').trim();
        if (!url && !env.editor) continue;
        if (url) {
          link.href = url;
          if (/^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith('//')) link.external = true;
          else if (url.split(/[?#]/)[0] === env.path) link.active = true;
        }
      } else if (to === 'logout') {
        if (!env.user && !env.editor) continue;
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
