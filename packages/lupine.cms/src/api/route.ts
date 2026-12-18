// The page of an address: its language (the start of the path), the page (a language copy 'en:home' first), its
// frame, the global blocks they use, the data of the page, and whether the visitor may see it.

import type { ServerRequest } from 'lupine.api';
import { CmsNode, DataSource, PageDoc, RouteResult, sameLang, SiteInfo, Value } from '../shared/model';
import { findRoute, splitLang } from '../shared/routes';
import { resolveNamed, resolveValue, ValueScope } from '../shared/values';
import { walk } from '../shared/tree';
import { DocSet, draftSet, getSite, publishedSet } from './store';
import { DataError, formCollection, getCollection, getRecord, listRecords, Who } from './collections';
import { bindFilter, Filter, FormCollection } from '../shared/collections';
import { getFlow, mayRunFlow, runFlow } from './flows';

export interface CmsUser {
  id: string;
  name?: string;
  roles?: string[];
  /** a member's (members.ts) */
  email?: string;
}

export interface DataContext {
  req: ServerRequest;
  lang: string;
  params: { [name: string]: string };
  user: CmsUser | null;
  /** an editor in the designer (a draft): what the page shows to the people it is for, they may see too */
  editor?: boolean;
}
export type DataFunction = (args: { [key: string]: unknown }, ctx: DataContext) => unknown | Promise<unknown>;
const dataFunctions = new Map<string, DataFunction>();
/** data that a page may take (a data source { from: 'call', name }): defineData('news.latest', async (args, ctx) => …) */
export const defineData = (name: string, fn: DataFunction) => void dataFunctions.set(name, fn);
export const dataNames = () => [...dataFunctions.keys()];

export interface RouteQuery {
  path?: string;
  /** a page by its id instead of a path (CmsView) */
  id?: string;
  /** the language of an app (its path has none) */
  lang?: string;
  /** the drafts: only for editors */
  draft?: boolean;
}

const refsOf = (root: CmsNode, out: Set<string>) =>
  walk(root, (n) => {
    if (n.type === '$ref' && n.ref) out.add(n.ref);
  });

export const resolveRoute = async (
  q: RouteQuery,
  req: ServerRequest,
  currentUser: (req: ServerRequest) => Promise<CmsUser | null>,
): Promise<{ route: RouteResult; site: SiteInfo; personal: boolean }> => {
  const site = await getSite();
  const langs = site.langs;
  const set: DocSet = q.draft ? await draftSet() : await publishedSet();
  const [rawPath, query] = (q.path || '/').split('?');
  const split = splitLang(rawPath, langs);
  const lang = split.lang || (q.lang && sameLang(langs, q.lang)) || langs[0];
  const pick = (id: string): PageDoc | undefined => set.docs.get(`${lang}:${id}`) || set.docs.get(id);

  const params: { [name: string]: string } = {};
  if (query) for (const pair of query.split('&')) if (pair) params[decodeURIComponent(pair.split('=')[0])] = decodeURIComponent((pair.split('=')[1] || '').replace(/\+/g, ' '));
  let page: PageDoc | undefined;
  let status: RouteResult['status'] = 200;
  if (q.id) page = pick(q.id);
  else {
    const found = findRoute(set.routes, split.path);
    if (found) {
      page = pick(found.item.id);
      Object.assign(params, found.params);
    }
  }
  if (!page) {
    status = 404;
    page = pick('404');
  }
  let user: CmsUser | null = null;
  // who may see it; not for the designer (a draft by its id): the editor builds the page, with its data
  if (!(q.draft && q.id) && page?.access && (page.access.login || page.access.roles?.length)) {
    user = await currentUser(req);
    const roles = page.access.roles || [];
    if (!user || (roles.length && !roles.some((r) => user!.roles?.includes(r)))) {
      status = 403;
      page = pick('403');
    }
  }
  // who is signed in: the data may depend on it, and pages show it
  if (!user) user = await currentUser(req);
  // the data (a record that isn't there: the page is 'not found')
  const ctx: DataContext = { req, lang, params, user, editor: !!q.draft };
  const who = async (): Promise<Who> => {
    if (q.draft) return { user: ctx.user, editor: true };
    if (!ctx.user) ctx.user = await currentUser(req);
    return { user: ctx.user };
  };
  let data: { [name: string]: unknown } = {};
  if (page?.data) {
    const got = await loadData(page.data, ctx, who);
    data = got.data;
    // the designer (a draft by its id) keeps the page it edits, with what data there is
    if (got.missing && q.draft && q.id) status = 404;
    else if (got.missing) {
      status = 404;
      page = pick('404');
      data = page?.data ? (await loadData(page.data, ctx, who)).data : {};
    }
  }
  let frame: PageDoc | undefined;
  if (page && page.kind === 'page') {
    const frameId = page.frame ?? site.defaultFrame;
    if (frameId && frameId !== 'none') frame = pick(frameId);
  }
  const globals: { [id: string]: PageDoc } = {};
  const want = new Set<string>();
  if (page) refsOf(page.root, want);
  if (frame) refsOf(frame.root, want);
  // global blocks inside global blocks
  for (let guard = 0; want.size && guard < 20; guard++) {
    const next = new Set<string>();
    for (const id of want) {
      if (globals[id]) continue;
      const g = pick(id);
      if (!g) continue;
      globals[id] = g;
      refsOf(g.root, next);
    }
    want.clear();
    for (const id of next) if (!globals[id]) want.add(id);
  }
  // the forms: the fields of their collections that the visitor may fill in (a form that sends to a flow they may
  // run: every field; the flow decides what is saved)
  const forms = new Map<string, boolean>();
  const formsOf = (root: CmsNode) =>
    walk(root, (n) => {
      if (n.type !== 'Form' || typeof n.props?.collection !== 'string' || !n.props.collection) return;
      const flow = typeof n.props.flow === 'string' && n.props.flow ? n.props.flow : '';
      forms.set(n.props.collection, (forms.get(n.props.collection) || false) || !!flow);
      if (flow) flowForms.add(flow);
    });
  const flowForms = new Set<string>();
  for (const d of [page, frame, ...Object.values(globals)]) if (d) formsOf(d.root);
  let mayFlow = false;
  for (const f of flowForms) {
    const def = await getFlow(f);
    if (def && mayRunFlow(def, await who())) mayFlow = true;
  }
  let collections: { [name: string]: FormCollection } | undefined;
  for (const [name, viaFlow] of forms) {
    const def = await getCollection(name);
    if (def) (collections ||= {})[name] = await formCollection(def, viaFlow && mayFlow ? { user: (await who()).user, editor: true } : await who());
  }
  // who is signed in (pages show their name, or Sign in): the page is theirs then (not kept by browsers)
  const shown = user ? { id: user.id, name: user.name, roles: user.roles || [], ...(user.email ? { email: user.email } : {}) } : null;
  return { route: { status, lang, path: split.path, params, page, frame, globals, data, user: shown, ...(collections ? { collections } : {}) }, site, personal: !!user };
};

