// The table of a collection against its definition (the Table tab of the data screen): the differences, each with the
// SQL that would make the table follow (to run by hand) and whether it loses data; the safe ones done at a click; a
// rebuild of the table by the definition (the old table kept as a backup, the values copied over: ids, dates and who
// stay); the backups, restored or dropped.

import type { Db } from 'lupine.api';
import { checkValue, CollectionDef, CollectionField, SYSTEM_FIELDS } from '../shared/collections';
import { columnType, createTableSql, DataError, DbKind, decode, dropIndexSql, encode, filledCount, indexesOf, indexName, need, renameColumnSql, syncIndexes, table } from './collections';
import { db } from './db';
import type { ProblemKind, RebuildPlan, TableCheck, TableProblem } from '../shared/tables';

export type { ProblemKind, RebuildPlan, TableCheck, TableProblem } from '../shared/tables';

const SYSTEM = SYSTEM_FIELDS;
const real = (d: Db, name: string) => d.replacePrefix(name);

/** the columns of a table as the database has them (no table: null) */
const columnsOf = async (d: Db, t: string) => {
  const name = real(d, t);
  if (!(await d.getAllTableNames()).includes(name)) return null;
  const rows: any[] = (await d.getTableInfo(t)) || [];
  return rows.map((c) => ({ name: String(c.name), type: String(c.type || '').toUpperCase(), len: c.max_length === undefined || c.max_length === null ? undefined : Number(c.max_length) }));
};

/** the unique indexes of a table: their names */
const uniqueIndexes = async (d: Db, t: string, mysql: boolean): Promise<string[]> => {
  if (d.type === 'postgres') return (await indexesOf(d, t, false)).filter((x) => x.unique).map((x) => x.name);
  if (mysql) {
    const rows = await d.select<{ Key_name: string; Non_unique: number }>(`SHOW INDEX FROM ${t}`);
    return [...new Set(rows.filter((r) => Number(r.Non_unique) === 0 && r.Key_name !== 'PRIMARY').map((r) => r.Key_name))];
  }
  const rows = await d.select<{ name: string; unique: number; origin: string }>(`PRAGMA index_list(${d.escapeId(real(d, t))})`);
  return rows.filter((r) => Number(r.unique) === 1 && r.origin !== 'pk').map((r) => r.name);
};

/** a column's type is the field's (MySQL: the type and the length of VARCHAR) */
const sameType = (f: CollectionField, c: { type: string; len?: number }, kind: DbKind) => {
  const want = columnType(f, kind).toUpperCase();
  if (kind !== 'mysql') return c.type === want;
  const m = /^(\w+)(?:\((\d+)\))?$/.exec(want)!;
  return c.type === m[1] && (!m[2] || c.len === undefined || c.len === Number(m[2]));
};

/** a value of the table as a value of the field (stored as the field stores it), or null: it doesn't fit */
export const fit = (f: CollectionField, raw: unknown): { value: unknown } | null => {
  if (raw === null || raw === undefined) return { value: null };
  let v: unknown = raw;
  if (f.type === 'json' || f.type === 'i18n') v = typeof raw === 'string' ? decode(f, raw) ?? raw : raw;
  else if (f.type === 'bool') v = ['1', 'true', 1, true].includes(raw as any) ? true : ['0', 'false', 0, false].includes(raw as any) ? false : raw;
  else if (['int', 'number', 'ref'].includes(f.type) && typeof raw === 'string' && raw.trim() !== '' && !isNaN(Number(raw))) v = Number(raw);
  const r = checkValue(f, v);
  return 'error' in r ? null : { value: encode(f, r.value) };
};

/** values of a column that don't fit a field */
const unfitCount = async (d: Db, t: string, column: string, f: CollectionField) => {
  let bad = 0;
  for (let last = 0; ; ) {
    const rows = await d.select<{ id: number; v: unknown }>(`SELECT id, ${d.escapeId(column)} AS v FROM ${t} WHERE id > ? AND ${d.escapeId(column)} IS NOT NULL ORDER BY id LIMIT 1000`, [last]);
    for (const r of rows) if (!fit(f, r.v)) bad++;
    if (rows.length < 1000) return bad;
    last = Number(rows[rows.length - 1].id);
  }
};

