// The documents of the CMS: a page (or a frame, or a global block) is a tree of nodes, kept as JSON. The same types are
// used by the renderer (every platform), the designer (the web) and the API (the server).

import type { CheckRule } from './checks';
import type { CodeModuleShown } from './code-modules';
import type { FormCollection } from './collections';
import type { Palette, Swatch } from './swatches';

/** the version of the document format; documents of older versions are upgraded when they are read (migrate.ts) */
export const SCHEMA_VERSION = 1;

/** a text in several languages: { en: 'Hello', fr: 'Bonjour' } */
export type I18nText = { [lang: string]: string };
/** a value from the data of the page: a path ('news[0].title', 'item.price', 'params.id') */
export type Bind = { $bind: string };
/** a value computed by an expression of expr.ts ('price * qty', "upper(item.name)") */
export type Expr = { $expr: string };
/** a text of the site's text list (settings), in the language of the page */
export type TextRef = { $t: string };
export type Dynamic = Bind | Expr | TextRef;
export type Plain = string | number | boolean | null;
export type Value = Plain | I18nText | Dynamic | Value[] | { [key: string]: Value };

/**
 * The widths that styles change at, the smallest first (lupine.native's media(): base is a phone; above 767, 991 and
 * 1399 pixels). A value of a wider step wins over the narrower ones.
 */
export const BREAKPOINTS = ['base', 'mobileAbove', 'tabletAbove', 'desktopAbove'] as const;
export type Breakpoint = (typeof BREAKPOINTS)[number];
/** the width in the designer for each step */
export const BREAKPOINT_WIDTHS: { [b in Breakpoint]: number } = { base: 390, mobileAbove: 820, tabletAbove: 1200, desktopAbove: 1440 };

/** style keys of lupine.native (ViewStyle, TextStyle); a string '$name' is a color of the theme */
export type StyleProps = { [key: string]: string | number };
/** the style of a node by width; pressed: while it is pressed (buttons, links) */
export type StyleSet = { [b in Breakpoint]?: StyleProps } & { pressed?: StyleProps };
/** shown or not by width (missing: shown) */
export type Visibility = { [b in Breakpoint]?: boolean };

/** what an event does: a list of these, one after another (actions.ts) */
export type ActionDef = (
  | { action: 'go'; to: Value; replace?: boolean }
  | { action: 'back' }
  | { action: 'open'; url: Value }
  | { action: 'toast'; text: Value; kind?: 'info' | 'success' | 'error' }
  /** name: x (state.x of the page), or local.x (kept on the device for every page: a cart, the size of the letters) */
  | { action: 'set'; name: string; value: Value }
  /**
   * changes a list of the state or of the device (name: state.picked, local.cart): add an item (the same one, by key,
   * adds up sum), toggle it, remove or update one (by key and item, or index), clear
   */
  | { action: 'list'; name: string; op: 'add' | 'remove' | 'update' | 'clear' | 'toggle'; item?: Value; key?: string[]; sum?: string; index?: Value; max?: number }
  | { action: 'lang'; lang: Value }
  /** the colors the visitor chose: light, dark, system (as the device), toggle (light ⇄ dark); kept on the device */
  | { action: 'theme'; theme: Value }
  | { action: 'call'; name: string; args?: { [key: string]: Value } }
  /** sends the Form around the block (the next actions run only when it was saved) */
  | { action: 'form.submit' }
  /** one list of actions or the other (in each other: 3 deep at most) */
  | { action: 'if'; cond: Value; then?: ActionDef[]; else?: ActionDef[] }
  /** the value of a field of the Form around the block (it doesn't start the field's change event) */
  | { action: 'form.set'; field: string; value: Value }
  /**
   * checks the Form around the block and shows the errors, without sending it (the next actions run only when it is
   * right): all of it or some fields ('name, email': a step of a long form); server: also what only the server knows
   */
  | { action: 'form.check'; fields?: string; server?: boolean }
  /** the Form as it was at the start */
  | { action: 'form.reset' }
  /** loads the page again (its data fresh) */
  | { action: 'reload' }
  /** signs the member out (the pages are loaded again) */
  | { action: 'member.logout' }
  /**
   * signs in with another account: apple, google, wechat (the app), weapp (a WeChat mini program), douyin (a Douyin
   * mini program). The proof comes from the app (setMemberProof); in a mini program from mini.login by itself
   */
  | { action: 'member.with'; provider: 'apple' | 'google' | 'wechat' | 'weapp' | 'douyin' }
  /**
   * the records of a collection as a CSV file (by its rules of export: a member, their own): shared (a phone) or
   * downloaded (a computer); filter: { field: value }, values may be {{ }}
   */
  /**
   * prints the page: in the browser without what is shown only when `!printing` (a header, the buttons); in an app the
   * page opens in the browser with ?print=1 (printing is true there too)
   */
  | { action: 'print' }
  | { action: 'csv'; collection: string; filter?: { [field: string]: Value }; name?: Value }
  | { action: 'flow.run'; flow: string; mode?: 'check' | 'save'; input?: { [key: string]: Value }; onSuccess?: ActionDef[]; onError?: ActionDef[]; confirm?: Value }
) & {
  /** done only when this is true ('user': only for who is signed in); otherwise skipped, the next ones go on */
  if?: Value;
};

