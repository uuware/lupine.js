import { Logger } from '../logger';
import { DbConfig } from '../../models/db-config';

// Instead, Boolean values are stored as integers 0 (false) and 1 (true).
//
// The values of insertObject / updateObject / the where objects are bound as parameters: strings, numbers, booleans,
// null, Date, Buffer. Anything else is refused (an Error), as these objects are often filled from a request: an array
// or an object from JSON must never change the SQL. SQL of the code goes in with dbExpression() (updateObject) and
// a list with dbIn() (where), which JSON can't make. The keys are column names (letters, digits, _ and one dot).
const DB_EXPRESSION = Symbol.for('lupine.db.expression');
const DB_IN = Symbol.for('lupine.db.in');

export type DbFieldExpressionProps = { expression?: string; exprssion?: string; params?: (string | number)[] };
export type DbFieldExprssionProps = DbFieldExpressionProps; // backward compatibility
export type DbInValue = { readonly values: (string | number)[] };

export type DbScalarValue = string | number | boolean | null | undefined | Date | Buffer;
export type DbFieldValueType = DbScalarValue | DbInValue;
export type DbFieldValue = { [key: string]: DbFieldValueType };
export type DbFieldExpression = { [key: string]: DbScalarValue | DbFieldExpressionProps };

/** SQL for a column of updateObject: `{ count: dbExpression('count + ?', [1]) }` (from the code only, never from a request) */
export const dbExpression = (expression: string, params?: (string | number)[]): DbFieldExpressionProps =>
  Object.freeze({ expression, params: params ? [...params] : undefined, [DB_EXPRESSION]: true });
/** a where value for any of the values: `{ id: dbIn([1, 2, 3]) }` (an empty list matches nothing) */
export const dbIn = (values: (string | number)[]): DbInValue => Object.freeze({ values: [...values], [DB_IN]: true });

export const isDbFieldExpression = (value: any): value is DbFieldExpressionProps => {
  return Boolean(value && typeof value === 'object' && value[DB_EXPRESSION] === true);
};
export const isDbFieldExprssion = isDbFieldExpression; // backward compatibility
export const isDbIn = (value: any): value is DbInValue => Boolean(value && typeof value === 'object' && value[DB_IN] === true);

export const isDbScalar = (value: any) =>
  value === null ||
  typeof value === 'string' ||
  typeof value === 'number' ||
  typeof value === 'bigint' ||
  typeof value === 'boolean' ||
  value instanceof Date ||
  Buffer.isBuffer(value) ||
  value instanceof Uint8Array;
const describeKey = (key: string) => JSON.stringify(String(key).substring(0, 40));

const logger = new Logger('db');

export class Db {
  type: string;
  tablePrefix: string;
  option: DbConfig;

  constructor(option: DbConfig) {
    if (!option || !option.type) {
      throw new Error('Invalid database configuration: type is required');
    }

    if (logger.isDebug()) {
      logger.debug(
        `init Db, type: ${option.type}, host: ${option.host}:${option.port}, user: ${option.user}, database: ${option.database}`
      );
    }

    this.option = option;
    this.type = option.type.trim().toLowerCase();
    this.tablePrefix = option.tablePrefix || 'tbl_';
  }

  public close(): Promise<void> | void {
    throw new Error('Method not implemented');
  }

  public connect(): Promise<void> | void {
    throw new Error('Method not implemented');
  }

  public async getAllTables(addCount = false): Promise<any> {
    throw new Error('Method not implemented');
  }

  public async getAllTableNames(): Promise<string[]> {
    const result = await this.getAllTables(false);
    return result.map((item: any) => item.name);
  }

  public async getTableInfo(table: string): Promise<any> {
    throw new Error('Method not implemented');
  }

  // Can be used like this: ORDER BY ${db.getRandomOrder()}
  // MySQL / MariaDB: RAND()
  // PostgreSQL, SQLite: RANDOM()
  // SQL Server: NEWID()
  // Oracle: DBMS_RANDOM.VALUE
  public getRandomOrder(): string {
    if (this.type === 'mysql' || this.type === 'mariadb') {
      return 'RAND()';
    }
    if (this.type === 'postgres' || this.type === 'sqlite') {
      return 'RANDOM()';
    }
    if (this.type === 'sqlserver' || this.type === 'mssql') {
      return 'NEWID()';
    }
    if (this.type === 'oracle') {
      return 'DBMS_RANDOM.VALUE';
    }
    throw new Error(`Unsupported database type: ${this.type}`);
  }

