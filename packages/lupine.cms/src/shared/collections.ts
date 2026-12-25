// Collections: tables that editors make in the designer (fields, who may do what), the records in them, and filters
// as data ({ price: { _lt: 100 } }) that become SQL with parameters on the server. Shared by the server (checks,
// SQL), the designer (editing) and the blocks (forms check before they send).

import { I18nText, isObject, langText } from './model';
import { cmsText } from './i18n';
import { CheckRule, checkRules } from './checks';
import { check as checkExpr, evaluateFilter, filterValue, getPath } from './expr';

export type FieldKind =
  | 'text' | 'longtext' | 'markdown' | 'i18n' | 'int' | 'number' | 'bool' | 'date' | 'datetime' | 'select' | 'tags' | 'lines' | 'image' | 'file' | 'email' | 'url' | 'ref' | 'json' | 'card' | 'swatch';
export const FIELD_KINDS: FieldKind[] = ['text', 'longtext', 'markdown', 'i18n', 'int', 'number', 'bool', 'date', 'datetime', 'select', 'tags', 'lines', 'image', 'file', 'email', 'url', 'ref', 'json', 'card', 'swatch'];
/** lines: at most this many rows (a field's max says otherwise) */
export const LINES_MAX = 200;
/** a column of a lines field (the rows of an invoice: item, qty, price) */
export interface LineColumn {
  name: string;
  type: 'text' | 'int' | 'number' | 'date' | 'select';
  label?: I18nText | string;
  required?: boolean;
  options?: { value: string; label?: I18nText | string }[];
  min?: number;
  max?: number;
  /** how wide in a form (a share of the row: 1 by default) */
  width?: number;
}
export const LINE_TYPES: LineColumn['type'][] = ['text', 'int', 'number', 'date', 'select'];
/** tags: at most this many on a record (a field's max says otherwise), each at most TAG_MAX characters */
export const TAGS_MAX = 10;
export const TAG_MAX = 40;
/** the tags of a text ('js, Node ，web') or a list: trimmed, latin letters small, each once */
export const tagsOf = (v: unknown): string[] => {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,，、\n]/) : [];
  const out: string[] = [];
  for (const x of list) {
    if (typeof x !== 'string' && typeof x !== 'number') continue;
    const t = String(x).trim().replace(/\s+/g, ' ').replace(/^#/, '').toLowerCase();
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
};

export interface CollectionField {
  /** the column: a-z 0-9 _ */
  name: string;
  type: FieldKind;
  label?: I18nText | string;
  hint?: I18nText | string;
  required?: boolean;
  unique?: boolean;
  /** an index of the table: lists filtered or sorted by it stay fast with many records (references and created_by
   * have one by themselves) */
  index?: boolean;
  default?: unknown;
  /** select */
  options?: { value: string; label?: I18nText | string }[];
  /**
   * select: the values it may go to from each value ({ draft: ['sent', 'void'], sent: ['paid', 'void'] }; '': those a
   * new record may start with); a value it has no list for stays. The server refuses other changes (not its own writes)
   */
  transitions?: { [from: string]: string[] };
  /** lines: the columns of each row */
  columns?: LineColumn[];
  /** ref: the collection it points to (a record of it, by id) */
  ref?: string;
  /** text: the longest (255 by default); int, number: the largest */
  max?: number;
  /** int, number: the smallest; text: the shortest */
  min?: number;
  /** a form shows it as a password (dots) */
  secret?: boolean;
  /** image, file: what a visitor may upload: extensions ('.pdf,.docx'; none: every kind the field takes) */
  accept?: string;
  /** image, file: the largest upload in MB (default 5 for pictures, 10 for files; a request takes 5 MB at most) */
  maxSize?: number;
  /** image, file: only who may read the field of the record gets the file (its address is signed for an hour or two); for files uploaded from then on */
  private?: boolean;
  /**
   * int, number: worked out by the server from the records of another collection that point here (by their field ref):
   * how many (count), or the sum, avg, min, max of their field; only those of filter. Nobody writes it.
   * { from: 'chapter', ref: 'book', op: 'count' }, { from: 'vote', ref: 'answer', op: 'sum', field: 'value' }
   */
  rollup?: Rollup;
  /**
   * worked out from the record when it is written (an expression of its fields, what was sent and what was there):
   * 'wordCount(body)', "slug || slug(title)" (an address from the title unless one was given). Stored like any value.
   */
  compute?: string;
  /**
   * who may read this field, and of which records (rules as those of the collection; their fields are not used): a
   * chapter's text only for members, or for everyone when its book is free ({ roles: ['public'], filter: { book: { _in:
   * { from: 'book', field: 'id', filter: { access: 'public' } } } } }). The others get null (and may not filter or sort
   * by it). None: as the collection says.
   */
  read?: AccessRule[];
  /** int: how many times a record was seen (a data source with count adds one, once a visitor in 10 minutes) */
  views?: boolean;
}
export interface Rollup {
  from: string;
  ref: string;
  /** first, last: the field of the record that is first or last by `by` (the latest chapter's title) */
  op: 'count' | 'sum' | 'avg' | 'min' | 'max' | 'first' | 'last';
  field?: string;
  filter?: Filter;
  /** first, last: in the order of this field (default id) */
  by?: string;
}

/** export: download the records as CSV (the action csv of a page); they are also those that list allows */
export type CollectionAction = 'list' | 'get' | 'create' | 'update' | 'delete' | 'export';
export const ACTIONS: CollectionAction[] = ['list', 'get', 'create', 'update', 'delete', 'export'];

/** Grants (nothing is allowed without one; editors may do everything) */
export interface AccessRule {
  /** who: 'public' (everyone), 'login' (signed in) or roles of the app's accounts */
  roles: string[];
  /** only these records (list, get, update, delete, export): { created_by: '$USER' } is "their own" */
  filter?: Filter;
  /** only these fields may be read (list, get), written (create, update) or exported */
  fields?: string[];
}

export interface CollectionDef {
  /** the table is $__c_<name> */
  name: string;
  label?: I18nText | string;
  fields: CollectionField[];
  /** the field that names a record (lists, references) */
  titleField?: string;
  /** the order of lists: ['-created_at'] */
  sort?: string[];
  access?: { [action in CollectionAction]?: AccessRule[] };
  /** members may comment on its records (the block Comments): who may see them is who may get the record */
  comments?: CommentsConfig;
  /**
   * records whose times may not overlap (bookings: the same staff, from start to end): a new or changed one that
   * meets another is refused (the field start says so: 'overlap'), checked one at a time. unless: those that don't
   * count ({ status: 'cancelled' })
   */
  noOverlap?: NoOverlap;
  /**
   * what a record must be, whoever writes it and wherever (a form, a flow, the API, an import): checks as the steps of
   * a flow ({ id: 'dates', type: 'check.rule', opts: { cond: { $expr: 'input.end >= input.start' }, field: 'end',
   * message } }), some only when a condition is true (when). input is the record as it will be. A form runs them too,
   * before it sends (those that read only fields it may write)
   */
  rules?: CheckRule[];
  /** fields whose values together are there once ([['created_by', 'post']]: one vote of a member on a post) */
  uniqueTogether?: string[][];
  /** what changed in each record, by whom and when (the data source history); { fields }: only these fields */
  history?: boolean | { fields: string[] };
  /**
   * the records of a member whose account is deleted (they deleted it, or an editor did): 'keep' (default) keeps them
   * without the member (created_by and updated_by empty: orders, bookings); 'delete' deletes them too (profiles, notes)
   */
  memberDeleted?: 'keep' | 'delete';
  /** how many records a member may add in some minutes ({ max: 5, minutes: 10 }); admins and the server: any */
  limit?: { max: number; minutes: number };
  /**
   * a record may be read by a secret of its own (the code of an order, the token of a table) by whoever has it, without
   * other rights: field (unique, text) and the fields they get (a data source { key: { value } })
   */
  byKey?: { field: string; fields: string[] };
}

export interface NoOverlap {
  /** date and time fields (or dates: a day is from 0:00 to the next day) */
  start: string;
  end: string;
  /** they meet only with the same values of these fields (['staff']); none: any two */
  same?: string[];
  unless?: Filter;
}

/** comments on the records of a collection (comments.ts) */
export interface CommentsConfig {
  /** roles that may write ('login': every member; default ['login']) */
  roles?: string[];
  /** a rating (1–5 stars) with a comment that is not a reply */
  rating?: boolean;
  /** new comments wait until a moderator shows them */
  moderate?: boolean;
  /** roles that may hide, show and delete any comment (default ['admin']; editors always) */
  moderators?: string[];
  /** fields of the record with members to tell of a new comment (default ['created_by']) */
  notify?: string[];
  /** where a notice goes: '/tasks/{{id}}' (the record's fields) */
  link?: string;
}

/** what the forms of a page know of a collection (it comes with the page): the fields that they may fill in */
export interface FormCollection {
  name: string;
  label?: I18nText | string;
  titleField?: string;
  fields: CollectionField[];
  /** the fields they may fill in for a new record (none: they may not add one); when they change one */
  create?: string[];
  update?: string[];
  /** ref fields: the field that names a record of the collection they point to */
  refTitles?: { [field: string]: string };
  /** its rules that a form can run (they read only fields the visitor may write) */
  rules?: CheckRule[];
  /** card fields: the cards there are (id, title) */
  cards?: { value: string; label: string }[];
}

/** columns that every collection has */
export const SYSTEM_FIELDS = ['id', 'created_at', 'updated_at', 'created_by', 'updated_by'];
export const COLLECTION_NAME = /^[a-z][a-z0-9_]{0,39}$/;
const FIELD_NAME = /^[a-z][a-z0-9_]{0,39}$/;
export const TEXT_MAX = 255;

export interface DefProblem {
  code: string;
  message: string;
  field?: string;
}

/** what is wrong with a collection (others: the names of the collections there are, for references) */
export const checkCollection = (def: CollectionDef, others: string[] = []): DefProblem[] => {
  const out: DefProblem[] = [];
  const err = (code: string, message: string, field?: string) => out.push({ code, message, field });
  if (!isObject(def)) return [{ code: 'bad_collection', message: 'The collection is not an object.' }];
  if (typeof def.name !== 'string' || !COLLECTION_NAME.test(def.name)) err('bad_name', 'The name has a-z, 0-9 and _ (a letter first, 40 at most).');
  if (!Array.isArray(def.fields)) return [...out, { code: 'bad_fields', message: 'fields is not a list.' }];
  if (def.fields.length > 100) err('too_many', 'More than 100 fields.');
  if (def.comments !== undefined) {
    const c = def.comments as any;
    const roles = (x: unknown) => x === undefined || (Array.isArray(x) && x.every((r) => typeof r === 'string' && r.length <= 40));
    if (!isObject(c) || !roles(c.roles) || !roles(c.moderators) || !roles(c.notify) || (c.link !== undefined && typeof c.link !== 'string'))
      err('bad_comments', 'comments: { roles, rating, moderate, moderators, notify, link }.');
  }
  const seen = new Set<string>();
  for (const f of def.fields) {
    if (!isObject(f) || typeof f.name !== 'string' || !FIELD_NAME.test(f.name)) {
      err('bad_field_name', `The field name "${(f as any)?.name}" has a-z, 0-9 and _ (a letter first).`, (f as any)?.name);
      continue;
    }
    if (SYSTEM_FIELDS.includes(f.name)) err('system_field', `${f.name} is there already (every record has it).`, f.name);
    if (seen.has(f.name)) err('duplicate_field', `The field ${f.name} is there twice.`, f.name);
    seen.add(f.name);
    if (!FIELD_KINDS.includes(f.type)) err('bad_type', `The field ${f.name} has no known type.`, f.name);
    if (f.type === 'select' && (!Array.isArray(f.options) || !f.options.length || f.options.some((o) => !isObject(o) || typeof o.value !== 'string' || !o.value)))
      err('no_options', `The field ${f.name} needs options.`, f.name);
    if (f.transitions !== undefined) {
      const values = new Set((f.options || []).map((o) => o.value));
      if (f.type !== 'select' || !isObject(f.transitions) || Object.entries(f.transitions).some(([from, to]) => (from !== '' && !values.has(from)) || !Array.isArray(to) || to.some((x) => !values.has(x))))
        err('bad_transitions', `transitions of ${f.name}: for a select field, { value: [values it may go to] } of its options ('': those to start with).`, f.name);
    }
    if (f.type === 'lines') {
      const cols = f.columns;
      const names = new Set<string>();
      const bad = !Array.isArray(cols) || !cols.length || cols.length > 20 || cols.some((c) => {
        if (!isObject(c) || typeof c.name !== 'string' || !FIELD_NAME.test(c.name) || names.has(c.name) || !LINE_TYPES.includes(c.type)) return true;
        names.add(c.name);
        return c.type === 'select' && (!Array.isArray(c.options) || !c.options.length || c.options.some((o) => !isObject(o) || typeof o.value !== 'string' || !o.value));
      });
      if (bad) err('bad_columns', `${f.name}: columns, each { name, type: text, int, number, date or select (with options) } (20 at most).`, f.name);
    }
    if (f.type === 'ref' && (typeof f.ref !== 'string' || !(others.includes(f.ref) || f.ref === def.name))) err('bad_ref', `The field ${f.name} points to no collection.`, f.name);
    if (f.unique && LONG_FIELDS.includes(f.type)) err('bad_unique', `A long field (${f.name}) can't be unique.`, f.name);
    if (f.index && LONG_FIELDS.includes(f.type)) err('bad_index', `A long field (${f.name}) can't have an index.`, f.name);
    if (f.max !== undefined && typeof f.max !== 'number') err('bad_max', `max of ${f.name} is not a number.`, f.name);
    if (f.min !== undefined && typeof f.min !== 'number') err('bad_min', `min of ${f.name} is not a number.`, f.name);
    if (f.private !== undefined && (typeof f.private !== 'boolean' || (f.type !== 'image' && f.type !== 'file'))) err('bad_private', `private of ${f.name}: yes or no, for a picture or a file.`, f.name);
    if (f.maxSize !== undefined && (typeof f.maxSize !== 'number' || !(f.maxSize > 0))) err('bad_max_size', `maxSize of ${f.name}: MB, more than 0.`, f.name);
    if (f.accept !== undefined && (typeof f.accept !== 'string' || f.accept.split(',').some((x) => !/^\.[a-z0-9]{1,8}$/i.test(x.trim())))) err('bad_accept', `accept of ${f.name}: extensions such as .pdf,.docx.`, f.name);
    if (f.compute !== undefined) {
      const bad = typeof f.compute !== 'string' || !f.compute.trim() ? 'empty' : f.rollup ? 'a rollup too' : checkExpr(f.compute);
      if (bad) err('bad_compute', `${f.name}: ${bad}`, f.name);
    }
    if (f.rollup !== undefined) {
      const r = f.rollup;
      const picks = isObject(r) && (r.op === 'first' || r.op === 'last');
      if (!picks && f.type !== 'int' && f.type !== 'number') err('bad_rollup', `${f.name} is worked out from other records: an int or a number.`, f.name);
      else if (!isObject(r) || typeof r.from !== 'string' || !(others.includes(r.from) || r.from === def.name) || typeof r.ref !== 'string' || !r.ref)
        err('bad_rollup', `${f.name}: the collection and its field that points here.`, f.name);
      else if (!['count', 'sum', 'avg', 'min', 'max', 'first', 'last'].includes(r.op) || (r.op !== 'count' && (typeof r.field !== 'string' || !r.field)) || (r.by !== undefined && (typeof r.by !== 'string' || !r.by)))
        err('bad_rollup', `${f.name}: count, or sum, avg, min, max, first, last of a field.`, f.name);
    }
    if (f.default !== undefined && f.default !== null && f.default !== '') {
      const e = checkValue(f, f.default);
      if (typeof e === 'object' && 'error' in e) err('bad_default', `The default of ${f.name} is not valid (${e.error}).`, f.name);
    }
  }
  const names = new Set([...SYSTEM_FIELDS, ...seen]);
  if (def.noOverlap !== undefined) {
    const o = def.noOverlap as any;
    const timeField = (n: unknown) => typeof n === 'string' && def.fields.some((f) => f.name === n && (f.type === 'datetime' || f.type === 'date'));
    if (!isObject(o) || !timeField(o.start) || !timeField(o.end) || o.start === o.end) err('bad_no_overlap', 'noOverlap: start and end, two date or time fields.');
    else if (o.same !== undefined && (!Array.isArray(o.same) || o.same.some((x: unknown) => typeof x !== 'string' || !seen.has(x)))) err('bad_no_overlap', 'noOverlap.same: fields of the collection.');
    else if (o.unless !== undefined && !isObject(o.unless)) err('bad_no_overlap', 'noOverlap.unless: a filter ({ status: "cancelled" }).');
  }
  if (def.rules !== undefined) for (const p of checkRules(def.rules, seen)) err('bad_rule', p.message);
  if (def.uniqueTogether !== undefined) {
    const known = new Set([...names, 'created_by']);
    if (!Array.isArray(def.uniqueTogether) || def.uniqueTogether.some((u) => !Array.isArray(u) || u.length < 2 || u.some((x) => typeof x !== 'string' || !known.has(x))))
      err('bad_unique_together', 'uniqueTogether: lists of two or more fields ([["created_by", "post"]]).');
  }
  if (def.byKey !== undefined) {
    const k = def.byKey as any;
    const f = isObject(k) ? def.fields.find((x) => x.name === k.field) : undefined;
    if (!f || !f.unique || !['text', 'email', 'url'].includes(f.type)) err('bad_by_key', 'byKey.field: a unique text field.');
    else if (!Array.isArray(k.fields) || !k.fields.length || k.fields.some((x: unknown) => typeof x !== 'string' || !names.has(x))) err('bad_by_key', 'byKey.fields: the fields they get.');
  }
  for (const f of def.fields) {
    if (f.views !== undefined && f.views !== false && (f.views !== true || (f.type !== 'int' && f.type !== 'number'))) err('bad_views', `views: only on a number field (${f.name}).`, f.name);
    if (f.read === undefined) continue;
    if (!Array.isArray(f.read) || f.read.some((r: any) => !isObject(r) || !Array.isArray(r.roles) || r.roles.some((x: unknown) => typeof x !== 'string'))) {
      err('bad_read', `read of ${f.name}: rules with roles.`, f.name);
      continue;
    }
    for (const r of f.read)
      if (r.filter !== undefined)
        try {
          compileFilter(r.filter as Filter, names, { quote: (q) => q, sub: () => ({ sql: 'SELECT 1', params: [] }) });
        } catch (e: any) {
          err('bad_filter', `read of ${f.name}: ${e?.message || e}`, f.name);
        }
  }
  if (def.history !== undefined && def.history !== true && def.history !== false && !(isObject(def.history) && Array.isArray(def.history.fields) && def.history.fields.every((x) => typeof x === 'string' && seen.has(x))))
    err('bad_history', 'history: true, or { fields: [fields whose changes are kept] }.');
  if (def.memberDeleted !== undefined && def.memberDeleted !== 'keep' && def.memberDeleted !== 'delete')
    err('bad_member_deleted', "memberDeleted: 'keep' or 'delete'.");
  if (def.limit !== undefined && (!isObject(def.limit) || !(Number(def.limit.max) >= 1) || !(Number(def.limit.minutes) > 0)))
    err('bad_limit', 'limit: { max (1 or more), minutes (more than 0) }.');
  if (def.titleField !== undefined && def.titleField !== '' && !names.has(def.titleField)) err('bad_title_field', `There is no field ${def.titleField}.`);
  if (def.sort !== undefined) {
    if (!Array.isArray(def.sort)) err('bad_sort', 'sort is not a list.');
    else for (const s of def.sort) if (typeof s !== 'string' || !names.has(s.replace(/^-/, ''))) err('bad_sort', `There is no field ${s} to sort by.`);
  }
  if (def.access !== undefined) {
    if (!isObject(def.access)) err('bad_access', 'access is not an object.');
    else
      for (const a of Object.keys(def.access)) {
        if (!ACTIONS.includes(a as CollectionAction)) {
          err('bad_access', `There is no action ${a}.`);
          continue;
        }
        const rules = (def.access as any)[a];
        if (!Array.isArray(rules)) {
          err('bad_access', `access.${a} is not a list.`);
          continue;
        }
        for (const r of rules) {
          if (!isObject(r) || !Array.isArray(r.roles) || r.roles.some((x: unknown) => typeof x !== 'string')) err('bad_access', `A rule of ${a} has no roles.`);
          else {
            if (r.fields !== undefined && (!Array.isArray(r.fields) || r.fields.some((x: unknown) => typeof x !== 'string' || !names.has(x))))
              err('bad_access', `A rule of ${a} names a field that isn't there.`);
            if (r.filter !== undefined) {
              try {
                compileFilter(r.filter as Filter, names, { quote: (s) => s, sub: () => ({ sql: 'SELECT 1', params: [] }) });
              } catch (e: any) {
                err('bad_filter', `A rule of ${a}: ${e?.message || e}`);
              }
            }
          }
        }
      }
  }
  return out;
};

// ---- values of records

export type ValueError = { error: string; params?: { [key: string]: unknown } };

/** pictures that a browser shows (a member's upload: no svg) */
export const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif'];
/** files a member may attach by default */
export const FILE_EXTENSIONS = ['.pdf', '.zip', '.docx', '.xlsx', '.pptx', '.odt', '.ods', '.doc', '.xls', '.txt', '.csv', '.md', '.mp3', '.m4a', '.wav', '.mp4', ...IMAGE_EXTENSIONS];
/** a request takes 5 MB at most (the web server): a little less for the rest of a form post */
export const UPLOAD_MAX = 4.8 * 1024 * 1024;
/** what an image or file field takes: its extensions (its accept within the defaults) and its largest size in bytes */
export const uploadRules = (f: CollectionField) => {
  const own = (f.accept || '')
    .split(',')
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  const base = f.type === 'image' ? IMAGE_EXTENSIONS : FILE_EXTENSIONS;
  const exts = own.length ? own.filter((x) => base.includes(x)) : base;
  const mb = typeof f.maxSize === 'number' && f.maxSize > 0 ? f.maxSize : f.type === 'image' ? 5 : 10;
  return { exts, max: Math.min(mb * 1024 * 1024, UPLOAD_MAX) };
};

/** a value for the field (from a form, JSON): what is stored, or why not. '' and null are "nothing". */
export const checkValue = (f: CollectionField, v: unknown): { value: unknown } | ValueError => {
  if (v === undefined || v === null || v === '') return { value: null };
  switch (f.type) {
    case 'text':
    case 'longtext':
    case 'markdown':
    case 'email':
    case 'url':
    case 'image':
    case 'file': {
      if (typeof v !== 'string' && typeof v !== 'number') return { error: 'type' };
      const s = String(v).trim();
      if (!s) return { value: null };
      const max = f.type === 'text' || f.type === 'email' || f.type === 'url' ? f.max ?? TEXT_MAX : f.type === 'image' || f.type === 'file' ? 500 : f.max ?? 200000;
      if (s.length > max) return { error: 'too_long', params: { max } };
      if (f.min !== undefined && s.length < f.min) return { error: 'too_short', params: { min: f.min } };
      if (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return { error: 'email' };
      if (f.type === 'url' && !/^https?:\/\/[^\s]+$/i.test(s)) return { error: 'url' };
      if ((f.type === 'image' || f.type === 'file') && !/^(https?:\/\/|\/)[^\s]*$/i.test(s)) return { error: 'url' };
      return { value: s };
    }
    case 'card':
    case 'swatch': {
      // a card (the id of a document of kind card) or a swatch (its name, or 'light/dark': one for each theme)
      if (typeof v !== 'string') return { error: 'type' };
      const s = v.trim();
      if (!s) return { value: null };
      if (!/^[A-Za-z0-9][\w:.-]{0,89}$/.test(s) && !(f.type === 'swatch' && /^[A-Za-z][\w-]{0,39}\/[A-Za-z][\w-]{0,39}$/.test(s))) return { error: 'format' };
      return { value: s };
    }
    case 'int':
    case 'number':
    case 'ref': {
      const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
      if (!Number.isFinite(n)) return { error: 'number' };
      if ((f.type === 'int' || f.type === 'ref') && !Number.isInteger(n)) return { error: 'int' };
      if (f.type === 'ref') return n > 0 ? { value: n } : { error: 'number' };
      if (f.min !== undefined && n < f.min) return { error: 'too_small', params: { min: f.min } };
      if (f.max !== undefined && n > f.max) return { error: 'too_big', params: { max: f.max } };
      return { value: n };
    }
    case 'bool':
      if (v === true || v === 1 || v === '1' || v === 'true') return { value: true };
      if (v === false || v === 0 || v === '0' || v === 'false') return { value: false };
      return { error: 'type' };
    case 'date':
      return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v)) ? { value: v } : { error: 'date' };
    case 'datetime': {
      const t = typeof v === 'string' || typeof v === 'number' ? Date.parse(String(v)) : NaN;
      return Number.isFinite(t) ? { value: new Date(t).toISOString() } : { error: 'date' };
    }
    case 'select':
      return typeof v === 'string' && (f.options || []).some((o) => o.value === v) ? { value: v } : { error: 'option' };
    case 'i18n': {
      if (typeof v === 'string') return v.length > 200000 ? { error: 'too_long', params: { max: 200000 } } : { value: v };
      if (!isObject(v) || Object.values(v).some((x) => typeof x !== 'string')) return { error: 'type' };
      return { value: v };
    }
    case 'lines': {
      // rows of values by the columns: a row without any value is left out
      let rows: unknown = v;
      if (typeof v === 'string') {
        try {
          rows = JSON.parse(v);
        } catch {
          return { error: 'type' };
        }
      }
      if (!Array.isArray(rows)) return { error: 'type' };
      const most = f.max ?? LINES_MAX;
      const out: { [k: string]: unknown }[] = [];
      for (const row of rows) {
        if (!isObject(row)) return { error: 'type' };
        const line: { [k: string]: unknown } = {};
        for (const c of f.columns || []) {
          const x = row[c.name];
          const r = checkValue({ name: c.name, type: c.type, options: c.options, min: c.min, max: c.max }, x);
          if ('error' in r) return { error: 'line', params: { row: out.length + 1, column: c.name, error: r.error, ...(c.label ? { label: c.label } : {}) } };
          if (r.value !== null) line[c.name] = r.value;
        }
        if (!Object.keys(line).length) continue;
        const missing = (f.columns || []).find((c) => c.required && line[c.name] === undefined);
        if (missing) return { error: 'line', params: { row: out.length + 1, column: missing.name, error: 'required', ...(missing.label ? { label: missing.label } : {}) } };
        out.push(line);
      }
      if (out.length > most) return { error: 'too_many', params: { max: most } };
      return { value: out.length ? out : null };
    }
    case 'tags': {
      const list = tagsOf(v);
      if (!Array.isArray(v) && typeof v !== 'string') return { error: 'type' };
      const most = f.max ?? TAGS_MAX;
      if (list.length > most) return { error: 'too_many', params: { max: most } };
      if (list.some((t) => t.length > TAG_MAX)) return { error: 'too_long', params: { max: TAG_MAX } };
      return { value: list.length ? list : null };
    }
    case 'json': {
      try {
        return JSON.stringify(v).length > 200000 ? { error: 'too_long', params: { max: 200000 } } : { value: v };
      } catch {
        return { error: 'type' };
      }
    }
  }
  return { error: 'type' };
};

