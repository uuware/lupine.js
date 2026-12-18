// Collections on the server: their definitions (cms_collection), their tables ($__c_<name>, changed when a definition
// changes, never losing data), and the records, with the rules of who may do what (editors may do everything).

import { Db } from 'lupine.api';
import {
  ACTIONS, checkCollection, checkRecord, CollectionAction, CollectionDef, CollectionField, compileFilter, compileSort, Filter, FormCollection, RecordErrors,
  SYSTEM_FIELDS, ValueError, checkValue,
} from '../shared/collections';
import { isObject } from '../shared/model';
import type { CmsUser } from './route';
import { changed, db, now } from './db';
import { getSetting, setSetting } from './store';

/** a refusal: an HTTP status, a code, a message (and the errors of fields) */
export class DataError extends Error {
  constructor(public status: number, public code: string, message: string, public errors?: RecordErrors) {
    super(message);
  }
}

/** who asks: the visitor's account (the app's), and whether they are an editor (they may do everything) */
export interface Who {
  user: CmsUser | null;
  editor?: boolean;
}

const table = (name: string) => `$__c_${name}`;
const indexName = (name: string, field: string) => `$__c_${name}__${field}`;
const kindOf = (d: Db) => (d.type === 'sqlite' ? 'sqlite' : d.type === 'mysql' || d.type === 'mariadb' ? 'mysql' : '');
const need = (d: Db) => {
  const k = kindOf(d);
  if (!k) throw new DataError(500, 'db_type', 'Collections need sqlite or mysql.');
  return k;
};

/** how a field is stored: numbers whole, numbers, or text (JSON for i18n and json) */
const storage = (f: CollectionField) => (['int', 'ref', 'bool'].includes(f.type) ? 'int' : f.type === 'number' ? 'real' : 'text');
const columnType = (f: CollectionField, mysql: boolean): string => {
  if (!mysql) return { int: 'INTEGER', real: 'REAL', text: 'TEXT' }[storage(f)];
  switch (f.type) {
    case 'int':
    case 'ref':
      return 'BIGINT';
    case 'bool':
      return 'TINYINT';
    case 'number':
      return 'DOUBLE';
    case 'text':
    case 'email':
    case 'url':
      return `VARCHAR(${Math.min(Math.max(Math.round(f.max ?? 255), 1), 2000)})`;
    case 'select':
      return 'VARCHAR(100)';
    case 'image':
      return 'VARCHAR(500)';
    case 'date':
      return 'VARCHAR(10)';
    case 'datetime':
      return 'VARCHAR(30)';
    default:
      return 'MEDIUMTEXT';
  }
};

// ---- definitions: cached until the version changes (another process saved one)

let cache: { db: Db; version: number; defs: Map<string, CollectionDef> } | null = null;
const version = async () => (await getSetting<number>('collections')) ?? 0;

export const allCollections = async (): Promise<Map<string, CollectionDef>> => {
  const v = await version();
  const d = await db();
  if (cache && cache.db === d && cache.version === v) return cache.defs;
  const rows = await d.select<{ name: string; def: string }>('SELECT name, def FROM $__cms_collection');
  const defs = new Map<string, CollectionDef>();
  for (const r of rows) {
    try {
      defs.set(r.name, { ...JSON.parse(r.def), name: r.name });
    } catch {
      // broken: left out
    }
  }
  cache = { db: d, version: v, defs };
  return defs;
};
export const getCollection = async (name: string) => (await allCollections()).get(name);

export const listCollections = async () => {
  const d = await db();
  const rows = await d.select<{ name: string; rev: number; updated_at: string; updated_by: string }>('SELECT name, rev, updated_at, updated_by FROM $__cms_collection ORDER BY name');
  const defs = await allCollections();
  const out = [];
  for (const r of rows) {
    const c = await d.select<{ c: number }>(`SELECT COUNT(*) AS c FROM ${table(r.name)}`).catch(() => [{ c: -1 }]);
    out.push({ ...r, def: defs.get(r.name), count: Number(c[0]?.c ?? 0) });
  }
  return out;
};

const filled = async (d: Db, name: string, field: string) =>
  Number((await d.select<{ c: number }>(`SELECT COUNT(*) AS c FROM ${table(name)} WHERE ${d.escapeId(field)} IS NOT NULL`))[0]?.c ?? 0) > 0;

/**
 * Saves a definition: a new collection gets its table; a changed one its columns (added; removed or changed in type
 * only while nobody filled them, or when the values fit the new type; unique only without repeated values).
 * rev: the revision it was loaded at (0: new). The new revision, or a DataError.
 */
