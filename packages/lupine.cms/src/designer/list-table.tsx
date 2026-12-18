/** @jsxImportSource lupine.web */
// The lists of the admin (pages, collections, flows, steps): the DataTable of lupine.native.components, with titles
// that sort, pages of 20, 50 or 100 rows and, where there is room, a box to go to a page. The sort and the size of a
// page are kept in the browser for each list.

import { Column, DataTable, Sort, TableState } from 'lupine.native.components/table';

export type { Column };
export const LIST_SIZES = [20, 50, 100];

const KEY = 'cms.list.';
const kept = (id: string): { sort?: Sort; pageSize?: number } => {
  try {
    return JSON.parse(localStorage.getItem(KEY + id) || '{}') || {};
  } catch {
    return {};
  }
};
const keep = (id: string, s: TableState) => {
  try {
    localStorage.setItem(KEY + id, JSON.stringify({ sort: s.sort, pageSize: s.pageSize }));
  } catch {
    // no storage: only for now
  }
};

export const ListTable = <R,>(p: {
  /** the name its sort and page size are kept under */
  id: string;
  columns: Column<R>[];
  rows: () => readonly R[];
  rowKey?: (row: R) => string | number;
  onRowPress?: (row: R) => void;
  /** the row that is open (selected look) */
  active?: () => string | number | null | undefined;
  /** a list at the side: small rows, paging as 3 / 20, columns not resized */
  narrow?: boolean;
  empty?: string;
}) => {
  const k = kept(p.id);
  return (
    <DataTable
      columns={p.columns} rows={p.rows} rowKey={p.rowKey} onRowPress={p.onRowPress} active={p.active} empty={p.empty}
      sort={k.sort ?? null} pageSize={LIST_SIZES.includes(k.pageSize!) ? k.pageSize : LIST_SIZES[0]} pageSizes={LIST_SIZES}
      jump={!p.narrow} compactPaging={p.narrow} dense={p.narrow} resizable={!p.narrow}
      onChange={(s) => keep(p.id, s)} testID={`cms-list-${p.id}`}
    />
  );
};
