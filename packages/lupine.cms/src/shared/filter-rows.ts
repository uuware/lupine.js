// A filter as rows (a field, how, a value; all of them or any of them), and back: what the designer's filter editor
// shows. A filter that rows can't show (nested, _not, _nin) is null: it is edited as JSON.

import type { Filter } from './collections';
import { isBind, isObject } from './model';

export type Op = '_eq' | '_neq' | '_lt' | '_lte' | '_gt' | '_gte' | '_contains' | '_starts' | '_ends' | '_in' | '_null' | '_nnull';
export interface Cond {
  field: string;
  op: Op;
  value: unknown;
}

const ROW_OPS = new Set(['_eq', '_neq', '_lt', '_lte', '_gt', '_gte', '_contains', '_starts', '_ends', '_in', '_null']);

/** the rows of a filter; null: rows can't show it */
export const rowsOf = (f: unknown): { any: boolean; rows: Cond[] } | null => {
  if (f === undefined || f === null) return { any: false, rows: [] };
  if (!isObject(f)) return null;
  const condsOf = (field: string, v: unknown): Cond[] | null => {
    if (field.startsWith('_')) return null;
    // a value, or a binding
    if (!isObject(v) || isBind(v)) return [{ field, op: '_eq', value: v }];
    const out: Cond[] = [];
    for (const [op, x] of Object.entries(v)) {
      if (!ROW_OPS.has(op)) return null;
      out.push(op === '_null' ? { field, op: x ? '_null' : '_nnull', value: true } : { field, op: op as Op, value: x });
    }
    return out.length ? out : null;
  };
  const keys = Object.keys(f);
  if (keys.length === 1 && keys[0] === '_or' && Array.isArray((f as any)._or)) {
    const rows: Cond[] = [];
    for (const part of (f as any)._or) {
      if (!isObject(part) || Object.keys(part).length !== 1) return null;
      const k = Object.keys(part)[0];
      const c = condsOf(k, (part as any)[k]);
      if (!c || c.length !== 1) return null;
      rows.push(c[0]);
    }
    return { any: true, rows };
  }
  const rows: Cond[] = [];
  for (const k of keys) {
    const c = condsOf(k, (f as any)[k]);
    if (!c) return null;
    rows.push(...c);
  }
  return { any: false, rows };
};

const condOf = (c: Cond): unknown => (c.op === '_eq' ? c.value : c.op === '_null' ? { _null: true } : c.op === '_nnull' ? { _null: false } : { [c.op]: c.value });
const asOps = (v: unknown): { [op: string]: unknown } => (isObject(v) && !isBind(v) ? (v as { [op: string]: unknown }) : { _eq: v });

/** the filter of rows (none: all records) */
export const filterOf = (any: boolean, rows: Cond[]): Filter | undefined => {
  const ok = rows.filter((r) => r.field);
  if (!ok.length) return undefined;
  if (any && ok.length > 1) return { _or: ok.map((r) => ({ [r.field]: condOf(r) })) };
  const out: Filter = {};
  for (const r of ok) {
    const c = condOf(r);
    // two conditions on one field: { _gt: 1, _lt: 9 }
    out[r.field] = r.field in out ? { ...asOps(out[r.field]), ...asOps(c) } : c;
  }
  return out;
};
