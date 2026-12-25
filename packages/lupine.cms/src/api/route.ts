// The page of an address: its language (the start of the path), the page (a language copy 'en:home' first), its
// frame, the global blocks they use, the data of the page, and whether the visitor may see it.

import { apiCache, getClientIp, ipLimitKey, isHttpsRequest, isTrustedProxyIp, type ServerRequest } from 'lupine.api';
import { changesOf, recordLive, signLive } from './live';
import { slotsData } from './slots';
import { accessOf, DataSource, I18nText, isObject, MenuView, PageDoc, RouteResult, sameLang, SiteInfo, Value } from '../shared/model';
import { MenuContext, menuAlone, resolveMenus } from './menus';
import { findRoute, splitLang } from '../shared/routes';
import { formChecksOf } from '../shared/checks';
import { codeModulesOf } from './code-modules';
import { limitCost } from '../shared/expr';
import { pickText, resolveNamed, resolveValue, ValueScope } from '../shared/values';
import { FormUse, formsIn, liveNamesOf, refsOf } from '../shared/page-parts';
import { DocSet, draftSet, getSite, publishedSet } from './store';
import { aggregateRecords, DataError, formCollection, getCollection, getRecord, HistoryItem, listRecords, recordHistory, Who } from './collections';
import { db } from './db';
import { bindFilter, CollectionDef, Filter, FormCollection } from '../shared/collections';
import { getFlow, mayRunFlow, runFlow } from './flows';
import { loginsOn } from './member-login';
import { mediaPublicUrl } from './media-store';