  // Can be used like this: SELECT ${db.getConcatSql('first_name', "' '", 'last_name')} AS full_name
  // MySQL / MariaDB / SQL Server: CONCAT(a, b, c)
  // SQLite / PostgreSQL / Oracle: (a || b || c)
  public getConcatSql(...fieldsOrStrings: string[]): string {
    if (fieldsOrStrings.length === 0) {
      return "''";
    }
    if (fieldsOrStrings.length === 1) {
      return fieldsOrStrings[0];
    }
    if (this.type === 'mysql' || this.type === 'mariadb' || this.type === 'sqlserver' || this.type === 'mssql') {
      return `CONCAT(${fieldsOrStrings.join(', ')})`;
    }
    // SQLite, PostgreSQL, Oracle: (a || b || c)
    return `(${fieldsOrStrings.join(' || ')})`;
  }

  // Returns standard UNIX timestamp in SECONDS as a pure integer number.
  //
  // NOTE on Difference from JS Date.now():
  // - JavaScript `Date.now()` returns MILLISECONDS (13 digits: e.g. 1755660000000).
  // - Standard database UNIX timestamp is in SECONDS (10 digits: Math.floor(Date.now() / 1000) e.g. 1755660000).
  //
  // MySQL / MariaDB: UNIX_TIMESTAMP()
  // SQLite: CAST(strftime('%s', 'now') AS INTEGER)
  // PostgreSQL: EXTRACT(EPOCH FROM NOW())::INTEGER
  // SQL Server: DATEDIFF(SECOND, '1970-01-01', GETUTCDATE())
  // Oracle: ((CAST(SYS_EXTRACT_UTC(SYSTIMESTAMP) AS DATE) - DATE '1970-01-01') * 86400)
  public getCurrentTimestampSql(): string {
    if (this.type === 'mysql' || this.type === 'mariadb') {
      return 'UNIX_TIMESTAMP()';
    }
    if (this.type === 'sqlite') {
      return "CAST(strftime('%s', 'now') AS INTEGER)";
    }
    if (this.type === 'postgres') {
      return 'EXTRACT(EPOCH FROM NOW())::INTEGER';
    }
    if (this.type === 'sqlserver' || this.type === 'mssql') {
      return "DATEDIFF(SECOND, '1970-01-01', GETUTCDATE())";
    }
    if (this.type === 'oracle') {
      return "((CAST(SYS_EXTRACT_UTC(SYSTIMESTAMP) AS DATE) - DATE '1970-01-01') * 86400)";
    }
    return 'UNIX_TIMESTAMP()';
  }

  // Null Value Replacement:
  // Standard ANSI SQL `COALESCE(expr, default_val)` (e.g. `COALESCE(price, 0)`)
  // is universally supported across ALL databases (MySQL, SQLite, PostgreSQL, SQL Server, Oracle).
  // Use `COALESCE(...)` directly in your SQL without engine-specific functions like IFNULL, ISNULL, or NVL.