export const repeats = async (d: Db, t: string, column: string) =>
  (await d.select(`SELECT ${d.escapeId(column)} FROM ${t} WHERE ${d.escapeId(column)} IS NOT NULL GROUP BY ${d.escapeId(column)} HAVING COUNT(*) > 1 LIMIT 1`)).length > 0;

/** the SQL that gives a column another type: a new column, the values copied, the old one dropped */
const retypeSql = (d: Db, t: string, f: CollectionField, kind: DbKind) => {
  const q = (s: string) => d.escapeId(s);
  if (kind === 'mysql') return [`ALTER TABLE ${t} MODIFY COLUMN ${q(f.name)} ${columnType(f, true)}`];
  if (kind === 'postgres') return [`ALTER TABLE ${t} ALTER COLUMN ${q(f.name)} TYPE ${columnType(f, kind)} USING CAST(${q(f.name)} AS ${columnType(f, kind)})`];
  const tmp = `${f.name}__new`;
  return [
    `ALTER TABLE ${t} ADD COLUMN ${q(tmp)} ${columnType(f, false)}`,
    `UPDATE ${t} SET ${q(tmp)} = ${q(f.name)}`,
    `ALTER TABLE ${t} DROP COLUMN ${q(f.name)}`,
    `ALTER TABLE ${t} RENAME COLUMN ${q(tmp)} TO ${q(f.name)}`,
  ];
};

/** the table of a collection against its definition; renames: fields of it that are columns of another name now
 * ({ new name: column }, a draft not yet applied) */
export const checkTable = async (def: CollectionDef, renames: { [to: string]: string } = {}): Promise<TableCheck> => {
  const d = await db();
  const kind = need(d);
  const mysql = kind === 'mysql';
  const t = table(def.name);
  const q = (s: string) => d.escapeId(s);
  const sqlOf = (s: string) => real(d, s);
  const cols = await columnsOf(d, t);
  const base = { table: real(d, t), db: kind };
  if (!cols) {
    const sql = [createTableSql(def, kind, d), ...def.fields.filter((f) => f.unique).map((f) => `CREATE UNIQUE INDEX ${indexName(def.name, f.name)} ON ${t} (${q(f.name)})`)];
    return { ...base, exists: false, count: 0, columns: [], problems: [{ kind: 'no_table', name: def.name, safe: true, sql: sql.map(sqlOf) }] };
  }
  const count = Number((await d.select<{ c: number }>(`SELECT COUNT(*) AS c FROM ${t}`))[0]?.c ?? 0);
  const byName = new Map(cols.map((c) => [c.name, c]));
  /** the column of each field: its own, or the one it is renamed from */
  const colOf = new Map<string, string>();
  for (const f of def.fields) {
    const from = renames[f.name];
    colOf.set(f.name, !byName.has(f.name) && from && from !== f.name && byName.has(from) && !def.fields.some((x) => x.name === from) ? from : f.name);
  }
  const problems: TableProblem[] = [];
  for (const f of def.fields) {
    const col = colOf.get(f.name)!;
    const c = byName.get(col);
    if (!c) {
      problems.push({ kind: 'missing', name: f.name, expected: columnType(f, kind), safe: true, sql: [sqlOf(`ALTER TABLE ${t} ADD COLUMN ${q(f.name)} ${columnType(f, kind)}`)] });
      continue;
    }
    if (col !== f.name) problems.push({ kind: 'rename', name: f.name, from: col, safe: true, sql: [sqlOf(renameColumnSql(d, t, col, f.name, f, mysql))] });
    const filled = await filledCount(d, def.name, col);
    const unfit = filled ? await unfitCount(d, t, col, f) : 0;
    if (!sameType(f, c, kind)) {
      problems.push({
        kind: 'type', name: f.name, expected: columnType(f, kind), actual: c.len ? `${c.type}(${c.len})` : c.type, filled, unfit, safe: unfit === 0,
        sql: retypeSql(d, t, f, kind).map(sqlOf),
      });
    } else if (unfit) problems.push({ kind: 'values', name: f.name, expected: f.type, filled, unfit, safe: false, sql: [] });
  }
  const used = new Set(colOf.values());
  for (const c of cols) {
    if (used.has(c.name) || SYSTEM.includes(c.name)) continue;
    const filled = await filledCount(d, def.name, c.name);
    problems.push({ kind: 'extra', name: c.name, actual: c.type, filled, safe: filled === 0, sql: [sqlOf(`ALTER TABLE ${t} DROP COLUMN ${q(c.name)}`)] });
  }
  const indexes = await uniqueIndexes(d, t, mysql);
  /** the columns whose unique index is ours to keep (a renamed one: renamed with it) */
  const uniqueCols = new Set(def.fields.filter((f) => f.unique).map((f) => colOf.get(f.name)!));
  for (const f of def.fields) {
    const col = colOf.get(f.name)!;
    const ix = real(d, indexName(def.name, col));
    if (f.unique && byName.has(col) && !indexes.includes(ix)) {
      const repeated = await repeats(d, t, col);
      problems.push({ kind: 'no_index', name: f.name, repeated, safe: !repeated, sql: [sqlOf(`CREATE UNIQUE INDEX ${indexName(def.name, f.name)} ON ${t} (${q(f.name)})`)] });
    }
  }
  const ours = real(d, indexName(def.name, ''));
  for (const ix of indexes) {
    if (!ix.startsWith(ours)) continue;
    const name = ix.slice(ours.length);
    if (uniqueCols.has(name)) continue;
    problems.push({ kind: 'extra_index', name, safe: true, sql: [sqlOf(dropIndexSql(t, indexName(def.name, name), mysql))] });
  }
  return { ...base, exists: true, count, columns: cols.map((c) => ({ name: c.name, type: c.len ? `${c.type}(${c.len})` : c.type })), problems };
};