export const saveCollection = async (def: CollectionDef, rev: number, user: string): Promise<number> => {
  const d = await db();
  const mysql = need(d) === 'mysql';
  const defs = await allCollections();
  const problems = checkCollection(def, [...defs.keys()]);
  if (problems.length) throw new DataError(400, problems[0].code, problems[0].message);
  const clean: CollectionDef = JSON.parse(JSON.stringify({ ...def }));
  const old = defs.get(def.name);
  const row = await d.selectOneRow<{ rev: number }>('$__cms_collection', ['rev'], { name: def.name });
  if ((row?.rev ?? 0) !== rev) throw new DataError(409, 'conflict', 'Someone else saved this collection. Load it again.');
  const q = (s: string) => d.escapeId(s);
  const t = table(def.name);
  if (!old) {
    const cols = clean.fields.map((f) => `${q(f.name)} ${columnType(f, mysql)}`);
    await d.execute(
      mysql
        ? `CREATE TABLE ${t} (id BIGINT NOT NULL AUTO_INCREMENT, created_at VARCHAR(30) NOT NULL, updated_at VARCHAR(30) NOT NULL, created_by VARCHAR(80), updated_by VARCHAR(80)${cols.map((c) => ', ' + c).join('')}, PRIMARY KEY (id)) DEFAULT CHARSET=utf8mb4`
        : `CREATE TABLE ${t} (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by TEXT, updated_by TEXT${cols.map((c) => ', ' + c).join('')})`,
    );
    for (const f of clean.fields) if (f.unique) await d.execute(`CREATE UNIQUE INDEX ${indexName(def.name, f.name)} ON ${t} (${q(f.name)})`);
  } else {
    const before = new Map(old.fields.map((f) => [f.name, f]));
    const after = new Map(clean.fields.map((f) => [f.name, f]));
    // first everything that may refuse, then the changes
    for (const [name, f] of before) {
      const n = after.get(name);
      if (!n && (await filled(d, def.name, name))) throw new DataError(409, 'has_data', `The field ${name} has values: empty it first (or keep it).`);
      // another type, length, range or choices: the values that are there must fit
      const limits = (x: CollectionField) => JSON.stringify([x.type, x.max, x.min, x.options?.map((o) => o.value)]);
      if (n && limits(n) !== limits(f) && (await filled(d, def.name, name))) {
        const values = await d.select<{ v: unknown }>(`SELECT ${q(name)} AS v FROM ${t} WHERE ${q(name)} IS NOT NULL`);
        const bad = storage(n) !== storage(f) || values.some((x) => 'error' in checkValue(n, decode(f, x.v)));
        if (bad) throw new DataError(409, 'has_data', `The values of ${name} don't fit (${n.type}).`);
      }
      if (n?.unique && !f.unique) {
        const twice = await d.select(`SELECT ${q(name)} FROM ${t} WHERE ${q(name)} IS NOT NULL GROUP BY ${q(name)} HAVING COUNT(*) > 1 LIMIT 1`);
        if (twice.length) throw new DataError(409, 'not_unique', `${name} has values that are there more than once.`);
      }
    }
    for (const [name, f] of before) {
      const n = after.get(name);
      if (f.unique && (!n || !n.unique || n.type !== f.type)) await d.execute(mysql ? `DROP INDEX ${indexName(def.name, name)} ON ${t}` : `DROP INDEX IF EXISTS ${indexName(def.name, name)}`);
      if (!n) await d.execute(`ALTER TABLE ${t} DROP COLUMN ${q(name)}`);
      else if (n.type !== f.type || (mysql && columnType(n, true) !== columnType(f, true))) {
        if (await filled(d, def.name, name)) {
          if (mysql) await d.execute(`ALTER TABLE ${t} MODIFY COLUMN ${q(name)} ${columnType(n, true)}`);
        } else {
          await d.execute(`ALTER TABLE ${t} DROP COLUMN ${q(name)}`);
          await d.execute(`ALTER TABLE ${t} ADD COLUMN ${q(name)} ${columnType(n, mysql)}`);
        }
      }
    }
    for (const [name, n] of after) {
      const f = before.get(name);
      if (!f) await d.execute(`ALTER TABLE ${t} ADD COLUMN ${q(name)} ${columnType(n, mysql)}`);
      if (n.unique && (!f || !f.unique || n.type !== f.type)) await d.execute(`CREATE UNIQUE INDEX ${indexName(def.name, name)} ON ${t} (${q(name)})`);
    }
  }
  const json = JSON.stringify(clean);
  if (row) {
    const r = await d.execute('UPDATE $__cms_collection SET def = ?, rev = ?, updated_at = ?, updated_by = ? WHERE name = ? AND rev = ?', [json, rev + 1, now(), user, def.name, rev]);
    if (!changed(r)) throw new DataError(409, 'conflict', 'Someone else saved this collection. Load it again.');
  } else await d.insertObject('$__cms_collection', { name: def.name, def: json, rev: 1, updated_at: now(), updated_by: user });
  await setSetting('collections', (await version()) + 1);
  return rev + 1;
};

