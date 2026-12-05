// The API of an app whose lupine.json has no "apiEntryPoint": its web files, and its pages rendered on the server.
// lupine-build builds this one in its place.
import { ApiModule, ApiRouter, IApiBase, StaticServer } from 'lupine.api';

class DefaultApi implements IApiBase {
  protected router = new ApiRouter();

  constructor() {
    const staticServer = new StaticServer();
    this.router.use('*', staticServer.processRequest.bind(staticServer));
  }

  public getRouter(): ApiRouter {
    return this.router;
  }
}

export const apiModule = new ApiModule(new DefaultApi());