export { formsIn, liveNamesOf };
export type { FormUse };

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
  const access = page ? accessOf(page) : undefined;
  if (!(q.draft && q.id) && access && (access.login || access.roles?.length)) {
    user = await currentUser(req);
    const roles = access.roles || [];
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
  // the live data sources: the numbers of their collections before their data is read (the page follows from there:
  // a change while it is read is not missed)
  // (a record read by its secret, key: its own signed name, below)
  const liveNames = liveNamesOf(page?.data);
  let live = liveNames.length ? await changesOf(liveNames) : undefined;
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
  live = await keyLive(page?.data, data, live);
  // a card in the designer: the first record of its sample collection is its item
  if (page?.kind === 'card' && page.sample?.collection && q.draft && q.id) {
    const def = await getCollection(page.sample.collection);
    const first = def ? (await listRecords(def, { limit: 1 }, { user, editor: true }).catch(() => null))?.items?.[0] : undefined;
    if (first) data = { ...data, item: first };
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
  const addGlobals = () => {
    for (let guard = 0; want.size && guard < 20; guard++) {
      const next = new Set<string>();
      if (want.has('*')) {
        want.delete('*');
        for (const [key, d] of set.docs) if (d.kind === 'card' && !key.includes(':')) want.add(d.id);
      }
      for (const id of want) {
        if (globals[id]) continue;
        const g = pick(id);
        if (!g || g.kind === 'menu') continue;
        globals[id] = g;
        refsOf(g.root, next);
      }
      want.clear();
      for (const id of next) if (!globals[id]) want.add(id);
    }
  };
  addGlobals();
  // the menus that they show, for this visitor; the global blocks that their items open (mega menus), and the menus
  // in those
  const menus: { [id: string]: MenuView } = {};
  const mctx: MenuContext = { set, lang, site, user, pageId: page?.id, path: split.path, params, who, editor: !!q.draft };
  for (let guard = 0; guard < 3; guard++) {
    const panels = new Set<string>();
    await resolveMenus([page, frame, ...Object.values(globals)], mctx, panels, menus);
    for (const id of panels) if (!globals[id]) want.add(id);
    if (!want.size) break;
    addGlobals();
  }
  // the forms: the fields of their collections that the visitor may fill in (a form that sends to a flow they may
  // run: every field; the flow decides what is saved)
  const forms: FormUse[] = [];
  for (const d of [page, frame, ...Object.values(globals)]) if (d) forms.push(...formsIn(d.root));
  const collections = await formCollections(forms, who);
  const checks = await flowChecks(forms, who);
  const modules = await codeModulesOf([page, frame, ...Object.values(globals)]);
  // who is signed in (pages show their name, or Sign in): the page is theirs then (not kept by browsers)
  const shown = user ? { id: user.id, name: user.name, roles: user.roles || [], ...(user.email ? { email: user.email } : {}), ...((user as any).phone ? { phone: (user as any).phone } : {}) } : null;
  return {
    route: { status, lang, path: split.path, params, page, frame, globals, data, user: shown, origin: originOf(req), logins: loginsOn(), ...(mediaPublicUrl() ? { media: mediaPublicUrl() } : {}), ...(live && status === 200 ? { live } : {}), ...(collections ? { collections } : {}), ...(checks ? { checks } : {}), ...(modules ? { modules } : {}), ...(Object.keys(menus).length ? { menus } : {}) },
    site,
    personal: !!user,
  };
};

/** a live record read by its secret (an order by its code): its signed name, for whoever has the page */
const keyLive = async (sources: { [name: string]: DataSource } | undefined, data: { [name: string]: unknown }, live: { [name: string]: number } | undefined) => {
  for (const [name, s] of Object.entries(sources || {}) as [string, any][]) {
    const id = s?.from === 'collection' && s.key && s.live === true ? (data[name] as any)?.id : undefined;
    if (id === undefined || id === null) continue;
    const own = recordLive(s.collection, id);
    live = { ...(live || {}), [await signLive(own)]: (await changesOf([own]))[own] };
  }
  return live;
};

/**
 * the fields of the forms' collections that the visitor may fill in (a form that sends to a flow they may run: every
 * field; the flow decides what is saved)
 */
const formCollections = async (forms: FormUse[], who: () => Promise<Who>) => {
  // each collection: does a form of it send to a flow that the visitor may run
  const viaFlow = new Map<string, boolean>();
  for (const f of forms.slice(0, 50)) {
    if (typeof f?.collection !== 'string' || !f.collection) continue;
    const def = typeof f.flow === 'string' && f.flow && !viaFlow.get(f.collection) ? await getFlow(f.flow) : undefined;
    viaFlow.set(f.collection, !!viaFlow.get(f.collection) || (!!def && mayRunFlow(def, await who())));
  }
  let collections: { [name: string]: FormCollection } | undefined;
  for (const [name, flow] of viaFlow) {
    const def = await getCollection(name);
    if (def) (collections ||= {})[name] = await formCollection(def, flow ? { user: (await who()).user, editor: true } : await who());
  }
  return collections;
};

/** the checks of the flows that the forms send to, which a form runs before it sends (formChecksOf) */
const flowChecks = async (forms: FormUse[], who: () => Promise<Who>) => {
  let out: RouteResult['checks'];
  for (const name of new Set(forms.slice(0, 50).map((f) => f?.flow))) {
    const def = name ? await getFlow(name) : undefined;
    const list = def && mayRunFlow(def, await who()) ? formChecksOf(def.steps) : [];
    if (list.length) (out ||= {})[name!] = list;
  }
  return out;
};

/** what a page of an app's pack needs: its plan, kept by the site (page-plans.ts), and the address and params the app sent */
export interface PageDataQuery {
  /** the address of the page (without the language): its params come with it */
  path?: string;
  lang?: string;
  params?: { [name: string]: string };
  /** the data sources of the page, its frame and its global blocks: in order, each sees those before it */
  sources?: { [name: string]: DataSource };
  /** the forms and boards on the page */
  forms?: FormUse[];
  /** the menus it shows (their ids): resolved for the visitor */
  menus?: string[];
}

/**
 * The data of a page of an app's pack: its data sources run here with the visitor's rights
 * (as those of a page of the server do: the rules of the collections decide what they get), with who is signed in, the
 * fields of its forms, its menus and the live counters. missing: a record it needs is not there (a 404).
 */
export const pageData = async (q: PageDataQuery, req: ServerRequest, currentUser: (req: ServerRequest) => Promise<CmsUser | null>) => {
  const site = await getSite();
  const lang = (typeof q.lang === 'string' && sameLang(site.langs, q.lang)) || site.langs[0];
  const params: { [name: string]: string } = {};
  if (isObject(q.params)) for (const [k, v] of Object.entries(q.params).slice(0, 50)) if (typeof v === 'string' || typeof v === 'number') params[k.slice(0, 60)] = String(v).slice(0, 2000);
  const sources: { [name: string]: DataSource } = {};
  if (isObject(q.sources)) for (const [k, v] of Object.entries(q.sources).slice(0, 40)) if (isObject(v) && typeof (v as any).from === 'string') sources[k.slice(0, 60)] = v as DataSource;
  const user = await currentUser(req);
  const ctx: DataContext = { req, lang, params, user };
  const who = async (): Promise<Who> => ({ user: ctx.user });
  const names = liveNamesOf(sources);
  let live = names.length ? await changesOf(names) : undefined;
  const { data, missing } = await loadData(sources, ctx, who);
  live = await keyLive(sources, data, live);
  const forms = Array.isArray(q.forms) ? q.forms : [];
  const collections = await formCollections(forms, who);
  const checks = await flowChecks(forms, who);
  const menus: { [id: string]: MenuView } = {};
  const panels: { [id: string]: PageDoc } = {};
  for (const id of (Array.isArray(q.menus) ? q.menus : []).slice(0, 20)) {
    if (typeof id !== 'string' || !id) continue;
    const m = await menuAlone(id, { path: typeof q.path === 'string' ? q.path : '/', lang, params }, user);
    if (m.menu) menus[id] = m.menu;
    Object.assign(panels, m.panels);
  }
  const shown = user ? { id: user.id, name: user.name, roles: user.roles || [], ...(user.email ? { email: user.email } : {}), ...((user as any).phone ? { phone: (user as any).phone } : {}) } : null;
  return {
    data,
    missing,
    user: shown,
    ...(live && !missing ? { live } : {}),
    ...(collections ? { collections } : {}),
    ...(checks ? { checks } : {}),
    ...(Object.keys(menus).length ? { menus } : {}),
    ...(Object.keys(panels).length ? { panels } : {}),
  };
};

/** the address of the site as the browser or the app asked for it (behind a proxy: its X-Forwarded-*) */
export const originOf = (req: ServerRequest) => {
  const h = (req as any).headers || {};
  const first = (v: unknown) => String(v || '').split(',')[0].trim();
  // Host is what found the app. X-Forwarded-Host counts only when a proxy put its own address there (Host is this
  // computer or an address) and a trusted one says it: any client can send that header through a proxy that passes it
  let host = first(h.host) || 'localhost';
  const forwarded = first(h['x-forwarded-host']);
  if (forwarded && /^(localhost|[\d.]+|\[.*\]|[^.]+)(:\d+)?$/i.test(host) && isTrustedProxyIp((req as any).socket?.remoteAddress || '')) host = forwarded;
  const proto = isHttpsRequest(req) ? 'https' : 'http';
  return /^[a-zA-Z0-9.:[\]-]+$/.test(host) && /^https?$/.test(proto) ? `${proto}://${host}` : '';
};

/** a record's history for a page: the fields' labels and the options' texts in its language, and a line of text each */
const historyShown = (def: CollectionDef, items: HistoryItem[] | null, lang: string) => {
  if (!items) return null;
  const text = (v: unknown) => (v == null ? '' : typeof v === 'string' ? v : isObject(v) ? pickText(v as I18nText, lang, lang) : String(v));
  const fields = new Map(def.fields.map((f) => [f.name, f]));
  const shown = (field: string, v: unknown) => {
    const f = fields.get(field);
    if (v == null || v === '') return '';
    if (f?.options) {
      const o = f.options.find((o) => o.value === v);
      return o ? text(o.label ?? o.value) : String(v);
    }
    if (f?.type === 'bool') return v ? '✓' : '✗';
    // lines: the first column of each (the items)
    if (f?.type === 'lines' && Array.isArray(v)) {
      const first = f.columns?.[0]?.name;
      v = v.map((r) => (isObject(r) && first ? text(r[first]) : '')).filter(Boolean).join(', ');
    }
    const t = typeof v === 'object' ? JSON.stringify(v) : String(v);
    return t.length > 80 ? t.slice(0, 79) + '…' : t;
  };
  return items.map((h) => {
    const changes = h.changes.map((c) => ({ field: c.field, label: text(fields.get(c.field)?.label ?? c.field) || c.field, from: shown(c.field, c.from), to: shown(c.field, c.to) }));
    return { ...h, changes, text: changes.map((c) => `${c.label}: ${c.from || '—'} → ${c.to || '—'}`).join('; ') };
  });
};

const loadData = async (sources: { [name: string]: DataSource }, ctx: DataContext, who: () => Promise<Who>) => {
  const data: { [name: string]: unknown } = {};
  let missing = false;
  // records seen, counted once the page is found (not a 404 because of a source after it)
  const counts: [string, number][] = [];
  // a source sees the ones before it (a category by its slug, then the books of category.id), and the visitor (user)
  const scope = {
    lang: ctx.lang,
    defaultLang: ctx.lang,
    // (all the expressions of the page together: limitCost)
    scope: limitCost({ params: ctx.params, lang: ctx.lang, site: { url: originOf(ctx.req) }, user: ctx.user ? { id: ctx.user.id, name: ctx.user.name, roles: ctx.user.roles || [] } : null, data } as { [k: string]: unknown }),
  };
  for (const name of Object.keys(sources)) {
    const s = sources[name];
    try {
      if (s.when !== undefined && s.when !== '' && !resolveValue(s.when, scope)) {
        data[name] = null;
        scope.scope[name] = null;
        continue;
      }
      if (s.from === 'static') data[name] = resolveValue(s.value, scope);
      else if (s.from === 'call') {
        const fn = dataFunctions.get(s.name);
        data[name] = fn ? await fn(resolveNamed(s.args, scope), ctx) : null;
        if (s.notFound && data[name] == null) missing = true;
      } else if (s.from === 'collection') {
        data[name] = await collectionData(s, scope, await who());
        if (s.count && !ctx.editor && data[name] && typeof data[name] === 'object' && Number.isInteger((data[name] as any).id)) counts.push([s.collection, (data[name] as any).id]);
        if (s.notFound && (s.one || s.id !== undefined || s.key) && !data[name]) missing = true;
      } else if (s.from === 'aggregate') {
        const def = await getCollection(s.collection);
        const filter = s.filter ? (bindFilter(s.filter, scope.scope) as Filter) : undefined;
        data[name] = def ? await aggregateRecords(def, { filter, group: s.group, measures: s.measures, sort: s.sort, limit: s.limit, expand: s.expand }, await who()) : null;
      } else if (s.from === 'history') {
        const def = await getCollection(s.collection);
        const id = Number(resolveValue(s.id, scope));
        data[name] = def && Number.isInteger(id) ? historyShown(def, await recordHistory(def, id, await who(), s.limit), ctx.lang) : null;
      } else if (s.from === 'slots') {
        data[name] = await slotsData(s, (v) => resolveValue(v as Value, scope), scope.scope);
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
      if ((s.from === 'collection' && s.notFound && (s.one || s.id !== undefined || s.key)) || (s.from === 'call' && s.notFound)) missing = true;
    }
  }
  if (!missing) for (const [c, id] of counts) await countView(c, id, getClientIp(ctx.req as any));
  return { data, missing };
};

// ---- views (a data source's count: the fields with views: true): once a visitor in 10 minutes, added up here and
// written every half minute (not a write for every page)
const views = new Map<string, number>();
let viewTimer: ReturnType<typeof setInterval> | undefined;
/** who saw which record lately: when they count again */
const seenBy = new Map<string, number>();
const SEEN_FOR = 10 * 60 * 1000;
const countView = async (collection: string, id: number, ip: string) => {
  const def = await getCollection(collection);
  const fields = (def?.fields || []).filter((f) => f.views && (f.type === 'int' || f.type === 'number')).map((f) => f.name);
  if (!fields.length) return;
  const now = Date.now();
  const who = `${ip}\u0000${collection}\u0000${id}`;
  if ((seenBy.get(who) || 0) > now) return;
  if (seenBy.size > 50000) for (const [k, until] of seenBy) if (until <= now) seenBy.delete(k);
  if (seenBy.size > 50000) seenBy.clear();
  seenBy.set(who, now + SEEN_FOR);
  for (const field of fields) addView(collection, id, field);
};
const addView = (collection: string, id: number, field: string) => {
  const k = `${collection}\u0000${id}\u0000${field}`;
  views.set(k, (views.get(k) || 0) + 1);
  if (!viewTimer) {
    viewTimer = setInterval(() => void flushViews(), 30000);
    (viewTimer as any).unref?.();
  }
};
/** the views counted so far, into their records (tests call it; the timer otherwise) */
export const flushViews = async () => {
  if (!views.size) return;
  const all = [...views];
  views.clear();
  for (const [k, n] of all) {
    const [collection, id, field] = k.split('\u0000');
    const def = await getCollection(collection);
    const f = def?.fields.find((x) => x.name === field);
    if (!def || !f || (f.type !== 'int' && f.type !== 'number')) continue;
    // not a change of the record (its updated_at stays)
    const d = await db();
    await d.execute(`UPDATE $__c_${def.name} SET ${d.escapeId(field)} = COALESCE(${d.escapeId(field)}, 0) + ? WHERE id = ?`, [n, Number(id)]).catch((e: any) => console.error(`cms views ${collection}.${field}: ${e?.message || e}`));
  }
};

/** the server reads it all (a record by its secret: only the fields of the collection's byKey) */
const SERVER: Who = { user: null, editor: true };

/** words in any of the fields: { _and: [{ _or: [{ title: { _contains: w } }, …] }, …] } (8 words at most) */
export const searchFilter = (q: unknown, fields: string[]): Filter | undefined => {
  const words = String(q ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 8)
    .map((w) => w.slice(0, 50));
  if (!words.length || !fields.length) return undefined;
  return { _and: words.map((w) => ({ _or: fields.slice(0, 6).map((f) => ({ [f]: { _contains: w } })) })) } as Filter;
};

/** a filter only by these fields (a record by its secret: what else it may be filtered by), else undefined */
const keepFields = (f: Filter, fields: Set<string>): Filter | undefined => {
  if (!isObject(f)) return undefined;
  for (const [k, v] of Object.entries(f)) {
    if (k === '_and' || k === '_or') {
      if (!Array.isArray(v) || v.some((x) => !keepFields(x as Filter, fields))) return undefined;
    } else if (k === '_not') {
      if (!keepFields(v as Filter, fields)) return undefined;
    } else if (!fields.has(k)) return undefined;
  }
  return f;
};

// secrets that weren't there (a record by its key): at most 60 in 15 minutes from one address, or somebody tries them all
const MISSES = 60;
const MISS_WINDOW = 15 * 60000;
const misses = new Map<string, { at: number; n: number }>();
const addressOfRequest = () => {
  try {
    return ipLimitKey(getClientIp(apiCache.getAsyncStore().req as any));
  } catch {
    return ''; // not in a request (a job, a static export)
  }
};
const tooManyMisses = (ip: string) => {
  const m = misses.get(ip);
  return !!ip && !!m && Date.now() - m.at < MISS_WINDOW && m.n >= MISSES;
};
const missed = (ip: string) => {
  const t = Date.now();
  if (misses.size > 5000) for (const [k, v] of misses) if (t - v.at > MISS_WINDOW) misses.delete(k);
  const m = misses.get(ip);
  if (!m || t - m.at > MISS_WINDOW) misses.set(ip, { at: t, n: 1 });
  else m.n++;
  return null;
};

/** a list ({ items, total, page, pages, limit }), or one record (or null) */
const collectionData = async (s: Extract<DataSource, { from: 'collection' }>, scope: ValueScope, who: Who) => {
  const def = await getCollection(s.collection);
  if (!def) return null;
  let filter = s.filter ? (bindFilter(s.filter, scope.scope) as Filter) : undefined;
  if (s.key) {
    // a secret of its own, as the collection allows (byKey): its field, a value long enough, only its fields (some
    // of them: fields) and the filter (a table in use) by those fields
    const k = def.byKey;
    const value = resolveValue(s.key.value, scope);
    const ip = addressOfRequest();
    if (tooManyMisses(ip)) return null;
    if (!k || (s.key.field && s.key.field !== k.field) || typeof value !== 'string' || value.length < 4) return null;
    const allowed = ['id', ...k.fields];
    const fields = s.fields?.length ? allowed.filter((n) => s.fields!.includes(n)) : allowed;
    const by = { [k.field]: value } as Filter;
    const own = filter ? keepFields(filter, new Set(allowed)) : undefined;
    return (await listRecords(def, { filter: own ? ({ _and: [by, own] } as Filter) : by, limit: 1, fields, expand: s.expand?.filter((x) => allowed.includes(x)) }, SERVER)).items[0] ?? missed(ip);
  }
  if (s.search) {
    const words = searchFilter(resolveValue(s.search.q, scope), s.search.fields || []);
    if (words) filter = filter ? ({ _and: [filter, words] } as Filter) : words;
  }
  if (s.neighbors && (s.id !== undefined || s.one)) {
    const item = (s.id !== undefined ? await idRecord(def, s, scope, filter, who) : (await listRecords(def, { filter, sort: s.sort, limit: 1, fields: s.fields, expand: s.expand }, who)).items[0]) as any;
    if (!item) return null;
    return { ...item, ...(await neighborsOf(def, item, s.neighbors, who)) };
  }
  if (s.id !== undefined) return idRecord(def, s, scope, filter, who);
  if (s.one) return (await listRecords(def, { filter, sort: s.sort, limit: 1, fields: s.fields, expand: s.expand }, who)).items[0] ?? null;
  // how many on a page: ?size=30 of the address (a Pager's choice), else the data source's
  const asked = Number(s.size === undefined ? (scope.scope as any).params?.size : resolveValue(s.size, scope));
  const limit = Math.min(Math.max(Math.floor(Number.isInteger(asked) && asked > 0 ? asked : Number(s.limit) || 20), 1), 200);
  // the page: ?page=2 of the address unless it says otherwise
  const page = Math.max(Math.floor(Number(s.page === undefined ? (scope.scope as any).params?.page : resolveValue(s.page, scope)) || 1), 1);
  const r = await listRecords(def, { filter, sort: s.sort, limit, offset: (page - 1) * limit, fields: s.fields, expand: s.expand }, who);
  return { items: r.items, total: r.total, limit, page, pages: Math.max(Math.ceil(r.total / limit), 1) };
};

const idRecord = async (def: CollectionDef, s: Extract<DataSource, { from: 'collection' }>, scope: ValueScope, filter: Filter | undefined, who: Who) => {
  const id = Number(resolveValue(s.id, scope));
  if (!Number.isInteger(id) || id <= 0) return null;
  const item = await getRecord(def, id, who, s.expand);
  // the filter too (a record of another kind, not published …)
  if (item && filter) return (await listRecords(def, { filter: { _and: [{ id }, filter] }, limit: 1, fields: ['id'] }, who)).total ? item : null;
  return item;
};

/** the records just before and after one by a field (that they may list), within the same value of another */
const neighborsOf = async (def: CollectionDef, item: { [k: string]: unknown }, n: { by: string; within?: string }, who: Who) => {
  const value = item[n.by];
  if (value === undefined || value === null) return { prev: null, next: null };
  const within = n.within ? item[n.within] : undefined;
  const base: Filter[] = n.within ? [{ [n.within]: within && typeof within === 'object' ? (within as any).id : within } as Filter] : [];
  const fields = ['id', n.by, ...(def.titleField && def.titleField !== n.by ? [def.titleField] : [])];
  const one = async (op: '_lt' | '_gt', sort: string) => {
    const r = await listRecords(def, { filter: { _and: [...base, { [n.by]: { [op]: value } } as Filter] } as Filter, sort: [sort], limit: 1, fields }, who).catch(() => null);
    const x = r?.items[0] as any;
    return x ? { id: x.id, [n.by]: x[n.by], ...(def.titleField ? { title: x[def.titleField] } : {}) } : null;
  };
  return { prev: await one('_lt', '-' + n.by), next: await one('_gt', n.by) };
};

/** the pages of the admin's menu (published) that this account may open, in their order */
export const adminMenuOf = async (user: CmsUser): Promise<{ id: string; path: string; label: I18nText | string; icon?: string; order: number }[]> => {
  const set = await publishedSet();
  const out: { id: string; path: string; label: I18nText | string; icon?: string; order: number }[] = [];
  for (const d of set.docs.values()) {
    if (d.kind !== 'page' || !d.adminMenu || !d.path || d.id.includes(':') || d.path.includes(':')) continue;
    const access = accessOf(d);
    const roles = access?.roles || [];
    if (roles.length && !roles.some((r) => r === 'login' || user.roles?.includes(r))) continue;
    const title = d.meta?.title;
    const label = d.adminMenu.label || (typeof title === 'string' || (title && typeof title === 'object' && !('$bind' in title) && !('$expr' in title) && !('$t' in title)) ? (title as I18nText | string) : d.id);
    out.push({ id: d.id, path: d.path, label, ...(d.adminMenu.icon ? { icon: d.adminMenu.icon } : {}), order: d.adminMenu.order ?? 100 });
  }
  return out.sort((a, b) => a.order - b.order || a.path.localeCompare(b.path));
};