export type RecordErrors = { [field: string]: ValueError };

/**
 * The values of a record to store: create (every field; required ones must have one, defaults for the missing) or
 * update (only those given). Fields that aren't of the collection (or not in `only`) are refused.
 */
export const checkRecord = (def: CollectionDef, data: { [key: string]: unknown }, mode: 'create' | 'update', only?: Set<string>) => {
  const values: { [field: string]: unknown } = {};
  const errors: RecordErrors = {};
  const byName = new Map(def.fields.map((f) => [f.name, f]));
  for (const k of Object.keys(data || {})) {
    if (SYSTEM_FIELDS.includes(k) || byName.get(k)?.rollup) continue;
    if (!byName.has(k) || (only && !only.has(k))) errors[k] = { error: 'unknown' };
  }
  for (const f of def.fields) {
    // worked out by the server (a rollup): what is sent is left out
    if (f.rollup) continue;
    const given = data && Object.prototype.hasOwnProperty.call(data, f.name);
    if (mode === 'update' && !given) continue;
    if (only && !only.has(f.name)) {
      if (mode === 'create' && f.default !== undefined && f.default !== null && f.default !== '') {
        const d = checkValue(f, f.default);
        if ('value' in d) values[f.name] = d.value;
      }
      continue;
    }
    const raw = given ? data[f.name] : f.default;
    const r = checkValue(f, raw);
    if ('error' in r) errors[f.name] = r;
    else if (r.value === null && f.required) errors[f.name] = { error: 'required' };
    else if (given || r.value !== null) values[f.name] = r.value;
  }
  return { values, errors, ok: Object.keys(errors).length === 0 };
};