  /**
   * A name of a table or column quoted for the database, for names of the code: a text with ( ) or a space is taken as an
   * expression and stays as it is. Never for what a request sends (there: a list of the names you allow).
   */
  public escapeId(field: string): string {
    if (!field || field === '*') {
      return field;
    }
    if (field.includes('(') || field.includes(')') || /\s/.test(field)) {
      return field;
    }
    if (field.startsWith('`') || field.startsWith('[') || field.startsWith('"')) {
      return field;
    }
    if (field.includes('.')) {
      return field
        .split('.')
        .map((part) => this.escapeId(part))
        .join('.');
    }
    if (this.type === 'sqlserver' || this.type === 'mssql') {
      return `[${field.replace(/]/g, ']]')}]`;
    }
    if (this.type === 'oracle' || this.type === 'postgres') {
      return `"${field.replace(/"/g, '""')}"`;
    }
    return `\`${field.replace(/`/g, '``')}\``;
  }

  /** a key of insertObject / updateObject / a where object: a column name only (it may come from a request) */
  protected escapeColumn(key: string): string {
    if (!/^[A-Za-z_][A-Za-z0-9_$]*(\.[A-Za-z_][A-Za-z0-9_$]*)?$/.test(key)) {
      throw new Error(`db: ${describeKey(key)} is not a column name`);
    }
    return this.escapeId(key);
  }
  protected bindValue(key: string, value: any): any {
    if (!isDbScalar(value)) {
      throw new Error(`db: the value of ${describeKey(key)} is not a string, number, boolean or null` + (Array.isArray(value) ? ' (a list: dbIn)' : ''));
    }
    return typeof value === 'boolean' ? (value ? 1 : 0) : value;
  }

  public async transaction<T>(callback: (trx: Db) => Promise<T>): Promise<T> {
    throw new Error('Method not implemented');
  }

  /**
   * Rewrites positional `?` placeholders without touching quoted SQL literals, comments or
   * SQL Server bracketed identifiers. Driver-specific bind syntax is supplied
   * by the replacer.
   */
  protected replaceQuestionMarkPlaceholders(sql: string, replacer: (index: number) => string): string {
    let result = '';
    let index = 0;
    let quote = '';
    const backslash = this.backslashEscapes();

    for (let i = 0; i < sql.length; i++) {
      const char = sql[i];
      const comment = quote ? '' : sql.startsWith('--', i) ? '\n' : sql.startsWith('/*', i) ? '*/' : '';
      if (comment) {
        const end = sql.indexOf(comment, i + 2);
        const stop = end < 0 ? sql.length : end + comment.length;
        result += sql.slice(i, stop);
        i = stop - 1;
        continue;
      }

      if (quote) {
        result += char;
        if (char === quote) {
          if (sql[i + 1] === quote) {
            result += sql[++i];
          } else {
            quote = '';
          }
        } else if (backslash && char === '\\' && i + 1 < sql.length) {
          result += sql[++i];
        }
        continue;
      }

      if (char === "'" || char === '"' || char === '`') {
        quote = char;
        result += char;
        continue;
      }
      if (char === '[') {
        quote = ']';
        result += char;
        continue;
      }
      if (char === '?') {
        result += replacer(index++);
      } else {
        result += char;
      }
    }

    return result;
  }

  /** in a quoted text \\' is a quote (MySQL); elsewhere a backslash is a character like others: 'C:\\' */
  protected backslashEscapes(): boolean {
    return this.type === 'mysql' || this.type === 'mariadb';
  }

  protected nativeQuery(sql: string, params?: any, isSelect?: boolean): Promise<any> {
    throw new Error('Method not implemented');
  }

  public async truncateTable(tableName: string): Promise<any> {
    throw new Error('Method not implemented');
  }

  public async select<T = any>(sql: string, params?: any): Promise<T[]> {
    const fixedSql = this.replacePrefix(sql);
    return (await this.nativeQuery(fixedSql, params, true)) as T[];
  }

  public async execute(sql: string, params?: any): Promise<any> {
    const fixedSql = this.replacePrefix(sql);
    return await this.nativeQuery(fixedSql, params, false);
  }

  public replacePrefix(sql: string, fromPrefix = '$__'): string {
    if (!sql || !sql.includes(fromPrefix)) {
      return sql;
    }

    let quoteChar = '';
    const n = sql.length;
    let startPos = 0;
    let literal = '';

    while (startPos < n) {
      const ip = sql.indexOf(fromPrefix, startPos);
      if (ip < 0) {
        break;
      }

      // Find the next string literal quote (' or ")
      let j = sql.indexOf("'", startPos);
      const k = sql.indexOf('"', startPos);
      if (k >= 0 && (k < j || j < 0)) {
        quoteChar = '"';
        j = k;
      } else {
        quoteChar = "'";
      }

      if (j < 0) {
        j = n;
      }

      // Replace fromPrefix outside string literal quotes (including inside backticks ``)
      literal += sql.substring(startPos, j).split(fromPrefix).join(this.tablePrefix);
      startPos = j;

      j = startPos + 1;
      if (j >= n) {
        break;
      }

      // Quote comes first, find matching closing quote (handling escaping)
      while (true) {
        const closeIdx = sql.indexOf(quoteChar, j);
        if (closeIdx < 0) {
          break;
        }
        let l = closeIdx - 1;
        let escaped = false;
        while (this.backslashEscapes() && l >= 0 && sql.charAt(l) === '\\') {
          l--;
          escaped = !escaped;
        }
        if (escaped) {
          j = closeIdx + 1;
          continue;
        }
        j = closeIdx;
        break;
      }

      if (j < 0 || j >= n) {
        // No matching end quote found, append rest as-is
        literal += sql.substring(startPos);
        startPos = n;
        break;
      }

      // Append quoted literal as-is (without prefix replacement)
      literal += sql.substring(startPos, j + 1);
      startPos = j + 1;
    }

    if (startPos < n) {
      literal += sql.substring(startPos, n);
    }
    return literal;
  }

  /**
   * The WHERE of a where object. A key whose value is undefined is left out (an optional filter), but never all of
   * them: { id: req.id } without an id would match every row (an Error). strict (updateObject / deleteObject): no
   * value may be undefined, as a condition left out would change rows that it should keep out, and there is one at
   * least (all rows: { all: true }). strict 'one' (selectOneRow / selectOneResult): none undefined (another row would come).
   */
  protected buildWhereClause(whereFieldValues?: DbFieldValue, strict: boolean | 'one' = false): { whereSql: string; params: any[] } {
    if (!whereFieldValues || Object.keys(whereFieldValues).length === 0) {
      if (strict === true) throw new Error('db: a where object without a condition would change every row (all of them: { all: true })');
      return { whereSql: '', params: [] };
    }
    const missing = Object.keys(whereFieldValues).filter((key) => whereFieldValues[key] === undefined);
    if (missing.length && (strict || missing.length === Object.keys(whereFieldValues).length)) {
      throw new Error(`db: the where value of ${missing.map(describeKey).join(', ')} is undefined (a value that is missing would match other rows)`);
    }
    const clauses: string[] = [];
    const params: any[] = [];

    for (const [key, rawValue] of Object.entries(whereFieldValues)) {
      if (rawValue === undefined) {
        continue;
      }
      const escapedKey = this.escapeColumn(key);
      if (rawValue === null) {
        clauses.push(`${escapedKey} IS NULL`);
      } else if (isDbIn(rawValue)) {
        if (rawValue.values.length === 0) {
          clauses.push('1 = 0');
        } else {
          clauses.push(`${escapedKey} IN (${rawValue.values.map(() => '?').join(', ')})`);
          params.push(...rawValue.values.map((v) => this.bindValue(key, v)));
        }
      } else {
        clauses.push(`${escapedKey} = ?`);
        params.push(this.bindValue(key, rawValue));
      }
    }

    const whereSql = clauses.length > 0 ? ' WHERE ' + clauses.join(' AND ') : '';
    return { whereSql, params };
  }

  protected selectBaseSql(table: string, fields?: string[], whereFieldValues?: DbFieldValue, orderSql?: string, one = false) {
    table = this.replacePrefix(table);
    let sql = 'SELECT ';
    if (fields && fields.length > 0) {
      sql += fields.map((f) => this.escapeId(f.trim())).join(', ');
    } else {
      sql += '*';
    }

    sql += ' FROM ' + table;
    const { whereSql, params } = this.buildWhereClause(whereFieldValues, one ? 'one' : false);
    sql += whereSql;
    if (orderSql) {
      sql += ' ORDER BY ' + orderSql;
    }
    return { sql, params };
  }

  public async selectObject<T = any>(
    table: string,
    fields?: string[],
    whereFieldValues?: DbFieldValue,
    orderSql?: string,
    limit?: number,
    offset?: number
  ): Promise<T[]> {
    const base = this.selectBaseSql(table, fields, whereFieldValues, orderSql);
    if (this.type === 'sqlserver' || this.type === 'mssql' || this.type === 'oracle') {
      const off = typeof offset === 'number' && Math.floor(offset) >= 0 ? Math.floor(offset) : 0;
      const lim = Math.floor(Number(limit));
      if (lim > 0) {
        if (!orderSql) {
          base.sql += ' ORDER BY (SELECT NULL)';
        }
        base.sql += ` OFFSET ${off} ROWS FETCH NEXT ${lim} ROWS ONLY`;
      } else if (off > 0) {
        if (!orderSql) {
          base.sql += ' ORDER BY (SELECT NULL)';
        }
        base.sql += ` OFFSET ${off} ROWS`;
      }
    } else {
      const lim = Math.floor(Number(limit));
      if (lim > 0) {
        base.sql += ' LIMIT ' + lim;
      }
      const off = Math.floor(Number(offset));
      if (typeof offset === 'number' && off >= 0) {
        base.sql += ' OFFSET ' + off;
      }
    }
    return (await this.select<T>(base.sql, base.params)) as T[];
  }

  public async selectOneRow<T = any>(
    table: string,
    fields?: string[],
    whereFieldValues?: DbFieldValue,
    orderSql?: string,
    offset?: number
  ): Promise<T | undefined> {
    if (whereFieldValues) this.buildWhereClause(whereFieldValues, 'one');
    const result = await this.selectObject<T>(table, fields, whereFieldValues, orderSql, 1, offset);
    if (result && Array.isArray(result) && result.length > 0) {
      return result[0];
    }
    return undefined;
  }

  public async selectOneResult<T = any>(
    table: string,
    field: string,
    whereFieldValues?: DbFieldValue
  ): Promise<T | undefined> {
    const base = this.selectBaseSql(table, [field], whereFieldValues, undefined, true);
    const result = await this.select(base.sql, base.params);
    if (result && Array.isArray(result) && result.length > 0) {
      return result[0][Object.keys(result[0])[0]] as T;
    }
    return undefined;
  }

  // return ids / resultSet
  public async insertObject(table: string, fieldValues: DbFieldValue): Promise<any> {
    table = this.replacePrefix(table);
    const keys = Object.keys(fieldValues).filter((key) => fieldValues[key] !== undefined);
    const escapedFields = keys.map((key) => this.escapeColumn(key));
    const placeholders = Array(keys.length).fill('?').join(', ');
    const sql = `INSERT INTO ${table} (${escapedFields.join(', ')}) VALUES (${placeholders})`;
    const params = keys.map((key) => this.bindValue(key, fieldValues[key]));
    return await this.execute(sql, params);
  }

  /** changes the rows of the where object; every row only with { all: true } (and no condition) */
  public async updateObject(table: string, updateFieldValues: DbFieldExpression, whereFieldValues?: DbFieldValue, options?: { all?: boolean }): Promise<any> {
    table = this.replacePrefix(table);
    const fields = Object.keys(updateFieldValues).filter((field) => updateFieldValues[field] !== undefined);
    const setClauseParts: string[] = [];
    const params: any[] = [];

    for (const field of fields) {
      const value = updateFieldValues[field];
      const escapedField = this.escapeColumn(field);

      // expression: dbExpression() of the code
      if (isDbFieldExpression(value)) {
        const expr = value.expression || value.exprssion || '';
        setClauseParts.push(`${escapedField} = ${expr}`);
        if (value.params) params.push(...value.params);
      } else if (value === null) {
        setClauseParts.push(`${escapedField} = NULL`);
      } else {
        setClauseParts.push(`${escapedField} = ?`);
        params.push(this.bindValue(field, value));
      }
    }

    if (setClauseParts.length === 0) throw new Error('db: nothing to update');
    let sql = `UPDATE ${table} SET ${setClauseParts.join(', ')}`;
    const { whereSql, params: whereParams } = options?.all && !Object.keys(whereFieldValues || {}).length ? { whereSql: '', params: [] } : this.buildWhereClause(whereFieldValues, true);
    sql += whereSql;
    params.push(...whereParams);

    return await this.execute(sql, params);
  }

  /** deletes the rows of the where object; every row only with { all: true } (and no condition) */
  public async deleteObject(table: string, whereFieldValues: DbFieldValue, options?: { all?: boolean }): Promise<any> {
    table = this.replacePrefix(table);
    let sql = 'DELETE FROM ' + table;
    const { whereSql, params } = options?.all && !Object.keys(whereFieldValues || {}).length ? { whereSql: '', params: [] } : this.buildWhereClause(whereFieldValues, true);
    sql += whereSql;
    return await this.execute(sql, params);
  }

  public async testConnection(): Promise<boolean> {
    try {
      const result = await this.select('SELECT 1 as result');
      return Boolean(result && result.length > 0);
    } catch (error) {
      return false;
    }
  }
}
