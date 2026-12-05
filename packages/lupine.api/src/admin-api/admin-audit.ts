import * as fs from 'fs/promises';
import path from 'path';
import { ServerResponse } from 'http';
import { IApiBase, Logger, ServerRequest, ApiRouter, ApiHelper, apiCache } from 'lupine.api';
import { DEV_ADMIN_SESSION_NAME, verifyDevAdminToken } from '../lib/utils/dev-session';
import { getClientIp } from '../lib/utils/client-ip';

const logger = new Logger('admin-audit');
const MAX_BYTES = 5 * 1024 * 1024;
const auditFile = () => path.join(apiCache.getAppData().dataPath, 'admin-audit.log');

export type AuditRow = { at: string; who: string; ip: string; action: string; detail?: string };

const readRows = async (file: string): Promise<AuditRow[]> => {
  const text = await fs.readFile(file, 'utf8').catch(() => '');
  return text.split('\n').flatMap((line) => {
    try {
      return line ? [JSON.parse(line) as AuditRow] : [];
    } catch {
      return [];
    }
  });
};

/**
 * Who did what in the dev admin: one JSON line per action in <data>/admin-audit.log (and the one before, .1). A file and
 * not a table, so that it also works when the database doesn't. Never put passwords, tokens or contents into detail.
 */
export const adminAudit = async (req: ServerRequest, action: string, detail?: unknown, who?: string) => {
  try {
    if (!who) {
      const verified = verifyDevAdminToken(req.locals.cookies().get(DEV_ADMIN_SESSION_NAME, ''));
      who = verified.valid ? verified.session.u : 'token';
    }
    const row: AuditRow = {
      at: new Date().toISOString(),
      who: String(who).slice(0, 100),
      ip: getClientIp(req),
      action,
      ...(detail === undefined ? {} : { detail: JSON.stringify(detail).slice(0, 2000) }),
    };
    const file = auditFile();
    const st = await fs.stat(file).catch(() => null);
    if (st && st.size > MAX_BYTES) await fs.rename(file, file + '.1');
    await fs.appendFile(file, JSON.stringify(row) + '\n', { mode: 0o600 });
  } catch (e: any) {
    logger.error(`audit ${action}: ${e?.message}`);
  }
};

/** removes what is older than `days`; returns the number of removed rows */
export const cleanAudit = async (days: number) => {
  const limit = new Date(Date.now() - days * 24 * 3600000).toISOString();
  let removed = 0;
  for (const file of [auditFile() + '.1', auditFile()]) {
    const rows = await readRows(file);
    const keep = rows.filter((r) => r.at >= limit);
    if (keep.length === rows.length) continue;
    removed += rows.length - keep.length;
    await fs.writeFile(file, keep.map((r) => JSON.stringify(r) + '\n').join(''), { mode: 0o600 });
  }
  return removed;
};

export const auditRows = async () =>
  [...(await readRows(auditFile() + '.1')), ...(await readRows(auditFile()))].reverse();

export class AdminAudit implements IApiBase {
  protected router = new ApiRouter();

  constructor() {
    this.router.use('/list', this.list.bind(this));
  }

  public getRouter(): ApiRouter {
    return this.router;
  }

  async list(req: ServerRequest, res: ServerResponse) {
    const q = (req.locals.query.get('q') || '').trim().toLowerCase();
    const offset = Math.max(0, Number(req.locals.query.get('offset')) || 0);
    const limit = Math.min(500, Math.max(1, Number(req.locals.query.get('limit')) || 100));
    const rows = (await auditRows()).filter((r) => !q || JSON.stringify(Object.values(r)).toLowerCase().includes(q));
    ApiHelper.sendJson(req, res, { status: 'ok', rows: rows.slice(offset, offset + limit) as any, total: rows.length });
    return true;
  }
}