/** removes a collection and its table (with records only when force; not while another collection points to it) */
export const deleteCollection = async (name: string, force = false) => {
  const d = await db();
  const defs = await allCollections();
  if (!defs.has(name)) return false;
  const users = [...defs.values()].filter((c) => c.name !== name && c.fields.some((f) => f.type === 'ref' && f.ref === name)).map((c) => c.name);
  if (users.length) throw new DataError(409, 'referenced', `${users.join(', ')} point to it.`);
  const n = Number((await d.select<{ c: number }>(`SELECT COUNT(*) AS c FROM ${table(name)}`).catch(() => [{ c: 0 }]))[0]?.c ?? 0);
  if (n > 0 && !force) throw new DataError(409, 'has_data', `It has ${n} records.`);
  await d.execute(`DROP TABLE IF EXISTS ${table(name)}`);
  await d.execute('DELETE FROM $__cms_collection WHERE name = ?', [name]);
  await setSetting('collections', (await version()) + 1);
  return true;
};

// ---- who may do what

/** the rules that let them: the records (a filter; none: all) and the fields (none: all); null: not allowed */
export const grantOf = (def: CollectionDef, action: CollectionAction, who: Who): { filter?: Filter; fields?: Set<string> } | null => {
  if (who.editor) return {};
  const roles = ['public', ...(who.user ? ['login', ...(who.user.roles || [])] : [])];
  const rules = (def.access?.[action] || []).filter((r) => r.roles.some((x) => roles.includes(x)));
  if (!rules.length) return null;
  const filter = rules.some((r) => !r.filter) ? undefined : rules.length === 1 ? rules[0].filter : { _or: rules.map((r) => r.filter!) };
  const fields = rules.some((r) => !r.fields) ? undefined : new Set(rules.flatMap((r) => r.fields!));
  return { filter, fields };
};
const allow = (def: CollectionDef, action: CollectionAction, who: Who) => {
  const g = grantOf(def, action, who);
  if (!g) throw new DataError(who.user || who.editor ? 403 : 401, who.user ? 'forbidden' : 'sign_in', who.user ? 'Not allowed.' : 'Sign in first.');
  return g;
};

/** the fields of a collection that they may fill in (for the forms of a page) */
export const formCollection = async (def: CollectionDef, who: Who): Promise<FormCollection> => {
  const create = grantOf(def, 'create', who);
  const update = grantOf(def, 'update', who);
  const names = (g: ReturnType<typeof grantOf>) => (g ? def.fields.map((f) => f.name).filter((n) => !g.fields || g.fields.has(n)) : undefined);
  const c = names(create);
  const u = names(update);
  const fields = def.fields.filter((f) => c?.includes(f.name) || u?.includes(f.name));
  const refTitles: { [field: string]: string } = {};
  for (const f of fields) {
    const title = f.type === 'ref' && f.ref ? (await getCollection(f.ref))?.titleField : undefined;
    if (title) refTitles[f.name] = title;
  }
  return {
    name: def.name, label: def.label, titleField: def.titleField, fields, ...(c ? { create: c } : {}), ...(u ? { update: u } : {}),
    ...(Object.keys(refTitles).length ? { refTitles } : {}),
  };
};

// ---- the app's code around writes: before (may change the values, or refuse with a DataError) and after

export interface RecordEvent {
  collection: CollectionDef;
  action: 'create' | 'update' | 'delete';
  who: Who;
  /** the record (update, delete; after create: the new one) */
  id?: number;
  /** before create/update: the values to store, already checked (the hook may change them); after: the whole record */
  data: { [key: string]: unknown };
}
export interface RecordHook {
  before?: (e: RecordEvent) => void | Promise<void>;
  after?: (e: RecordEvent) => void | Promise<void>;
}
const hooks: { name: string; hook: RecordHook }[] = [];
/**
 * Code of the app around the records of a collection ('*': all of them), for every way they are written (forms,
 * the designer, the API): onRecord('order', { before: (e) => { e.data.total = … }, after: (e) => mail(…) }).
 * before may refuse: throw new DataError(400, 'invalid', 'Too late', { day: { error: 'type' } }). Returns: remove it.
 */
