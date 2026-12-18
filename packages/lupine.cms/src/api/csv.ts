/**
 * The records of a collection as CSV (the data screen): export (all, or those of a filter) and import (each row a new
 * record, or with an id the change of that record; first only checked, then written). Writes go through
 * createRecord / updateRecord: rules, hooks and flows as always.
 */
import type { CollectionDef, Filter } from '../shared/collections';
import { SYSTEM_FIELDS } from '../shared/collections';
import { checkRecord } from '../shared/collections';
import { cellOf, ImportLine, ImportResult, parseCsv, toCsv, valueOf } from '../shared/csv';
import { labelOf } from '../blocks/registry';
import { cmsLanguages } from '../shared/i18n';
import { isObject } from '../shared/model';

/** a column may be named by the label of a field in any language: its own and those of the CMS */
const labelLangs = (label: unknown) => [...new Set([...cmsLanguages(), ...(isObject(label) ? Object.keys(label).filter((k) => k !== '$key') : [])])];
import { createRecord, DataError, grantOf, listRecords, updateRecord, Who } from './collections';

/** at most this many records in one export, rows in one import */
export const CSV_EXPORT_MAX = 100000;
export const CSV_IMPORT_MAX = 5000;

export const exportCsv = async (def: CollectionDef, who: Who, filter?: Filter) => {
  // a member: the rules of export (its records and fields), and of list (listRecords)
  const grant = who.editor ? {} : grantOf(def, 'export', who);
  if (!grant) throw new DataError(who.user ? 403 : 401, who.user ? 'forbidden' : 'sign_in', who.user ? 'Not allowed.' : 'Sign in first.');
  if (grant.filter) filter = filter ? { _and: [filter, grant.filter] } : grant.filter;
  const own = def.fields.map((f) => f.name).filter((n) => !grant.fields || grant.fields.has(n));
  const names = who.editor ? ['id', ...own, 'created_at', 'updated_at', 'created_by', 'updated_by'] : ['id', ...own, 'created_at'];
  const byName = new Map(def.fields.map((f) => [f.name, f]));
  const rows: string[][] = [names];
  for (let offset = 0; offset < CSV_EXPORT_MAX; offset += 200) {
    const r = await listRecords(def, { filter, sort: ['id'], limit: 200, offset }, who);
    for (const it of r.items as { [k: string]: unknown }[]) rows.push(names.map((n) => cellOf(byName.get(n), it[n])));
    if (r.items.length < 200) break;
  }
  return toCsv(rows);
};

/** a column's field: its name, or its label in a language */
const columnsOf = (def: CollectionDef, header: string[]) => {
  const ignored: string[] = [];
  const cols = header.map((h) => {
    const k = h.trim();
    if (k === 'id') return 'id';
    const f = def.fields.find((x) => x.name === k) || def.fields.find((x) => k && labelLangs(x.label).some((l) => labelOf(x.label, l) === k));
    if (f) return f.name;
    if (k && !SYSTEM_FIELDS.includes(k)) ignored.push(k);
    return '';
  });
  return { cols, ignored };
};

export const importCsv = async (def: CollectionDef, text: string, who: Who, write: boolean): Promise<ImportResult> => {
  const all = parseCsv(text);
  if (!all.length) throw new DataError(400, 'empty', 'The file has no rows.');
  const { cols, ignored } = columnsOf(def, all[0]);
  if (!cols.some((c) => c && c !== 'id')) throw new DataError(400, 'no_columns', 'No column of the file is a field of the collection (the first line names them).');
  const body = all.slice(1);
  if (body.length > CSV_IMPORT_MAX) throw new DataError(400, 'too_many', `${CSV_IMPORT_MAX} rows at most at a time.`);
  const byName = new Map(def.fields.map((f) => [f.name, f]));
  const out: ImportResult = { rows: body.length, created: 0, updated: 0, failed: 0, lines: [], ignored, written: write };
  const failed = (l: ImportLine) => {
    out.failed++;
    if (out.lines.length < 100) out.lines.push(l);
  };
  for (let i = 0; i < body.length; i++) {
    const line = i + 2;
    const data: { [k: string]: unknown } = {};
    let id: number | undefined;
    cols.forEach((c, j) => {
      const cell = body[i][j] ?? '';
      if (c === 'id') {
        if (cell.trim()) id = Number(cell.trim());
      } else if (c) data[c] = valueOf(byName.get(c)!, cell);
    });
    if (id !== undefined && !(Number.isInteger(id) && id > 0)) {
      failed({ line, message: 'id: not a number' });
      continue;
    }
    if (!write) {
      const r = checkRecord(def, data, id ? 'update' : 'create');
      if (!r.ok) failed({ line, id, errors: r.errors });
      else if (id) out.updated++;
      else out.created++;
      continue;
    }
    try {
      if (id) {
        await updateRecord(def, id, data, who);
        out.updated++;
      } else {
        await createRecord(def, data, who);
        out.created++;
      }
    } catch (e: any) {
      if (e instanceof DataError) failed({ line, id, errors: e.errors, message: e.errors ? undefined : e.message });
      else throw e;
    }
  }
  return out;
};
