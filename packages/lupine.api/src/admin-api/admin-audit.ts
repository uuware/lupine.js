import * as fs from 'fs/promises';
import path from 'path';
import { ServerResponse } from 'http';
import { IApiBase, Logger, ServerRequest, ApiRouter, ApiHelper, apiCache } from 'lupine.api';
import { DEV_ADMIN_SESSION_NAME, verifyDevAdminToken } from '../lib/utils/dev-session';
import { getClientIp } from '../lib/utils/client-ip';

const logger = new Logger('admin-audit');
const MAX_BYTES = 5 * 1024 * 1024;
const auditFile = () => path.join(apiCache.getAppData().dataPath, 'admin-audit.log');
// failed sign-ins (of anybody) in a file of their own: many of them can't push what admins did out of the log
const failedFile = () => path.join(apiCache.getAppData().dataPath, 'admin-audit-failed.log');
const OLDER = 4; // files kept besides the one written to (.1 is the newest)
const OLDER_FAILED = 1;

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

const append = async (file: string, older: number, row: AuditRow) => {
  const st = await fs.stat(file).catch(() => null);
  if (st && st.size > MAX_BYTES) {
    for (let i = older - 1; i >= 1; i--) await fs.rename(`${file}.${i}`, `${file}.${i + 1}`).catch(() => undefined);
    await fs.rename(file, file + '.1');
  }
  await fs.appendFile(file, JSON.stringify(row) + '\n', { mode: 0o600 });
};

// the same failure of the same address again within a minute: counted, one line with the number when the minute is over
type Repeated = { row: AuditRow; n: number };
const repeated = new Map<string, Repeated>();
const failedOnce = async (row: AuditRow) => {
  const file = failedFile();
  const key = [file, row.ip, row.action, row.detail].join('|');
  const before = repeated.get(key);
  if (before) return void before.n++;
  if (repeated.size > 5000) return; // a flood from everywhere: the log of the login guard has it
  const r: Repeated = { row, n: 0 };
  repeated.set(key, r);
  setTimeout(() => {
    repeated.delete(key);
    if (r.n) void append(file, OLDER_FAILED, { ...row, at: new Date().toISOString(), detail: JSON.stringify({ more: r.n, within: '1 minute' }) }).catch(() => undefined);
  }, 60000).unref();
  await append(file, OLDER_FAILED, row);
};

/**
 * Who did what in the dev admin: one JSON line per action in <data>/admin-audit.log (and the four before, .1 to .4);
 * failed sign-ins in admin-audit-failed.log. A file and not a table, so that it also works when the database doesn't.
 * Never put passwords, tokens or contents into detail.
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
    if (action === 'login.failed') await failedOnce(row);
    else await append(auditFile(), OLDER, row);
  } catch (e: any) {
    logger.error(`audit ${action}: ${e?.message}`);
  }
};

const allFiles = () => [...[4, 3, 2, 1].map((i) => `${auditFile()}.${i}`), auditFile(), failedFile() + '.1', failedFile()];

/** removes what is older than `days`; returns the number of removed rows */
export const cleanAudit = async (days: number) => {
  const limit = new Date(Date.now() - days * 24 * 3600000).toISOString();
  let removed = 0;
  for (const file of allFiles()) {
    const rows = await readRows(file);
    const keep = rows.filter((r) => r.at >= limit);
    if (keep.length === rows.length) continue;
    removed += rows.length - keep.length;
    await fs.writeFile(file, keep.map((r) => JSON.stringify(r) + '\n').join(''), { mode: 0o600 });
  }
  return removed;
};

export const auditRows = async () =>
  (await Promise.all(allFiles().map(readRows))).flat().sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));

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