export const onRecord = (collection: string, hook: RecordHook) => {
  const entry = { name: collection, hook };
  hooks.push(entry);
  return () => void hooks.splice(hooks.indexOf(entry), 1);
};
const runHooks = async (when: 'before' | 'after', e: RecordEvent) => {
  for (const { name, hook } of hooks.filter((h) => h.name === e.collection.name || h.name === '*')) {
    const fn = hook[when];
    if (!fn) continue;
    if (when === 'before') await fn(e);
    else
      try {
        await fn(e);
      } catch (x: any) {
        // saved already: a failure afterwards is the app's to report, the write stands
        console.error(`cms ${name} after ${e.action}: ${x?.stack || x?.message || x}`);
      }
  }
};
const hasHooks = (def: CollectionDef, when: 'before' | 'after') => hooks.some((h) => (h.name === def.name || h.name === '*') && h.hook[when]);
/** a whole record, as it is stored (for the hooks) */
const wholeRecord = async (def: CollectionDef, id: number) => getRecord(def, id, { user: null, editor: true });
/** the rules let them write this record (asked before the hooks run: a refused write runs none) */
const mayWrite = async (d: Db, def: CollectionDef, where: { sql: string; params: unknown[] }) => {
  const rows = await d.select(`SELECT id FROM ${table(def.name)}${where.sql} LIMIT 1`, where.params);
  if (!rows.length) throw new DataError(404, 'no_record', 'No such record (or not yours).');
};

// ---- records

const decode = (f: CollectionField | undefined, v: unknown): unknown => {
  if (v === null || v === undefined || !f) return v ?? null;
  if (f.type === 'bool') return !!Number(v);
  if (f.type === 'int' || f.type === 'ref' || f.type === 'number') return Number(v);
  if (f.type === 'json' || f.type === 'i18n') {
    try {
      return JSON.parse(String(v));
    } catch {
      return null;
    }
  }
  return v;
};
const encode = (f: CollectionField, v: unknown): unknown => {
  if (v === null || v === undefined) return null;
  if (f.type === 'bool') return v ? 1 : 0;
  if (f.type === 'json' || f.type === 'i18n') return JSON.stringify(v);
  return v;
};
const rowOf = (def: CollectionDef, row: any, fields: string[]) => {
  const by = new Map(def.fields.map((f) => [f.name, f]));
  const out: { [key: string]: unknown } = {};
  for (const k of fields) out[k] = k === 'id' ? Number(row.id) : decode(by.get(k), row[k]);
  return out;
};

export interface ListQuery {
  filter?: Filter;
  sort?: string[];
  limit?: number;
  offset?: number;
  /** only these fields (and id) */
  fields?: string[];
  /** ref fields: { id, title } of the record instead of the id (when they may see it) */
  expand?: string[];
}

const readable = (def: CollectionDef, grant: { fields?: Set<string> }) =>
  [...SYSTEM_FIELDS, ...def.fields.map((f) => f.name)].filter((k) => k === 'id' || !grant.fields || grant.fields.has(k));

const whereOf = (d: Db, def: CollectionDef, grant: { filter?: Filter }, filter: Filter | undefined, readableFields: string[], who: Who) => {
  const all = new Set([...SYSTEM_FIELDS, ...def.fields.map((f) => f.name)]);
  const ctx = { quote: (s: string) => d.escapeId(s), user: who.user?.id ?? null };
  const parts: string[] = [];
  const params: unknown[] = [];
  try {
    if (grant.filter) {
      const g = compileFilter(grant.filter, all, ctx);
      parts.push(g.sql);
      params.push(...g.params);
    }
    // what they ask: only by fields they may read
    if (filter && isObject(filter) && Object.keys(filter).length) {
      const f = compileFilter(filter, new Set(readableFields), ctx);
      parts.push(f.sql);
      params.push(...f.params);
    }
  } catch (e: any) {
    throw new DataError(400, 'bad_filter', e?.message || String(e));
  }
  return { sql: parts.length ? ` WHERE ${parts.join(' AND ')}` : '', params };
};

