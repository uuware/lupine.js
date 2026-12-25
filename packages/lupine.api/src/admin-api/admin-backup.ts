import * as fs from 'fs/promises';
import { createReadStream, createWriteStream } from 'fs';
import { once } from 'events';
import path from 'path';
import zlib from 'zlib';
import { ServerResponse } from 'http';
import { finished, pipeline } from 'stream/promises';
import { isStateTable } from '../api/lupine-state';
import {
  ApiHelper,
  ApiRouter,
  Db,
  FsUtils,
  IApiBase,
  ServerRequest,
  adminApiHelper,
  apiCache,
  checkCumulativeUploadSize,
  createChunkKeyPayload,
  dbValueToJson,
  getDbTable,
  jsonToDbValue,
  langHelper,
  orderByKey,
  pageSql,
  validateAndConsumeChunkKey,
} from 'lupine.api';
import { BadRequestException, ConflictException, HttpException, NotFoundException } from '../shared/http-exceptions';
import { adminAudit } from './admin-audit';

const FORMAT = 'lupine-dump';
const NAME = /^[A-Za-z0-9_][\w-]*\.(sqlite|json\.gz|tar\.gz)$/; // .tar.gz: backups of the whole site (site-backup.ts)
const AUTO = /-\d{8}-\d{6}-\d{3}\.(sqlite|json\.gz)$/; // those of `create`: only they are cleaned up
const KEEP = 10;
const PAGE = 5000;
const MAX_UPLOAD = 2 * 1024 * 1024 * 1024;
const FRESH_MS = 30 * 60 * 1000;

type DumpTable = { columns: string[]; rows: unknown[][] };
type Dump = { format: string; version: number; type: string; app: string; createdAt: string; tables: Record<string, DumpTable> };

/** all tables as gzipped JSON, page by page */
export const writeDump = async (db: Db, file: string, app: string) => {
  const gz = zlib.createGzip();
  const out = createWriteStream(file, { flags: 'wx', mode: 0o600 });
  gz.pipe(out);
  const done = finished(out);
  done.catch(() => {}); // reported by `await done`
  const write = async (s: string) => {
    if (!gz.write(s)) await Promise.race([once(gz, 'drain'), done]);
  };
  let rowCount = 0;
  let tableCount = 0;
  try {
    const head = { format: FORMAT, version: 1, type: db.type, app, createdAt: new Date().toISOString() };
    await write(JSON.stringify(head).slice(0, -1) + ',"tables":{');
    for (const name of await db.getAllTableNames()) {
      const table = await getDbTable(db, name);
      if (!table?.columns.length) continue;
      const columns = table.columns.map((c) => c.name);
      await write(`${tableCount++ ? ',' : ''}${JSON.stringify(name)}:{"columns":${JSON.stringify(columns)},"rows":[`);
      const sql = `SELECT ${columns.map((c) => db.escapeId(c)).join(', ')} FROM ${db.escapeId(name)}${orderByKey(db, table)}`;
      for (let offset = 0; ; offset += PAGE) {
        const rows = await db.select<any>(sql + pageSql(db, PAGE, offset));
        const lines = rows.map((r) => JSON.stringify(columns.map((c) => dbValueToJson(r[c]))));
        if (lines.length) await write((offset ? ',' : '') + lines.join(','));
        rowCount += rows.length;
        if (rows.length < PAGE) break;
      }
      await write(']}');
    }
    await write('}}');
    gz.end();
    await done;
  } catch (e) {
    gz.destroy();
    out.destroy();
    throw e;
  }
  return { tables: tableCount, rows: rowCount };
};

export const readDump = async (file: string): Promise<Dump> => {
  let dump: Dump | undefined;
  try {
    dump = JSON.parse(zlib.gunzipSync(await fs.readFile(file)).toString('utf8'));
  } catch {}
  if (dump?.format !== FORMAT || dump.version !== 1 || !dump.tables) throw new BadRequestException('Not a dump of this system');
  return dump;
};

