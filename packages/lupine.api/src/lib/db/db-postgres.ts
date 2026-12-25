import { Logger } from '../logger';
import { Db } from './db';
import { DbConfig } from '../../models/db-config';

const logger = new Logger('db-postgres');

let pgModule: any;
function getPgModule() {
  if (!pgModule) {
    try {
      pgModule = require('pg');
    } catch (e: any) {
      throw new Error('The "pg" package is required for PostgreSQL database support. Please install it using "npm install pg".');
    }
  }
  return pgModule;
}

// what the other databases give: numbers for BIGINT (COUNT, SUM) and NUMERIC, text for dates and times
const INT8 = 20;
const NUMERIC = 1700;
const AS_TEXT = new Set([1082, 1083, 1114, 1184, 1266]); // date, time, timestamp, timestamptz, timetz
const toNumber = (v: string) => {
  const n = Number(v);
  return Number.isFinite(n) && (Number.isSafeInteger(n) || !/^-?\d+$/.test(v)) ? n : v;
};
const pgTypes = {
  getTypeParser(oid: number, format?: string) {
    if (format !== 'binary') {
      if (oid === INT8 || oid === NUMERIC) return toNumber;
      if (AS_TEXT.has(oid)) return (v: string) => v;
    }
    return getPgModule().types.getTypeParser(oid, format);
  },
};

/**
 * The SQL of the code for PostgreSQL: `?` → $1, $2 …; `name` → "name"; LIKE → ILIKE (no case, as MySQL and SQLite).
 * Quoted text ('…', E'…', "…", $$…$$) and comments are kept as they are.
 */
export const toPostgresSql = (sql: string): string => {
  let out = '';
  let n = 0;
  const len = sql.length;
  for (let i = 0; i < len; ) {
    const c = sql[i];
    if (c === "'" || c === '"') {
      // E'it\\'s': a backslash takes the next character with it
      const escapes = c === "'" && /(?:^|[^A-Za-z0-9_$])E$/i.test(out.slice(-2));
      let j = i + 1;
      while (j < len) {
        if (escapes && sql[j] === '\\') j += 2;
        else if (sql[j] === c) {
          if (sql[j + 1] === c) j += 2;
          else break;
        } else j++;
      }
      out += sql.slice(i, j + 1);
      i = j + 1;
    } else if (c === '`') {
      const j = sql.indexOf('`', i + 1);
      const end = j < 0 ? len : j;
      out += '"' + sql.slice(i + 1, end).replace(/"/g, '""') + '"';
      i = end + 1;
    } else if (c === '-' && sql[i + 1] === '-') {
      const j = sql.indexOf('\n', i);
      const end = j < 0 ? len : j;
      out += sql.slice(i, end);
      i = end;
    } else if (c === '/' && sql[i + 1] === '*') {
      const j = sql.indexOf('*/', i + 2);
      const end = j < 0 ? len : j + 2;
      out += sql.slice(i, end);
      i = end;
    } else if (c === '$' && /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/.test(sql.slice(i))) {
      const tag = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i))![0];
      const j = sql.indexOf(tag, i + tag.length);
      const end = j < 0 ? len : j + tag.length;
      out += sql.slice(i, end);
      i = end;
    } else if (c === '?') {
      out += '$' + ++n;
      i++;
    } else if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < len && /[A-Za-z0-9_$]/.test(sql[j])) j++;
      const word = sql.slice(i, j);
      out += word.toUpperCase() === 'LIKE' && !out.trimEnd().endsWith('.') ? 'ILIKE' : word;
      i = j;
    } else {
      out += c;
      i++;
    }
  }
  return out;
};

const isInsert = (sql: string) => /^\s*INSERT\b/i.test(sql) && !/\bRETURNING\b/i.test(sql);

const bindParams = (params: any): any[] | undefined => {
  if (params === undefined || params === null) return undefined;
  const list = Array.isArray(params) ? params : [params];
  return list.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));
};

/** an INSERT / UPDATE / DELETE as the other databases answer it: [{ changes, affectedRows, insertId }] */
const runResult = (r: any) => {
  const first = r?.rows?.[0];
  const id = first && typeof first.id === 'number' ? first.id : undefined;
  const count = r?.rowCount ?? 0;
  return [{ changes: count, affectedRows: count, lastInsertRowid: id, insertId: id, id }];
};

/** the table of an INSERT that gives the id itself (an import, a copy): its name as written, else '' */
const ownIdTable = (sql: string) => {
  const m = /^\s*INSERT\s+INTO\s+("(?:[^"]|"")+"|[\w$.]+)\s*\(([^)]*)\)/i.exec(sql);
  return m && m[2].split(',').some((c) => c.trim().replace(/^"|"$/g, '').toLowerCase() === 'id') ? m[1] : '';
};

const query = async (client: any, sql: string, params: any, isSelect: boolean, where: string) => {
  let text = toPostgresSql(sql);
  if (!isSelect && isInsert(text)) text = text.replace(/;\s*$/, '') + ' RETURNING *';
  try {
    const r = await client.query(text, bindParams(params));
    // ids given by the INSERT: the sequence of an identity id goes past them (else the next new row takes one of them)
    const own = !isSelect ? ownIdTable(text) : '';
    if (own) {
      const seq = (await client.query(`SELECT pg_get_serial_sequence($1, 'id') AS s`, [own])).rows[0]?.s;
      if (seq) await client.query(`SELECT setval($1, m) FROM (SELECT MAX("id") AS m FROM ${own}) x WHERE m IS NOT NULL`, [seq]);
    }
    const rows = isSelect ? r.rows : runResult(r);
    if (logger.isDebug()) logger.debug(`${where}:`, text, ', result count:', isSelect ? rows.length : r.rowCount);
    return rows;
  } catch (err: any) {
    logger.error('PostgreSQL query failed:', err?.message || String(err));
    throw err;
  }
};

