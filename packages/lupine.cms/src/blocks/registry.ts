// The blocks that pages are made of. A block is code (defineBlock): its fields (what the designer edits), its slots
// (where other blocks go) and how it is rendered (lupine.native: every platform). The blocks of this package are in
// blocks/*.tsx; an app adds its own the same way, and they are in the designer's palette beside these (or hidden: only
// for pages made in code).
//
// The definition without render (BlockSchema) is plain data: the canvas (an iframe) sends it to the designer, and the
// server checks documents with it.

import type { Child } from 'lupine.native.core';
import type { CmsNode, I18nText, StyleSet, Value } from '../shared/model';
import { langText } from '../shared/model';
import type { BlockArgs } from '../render/args';
import { cmsText } from '../shared/i18n';

export type FieldType =
  /** a line of text, in each language */
  | 'text'
  /** several lines, in each language */
  | 'longtext'
  /** markdown, in each language */
  | 'markdown'
  | 'number'
  | 'switch'
  /** one of options */
  | 'select'
  | 'color'
  /** an address of a picture (the media library, or http) */
  | 'image'
  /** an icon: { name: 'path data' } (lupine.core/icons) */
  | 'icon'
  /** a path of the site ('/about'), an address, or a page by id */
  | 'link'
  /** an expression (expr.ts) */
  | 'expr'
  /** a list of rows, each with fields */
  | 'list'
  | 'json'
  /** one line, the same in every language (a name, a key) */
  | 'plain'
  /** a collection (by its name) */
  | 'collection'
  /** a field of the collection of the Form around the block */
  | 'formField'
  /** a flow (by its name) */
  | 'flow'
  /** a menu of the site (by its id: Site › Menus) */
  | 'menu'
  /** a card (a document of kind card, by its id) */
  | 'card'
  /** a swatch of the site: a background with its text (by its name) */
  | 'swatch'
  /** a code module of the site, its version and its values ({ id, v, values }) */
  | 'codeModule';

export interface FieldDef {
  name: string;
  type: FieldType;
  label: string | I18nText;
  default?: Value;
  /** select: the values, with their labels */
  options?: { value: string | number; label: string | I18nText }[];
  /** list: the fields of a row */
  fields?: FieldDef[];
  /** may be a binding or an expression (data of the page); default true for texts, numbers, images, links */
  bindable?: boolean;
  /** of a global block: a reference may change it (exposed) */
  overridable?: boolean;
  hint?: string | I18nText;
  /** shown in the panel only when another field has one of these values */
  showIf?: { field: string; in: (string | number | boolean)[] };
  /** a group in the panel ('Content', 'Behaviour'); default the first */
  group?: string;
  min?: number;
  max?: number;
  step?: number;
}

export type BlockCategory = 'layout' | 'basic' | 'media' | 'navigation' | 'data' | 'form' | 'app';

export interface SlotDef {
  name: string;
  label?: string | I18nText;
  /** only these block types in it */
  accepts?: string[];
  /** how its children are laid out in the designer (drop markers): column (default) or row */
  direction?: 'column' | 'row';
}

/** what is plain data of a block: the designer, the server */
export interface BlockSchema {
  type: string;
  version: number;
  label: string | I18nText;
  category: BlockCategory;
  /** an icon for the palette and the layers (lupine.core/icons: { name: 'path data' }) */
  icon?: { readonly [name: string]: string };
  fields: FieldDef[];
  slots: SlotDef[];
  /** only inside these types (Column: in Columns) */
  parents?: string[];
  /** a new node of this type */
  defaults?: { props?: { [key: string]: Value }; style?: StyleSet; slots?: { [slot: string]: Omit<CmsNode, 'id'>[] } };
  /** the field edited on the canvas (a double click): a text */
  primary?: string;
  /** which style keys the panel offers: a box (layout, background, border) or a text as well */
  styleKind: 'view' | 'text';
  /** the events it has ('press') */
  events: string[];
  /** not in the palette (only for pages made in code, or for the CMS itself: Page) */
  hidden?: boolean;
  /** given by an app, not by the CMS */
  app?: boolean;
}

export interface BlockDef extends Omit<BlockSchema, 'version' | 'fields' | 'slots' | 'styleKind' | 'events'> {
  version?: number;
  fields?: FieldDef[];
  slots?: (string | SlotDef)[];
  styleKind?: 'view' | 'text';
  events?: string[];
  render: (b: BlockArgs) => Child;
  /** a node saved with an older version of this block, made new (once per version step: from) */
  migrate?: (node: CmsNode, from: number) => CmsNode;
}

export interface Block extends BlockSchema {
  render: (b: BlockArgs) => Child;
  migrate?: (node: CmsNode, from: number) => CmsNode;
}

const blocks = new Map<string, Block>();
let appBlocks = false;

/** Adds a block, or replaces the one of that type (an app may replace a block of the CMS). */
export const defineBlock = (def: BlockDef): Block => {
  const block: Block = {
    ...def,
    version: def.version ?? 1,
    fields: def.fields ?? [],
    slots: (def.slots ?? []).map((s) => (typeof s === 'string' ? { name: s } : s)),
    styleKind: def.styleKind ?? 'view',
    events: def.events ?? [],
    ...(appBlocks ? { app: true } : {}),
  };
  blocks.set(def.type, block);
  return block;
};

/** the blocks defined from now on are the app's (the designer shows them apart) */
export const markAppBlocks = () => (appBlocks = true);

export const getBlock = (type: string): Block | undefined => blocks.get(type);
export const allBlocks = (): Block[] => [...blocks.values()];

/** the blocks as plain data: for the designer and for checking documents */
export const blockSchemas = (): BlockSchema[] =>
  allBlocks().map(({ render, migrate, ...schema }) => JSON.parse(JSON.stringify(schema)) as BlockSchema);

/** a label in a language; one of the code, L(key, english): the text of its key in the language (addCmsTexts) */
export const labelOf = (label: string | I18nText | undefined, lang: string): string => {
  if (!label) return '';
  if (typeof label === 'string') return label;
  if (typeof label.$key === 'string') return cmsText(label.$key, label.en ?? '', lang);
  return langText(label, lang) ?? langText(label, lang.split('-')[0]) ?? langText(label, 'en') ?? Object.values(label)[0] ?? '';
};

// ---- functions that actions call (action 'call') and that the data of a page may come from (on the server: api/)

export interface FunctionContext {
  lang: string;
  /** the data of the page, params, state, item … */
  scope: { [name: string]: unknown };
  /** sets a value of the page's state (what { $bind: 'state.x' } reads) */
  setState: (name: string, value: unknown) => void;
  /** go to a path of the site */
  go: (path: string) => void;
}
export type CmsFunction = (args: { [key: string]: unknown }, ctx: FunctionContext) => unknown | Promise<unknown>;

const functions = new Map<string, { fn: CmsFunction; label?: string | I18nText; args?: FieldDef[] }>();

/** A function of the app that a button may call (action 'call'): defineFunction('cart.add', (args, ctx) => …) */
export const defineFunction = (name: string, fn: CmsFunction, info?: { label?: string | I18nText; args?: FieldDef[] }) =>
  void functions.set(name, { fn, ...info });
export const getFunction = (name: string) => functions.get(name)?.fn;
/** the functions as plain data (the designer offers them in the action editor) */
export const functionList = () => [...functions.entries()].map(([name, f]) => ({ name, label: f.label, args: f.args ?? [] }));