/** the messages of the errors, by their code (the key of each: error.<code>, i18n/zh-site.ts) */
const MESSAGES: { [code: string]: string } = {
  required: 'Required',
  type: 'Not a valid value',
  number: 'Not a number',
  int: 'Not a whole number',
  too_long: 'At most {max} characters',
  too_short: 'At least {min} characters',
  too_small: 'At least {min}',
  too_big: 'At most {max}',
  email: 'Not an email address',
  url: 'Not an address (https://…)',
  date: 'Not a date',
  option: 'Not one of the choices',
  unique: 'There is one with this value already',
  overlap: 'This time is taken already',
  too_many: 'At most {max}',
  line: 'Row {row}: {column} is not valid',
  bad_transition: 'Can not go from {from} to {to}',
  unknown: 'No such field',
  ref: 'No such record',
  same: 'Not the same',
  format: 'Not valid',
};
/** the message of an error of a field, in the language */
export const errorText = (e: ValueError, lang: string) => {
  // its own message (a check of a flow): a text, one in each language, or one of the code (L(key, english))
  const own = e.params?.message;
  if (typeof own === 'string' && own) return own;
  if (isObject(own) && typeof (own as I18nText).$key === 'string') return cmsText((own as I18nText).$key, (own as I18nText).en || '', lang);
  if (isObject(own)) {
    const t = own as { [lang: string]: unknown };
    const pick = langText(t, lang) ?? langText(t, lang.split('-')[0]) ?? langText(t, 'en') ?? Object.values(t)[0];
    if (typeof pick === 'string' && pick) return pick;
  }
  const code = MESSAGES[e.error] ? e.error : 'type';
  const s = cmsText(`error.${code}`, MESSAGES[code], lang);
  // a column of lines by its label in the language (its name without one)
  const label = e.params?.label;
  const params: { [key: string]: unknown } | undefined = label ? { ...e.params, column: typeof label === 'string' ? label : (langText(label as I18nText, lang) ?? Object.values(label as object)[0] ?? e.params?.column) } : e.params;
  return s.replace(/\{(\w+)\}/g, (_, k) => String(params?.[k] ?? ''));
};

