// What the table of a collection is like against its definition (api/tables.ts works it out; the designer shows it).

export type ProblemKind = 'no_table' | 'missing' | 'extra' | 'type' | 'values' | 'no_index' | 'extra_index' | 'rename';

/** a difference between the table and the definition */
export interface TableProblem {
  kind: ProblemKind;
  /** the field (or the column of the table) */
  name: string;
  /** rename: the column it is now */
  from?: string;
  /** the type of the definition / of the table */
  expected?: string;
  actual?: string;
  /** records with a value in the column (a column that would go) */
  filled?: number;
  /** values that don't fit the field (they would be empty after a change) */
  unfit?: number;
  /** a unique field with values that are there more than once (no unique index until they differ) */
  repeated?: boolean;
  /** the change loses no data and can be done (fix) */
  safe: boolean;
  /** the SQL of the change, for this database (to run by hand) */
  sql: string[];
}

export interface TableCheck {
  /** the table's name in the database */
  table: string;
  db: 'sqlite' | 'mysql' | 'postgres';
  exists: boolean;
  count: number;
  columns: { name: string; type: string }[];
  problems: TableProblem[];
}

/** what a rebuild of the table does */
export interface RebuildPlan {
  count: number;
  /** fields whose values are copied as they are */
  kept: string[];
  /** fields of another type: their values converted, those that don't fit lost */
  converted: { name: string; unfit: number }[];
  /** columns of the table that are not fields: their values lost (they stay in the backup) */
  lost: { name: string; filled: number }[];
  /** fields the table doesn't have: empty */
  added: string[];
  /** unique fields whose values repeat: no rebuild until they differ */
  repeated: string[];
}

/** a change of a saved definition that waits for Apply (the table follows then) */
export interface PendingChange {
  kind: 'add' | 'drop' | 'rename' | 'change';
  name: string;
  /** rename: the name it had */
  from?: string;
}
