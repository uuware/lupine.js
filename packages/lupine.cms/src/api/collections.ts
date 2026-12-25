// Collections on the server: their definitions (cms_collection), their tables ($__c_<name>, changed when a definition
// changes, never losing data), and the records, with the rules of who may do what (editors may do everything).

import { Db } from 'lupine.api';
import {
  ACTIONS, checkCollection, checkRecord, CollectionAction, CollectionDef, CollectionField, compileFilter, compileSort, instantFields, Filter, filterFields, SubQuery, FormCollection, RecordErrors,
  SYSTEM_FIELDS, ValueError, checkValue, LONG_FIELDS,
} from '../shared/collections';
import { signRecord, takePrivate } from './private-files';
import { isObject } from '../shared/model';
import { evaluate } from '../shared/expr';
import { forForms, ruleReads, runRules } from '../shared/checks';
import type { CmsUser } from './route';
import { changed, db, now } from './db';
import { recordLive, touchLater } from './live';
import { deleteSetting, getSetting, listPages, setSetting } from './store';

/** a refusal: an HTTP status, a code, a message (and the errors of fields) */
export class DataError extends Error {
  /** extra: more for the answer (a conflict: rev, at, by of the save in between) */
  constructor(public status: number, public code: string, message: string, public errors?: RecordErrors, public extra?: { [key: string]: unknown }) {
    super(message);
  }
}

/** who asks: the visitor's account (the app's), and whether they are an editor (they may do everything) */
export interface Who {
  user: CmsUser | null;
  editor?: boolean;
  /** the server writing for a member (a flow's owner): no limit of the collection */
  server?: boolean;
}

export const table = (name: string) => `$__c_${name}`;
export const indexName = (name: string, field: string) => `$__c_${name}__${field}`;
/** the databases collections work with */
export type DbKind = 'sqlite' | 'mysql' | 'postgres';
const kindOf = (d: Db): DbKind | '' =>
  d.type === 'sqlite' ? 'sqlite' : d.type === 'mysql' || d.type === 'mariadb' ? 'mysql' : d.type === 'postgres' ? 'postgres' : '';
export const need = (d: Db): DbKind => {
  const k = kindOf(d);
  if (!k) throw new DataError(500, 'db_type', 'Collections need sqlite, mysql or postgres.');
  return k;
};
/** true: mysql, false: sqlite (as before) */
const kindArg = (k: DbKind | boolean): DbKind => (k === true ? 'mysql' : k === false ? 'sqlite' : k);

/** how a field is stored: numbers whole, numbers, or text (JSON for i18n and json) */
export const storage = (f: CollectionField) => (['int', 'ref', 'bool'].includes(f.type) ? 'int' : f.type === 'number' ? 'real' : 'text');
export const columnType = (f: CollectionField, kind: DbKind | boolean): string => {
  const k = kindArg(kind);
  if (k === 'sqlite') return { int: 'INTEGER', real: 'REAL', text: 'TEXT' }[storage(f)];
  if (k === 'postgres') return { int: 'BIGINT', real: 'DOUBLE PRECISION', text: 'TEXT' }[storage(f)];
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
    case 'card':
    case 'swatch':
      return 'VARCHAR(90)';
    case 'image':
    case 'file':
      return 'VARCHAR(500)';
    case 'date':
      return 'VARCHAR(10)';
    case 'datetime':
      return 'VARCHAR(30)';
    default:
      return 'MEDIUMTEXT';
  }
};

// ---- indexes: unique ones (unique fields), and plain ones of references, created_by and fields with index

/** the name of the plain index of a field */
const plainIndex = (name: string, field: string) => `${indexName(name, field)}__i`;
/** the fields with a plain index: references, who made a record, index: true (unique ones have theirs) */
export const indexedFields = (def: CollectionDef) =>
  [...new Set(['created_by', ...def.fields.filter((f) => !f.unique && (f.type === 'ref' || (f.index && !LONG_FIELDS.includes(f.type)))).map((f) => f.name)])];
