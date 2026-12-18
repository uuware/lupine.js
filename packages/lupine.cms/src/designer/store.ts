// The state of the designer: the document being edited and its history, the selection, the language and the width
// being edited, the blocks (from the canvas), saving. Every change makes a new document (tree.ts), so undo is the
// list of the documents before.

import { accountForm } from '../shared/account';
import { localized } from '../shared/i18n';
import { saveChecked, timeText } from './ui';
import { createSignal } from 'lupine.web';
import type { BlockSchema, FieldDef } from '../blocks/registry';
import type { PendingChange } from '../shared/tables';
import { Breakpoint, CmsNode, DataSource, isBind, isExpr, MenuView, newId, PageDoc, SiteInfo, StyleProps, Value } from '../shared/model';
import { cloneNew, contains, duplicate, find, fixIds, insert, move, remove, siblings, unwrap, update, walk, wrap } from '../shared/tree';
import { errorsOf, Problem, validateDoc } from '../shared/validate';
import { Change, diffDocs } from '../shared/diff';
import { CANVAS_SOURCE, DESIGNER_SOURCE, FromCanvas, ToCanvas } from '../canvas/protocol';
import type { CollectionDef, FormCollection } from '../shared/collections';

export interface PageInfo {
  id: string;
  kind: PageDoc['kind'];
  path: string;
  title: string;
  rev: number;
  pub_rev: number;
  updated_at: string;
  updated_by: string;
  published_at: string;
  isPublished?: boolean;
  changed?: boolean;
}

export type SaveState = 'saved' | 'dirty' | 'saving' | 'error' | 'conflict';

// ---- the calls of the server

