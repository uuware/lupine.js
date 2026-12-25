import { createSignal, Style, TextStyle } from 'lupine.native.core';
import type { CmsNode, MenuView, PageDoc, RouteResult, SiteInfo, Value } from '../shared/model';
import type { FormCollection } from '../shared/collections';
import type { ValueScope } from '../shared/values';
import { localState } from './local';
import { theme } from 'lupine.native.components';
import type { SwatchLook } from '../shared/swatches';

/** the id of the CMS document whose page is shown on top ('' before it has come): `shown` in expressions (a frame
 * that every page has hides its cart bar while the cart is shown) */
export const [shownDoc, setShownDoc] = createSignal('');

/** the page is being printed (the action print): `printing` in expressions, also on a page opened with ?print=1 */
export const [printingNow, setPrinting] = createSignal(false);

/** what the nodes of a page are rendered with */
export interface RenderCtx {
  lang: string;
  defaultLang: string;
  site: SiteInfo;
  /** the path of the page without the language ('/news/12') */
  path: string;
  params: { [name: string]: string };
  /** the data of the page (its data sources): a signal, the page is loaded again in its place */
  data: () => { [name: string]: unknown };
  /** names of a part of the page: item and index in a List … */
  locals: { [name: string]: unknown };
  /** who is signed in (a member, or the app's account): { id, name, roles, email }, or null; a signal */
  user: () => RouteResult['user'] | null;
  /** the address of the site (site.url) */
  origin?: string;
  /** the ways members may sign in besides an email (site.logins) */
  logins?: string[];
  /** the id of the document of the page (its frame and global blocks have it too): is it the one shown (shownDoc) */
  pageId?: string;
  /** the state of the page (action set), read by { $bind: 'state.x' } */
  state: () => { [name: string]: unknown };
  setState: (name: string, value: unknown) => void;
  /** global blocks ($ref) */
  globals: { [id: string]: PageDoc };
  /** the title of the page (its meta): a breadcrumb ends with it */
  title?: Value;
  /** the menus of the site, resolved for the visitor (blocks with a prop menu); a signal */
  menus: () => { [id: string]: MenuView } | undefined;
  /** the collections of the forms on the page: the fields the visitor may fill in; a signal */
  collections: () => { [name: string]: FormCollection } | undefined;
  /** the code modules of the page; a signal */
  modules?: () => RouteResult['modules'];
  /** the checks of the flows that the forms send to, run before they send; a signal */
  checks?: () => RouteResult['checks'];
  /** the frame around the page: the Slot block shows this */
  inner?: { root: CmsNode; ctx: RenderCtx };
  /** the page is inside its frame (its Page block is a box then) */
  inFrame?: boolean;
  /** the text keys of the boxes around */
  inherit: Style<TextStyle>;
  /** what a block tells the blocks inside it (Columns: from which width they are beside each other) */
  up?: { [key: string]: unknown };
  /** inside a box with a swatch: the colors on it ($text, $textSecondary … of the nodes inside are these) */
  on?: () => SwatchLook | null;
  /** the canvas of the designer: nodes have testID n:<id>, events do nothing, empty slots show a place to drop */
  editing?: boolean;
  /** $ref nodes being rendered (a global block inside itself is not rendered again) */
  refs: string[];
  /** of a $ref: values of props by node id (the exposed props of the global block) */
  overrides?: { [nodeId: string]: { [prop: string]: unknown } };
}

/** what values are resolved with */
export const scopeOf = (ctx: RenderCtx): ValueScope => ({
  lang: ctx.lang,
  defaultLang: ctx.defaultLang,
  texts: ctx.site.texts,
  // user: who is signed in (a data source of that name comes first)
  scope: {
    user: ctx.user() ?? null,
    site: { url: ctx.origin || '', logins: ctx.logins || [] },
    // the Form around: form.values.x, form.errors.x, form.valid, form.busy (each read when an expression asks for it)
    ...(ctx.up?.form ? { form: (ctx.up.form as { view: unknown }).view } : {}),
    ...ctx.data(),
    data: ctx.data(),
    params: ctx.params,
    state: ctx.state(),
    local: localState(),
    lang: ctx.lang,
    path: ctx.path,
    shown: shownDoc(),
    printing: printingNow() || ctx.params?.print === '1',
    // the colors shown: 'light' or 'dark' (a sun or a moon on a button)
    theme: theme().mode,
    ...ctx.locals,
  },
});

/** a context of a page with no data (CmsView without a server, tests) */
export const emptyCtx = (site: SiteInfo, lang?: string): RenderCtx => {
  let state: { [name: string]: unknown } = {};
  return {
    lang: lang || site.langs[0] || 'en',
    defaultLang: site.langs[0] || 'en',
    site,
    path: '/',
    params: {},
    data: () => ({}),
    user: () => null,
    menus: () => undefined,
    collections: () => undefined,
    locals: {},
    state: () => state,
    setState: (name, value) => (state = { ...state, [name]: value }),
    globals: {},
    inherit: {},
    refs: [],
  };
};

/** the canvas of the designer: the selected nodes (Tabs, Accordion and Carousel show the part that has the selection) */
const [editSelection, setEditSelection] = createSignal<readonly string[]>([]);
export { editSelection, setEditSelection };