const tablesSql = `
  SELECT t.table_name AS name, t.table_name AS tbl_name, t.table_schema AS schema_name, t.table_type AS type,
    c.reltuples::BIGINT AS row_count, pg_total_relation_size(c.oid) AS data_length
  FROM information_schema.tables t
  LEFT JOIN pg_class c ON c.relname = t.table_name AND c.relnamespace = to_regnamespace(t.table_schema)
  WHERE t.table_schema = current_schema()
  ORDER BY t.table_name`;
const columnsSql = `
  SELECT c.column_name AS name, c.data_type AS type, c.is_nullable, c.column_default AS default_value,
    CASE WHEN k.column_name IS NULL THEN 0 ELSE 1 END AS pk, c.character_maximum_length AS max_length,
    c.numeric_precision, c.numeric_scale
  FROM information_schema.columns c
  LEFT JOIN information_schema.table_constraints t
    ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.constraint_type = 'PRIMARY KEY'
  LEFT JOIN information_schema.key_column_usage k
    ON k.constraint_name = t.constraint_name AND k.table_schema = c.table_schema AND k.column_name = c.column_name
  WHERE c.table_schema = current_schema() AND c.table_name = ?
  ORDER BY c.ordinal_position`;

export class DbPostgresTransaction extends Db {
  private client: any;

  constructor(option: DbConfig, client: any) {
    super(option);
    this.type = 'postgres';
    this.client = client;
  }

  public async nativeQuery(sql: string, params?: any, isSelect: boolean = true): Promise<any> {
    return query(this.client, sql, params, isSelect, 'trx query');
  }

  public async truncateTable(tableName: string): Promise<any> {
    return this.execute(`TRUNCATE TABLE ${this.escapeId(this.replacePrefix(tableName))} RESTART IDENTITY`);
  }

  public async getTableCount(tableName: string): Promise<number> {
    const result = await this.select(`SELECT COUNT(*) AS c FROM ${this.escapeId(this.replacePrefix(tableName))}`);
    return result && result[0] ? Number(result[0].c) : 0;
  }
}

/**
 * PostgreSQL (DB_TYPE=postgres): the same SQL as for the other databases (`?`, `name`, LIKE without case); an INSERT
 * gives the new id (RETURNING); BIGINT and NUMERIC come as numbers, dates and times as text.
 */
export class DbPostgres extends Db {
  pool: any;

  constructor(option: DbConfig) {
    super(option);
    this.type = 'postgres';
    const pg = getPgModule();
    const pc = option.postgresConfig || {};
    this.pool = new pg.Pool({
      ...(pc.connectionString
        ? { connectionString: pc.connectionString }
        : {
            host: option.host || '127.0.0.1',
            port: option.port || 5432,
            user: option.user || 'postgres',
            password: option.password || '',
            database: option.database || undefined,
          }),
      max: option.poolMax ?? 5,
      connectionTimeoutMillis: option.connectionTimeout ?? 10000,
      idleTimeoutMillis: pc.idleTimeoutMillis ?? 30000,
      ssl: pc.ssl,
      types: pgTypes,
    });
    if (pc.schema) {
      const schema = this.escapeId(pc.schema);
      this.pool.on('connect', (client: any) => {
        client.query(`SET search_path TO ${schema}`).catch((e: any) => logger.error('PostgreSQL search_path:', e?.message || e));
      });
    }
    // an idle client that lost its server: logged, not a crash of the process
    this.pool.on('error', (e: any) => logger.error('PostgreSQL pool:', e?.message || String(e)));
  }

  public async close(): Promise<void> {
    if (this.pool) await this.pool.end();
  }

  public async connect(): Promise<void> {
    const client = await this.pool.connect().catch((error: any) => {
      logger.error('Failed to connect to PostgreSQL:', error?.message || String(error));
      throw error;
    });
    client.release();
  }

  public async transaction<T>(callback: (trx: Db) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await callback(new DbPostgresTransaction(this.option, client));
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackErr: any) {
        logger.error('PostgreSQL transaction rollback failed:', rollbackErr?.message || String(rollbackErr));
      }
      throw error;
    } finally {
      client.release();
    }
  }

  public async nativeQuery(sql: string, params?: any, isSelect: boolean = true): Promise<any> {
    return query(this.pool, sql, params, isSelect, 'query');
  }

  public async truncateTable(tableName: string): Promise<any> {
    return this.execute(`TRUNCATE TABLE ${this.escapeId(this.replacePrefix(tableName))} RESTART IDENTITY`);
  }

  public async getTableCount(tableName: string): Promise<number> {
    const result = await this.select(`SELECT COUNT(*) AS c FROM ${this.escapeId(this.replacePrefix(tableName))}`);
    return result && result[0] ? Number(result[0].c) : 0;
  }

  public async getAllTables(addCount: boolean = false): Promise<any[]> {
    const result = await this.select(tablesSql);
    if (addCount) {
      for (const row of result) {
        try {
          row.count = await this.getTableCount(row.name);
        } catch (error: any) {
          logger.error(`Error getting count for table ${row.name}:`, error?.message || error);
          row.count = -1;
        }
      }
    }
    return result;
  }

  public async getTableInfo(table: string): Promise<any> {
    return this.select(columnsSql, [this.replacePrefix(table)]);
  }
}
