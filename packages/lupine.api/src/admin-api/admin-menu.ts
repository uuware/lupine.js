import { ServerResponse } from 'http';
import { IApiBase, Logger, apiCache, ServerRequest, ApiRouter, ApiHelper } from 'lupine.api';
import { exportCSV } from '../lib/utils/csv-util';
import { getDesignLang, selectLangFallbackRecord } from './admin-api-helper';

const logger = new Logger('admin-menu');
export class AdminMenu implements IApiBase {
  protected router = new ApiRouter();
  adminUser: any;

  constructor() {
    this.mountDashboard();
  }

  public getRouter(): ApiRouter {
    return this.router;
  }

  protected mountDashboard() {
    this.router.use('/list', this.list.bind(this));
    this.router.post('/add', this.add.bind(this));
    this.router.post('/save', this.save.bind(this));
    this.router.use('/get/:id', this.getRecord.bind(this));
    this.router.post('/delete/:id', this.delete.bind(this));
    this.router.use('/export', this.export.bind(this));
  }

  private buildQuery(searchValue: string[], searchFields: string[]) {
    if (searchValue.length > 0) {
      const sql = searchValue
        .map((value) => '(' + searchFields.map((field) => `${field} like ?`).join(' or ') + ')')
        .join(' and ');
      const params = searchValue.flatMap((value) => searchFields.map((field) => `%${value}%`));
      return { sql: `(${sql})`, params };
    }
    return { sql: '', params: [] };
  }

  async list(req: ServerRequest, res: ServerResponse) {
    res.setHeader('Cache-Control', 'no-cache');
    const db = apiCache.getDb();
    let data = req.locals.json() as any;

    if (!data) {
      data = {};
    }

    const rawLimit = Number.parseInt(String(data.pg_l ?? 50), 10);
    const pageLimit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(500, rawLimit)) : 50;
    const rawOffset = Number.parseInt(String(data.pg_i ?? 0), 10);
    let pageIndex = Number.isFinite(rawOffset) ? Math.max(0, rawOffset) : 0;
    const searchValue = ((data.searchValue as string) || '').split(' ').filter(Boolean);
    const searchQuery = this.buildQuery(searchValue, ['menuid', 'name', 'remark', 'package']);
    const SORT_COLUMNS: Record<string, string> = {
      updatetime: 'updatetime',
      name: 'name',
      menuid: 'menuid',
      package: 'package',
      accesslevel: 'accesslevel',
    };
    const sortKey = SORT_COLUMNS[String(data.sortKey || '')] || 'updatetime';

    const conditions = [];
    const params: any[] = [];

    if (searchQuery.sql) {
      conditions.push(searchQuery.sql);
      params.push(...searchQuery.params);
    }

    let query = `SELECT menuid, name, remark, package, accesslevel, updateduserid, updatetime from $__s_menu`;

    if (conditions.length > 0) {
      query += ` WHERE ${conditions.join(' and ')}`;
    }

    const countRec = await db.select(`SELECT count(*) as count FROM (${query}) AS _t`, params);
    const count = countRec[0].count;

    let pageMax = Math.floor(count / pageLimit);
    if (count > 0 && pageLimit > 0) {
      if (count % pageLimit !== 0) {
        pageMax++;
      }
      if (pageMax === 0) {
        pageIndex = 0;
      } else if (pageIndex >= pageMax) {
        pageIndex = pageMax - 1;
      }
    }

    const safeOffset = Math.trunc(pageIndex * pageLimit);
    const safeLimit = Math.trunc(pageLimit);
    query += ` ORDER BY ${sortKey} DESC LIMIT ${safeLimit} OFFSET ${safeOffset}`;
    const results = await db.select(query, params);