export const call = async (path: string, body?: object): Promise<any> => {
  try {
    const r = await fetch(`/api/cms/${path}`, {
      method: body ? 'POST' : 'GET',
      credentials: 'include',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await r.json().catch(() => null);
    return json && typeof json.status === 'string' ? json : { status: 'error', code: `http_${r.status}`, message: `HTTP ${r.status}` };
  } catch (e: any) {
    return { status: 'error', code: 'offline', message: String(e?.message || e) };
  }
};

// ---- signals

const [doc, setDocSignal] = createSignal<PageDoc | null>(null);
const [page, setPage] = createSignal<PageInfo | null>(null);
const [site, setSite] = createSignal<SiteInfo>({ langs: ['en'] });
const [selected, setSelected] = createSignal<string[]>([]);
const [hovered, setHovered] = createSignal<string | null>(null);
const [lang, setLangSignal] = createSignal('en');
/** the widths that a change of style applies to: this one and the wider ones (base: all) */
const [bp, setBpSignal] = createSignal<Breakpoint>('base');
const [schemas, setSchemas] = createSignal<{ [type: string]: BlockSchema }>({});
const [functions, setFunctions] = createSignal<{ name: string; label?: unknown }[]>([]);
const [saveState, setSaveState] = createSignal<SaveState>('saved');
const [message, setMessage] = createSignal('');
const [preview, setPreviewSignal] = createSignal(false);
const [problems, setProblems] = createSignal<Problem[]>([]);
const [canUndo, setCanUndo] = createSignal(false);
const [canRedo, setCanRedo] = createSignal(false);
/** the panel on the right: what the panel shows; a field to focus (a double click on the canvas) */
const [focusField, setFocusField] = createSignal<string | null>(null);
/** the pages of the site (links, frames, global blocks) */
const [pages, setPages] = createSignal<PageInfo[]>([]);
/** changed when the frame and the global blocks are loaded again */
const [globalsTick, setGlobalsTick] = createSignal(0);
/** a revision shown on the canvas instead of the draft (nothing can be changed meanwhile) */
export interface Viewing {
  rev: number;
  at: string;
  by: string;
  doc: PageDoc;
  /** from the revision to the draft */
  changes: Change[];
}
const [viewing, setViewing] = createSignal<Viewing | null>(null);
/** publishing (a copy of the draft at rev) or taking offline at a time */
export interface Schedule {
  page_id: string;
  action: 'publish' | 'unpublish';
  at: string;
  rev: number;
  note: string;
  created_at: string;
  created_by: string;
}
const [schedules, setSchedules] = createSignal<Schedule[]>([]);
/** the collections of the site (their definitions, how many records) */
export interface CollectionInfo {
  name: string;
  rev: number;
  count: number;
  updated_at: string;
  updated_by: string;
  /** the applied definition (the table follows it) */
  def: CollectionDef;
  /** saved, not yet applied: the definition, its renames ({ new: old }), what waits */
  draft?: { def: CollectionDef; renames: { [to: string]: string }; at: string; by: string; pending: PendingChange[] };
}
const [collections, setCollections] = createSignal<CollectionInfo[]>([]);
/** the flows: name, label, what starts it, its collection (forms) */
export interface FlowBrief {
  name: string;
  label?: unknown;
  trigger: string;
  collection?: string;
}
const [flows, setFlows] = createSignal<FlowBrief[]>([]);

export const ds = {
  doc, page, site, selected, hovered, lang, bp, schemas, functions, saveState, message, preview, problems, canUndo, canRedo, focusField, pages, globalsTick, viewing, schedules,
  collections, flows,
  setFocusField, setMessage, setSite, setSchedules,
};

/** the collections in a tab of their own (the designer's address with ?collections=1) */
export const openMenus = (id?: string) => window.open(`${location.pathname}?menus=1${id ? `&m=${encodeURIComponent(id)}` : ''}`, '_blank');
export const openCollections = (name?: string) =>
  window.open(`${location.pathname}?collections=1${name ? `&c=${encodeURIComponent(name)}` : ''}`, '_blank');

export const loadCollections = async () => {
  const [r, f] = await Promise.all([call('admin/collections'), call('admin/flows')]);
  if (f.status === 'ok')
    setFlows((f.flows as any[]).filter((x) => x.def).map((x) => ({ name: x.name, label: x.def.label, trigger: x.def.trigger?.type, collection: x.def.collection })));
  if (r.status !== 'ok') return false;
  setCollections((r.collections as CollectionInfo[]).filter((c) => c.def));
  sendAll();
  return true;
};
/** the flows in a tab of their own (?flows=1) */
export const openFlows = (name?: string) => window.open(`${location.pathname}?flows=1${name ? `&f=${encodeURIComponent(name)}` : ''}`, '_blank');
/** the definition of the collection of the Form around a node (or the Form itself) */
export const formCollectionAround = (id: string | undefined): CollectionDef | undefined => {
  const d = doc();
  if (!d || !id) return undefined;
  const f = find(d.root, id);
  if (!f) return undefined;
  const form = [...f.path, f.node].reverse().find((n) => n.type === 'Form');
  // a form of a member's account: its own fields
  const account = form?.props?.account;
  if (typeof account === 'string' && account) return accountForm(account);
  const name = form?.props?.collection;
  return typeof name === 'string' ? collections().find((c) => c.name === name)?.def : undefined;
};

/** the names an expression may use at a block: the data of the page and its frame, the params of the address, item
 *  and index inside a List, lang, path */
export const namesAround = (id: string | undefined): string[] => {
  const d = doc();
  if (!d) return [];
  const out: string[] = [];
  const defOf = (name: string) => collections().find((c) => c.name === name)?.def;
  const recordNames = (prefix: string, def: CollectionDef | undefined, expand?: string[]) => {
    out.push(`${prefix}.id`);
    for (const f of def?.fields || []) out.push(f.type === 'ref' && expand?.includes(f.name) ? `${prefix}.${f.name}.title` : `${prefix}.${f.name}`);
    out.push(`${prefix}.created_at`, `${prefix}.updated_at`);
  };
  const sources = { ...(loadedExtra.frame?.data || {}), ...(d.data || {}) };
  const isList = (s: DataSource) => s.from === 'collection' && s.id === undefined && !s.one;
  for (const [n, s] of Object.entries(sources)) {
    if (s.from === 'collection') {
      if (isList(s)) out.push(`${n}.items`, `${n}.total`, `${n}.page`, `${n}.pages`);
      else recordNames(n, defOf(s.collection), s.expand);
      continue;
    }
    // static, call, flow: what the sample data has
    const v = s.from === 'static' ? s.value : loadedExtra.data[n];
    if (v && typeof v === 'object' && !Array.isArray(v)) for (const k of Object.keys(v)) out.push(`${n}.${k}`);
    else out.push(n);
  }
  for (const m of (d.path || '').matchAll(/:(\w+)/g)) out.push(`params.${m[1]}`);
  if (Object.values(sources).some(isList)) out.push('params.page');
  // inside a List (its slots, not its own fields): the record of the nearest
  const f = id ? find(d.root, id) : undefined;
  const list = f ? [...f.path].reverse().find((n) => n.type === 'List') : undefined;
  if (list) {
    const items = list.props?.items;
    const src = isBind(items) ? items.$bind : isExpr(items) ? items.$expr : '';
    const m = /^\s*([A-Za-z_$][\w$]*)(\.items)?\s*$/.exec(src);
    const s = m ? sources[m[1]] : undefined;
    if (s && s.from === 'collection') recordNames('item', defOf(s.collection), s.expand);
    else out.push('item');
    out.push('index');
  }
  out.push('lang', 'path', 'user', 'user.name', 'user.id', 'user.roles', 'user.email');
  return [...new Set(out)];
};

/** the collections as the forms on the canvas know them (an editor may fill in every field) */
const formViews = (): { [name: string]: FormCollection } => {
  const out: { [name: string]: FormCollection } = {};
  const all = collections();
  for (const c of all) {
    const names = c.def.fields.map((f) => f.name);
    const refTitles: { [field: string]: string } = {};
    for (const f of c.def.fields) {
      const t = f.type === 'ref' ? all.find((x) => x.name === f.ref)?.def.titleField : undefined;
      if (t) refTitles[f.name] = t;
    }
    out[c.name] = { name: c.name, label: c.def.label, titleField: c.def.titleField, fields: c.def.fields, create: names, update: names, refTitles };
  }
  return out;
};

export const loadPages = async () => {
  const r = await call('admin/pages');
  if (r.status !== 'ok') return false;
  setPages(r.pages);
  setSite(r.site);
  return true;
};
/** a global block as the canvas has it (its exposed props) */
export const globalDoc = (id: string): PageDoc | undefined => loadedExtra.globals[id];
/** the frame of the page, shown at once: its document and the global blocks in it (drafts, as the designer shows them) */
export const setFrame = async (frame: string | undefined) => {
  setDocField((x) => ({ ...x, frame }));
  const id = frame || site().defaultFrame || 'none';
  if (id === 'none') {
    loadedExtra = { ...loadedExtra, frame: undefined };
    return sendAll();
  }
  const r = await call(`admin/page?id=${encodeURIComponent(id)}`);
  if (r.status !== 'ok') return setMessage(r.message || r.code);
  const f: PageDoc = r.page.draft;
  const refs: string[] = [];
  walk(f.root, (n) => void (n.type === '$ref' && n.ref && refs.push(n.ref)));
  const globals = { ...loadedExtra.globals };
  for (const g of refs) {
    if (globals[g]) continue;
    const rg = await call(`admin/page?id=${encodeURIComponent(g)}`);
    if (rg.status === 'ok') globals[g] = rg.page.draft;
  }
  loadedExtra = { ...loadedExtra, frame: f, globals };
  sendAll();
};

/** a global block that the page didn't use yet: fetched for the canvas */
export const ensureGlobal = async (id: string) => {
  if (loadedExtra.globals[id]) return;
  const r = await call(`admin/page?id=${encodeURIComponent(id)}`);
  if (r.status !== 'ok') return;
  loadedExtra = { ...loadedExtra, globals: { ...loadedExtra.globals, [id]: r.page.draft } };
  sendAll();
};

// ---- the canvas

let frameWindow: any = null;
let canvasReady = false;
let loadedExtra: { frame?: PageDoc; globals: { [id: string]: PageDoc }; menus?: { [id: string]: MenuView }; data: { [name: string]: unknown }; params: { [name: string]: string } } = { globals: {}, data: {}, params: {} };
// the language that the menus were resolved in (the server's: the site's first), and those that are not there
let menusLang = '';
const noMenu = new Set<string>();
/**
 * the menus that the page, its frame and its global blocks name, as the canvas shows them: fetched when a block was
 * given one, or in the language chosen (all again); a menu that was changed: again (all)
 */
export const ensureMenus = async (all = false) => {
  const d = doc();
  if (!d) return;
  const l = lang();
  if (all || l !== menusLang) {
    loadedExtra = { ...loadedExtra, menus: {} };
    noMenu.clear();
    menusLang = l;
  }
  const ids = new Set<string>();
  for (const x of [d, loadedExtra.frame, ...Object.values(loadedExtra.globals)]) if (x) walk(x.root, (n) => void (typeof n.props?.menu === 'string' && n.props.menu && ids.add(n.props.menu)));
  const want = [...ids].filter((id) => !loadedExtra.menus?.[id] && !noMenu.has(id));
  if (!want.length) return;
  for (const id of want) {
    const r = await call(`admin/menu/view?id=${encodeURIComponent(id)}&lang=${encodeURIComponent(l)}&page=${encodeURIComponent(d.id)}&params=${encodeURIComponent(JSON.stringify(loadedExtra.params || {}))}`);
    if (menusLang !== l) return;
    if (r.status !== 'ok') {
      noMenu.add(id);
      continue;
    }
    loadedExtra = { ...loadedExtra, menus: { ...loadedExtra.menus, [id]: r.menu }, globals: { ...r.panels, ...loadedExtra.globals } };
  }
  sendAll();
};
const toCanvas = (m: ToCanvas) => frameWindow?.postMessage({ source: DESIGNER_SOURCE, ...m }, location.origin);
export const attachCanvas = (win: any) => {
  frameWindow = win;
  canvasReady = false;
};
const sendAll = () => {
  setGlobalsTick((t) => t + 1);
  const d = doc();
  if (!d || !canvasReady) return;
  const v = viewing();
  if (canvasTheme) toCanvas({ type: 'theme', name: canvasTheme });
  toCanvas({ type: 'load', doc: v ? v.doc : d, frame: loadedExtra.frame, globals: loadedExtra.globals, menus: loadedExtra.menus, site: site(), lang: lang(), data: loadedExtra.data, params: loadedExtra.params, collections: formViews() });
  toCanvas({ type: 'select', ids: v ? [] : selected() });
  toCanvas({ type: 'preview', on: !!v || preview() });
  toCanvas({ type: 'scale', value: canvasScale });
  toCanvas({ type: 'ui', ...canvasUi });
};

/** the blocks and functions of the app, for AI agents (MCP: the server doesn't load the blocks); once, and again when they change */
let reported = '';
const reportBlocks = (schemas: BlockSchema[], functions: unknown) => {
  const text = JSON.stringify({ schemas, functions });
  if (text === reported) return;
  reported = text;
  void call('admin/blocks', { schemas, functions });
};

/** what the canvas says */
export const onCanvasMessage = (
  m: FromCanvas,
  actions: {
    edit: (id: string) => void;
    key: (m: Extract<FromCanvas, { type: 'key' }>) => void;
    menu?: (m: Extract<FromCanvas, { type: 'menu' }>) => void;
    files?: (m: Extract<FromCanvas, { type: 'files' }>) => void;
  },
) => {
  if (m.type === 'ready') {
    canvasReady = true;
    const map: { [type: string]: BlockSchema } = {};
    for (const s of m.schemas) map[s.type] = s;
    setSchemas(map);
    setFunctions(m.functions);
    reportBlocks(m.schemas, m.functions);
    sendAll();
  } else if (m.type === 'select') select(m.add ? toggle(selected(), m.id) : [m.id]);
  else if (m.type === 'hover') setHovered(m.id);
  else if (m.type === 'edit') {
    select([m.id]);
    actions.edit(m.id);
  } else if (m.type === 'drop') {
    if (m.drag.kind === 'new') insertBlock(m.drag.type, { parent: m.parent, slot: m.slot, index: m.index }, m.drag.node);
    else moveNode(m.drag.id, m.parent, m.slot, m.index);
  } else if (m.type === 'key') actions.key(m);
  else if (m.type === 'menu') actions.menu?.(m);
  else if (m.type === 'files') actions.files?.(m);
};
export const isCanvasMessage = (e: MessageEvent) => e.source === frameWindow && e.data?.source === CANVAS_SOURCE;

const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

// ---- loading

/** a revision on the canvas, and what changed since then; stopViewing: the draft again */
export const viewRevision = async (rev: number, info: { at: string; by: string }) => {
  const p = page();
  const d = doc();
  if (!p || !d) return;
  const r = await call(`admin/revision?id=${encodeURIComponent(p.id)}&rev=${rev}`);
  if (r.status !== 'ok') return setMessage(r.message || r.code);
  const old = r.doc as PageDoc;
  setViewing({ rev, at: info.at, by: info.by, doc: old, changes: diffDocs(old, d) });
  toCanvas({ type: 'select', ids: [] });
  toCanvas({ type: 'doc', doc: old });
  toCanvas({ type: 'preview', on: true });
};
export const stopViewing = () => {
  if (!viewing()) return;
  setViewing(null);
  const d = doc();
  if (d) toCanvas({ type: 'doc', doc: d });
  toCanvas({ type: 'select', ids: selected() });
  toCanvas({ type: 'preview', on: preview() });
};

export const load = async (id: string): Promise<boolean> => {
  setViewing(null);
  const [a, r] = await Promise.all([call(`admin/page?id=${encodeURIComponent(id)}`), call(routeOf(id, keptParams(id)))]);
  if (a.status !== 'ok') {
    setMessage(a.message || a.code);
    return false;
  }
  const info: PageInfo = a.page;
  const d: PageDoc = a.page.draft;
  delete (a.page as any).draft;
  setPage(info);
  setSchedules(a.schedules || []);
  if (r.status === 'ok') {
    setSite(r.site);
    loadedExtra = { frame: r.route.frame, globals: r.route.globals || {}, menus: r.route.menus || {}, data: r.route.data || {}, params: { ...keptParams(id), ...r.route.params } };
    menusLang = r.route.lang;
    noMenu.clear();
    // the default language first (the texts that the others fall back to); kept when another page is opened
    if (!langChosen || !r.site.langs.includes(lang())) setLangSignal(r.site.langs[0]);
  }
  past = [];
  future = [];
  setCanUndo(false);
  setCanRedo(false);
  setDocSignal(fixIds(d.root) === d.root ? d : { ...d, root: fixIds(d.root) });
  setSelected([]);
  setSaveState('saved');
  check();
  sendAll();
  void ensureMenus();
  return true;
};

/** the page's state (published, its revision) and its schedules again, not the draft (a time came: it was published) */
export const refreshInfo = async () => {
  const p = page();
  if (!p) return;
  const a = await call(`admin/page?id=${encodeURIComponent(p.id)}`);
  if (a.status !== 'ok' || page()?.id !== p.id) return;
  const { draft, ...info } = a.page;
  // the draft's revision is the one here (a save in between keeps its own)
  setPage({ ...info, rev: page()!.rev, changed: info.isPublished && info.pub_rev !== page()!.rev });
  setSchedules(a.schedules || []);
};

/** the frame and the global blocks again (after another document was saved) */
export const reloadAround = async () => {
  const d = doc();
  if (!d) return;
  const r = await call(routeOf(d.id, loadedExtra.params));
  if (r.status !== 'ok') return;
  loadedExtra = { frame: r.route.frame, globals: r.route.globals || {}, menus: r.route.menus || {}, data: r.route.data || {}, params: { ...r.route.params, ...loadedExtra.params } };
  menusLang = r.route.lang;
  noMenu.clear();
  sendAll();
  void ensureMenus();
};

// The params of the address for the preview (/b/:slug/:n: a book and a chapter): the data of the page is loaded with
// them; kept in the browser for each page.
const PARAMS_KEY = 'cms.designer.params.';
const keptParams = (id: string): { [name: string]: string } => {
  try {
    return JSON.parse(localStorage.getItem(PARAMS_KEY + id) || '{}');
  } catch {
    return {};
  }
};
const routeOf = (id: string, params: { [name: string]: string }) => {
  const query = Object.entries(params)
    .filter(([, v]) => v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  return `route?id=${encodeURIComponent(id)}&draft=1${query ? `&path=${encodeURIComponent('/?' + query)}` : ''}`;
};
export const setSampleParams = (params: { [name: string]: string }) => {
  loadedExtra = { ...loadedExtra, params };
  const d = doc();
  if (d) {
    try {
      localStorage.setItem(PARAMS_KEY + d.id, JSON.stringify(params));
    } catch {
      // no storage: only for now
    }
  }
  sendAll();
  // the data again, with these params
  void reloadAround();
};
export const sampleParams = () => loadedExtra.params;

// ---- history

/** a step of the history: the document and what was selected then */
interface Step {
  doc: PageDoc;
  sel: string[];
}
let past: Step[] = [];
let future: Step[] = [];
let lastMerge: { key: string; at: number } | null = null;

/**
 * A new document. merge: changes with the same key within a moment are one step of undo (typing in a field).
 */
export const setDoc = (next: PageDoc, merge?: string) => {
  const now = doc();
  if (!now || next === now) return;
  const t = Date.now();
  if (!(merge && lastMerge && lastMerge.key === merge && t - lastMerge.at < 1500)) {
    past.push({ doc: now, sel: selected() });
    if (past.length > 200) past.shift();
  }
  lastMerge = merge ? { key: merge, at: t } : null;
  future = [];
  setCanUndo(true);
  setCanRedo(false);
  setDocSignal(next);
  // what is selected and was removed
  const ids = selected().filter((id) => !!find(next.root, id));
  if (ids.length !== selected().length) select(ids);
  changed();
};

/** back to a step: its document, and its selection (of the nodes that are there) */
const restore = (step: Step) => {
  lastMerge = null;
  setDocSignal(step.doc);
  select(step.sel.filter((id) => !!find(step.doc.root, id)));
  changed();
};
export const undo = () => {
  const now = doc();
  const prev = past.pop();
  if (!now || !prev) return;
  future.push({ doc: now, sel: selected() });
  setCanUndo(past.length > 0);
  setCanRedo(true);
  restore(prev);
};
export const redo = () => {
  const now = doc();
  const next = future.pop();
  if (!now || !next) return;
  past.push({ doc: now, sel: selected() });
  setCanUndo(true);
  setCanRedo(future.length > 0);
  restore(next);
};

let timer: any;
const changed = () => {
  const d = doc();
  if (d) toCanvas({ type: 'doc', doc: d });
  void ensureMenus();
  setSaveState('dirty');
  check();
  clearTimeout(timer);
  // saved by itself a moment after the last change
  timer = setTimeout(() => void save(), 2500);
};

const check = () => {
  const d = doc();
  if (d) setProblems(validateDoc(d, { schemas: Object.values(schemas()), langs: site().langs }));
};

// ---- selection, language, width

export const select = (ids: string[]) => {
  setSelected(ids);
  toCanvas({ type: 'select', ids });
};
export const hover = (id: string | null) => {
  setHovered(id);
  toCanvas({ type: 'hover', id });
};
export const scrollTo = (id: string) => toCanvas({ type: 'scrollTo', id });
let langChosen = false;
export const setLang = (l: string) => {
  langChosen = true;
  setLangSignal(l);
  toCanvas({ type: 'lang', lang: l });
  void ensureMenus();
};
export const setBp = (b: Breakpoint) => setBpSignal(b);
// the theme of the canvas, once chosen in the toolbar: sent again when the canvas was loaded again
let canvasTheme = '';
export const setTheme = (name: string) => {
  canvasTheme = name;
  toCanvas({ type: 'theme', name });
};
let canvasScale = 1;
export const setCanvasScale = (value: number) => {
  canvasScale = value;
  toCanvas({ type: 'scale', value });
};
let canvasUi = { lang: 'en', xray: false };
/** the designer's language and the outlines of the blocks (x-ray), for the canvas */
export const setCanvasUi = (lang: string, xray: boolean) => {
  canvasUi = { lang, xray };
  toCanvas({ type: 'ui', ...canvasUi });
};
export const setPreview = (on: boolean) => {
  setPreviewSignal(on);
  toCanvas({ type: 'preview', on });
};

// ---- changes of nodes

export const node = (id: string): CmsNode | undefined => {
  const d = doc();
  return d ? find(d.root, id)?.node : undefined;
};
const withRoot = (fn: (root: CmsNode) => CmsNode, merge?: string) => {
  const d = doc();
  if (!d) return;
  const root = fn(d.root);
  if (root === d.root) return;
  // a global block: what the pages may change of a block that is gone goes too (undo brings both back)
  let exposed = d.exposed;
  if (exposed) {
    const kept = Object.entries(exposed).filter(([, x]) => !!find(root, x.node));
    if (kept.length !== Object.keys(exposed).length) exposed = kept.length ? Object.fromEntries(kept) : undefined;
  }
  setDoc({ ...d, root, exposed }, merge);
};

export const updateNode = (id: string, fn: (n: CmsNode) => CmsNode, merge?: string) => withRoot((root) => update(root, id, fn), merge);

export const setProp = (id: string, name: string, value: Value | undefined) =>
  updateNode(id, (n) => {
    const props = { ...(n.props || {}) };
    if (value === undefined) delete props[name];
    else props[name] = value;
    return { ...n, props };
  }, `prop:${id}:${name}`);

/** a style key at a width (undefined: not set there) */
export const setStyle = (id: string, at: Breakpoint | 'pressed', key: string, value: string | number | undefined) =>
  updateNode(id, (n) => {
    const style = { ...(n.style || {}) } as { [b: string]: StyleProps };
    const props = { ...(style[at] || {}) };
    if (value === undefined || value === '') delete props[key];
    else props[key] = value;
    if (Object.keys(props).length) style[at] = props;
    else delete style[at];
    return { ...n, style: Object.keys(style).length ? style : undefined };
  }, `style:${id}:${at}:${key}`);

/**
 * A global block: lets the pages that use it change a prop of one of its nodes (exposed), or not any more. The name
 * that the references keep their values under: the prop's, numbered when it is taken.
 */
export const toggleExposed = (nodeId: string, prop: string, label?: string) =>
  setDocField((d) => {
    const ex = { ...(d.exposed || {}) };
    const found = Object.keys(ex).find((k) => ex[k].node === nodeId && ex[k].prop === prop);
    if (found) delete ex[found];
    else {
      let name = prop;
      for (let i = 2; ex[name]; i++) name = `${prop}${i}`;
      ex[name] = { node: nodeId, prop, ...(label ? { label } : {}) };
    }
    return { ...d, exposed: Object.keys(ex).length ? ex : undefined };
  });
export const exposedName = (nodeId: string, prop: string) => {
  const ex = doc()?.exposed || {};
  return Object.keys(ex).find((k) => ex[k].node === nodeId && ex[k].prop === prop);
};

export const setDocField = (fn: (d: PageDoc) => PageDoc, merge?: string) => {
  const d = doc();
  if (d) setDoc(fn(d), merge);
};

/** a new node of a block: its slots as the block has them, its texts filled in (they are its content) */
export const makeNode = (type: string, from?: Omit<CmsNode, 'id'>): CmsNode => {
  if (from) return cloneNew({ ...(from as CmsNode), id: newId() });
  const s = schemas()[type];
  const props: { [key: string]: Value } = {};
  for (const f of s?.fields || []) if (['text', 'longtext', 'markdown'].includes(f.type) && f.default !== undefined) props[f.name] = localized(f.default, site().langs);
  const node: CmsNode = { id: newId(), type, ...(Object.keys(props).length ? { props } : {}) };
  if (s?.slots.length) {
    node.slots = {};
    for (const sl of s.slots) node.slots[sl.name] = (s.defaults?.slots?.[sl.name] || []).map((c) => cloneNew({ ...localized(c as CmsNode, site().langs), id: newId() }));
  }
  if (s?.defaults?.props) node.props = { ...localized(s.defaults.props, site().langs), ...(node.props || {}) };
  return node;
};

const takes = (parent: CmsNode, slot: string, type: string) => {
  const s = schemas()[parent.type]?.slots.find((x) => x.name === slot);
  if (!s || parent.type === '$ref') return false;
  if (s.accepts && !s.accepts.includes(type)) return false;
  const child = schemas()[type];
  return !child?.parents || child.parents.includes(parent.type);
};

/** a node of this type may go into this slot (moving: not into itself) */
export const canPlace = (parentId: string, slot: string, type: string, moving?: string) => {
  const d = doc();
  const parent = d && find(d.root, parentId)?.node;
  if (!d || !parent || !takes(parent, slot, type)) return false;
  return !moving || (moving !== parentId && !contains(d.root, moving, parentId));
};

/** where a new block goes: into the selected container, after the selected node, or at the end of the page */
const placeFor = (type: string): { parent: string; slot: string; index?: number } | null => {
  const d = doc();
  if (!d) return null;
  const id = selected()[0];
  const f = id ? find(d.root, id) : undefined;
  if (f) {
    const inside = schemas()[f.node.type]?.slots.find((s) => s.name === 'default');
    if (inside && takes(f.node, 'default', type)) return { parent: f.node.id, slot: 'default' };
    // after it, or after one of the nodes around it that is in a slot that takes it
    for (let at: typeof f | undefined = f; at && at.parent; at = find(d.root, at.parent.id)) {
      if (at.slot && takes(at.parent, at.slot, type)) return { parent: at.parent.id, slot: at.slot, index: at.index + 1 };
    }
  }
  const root = d.root;
  if (takes(root, 'default', type)) return { parent: root.id, slot: 'default' };
  return null;
};

/** where whole parts of a page go: the page, or a column of a Columns block (canvas: LEVELS) */
const LEVELS = new Set(['Column']);

/** a whole part of a page (a ready-made section): after the part of the page (or of the column) the selection is in */
const placeOnPage = (type: string): { parent: string; slot: string; index?: number } | null => {
  const d = doc();
  if (!d) return null;
  const id = selected()[0];
  const f = id ? find(d.root, id) : undefined;
  if (f) {
    const chain = [...f.path, f.node];
    let at = -1;
    for (let i = chain.length - 1; i >= 0; i--) if (LEVELS.has(chain[i].type) && takes(chain[i], 'default', type)) { at = i; break; }
    const level = at >= 0 ? chain[at] : d.root;
    const child = chain[at >= 0 ? at + 1 : 1];
    const c = child && find(d.root, child.id);
    if (c && c.parent && c.slot && takes(c.parent, c.slot, type)) return { parent: c.parent.id, slot: c.slot, index: c.index + 1 };
    if (takes(level, 'default', type)) return { parent: level.id, slot: 'default' };
  }
  return takes(d.root, 'default', type) ? { parent: d.root.id, slot: 'default' } : placeFor(type);
};

export const insertBlock = (type: string, at?: { parent: string; slot: string; index?: number }, from?: Omit<CmsNode, 'id'>, onPage = false) => {
  const where = at || (onPage ? placeOnPage(type) : placeFor(type));
  if (!where) return setMessage(`${type}: no place for it here`);
  const n = makeNode(type, from);
  if (n.type === '$ref' && n.ref) void ensureGlobal(n.ref);
  withRoot((root) => insert(root, where.parent, where.slot, n, where.index));
  select([n.id]);
  setTimeout(() => scrollTo(n.id), 50);
};

export const moveNode = (id: string, parent: string, slot: string, index: number) => {
  const d = doc();
  if (!d || id === parent || contains(d.root, id, parent)) return;
  if (find(d.root, id)?.node.locked) return setMessage('locked');
  withRoot((root) => move(root, id, parent, slot, index));
  select([id]);
};

const roots = (ids: string[]) => {
  const d = doc();
  if (!d) return [];
  // not the root, nor a node inside another selected one
  return ids.filter((id) => id !== d.root.id && !ids.some((o) => o !== id && contains(d.root, o, id)));
};

export const removeSelected = () => {
  const ids = roots(selected()).filter((id) => !node(id)?.locked);
  if (!ids.length) return;
  const d = doc()!;
  const next = siblings(d.root, ids[0]);
  withRoot((root) => ids.reduce((r, id) => remove(r, id), root));
  select(next.next ? [next.next] : next.prev ? [next.prev] : next.parent ? [next.parent] : []);
};

export const duplicateSelected = () => {
  const ids = roots(selected());
  const made: string[] = [];
  withRoot((root) =>
    ids.reduce((r, id) => {
      const out = duplicate(r, id);
      if (out.id) made.push(out.id);
      return out.root;
    }, root),
  );
  if (made.length) select(made);
};

export const moveBy = (delta: -1 | 1) => {
  const d = doc();
  const id = selected()[0];
  const f = d && id ? find(d.root, id) : undefined;
  if (!f || !f.parent || !f.slot) return;
  const to = f.index + (delta > 0 ? 2 : -1);
  if (to < 0 || to > f.parent.slots![f.slot].length) return;
  withRoot((root) => move(root, id, f.parent!.id, f.slot!, to));
};

export const wrapSelected = (type = 'Box') => {
  const ids = roots(selected());
  if (!ids.length) return;
  let made: string | undefined;
  withRoot((root) => {
    const out = wrap(root, ids, { type });
    made = out.id;
    return out.root;
  });
  if (made) select([made]);
};
export const unwrapSelected = () => {
  const id = selected()[0];
  const n = id ? node(id) : undefined;
  if (!n || !n.slots || id === doc()?.root.id) return;
  const kids = Object.values(n.slots).flat().map((c) => c.id);
  withRoot((root) => unwrap(root, id));
  select(kids);
};

// ---- copy and paste (also between pages and tabs: the storage of the browser)

const CLIP = 'cms.clipboard';
export const copySelected = (cut = false) => {
  const nodes = roots(selected()).map((id) => node(id)).filter(Boolean);
  if (!nodes.length) return;
  localStorage.setItem(CLIP, JSON.stringify(nodes));
  setMessage(`${nodes.length} copied`);
  if (cut) removeSelected();
};
export const canPaste = () => !!localStorage.getItem(CLIP);
export const paste = () => {
  let nodes: CmsNode[] = [];
  try {
    nodes = JSON.parse(localStorage.getItem(CLIP) || '[]');
  } catch {
    return;
  }
  const made: string[] = [];
  for (const n of nodes) {
    const where = placeFor(n.type);
    if (!where) continue;
    const c = cloneNew(n);
    withRoot((root) => insert(root, where.parent, where.slot, c, where.index));
    made.push(c.id);
    select([c.id]);
  }
  if (made.length) select(made);
};

// ---- the keys

export const keyAction = (k: { key: string; meta: boolean; shift: boolean; alt: boolean }) => {
  const d = doc();
  if (!d) return;
  const id = selected()[0];
  const lower = k.key.toLowerCase();
  if (k.meta && lower === 'z') return k.shift ? redo() : undo();
  if (k.meta && lower === 'y') return redo();
  if (k.meta && lower === 'd') return duplicateSelected();
  if (k.meta && lower === 'c') return copySelected();
  if (k.meta && lower === 'x') return copySelected(true);
  if (k.meta && lower === 'v') return paste();
  if (k.meta && lower === 's') return void save();
  if (k.meta && lower === 'g') return k.shift ? unwrapSelected() : wrapSelected();
  if (k.key === 'Delete' || k.key === 'Backspace') return removeSelected();
  if (k.key === 'Escape') {
    const f = id ? find(d.root, id) : undefined;
    return select(f?.parent ? [f.parent.id] : []);
  }
  if (!id) return k.key.startsWith('Arrow') ? select([d.root.id]) : undefined;
  const s = siblings(d.root, id);
  if (k.key === 'ArrowUp') return k.alt ? moveBy(-1) : s.prev && (select([s.prev]), scrollTo(s.prev));
  if (k.key === 'ArrowDown') return k.alt ? moveBy(1) : s.next && (select([s.next]), scrollTo(s.next));
  if (k.key === 'ArrowLeft') return s.parent && (select([s.parent]), scrollTo(s.parent));
  if (k.key === 'ArrowRight') return s.first && (select([s.first]), scrollTo(s.first));
};

// ---- saving

let saving: Promise<boolean> | null = null;
export const save = async (): Promise<boolean> => {
  clearTimeout(timer);
  if (saving) await saving;
  const d = doc();
  const p = page();
  if (!d || !p || saveState() === 'saved' || saveState() === 'conflict') return saveState() === 'saved';
  const errors = errorsOf(validateDoc(d, { langs: site().langs }));
  if (errors.length) {
    setSaveState('error');
    setMessage(errors[0].message);
    return false;
  }
  setSaveState('saving');
  saving = (async () => {
    const sent = d;
    // saved by someone else after it was opened here: asked whether to overwrite that (then saved over its rev)
    const r = await saveChecked((rev?: number) => call('admin/page/save', { doc: sent, rev: rev ?? p.rev }), (x) => x.rev);
    if (r.status === 'ok') {
      setPage({ ...p, rev: r.rev, changed: true });
      // changed again while it was being saved
      setSaveState(doc() === sent ? 'saved' : 'dirty');
      if (doc() !== sent) timer = setTimeout(() => void save(), 1000);
      return true;
    }
    if (r.code === 'conflict') {
      setSaveState('conflict');
      setMessage(`${r.message} (${r.by || ''} ${timeText(r.at)})`);
    } else {
      setSaveState('error');
      setMessage(r.message || r.code);
    }
    return false;
  })();
  const ok = await saving;
  saving = null;
  return ok;
};

export const publish = async (): Promise<boolean> => {
  if (saveState() !== 'saved' && !(await save())) return false;
  const p = page();
  const d = doc();
  if (!p || !d) return false;
  const errors = errorsOf(validateDoc(d, { schemas: Object.values(schemas()), langs: site().langs }));
  if (errors.length) {
    setMessage(errors[0].message);
    return false;
  }
  const r = await call('admin/page/publish', { id: p.id, rev: p.rev });
  if (r.status !== 'ok') {
    setMessage(r.message || r.code);
    return false;
  }
  setPage({ ...p, pub_rev: p.rev, isPublished: true, changed: false });
  // what was to be published later is out now
  setSchedules(schedules().filter((x) => x.action !== 'publish'));
  setMessage('published');
  return true;
};

/** a field of a block (or of the node: name …) */
export const fieldOf = (type: string, name: string): FieldDef | undefined => schemas()[type]?.fields.find((f) => f.name === name);