/** a column takes the field's type, its values converted (those that don't fit: empty) */
const retype = async (d: Db, def: CollectionDef, f: CollectionField, kind: DbKind) => {
  const mysql = kind === 'mysql';
  const t = table(def.name);
  const q = (s: string) => d.escapeId(s);
  const tmp = `${f.name}__new`;
  await d.execute(dropIndexSql(t, indexName(def.name, f.name), mysql)).catch(() => undefined);
  await d.execute(`ALTER TABLE ${t} ADD COLUMN ${q(tmp)} ${columnType(f, kind)}`);
  await copyValues(d, t, f.name, t, tmp, f);
  await d.execute(`ALTER TABLE ${t} DROP COLUMN ${q(f.name)}`);
  await d.execute(mysql ? `ALTER TABLE ${t} CHANGE COLUMN ${q(tmp)} ${q(f.name)} ${columnType(f, true)}` : `ALTER TABLE ${t} RENAME COLUMN ${q(tmp)} TO ${q(f.name)}`);
};

/** the values of a column into a column (of the same records), as the field stores them; those that don't fit stay empty */
const copyValues = async (d: Db, from: string, fromCol: string, to: string, toCol: string, f: CollectionField) => {
  let lost = 0;
  for (let last = 0; ; ) {
    const rows = await d.select<{ id: number; v: unknown }>(`SELECT id, ${d.escapeId(fromCol)} AS v FROM ${from} WHERE id > ? AND ${d.escapeId(fromCol)} IS NOT NULL ORDER BY id LIMIT 500`, [last]);
    for (const r of rows) {
      const v = fit(f, r.v);
      if (v) await d.execute(`UPDATE ${to} SET ${d.escapeId(toCol)} = ? WHERE id = ?`, [v.value, r.id]);
      else lost++;
    }
    if (rows.length < 500) return lost;
    last = Number(rows[rows.length - 1].id);
  }
};