    const response = {
      status: 'ok',
      results,
      count,
      pageIndex,
      pageMax,
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async add(req: ServerRequest, res: ServerResponse) {
    return this.save(req, res);
  }

  async save(req: ServerRequest, res: ServerResponse) {
    const db = apiCache.getDb();
    const data = req.locals.json();
    if (!data || Array.isArray(data) || !data.menuid) {
      ApiHelper.sendJson(req, res, { status: 'error', message: 'Invalid payload: expected { menuid: string, ... }.' });
      return true;
    }

    let id = data.menuid;
    if (!id) {
      ApiHelper.sendJson(req, res, { status: 'error', message: 'Menu ID is required.' });
      return true;
    }
    id = String(id).trim().toLowerCase();
    if (!/^[a-z0-9_\-#]+$/.test(id)) {
      ApiHelper.sendJson(req, res, { status: 'error', message: 'Menu ID can only contain lowercase letters, numbers, and underscores.' });
      return true;
    }

    if (!data['idReadonly'] && data['checkExists']) {
      const result = await db.selectObject('$__s_menu', ['menuid', 'updatetime'], {
        menuid: id,
      });
      if (result && result.length > 0) {
        if (data['originalUpdatetime']) {
          if (data['originalUpdatetime'] === result[0].updatetime) {
            // It's the same record the user opened, overwrite is safe.
          } else {
            const response = {
              status: 'MODIFIED_BY_OTHER',
              message: `Menu id: ${id} has been modified by someone else.`,
            };
            ApiHelper.sendJson(req, res, response);
            return true;
          }
        } else {
          const response = {
            status: 'ID_EXISTS',
            message: `Menu id: ${id} exists.`,
          };
          ApiHelper.sendJson(req, res, response);
          return true;
        }
      }
    }

    await db.deleteObject('$__s_menu', { menuid: id });
    const newStamp = Date.now();
    const result = await db.insertObject('$__s_menu', {
      menuid: id,
      name: data['name'] as string || 'Untitled',
      remark: data['remark'] as string || '',
      package: data['package'] as string || '',
      accesslevel: data['accesslevel'] as string || '0',
      json: typeof data['json'] === 'string' ? data['json'] : JSON.stringify(data['json'] || []),
      updateduserid: 1,
      updatetime: newStamp,
    });
    const response = {
      status: 'ok',
      result: result,
      newUpdatetime: newStamp,
      message: 'Menu Saved.',
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async getRecord(req: ServerRequest, res: ServerResponse) {
    const id = req.locals.urlParameters.get('id', '');

    const response = {
      status: 'error',
      message: 'Get a menu.',
      result: {} as any,
    };
    if (id) {
      const result = await selectLangFallbackRecord('$__s_menu', 'menuid', id, getDesignLang(req));
      if (result && result.length > 0) {
        let parsedJson: any[] = [];
        try {
          parsedJson = JSON.parse(result[0]['json']);
        } catch (e) {}

        response.result = {
          menuid: result[0]['menuid'],
          name: result[0]['name'],
          remark: result[0]['remark'],
          package: result[0]['package'],
          accesslevel: result[0]['accesslevel'],
          updatetime: result[0]['updatetime'],
          items: parsedJson,
        };
      }
      response.status = 'ok';
    }
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async delete(req: ServerRequest, res: ServerResponse) {
    const db = apiCache.getDb();
    const id = req.locals.urlParameters.get('id', '');

    const response = {
      status: 'ok',
      message: 'Delete a menu.',
      result: null as any,
    };
    if (id) {
      const result = await db.deleteObject('$__s_menu', { menuid: id });
      response.result = result;
      response.status = 'ok';
    }
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async export(req: ServerRequest, res: ServerResponse) {
    const db = apiCache.getDb();
    const idsParam = req.locals.query.get('ids') || '';
    let where = '';
    if (idsParam) {
      const ids = idsParam.split(',').filter(Boolean).map((id: string) => id.trim());
      if (ids.length > 0) {
        const safeIds = ids.map((id: string) => `'${id.replace(/'/g, "''")}'`).join(',');
        where = `menuid IN (${safeIds})`;
      }
    }
    await exportCSV(db, '$__s_menu', res, where);
    return true;
  }
}
