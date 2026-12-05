import { ServerResponse } from 'http';
import {
  IApiBase,
  FsUtils,
  Logger,
  apiCache,
  ServerRequest,
  ApiRouter,
  ApiHelper,
  loadCSV,
  exportCSV,
  isSafeSqlIdentifier,
  Db,
} from 'lupine.api';
import { exportCSVTables } from './admin-csv';
import { AdminDbRows } from './admin-db-rows';
import { adminAudit } from './admin-audit';
import { needFreshBackup } from './admin-backup';

const logger = new Logger('admin-db');
export class AdminDb implements IApiBase {
  protected router = new ApiRouter();
  adminUser: any;

  constructor() {
    this.mountDashboard();
  }

  public getRouter(): ApiRouter {
    return this.router;
  }

  protected mountDashboard() {
    this.router.post('/install', this.install.bind(this));
    this.router.post('/run-sql', this.runSql.bind(this));
    // this.router.use('/table-info', this.tableInfo.bind(this));

    this.router.use('/rows', new AdminDbRows().getRouter());
    this.router.use('/tables/list', this.tableList.bind(this));
    this.router.use('/tables/download', this.tableDownloadAll.bind(this));
    this.router.post('/tables/upload', this.tableUpload.bind(this));
    this.router.post('/tables/truncate', this.tableTruncateAll.bind(this));
    this.router.post('/tables/drop', this.tableDropAll.bind(this));
    this.router.post('/table/drop/:tableName', this.tableDrop.bind(this));
    this.router.post('/table/truncate/:tableName', this.tableTruncate.bind(this));
    this.router.use('/table/download/:tableName', this.tableDownload.bind(this));
  }

  private async resolveValidTable(db: Db, tableName: string): Promise<string | null> {
    if (!tableName || !isSafeSqlIdentifier(tableName)) {
      return null;
    }
    const existingTables = await db.getAllTableNames();
    return existingTables.includes(tableName) ? tableName : null;
  }

