import { ServerResponse } from 'http';
import {
  ApiHelper,
  ApiRouter,
  Db,
  DbTable,
  IApiBase,
  ServerRequest,
  apiCache,
  dbValueToJson,
  getDbTable,
  jsonToDbValue,
  keyColumn,
  orderByKey,
  pageSql,
} from 'lupine.api';
import { BadRequestException, ConflictException, HttpException, NotFoundException } from '../shared/http-exceptions';
import { adminAudit } from './admin-audit';

const EXPORT_MAX = 200000;
const OPS = ['=', '!=', '<', '>', '<=', '>=', 'LIKE', 'NOT LIKE', 'IS NULL', 'IS NOT NULL'];
const SECRET = /pass(word|wd)?$|password|token|secret|api_?key|private|hash/i;
export const MASK = '••••';

type Row = Record<string, any>;
type Query = { table?: string; order?: string; col?: string; op?: string; val?: string };

const csvCell = (v: any) => {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return s === '' || /[",\r\n]|^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (columns: string[], rows: Row[]) =>
  '﻿' + [columns.map(csvCell), ...rows.map((r) => columns.map((c) => csvCell(r[c])))].map((l) => l.join(',') + '\r\n').join('');

/** RFC 4180; an empty cell is null, a quoted empty one is '' */
export const parseCsv = (text: string): (string | null)[][] => {
  const rows: (string | null)[][] = [];
  let row: (string | null)[] = [];
  let cell: string | null = null;
  let quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i <= s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === undefined) throw new BadRequestException('CSV: a quote is not closed');
      if (ch !== '"') cell += ch;
      else if (s[i + 1] === '"') cell += s[++i];
      else quoted = false;
    } else if (ch === '"' && cell === null) {
      quoted = true;
      cell = '';
    } else if (ch === ',' || ch === '\n' || ch === '\r' || ch === undefined) {
      row.push(cell);
      cell = null;
      if (ch === ',') continue;
      if (ch === '\r' && s[i + 1] === '\n') i++;
      if (row.length > 1 || row[0] !== null) rows.push(row);
      row = [];
    } else cell = (cell ?? '') + ch;
  }
  return rows;
};

/**
 * Rows of a table for the dev admin: browse, add, change, delete, export, import. Secrets are shown as ••••
 *
 * The SQL here is put together from names, and that is safe: names can't be parameters in SQL, so they are checked
 * instead. A table name must be one the database lists (getDbTable), a column name one of that table's columns
 * (column(), the keys of table.columns), an operator one of OPS. Every value goes in as a `?` parameter. Only the dev
 * admin reaches these routes (needDevAdminSession), and the dev admin may run any SQL anyway (Run SQL).
 */
export class AdminDbRows implements IApiBase {
  protected router = new ApiRouter();

  constructor() {
    this.router.post('/list', this.list.bind(this));
    this.router.post('/insert', this.insert.bind(this));
    this.router.post('/update', this.update.bind(this));
    this.router.post('/delete', this.remove.bind(this));
    this.router.get('/export', this.exportRows.bind(this));
    this.router.post('/import', this.importRows.bind(this));
  }

  public getRouter(): ApiRouter {
    return this.router;
  }

  private body(req: ServerRequest): any {
    const data = req.locals.json();
    if (!data || Array.isArray(data)) throw new BadRequestException();
    return data;
  }

  private async table(db: Db, name: unknown, writable = false): Promise<DbTable> {
    const table = await getDbTable(db, String(name || ''));
    if (!table) throw new NotFoundException('Invalid or unknown table name.');
    if (writable && !this.editable(table)) throw new BadRequestException('The table has no usable key: please use SQL');
    return table;
  }

  // a key that is a secret itself isn't given to the browser
  private editable(table: DbTable) {
    return table.key.length > 0 && !table.key.some((k) => SECRET.test(k));
  }

