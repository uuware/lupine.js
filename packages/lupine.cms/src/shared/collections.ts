// Collections: tables that editors make in the designer (fields, who may do what), the records in them, and filters
// as data ({ price: { _lt: 100 } }) that become SQL with parameters on the server. Shared by the server (checks,
// SQL), the designer (editing) and the blocks (forms check before they send).

import { I18nText, isObject } from './model';

export type FieldKind =
  | 'text' | 'longtext' | 'markdown' | 'i18n' | 'int' | 'number' | 'bool' | 'date' | 'datetime' | 'select' | 'image' | 'email' | 'url' | 'ref' | 'json';
export const FIELD_KINDS: FieldKind[] = ['text', 'longtext', 'markdown', 'i18n', 'int', 'number', 'bool', 'date', 'datetime', 'select', 'image', 'email', 'url', 'ref', 'json'];

export interface CollectionField {
  /** the column: a-z 0-9 _ */
  name: string;
  type: FieldKind;
  label?: I18nText | string;
  hint?: I18nText | string;
  required?: boolean;
  unique?: boolean;
  default?: unknown;
  /** select */
  options?: { value: string; label?: I18nText | string }[];
  /** ref: the collection it points to (a record of it, by id) */
  ref?: string;
  /** text: the longest (255 by default); int, number: the largest */
  max?: number;
  /** int, number: the smallest; text: the shortest */
  min?: number;
  /** a form shows it as a password (dots) */
  secret?: boolean;
}

export type CollectionAction = 'list' | 'get' | 'create' | 'update' | 'delete';
export const ACTIONS: CollectionAction[] = ['list', 'get', 'create', 'update', 'delete'];

/** Grants (nothing is allowed without one; editors may do everything) */
export interface AccessRule {
  /** who: 'public' (everyone), 'login' (signed in) or roles of the app's accounts */
  roles: string[];
  /** only these records (list, get, update, delete): { created_by: '$USER' } is "their own" */
  filter?: Filter;
  /** only these fields may be read (list, get) or written (create, update) */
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
    if (f.type === 'ref' && (typeof f.ref !== 'string' || !(others.includes(f.ref) || f.ref === def.name))) err('bad_ref', `The field ${f.name} points to no collection.`, f.name);
    if (f.unique && ['longtext', 'markdown', 'i18n', 'json'].includes(f.type)) err('bad_unique', `A long field (${f.name}) can't be unique.`, f.name);
    if (f.max !== undefined && typeof f.max !== 'number') err('bad_max', `max of ${f.name} is not a number.`, f.name);
    if (f.min !== undefined && typeof f.min !== 'number') err('bad_min', `min of ${f.name} is not a number.`, f.name);
    if (f.default !== undefined && f.default !== null && f.default !== '') {
      const e = checkValue(f, f.default);
      if (typeof e === 'object' && 'error' in e) err('bad_default', `The default of ${f.name} is not valid (${e.error}).`, f.name);
    }
  }
  const names = new Set([...SYSTEM_FIELDS, ...seen]);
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
                compileFilter(r.filter as Filter, names, { quote: (s) => s });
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

