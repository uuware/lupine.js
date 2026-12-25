import { DbConfig, DbHelper, HostToPathProps, IApiBase, loadEnv, ServerRequest } from 'lupine.api';
import { ServerResponse } from 'http';
import path from 'path';
import { apiCache, asyncLocalStorage, bindRenderPageFunctions } from '.';
import {
  AppCacheGlobal,
  AppCacheKeys,
  AsyncStorageProps,
  IApiModule,
  IAppCache,
  IAppSharedStorage,
  RenderPageFunctionsProps,
  setAppCache,
} from '../models';
import { apiStorage } from './api-shared-storage';
import { maintenanceGate } from './maintenance';
import { healthGate } from './health';
// the job site-backup is defined when this is loaded
import '../admin-api/site-backup';
import { startJobs, stopJobs } from './jobs';
import { TEMPORARY_DEV_ADMIN } from '../admin-api/admin-api-helper';
import { closeAllWsRooms } from './ws-rooms';
import { baseUrl, fetchData } from './service/fetch-data';
import { assignToServerDevServiceProxy } from './dev-service-proxy';
import { assignFromServerControlProxy } from './server-control-proxy';

const defaultRenderPageFunctions: Partial<RenderPageFunctionsProps> = {
  baseUrl,
  fetchData,
};
/** for the log: the address of a database has its password in it, the options of TLS may have a key */
const hideDbSecrets = (c: any) => ({
  ...c,
  ...(c.connectionString && { connectionString: '******' }),
  ...(c.ssl && typeof c.ssl !== 'boolean' && { ssl: '(set)' }),
});

export class ApiModule implements IApiModule {
  rootApi: IApiBase;
  constructor(api: IApiBase, renderPageFunctions: Partial<RenderPageFunctionsProps> = defaultRenderPageFunctions) {
    this.rootApi = api;
    bindRenderPageFunctions(renderPageFunctions);
  }

  public async processApi(store: AsyncStorageProps, url: string, req: ServerRequest, res: ServerResponse) {
    let result = false;
    // Check if we are already in the exact same request execution context
    const currentStore = asyncLocalStorage.getStore();
    if (currentStore && currentStore.uuid === store.uuid && currentStore.req === store.req) {
      if (await this.rootApi.getRouter().handleRequest(url, req, res)) {
        return true;
      }
      return false;
    }

    await asyncLocalStorage.run(store, async () => {
      if ((await healthGate(url, req, res)) || (await maintenanceGate(url, req, res))) {
        result = true;
        return true;
      }
      if (await this.rootApi.getRouter().handleRequest(url, req, res)) {
        result = true;
        return true;
      }
    });
    return result;
  }



  /** A WebSocket request: the same router, req.locals.upgrade has the socket, res is an UpgradeResponse (see api.ws). */
  public async processUpgrade(store: AsyncStorageProps, url: string, req: ServerRequest, res: ServerResponse) {
    let result = false;
    await asyncLocalStorage.run(store, async () => {
      if (await maintenanceGate(url, req, res)) {
        result = true;
        return;
      }
      result = await this.rootApi.getRouter().handleRequest(url, req, res);
    });
    return result;
  }

  // appCache is from app-helper (parent scope), not the same in current scope
  public async initApi(appConfig: HostToPathProps, appCacheFromApp: IAppCache, appStorageFromApp: IAppSharedStorage) {
    // const evnFile = appCacheFromApp.get(AppCacheGlobal, AppCacheKeys.APP_ENV_FILE);
    // if (evnFile) {
    //   await loadEnv(evnFile);
    // }

    // set app's instances to api
    setAppCache(appCacheFromApp);
    // setAppStorage(appStorageFromApp);
    apiStorage.setAppSharedStorage(appStorageFromApp);
    // set RENDER_PAGE_FUNCTIONS to API module

    assignToServerDevServiceProxy(appCacheFromApp.get(AppCacheGlobal, AppCacheKeys.DEV_SERVICE_PROXY));
    assignFromServerControlProxy(appCacheFromApp.get(AppCacheGlobal, AppCacheKeys.SERVER_CONTROL_PROXY));

    console.log(`appConfig: `, {
      ...appConfig,
      dbConfig: appConfig.dbConfig
        ? {
            ...appConfig.dbConfig,
            password: appConfig.dbConfig.password ? '******' : '',
            // the address of a database has its password in it (postgres://user:password@…)
            // (and the options of TLS a key)
            ...(appConfig.dbConfig.postgresConfig && { postgresConfig: hideDbSecrets(appConfig.dbConfig.postgresConfig) }),
            ...(appConfig.dbConfig.mysqlConfig && { mysqlConfig: hideDbSecrets(appConfig.dbConfig.mysqlConfig) }),
            ...(appConfig.dbConfig.oracleConfig?.connectString && {
              // (a password may have / and @ in it: only what is after the last @, the host)
              oracleConfig: { ...appConfig.dbConfig.oracleConfig, connectString: appConfig.dbConfig.oracleConfig.connectString.replace(/^.*@/s, '******@') },
            }),
          }
        : appConfig.dbConfig,
    });
    apiCache.set(apiCache.KEYS.APP_DATA, appConfig);
    if (TEMPORARY_DEV_ADMIN) console.warn('!!! Built with TEMPORARY_DEV_ADMIN: the dev admin has the shell and the files of the whole machine. Build with false and deploy again when the work is done.');
    // apiCache.set(apiCache.KEYS.APP_CACHE, appCache);

    // await this.initConfig(appConfig);
    apiCache.clearTemplateCache();

    if (appConfig.dbConfig.type === 'sqlite') {
      // copies: a server may give the apps one config object, and the file of each app is in its own data folder
      const sqliteConfig = { ...appConfig.dbConfig.sqliteConfig };
      const filename = sqliteConfig.filename || 'sqlite3.db';
      sqliteConfig.filename =
        filename !== ':memory:' && !path.isAbsolute(filename) ? path.join(appConfig.dataPath, filename) : filename;
      appConfig.dbConfig = { ...appConfig.dbConfig, sqliteConfig };
    }

    if (appConfig.dbConfig.type && appConfig.dbConfig.type !== 'none') {
      await this.initDb(appConfig.dbConfig);
    }
    // the jobs at their times (the backup of the site: off until the admin sets a time; those of the app)
    startJobs();
  }

  private async initDb(config: DbConfig) {
    const db = await DbHelper.createInstance(config);
    apiCache.set(apiCache.KEYS.DB, db);
    return db;
  }

  public async unloadApi() {
    stopJobs();
    closeAllWsRooms();
    apiCache.clearTemplateCache();
    const db = apiCache.getDb();
    if (db && typeof db.close === 'function') {
      await db.close();
      apiCache.set(apiCache.KEYS.DB, undefined);
    }
  }

  // private async initConfig(appConfig: HostToPathProps) {
  //   await AppConfig.load(appConfig.dataPath);
  // }
}
