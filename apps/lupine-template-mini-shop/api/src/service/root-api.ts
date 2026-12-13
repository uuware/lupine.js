import { ApiRouter, IApiBase, StaticServer } from 'lupine.api';
import { Api } from './api';

// /api: the API of the app (api.ts: the orders and bookings, the admin); everything else is the web files (the page, the app)
// and the pages rendered on the server.
export class RootApi implements IApiBase {
  protected router = new ApiRouter();

  constructor() {
    this.router.use('/api', new Api().getRouter());

    const staticServer = new StaticServer();
    this.router.use('*', staticServer.processRequest.bind(staticServer));
  }

  public getRouter(): ApiRouter {
    return this.router;
  }
}
