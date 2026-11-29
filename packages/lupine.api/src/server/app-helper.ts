import { Logger } from '../lib';
import path from 'path';
import { appCache } from './app-cache';
import { AppCacheGlobal, AppCacheKeys, ApiConfigProps, HostToPathProps, IApiModule, setAppCache } from '../models';
import { appStorage } from './app-shared-storage';
import { loadSsrRoots } from './app-load-roots';

class AppHelper {
  logger: Logger = new Logger('app-helper');

  constructor() {}

  private resolveApiEntryPath(appConfig: HostToPathProps): string {
    if (appConfig.apiPath) {
      return appConfig.apiPath.endsWith('.js')
        ? path.resolve(appConfig.apiPath)
        : path.join(path.resolve(appConfig.apiPath), 'index.js');
    }
    return path.join(process.cwd(), 'dist/server_root', appConfig.appName + '_api/index.js');
  }

  async loadApi(config: ApiConfigProps) {
    const initializedApps = new Set<string>();
    for (let appConfig of config.webHostMap) {
      appCache.set(appConfig.appName, AppCacheKeys.API_CONFIG, appConfig);
    }
    for (let appConfig of config.webHostMap) {
      if (initializedApps.has(appConfig.appName)) {
        continue;
      }
      initializedApps.add(appConfig.appName);
      await this.callInitApi(appConfig);
    }
  }

  async callInitApi(appConfig: HostToPathProps) {
    const apiPath = this.resolveApiEntryPath(appConfig);
    try {
      const module = require(apiPath);
      this.logger.debug(`========= ${appConfig.appName} apiModule loaded: ${Object.keys(module || {}).join(', ')}`);

      if (module && module.apiModule && typeof module.apiModule.initApi === 'function') {
        const apiModule = module.apiModule as IApiModule;
        appCache.set(appConfig.appName, AppCacheKeys.API_MODULE, apiModule);

        // getAppCache should be only called inside api scope, but set it in app scope in case it's used
        setAppCache(appCache);
        await apiModule.initApi(appConfig, appCache, appStorage);
      }
    } catch (err: any) {
      this.logger.error(`appName: ${appConfig.appName}, load api error: `, err.message);
    }
  }

  async refreshApi(appConfig: HostToPathProps) {
    if (!appConfig) {
      return;
    }
    const prevModule = appCache.get(appConfig.appName, AppCacheKeys.API_MODULE) as IApiModule | undefined;
    if (prevModule && typeof prevModule.unloadApi === 'function') {
      try {
        await prevModule.unloadApi();
      } catch (err: any) {
        this.logger.warn(`appName: ${appConfig.appName}, unloadApi error: `, err?.message || String(err));
      }
    }

    const ssrRootsMap = appCache.get(AppCacheGlobal, AppCacheKeys.SSR_ROOTS) as Map<string, Set<string>> | undefined;
    if (ssrRootsMap && appConfig.webPath) {
      const roots = new Set<string>();
      await loadSsrRoots(appConfig.webPath, roots);
      ssrRootsMap.set(appConfig.webPath, roots);
    }

    const apiPath = this.resolveApiEntryPath(appConfig);
    const apiDir = path.dirname(apiPath);
    for (const cachedPath of Object.keys(require.cache)) {
      if (
        cachedPath.endsWith('.js') &&
        !cachedPath.includes(path.sep + 'node_modules' + path.sep) &&
        (cachedPath === apiPath || cachedPath.startsWith(apiDir + path.sep))
      ) {
        console.log(`${process.pid} - clear cache: ${cachedPath}`);
        delete require.cache[cachedPath];
      }
    }
    await this.callInitApi(appConfig);
  }
}

export const appHelper = /* @__PURE__ */ new AppHelper();