export interface CmsNode {
  /** stable: the designer, the revisions and the style classes know a node by it */
  id: string;
  /** a block of blocks/ (or of the app: defineBlock), or '$ref': a global block */
  type: string;
  /** the version of the block's definition when the node was saved */
  v?: number;
  /** its name in the layers and the breadcrumbs */
  name?: string;
  props?: { [key: string]: Value };
  style?: StyleSet;
  visible?: Visibility;
  /** shown only when this is true (an expression or a binding) */
  when?: Value;
  events?: { [event: string]: ActionDef[] };
  slots?: { [slot: string]: CmsNode[] };
  /** $ref: the id of the global block, and the values of its overridable props */
  ref?: string;
  overrides?: { [key: string]: Value };
  /** switched off: not rendered anywhere (kept in the document) */
  hidden?: boolean;
  /** in the designer: not moved or deleted by mistake */
  locked?: boolean;
}

/** where the data of a page comes from: fetched on the server before the page is rendered (search engines see it) */
export type DataSource = (
  | { from: 'static'; value: Value }
  | {
      from: 'collection';
      collection: string;
      /** which records (field: value or { _gt: … }; values may be {$bind:'params.x'}) */
      filter?: unknown;
      /** ['-created_at', 'title']; default: the collection's */
      sort?: string[];
      /** records on a page (default 20, at most 200) */
      limit?: number;
      /** the page number (from 1), usually {$bind:'params.page'} (?page=2) */
      page?: Value;
      /** how many on a page instead of limit (default ?size= of the address: a Pager's choice; at most 200) */
      size?: Value;
      /** one record: by its id ({$bind:'params.id'}), or the first of the filter */
      id?: Value;
      one?: boolean;
      /** only these fields; ref fields as { id, title } */
      fields?: string[];
      expand?: string[];
      /** no record (one, id): the page is 'not found' (404) */
      notFound?: boolean;
      /** words to look for in these fields (any of them contains each word): { q: {$bind:'params.q'}, fields: ['title', 'author'] } */
      search?: { q: Value; fields: string[] };
      /**
       * one record by a secret of its own (the code of an order, the token of a table): the collection says which field
       * and which fields whoever has it gets (its byKey), without other rights; fields here: only some of those
       */
      key?: { value: Value; field?: string };
      /** one record: the records before and after it by a field (prev, next: { id, title, <by> }), within those with the
       * same value of another field (the chapters of the same book) */
      neighbors?: { by: string; within?: string };
      /**
       * one record: it was seen (its fields with views: true add one; once a visitor in 10 minutes, not for editors;
       * written every half minute)
       */
      count?: boolean;
    }
  | {
      from: 'aggregate';
      collection: string;
      filter?: unknown;
      /** fields; a time by day, week, month, year, hour: 'created_at:day' */
      group?: string[];
      /** { orders: 'count', sales: 'sum:total', mean: 'avg:total', most: 'max:total', people: 'distinct:created_by' } */
      measures?: { [name: string]: string };
      sort?: string[];
      limit?: number;
      expand?: string[];
    }
  | {
      /**
       * the times that may be booked on a day: the hours of work in starts every `step` minutes, each `duration`
       * minutes long, without what is booked already and what is too soon; { day, items: [{ start, end, time, free }],
       * free } (server time)
       */
      from: 'slots';
      /** 'YYYY-MM-DD', usually {$bind:'params.day'} (default today) */
      day?: Value;
      /** '09:00-12:00, 13:00-18:00', or { mon: '09:00-18:00', sat: '10:00-14:00', '2026-12-25': '' }: {$bind:'staff.hours'} */
      hours: Value;
      /** minutes: {$bind:'service.duration'} */
      duration: Value;
      /** minutes between two starts (default 15) */
      step?: Value;
      /** not before now + these minutes */
      lead?: Value;
      /** the booked ones too (free: false) */
      all?: boolean;
      /**
       * what is booked: the records of a collection whose times may not overlap (its noOverlap: its start, end and those
       * that don't count), only their times; the filter only by its fields of the same resource ({ staff: =params.staff })
       */
      taken?: { collection: string; filter?: unknown };
    }
  | { from: 'flow'; flow: string; input?: { [key: string]: Value } }
  | {
      /**
       * the changes of a record, newest first (its collection keeps history): [{ id, action, at, by: { id, name },
       * changes: [{ field, label, from, to }], text }] with the labels and options in the page's language; null when
       * the visitor may not get the record
       */
      from: 'history';
      collection: string;
      /** {$bind:'params.id'} */
      id: Value;
      /** default 50 */
      limit?: number;
    }
  | {
      from: 'call';
      name: string;
      args?: { [key: string]: Value };
      /** the function gives nothing (null): the page is 'not found' (404) */
      notFound?: boolean;
    }
) & {
  /** fetched only when this is true (of the visitor, params and the sources before it); otherwise null, never 404 */
  when?: Value;
  /**
   * the page loads its data again when the collection changes on the server (others' work): true (collection,
   * aggregate), or the collections it follows (a flow's answer: ['orders'])
   */
  live?: boolean | string[];
};