// ---- filters

/**
 * { field: value } (equal), { field: { _op: value } }, { _and: [...] }, { _or: [...] }, { _not: {...} }.
 * _eq _neq _lt _lte _gt _gte _in _nin _null (true/false) _contains _starts _ends; _neq and _nin take empty values too;
 * _has: a list (tags, json) has the value.
 * Values: '$USER' (the id of who asks; nobody: nothing matches), '$NOW', '$TODAY'.
 * _in and _nin also take the values of a field of other records: { team: { _in: { from: 'team_member', field: 'team',
 * filter: { member: '$USER' } } } } — the records of the teams they are in (the server checks that collection's fields).
 */
export type Filter = { [key: string]: unknown };

const OPS: { [op: string]: string } = { _eq: '=', _neq: '<>', _lt: '<', _lte: '<=', _gt: '>', _gte: '>=' };

export interface FilterContext {
  /** quotes a column name for the database */
  quote: (name: string) => string;
  user?: string | null;
  now?: Date;
  /** the fields that hold a moment (datetime; created_at and updated_at without it): $TODAY is the start of the day there */
  instants?: Set<string>;
  /** the values of a field of other records (_in: { from, field, filter }) as SQL; none: not allowed here */
  sub?: (q: SubQuery, depth: number) => { sql: string; params: unknown[] };
}