/** does the changes that lose no data (a missing table or column, an empty column that goes, a type whose values all fit,
 * unique indexes); the check after them */
export const fixTable = async (def: CollectionDef): Promise<TableCheck> => {
  const d = await db();
  const kind = need(d);
  const mysql = kind === 'mysql';
  const t = table(def.name);
  const q = (s: string) => d.escapeId(s);
  const before = await checkTable(def);
  for (const p of before.problems.filter((x) => x.safe)) {
    const f = def.fields.find((x) => x.name === p.name);
    if (p.kind === 'no_table') {
      await d.execute(createTableSql(def, kind, d));
      for (const u of def.fields.filter((x) => x.unique)) await d.execute(`CREATE UNIQUE INDEX ${indexName(def.name, u.name)} ON ${t} (${q(u.name)})`);
    } else if (p.kind === 'missing' && f) await d.execute(`ALTER TABLE ${t} ADD COLUMN ${q(f.name)} ${columnType(f, kind)}`);
    else if (p.kind === 'extra') {
      await d.execute(dropIndexSql(t, indexName(def.name, p.name), mysql)).catch(() => undefined);
      await d.execute(`ALTER TABLE ${t} DROP COLUMN ${q(p.name)}`);
    } else if (p.kind === 'type' && f) {
      await retype(d, def, f, kind);
      if (f.unique && !(await repeats(d, t, f.name))) await d.execute(`CREATE UNIQUE INDEX ${indexName(def.name, f.name)} ON ${t} (${q(f.name)})`);
    } else if (p.kind === 'no_index') await d.execute(`CREATE UNIQUE INDEX ${indexName(def.name, p.name)} ON ${t} (${q(p.name)})`);
    else if (p.kind === 'extra_index') await d.execute(dropIndexSql(t, indexName(def.name, p.name), mysql));
  }
  return checkTable(def);
};

// ---- a rebuild: a new table by the definition, the old one kept as a backup


export const rebuildPlan = async (def: CollectionDef, renames: { [to: string]: string } = {}): Promise<RebuildPlan> => {
  const c = await checkTable(def, renames);
  if (!c.exists) throw new DataError(404, 'no_table', 'There is no table: Fix makes it.');
  const of = (k: ProblemKind) => c.problems.filter((p) => p.kind === k);
  const changed = new Set([...of('type'), ...of('values')].map((p) => p.name));
  const missing = new Set(of('missing').map((p) => p.name));
  return {
    count: c.count,
    kept: def.fields.map((f) => f.name).filter((n) => !changed.has(n) && !missing.has(n)),
    converted: [...of('type'), ...of('values')].map((p) => ({ name: p.name, unfit: p.unfit ?? 0 })),
    lost: of('extra').map((p) => ({ name: p.name, filled: p.filled ?? 0 })),
    added: [...missing],
    repeated: of('no_index').filter((p) => p.repeated).map((p) => p.name),
  };
};

const BACKUP = /^\d{8}_\d{6}$/;
const stamp = (t = Date.now()) => new Date(t).toISOString().replace(/[-:]/g, '').replace('T', '_').slice(0, 15);
/** the name of a new backup of a table: its time (a second later while that one is taken) */
const backupName = async (d: Db, t: string) => {
  const names = new Set(await d.getAllTableNames());
  for (let at = Date.now(); ; at += 1000) if (!names.has(real(d, `${t}__bak_${stamp(at)}`))) return `${t}__bak_${stamp(at)}`;
};
/** our indexes of a table (unique and plain): SQLite and PostgreSQL name them for the database, so a table renamed to a
 * backup lets them go */
const dropOwnIndexes = async (d: Db, def: CollectionDef, realTable: string, mysql: boolean) => {
  if (mysql) return;
  const ours = real(d, indexName(def.name, ''));
  for (const ix of await indexesOf(d, realTable, false)) if (ix.name.startsWith(ours)) await d.execute(`DROP INDEX IF EXISTS ${d.escapeId(ix.name)}`);
};
const addUniqueIndexes = async (d: Db, def: CollectionDef) => {
  for (const f of def.fields.filter((x) => x.unique)) await d.execute(`CREATE UNIQUE INDEX ${indexName(def.name, f.name)} ON ${table(def.name)} (${d.escapeId(f.name)})`);
};