/** replaces the rows of the tables in one transaction; columns that only one side has are left out */
export const restoreTables = async (db: Db, dump: Dump, names: string[]) => {
  const plans: { name: string; columns: { name: string; i: number }[]; rows: unknown[][] }[] = [];
  for (const name of names) {
    const source = Object.hasOwn(dump.tables, name) ? dump.tables[name] : undefined;
    const table = source && (await getDbTable(db, name));
    if (!source || !table) throw new BadRequestException('Unknown table: ' + name);
    const columns = source.columns.map((n, i) => ({ name: n, i })).filter((c) => table.columns.some((t) => t.name === c.name));
    if (!columns.length) throw new BadRequestException('No common columns: ' + name);
    plans.push({ name, columns, rows: source.rows });
  }
  const report: { table: string; rows: number }[] = [];
  await db.transaction(async (trx) => {
    if (db.type === 'sqlite') await trx.execute('PRAGMA defer_foreign_keys = ON');
    if (db.type === 'mysql') await trx.execute('SET FOREIGN_KEY_CHECKS = 0');
    if (db.type === 'postgres') await trx.execute('SET CONSTRAINTS ALL DEFERRED');
    try {
      for (const p of plans) {
        await trx.execute(`DELETE FROM ${trx.escapeId(p.name)}`);
        const fields = p.columns.map((c) => trx.escapeId(c.name)).join(', ');
        const sql = `INSERT INTO ${trx.escapeId(p.name)} (${fields}) VALUES (${p.columns.map(() => '?').join(', ')})`;
        for (const row of p.rows) await trx.execute(sql, p.columns.map((c) => jsonToDbValue(row[c.i])));
        report.push({ table: p.name, rows: p.rows.length });
      }
    } finally {
      if (db.type === 'mysql') await trx.execute('SET FOREIGN_KEY_CHECKS = 1').catch(() => {});
    }
  });
  return report;
};

const backupDir = () => path.join(apiCache.getAppData().dataPath, 'backups');

const backupFile = async (name: unknown) => {
  if (typeof name !== 'string' || !NAME.test(name)) throw new BadRequestException('Invalid backup name');
  const file = path.join(backupDir(), name);
  const st = await fs.lstat(file).catch(() => null);
  if (!st?.isFile()) throw new NotFoundException('Backup not found');
  return { file, st };
};

/** emptying or dropping all tables needs a backup of the last 30 minutes and the typed word */
export const needFreshBackup = async (req: ServerRequest, word: string) => {
  const data = req.locals.json() as any;
  if (!data || data.confirm !== word) throw new BadRequestException(`Please confirm with "${word}"`);
  const { st } = await backupFile(data.backup);
  if (Date.now() - st.mtimeMs > FRESH_MS) throw new BadRequestException('Please make a new backup first');
};

/** Backups of the database in <data>/backups: JSON dumps (every database) and copies of the SQLite file. */
export class AdminBackup implements IApiBase {
  protected router = new ApiRouter();

  constructor() {
    this.router.use('/list', this.list.bind(this));
    this.router.post('/create', this.create.bind(this));
    this.router.post('/upload', this.upload.bind(this));
    this.router.get('/download', this.download.bind(this));
    this.router.post('/remove', this.remove.bind(this));
    this.router.post('/tables', this.tables.bind(this));
    this.router.post('/restore', this.restore.bind(this));
  }

  public getRouter(): ApiRouter {
    return this.router;
  }

  private body(req: ServerRequest): any {
    const data = req.locals.json();
    if (!data || Array.isArray(data)) throw new BadRequestException(langHelper.getLang('shared:wrong_data'));
    return data;
  }

  private async rows() {
    const rows = [];
    for (const name of (await FsUtils.getDirAndFiles(backupDir())).filter((n) => NAME.test(n))) {
      const info = await FsUtils.fileInfo(path.join(backupDir(), name));
      if (info?.isFile) rows.push({ name, size: info.size, mtime: info.mtime });
    }
    return rows.sort((a, b) => b.mtime - a.mtime);
  }

  async list(req: ServerRequest, res: ServerResponse) {
    const type = apiCache.getDb()?.type || 'none';
    return ApiHelper.sendJson(req, res, { status: 'ok', type, keep: KEEP, rows: await this.rows() });
  }

  async create(req: ServerRequest, res: ServerResponse) {
    const db = apiCache.getDb();
    const sqlite = this.body(req).format === 'sqlite';
    if (sqlite && db.type !== 'sqlite') throw new BadRequestException('Only SQLite has a file to copy');
    const app = apiCache.getAppName();
    const stamp = new Date().toISOString().replace(/[-:Z]/g, '').replace(/[T.]/g, '-');
    const name = `${app.replace(/[^\w-]/g, '_').replace(/^-+/, '')}-${stamp}${sqlite ? '.sqlite' : '.json.gz'}`;
    const part = path.join(backupDir(), `.${name}.part`);
    await fs.mkdir(backupDir(), { recursive: true, mode: 0o700 });
    let stats = {};
    try {
      if (sqlite) await db.execute('VACUUM INTO ?', [part]);
      else stats = await writeDump(db, part, app);
      await fs.rename(part, path.join(backupDir(), name));
    } catch (e: any) {
      await fs.rm(part, { force: true });
      throw new BadRequestException(e?.message || 'Backup failed');
    }
    const old = (await this.rows()).filter((r) => AUTO.test(r.name)).slice(KEEP);
    for (const r of old) await fs.rm(path.join(backupDir(), r.name), { force: true });
    await adminAudit(req, 'backup.create', { name, ...stats, removed: old.map((r) => r.name) });
    return ApiHelper.sendJson(req, res, { status: 'ok', name, ...stats });
  }

