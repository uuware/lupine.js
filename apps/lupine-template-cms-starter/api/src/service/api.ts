import { promises as fs } from 'fs';
import path from 'path';
import { ServerResponse } from 'http';
import { AdminApi, ApiHelper, apiCache, ApiRouter, IApiBase, ServerRequest } from 'lupine.api';
import { CmsApi, CmsBundle } from 'lupine.cms/api';
import { starterBundle } from 'lupine.cms/templates';
import { useSiteAdminLogin } from './admin-login';

// The routes under /api: the CMS (/api/cms: the pages for visitors and the apps, the designer's calls), the admin of
// lupine.api.
//
// A new site (no page, collection or flow yet) starts with api/resources/site.cms.json when it is there (a file that
// the admin exports: Site › Export / import), otherwise with the starter site of lupine.cms: sample pages, articles,
// a contact form that a flow saves.
const siteFile = async (): Promise<CmsBundle> => {
  const file = path.join(apiCache.getAppData().dataPath, 'resources', 'site.cms.json');
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (e: any) {
    if (e?.code !== 'ENOENT') console.error(`${file}: ${e?.message || e}`);
    return starterBundle();
  }
};

export class Api implements IApiBase {
  protected router = new ApiRouter();

  constructor() {
    useSiteAdminLogin();
    // CSRF: a POST from a page of another site is refused. Browsers send Origin with every POST; the apps send none.
    this.router.setFilter(async (req: ServerRequest, res: ServerResponse) => {
      const method = (req.method || 'GET').toUpperCase();
      const origin = req.headers.origin;
      if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS' || !origin) return false;
      try {
        const originHost = new URL(origin).host.toLowerCase();
        const originHostname = originHost.split(':')[0];
        const requestHost = (req.headers.host || '').toLowerCase();
        const trustedHosts: string[] = (req.locals?.hostPath?.hosts || []).map((h: string) => h.toLowerCase());
        if (originHost === requestHost || trustedHosts.some((h) => originHostname === h || originHost === h || originHostname.endsWith('.' + h))) return false;
      } catch {
        // not a URL (Origin: null)
      }
      ApiHelper.sendJson(req, res, { status: 'error', code: 'forbidden_origin', message: 'Forbidden: invalid request origin.' } as any, 403);
      return true;
    });

    this.router.use('/admin', new AdminApi().getRouter());
    this.router.use('/cms', new CmsApi({ langs: ['zh', 'en'], members: true, seedBundle: siteFile }).getRouter());
    this.router.use('*', async (req: ServerRequest, res: ServerResponse) => {
      ApiHelper.sendJson(req, res, { status: 'error', code: 'not_found', message: 'No such route.' } as any, 404);
      return true;
    });
  }

  public getRouter(): ApiRouter {
    return this.router;
  }
}