/** card: a global block that a List shows for each of its items (its data: item), chosen by id (also from the data) */
export type DocKind = 'page' | 'frame' | 'global' | 'menu' | 'card';
export const DOC_KINDS: readonly DocKind[] = ['page', 'frame', 'global', 'menu', 'card'];

/**
 * A menu of the site (a doc of kind menu): its root is a MenuRoot, its items are MenuItem nodes (an item's sub
 * menu: its slot default). Blocks name it (Menu, SideMenu, FooterMenu, MenuButton, Breadcrumb: prop menu); the
 * server sends it resolved for the visitor (MenuView). The props of a MenuItem:
 */
export interface MenuItemProps {
  label?: Value;
  /** where it goes (default page) */
  to?: 'page' | 'url' | 'records' | 'none' | 'logout';
  /** to page: the id of the page, the values of its params (/news/:id), a query (a=1&b=2), an anchor */
  page?: string;
  params?: { [name: string]: Value };
  query?: string;
  hash?: string;
  /** to url: a path of the site (/about) or an address (https://…) */
  url?: string;
  /** to records: an item for each record of a collection (its sub menu, or in its place when it has no label) */
  collection?: string;
  filter?: unknown;
  sort?: string[];
  limit?: number;
  /** the field shown (default the collection's title field) */
  labelField?: string;
  /** the page of a record and the param that gets its id (default id) */
  recordPage?: string;
  recordParam?: string;
  newWindow?: boolean;
  icon?: Value;
  /** a line under the label (a mega menu, a side menu) */
  description?: Value;
  /** a short text beside it: New, 3 */
  badge?: Value;
  /** who sees it: everybody (default), only visitors not signed in, only those signed in */
  show?: 'all' | 'guests' | 'members';
  /** and only with one of these roles */
  roles?: string[];
  /** a global block shown when the item is opened (a mega menu) instead of its sub menu */
  panel?: string;
}

