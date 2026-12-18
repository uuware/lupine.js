import { ApiRouter, IApiBase, StaticServer } from 'lupine.api';
import { cmsSeoRoutes } from 'lupine.cms/api';
import { Api } from './api';

// /api: the API (the CMS, the admin); everything else is the web files and the pages rendered on the server.
export class RootApi implements IApiBase {
  protected router = new ApiRouter();

  constructor() {
    this.router.use('/api', new Api().getRouter());
    // /sitemap.xml, /rss.xml, /robots.txt at the root of the site (search engines look there)
    cmsSeoRoutes(this.router);

    const staticServer = new StaticServer();
    this.router.use('*', staticServer.processRequest.bind(staticServer));
  }

  public getRouter(): ApiRouter {
    return this.router;
  }
}
