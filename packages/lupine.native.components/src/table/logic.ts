// Sorting, filtering and paging of rows.

export type Sort = { key: string; dir: 'asc' | 'desc' } | null;

export interface ColumnLogic<R> {
  key: string;
  /** what is sorted, searched and shown; default row[key] */
  value?: (row: R) => unknown;
  compare?: (a: R, b: R) => number;
  searchable?: boolean;
}

export const cellValue = <R>(row: R, c: ColumnLogic<R>): unknown => (c.value ? c.value(row) : (row as any)[c.key]);

export const cellText = (v: unknown): string => {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : v.toISOString().slice(0, 10);
  if (typeof v === 'boolean') return v ? '✓' : '';
  return String(v);
};

/** a2 before a10; the same on every platform (Intl isn't) */
export const compareText = (a: string, b: string): number => {
  const [x, y] = [a.toLowerCase().match(/\d+|\D+/g) || [], b.toLowerCase().match(/\d+|\D+/g) || []];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const n = Number(x[i]) - Number(y[i]);
    if (n) return n;
    if (Number.isNaN(n) && x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  }
  return x.length - y.length;
};
const empty = (v: unknown) => v === null || v === undefined || v === '' || Number.isNaN(v);

/** empty values are last */
export const compareValues = (a: unknown, b: unknown): number => {
  if (empty(a) || empty(b)) return Number(empty(a)) - Number(empty(b));
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  return compareText(String(a), String(b));
};

/** stable; empty values are last in both directions */
export const sortRows = <R>(rows: readonly R[], columns: readonly ColumnLogic<R>[], sort: Sort): readonly R[] => {
  const c = sort && columns.find((x) => x.key === sort.key);
  if (!sort || !c) return rows;
  const sign = sort.dir === 'desc' ? -1 : 1;
  const values = rows.map((row, i) => ({ row, i, v: cellValue(row, c) }));
  values.sort((x, y) => (c.compare ? c.compare(x.row, y.row) * sign : compareValues(x.v, y.v) * (empty(x.v) || empty(y.v) ? 1 : sign)) || x.i - y.i);
  return values.map((x) => x.row);
};

const fold = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');

/** rows in which every word of the query occurs, and whose cells have the wanted values */
export const filterRows = <R>(rows: readonly R[], columns: readonly ColumnLogic<R>[], query: string, filters: { [key: string]: string } = {}): readonly R[] => {
  const words = fold(query.trim()).split(/\s+/).filter(Boolean);
  const marked = columns.filter((c) => c.searchable);
  const searched = marked.length ? marked : columns.filter((c) => c.searchable !== false);
  const wanted = columns.filter((c) => c.key in filters);
  if (!words.length && !wanted.length) return rows;
  return rows.filter((row) => {
    if (wanted.some((c) => cellText(cellValue(row, c)) !== filters[c.key])) return false;
    const text = words.length ? searched.map((c) => fold(cellText(cellValue(row, c)))).join('\n') : '';
    return words.every((w) => text.includes(w));
  });
};

/** pages from 1; pageSize 0: one page */
export const pageOf = (total: number, page: number, pageSize: number) => {
  const pages = pageSize ? Math.max(1, Math.ceil(total / pageSize)) : 1;
  const p = Math.min(Math.max(1, page), pages);
  const from = (p - 1) * pageSize;
  return { page: p, pages, from, to: pageSize ? Math.min(total, from + pageSize) : total };
};

/** none -> ascending -> descending -> none */
export const nextSort = (sort: Sort, key: string): Sort => (sort?.key !== key ? { key, dir: 'asc' } : sort.dir === 'asc' ? { key, dir: 'desc' } : null);

/** Widths of the columns: the given ones, the others share what is left. */
export const columnWidths = (columns: readonly { width?: number; minWidth?: number; flex?: number }[], total: number): number[] => {
  const min = (c: { minWidth?: number }) => c.minWidth ?? 90;
  const left = total - columns.reduce((sum, c) => sum + (c.width ?? 0), 0);
  let open = columns.filter((c) => !c.width);
  let rest = left;
  // those that would get less than their minimum get that, the others share the remainder
  for (;;) {
    const share = rest / Math.max(1, open.reduce((sum, c) => sum + (c.flex ?? 1), 0));
    const small = open.filter((c) => share * (c.flex ?? 1) < min(c));
    if (!small.length) return columns.map((c) => c.width ?? (open.includes(c) ? Math.floor(share * (c.flex ?? 1)) : min(c)));
    open = open.filter((c) => !small.includes(c));
    rest -= small.reduce((sum, c) => sum + min(c), 0);
  }
};

// ---- tree rows

export type RowKey = string | number;
export interface TreeEntry<R> {
  row: R;
  key: RowKey;
  /** 0: a row of the top */
  depth: number;
  /** it has rows below it */
  kids: boolean;
  /** they are shown */
  open: boolean;
}

/**
 * The rows that are shown of a tree, in order. arrange: sorts each level. match: only the rows that match and those
 * above them, which are open (the others stay as they are).
 */
export const treeRows = <R>(
  rows: readonly R[],
  o: { childRows: (row: R) => readonly R[] | undefined | null; keyOf: (row: R) => RowKey; open: ReadonlySet<RowKey>; arrange?: (rows: readonly R[]) => readonly R[]; match?: (row: R) => boolean },
): TreeEntry<R>[] => {
  const walk = (list: readonly R[], depth: number): TreeEntry<R>[] => {
    const out: TreeEntry<R>[] = [];
    for (const row of o.arrange ? o.arrange(list) : list) {
      const key = o.keyOf(row);
      const kids = o.childRows(row) || [];
      const below = kids.length && (o.match || o.open.has(key)) ? walk(kids, depth + 1) : [];
      if (o.match && !below.length && !o.match(row)) continue;
      out.push({ row, key, depth, kids: kids.length > 0, open: below.length > 0 || (!o.match && kids.length > 0 && o.open.has(key)) }, ...below);
    }
    return out;
  };
  return walk(rows, 0);
};