/** an item of a menu as a visitor gets it: the text in their language, the address worked out */
export interface MenuLink {
  id: string;
  label: string;
  /** a path of the site without the language ('/news/12'), or an address (external) */
  href?: string;
  external?: boolean;
  newWindow?: boolean;
  /** what it does instead of going somewhere */
  action?: 'logout';
  icon?: unknown;
  description?: string;
  badge?: string;
  /** a global block (in RouteResult.globals) */
  panel?: string;
  /** the page shown is this item's */
  active?: boolean;
  /** the page shown is this item's or below it */
  trail?: boolean;
  items: MenuLink[];
}
export interface MenuView {
  id: string;
  title?: string;
  items: MenuLink[];
}

/** a page in the menu of the admin (Manage › Blog …) */
export interface AdminMenu {
  /** the text of the menu (none: the title of the page) */
  label?: I18nText | string;
  /** an icon of lupine.core/icons: file, image, chat, database … */
  icon?: string;
  /** smaller first (then by the text) */
  order?: number;
}
/** who may see a page: its access, or (a page of the admin's menu) admins */
export const accessOf = (doc: PageDoc): PageDoc['access'] =>
  doc.access && (doc.access.login || doc.access.roles?.length) ? doc.access : doc.adminMenu ? { roles: ['admin'] } : doc.access;

export interface PageDoc {
  schemaVersion: number;
  id: string;
  kind: DocKind;
  /** page: its address ('/', '/about', '/news/:id'); none: only by its id (CmsView) */
  path?: string;
  /** page: the frame around it (a doc of kind frame with a Slot block) */
  frame?: string;
  /** what a search engine and a link's preview show: type 'article' for a post (default 'website') */
  meta?: { title?: Value; description?: Value; image?: Value; type?: Value };
  /**
   * /sitemap.xml: a page anyone may see is in it (false: not); a page of a record (/q/:id) lists the records that a
   * visitor may see: { collection: 'question', filter: { hidden: false } } (its :id from each record's id)
   */
  sitemap?: false | { collection: string; filter?: any; limit?: number };
  data?: { [name: string]: DataSource };
  /** who may see it: signed in, or with one of these roles (the app's accounts: the auth hook of the API) */
  access?: { login?: boolean; roles?: string[] };
  /**
   * page: an entry of the admin's menu (Manage): the page opens in the admin. A page in the menu is for admins only
   * (access: roles admin) unless its access says otherwise.
   */
  adminMenu?: AdminMenu;
  /** card: the records of this collection show it in the designer (a List of a page shows real ones) */
  sample?: { collection: string };
  /** global: the props of its nodes that a reference may change: 'nodeId.prop' → a name */
  exposed?: { [name: string]: { node: string; prop: string; label?: I18nText | string } };
  root: CmsNode;
}

/** what the server sends for an address: the page, its frame, the global blocks they use, the data, the language */
export interface RouteResult {
  status: 200 | 404 | 403;
  lang: string;
  /** the address without the language */
  path: string;
  params: { [name: string]: string };
  page?: PageDoc;
  frame?: PageDoc;
  globals: { [id: string]: PageDoc };
  data: { [name: string]: unknown };
  /** the collections of the forms on the page: the fields that the visitor may fill in */
  collections?: { [name: string]: FormCollection };
  /** the checks of the flows that forms send to, which the form runs before it sends (checks.ts); the server runs them all */
  checks?: { [flow: string]: CheckRule[] };
  /** the code modules that the page, its frame and the global blocks show, by '<id>@<version>' (code-modules.ts): the web */
  modules?: { [key: string]: CodeModuleShown };
  /** who is signed in (a member, or the app's account), or null */
  user?: { id: string; name?: string; roles: string[]; email?: string; phone?: string } | null;
  /** the menus of the site that the page, its frame and the global blocks show (by id) */
  menus?: { [id: string]: MenuView };
  /** the address of the site as it was asked for (https://example.com): site.url in values */
  origin?: string;
  /** the ways members may sign in besides an email (apple, google, wechat, weapp, douyin, phone): site.logins in values */
  logins?: string[];
  /** the address of the media when they are elsewhere (MEDIA_PUBLIC_URL): /api/cms/media/<name> is <media>/<name> */
  media?: string;
  /** the live data sources: the numbers of changes of their collections when the data was read (live.ts) */
  live?: { [name: string]: number };
  /** an app: the site doesn't take this page of its pack any more (what it needs or sends changed): no page */
  outdated?: boolean;
}