/** a value for the field (from a form, JSON): what is stored, or why not. '' and null are "nothing". */
export const checkValue = (f: CollectionField, v: unknown): { value: unknown } | ValueError => {
  if (v === undefined || v === null || v === '') return { value: null };
  switch (f.type) {
    case 'text':
    case 'longtext':
    case 'markdown':
    case 'email':
    case 'url':
    case 'image': {
      if (typeof v !== 'string' && typeof v !== 'number') return { error: 'type' };
      const s = String(v).trim();
      if (!s) return { value: null };
      const max = f.type === 'text' || f.type === 'email' || f.type === 'url' ? f.max ?? TEXT_MAX : f.type === 'image' ? 500 : f.max ?? 200000;
      if (s.length > max) return { error: 'too_long', params: { max } };
      if (f.min !== undefined && s.length < f.min) return { error: 'too_short', params: { min: f.min } };
      if (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return { error: 'email' };
      if (f.type === 'url' && !/^https?:\/\/[^\s]+$/i.test(s)) return { error: 'url' };
      if (f.type === 'image' && !/^(https?:\/\/|\/)[^\s]*$/i.test(s)) return { error: 'url' };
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
    if (SYSTEM_FIELDS.includes(k)) continue;
    if (!byName.has(k) || (only && !only.has(k))) errors[k] = { error: 'unknown' };
  }
  for (const f of def.fields) {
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

const MESSAGES: { [code: string]: { en: string; zh: string } } = {
  required: { en: 'Required', zh: '必填' },
  type: { en: 'Not a valid value', zh: '格式不对' },
  number: { en: 'Not a number', zh: '不是数字' },
  int: { en: 'Not a whole number', zh: '要整数' },
  too_long: { en: 'At most {max} characters', zh: '最多 {max} 个字' },
  too_short: { en: 'At least {min} characters', zh: '至少 {min} 个字' },
  too_small: { en: 'At least {min}', zh: '不能小于 {min}' },
  too_big: { en: 'At most {max}', zh: '不能大于 {max}' },
  email: { en: 'Not an email address', zh: '邮箱格式不对' },
  url: { en: 'Not an address (https://…)', zh: '地址格式不对（https://…）' },
  date: { en: 'Not a date', zh: '日期格式不对' },
  option: { en: 'Not one of the choices', zh: '不在可选的值里' },
  unique: { en: 'There is one with this value already', zh: '这个值已经有了' },
  unknown: { en: 'No such field', zh: '没有这个字段' },
  ref: { en: 'No such record', zh: '没有这条记录' },
  same: { en: 'Not the same', zh: '两次不一样' },
  format: { en: 'Not valid', zh: '格式不对' },
};
/** the message of an error of a field, in the language */
export const errorText = (e: ValueError, lang: string) => {
  // its own message (a check of a flow): a text, or one in each language
  const own = e.params?.message;
  if (typeof own === 'string' && own) return own;
  if (isObject(own)) {
    const t = own as { [lang: string]: unknown };
    const pick = t[lang] ?? t[lang.split('-')[0]] ?? t.en ?? Object.values(t)[0];
    if (typeof pick === 'string' && pick) return pick;
  }
  const m = MESSAGES[e.error] || MESSAGES.type;
  const s = lang.startsWith('zh') ? m.zh : m.en;
  return s.replace(/\{(\w+)\}/g, (_, k) => String(e.params?.[k] ?? ''));
};

// ---- filters

/**
 * { field: value } (equal), { field: { _op: value } }, { _and: [...] }, { _or: [...] }, { _not: {...} }.
 * _eq _neq _lt _lte _gt _gte _in _nin _null (true/false) _contains _starts _ends.
 * Values: '$USER' (the id of who asks; nobody: nothing matches), '$NOW', '$TODAY'.
 */
export type Filter = { [key: string]: unknown };

const OPS: { [op: string]: string } = { _eq: '=', _neq: '<>', _lt: '<', _lte: '<=', _gt: '>', _gte: '>=' };

export interface FilterContext {
  /** quotes a column name for the database */
  quote: (name: string) => string;
  user?: string | null;
  now?: Date;
}

const special = (v: unknown, c: FilterContext): unknown => {
  if (v === '$USER') return c.user ?? null;
  if (v === '$NOW') return (c.now || new Date()).toISOString();
  if (v === '$TODAY') return (c.now || new Date()).toISOString().slice(0, 10);
  if (typeof v === 'boolean') return v ? 1 : 0;
  return v;
};
const scalar = (v: unknown) => v === null || typeof v === 'string' || typeof v === 'number';
const likeOf = (s: string) => s.replace(/[\\%_]/g, (m) => '\\' + m);

/** a filter as SQL (with ? for its values); refuses fields that aren't there, unknown operators and odd values */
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
        const val = special((cond as any)[op], c);
        if (op in OPS) {
          if (!scalar(val)) throw new Error(`${k} ${op}: the value is not a string or a number.`);
          // nothing (nobody signed in for $USER): equal to nothing is never true, not equal always ( _null: is empty)
          if (val === null) all.push(op === '_neq' ? '1=1' : '1=0');
          else {
            all.push(`${col} ${OPS[op]} ?`);
            params.push(val);
          }
        } else if (op === '_in' || op === '_nin') {
          const list = Array.isArray(val) ? val.map((y) => special(y, c)) : null;
          if (!list || list.length > 200 || list.some((y) => !scalar(y) || y === null)) throw new Error(`${k} ${op}: a list of values.`);
          if (!list.length) all.push(op === '_in' ? '1=0' : '1=1');
          else {
            all.push(`${col} ${op === '_in' ? 'IN' : 'NOT IN'} (${list.map(() => '?').join(', ')})`);
            params.push(...list);
          }
        } else if (op === '_null') {
          all.push(`${col} IS ${val ? '' : 'NOT '}NULL`);
        } else if (op === '_contains' || op === '_starts' || op === '_ends') {
          if (typeof val !== 'string') throw new Error(`${k} ${op}: a text.`);
          const s = likeOf(val);
          all.push(`${col} LIKE ? ESCAPE '\\'`);
          params.push(op === '_contains' ? `%${s}%` : op === '_starts' ? `${s}%` : `%${s}`);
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

/** {$bind} and {$expr} inside a filter, replaced by what they give (nothing else is touched: field names stay) */
export const bindFilter = (f: unknown, resolve: (v: unknown) => unknown): unknown => {
  if (Array.isArray(f)) return f.map((x) => bindFilter(x, resolve));
  if (!isObject(f)) return f;
  if ('$bind' in f || '$expr' in f) return resolve(f);
  const out: { [key: string]: unknown } = {};
  for (const k of Object.keys(f)) out[k] = bindFilter((f as any)[k], resolve);
  return out;
};
