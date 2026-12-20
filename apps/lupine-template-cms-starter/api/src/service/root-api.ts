import { ApiRouter, IApiBase, StaticServer } from 'lupine.api';
import { cmsRootRoutes } from 'lupine.cms/api';
import { Api } from './api';

// The routes of the plugins (definePlugin), the text files at the root (app-ads.txt …), /sitemap.xml, /rss.xml and
// /robots.txt; /api: the API (the CMS, the admin); everything else is the web files and the pages rendered on the server.
export class RootApi implements IApiBase {
  protected router = new ApiRouter();

  constructor() {
    // first: a plugin may answer under /api too (/api/sharing/…)
    cmsRootRoutes(this.router);
    this.router.use('/api', new Api().getRouter());

    const staticServer = new StaticServer();
    this.router.use('*', staticServer.processRequest.bind(staticServer));
  }

  public getRouter(): ApiRouter {
    return this.router;
  }
}