/** the indexes of a table (not the primary key): their names as the database has them */
export const indexesOf = async (d: Db, t: string, mysql: boolean): Promise<{ name: string; unique: boolean }[]> => {
  if (d.type === 'postgres') {
    const rows = await d.select<{ name: string; uniq: boolean }>(
      `SELECT i.relname AS name, x.indisunique AS uniq FROM pg_index x JOIN pg_class c ON c.oid = x.indrelid JOIN pg_class i ON i.oid = x.indexrelid
       WHERE c.relname = ? AND c.relnamespace = (SELECT oid FROM pg_namespace WHERE nspname = current_schema()) AND NOT x.indisprimary`,
      [d.replacePrefix(t).replace(/^"|"$/g, '')]
    );
    return rows.map((r) => ({ name: r.name, unique: !!r.uniq }));
  }
  if (mysql) {
    const rows = await d.select<{ Key_name: string; Non_unique: number }>(`SHOW INDEX FROM ${t}`);
    const seen = new Map<string, boolean>();
    for (const r of rows) if (r.Key_name !== 'PRIMARY') seen.set(r.Key_name, Number(r.Non_unique) === 0);
    return [...seen].map(([name, unique]) => ({ name, unique }));
  }
  const rows = await d.select<{ name: string; unique: number; origin: string }>(`PRAGMA index_list(${d.escapeId(d.replacePrefix(t))})`);
  return rows.filter((r) => r.origin !== 'pk').map((r) => ({ name: r.name, unique: Number(r.unique) === 1 }));
};
/** our plain indexes of a table, dropped (before its columns change: SQLite doesn't drop a column with an index) */
export const dropPlainIndexes = async (d: Db, def: CollectionDef, mysql: boolean, t = table(def.name)) => {
  const ours = d.replacePrefix(indexName(def.name, ''));
  for (const ix of await indexesOf(d, t, mysql)) if (!ix.unique && ix.name.startsWith(ours) && ix.name.endsWith('__i')) await d.execute(dropIndexSql(t, d.escapeId(ix.name), mysql));
};
/** the plain indexes of a table as the definition wants them: those missing made, ours not wanted dropped */
export const syncIndexes = async (d: Db, def: CollectionDef) => {
  const mysql = need(d) === 'mysql';
  const t = table(def.name);
  const columns = new Set((((await d.getTableInfo(t)) || []) as any[]).map((c) => String(c.name)));
  if (!columns.size) return;
  const ours = d.replacePrefix(indexName(def.name, ''));
  const want = new Map(indexedFields(def).filter((f) => columns.has(f)).map((f) => [d.replacePrefix(plainIndex(def.name, f)), f]));
  const have = await indexesOf(d, t, mysql);
  for (const ix of have) if (!ix.unique && ix.name.startsWith(ours) && ix.name.endsWith('__i') && !want.has(ix.name)) await d.execute(dropIndexSql(t, d.escapeId(ix.name), mysql));
  const names = new Set(have.map((x) => x.name));
  for (const [name, f] of want) {
    if (names.has(name)) continue;
    const field = def.fields.find((x) => x.name === f);
    // MySQL: an index of a long VARCHAR takes its first 191 characters
    const m = mysql && field ? /^VARCHAR\((\d+)\)$/.exec(columnType(field, true)) : null;
    const long = !!m && Number(m[1]) > 191;
    await d.execute(`CREATE INDEX ${d.escapeId(name)} ON ${t} (${d.escapeId(f)}${long ? '(191)' : ''})`);
  }
};
/** the indexes of every collection checked once a process (tables made before indexes, or by another version) */
const indexed = new WeakMap<object, Map<string, string>>();
const ensureIndexes = async (d: Db, defs: Map<string, CollectionDef>) => {
  let done = indexed.get(d);
  if (!done) indexed.set(d, (done = new Map()));
  for (const def of defs.values()) {
    const key = JSON.stringify(indexedFields(def));
    if (done.get(def.name) === key) continue;
    done.set(def.name, key);
    await syncIndexes(d, def).catch((e) => console.error(`cms indexes of ${def.name}: ${e?.message || e}`));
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
  await ensureIndexes(d, defs);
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

/** how many records have a value in a column */
export const filledCount = async (d: Db, name: string, column: string, tableName = table(name)) =>
  Number((await d.select<{ c: number }>(`SELECT COUNT(*) AS c FROM ${tableName} WHERE ${d.escapeId(column)} IS NOT NULL`))[0]?.c ?? 0);
const filled = async (d: Db, name: string, field: string) => (await filledCount(d, name, field)) > 0;

/** the SQL that creates the table of a collection (without its unique indexes) */
export const createTableSql = (def: CollectionDef, kind: DbKind | boolean, d: Db, tableName = table(def.name)) => {
  const k = kindArg(kind);
  const cols = def.fields.map((f) => `${d.escapeId(f.name)} ${columnType(f, k)}`);
  if (k === 'postgres')
    return `CREATE TABLE ${tableName} (id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, created_at VARCHAR(30) NOT NULL, updated_at VARCHAR(30) NOT NULL, created_by VARCHAR(80), updated_by VARCHAR(80)${cols.map((c) => ', ' + c).join('')})`;
  return k === 'mysql'
    ? `CREATE TABLE ${tableName} (id BIGINT NOT NULL AUTO_INCREMENT, created_at VARCHAR(30) NOT NULL, updated_at VARCHAR(30) NOT NULL, created_by VARCHAR(80), updated_by VARCHAR(80)${cols.map((c) => ', ' + c).join('')}, PRIMARY KEY (id)) DEFAULT CHARSET=utf8mb4`
    : `CREATE TABLE ${tableName} (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by TEXT, updated_by TEXT${cols.map((c) => ', ' + c).join('')})`;
};
/** renames a column (MySQL 5.7 has no RENAME COLUMN: CHANGE with its type) */
export const renameColumnSql = (d: Db, tableName: string, from: string, to: string, f: CollectionField, mysql: boolean) =>
  mysql
    ? `ALTER TABLE ${tableName} CHANGE COLUMN ${d.escapeId(from)} ${d.escapeId(to)} ${columnType(f, true)}`
    : `ALTER TABLE ${tableName} RENAME COLUMN ${d.escapeId(from)} TO ${d.escapeId(to)}`;
export const dropIndexSql = (tableName: string, index: string, mysql: boolean) => (mysql ? `DROP INDEX ${index} ON ${tableName}` : `DROP INDEX IF EXISTS ${index}`);

export interface SaveOptions {
  /** fields renamed: { new name: old name } (the column is renamed, its values stay) */
  renames?: { [to: string]: string };
  /** the definition is saved even where the table can't follow (values in a field that goes, values that don't fit):
   * those columns are left as they are (Table: the differences, a rebuild) */
  keep?: boolean;
  /** a draft of it (definitions saved, not yet applied to the table) stays: Save of the designer */
  keepDraft?: boolean;
}

/** the setting with a draft of a collection (collection-drafts.ts) */
export const draftKey = (name: string) => `collection-draft:${name}`;

/**
 * Saves a definition: a new collection gets its table; a changed one its columns (added; removed or changed in type
 * only while nobody filled them, or when the values fit the new type; unique only without repeated values).
 * rev: the revision it was loaded at (0: new). The new revision, or a DataError.
 */
export const saveCollection = async (def: CollectionDef, rev: number, user: string, opts: SaveOptions = {}): Promise<number> => {
  const d = await db();
  const kind = need(d);
  const mysql = kind === 'mysql';
  const defs = await allCollections();
  const problems = checkCollection(def, [...defs.keys()]);
  if (problems.length) throw new DataError(400, problems[0].code, problems[0].message);
  const clean: CollectionDef = JSON.parse(JSON.stringify({ ...def }));
  const old = defs.get(def.name);
  const row = await d.selectOneRow<{ rev: number; updated_at: string; updated_by: string }>('$__cms_collection', ['rev', 'updated_at', 'updated_by'], { name: def.name });
  // saved by someone after it was loaded here (or made by someone meanwhile): when and by whom (saved again with
  // that rev: overwritten)
  if ((row?.rev ?? 0) !== rev)
    throw new DataError(409, 'conflict', 'Someone else saved this collection after you opened it.', undefined, row ? { rev: row.rev, at: row.updated_at, by: row.updated_by } : { rev: 0 });
  const q = (s: string) => d.escapeId(s);
  const t = table(def.name);
  if (!old) {
    await d.execute(createTableSql(clean, kind, d));
    for (const f of clean.fields) if (f.unique) await d.execute(`CREATE UNIQUE INDEX ${indexName(def.name, f.name)} ON ${t} (${q(f.name)})`);
  } else {
    // made again after the changes (a column with an index can't be dropped or changed in SQLite)
    await dropPlainIndexes(d, old, mysql);
    // renamed fields: { new: old }, each old a field that was there, each new one of the definition (and not another old one)
    const renames: { [to: string]: string } = {};
    for (const [to, from] of Object.entries(opts.renames || {})) {
      if (to === from) continue;
      if (!old.fields.some((f) => f.name === from) || !clean.fields.some((f) => f.name === to) || old.fields.some((f) => f.name === to))
        throw new DataError(400, 'bad_rename', `${from} can't be renamed to ${to}.`);
      if (Object.values(renames).includes(from)) throw new DataError(400, 'bad_rename', `${from} is renamed twice.`);
      renames[to] = from;
    }
    const fromOf = (name: string) => renames[name] ?? name;
    const before = new Map(old.fields.map((f) => [Object.keys(renames).find((k) => renames[k] === f.name) ?? f.name, f]));
    const after = new Map(clean.fields.map((f) => [f.name, f]));
    /** what the table can't follow (keep: left as it is) */
    const skip = new Set<string>();
    const refuse = (name: string, e: DataError) => {
      if (!opts.keep) throw e;
      skip.add(name);
    };
    // first everything that may refuse (by the names in the table now), then the changes
    for (const [name, f] of before) {
      const n = after.get(name);
      const col = fromOf(name);
      if (!n && (await filled(d, def.name, col))) refuse(name, new DataError(409, 'has_data', `The field ${name} has values: empty it first (or keep it).`));
      // another type, length, range or choices: the values that are there must fit
      const limits = (x: CollectionField) => JSON.stringify([x.type, x.max, x.min, x.options?.map((o) => o.value)]);
      if (n && limits(n) !== limits(f) && (await filled(d, def.name, col))) {
        const values = await d.select<{ v: unknown }>(`SELECT ${q(col)} AS v FROM ${t} WHERE ${q(col)} IS NOT NULL`);
        const bad = storage(n) !== storage(f) || values.some((x) => 'error' in checkValue(n, decode(f, x.v)));
        if (bad) refuse(name, new DataError(409, 'has_data', `The values of ${name} don't fit (${n.type}).`));
      }
      if (n?.unique && !f.unique && !skip.has(name)) {
        const twice = await d.select(`SELECT ${q(col)} FROM ${t} WHERE ${q(col)} IS NOT NULL GROUP BY ${q(col)} HAVING COUNT(*) > 1 LIMIT 1`);
        if (twice.length) refuse(name, new DataError(409, 'not_unique', `${name} has values that are there more than once.`));
      }
    }
    // renamed: the column (and its unique index) takes the new name
    for (const [to, from] of Object.entries(renames)) {
      const f = old.fields.find((x) => x.name === from)!;
      if (f.unique) await d.execute(dropIndexSql(t, indexName(def.name, from), mysql));
      await d.execute(renameColumnSql(d, t, from, to, f, mysql));
      if (f.unique) await d.execute(`CREATE UNIQUE INDEX ${indexName(def.name, to)} ON ${t} (${q(to)})`);
    }
    for (const [name, f] of before) {
      if (skip.has(name)) continue;
      const n = after.get(name);
      if (f.unique && (!n || !n.unique || n.type !== f.type)) await d.execute(dropIndexSql(t, indexName(def.name, name), mysql));
      if (!n) await d.execute(`ALTER TABLE ${t} DROP COLUMN ${q(name)}`);
      else if (n.type !== f.type || (mysql && columnType(n, true) !== columnType(f, true))) {
        if (await filled(d, def.name, name)) {
          if (mysql) await d.execute(`ALTER TABLE ${t} MODIFY COLUMN ${q(name)} ${columnType(n, true)}`);
        } else {
          await d.execute(`ALTER TABLE ${t} DROP COLUMN ${q(name)}`);
          await d.execute(`ALTER TABLE ${t} ADD COLUMN ${q(name)} ${columnType(n, kind)}`);
        }
      }
    }
    // a column the table has already (a column that only the table had, made a field again): kept with its values
    const existing = new Set((((await d.getTableInfo(t)) || []) as any[]).map((c) => String(c.name)));
    for (const [name, n] of after) {
      if (skip.has(name)) continue;
      const f = before.get(name);
      if (!f && !existing.has(name)) await d.execute(`ALTER TABLE ${t} ADD COLUMN ${q(name)} ${columnType(n, kind)}`);
      if (n.unique && (!f || !f.unique || n.type !== f.type)) await d.execute(`CREATE UNIQUE INDEX ${indexName(def.name, name)} ON ${t} (${q(name)})`);
    }
  }
  await syncIndexes(d, clean);
  const json = JSON.stringify(clean);
  if (row) {
    const r = await d.execute('UPDATE $__cms_collection SET def = ?, rev = ?, updated_at = ?, updated_by = ? WHERE name = ? AND rev = ?', [json, rev + 1, now(), user, def.name, rev]);
    if (!changed(r)) {
      const now2 = await d.selectOneRow<{ rev: number; updated_at: string; updated_by: string }>('$__cms_collection', ['rev', 'updated_at', 'updated_by'], { name: def.name });
      throw new DataError(409, 'conflict', 'Someone else saved this collection after you opened it.', undefined, now2 ? { rev: now2.rev, at: now2.updated_at, by: now2.updated_by } : undefined);
    }
  } else await d.insertObject('$__cms_collection', { name: def.name, def: json, rev: 1, updated_at: now(), updated_by: user });
  if (!opts.keepDraft) await deleteSetting(draftKey(def.name));
  await setSetting('collections', (await version()) + 1);
  if (clean.fields.some((f) => f.rollup)) await recomputeRollups(clean);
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
  await d.execute('DELETE FROM $__cms_history WHERE collection = ?', [name]);
  // its backups (Table › rebuild) go too: a collection made again with this name doesn't get them
  const bak = d.replacePrefix(`${table(name)}__bak_`);
  for (const t of await d.getAllTableNames()) if (t.startsWith(bak) && /^\d{8}_\d{6}$/.test(t.slice(bak.length))) await d.execute(`DROP TABLE IF EXISTS ${d.escapeId(t)}`);
  await d.execute('DELETE FROM $__cms_collection WHERE name = ?', [name]);
  await deleteSetting(draftKey(name));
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
  const cards = fields.some((f) => f.type === 'card')
    ? (await listPages()).filter((p) => p.kind === 'card' && !p.id.includes(':')).map((p) => ({ value: p.id, label: p.title || p.id }))
    : undefined;
  const writable = new Set(fields.map((f) => f.name));
  const rules = (def.rules || []).filter((r) => forForms(r) && [...ruleReads(r).input].every((n) => writable.has(n)));
  return {
    name: def.name, label: def.label, titleField: def.titleField, fields, ...(rules.length ? { rules } : {}), ...(c ? { create: c } : {}), ...(u ? { update: u } : {}),
    ...(Object.keys(refTitles).length ? { refTitles } : {}),
    ...(cards ? { cards } : {}),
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
  /** update, delete: the whole record as it was before */
  old?: { [key: string]: unknown } | null;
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
const wholeRecord = async (def: CollectionDef, id: number) => getRecord(def, id, { user: null, editor: true }, undefined, true);
/** the rules let them write this record (asked before the hooks run: a refused write runs none) */
const mayWrite = async (d: Db, def: CollectionDef, where: { sql: string; params: unknown[] }) => {
  const rows = await d.select(`SELECT id FROM ${table(def.name)}${where.sql} LIMIT 1`, where.params);
  if (!rows.length) throw new DataError(404, 'no_record', 'No such record (or not yours).');
};

// ---- rollups: fields worked out from the records of another collection that point to a record

/** the rollup fields of every collection that are worked out from records of child */
const rollupsFrom = async (child: string) => {
  const out: { parent: CollectionDef; field: CollectionField }[] = [];
  for (const p of (await allCollections()).values()) for (const f of p.fields) if (f.rollup?.from === child) out.push({ parent: p, field: f });
  return out;
};

/**
 * SELECT of a rollup of the record ? of its parent (the child's records that point to it, of its filter). The child's
 * table is rc, so that a collection may count its own records (the answers of a question: post → post); MySQL can't
 * read the table it updates, so there (derived) it reads a copy
 */
const rollupSelect = async (d: Db, f: CollectionField, parentId: string, derived = false) => {
  const r = f.rollup!;
  const child = await getCollection(r.from);
  if (!child) return null;
  const names = new Set([...SYSTEM_FIELDS, ...child.fields.map((x) => x.name)]);
  if (!names.has(r.ref) || (r.field && !names.has(r.field)) || (r.by && !names.has(r.by))) return null;
  const parts = [`rc.${d.escapeId(r.ref)} = ${parentId}`];
  const from = `${derived ? `(SELECT * FROM ${table(child.name)})` : table(child.name)} AS rc`;
  const params: unknown[] = [];
  if (r.filter && isObject(r.filter) && Object.keys(r.filter).length) {
    const c = compileFilter(r.filter, names, { quote: (s) => d.escapeId(s), user: null });
    parts.push(c.sql);
    params.push(...c.params);
  }
  if (r.op === 'first' || r.op === 'last') {
    const by = d.escapeId(r.by || 'id');
    return { sql: `SELECT ${d.escapeId(r.field!)} AS v FROM ${from} WHERE ${parts.join(' AND ')} ORDER BY ${by} ${r.op === 'last' ? 'DESC' : 'ASC'}, id ${r.op === 'last' ? 'DESC' : 'ASC'} LIMIT 1`, params };
  }
  const what = r.op === 'count' ? 'COUNT(*)' : `${r.op.toUpperCase()}(${d.escapeId(r.field!)})`;
  return { sql: `SELECT ${what} AS v FROM ${from} WHERE ${parts.join(' AND ')}`, params };
};

const parentIds = (field: string, ...records: ({ [key: string]: unknown } | null | undefined)[]) => {
  const ids = new Set<number>();
  for (const r of records) {
    const v = r?.[field];
    const id = typeof v === 'number' ? v : isObject(v) ? Number((v as any).id) : Number(v);
    if (Number.isInteger(id) && id > 0) ids.add(id);
  }
  return [...ids];
};

/** after a record of def was written: the rollups of the records it pointed to and points to now */
export const rollupsAfter = async (def: CollectionDef, old: { [key: string]: unknown } | null | undefined, now: { [key: string]: unknown } | null | undefined) => {
  const list = await rollupsFrom(def.name);
  if (!list.length) return;
  const d = await db();
  for (const { parent, field } of list) {
    for (const id of parentIds(field.rollup!.ref, old, now)) {
      const q = await rollupSelect(d, field, '?');
      if (!q) continue;
      try {
        const v = (await d.select<{ v: unknown }>(q.sql, [id, ...q.params]))[0]?.v;
        const op = field.rollup!.op;
        const value = v === null || v === undefined ? (op === 'count' || op === 'sum' ? 0 : null) : op === 'first' || op === 'last' ? v : Number(v);
        await d.execute(`UPDATE ${table(parent.name)} SET ${d.escapeId(field.name)} = ? WHERE id = ?`, [field.type === 'int' && typeof value === 'number' ? Math.round(value) : value, id]);
      } catch (e: any) {
        console.error(`cms rollup ${parent.name}.${field.name}: ${e?.message || e}`);
      }
    }
  }
};

/** every record of def again (its rollup fields: after they were added or changed) */
export const recomputeRollups = async (def: CollectionDef) => {
  const d = await db();
  for (const f of def.fields) {
    if (!f.rollup) continue;
    const q = await rollupSelect(d, f, `${table(def.name)}.id`, f.rollup.from === def.name && kindOf(d) === 'mysql');
    if (!q) continue;
    const zero = f.rollup.op === 'count' || f.rollup.op === 'sum';
    await d.execute(`UPDATE ${table(def.name)} SET ${d.escapeId(f.name)} = ${zero ? 'COALESCE(' : '('}(${q.sql})${zero ? ', 0)' : ')'}`, q.params);
  }
};

// ---- records

export const decode = (f: CollectionField | undefined, v: unknown): unknown => {
  if (v === null || v === undefined || !f) return v ?? null;
  if (f.type === 'bool') return !!Number(v);
  if (f.type === 'int' || f.type === 'ref' || f.type === 'number') return Number(v);
  if (f.type === 'json' || f.type === 'i18n' || f.type === 'tags' || f.type === 'lines') {
    try {
      return JSON.parse(String(v));
    } catch {
      return null;
    }
  }
  return v;
};
export const encode = (f: CollectionField, v: unknown): unknown => {
  if (v === null || v === undefined) return null;
  if (f.type === 'bool') return v ? 1 : 0;
  if (f.type === 'json' || f.type === 'i18n' || f.type === 'tags' || f.type === 'lines') return JSON.stringify(v);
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
  /** (the server itself, never from a request) up to 2000 at once */
  many?: boolean;
  /** (the server itself) those after this id, without a count of all: with sort ['id'] a long list in parts */
  after?: number;
}

const readable = (def: CollectionDef, grant: { fields?: Set<string> }) =>
  [...SYSTEM_FIELDS, ...def.fields.map((f) => f.name)].filter((k) => k === 'id' || !grant.fields || grant.fields.has(k));

/**
 * fields with rules of their own (read) that they may not read on every record: null, on none; a filter, on those
 * records. They may not filter, sort or group by them.
 */
const limitedFields = (def: CollectionDef, who: Who): Map<string, Filter | null> => {
  const out = new Map<string, Filter | null>();
  if (who.editor) return out;
  const roles = ['public', ...(who.user ? ['login', ...(who.user.roles || [])] : [])];
  for (const f of def.fields) {
    if (!f.read) continue;
    const rules = f.read.filter((r) => r.roles.some((x) => roles.includes(x)));
    if (rules.some((r) => !r.filter)) continue;
    out.set(f.name, rules.length ? ((rules.length === 1 ? rules[0].filter : { _or: rules.map((r) => r.filter) }) as Filter) : null);
  }
  return out;
};

/** the values of such fields only on the records that their rules let them read (the others: null) */
const hideLimited = async (d: Db, def: CollectionDef, items: { [key: string]: unknown }[], fields: string[], limited: Map<string, Filter | null>, who: Who) => {
  const ids = items.map((x) => x.id).filter((x): x is number => typeof x === 'number');
  for (const [name, filter] of limited) {
    if (!filter || !fields.includes(name) || !ids.length) continue;
    const w = whereOf(d, def, { filter }, { id: { _in: ids } }, ['id'], who);
    const ok = new Set((await d.select<{ id: number }>(`SELECT id FROM ${table(def.name)}${w.sql}`, w.params)).map((r) => Number(r.id)));
    for (const it of items) if (!ok.has(it.id as number)) it[name] = null;
  }
};

/** the values of a field of other records (a rule's { team: { _in: { from, field, filter } } }): only in the rules of
 * collections (what the site set), never in what visitors ask */
const subQuery = (d: Db, who: Who) => {
  const sub = (q: SubQuery, depth: number): { sql: string; params: unknown[] } => {
    const other = cache?.defs.get(q.from);
    if (!other) throw new Error(`There is no collection ${q.from}.`);
    const fields = new Set([...SYSTEM_FIELDS, ...other.fields.map((f) => f.name)]);
    if (!fields.has(q.field)) throw new Error(`There is no field ${q.field} in ${q.from}.`);
    if (depth > 4) throw new Error('The filter is nested too deeply.');
    const w = q.filter && Object.keys(q.filter).length ? compileFilter(q.filter, fields, { quote: (s) => d.escapeId(s), user: who.user?.id ?? null, sub: (x) => sub(x, depth + 1) }) : null;
    return { sql: `SELECT ${d.escapeId(q.field)} FROM ${table(q.from)}${w ? ` WHERE ${w.sql}` : ''}`, params: w ? w.params : [] };
  };
  return sub;
};

const whereOf = (d: Db, def: CollectionDef, grant: { filter?: Filter }, filter: Filter | undefined, readableFields: string[], who: Who) => {
  const all = new Set([...SYSTEM_FIELDS, ...def.fields.map((f) => f.name)]);
  const ctx = { quote: (s: string) => d.escapeId(s), user: who.user?.id ?? null, instants: instantFields(def.fields) };
  const parts: string[] = [];
  const params: unknown[] = [];
  try {
    if (grant.filter) {
      const g = compileFilter(grant.filter, all, { ...ctx, sub: subQuery(d, who) });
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
    const title = target.titleField && (target.titleField === 'id' || !g.fields || g.fields.has(target.titleField)) && !limitedFields(target, who).has(target.titleField) ? target.titleField : 'id';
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
  const limited = limitedFields(def, who);
  // what they may filter and sort by; what they may read (some fields only of some records)
  const can = readable(def, grant).filter((k) => !limited.has(k));
  const seen = readable(def, grant).filter((k) => limited.get(k) !== null);
  const fields = q.fields?.length ? seen.filter((k) => k === 'id' || q.fields!.includes(k)) : seen;
  const where = whereOf(d, def, grant, q.filter, can, who);
  let order = '';
  try {
    order = compileSort(q.sort?.length ? q.sort : def.sort?.length ? def.sort : ['-id'], new Set(can), (s) => d.escapeId(s));
  } catch (e: any) {
    throw new DataError(400, 'bad_sort', e?.message || String(e));
  }
  const limit = Math.min(Math.max(Math.floor(Number(q.limit) || 20), 1), q.many ? 2000 : 200);
  const offset = Math.max(Math.floor(Number(q.offset) || 0), 0);
  const cols = fields.map((k) => d.escapeId(k)).join(', ');
  const inParts = q.after !== undefined;
  if (inParts) {
    where.sql += `${where.sql ? ' AND' : ' WHERE'} id > ?`;
    where.params.push(q.after);
  }
  const rows = await d.select<any>(`SELECT ${cols} FROM ${table(def.name)}${where.sql} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`, where.params);
  const total = inParts ? rows.length : Number((await d.select<{ c: number }>(`SELECT COUNT(*) AS c FROM ${table(def.name)}${where.sql}`, where.params))[0]?.c ?? 0);
  const items = rows.map((r) => rowOf(def, r, fields));
  for (const it of items) signRecord(def, it);
  await hideLimited(d, def, items, fields, limited, who);
  await expandRefs(def, items, q.expand, who, fields);
  return { items, total, limit, offset };
};

export interface AggregateQuery {
  filter?: Filter;
  /** the fields to group by; a time by its day, week, month, year or hour: 'created_at:day' (the server's time zone) */
  group?: string[];
  /** what to work out: { orders: 'count', sales: 'sum:total', mean: 'avg:total', people: 'distinct:created_by' } */
  measures?: { [name: string]: string };
  /** by a group or a measure: ['-sales'] */
  sort?: string[];
  /** groups at most (default 100, at most 1000) */
  limit?: number;
  /** ref fields grouped by: { id, title } */
  expand?: string[];
  /** minutes east of UTC for the times (default: the server's) */
  tz?: number;
}
const BUCKETS: { [b: string]: [number, string, string, string] } = {
  // [length of the ISO text, sqlite format, mysql format, postgres format]
  hour: [13, '%Y-%m-%dT%H', '%Y-%m-%dT%H', 'YYYY-MM-DD"T"HH24'],
  day: [10, '%Y-%m-%d', '%Y-%m-%d', 'YYYY-MM-DD'],
  week: [0, '%Y-W%W', '%x-W%v', 'IYYY-"W"IW'],
  month: [7, '%Y-%m', '%Y-%m', 'YYYY-MM'],
  year: [4, '%Y', '%Y', 'YYYY'],
};
const MEASURES: { [op: string]: string } = { count: 'COUNT', sum: 'SUM', avg: 'AVG', min: 'MIN', max: 'MAX', distinct: 'COUNT' };

/**
 * Counts, sums, averages … of the records they may list, by groups: one row without group, else a row a group
 * ({ status: 'new', orders: 3, sales: 42.5 }), sorted, at most limit.
 */
export const aggregateRecords = async (def: CollectionDef, q: AggregateQuery, who: Who) => {
  const grant = allow(def, 'list', who);
  const d = await db();
  const kind = need(d);
  const mysql = kind === 'mysql';
  const pg = kind === 'postgres';
  const limited = limitedFields(def, who);
  const can = readable(def, grant).filter((k) => !limited.has(k));
  const canSet = new Set(can);
  const byName = new Map(def.fields.map((f) => [f.name, f]));
  const where = whereOf(d, def, grant, q.filter, can, who);
  const tz = Number.isFinite(Number(q.tz)) && q.tz !== undefined ? Math.round(Number(q.tz)) : -new Date().getTimezoneOffset();
  const groups: { key: string; sql: string; field: string }[] = [];
  // 'tags:each': a group for each tag of a list (how many records have it); the records are a table of their own then
  const groupsAsked = (q.group || []).slice(0, 4).map(String);
  const each = groupsAsked.filter((g) => g.split(':')[1] === 'each');
  if (each.length > 1) throw new DataError(400, 'bad_group', 'One list at most (tags:each).');
  const pre = each.length ? 't.' : '';
  let from = table(def.name);
  for (const g of groupsAsked) {
    const [field, bucket] = String(g).split(':');
    if (!canSet.has(field)) throw new DataError(400, 'bad_group', `There is no field ${field} to group by.`);
    const col = pre + d.escapeId(field);
    let sql = col;
    if (bucket === 'each') {
      const f = byName.get(field);
      if (f?.type !== 'tags' && f?.type !== 'json') throw new DataError(400, 'bad_group', `${field} is not a list (tags).`);
      sql = mysql || pg ? 'je.v' : 'je.value';
      groups.push({ key: field, sql, field });
      continue;
    }
    if (bucket) {
      const b = Object.hasOwn(BUCKETS, bucket) ? BUCKETS[bucket] : undefined;
      const f = byName.get(field);
      const time = field === 'created_at' || field === 'updated_at' || f?.type === 'datetime';
      if (!b || !(time || f?.type === 'date')) throw new DataError(400, 'bad_group', `${field} can't be grouped by ${bucket}.`);
      if (!time && b[0]) sql = `substr(${col}, 1, ${b[0]})`;
      else if (mysql) {
        const t = time ? `DATE_ADD(STR_TO_DATE(LEFT(${col}, 19), '%Y-%m-%dT%H:%i:%s'), INTERVAL ${tz} MINUTE)` : `STR_TO_DATE(${col}, '%Y-%m-%d')`;
        sql = `DATE_FORMAT(${t}, '${b[2]}')`;
      } else if (pg) {
        const t = time ? `(CAST(LEFT(${col}, 19) AS TIMESTAMP) + INTERVAL '${tz} minutes')` : `TO_DATE(${col}, 'YYYY-MM-DD')`;
        sql = `TO_CHAR(${t}, '${b[3]}')`;
      } else sql = `strftime('${b[1]}', ${col}${time ? `, '${tz >= 0 ? '+' : ''}${tz} minutes'` : ''})`;
    }
    groups.push({ key: field, sql, field });
  }
  const measures: { key: string; sql: string }[] = [];
  const asked = q.measures && Object.keys(q.measures).length ? q.measures : { count: 'count' };
  for (const [key, m] of Object.entries(asked).slice(0, 12)) {
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key) || groups.some((g) => g.key === key)) throw new DataError(400, 'bad_measure', `${key}: a name of letters, digits and _.`);
    const [op, field] = String(m).split(':');
    const fn = Object.hasOwn(MEASURES, op) ? MEASURES[op] : '';
    if (!fn) throw new DataError(400, 'bad_measure', `${key}: count, sum, avg, min, max or distinct.`);
    if (op === 'count' && !field) {
      measures.push({ key, sql: 'COUNT(*)' });
      continue;
    }
    if (!field || !canSet.has(field)) throw new DataError(400, 'bad_measure', `${key}: there is no field ${field || ''}.`);
    measures.push({ key, sql: `${fn}(${op === 'distinct' ? 'DISTINCT ' : ''}${pre}${d.escapeId(field)})` });
  }
  if (each.length) {
    const col = `t.${d.escapeId(each[0].split(':')[0])}`;
    const inner = `(SELECT * FROM ${table(def.name)}${where.sql}) AS t`;
    // postgres: the text as JSON when it is a list (else no rows, as json_each of a value)
    const list = `CASE WHEN ${col} LIKE '[%' THEN CAST(${col} AS JSONB) ELSE CAST('[]' AS JSONB) END`;
    // mysql: a text column of a subquery is no argument of JSON_TABLE, what JSON_EXTRACT gives is (MariaDB takes both)
    const json = `JSON_EXTRACT(CASE WHEN ${col} LIKE '[%' THEN ${col} ELSE '[]' END, '$')`;
    from = mysql
      ? `${inner} JOIN JSON_TABLE(${json}, '$[*]' COLUMNS(v VARCHAR(200) PATH '$')) AS je`
      : pg
        ? `${inner} CROSS JOIN LATERAL JSONB_ARRAY_ELEMENTS_TEXT(${list}) AS je(v)`
        : `${inner}, json_each(${col}) AS je`;
  }
  const names = new Set([...groups.map((g) => g.key), ...measures.map((m) => m.key)]);
  const sort = (q.sort || []).filter((x) => typeof x === 'string' && x);
  for (const x of sort) if (!names.has(x.replace(/^-/, ''))) throw new DataError(400, 'bad_sort', `There is no ${x.replace(/^-/, '')} to sort by.`);
  const limit = Math.min(Math.max(Math.floor(Number(q.limit) || 100), 1), 1000);
  const select = [...groups.map((g) => `${g.sql} AS ${d.escapeId('g_' + g.key)}`), ...measures.map((m) => `${m.sql} AS ${d.escapeId('m_' + m.key)}`)].join(', ');
  const groupBy = groups.length ? ` GROUP BY ${groups.map((g) => g.sql).join(', ')}` : '';
  const orderOf = (x: string) => {
    const k = x.replace(/^-/, '');
    return `${d.escapeId((groups.some((g) => g.key === k) ? 'g_' : 'm_') + k)} ${x.startsWith('-') ? 'DESC' : 'ASC'}`;
  };
  const order = groups.length ? ` ORDER BY ${(sort.length ? sort : groups.map((g) => g.key)).map(orderOf).join(', ')} LIMIT ${limit}` : '';
  const rows = await d.select<any>(`SELECT ${select} FROM ${each.length ? from : table(def.name) + where.sql}${groupBy}${order}`, where.params);
  const items = rows.map((r) => {
    const out: { [key: string]: unknown } = {};
    for (const g of groups) {
      const raw = r['g_' + g.key];
      const f = byName.get(g.field);
      out[g.key] = g.sql === pre + d.escapeId(g.field) ? decode(f, raw) : raw ?? null;
    }
    for (const m of measures) {
      const v = r['m_' + m.key];
      out[m.key] = v === null || v === undefined ? (m.sql.startsWith('COUNT') || m.sql.startsWith('SUM') ? 0 : null) : Number(v);
    }
    return out;
  });
  if (!groups.length) return items[0] || Object.fromEntries(measures.map((m) => [m.key, m.sql.startsWith('COUNT') || m.sql.startsWith('SUM') ? 0 : null]));
  await expandRefs(def, items, q.expand, who, groups.map((g) => g.key));
  return items;
};

/** asStored: the addresses of private files as they are kept (the server itself) */
export const getRecord = async (def: CollectionDef, id: number, who: Who, expand?: string[], asStored = false) => {
  const grant = allow(def, 'get', who);
  const d = await db();
  const limited = limitedFields(def, who);
  const fields = readable(def, grant).filter((k) => limited.get(k) !== null);
  const where = whereOf(d, def, grant, { id }, ['id'], who);
  const rows = await d.select<any>(`SELECT ${fields.map((k) => d.escapeId(k)).join(', ')} FROM ${table(def.name)}${where.sql} LIMIT 1`, where.params);
  if (!rows.length) return null;
  const item = rowOf(def, rows[0], fields);
  if (!asStored) signRecord(def, item);
  await hideLimited(d, def, [item], fields, limited, who);
  await expandRefs(def, [item], expand, who, fields);
  return item;
};

/**
 * values that are taken already (unique fields, fields unique together: whole is the record as it will be, with its
 * created_by), and references to records that aren't there
 */
const conflicts = async (d: Db, def: CollectionDef, values: { [key: string]: unknown }, id?: number, whole?: { [key: string]: unknown }) => {
  const errors: RecordErrors = {};
  const by = new Map(def.fields.map((f) => [f.name, f]));
  for (const set of def.uniqueTogether || []) {
    const all = whole || values;
    // only when one of them is written, and all of them have a value
    if (!set.some((k) => k in values) || set.some((k) => all[k] === undefined || all[k] === null)) continue;
    const at = (k: string) => (by.get(k) ? encode(by.get(k)!, all[k]) : all[k]);
    const rows = await d.select(
      `SELECT id FROM ${table(def.name)} WHERE ${set.map((k) => `${d.escapeId(k)} = ?`).join(' AND ')}${id ? ' AND id <> ?' : ''} LIMIT 1`,
      [...set.map(at), ...(id ? [id] : [])],
    );
    if (rows.length) errors[set.find((k) => by.has(k)) || set[0]] = { error: 'unique' };
  }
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

/**
 * The rules of the collection on the record as it will be (input). changed: the fields that a change of a record
 * writes; a rule that reads none of them stays as it was (an older record may not hold to a newer rule).
 */
const ruleErrors = (def: CollectionDef, input: { [key: string]: unknown }, who: Who, changed?: Set<string>): RecordErrors => {
  if (!def.rules?.length) return {};
  const rules = changed
    ? def.rules.filter((r) => {
        const { input: reads } = ruleReads(r);
        return reads.has('*') || [...reads].some((n) => changed.has(n));
      })
    : def.rules;
  const user = who.user ? { id: who.user.id, name: who.user.name, roles: who.user.roles || [] } : null;
  return runRules(rules, { input, user, now: now() });
};
const mustHold = (errors: RecordErrors) => {
  if (Object.keys(errors).length) throw invalid(errors);
};

/**
 * What is wrong with a record that a form would write (form.check: nothing is written): its fields, the rules, values
 * that are taken. id: a change of that record. The same rights as writing it.
 */
export const tryRecord = async (def: CollectionDef, data: { [key: string]: unknown }, who: Who, id?: number): Promise<RecordErrors> => {
  const grant = allow(def, id ? 'update' : 'create', who);
  const d = await db();
  const r = checkRecord(def, data, id ? 'update' : 'create', grant.fields);
  let old: { [key: string]: unknown } | null = null;
  if (id) {
    await mayWrite(d, def, whereOf(d, def, grant, { id }, ['id'], who));
    old = await wholeRecord(def, id);
  }
  const errors: RecordErrors = { ...r.errors, ...(await takePrivate(def, r.values, !!who.editor, () => (id ? wholeRecord(def, id) : Promise.resolve(null)))) };
  const add = (more: RecordErrors) => {
    for (const k of Object.keys(more)) errors[k] ||= more[k];
  };
  try {
    Object.assign(r.values, computed(def, { ...(old || {}), ...r.values }));
    checkTransitions(def, r.values, old, who);
  } catch (e) {
    if (!(e instanceof DataError) || !e.errors) throw e;
    add(e.errors);
  }
  const whole = { ...(old || {}), ...r.values };
  add(ruleErrors(def, whole, who, id ? new Set(Object.keys(r.values)) : undefined));
  add(await conflicts(d, def, r.values, id, id ? whole : { ...whole, created_by: who.user?.id ?? null }));
  add(await overlapOf(d, def, whole, id));
  return errors;
};

// ---- times that may not overlap (noOverlap: bookings)

/** a record matches a simple filter ({ status: 'cancelled' }, { status: { _in: [...] } }, _nin, _neq): those that don't count */
const plainMatch = (f: Filter | undefined, r: { [k: string]: unknown }): boolean => {
  if (!f || !isObject(f)) return false;
  return Object.entries(f).every(([k, v]) => {
    if (k === '_or' && Array.isArray(v)) return v.some((x) => plainMatch(x as Filter, r));
    if (k === '_and' && Array.isArray(v)) return v.every((x) => plainMatch(x as Filter, r));
    if (!isObject(v)) return r[k] === v || (r[k] == null && v == null);
    if ('_in' in v && Array.isArray((v as any)._in)) return (v as any)._in.includes(r[k]);
    if ('_nin' in v && Array.isArray((v as any)._nin)) return !(v as any)._nin.includes(r[k]);
    if ('_neq' in v) return r[k] !== (v as any)._neq;
    if ('_eq' in v) return r[k] === (v as any)._eq;
    return false;
  });
};

/** another record whose times meet these (whole: the record as it will be): the error of its start */
const overlapOf = async (d: Db, def: CollectionDef, whole: { [key: string]: unknown }, id?: number): Promise<RecordErrors> => {
  const o = def.noOverlap;
  if (!o) return {};
  const a = whole[o.start];
  const b = whole[o.end];
  if (a == null || b == null || a === '' || b === '' || plainMatch(o.unless, whole)) return {};
  if (String(b) < String(a)) return { [o.end]: { error: 'too_small', params: { min: a } } };
  // dates: both days count (a stay from the 3rd to the 5th meets one from the 5th); times: the end is free again
  const day = def.fields.find((f) => f.name === o.start)?.type === 'date';
  const [lt, gt] = day ? ['<=', '>='] : ['<', '>'];
  const parts = [`${d.escapeId(o.start)} ${lt} ?`, `${d.escapeId(o.end)} ${gt} ?`];
  const params: unknown[] = [b, a];
  for (const k of o.same || []) {
    const f = def.fields.find((x) => x.name === k);
    if (whole[k] == null) parts.push(`${d.escapeId(k)} IS NULL`);
    else {
      parts.push(`${d.escapeId(k)} = ?`);
      params.push(f ? encode(f, whole[k]) : whole[k]);
    }
  }
  if (id) {
    parts.push('id <> ?');
    params.push(id);
  }
  if (o.unless && isObject(o.unless) && Object.keys(o.unless).length) {
    const names = new Set([...SYSTEM_FIELDS, ...def.fields.map((f) => f.name)]);
    const u = compileFilter(o.unless, names, { quote: (x) => d.escapeId(x), user: null });
    parts.push(`NOT (${u.sql})`);
    params.push(...u.params);
  }
  const rows = await d.select(`SELECT id FROM ${table(def.name)} WHERE ${parts.join(' AND ')} LIMIT 1`, params);
  return rows.length ? { [o.start]: { error: 'overlap' } } : {};
};

// the check and the write of a collection with noOverlap: one at a time (two bookings of the same time at once: the
// second sees the first); only around them, not around the hooks (a flow that writes to it again)
const queues = new Map<string, Promise<unknown>>();
const oneAtATime = <T>(def: CollectionDef, fn: () => Promise<T>): Promise<T> => {
  if (!def.noOverlap && !def.uniqueTogether?.length) return fn();
  const prev = queues.get(def.name) || Promise.resolve();
  const run = prev.then(fn, fn);
  const tail = run.catch(() => undefined);
  queues.set(def.name, tail);
  void tail.then(() => queues.get(def.name) === tail && queues.delete(def.name));
  return run;
};

/** a member's records of the last minutes (limit of the collection): one more is refused (admins, the server: any) */
const withinLimit = async (d: Db, def: CollectionDef, who: Who) => {
  const l = def.limit;
  if (!l || !who.user || who.server || who.user.roles?.includes('admin')) return;
  const since = new Date(Date.now() - Number(l.minutes) * 60000).toISOString();
  const n = (await d.select<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table(def.name)} WHERE created_by = ? AND created_at >= ?`, [who.user.id, since]))[0]?.n ?? 0;
  if (Number(n) >= Number(l.max)) throw new DataError(429, 'too_many', `At most ${l.max} in ${l.minutes} minutes. Try again later.`);
};

/** the filter asks for the id of the record itself (a new one has none yet) */
const namesId = (f: unknown): boolean =>
  Array.isArray(f) ? f.some(namesId) : isObject(f) && Object.entries(f).some(([k, v]) => k === 'id' || ((k === '_and' || k === '_or' || k === '_not') && namesId(v)));
/** the rule of create holds for the record as it would be (asked with its values as a row; it is checked again when it is in) */
const mayAdd = async (d: Db, def: CollectionDef, grant: { filter?: Filter }, values: { [key: string]: unknown }, who: Who) => {
  if (!grant.filter || namesId(grant.filter)) return;
  const by = new Map(def.fields.map((f) => [f.name, f]));
  const at = now();
  const row: { [key: string]: unknown } = { created_at: at, updated_at: at, created_by: who.user?.id ?? null, updated_by: who.user?.id ?? null };
  for (const f of def.fields) row[f.name] = null;
  for (const k of Object.keys(values)) if (by.has(k)) row[k] = encode(by.get(k)!, values[k]);
  const keys = Object.keys(row);
  const cols = keys.map((k) => d.escapeId(k)).join(', ');
  const w = whereOf(d, def, grant, undefined, [], who);
  // (the first part gives the columns their types, it has no rows)
  const sql = `SELECT 1 AS ok FROM (SELECT ${cols} FROM ${table(def.name)} WHERE 1 = 0 UNION ALL SELECT ${keys.map(() => '?').join(', ')}) AS t${w.sql}`;
  if (!(await d.select(sql, [...keys.map((k) => row[k]), ...w.params])).length) throw new DataError(403, 'forbidden', 'Not allowed: the record would not be one that you may add.');
};

export const createRecord = async (def: CollectionDef, data: { [key: string]: unknown }, who: Who) => {
  const grant = allow(def, 'create', who);
  const d = await db();
  // { _inc: n } of a new record is n
  const { incs, rest } = takeIncrements(def, data, grant.fields, who);
  data = { ...rest, ...incs };
  const r = checkRecord(def, data, 'create', grant.fields);
  if (!r.ok) throw invalid(r.errors);
  mustHold(await takePrivate(def, r.values, !!who.editor || !!who.server, async () => null));
  Object.assign(r.values, computed(def, r.values));
  // counts and sums of the records that will point here: none yet
  for (const f of def.fields) if (f.rollup && (f.rollup.op === 'count' || f.rollup.op === 'sum')) r.values[f.name] = 0;
  checkTransitions(def, r.values, null, who);
  mustHold(ruleErrors(def, r.values, who));
  // one that they may not add is refused before a hook or a flow does something for it
  await mayAdd(d, def, grant, r.values, who);
  if (hasHooks(def, 'before')) {
    await runHooks('before', { collection: def, action: 'create', who, data: r.values });
    // (what a hook changed)
    mustHold(ruleErrors(def, r.values, who));
  }
  await withinLimit(d, def, who);
  const id = await oneAtATime(def, async () => {
    const taken = { ...(await conflicts(d, def, r.values, undefined, { ...r.values, created_by: who.user?.id ?? null })), ...(await overlapOf(d, def, r.values)) };
    if (Object.keys(taken).length) throw invalid(taken);
    const by = new Map(def.fields.map((f) => [f.name, f]));
    const row: { [key: string]: unknown } = { created_at: now(), updated_at: now(), created_by: who.user?.id ?? null, updated_by: who.user?.id ?? null };
    for (const k of Object.keys(r.values)) if (by.has(k)) row[k] = encode(by.get(k)!, r.values[k]);
    const keys = Object.keys(row);
    const result = await d.execute(`INSERT INTO ${table(def.name)} (${keys.map((k) => d.escapeId(k)).join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, keys.map((k) => row[k]));
    return Number(result?.[0]?.insertId ?? result?.insertId);
  });
  // a rule with records (a team they are in): the new one must be one of them
  if (grant.filter) {
    const w = whereOf(d, def, grant, { id }, ['id'], who);
    if (!(await d.select(`SELECT id FROM ${table(def.name)}${w.sql} LIMIT 1`, w.params)).length) {
      await d.execute(`DELETE FROM ${table(def.name)} WHERE id = ?`, [id]);
      throw new DataError(403, 'forbidden', 'Not allowed: the record would not be one that you may add.');
    }
  }
  touchLater(def.name);
  const made = (await wholeRecord(def, id)) as { [key: string]: unknown } | null;
  await rollupsAfter(def, null, made as any);
  await keepHistory(d, def, id, 'create', null, made, who);
  if (hasHooks(def, 'after')) await runHooks('after', { collection: def, action: 'create', who, id, data: (await wholeRecord(def, id)) || { id } });
  // what they may see of it
  const get = grantOf(def, 'get', who);
  return get ? (await getRecord(def, id, who)) || { id } : { id };
};

// ---- the values a select field may go to (transitions), and the history of records

/** a select field with transitions: a value may only go to those its list names (new records: those of '') */
const checkTransitions = (def: CollectionDef, values: { [key: string]: unknown }, old: { [key: string]: unknown } | null, who: Who) => {
  if (who.server) return;
  const errors: RecordErrors = {};
  for (const f of def.fields) {
    if (!f.transitions || !(f.name in values)) continue;
    const to = values[f.name] ?? null;
    const from = old ? (old[f.name] ?? null) : null;
    if (old && to === from) continue;
    const allowed = from === null ? f.transitions[''] : (f.transitions[String(from)] ?? []);
    // (emptied: a step back to the start, only when the list says so with '')
    if (to === null ? old && !(allowed || []).includes('') : allowed && !allowed.includes(String(to))) errors[f.name] = { error: 'bad_transition', params: { from: String(from ?? ''), to: String(to) } };
  }
  if (Object.keys(errors).length) throw invalid(errors);
};
const transitionsSent = (def: CollectionDef, values: { [key: string]: unknown }) => def.fields.some((f) => f.transitions && f.name in values);

/** the fields whose changes a collection keeps (not secret ones) */
const historyFields = (def: CollectionDef) => {
  if (!def.history) return [];
  const only = typeof def.history === 'object' ? new Set(def.history.fields) : null;
  return def.fields.filter((f) => !f.secret && (!only || only.has(f.name))).map((f) => f.name);
};
/** a change of a record, kept when its collection has history: the fields that changed, [before, after] */
const keepHistory = async (d: Db, def: CollectionDef, id: number, action: 'create' | 'update' | 'delete', old: { [key: string]: unknown } | null, record: { [key: string]: unknown } | null, who: Who) => {
  if (!def.history) return;
  const changes: { [field: string]: [unknown, unknown] } = {};
  for (const n of historyFields(def)) {
    const a = old?.[n] ?? null;
    const b = record?.[n] ?? null;
    if (JSON.stringify(a) !== JSON.stringify(b)) changes[n] = [a, b];
  }
  if (action === 'update' && !Object.keys(changes).length) return;
  const by = who.user ? who.user : null;
  await d.execute('INSERT INTO $__cms_history (collection, record_id, action, by_id, by_name, at, changes) VALUES (?, ?, ?, ?, ?, ?, ?)', [
    def.name, id, action, by?.id ?? null, by ? String(by.name || by.id) : null, now(), JSON.stringify(changes),
  ]);
};
export interface HistoryItem {
  id: number;
  action: 'create' | 'update' | 'delete';
  at: string;
  by: { id: string; name: string } | null;
  changes: { field: string; from: unknown; to: unknown }[];
}
/** the history of a record, newest first, for who may get it (not: null) */
export const recordHistory = async (def: CollectionDef, id: number, who: Who, limit = 50): Promise<HistoryItem[] | null> => {
  if (!def.history) return null;
  const record = await getRecord(def, id, who).catch((e) => {
    if (e instanceof DataError && (e.status === 401 || e.status === 403 || e.status === 404)) return null;
    throw e;
  });
  if (!record) return null;
  const d = await db();
  const rows = await d.select<{ id: number; action: string; at: string; by_id: string | null; by_name: string | null; changes: string | null }>(
    'SELECT id, action, at, by_id, by_name, changes FROM $__cms_history WHERE collection = ? AND record_id = ? ORDER BY id DESC LIMIT ?',
    [def.name, id, Math.min(Math.max(Math.floor(limit) || 50, 1), 500)],
  );
  // the fields they may read of this record (the rules of the collection, and of its fields)
  const limited = limitedFields(def, who);
  const probe: { [key: string]: unknown } = { id };
  for (const k of limited.keys()) probe[k] = true;
  await hideLimited(d, def, [probe], [...limited.keys()], limited, who);
  const shown = new Set(historyFields(def).filter((k) => k in record && !(limited.has(k) && probe[k] !== true)));
  return rows.map((r) => {
    let changes: { [field: string]: [unknown, unknown] } = {};
    try {
      changes = r.changes ? JSON.parse(r.changes) : {};
    } catch {
      // broken: no changes
    }
    return {
      id: Number(r.id),
      action: r.action as HistoryItem['action'],
      at: r.at,
      by: r.by_id ? { id: r.by_id, name: r.by_name || r.by_id } : null,
      changes: Object.entries(changes).filter(([k]) => shown.has(k)).map(([field, [from, to]]) => ({ field, from, to })),
    };
  });
};

/** the fields worked out from the record (compute), from what is there and what was sent: their values, checked */
const computed = (def: CollectionDef, record: { [key: string]: unknown }) => {
  const fields = def.fields.filter((f) => f.compute);
  if (!fields.length) return {};
  const out: { [key: string]: unknown } = {};
  const scope = { ...record, record };
  for (const f of fields) {
    try {
      out[f.name] = evaluate(f.compute!, { ...scope, ...out });
    } catch (e: any) {
      throw new DataError(500, 'bad_compute', `${def.name}.${f.name}: ${e?.message || e}`);
    }
  }
  const r = checkRecord(def, out, 'update');
  if (!r.ok) throw invalid(r.errors);
  return r.values;
};

/** an imported record with its computed fields (a compute that keeps a value given says so: `slug || slug(title)`) */
export const withComputed = (def: CollectionDef, values: { [key: string]: unknown }) =>
  def.fields.some((f) => f.compute) ? { ...values, ...computed(def, values) } : values;

/** base: the updated_at of the record when it was opened (an editor): refused (conflict) when it was saved after that */
/**
 * { points: { _inc: 5 } }: added to what is stored (int and number fields), apart from the other values. Not to what
 * the server works out (rollup, compute; views: not by visitors)
 */
const takeIncrements = (def: CollectionDef, data: { [key: string]: unknown }, fields: Set<string> | undefined, who: Who) => {
  const incs: { [key: string]: number } = {};
  const rest: { [key: string]: unknown } = {};
  for (const [k, v] of Object.entries(data || {})) {
    if (isObject(v) && '_inc' in v) {
      const f = def.fields.find((x) => x.name === k);
      const n = Number((v as any)._inc);
      if (!f || (f.type !== 'int' && f.type !== 'number') || !Number.isFinite(n) || (fields && !fields.has(k)) || f.rollup || f.compute || (f.views && !who.editor))
        throw new DataError(400, 'invalid', 'Some values are not valid.', { [k]: { error: 'type' } });
      incs[k] = f.type === 'int' ? Math.trunc(n) : n;
    } else rest[k] = v;
  }
  return { incs, rest };
};

export const updateRecord = async (def: CollectionDef, id: number, data: { [key: string]: unknown }, who: Who, base?: string) => {
  const grant = allow(def, 'update', who);
  const d = await db();
  const { incs, rest } = takeIncrements(def, data, grant.fields, who);
  data = rest;
  const r = checkRecord(def, data, 'update', grant.fields);
  if (!r.ok) throw invalid(r.errors);
  mustHold(await takePrivate(def, r.values, !!who.editor || !!who.server, () => wholeRecord(def, id)));
  const where = whereOf(d, def, grant, { id }, ['id'], who);
  if (base) {
    const now2 = (await d.select<{ updated_at: string; updated_by: string | null }>(`SELECT updated_at, updated_by FROM ${table(def.name)}${where.sql}`, where.params))[0];
    if (now2 && now2.updated_at !== base) throw new DataError(409, 'conflict', 'Someone else saved this record after you opened it.', undefined, { base: now2.updated_at, at: now2.updated_at, by: now2.updated_by ?? '' });
  }
  const hooked = hasHooks(def, 'before') || hasHooks(def, 'after') || def.fields.some((f) => f.compute) || !!def.noOverlap || !!def.uniqueTogether?.length || !!def.history || !!def.rules?.length || transitionsSent(def, r.values);
  let old: { [key: string]: unknown } | null = null;
  if (hooked) {
    await mayWrite(d, def, where);
    old = await wholeRecord(def, id);
  }
  // what was there and what is sent, and the numbers added to (another write meanwhile: the fields' min and max are
  // held by the update itself)
  const added = () => Object.fromEntries(Object.keys(incs).map((k) => [k, (Number(old?.[k]) || 0) + incs[k]]));
  if (old) Object.assign(r.values, computed(def, { ...old, ...r.values, ...added() }));
  const holds = () => old && mustHold(ruleErrors(def, { ...old, ...r.values, ...added() }, who, new Set([...Object.keys(r.values), ...Object.keys(incs)])));
  holds();
  if (old) checkTransitions(def, r.values, old, who);
  if (hasHooks(def, 'before')) {
    await runHooks('before', { collection: def, action: 'update', who, id, data: r.values, old });
    holds();
  }
  const by = new Map(def.fields.map((f) => [f.name, f]));
  const set: { [key: string]: unknown } = { updated_at: now(), updated_by: who.user?.id ?? null };
  for (const k of Object.keys(r.values)) if (by.has(k) && !(k in incs)) set[k] = encode(by.get(k)!, r.values[k]);
  const keys = Object.keys(set);
  const incKeys = Object.keys(incs);
  const sets = [...keys.map((k) => `${d.escapeId(k)} = ?`), ...incKeys.map((k) => `${d.escapeId(k)} = COALESCE(${d.escapeId(k)}, 0) + ?`)];
  // a number added to stays between the min and max of its field
  const limits = { sql: '', params: [] as unknown[] };
  for (const k of incKeys) {
    const { min, max } = by.get(k)!;
    for (const [op, n] of [['>=', min], ['<=', max]] as const) {
      // (a number that is past it already may come back)
      if (typeof n !== 'number' || (op === '>=' ? incs[k] >= 0 : incs[k] <= 0)) continue;
      limits.sql += ` AND COALESCE(${d.escapeId(k)}, 0) + ? ${op} ?`;
      limits.params.push(incs[k], n);
    }
  }
  // a change of what the rule looks at (moved to another team): it must still be one they may change
  const ruled = grant.filter ? [...filterFields(grant.filter)].filter((k) => (k in r.values || k in incs) && by.has(k)) : [];
  const before = ruled.length ? (await d.select<{ [k: string]: unknown }>(`SELECT ${keys.map((k) => d.escapeId(k)).join(', ')} FROM ${table(def.name)}${where.sql}`, where.params))[0] : undefined;
  const result = await oneAtATime(def, async () => {
    // the times as they will be (what is sent over what is there)
    const taken = { ...(await conflicts(d, def, r.values, id, old ? { ...old, ...r.values } : undefined)), ...(old ? await overlapOf(d, def, { ...old, ...r.values }, id) : {}) };
    if (Object.keys(taken).length) throw invalid(taken);
    return d.execute(`UPDATE ${table(def.name)} SET ${sets.join(', ')}${where.sql}${limits.sql}`, [...keys.map((k) => set[k]), ...incKeys.map((k) => incs[k]), ...where.params, ...limits.params]);
  });
  if (!changed(result)) {
    // the record is there: a number would go past its min or max
    if (limits.sql) {
      const now2 = (await d.select<{ [k: string]: unknown }>(`SELECT ${incKeys.map((k) => d.escapeId(k)).join(', ')} FROM ${table(def.name)}${where.sql}`, where.params))[0];
      const past: RecordErrors = {};
      for (const k of now2 ? incKeys : []) {
        const { min, max } = by.get(k)!;
        const n = (Number(now2[k]) || 0) + incs[k];
        if (typeof min === 'number' && n < min) past[k] = { error: 'too_small', params: { min } };
        else if (typeof max === 'number' && n > max) past[k] = { error: 'too_big', params: { max } };
      }
      mustHold(past);
    }
    throw new DataError(404, 'no_record', 'No such record (or not yours).');
  }
  if (before) {
    const w = whereOf(d, def, grant, { id }, ['id'], who);
    if (!(await d.select(`SELECT id FROM ${table(def.name)}${w.sql} LIMIT 1`, w.params)).length) {
      // all of it as it was
      const back = [...keys.map((k) => `${d.escapeId(k)} = ?`), ...incKeys.map((k) => `${d.escapeId(k)} = ${d.escapeId(k)} - ?`)];
      await d.execute(`UPDATE ${table(def.name)} SET ${back.join(', ')} WHERE id = ?`, [...keys.map((k) => before[k]), ...incKeys.map((k) => incs[k]), id]);
      throw new DataError(403, 'forbidden', 'Not allowed: the record would not be one that you may change.');
    }
  }
  touchLater(def.name);
  if (def.fields.some((f) => f.unique)) touchLater(recordLive(def.name, id));
  const after = (await wholeRecord(def, id)) as { [key: string]: unknown } | null;
  await rollupsAfter(def, old, after as any);
  if (old) await keepHistory(d, def, id, 'update', old, after, who);
  if (hasHooks(def, 'after')) await runHooks('after', { collection: def, action: 'update', who, id, data: (await wholeRecord(def, id)) || { id }, old });
  const get = grantOf(def, 'get', who);
  return get ? (await getRecord(def, id, who)) || { id } : { id };
};

export const deleteRecord = async (def: CollectionDef, id: number, who: Who) => {
  const grant = allow(def, 'delete', who);
  const d = await db();
  const where = whereOf(d, def, grant, { id }, ['id'], who);
  let before: { [key: string]: unknown } | null = null;
  if (hasHooks(def, 'before') || hasHooks(def, 'after') || def.history || (await rollupsFrom(def.name)).length) {
    await mayWrite(d, def, where);
    before = await wholeRecord(def, id);
  }
  if (before && hasHooks(def, 'before')) await runHooks('before', { collection: def, action: 'delete', who, id, data: before, old: before });
  const result = await d.execute(`DELETE FROM ${table(def.name)}${where.sql}`, where.params);
  if (!changed(result)) throw new DataError(404, 'no_record', 'No such record (or not yours).');
  touchLater(def.name);
  if (def.fields.some((f) => f.unique)) touchLater(recordLive(def.name, id));
  if (def.comments) await d.execute('DELETE FROM $__cms_comment WHERE collection = ? AND record_id = ?', [def.name, id]);
  await rollupsAfter(def, before, null);
  if (before) await keepHistory(d, def, id, 'delete', before, null, who);
  if (before && hasHooks(def, 'after')) await runHooks('after', { collection: def, action: 'delete', who, id, data: before, old: before });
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
  touchLater(def.name);
};

export { ACTIONS };
