import { ServerResponse } from 'http';
import { AsyncStorageProps } from './async-storage-props';
import { ServerRequest } from './locals-props';
import { HostToPathProps } from './host-to-path-props';
import { IAppCache } from './app-cache-props';
import { IAppSharedStorage } from './app-shared-storage-props';
export interface IApiModule {
  processApi(store: AsyncStorageProps, url: string, req: ServerRequest, res: ServerResponse): Promise<boolean>;
  /**
   * A WebSocket request (upgrade): the router finds its api.ws, req.locals.upgrade has the socket. res answers it with HTTP
   * when it is refused (a filter, 404). Missing in apps built with an older lupine.api: the server answers 404.
   */
  processUpgrade?(store: AsyncStorageProps, url: string, req: ServerRequest, res: ServerResponse): Promise<boolean>;
  initApi(appConfig: HostToPathProps, appCache: IAppCache, appStorage: IAppSharedStorage): Promise<void>;
  unloadApi?(): Promise<void>;
}