  // ?name=, in chunks (uploadFile of lupine.core)
  async upload(req: ServerRequest, res: ServerResponse) {
    const query = req.locals.query;
    const name = query.get('name') || '';
    const data = req.locals.body;
    const chunkNumber = Number(query.get('chunkNumber') ?? NaN);
    const totalChunks = Number(query.get('totalChunks') ?? NaN);
    if (!NAME.test(name)) throw new BadRequestException('The name must end with .json.gz, .sqlite or .tar.gz (letters, digits, _ and -)');
    if (!data || !data.length) throw new BadRequestException(langHelper.getLang('shared:wrong_data'));
    const file = path.join(backupDir(), name);
    await fs.mkdir(backupDir(), { recursive: true, mode: 0o700 });
    if (await FsUtils.pathExist(file)) throw new ConflictException(`${name} already exists`);
    if (!(await checkCumulativeUploadSize(`${file}.uploading`, data, chunkNumber, totalChunks, MAX_UPLOAD))) {
      throw new BadRequestException(langHelper.getLang('shared:file_too_large'));
    }
    const key = (query.get('key') || '').replace(/ /g, '+');
    const chunkKey = key && adminApiHelper.decryptJson(key);
    if (!validateAndConsumeChunkKey(chunkKey, { chunkNumber, totalChunks, targetKey: 'backup:' + name })) {
      throw new HttpException(403, langHelper.getLang('shared:permission_denied'));
    }
    await FsUtils.writeUploadChunk(file, data, chunkNumber, totalChunks);
    if (chunkNumber === totalChunks - 1) await adminAudit(req, 'backup.upload', { name });
    return ApiHelper.sendJson(req, res, {
      status: 'ok',
      chunkNumber,
      totalChunks,
      message: langHelper.getLang('shared:file_part_updated'),
      key: adminApiHelper.encryptJson(createChunkKeyPayload(chunkNumber, totalChunks, 'backup:' + name)),
    });
  }

  async download(req: ServerRequest, res: ServerResponse) {
    const name = req.locals.query.get('name');
    const { file, st } = await backupFile(name);
    await adminAudit(req, 'backup.download', { name });
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${name}"`,
      'Content-Length': st.size,
      'Cache-Control': 'no-store',
    });
    await pipeline(createReadStream(file), res);
    return true;
  }

  async remove(req: ServerRequest, res: ServerResponse) {
    const { name } = this.body(req);
    await fs.rm((await backupFile(name)).file);
    await adminAudit(req, 'backup.remove', { name });
    return ApiHelper.sendJson(req, res, { status: 'ok' });
  }

  // { name }: the tables of a dump next to those of the database
  async tables(req: ServerRequest, res: ServerResponse) {
    const { name } = this.body(req);
    const { file } = await backupFile(name);
    if (name.endsWith('.sqlite')) throw new BadRequestException('A copy of the SQLite file replaces the file while the app is stopped');
    const db = apiCache.getDb();
    const dump = await readDump(file);
    const current: any[] = await db.getAllTables(true);
    const tables = Object.entries(dump.tables).filter(([table]) => !isStateTable(apiCache.getDb(), table)).map(([table, t]) => {
      const now = current.find((c) => c.name === table);
      return { name: table, rows: t.rows.length, current: now ? Number(now.count) : null };
    });
    return ApiHelper.sendJson(req, res, { status: 'ok', type: dump.type, app: dump.app, createdAt: dump.createdAt, tables });
  }

  // { name, tables: [...], confirm: 'REPLACE' }
  async restore(req: ServerRequest, res: ServerResponse) {
    const data = this.body(req);
    if (data.confirm !== 'REPLACE') throw new BadRequestException('Please confirm with "REPLACE"');
    if (!Array.isArray(data.tables) || !data.tables.length) throw new BadRequestException('Please select tables');
    const { file } = await backupFile(data.name);
    if (data.name.endsWith('.sqlite')) throw new BadRequestException('A copy of the SQLite file can\'t be restored here');
    const dump = await readDump(file);
    let report;
    try {
      // (the state of this server is not part of a backup: its jobs, the maintenance mode)
      report = await restoreTables(apiCache.getDb(), dump, data.tables.map(String).filter((t: string) => !isStateTable(apiCache.getDb(), t)));
    } catch (e: any) {
      throw e instanceof HttpException ? e : new BadRequestException(`${e?.message}. Nothing was changed.`);
    }
    await adminAudit(req, 'backup.restore', { name: data.name, tables: report });
    return ApiHelper.sendJson(req, res, { status: 'ok', report });
  }
}