/** the values of a field of the records of another collection (a filter's _in and _nin) */
export interface SubQuery {
  from: string;
  field: string;
  filter?: Filter;
}
export const isSubQuery = (v: unknown): v is SubQuery => isObject(v) && typeof (v as any).from === 'string' && typeof (v as any).field === 'string';

/** the fields a filter looks at (not inside the filters of its sub queries) */
export const filterFields = (f: unknown, out = new Set<string>()): Set<string> => {
  if (!isObject(f)) return out;
  for (const [k, v] of Object.entries(f)) {
    if (k === '_and' || k === '_or') (Array.isArray(v) ? v : []).forEach((x) => filterFields(x, out));
    else if (k === '_not') filterFields(v, out);
    else out.add(k);
  }
  return out;
};

const INSTANTS = new Set(['created_at', 'updated_at']);
/** the fields of a collection that hold a moment */
export const instantFields = (fields: { name: string; type: string }[]) => new Set([...INSTANTS, ...fields.filter((f) => f.type === 'datetime').map((f) => f.name)]);

const special = (v: unknown, c: FilterContext, field = ''): unknown => {
  if (v === '$USER') return c.user ?? null;
  if (v === '$NOW') return (c.now || new Date()).toISOString();
  // the day where it runs, as today() of an expression (not the UTC day: a due date is a local day); for a field of a
  // moment (created_at), the moment that day starts
  if (v === '$TODAY') {
    const d = c.now || new Date();
    if ((c.instants || INSTANTS).has(field)) return new Date(d.getFullYear(), d.getMonth(), d.getDate()).toISOString();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  if (typeof v === 'boolean') return v ? 1 : 0;
  return v;
};
const scalar = (v: unknown) => v === null || typeof v === 'string' || typeof v === 'number';
// (escaped with !, not \\: in a text of MySQL \\' is a quote inside it)
export const likeOf = (s: string) => s.replace(/[!%_]/g, (m) => '!' + m);

/** a filter as SQL (with ? for its values); refuses fields that aren't there, unknown operators and odd values */
/** fields kept as long texts: no unique values, no index */
export const LONG_FIELDS = ['longtext', 'markdown', 'i18n', 'json', 'tags', 'lines'];

export const compileFilter = (f: Filter, fields: Set<string>, c: FilterContext): { sql: string; params: unknown[] } => {
  const params: unknown[] = [];
  let count = 0;
  const part = (x: unknown, depth: number): string => {
    if (depth > 8) throw new Error('The filter is nested too deeply.');
    if (!isObject(x)) throw new Error('A filter is an object.');
    const keys = Object.keys(x);
    if (!keys.length) return '1=1';
    const all: string[] = [];
    for (const k of keys) {
      if (++count > 60) throw new Error('The filter is too long.');
      const v = (x as any)[k];
      if (k === '_and' || k === '_or') {
        if (!Array.isArray(v) || !v.length) throw new Error(`${k} takes a list.`);
        all.push(`(${v.map((y) => part(y, depth + 1)).join(k === '_and' ? ' AND ' : ' OR ')})`);
        continue;
      }
      if (k === '_not') {
        all.push(`NOT (${part(v, depth + 1)})`);
        continue;
      }
      if (!fields.has(k)) throw new Error(`There is no field ${k}.`);
      const col = c.quote(k);
      const cond = isObject(v) ? v : { _eq: v };
      for (const op of Object.keys(cond)) {
        const val = special((cond as any)[op], c, k);
        if (Object.prototype.hasOwnProperty.call(OPS, op)) {
          if (!scalar(val)) throw new Error(`${k} ${op}: the value is not a string or a number.`);
          // nothing (nobody signed in for $USER): equal to nothing is never true, not equal always ( _null: is empty)
          if (val === null) all.push(op === '_neq' ? '1=1' : '1=0');
          else {
            // not equal: an empty value too (SQL's NULL <> 1 is not true)
            all.push(op === '_neq' ? `(${col} <> ? OR ${col} IS NULL)` : `${col} ${OPS[op]} ?`);
            params.push(val);
          }
        } else if ((op === '_in' || op === '_nin') && isSubQuery((cond as any)[op])) {
          if (!c.sub) throw new Error(`${k} ${op}: other records are not allowed here.`);
          const q = c.sub((cond as any)[op], depth + 1);
          all.push(`${col} ${op === '_in' ? 'IN' : 'NOT IN'} (${q.sql})`);
          params.push(...q.params);
        } else if (op === '_in' || op === '_nin') {
          const list = Array.isArray(val) ? val.map((y) => special(y, c, k)) : null;
          if (!list || list.length > 200 || list.some((y) => !scalar(y) || y === null)) throw new Error(`${k} ${op}: a list of values.`);
          if (!list.length) all.push(op === '_in' ? '1=0' : '1=1');
          else {
            const inList = `${col} ${op === '_in' ? 'IN' : 'NOT IN'} (${list.map(() => '?').join(', ')})`;
            all.push(op === '_nin' ? `(${inList} OR ${col} IS NULL)` : inList);
            params.push(...list);
          }
        } else if (op === '_null') {
          all.push(`${col} IS ${val ? '' : 'NOT '}NULL`);
        } else if (op === '_contains' || op === '_starts' || op === '_ends') {
          if (typeof val !== 'string') throw new Error(`${k} ${op}: a text.`);
          const s = likeOf(val);
          all.push(`${col} LIKE ? ESCAPE '!'`);
          params.push(op === '_contains' ? `%${s}%` : op === '_starts' ? `${s}%` : `%${s}`);
        } else if (op === '_has') {
          // a list kept as JSON: ["js","web"], [3,15]
          if (typeof val === 'string') {
            all.push(`${col} LIKE ? ESCAPE '!'`);
            params.push(`%${likeOf(JSON.stringify(val.trim().toLowerCase()))}%`);
          } else if (typeof val === 'number' && Number.isFinite(val)) {
            const n = String(val);
            all.push(`(${col} = ? OR ${col} LIKE ? OR ${col} LIKE ? OR ${col} LIKE ?)`);
            params.push(`[${n}]`, `[${n},%`, `%,${n},%`, `%,${n}]`);
          } else throw new Error(`${k} _has: a text or a number.`);
        } else throw new Error(`There is no operator ${op}.`);
      }
    }
    return all.length === 1 ? all[0] : `(${all.join(' AND ')})`;
  };
  return { sql: part(f, 0), params };
};

/** ['-date', 'title'] → date DESC, title ASC (fields that aren't there are refused) */
export const compileSort = (sort: string[] | undefined, fields: Set<string>, quote: (s: string) => string): string => {
  const list = (sort || []).filter((s) => typeof s === 'string' && s);
  for (const s of list) if (!fields.has(s.replace(/^-/, ''))) throw new Error(`There is no field ${s.replace(/^-/, '')} to sort by.`);
  return list.map((s) => `${quote(s.replace(/^-/, ''))} ${s.startsWith('-') ? 'DESC' : 'ASC'}`).join(', ');
};

/**
 * The $bind and $expr of a filter worked out (nothing else is touched: field names stay). Its fields and operators are
 * those written in it, also inside an expression; what they read from the data are values, never more operators.
 */
export const bindFilter = (f: unknown, scope: unknown): unknown => {
  if (Array.isArray(f)) return f.map((x) => bindFilter(x, scope));
  if (!isObject(f)) return f;
  if (typeof f.$expr === 'string') return evaluateFilter(f.$expr, scope);
  if (typeof f.$bind === 'string') return filterValue(getPath(scope, f.$bind));
  const out: { [key: string]: unknown } = {};
  for (const k of Object.keys(f)) out[k] = bindFilter((f as any)[k], scope);
  return out;
};