  async tableList(req: ServerRequest, res: ServerResponse) {
    const db = apiCache.getDb();
    const result = await db.getAllTables(true);
    const response = {
      status: Array.isArray(result) ? 'ok' : 'error',
      message: 'Table List.',
      result: result,
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async tableDownloadAll(req: ServerRequest, res: ServerResponse) {
    const db = apiCache.getDb();
    const tables = await db.getAllTableNames();
    exportCSVTables(db, tables, res);
    return true;
  }

  async tableUpload(req: ServerRequest, res: ServerResponse) {
    const db = apiCache.getDb();
    if (!req.locals.body || req.locals.body.length === 0) {
      ApiHelper.sendJson(req, res, { status: 'error', message: 'Empty upload body.' });
      return true;
    }
    try {
      const lines = Buffer.from(req.locals.body)
        .toString()
        .split(/(?:\r\n|\r|\n)/g);
      const allowedTables = await db.getAllTableNames();
      const result = await loadCSV(db, lines, false, allowedTables);
      await adminAudit(req, 'db.upload', Object.keys(result));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.write(JSON.stringify({ status: 'ok', result }));
      res.end();
    } catch (error: any) {
      ApiHelper.sendJson(req, res, { status: 'error', message: error?.message || 'CSV upload failed.' });
    }
    return true;
  }

  async tableTruncateAll(req: ServerRequest, res: ServerResponse) {
    await needFreshBackup(req, 'TRUNCATE');
    await adminAudit(req, 'db.truncate-all');
    const db = apiCache.getDb();
    const tables = await db.getAllTableNames();
    if (tables && tables.length > 0) {
      for (const table of tables) {
        if (isSafeSqlIdentifier(table)) {
          await db.truncateTable(table);
        }
      }
    }

    const response = {
      status: 'ok',
      message: 'Truncate all Tables: ' + tables.length,
      result: '',
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async tableDropAll(req: ServerRequest, res: ServerResponse) {
    await needFreshBackup(req, 'DROP');
    await adminAudit(req, 'db.drop-all');
    const db = apiCache.getDb();
    const tables = await db.getAllTableNames();
    if (tables && tables.length > 0) {
      for (const table of tables) {
        if (isSafeSqlIdentifier(table)) {
          await db.execute(`DROP TABLE ${db.escapeId(table)}`);
        }
      }
    }

    const response = {
      status: 'ok',
      message: 'Drop all Tables: ' + tables.length,
      result: '',
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async tableDownload(req: ServerRequest, res: ServerResponse) {
    const db = apiCache.getDb();
    const rawTableName = req.locals.urlParameters.get('tableName', '');
    const tableName = await this.resolveValidTable(db, rawTableName);
    if (!tableName) {
      const response = {
        status: 'error',
        message: 'Invalid or unknown table name.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }
    exportCSV(db, tableName, res);
    return true;
  }

  async tableDrop(req: ServerRequest, res: ServerResponse) {
    const db = apiCache.getDb();
    const rawTableName = req.locals.urlParameters.get('tableName', '');
    const tableName = await this.resolveValidTable(db, rawTableName);
    const response = {
      status: 'error',
      message: tableName ? 'Delete Table.' : 'Invalid or unknown table name.',
      result: '',
    };
    if (tableName) {
      const result = await db.execute(`DROP TABLE ${db.escapeId(tableName)}`);
      await adminAudit(req, 'db.drop', { table: tableName });
      response.result = result;
      response.status = 'ok';
    }
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async tableTruncate(req: ServerRequest, res: ServerResponse) {
    const db = apiCache.getDb();
    const rawTableName = req.locals.urlParameters.get('tableName', '');
    const tableName = await this.resolveValidTable(db, rawTableName);
    const response = {
      status: 'error',
      message: tableName ? 'Truncate Table.' : 'Invalid or unknown table name.',
      result: '',
    };
    if (tableName) {
      const result = await db.truncateTable(tableName);
      await adminAudit(req, 'db.truncate', { table: tableName });
      response.result = result;
      response.status = 'ok';
    }
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async runSql(req: ServerRequest, res: ServerResponse) {
    const db = apiCache.getDb();
    const data = req.locals.json();
    const response: { status: string; message: string; result: any } = {
      status: 'error',
      message: '',
      result: '',
    };
    if (data && !Array.isArray(data) && data.sql) {
      const sql = ((data.sql as string) || '').trim();
      const isReadQuery =
        /^\s*(SELECT|SHOW|DESCRIBE|DESC|EXPLAIN|WITH)\b/i.test(sql) || /^\s*PRAGMA\b(?![^;]*=)/i.test(sql);
      if (!isReadQuery) await adminAudit(req, 'db.sql', { sql: sql.slice(0, 500) });
      try {
        const result = isReadQuery ? await db.select(sql) : await db.execute(sql);
        response.status = 'ok';
        response.message = 'Executed sql.';
        response.result = result;
      } catch (err: any) {
        const errorMessage = err?.message || String(err);
        logger.error('Failed to execute admin SQL:', errorMessage);
        response.status = 'error';
        response.message = errorMessage;
        response.result = {
          error: errorMessage,
          ...(err?.code ? { code: err.code } : {}),
        };
      }
    } else {
      response.message = 'SQL is required.';
      response.result = { error: response.message };
    }
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async install(req: ServerRequest, res: ServerResponse) {
    const db = apiCache.getDb();
    const appData = apiCache.getAppData();
    const installDir = appData.dataPath + '/resources';
    const dbType = appData.dbConfig?.type || 'sqlite';
    const sqlFile = `${installDir}/install.${dbType}.sql`;
    const sql = await FsUtils.readFile(sqlFile);
    if (!sql) {
      const response = { status: 'error', message: `Can't read file: ${sqlFile}` };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    const sqlArr = sql.replace(/^#.*/gm, '').replace(/\r/g, ' ').replace(/\n/g, ' ').split(';');
    const result = [];
    for (let one in sqlArr) {
      const oneSql = sqlArr[one].trim();
      if (oneSql) {
        try {
          const one = await db.execute(oneSql);
          result.push(one);
        } catch (error: any) {
          result.push({ error: error.message });
        }
      }
    }
    await adminAudit(req, 'db.install', { statements: result.length, errors: result.filter((r: any) => r?.error).length });
    const response = { status: 'ok', message: 'Installed', result };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async tableInfo(req: ServerRequest, res: ServerResponse) {
    const db = apiCache.getDb();
    const tableName = req.locals.query.get('table');
    const response = {
      status: 'error',
      message: tableName ? 'Get Table.' : 'Need a table name.',
      result: '',
    };
    if (tableName) {
      const result = await db.getTableInfo(tableName);
      response.result = result;
      response.status = 'ok';
    }
    ApiHelper.sendJson(req, res, response);
    return true;
  }
}