  /** errors of the database as messages, the dev admin needs them */
  private async run<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e: any) {
      throw e instanceof HttpException ? e : new BadRequestException(e?.message || String(e));
    }
  }

  private from(db: Db, table: DbTable, q: Query) {
    const column = (name: string) => {
      if (!table.columns.some((c) => c.name === name)) throw new BadRequestException('Unknown column: ' + name);
      return db.escapeId(name);
    };
    const params: any[] = [];
    let where = '';
    if (q.col) {
      const op = String(q.op || '=').toUpperCase();
      if (!OPS.includes(op)) throw new BadRequestException('Unknown operator');
      where = ` WHERE ${column(q.col)} ${op}`;
      if (!op.startsWith('IS')) {
        where += ' ?';
        params.push(String(q.val ?? ''));
      }
    }
    const order = q.order
      ? ` ORDER BY ${column(q.order.replace(/^-/, ''))}${q.order.startsWith('-') ? ' DESC' : ''}`
      : orderByKey(db, table);
    return { from: ` FROM ${db.escapeId(table.name)}${where}`, params, order };
  }

  private mask(table: DbTable, row: Row, secrets = false): Row {
    const out: Row = {};
    for (const { name } of table.columns) {
      const v = row[name] ?? null;
      out[name] = !secrets && v !== null && v !== '' && SECRET.test(name) ? MASK : dbValueToJson(v);
    }
    return out;
  }

  private where(db: Db, table: DbTable, key: any) {
    if (!key || typeof key !== 'object') throw new BadRequestException('The key is missing');
    const parts = table.key.map((k) => {
      if (key[k] === undefined || key[k] === null) throw new BadRequestException('The key is missing');
      return keyColumn(db, table, k) + ' = ?';
    });
    return { sql: ' WHERE ' + parts.join(' AND '), params: table.key.map((k) => jsonToDbValue(key[k])) };
  }

  private values(table: DbTable, values: any): [string, any][] {
    if (!values || typeof values !== 'object' || Array.isArray(values)) throw new BadRequestException();
    return Object.entries(values).map(([name, v]) => {
      if (!table.columns.some((c) => c.name === name)) throw new BadRequestException('Unknown column: ' + name);
      if (v === MASK) throw new BadRequestException(`${name}: ${MASK} can't be saved`);
      return [name, jsonToDbValue(v)];
    });
  }

  private async insertRow(db: Db, table: DbTable, values: [string, any][]) {
    if (!values.length) throw new BadRequestException('No values');
    const names = values.map(([n]) => db.escapeId(n)).join(', ');
    await db.execute(
      `INSERT INTO ${db.escapeId(table.name)} (${names}) VALUES (${values.map(() => '?').join(', ')})`,
      values.map(([, v]) => v)
    );
  }

  // names checked by table() and values(), the values as parameters: see the comment of the class
  private async updateRow(db: Db, table: DbTable, set: [string, any][], where: { sql: string; params: any[] }) {
    const sets = set.map(([n]) => db.escapeId(n) + ' = ?').join(', ');
    const params = [...set.map(([, v]) => v), ...where.params];
    await db.execute(`UPDATE ${db.escapeId(table.name)} SET ${sets}${where.sql}`, params);
  }

  private async count(db: Db, table: DbTable, where: string, params: any[]) {
    const rows = await db.select<any>(`SELECT COUNT(*) AS n FROM ${db.escapeId(table.name)}${where}`, params);
    return Number(rows[0].n ?? rows[0].N);
  }

  /** exactly one row, or nothing happens */
  private async one(db: Db, table: DbTable, where: { sql: string; params: any[] }) {
    const n = await this.count(db, table, where.sql, where.params);
    if (n !== 1) throw new ConflictException(n ? `${n} rows have this key` : 'The row does not exist any more');
  }

  async list(req: ServerRequest, res: ServerResponse) {
    const db = apiCache.getDb();
    const data = this.body(req);
    const table = await this.table(db, data.table);
    const limit = Math.min(500, Math.max(1, Number(data.limit) || 50));
    const offset = Math.max(0, Math.floor(Number(data.offset) || 0));
    const { from, params, order } = this.from(db, table, data);
    const rowid = table.key[0] === 'rowid' && !table.columns.some((c) => c.name === 'rowid');
    const rows = await this.run(() =>
      db.select<Row>(`SELECT ${rowid ? 'rowid AS lj_rowid, ' : ''}*${from}${order}${pageSql(db, limit, offset)}`, params)
    );
    const total = await this.run(() => db.select<Row>(`SELECT COUNT(*) AS n${from}`, params));
    const editable = this.editable(table);
    return ApiHelper.sendJson(req, res, {
      status: 'ok',
      columns: table.columns as any,
      editable,
      total: Number(total[0].n ?? total[0].N),
      rows: rows.map((r) => ({
        values: this.mask(table, r),
        ...(editable
          ? { key: Object.fromEntries(table.key.map((k) => [k, dbValueToJson(rowid ? r.lj_rowid : r[k])])) }
          : {}),
      })) as any,
    });
  }

  async insert(req: ServerRequest, res: ServerResponse) {
    const db = apiCache.getDb();
    const data = this.body(req);
    const table = await this.table(db, data.table);
    await this.run(() => this.insertRow(db, table, this.values(table, data.values)));
    await adminAudit(req, 'db.insert', { table: table.name });
    return ApiHelper.sendJson(req, res, { status: 'ok' });
  }

  async update(req: ServerRequest, res: ServerResponse) {
    const db = apiCache.getDb();
    const data = this.body(req);
    const table = await this.table(db, data.table, true);
    const where = this.where(db, table, data.key);
    const set = this.values(table, data.set);
    if (!set.length) throw new BadRequestException('No values');
    await this.run(async () => {
      await this.one(db, table, where);
      await this.updateRow(db, table, set, where);
    });
    await adminAudit(req, 'db.update', { table: table.name, key: data.key, columns: set.map(([n]) => n) });
    return ApiHelper.sendJson(req, res, { status: 'ok' });
  }

  async remove(req: ServerRequest, res: ServerResponse) {
    const db = apiCache.getDb();
    const data = this.body(req);
    const table = await this.table(db, data.table, true);
    if (!Array.isArray(data.keys) || !data.keys.length || data.keys.length > 1000) throw new BadRequestException();
    const wheres = data.keys.map((k: any) => this.where(db, table, k));
    await this.run(() =>
      db.transaction(async (trx) => {
        for (const where of wheres) {
          await this.one(trx, table, where);
          await trx.execute(`DELETE FROM ${trx.escapeId(table.name)}${where.sql}`, where.params);
        }
      })
    );
    await adminAudit(req, 'db.delete', { table: table.name, keys: data.keys.slice(0, 20) });
    return ApiHelper.sendJson(req, res, { status: 'ok', deleted: wheres.length });
  }

  // ?table=&format=csv|json[&order=&col=&op=&val=][&secrets=1]
  async exportRows(req: ServerRequest, res: ServerResponse) {
    const db = apiCache.getDb();
    const q = Object.fromEntries(req.locals.query) as Query & { format?: string; secrets?: string };
    const table = await this.table(db, q.table);
    const { from, params, order } = this.from(db, table, q);
    const raw = await this.run(() => db.select<Row>(`SELECT *${from}${order}${pageSql(db, EXPORT_MAX, 0)}`, params));
    const rows = raw.map((r) => this.mask(table, r, q.secrets === '1'));
    const json = q.format === 'json';
    await adminAudit(req, 'db.export', { table: table.name, rows: rows.length, secrets: q.secrets === '1' });
    const text = json ? JSON.stringify(rows, null, 1) : toCsv(table.columns.map((c) => c.name), rows);
    res.writeHead(200, {
      'Content-Type': (json ? 'application/json' : 'text/csv') + '; charset=utf-8',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(table.name)}.${json ? 'json' : 'csv'}`,
      'Cache-Control': 'no-store',
    });
    res.end(text);
    return true;
  }

  // { table, text (JSON array of objects, or CSV with a header), overwrite }: all rows or none
  async importRows(req: ServerRequest, res: ServerResponse) {
    const db = apiCache.getDb();
    const data = this.body(req);
    const table = await this.table(db, data.table, data.overwrite === true);
    const text = String(data.text || '').replace(/^﻿/, '');
    let rows: Row[];
    if (/^\s*\[/.test(text)) {
      try {
        rows = JSON.parse(text);
      } catch (e: any) {
        throw new BadRequestException(e.message);
      }
    } else {
      const [head, ...lines] = parseCsv(text);
      rows = lines.map((l) => Object.fromEntries((head || []).map((h, i) => [String(h), l[i] ?? null])));
    }
    if (!rows.length) throw new BadRequestException('No rows');
    let updated = 0;
    await this.run(() =>
      db.transaction(async (trx) => {
        for (const [i, row] of rows.entries()) {
          try {
            const values = this.values(table, row);
            if (data.overwrite === true && table.key.every((k) => row[k] !== undefined && row[k] !== null)) {
              const where = this.where(trx, table, row);
              if (await this.count(trx, table, where.sql, where.params)) {
                const set = values.filter(([n]) => !table.key.includes(n));
                if (set.length) await this.updateRow(trx, table, set, where);
                updated++;
                continue;
              }
            }
            await this.insertRow(trx, table, values);
          } catch (e: any) {
            throw new BadRequestException(`Row ${i + 1}: ${e.message}. Nothing was imported.`);
          }
        }
      })
    );
    await adminAudit(req, 'db.import', { table: table.name, rows: rows.length, updated });
    return ApiHelper.sendJson(req, res, { status: 'ok', rows: rows.length, updated });
  }
}
