import { ServerResponse } from 'http';
import { ApiHelper, ApiRouter, IApiBase, ServerRequest } from 'lupine.api';
import { getMaintenance, setMaintenance } from '../api/maintenance';
import { BadRequestException } from '../shared/http-exceptions';
import { adminAudit, auditRows, cleanAudit } from './admin-audit';
import { adminTokenHelper } from './admin-token-helper';
import { getClientIp } from '../lib/utils/client-ip';

/** Maintenance mode and clean-ups. */
export class AdminMaintenance implements IApiBase {
  protected router = new ApiRouter();

  constructor() {
    this.router.use('/load', this.load.bind(this));
    this.router.post('/save', this.save.bind(this));
    this.router.post('/cleanup', this.cleanup.bind(this));
  }

  public getRouter(): ApiRouter {
    return this.router;
  }

  async load(req: ServerRequest, res: ServerResponse) {
    const tokens = await adminTokenHelper.list();
    const audit = await auditRows();
    return ApiHelper.sendJson(req, res, {
      status: 'ok',
      mode: (await getMaintenance(true)) as any,
      ip: getClientIp(req),
      stats: {
        tokens: tokens.length,
        expiredTokens: tokens.filter((t) => t.expires && t.expires < Date.now()).length,
        audit: audit.length,
        auditOldest: audit.length ? audit[audit.length - 1].at : '',
      },
    });
  }

  // { enabled, message, allowIps: [...] }
  async save(req: ServerRequest, res: ServerResponse) {
    const data = req.locals.json() as any;
    if (!data || Array.isArray(data)) throw new BadRequestException();
    const old = await getMaintenance(true);
    const enabled = data.enabled === true;
    const allowIps = (Array.isArray(data.allowIps) ? data.allowIps : []).map(String).filter(Boolean).slice(0, 100);
    const since = enabled ? (old.enabled && old.since) || Date.now() : undefined;
    // an admin's: stays until an admin ends it (a backup that opened it does not close it any more)
    await setMaintenance({ enabled, message: String(data.message || '').slice(0, 2000), allowIps, since, by: enabled ? 'admin' : undefined });
    await adminAudit(req, 'maintenance.' + (enabled ? 'on' : 'off'), { allowIps });
    return ApiHelper.sendJson(req, res, { status: 'ok' });
  }

  // { what: 'tokens' | 'audit', days }
  async cleanup(req: ServerRequest, res: ServerResponse) {
    const data = req.locals.json() as any;
    let removed = 0;
    if (data?.what === 'tokens') removed = await adminTokenHelper.removeExpired();
    else if (data?.what === 'audit') removed = await cleanAudit(Math.max(7, Number(data.days) || 180));
    else throw new BadRequestException();
    await adminAudit(req, 'maintenance.cleanup', { what: data.what, removed });
    return ApiHelper.sendJson(req, res, { status: 'ok', removed });
  }
}