/** a new table by the definition; the old one renamed to <table>__bak_<time>, its values copied over (ids, dates, who) */
export const rebuildTable = async (def: CollectionDef): Promise<RebuildPlan & { backup: string }> => {
  const d = await db();
  const kind = need(d);
  const mysql = kind === 'mysql';
  const plan = await rebuildPlan(def);
  if (plan.repeated.length) throw new DataError(409, 'not_unique', `${plan.repeated.join(', ')}: values are there more than once.`);
  const t = table(def.name);
  const bak = await backupName(d, t);
  const q = (s: string) => d.escapeId(s);
  await dropOwnIndexes(d, def, t, mysql);
  await d.execute(`ALTER TABLE ${t} RENAME TO ${bak}`);
  try {
    await d.execute(createTableSql(def, kind, d));
    const cols = [...SYSTEM_FIELDS, ...plan.kept].map(q).join(', ');
    await d.execute(`INSERT INTO ${t} (${cols}) SELECT ${cols} FROM ${bak}`);
    for (const c of plan.converted) await copyValues(d, bak, c.name, t, c.name, def.fields.find((f) => f.name === c.name)!);
    await addUniqueIndexes(d, def);
    await syncIndexes(d, def);
  } catch (e) {
    // back as it was (the unique indexes: Fix)
    await d.execute(`DROP TABLE IF EXISTS ${t}`).catch(() => undefined);
    await d.execute(`ALTER TABLE ${bak} RENAME TO ${t}`).catch(() => undefined);
    throw e;
  }
  return { ...plan, backup: real(d, bak) };
};

/** the backups of a collection's table: newest first */
export const listBackups = async (name: string) => {
  const d = await db();
  need(d);
  const pre = real(d, `${table(name)}__bak_`);
  const out: { table: string; at: string; count: number }[] = [];
  for (const n of await d.getAllTableNames()) {
    const s = n.startsWith(pre) ? n.slice(pre.length) : '';
    if (!BACKUP.test(s)) continue;
    const count = Number((await d.select<{ c: number }>(`SELECT COUNT(*) AS c FROM ${q2(d, n)}`))[0]?.c ?? 0);
    out.push({ table: n, at: `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(9, 11)}:${s.slice(11, 13)}:${s.slice(13, 15)}Z`, count });
  }
  return out.sort((a, b) => (a.at < b.at ? 1 : -1));
};
const q2 = (d: Db, realName: string) => d.escapeId(realName);
const backupOf = async (name: string, backup: string) => {
  if (!(await listBackups(name)).some((b) => b.table === backup)) throw new DataError(404, 'no_backup', 'No such backup.');
};

/** the backup becomes the table again; the table as it is now becomes a backup */
export const restoreBackup = async (def: CollectionDef, backup: string) => {
  const d = await db();
  const mysql = need(d) === 'mysql';
  await backupOf(def.name, backup);
  const t = table(def.name);
  const now = await backupName(d, t);
  await dropOwnIndexes(d, def, t, mysql);
  await d.execute(`ALTER TABLE ${t} RENAME TO ${now}`);
  await d.execute(`ALTER TABLE ${q2(d, backup)} RENAME TO ${t}`);
  // the unique indexes again where the values let them
  for (const f of def.fields.filter((x) => x.unique)) await d.execute(`CREATE UNIQUE INDEX ${indexName(def.name, f.name)} ON ${t} (${q2(d, f.name)})`).catch(() => undefined);
  await syncIndexes(d, def).catch(() => undefined);
  return { backup: real(d, now) };
};

export const dropBackup = async (name: string, backup: string) => {
  const d = await db();
  await backupOf(name, backup);
  await d.execute(`DROP TABLE ${q2(d, backup)}`);
  return true;
};
