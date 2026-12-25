import { Db } from './db';

export type DbColumn = { name: string; type: string; pk: boolean; nullable: boolean };
export type DbTable = { name: string; columns: DbColumn[]; /** primary key (MySQL, SQLite) or rowid; [] = rows can't be addressed */ key: string[] };

/** a table by its exact name (names always come from the database, never from a request) with its columns and key */
export const getDbTable = async (db: Db, name: string): Promise<DbTable | null> => {
  if (!name || !(await db.getAllTableNames()).includes(name)) return null;
  const rows: any[] = (await db.getTableInfo(name)) || [];
  const columns = rows.map((c) => ({
    name: String(c.name),
    type: String(c.type || ''),
    pk: Number(c.pk || 0) > 0,
    nullable: c.notnull !== undefined ? !c.notnull : !/^n/i.test(String(c.is_nullable ?? 'y')),
  }));
  let key = columns.filter((c) => c.pk).map((c) => c.name);
  if (!key.length && db.type === 'sqlite' && !columns.some((c) => c.name.toLowerCase() === 'rowid')) {
    const ok = await db.select('SELECT rowid FROM ' + db.escapeId(name) + ' LIMIT 1').then(
      () => true,
      () => false // WITHOUT ROWID, virtual
    );
    if (ok) key = ['rowid'];
  }
  return { name, columns, key };
};

export const keyColumn = (db: Db, table: DbTable, key: string) =>
  key === 'rowid' && !table.columns.some((c) => c.name === 'rowid') ? 'rowid' : db.escapeId(key);

/** values for JSON: bytes as { $base64 }, bigint as a number or text, dates as ISO */
export const dbValueToJson = (v: unknown): unknown =>
  v instanceof Uint8Array
    ? { $base64: Buffer.from(v).toString('base64') }
    : typeof v === 'bigint'
      ? Number.isSafeInteger(Number(v))
        ? Number(v)
        : String(v)
      : v instanceof Date
        ? v.toISOString()
        : v;

export const jsonToDbValue = (v: any): any =>
  v === undefined
    ? null
    : typeof v === 'boolean'
      ? Number(v)
      : v && typeof v === 'object'
        ? typeof v.$base64 === 'string'
          ? Buffer.from(v.$base64, 'base64')
          : JSON.stringify(v)
        : v;

/** LIMIT / OFFSET of the dialect; needs an ORDER BY */
export const pageSql = (db: Db, limit: number, offset: number) => {
  // (into the SQL as they are: whole numbers only)
  const whole = (n: number) => Math.max(0, Math.floor(Number(n)) || 0);
  return db.type === 'sqlserver' || db.type === 'mssql' || db.type === 'oracle'
    ? ` OFFSET ${whole(offset)} ROWS FETCH NEXT ${Math.max(1, whole(limit))} ROWS ONLY`
    : ` LIMIT ${whole(limit)} OFFSET ${whole(offset)}`;
};

export const orderByKey = (db: Db, table: DbTable) =>
  ' ORDER BY ' +
  (table.key.length
    ? table.key.map((k) => keyColumn(db, table, k)).join(', ')
    : db.type === 'sqlserver' || db.type === 'mssql'
      ? '(SELECT NULL)'
      : '1');