const expandRefs = async (def: CollectionDef, items: { [key: string]: unknown }[], expand: string[] | undefined, who: Who, fields: string[]) => {
  if (!expand?.length || !items.length) return;
  const d = await db();
  for (const name of expand) {
    const f = def.fields.find((x) => x.name === name && x.type === 'ref');
    if (!f || !fields.includes(name)) continue;
    const target = await getCollection(f.ref!);
    if (!target) continue;
    const g = grantOf(target, 'get', who);
    if (!g) continue;
    const title = target.titleField && (target.titleField === 'id' || !g.fields || g.fields.has(target.titleField)) ? target.titleField : 'id';
    const ids = [...new Set(items.map((x) => x[name]).filter((x): x is number => typeof x === 'number'))].slice(0, 500);
    if (!ids.length) continue;
    const w = whereOf(d, target, g, { id: { _in: ids } }, ['id'], who);
    const rows = await d.select<any>(`SELECT id, ${d.escapeId(title)} AS t FROM ${table(target.name)}${w.sql}`, w.params);
    const by = new Map(rows.map((r) => [Number(r.id), decode(target.fields.find((x) => x.name === title), r.t)]));
    for (const it of items) if (typeof it[name] === 'number' && by.has(it[name] as number)) it[name] = { id: it[name], title: by.get(it[name] as number) };
  }
};

export const listRecords = async (def: CollectionDef, q: ListQuery, who: Who) => {
  const grant = allow(def, 'list', who);
  const d = await db();
  const can = readable(def, grant);
  const fields = q.fields?.length ? can.filter((k) => k === 'id' || q.fields!.includes(k)) : can;
  const where = whereOf(d, def, grant, q.filter, can, who);
  let order = '';
  try {
    order = compileSort(q.sort?.length ? q.sort : def.sort?.length ? def.sort : ['-id'], new Set(can), (s) => d.escapeId(s));
  } catch (e: any) {
    throw new DataError(400, 'bad_sort', e?.message || String(e));
  }
  const limit = Math.min(Math.max(Math.floor(Number(q.limit) || 20), 1), 200);
  const offset = Math.max(Math.floor(Number(q.offset) || 0), 0);
  const cols = fields.map((k) => d.escapeId(k)).join(', ');
  const rows = await d.select<any>(`SELECT ${cols} FROM ${table(def.name)}${where.sql} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`, where.params);
  const total = Number((await d.select<{ c: number }>(`SELECT COUNT(*) AS c FROM ${table(def.name)}${where.sql}`, where.params))[0]?.c ?? 0);
  const items = rows.map((r) => rowOf(def, r, fields));
  await expandRefs(def, items, q.expand, who, fields);
  return { items, total, limit, offset };
};

export const getRecord = async (def: CollectionDef, id: number, who: Who, expand?: string[]) => {
  const grant = allow(def, 'get', who);
  const d = await db();
  const fields = readable(def, grant);
  const where = whereOf(d, def, grant, { id }, fields, who);
  const rows = await d.select<any>(`SELECT ${fields.map((k) => d.escapeId(k)).join(', ')} FROM ${table(def.name)}${where.sql} LIMIT 1`, where.params);
  if (!rows.length) return null;
  const item = rowOf(def, rows[0], fields);
  await expandRefs(def, [item], expand, who, fields);
  return item;
};

/** values that are taken already (unique fields), and references to records that aren't there */
const conflicts = async (d: Db, def: CollectionDef, values: { [key: string]: unknown }, id?: number) => {
  const errors: RecordErrors = {};
  for (const f of def.fields) {
    const v = values[f.name];
    if (v === undefined || v === null) continue;
    if (f.unique) {
      const rows = await d.select(`SELECT id FROM ${table(def.name)} WHERE ${d.escapeId(f.name)} = ?${id ? ' AND id <> ?' : ''} LIMIT 1`, id ? [encode(f, v), id] : [encode(f, v)]);
      if (rows.length) errors[f.name] = { error: 'unique' };
    }
    if (f.type === 'ref' && f.ref) {
      const rows = await d.select(`SELECT id FROM ${table(f.ref)} WHERE id = ? LIMIT 1`, [v]).catch(() => []);
      if (!rows.length) errors[f.name] = { error: 'ref' } as ValueError;
    }
  }
  return errors;
};
const invalid = (errors: RecordErrors) => new DataError(400, 'invalid', 'Some values are not valid.', errors);