/** the settings of a site that the renderer needs */
export interface SiteInfo {
  /** languages of the site, the default first: ['zh', 'en'] */
  langs: string[];
  /**
   * /rss.xml: the newest records of a collection that a visitor may see; link '/q/{id}' (fields of the record),
   * titleField, textField (Markdown is made plain), dateField (default created_at)
   */
  rss?: { title?: I18nText | string; description?: I18nText | string; collection: string; filter?: any; limit?: number; link: string; titleField: string; textField?: string; dateField?: string };
  /** names shown in a language switcher */
  langNames?: { [lang: string]: string };
  /** texts used with $t: { key: { zh, en } } */
  texts?: { [key: string]: I18nText };
  /** colors that styles use as '$name' (besides those of the theme: $primary, $text …); one for light and one for dark */
  colors?: { [name: string]: string | { light?: string; dark?: string } };
  name?: I18nText | string;
  /** named backgrounds (a color or a gradient, light and dark) with the text on them: the style key swatch; besides the
   *  built in ones (shared/swatches.ts) */
  swatches?: { [name: string]: Swatch };
  /** other sets of colors and swatches; local.palette (on the device) or palette chooses one */
  palettes?: { [name: string]: Palette };
  palette?: string;
  /** the frame of pages that name none ('none': pages without a frame) */
  defaultFrame?: string;
  /**
   * html in the head of every page of the web site (an analytics or ads script, a verification tag): only devadmin
   * changes it (Site › Settings); not in the designer's canvas, nor in the apps
   */
  head?: string;
}

export const isObject = (v: unknown): v is { [key: string]: any } => !!v && typeof v === 'object' && !Array.isArray(v);
export const isBind = (v: unknown): v is Bind => isObject(v) && typeof v.$bind === 'string';
export const isExpr = (v: unknown): v is Expr => isObject(v) && typeof v.$expr === 'string';
export const isTextRef = (v: unknown): v is TextRef => isObject(v) && typeof v.$t === 'string';
export const isDynamic = (v: unknown): v is Dynamic => isBind(v) || isExpr(v) || isTextRef(v);

const LANG = /^[a-z]{2,3}(-[A-Za-z0-9]{2,4})?$/;
/** { zh: '…', en: '…' }: an object whose keys are all language codes and whose values are all strings */
export const isI18n = (v: unknown): v is I18nText => {
  if (!isObject(v)) return false;
  const keys = Object.keys(v);
  return keys.length > 0 && keys.every((k) => LANG.test(k) && typeof v[k] === 'string');
};

// languages are found with the case ignored: zh-CN, zh-cn and ZH-CN are one language

/** a language of a list as the list spells it ('zh-CN' for 'zh-cn'), or undefined */
export const sameLang = (langs: readonly string[], lang: string): string | undefined => {
  const l = (lang || '').toLowerCase();
  return langs.find((x) => x.toLowerCase() === l);
};
/** the key of a language in { en: …, 'zh-CN': … } */
export const langKey = (t: object, lang: string): string | undefined =>
  Object.prototype.hasOwnProperty.call(t, lang) ? lang : sameLang(Object.keys(t), lang);
/** the text of a language in { en: …, 'zh-CN': … } */
export const langText = <T = string>(t: { [lang: string]: T }, lang: string): T | undefined => {
  const k = langKey(t, lang);
  return k === undefined ? undefined : t[k];
};

/** a new page document with an empty Section */
export const newDoc = (id: string, kind: DocKind = 'page', path?: string): PageDoc => ({
  schemaVersion: SCHEMA_VERSION,
  id,
  kind,
  ...(kind === 'page' ? { path: path ?? `/${id}` } : {}),
  root: { id: 'root', type: kind === 'global' || kind === 'card' ? 'Box' : kind === 'menu' ? 'MenuRoot' : 'Page', slots: { default: [] } },
});

/** an id for a node: short, letters and digits, unique enough in one document (the tree checks it) */
export const newId = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