const loadData = async (sources: { [name: string]: DataSource }, ctx: DataContext, who: () => Promise<Who>) => {
  const data: { [name: string]: unknown } = {};
  let missing = false;
  // a source sees the ones before it (a category by its slug, then the books of category.id), and the visitor (user)
  const scope = { lang: ctx.lang, defaultLang: ctx.lang, scope: { params: ctx.params, lang: ctx.lang, user: ctx.user ? { id: ctx.user.id, name: ctx.user.name, roles: ctx.user.roles || [] } : null, data } as { [k: string]: unknown } };
  for (const name of Object.keys(sources)) {
    const s = sources[name];
    try {
      if (s.from === 'static') data[name] = resolveValue(s.value, scope);
      else if (s.from === 'call') {
        const fn = dataFunctions.get(s.name);
        data[name] = fn ? await fn(resolveNamed(s.args, scope), ctx) : null;
        if (s.notFound && data[name] == null) missing = true;
      } else if (s.from === 'collection') {
        data[name] = await collectionData(s, scope, await who());
        if (s.notFound && (s.one || s.id !== undefined) && !data[name]) missing = true;
      } else if (s.from === 'flow') {
        // run to open a page (init): only its reading steps; logged when it fails
        const def = await getFlow(s.flow);
        const w = await who();
        if (def && mayRunFlow(def, w)) {
          const r = await runFlow(def, { input: resolveNamed(s.input, scope), mode: 'init', who: w, via: 'page', log: 'failed' });
          data[name] = r.ok ? (r.output ?? null) : null;
        } else data[name] = null;
      } else data[name] = null;
      scope.scope[name] = data[name];
    } catch (e: any) {
      // a bug, or a page that asks wrongly (a field it may not sort or filter by): the log says so
      if (!(e instanceof DataError) || e.status === 400) console.error(`cms data ${name}: ${e?.message || e}`);
      data[name] = null;
      if ((s.from === 'collection' && s.notFound && (s.one || s.id !== undefined)) || (s.from === 'call' && s.notFound)) missing = true;
    }
  }
  return { data, missing };
};

/** a list ({ items, total, page, pages, limit }), or one record (or null) */
const collectionData = async (s: Extract<DataSource, { from: 'collection' }>, scope: ValueScope, who: Who) => {
  const def = await getCollection(s.collection);
  if (!def) return null;
  const filter = s.filter ? (bindFilter(s.filter, (v) => resolveValue(v as Value, scope)) as Filter) : undefined;
  if (s.id !== undefined) {
    const id = Number(resolveValue(s.id, scope));
    if (!Number.isInteger(id) || id <= 0) return null;
    const item = await getRecord(def, id, who, s.expand);
    // the filter too (a record of another kind, not published …)
    if (item && filter) return (await listRecords(def, { filter: { _and: [{ id }, filter] }, limit: 1, fields: ['id'] }, who)).total ? item : null;
    return item;
  }
  if (s.one) return (await listRecords(def, { filter, sort: s.sort, limit: 1, fields: s.fields, expand: s.expand }, who)).items[0] ?? null;
  const limit = Math.min(Math.max(Math.floor(Number(s.limit) || 20), 1), 200);
  // the page: ?page=2 of the address unless it says otherwise
  const page = Math.max(Math.floor(Number(s.page === undefined ? (scope.scope as any).params?.page : resolveValue(s.page, scope)) || 1), 1);
  const r = await listRecords(def, { filter, sort: s.sort, limit, offset: (page - 1) * limit, fields: s.fields, expand: s.expand }, who);
  return { items: r.items, total: r.total, limit, page, pages: Math.max(Math.ceil(r.total / limit), 1) };
};
