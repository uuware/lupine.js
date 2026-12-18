// The documents of the CMS: a page (or a frame, or a global block) is a tree of nodes, kept as JSON. The same types are
// used by the renderer (every platform), the designer (the web) and the API (the server).

import type { FormCollection } from './collections';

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
export type ActionDef =
  | { action: 'go'; to: Value; replace?: boolean }
  | { action: 'back' }
  | { action: 'open'; url: Value }
  | { action: 'toast'; text: Value; kind?: 'info' | 'success' | 'error' }
  | { action: 'set'; name: string; value: Value }
  | { action: 'lang'; lang: Value }
  | { action: 'call'; name: string; args?: { [key: string]: Value } }
  /** sends the Form around the block (the next actions run only when it was saved) */
  | { action: 'form.submit' }
  /** loads the page again (its data fresh) */
  | { action: 'reload' }
  /** signs the member out (the pages are loaded again) */
  | { action: 'member.logout' }
  | { action: 'flow.run'; flow: string; mode?: 'check' | 'save'; input?: { [key: string]: Value }; onSuccess?: ActionDef[]; onError?: ActionDef[]; confirm?: Value };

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
export type DataSource =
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
      /** one record: by its id ({$bind:'params.id'}), or the first of the filter */
      id?: Value;
      one?: boolean;
      /** only these fields; ref fields as { id, title } */
      fields?: string[];
      expand?: string[];
      /** no record (one, id): the page is 'not found' (404) */
      notFound?: boolean;
    }
  | { from: 'flow'; flow: string; input?: { [key: string]: Value } }
  | {
      from: 'call';
      name: string;
      args?: { [key: string]: Value };
      /** the function gives nothing (null): the page is 'not found' (404) */
      notFound?: boolean;
    };

export type DocKind = 'page' | 'frame' | 'global';

export interface PageDoc {
  schemaVersion: number;
  id: string;
  kind: DocKind;
  /** page: its address ('/', '/about', '/news/:id'); none: only by its id (CmsView) */
  path?: string;
  /** page: the frame around it (a doc of kind frame with a Slot block) */
  frame?: string;
  meta?: { title?: Value; description?: Value; image?: Value };
  data?: { [name: string]: DataSource };
  /** who may see it: signed in, or with one of these roles (the app's accounts: the auth hook of the API) */
  access?: { login?: boolean; roles?: string[] };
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
  /** who is signed in (a member, or the app's account), or null */
  user?: { id: string; name?: string; roles: string[]; email?: string } | null;
}

/** the settings of a site that the renderer needs */
export interface SiteInfo {
  /** languages of the site, the default first: ['zh', 'en'] */
  langs: string[];
  /** names shown in a language switcher */
  langNames?: { [lang: string]: string };
  /** texts used with $t: { key: { zh, en } } */
  texts?: { [key: string]: I18nText };
  /** colors that styles use as '$name' (besides those of the theme: $primary, $text …); one for light and one for dark */
  colors?: { [name: string]: string | { light?: string; dark?: string } };
  name?: I18nText | string;
  /** the frame of pages that name none ('none': pages without a frame) */
  defaultFrame?: string;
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
  root: { id: 'root', type: kind === 'global' ? 'Box' : 'Page', slots: { default: [] } },
});

/** an id for a node: short, letters and digits, unique enough in one document (the tree checks it) */
export const newId = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