export const createRecord = async (def: CollectionDef, data: { [key: string]: unknown }, who: Who) => {
  const grant = allow(def, 'create', who);
  const d = await db();
  const r = checkRecord(def, data, 'create', grant.fields);
  if (!r.ok) throw invalid(r.errors);
  if (hasHooks(def, 'before')) await runHooks('before', { collection: def, action: 'create', who, data: r.values });
  const taken = await conflicts(d, def, r.values);
  if (Object.keys(taken).length) throw invalid(taken);
  const by = new Map(def.fields.map((f) => [f.name, f]));
  const row: { [key: string]: unknown } = { created_at: now(), updated_at: now(), created_by: who.user?.id ?? null, updated_by: who.user?.id ?? null };
  for (const k of Object.keys(r.values)) if (by.has(k)) row[k] = encode(by.get(k)!, r.values[k]);
  const keys = Object.keys(row);
  const result = await d.execute(`INSERT INTO ${table(def.name)} (${keys.map((k) => d.escapeId(k)).join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, keys.map((k) => row[k]));
  const id = Number(result?.[0]?.insertId ?? result?.insertId);
  if (hasHooks(def, 'after')) await runHooks('after', { collection: def, action: 'create', who, id, data: (await wholeRecord(def, id)) || { id } });
  // what they may see of it
  const get = grantOf(def, 'get', who);
  return get ? (await getRecord(def, id, who)) || { id } : { id };
};

export const updateRecord = async (def: CollectionDef, id: number, data: { [key: string]: unknown }, who: Who) => {
  const grant = allow(def, 'update', who);
  const d = await db();
  const r = checkRecord(def, data, 'update', grant.fields);
  if (!r.ok) throw invalid(r.errors);
  const where = whereOf(d, def, grant, { id }, ['id'], who);
  if (hasHooks(def, 'before')) {
    await mayWrite(d, def, where);
    await runHooks('before', { collection: def, action: 'update', who, id, data: r.values });
  }
  const taken = await conflicts(d, def, r.values, id);
  if (Object.keys(taken).length) throw invalid(taken);
  const by = new Map(def.fields.map((f) => [f.name, f]));
  const set: { [key: string]: unknown } = { updated_at: now(), updated_by: who.user?.id ?? null };
  for (const k of Object.keys(r.values)) if (by.has(k)) set[k] = encode(by.get(k)!, r.values[k]);
  const keys = Object.keys(set);
  const result = await d.execute(`UPDATE ${table(def.name)} SET ${keys.map((k) => `${d.escapeId(k)} = ?`).join(', ')}${where.sql}`, [...keys.map((k) => set[k]), ...where.params]);
  if (!changed(result)) throw new DataError(404, 'no_record', 'No such record (or not yours).');
  if (hasHooks(def, 'after')) await runHooks('after', { collection: def, action: 'update', who, id, data: (await wholeRecord(def, id)) || { id } });
  const get = grantOf(def, 'get', who);
  return get ? (await getRecord(def, id, who)) || { id } : { id };
};

export const deleteRecord = async (def: CollectionDef, id: number, who: Who) => {
  const grant = allow(def, 'delete', who);
  const d = await db();
  const where = whereOf(d, def, grant, { id }, ['id'], who);
  let before: { [key: string]: unknown } | null = null;
  if (hasHooks(def, 'before') || hasHooks(def, 'after')) {
    await mayWrite(d, def, where);
    before = await wholeRecord(def, id);
  }
  if (before && hasHooks(def, 'before')) await runHooks('before', { collection: def, action: 'delete', who, id, data: before });
  const result = await d.execute(`DELETE FROM ${table(def.name)}${where.sql}`, where.params);
  if (!changed(result)) throw new DataError(404, 'no_record', 'No such record (or not yours).');
  if (before && hasHooks(def, 'after')) await runHooks('after', { collection: def, action: 'delete', who, id, data: before });
  return true;
};

/** puts a deleted record back as it was, its id too (a flow that failed undoes its delete; no hooks run) */
export const restoreRecord = async (def: CollectionDef, record: { [key: string]: unknown }) => {
  const d = await db();
  const by = new Map(def.fields.map((f) => [f.name, f]));
  const row: { [key: string]: unknown } = {};
  for (const k of SYSTEM_FIELDS) if (record[k] !== undefined) row[k] = record[k];
  for (const [k, f] of by) if (record[k] !== undefined) row[k] = encode(f, record[k]);
  const keys = Object.keys(row);
  await d.execute(`INSERT INTO ${table(def.name)} (${keys.map((k) => d.escapeId(k)).join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, keys.map((k) => row[k]));
};

export { ACTIONS };
