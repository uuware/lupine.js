/**
 * A persistent storage for the Api (stored in primary process)
 */
import { IAppSharedStorage } from '../models';
import { SimpleStorageDataProps } from '../models';
import { apiCache } from './api-cache';

// ApiSharedStorage is used in api module to store variables under appName scope, but is stored in one place - primary process
export class ApiSharedStorage {
  private storage: IAppSharedStorage | undefined;

  public setAppSharedStorage(storage: IAppSharedStorage): void {
    this.storage = storage;
  }
  public getAppSharedStorage(): IAppSharedStorage {
    if (!this.storage) {
      throw new Error('AppSharedStorage not initialized');
    }
    return this.storage;
  }

  // called from primary before exit, or from api to save changes
  async save() {
    const appName = apiCache.getAppName();
    await this.getAppSharedStorage().save(appName);
  }

  get(key: string): Promise<string> {
    const appName = apiCache.getAppName();
    return this.getAppSharedStorage().get(appName, key);
  }
  getWeb(key: string): Promise<string> {
    const appName = apiCache.getAppName();
    return this.getAppSharedStorage().getWeb(appName, key);
  }
  getApi(key: string): Promise<string> {
    const appName = apiCache.getAppName();
    return this.getAppSharedStorage().getApi(appName, key);
  }
  getWebAll(): Promise<SimpleStorageDataProps> {
    const appName = apiCache.getAppName();
    return this.getAppSharedStorage().getWebAll(appName);
  }
  getApiAll(): Promise<SimpleStorageDataProps> {
    const appName = apiCache.getAppName();
    return this.getAppSharedStorage().getApiAll(appName);
  }
  getWithPrefix(prefixKey: string): Promise<SimpleStorageDataProps> {
    const appName = apiCache.getAppName();
    return this.getAppSharedStorage().getWithPrefix(appName, prefixKey);
  }

  set(key: string, value: any) {
    const appName = apiCache.getAppName();
    return this.getAppSharedStorage().set(appName, key, value);
  }
  setWeb(key: string, value: any) {
    const appName = apiCache.getAppName();
    return this.getAppSharedStorage().setWeb(appName, key, value);
  }
  setApi(key: string, value: any) {
    const appName = apiCache.getAppName();
    return this.getAppSharedStorage().setApi(appName, key, value);
  }

  /** A value of this app for all workers that is never saved: undefined when there is none or it expired. */
  getTemp(key: string): Promise<string | undefined> {
    return this.getAppSharedStorage().getTemp(this.appNameAnywhere(), key);
  }
  /** Kept for ttlSeconds (an hour), in memory of the primary process; undefined removes it. */
  setTemp(key: string, value: string | undefined, ttlSeconds?: number) {
    return this.getAppSharedStorage().setTemp(this.appNameAnywhere(), key, value, ttlSeconds);
  }
  /** The temporary values whose keys start with prefixKey, the oldest written first. */
  getTempWithPrefix(prefixKey: string): Promise<SimpleStorageDataProps> {
    return this.getAppSharedStorage().getTempWithPrefix(this.appNameAnywhere(), prefixKey);
  }
  // also outside a request (a WebSocket's message, a timer): the app of this API
  private appNameAnywhere() {
    return apiCache.getAppData()?.appName || apiCache.getAppName();
  }
}

// this can be used in app, but in api, it should use getAppStorage()
export const apiStorage = /* @__PURE__ */ new ApiSharedStorage();
