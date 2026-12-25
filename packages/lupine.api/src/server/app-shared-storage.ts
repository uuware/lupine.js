/**
 * A persistent storage to store data in primary process and share to all workers
 *
 * You should use apiStorage in api module
 */
import * as fs from 'fs/promises';
import * as path from 'path';
import cluster from 'cluster';
import { SimpleStorage } from '../shared';
import { canSeal, FsUtils, Logger, openValues, sealValues } from '../lib';
import {
  SimpleStorageDataProps,
  AppSharedStorageApiPrefix,
  AppSharedStorageMessageId,
  AppSharedStorageWebPrefix,
  IAppSharedStorage,
  StorageMessageFromSubProcess,
} from '../models';
import { registerMessageHandlerFromPrimary, registerMessageHandlerFromWorker } from './app-message';

// in Api scope, use ApiSharedStorage instead of this
// storage cross clusters, loaded when start and saved before exist
const TEMP_TTL_SECONDS = 3600;
const TEMP_CLEAN_MS = 3600 * 1000;
const tempMaxEntries = () => parseInt(process.env.TEMP_MAX_ENTRIES || '', 10) || 10000;

export class AppSharedStorage implements IAppSharedStorage {
  private static instance: IAppSharedStorage;
  configMap: { [key: string]: { fPath: string; storage: SimpleStorage; unreadable?: { [key: string]: unknown } } } = {};
  // temporary values, only in the primary process and never saved: appName -> key -> value (the oldest first)
  private tempMap = new Map<string, Map<string, { value: string; expires: number }>>();
  private tempTimer: NodeJS.Timeout | undefined;
  logger = new Logger('app-shared-storage');

  private constructor() { }

  public static getInstance(): IAppSharedStorage {
    if (!AppSharedStorage.instance) {
      AppSharedStorage.instance = new AppSharedStorage();
    }
    return AppSharedStorage.instance;
  }

  public initializeIPC() {
    registerMessageHandlerFromPrimary(
      AppSharedStorageMessageId,
      this.messageFromPrimaryProcess.bind(this) as any
    );
    registerMessageHandlerFromWorker(
      AppSharedStorageMessageId,
      this.messageFromSubProcess.bind(this) as any
    );
    if (cluster.isPrimary && !this.tempTimer) {
      this.tempTimer = setInterval(() => this.cleanTemp(), TEMP_CLEAN_MS);
      this.tempTimer.unref?.();
    }
  }

  /** removes the expired temporary values */
  cleanTemp(now = Date.now()) {
    for (const [appName, map] of this.tempMap) {
      for (const [key, item] of map) if (item.expires <= now) map.delete(key);
      if (!map.size) this.tempMap.delete(appName);
    }
  }
  private getTempInPrimary(appName: string, key: string): string | undefined {
    const map = this.tempMap.get(appName);
    const item = map?.get(key);
    if (!item) return undefined;
    if (item.expires <= Date.now()) {
      map!.delete(key);
      return undefined;
    }
    return item.value;
  }
  private getTempWithPrefixInPrimary(appName: string, prefixKey: string): SimpleStorageDataProps {
    const now = Date.now();
    const result: SimpleStorageDataProps = {};
    for (const [key, item] of this.tempMap.get(appName) || []) {
      if (key.startsWith(prefixKey) && item.expires > now) result[key] = item.value;
    }
    return result;
  }
  private setTempInPrimary(appName: string, key: string, value: string | undefined, ttlSeconds?: number) {
    let map = this.tempMap.get(appName);
    if (value === undefined || value === null) {
      map?.delete(key);
      return;
    }
    if (!map) this.tempMap.set(appName, (map = new Map()));
    map.delete(key); // to the end: the newest
    const max = tempMaxEntries();
    if (map.size >= max) {
      this.cleanTemp();
      if (!this.tempMap.has(appName)) this.tempMap.set(appName, map);
      let dropped = 0;
      for (const oldest of map.keys()) {
        if (map.size < max) break;
        map.delete(oldest);
        dropped++;
      }
      if (dropped) this.logger.warn(`Temporary values of ${appName} are full (${max}): ${dropped} of the oldest dropped`);
    }
    const ttl = ttlSeconds && ttlSeconds > 0 ? ttlSeconds : TEMP_TTL_SECONDS;
    map.set(key, { value: String(value), expires: Date.now() + ttl * 1000 });
  }

  private getWorker(workerId: number) {
    return cluster.workers?.[workerId];
  }

  private getStorageMap(appName: string) {
    let storage = this.configMap[appName];
    if (!storage) {
      this.configMap[appName] = { fPath: '', storage: new SimpleStorage({}) };
      storage = this.configMap[appName];
    }
    return storage;
  }
  private getStorage(appName: string): SimpleStorage {
    return this.getStorageMap(appName).storage;
  }

  // this is primary, msg is from a client
  messageFromSubProcess(msg: any) {
    const msgObject = msg as StorageMessageFromSubProcess;
    if (
      !cluster.isPrimary ||
      !msgObject.action ||
      !msgObject.key ||
      (!msgObject.appName && msgObject.action !== 'save') ||
      !msgObject.workerId
    ) {
      console.error('AppStorage got wrong message: ', msgObject);
      return;
    }

    if (msgObject.action === 'get') {
      const storage = this.getStorage(msgObject.appName);
      const value = storage.get(msgObject.key, '');
      // console.log(`AppStorage get value from ${msgObject.pid} in ${process.pid}, for key: ${msgObject.key}`);
      // send message back to the worker from the worker id
      const worker = this.getWorker(msgObject.workerId);
      if (!worker) {
        console.error("AppStorage can' find the worker: ", msgObject);
        return;
      }
      worker.send({
        value,
        ...msgObject,
      });
    } else if (msgObject.action === 'getWithPrefix') {
      const storage = this.getStorage(msgObject.appName);
      const value = storage.getWithPrefix(msgObject.key);
      const worker = this.getWorker(msgObject.workerId);
      if (!worker) {
        console.error("AppStorage can' find the worker: ", msgObject);
        return;
      }
      worker.send({
        value: JSON.stringify(value),
        ...msgObject,
      });
    } else if (msgObject.action === 'getTemp') {
      const worker = this.getWorker(msgObject.workerId);
      if (!worker) {
        console.error("AppStorage can' find the worker: ", msgObject);
        return;
      }
      worker.send({ ...msgObject, value: this.getTempInPrimary(msgObject.appName, msgObject.key) });
    } else if (msgObject.action === 'getTempWithPrefix') {
      const worker = this.getWorker(msgObject.workerId);
      if (!worker) {
        console.error("AppStorage can' find the worker: ", msgObject);
        return;
      }
      worker.send({ ...msgObject, value: JSON.stringify(this.getTempWithPrefixInPrimary(msgObject.appName, msgObject.key)) });
    } else if (msgObject.action === 'setTemp') {
      this.setTempInPrimary(msgObject.appName, msgObject.key, msgObject.value, msgObject.ttl);
    } else if (msgObject.action === 'set') {
      const storage = this.getStorage(msgObject.appName);
      storage.set(msgObject.key, msgObject.value);
    } else if (msgObject.action === 'load') {
      this.load(msgObject.appName, msgObject.rootPath || '').catch(e => {
        this.logger.error(`Load error: ${e.message}`);
      });
    } else if (msgObject.action === 'save') {
      this.save(msgObject.appName || undefined)
        .then(() => {
          if (msgObject.uniqueKey) {
            const worker = this.getWorker(msgObject.workerId);
            worker?.send({ ...msgObject, action: 'saveDone' });
          }
        })
        .catch(e => {
          this.logger.error(`Save error: ${e.message}`);
          if (msgObject.uniqueKey) {
            const worker = this.getWorker(msgObject.workerId);
            worker?.send({ ...msgObject, action: 'saveDone', error: e?.message || 'Save failed' });
          }
        });
    } else {
      this.logger.warn(`Unknown message: ${msgObject.action}`);
    }
  }

  // this is a worker and msg is from Primary
  // when debug is on, it's in primary, but it shouldn't receive those msgs
  // mainly for get (a worker requests a get, primaary sends the value back to here)
  messageFromPrimaryProcess(msg: any) {
    AppSharedStorageWorker.messageFromPrimaryProcess(msg as StorageMessageFromSubProcess);
  }

  // should be only called from primary when the app is starting
  async load(appName: string, rootPath: string) {
    if (!cluster.isPrimary) {
      // throw new Error('AppStorage.load should be only called from primary');
      await AppSharedStorageWorker.load(appName, rootPath);
      return;
    }

    const map = this.getStorageMap(appName);
    map.fPath = path.join(rootPath, 'config.json');

    let tempPath = map.fPath;
    try {
      if (!(await FsUtils.pathExist(tempPath))) {
        tempPath = path.join(rootPath, 'resources', 'config_default.json');
        // an app without settings of its own (no api/resources/config_default.json)
        if (!(await FsUtils.pathExist(tempPath))) return;
      }

      let json;
      if ((json = await fs.readFile(tempPath, 'utf-8'))) {
        // it will still save to map.fPath
        // the values are encrypted in the file (sealed.ts), plain ones are read too
        const { values, unreadable, plain } = openValues(JSON.parse(json));
        map.storage.setContent(values);
        map.unreadable = unreadable;
        const lost = Object.keys(unreadable);
        if (lost.length) this.logger.error(`${tempPath}: ${lost.length} settings can't be read with CRYPTO_KEY (is it another one? the old one goes into CRYPTO_KEY_OLD): ${lost.join(', ')}`);
        // plain ones of an older version, or written by hand: encrypted now
        map.storage.Dirty = tempPath === map.fPath && plain && canSeal();
        if (map.storage.Dirty) void this.save(appName);
        this.logger.info(`Loading shared storage for [ ${appName} ] from ${tempPath}`);
      }
    } catch (e: any) {
      this.logger.error('Loading json file failed: ' + tempPath, e.message);
    }
  }

  private saveLocks: { [appName: string]: Promise<void> } = {};

  // called from primary before exit, or from api to save changes
  async save(appName?: string, exit?: boolean) {
    if (!cluster.isPrimary) {
      await AppSharedStorageWorker.save(appName);
      return;
    }

    const saveMap = async (targetAppName: string, map: { fPath: string; storage: SimpleStorage; unreadable?: { [key: string]: unknown } }) => {
      if (map && map.fPath && map.storage.Dirty) {
        const tempPath = map.fPath + '.tmp';
        console.log(`${process.pid} - AppStorage save, appName: ${targetAppName}, tempPath: ${tempPath}`);
        try {
          // (what is set while it is written is saved the next time)
          map.storage.Dirty = false;
          await fs.writeFile(tempPath, JSON.stringify(sealValues(map.storage.getContent(), map.unreadable)), { mode: 0o600 });
          const stats = await fs.stat(tempPath);
          if (stats.size > 0) {
            await fs.rename(tempPath, map.fPath);
          } else {
            this.logger.error(`Saved temp config is empty, aborting save for ${map.fPath}`);
            await fs.unlink(tempPath).catch(() => {});
          }
          for (const k of Object.keys(map.unreadable || {})) if (k in map.storage.getContent()) delete map.unreadable![k];
        } catch (e: any) {
          map.storage.Dirty = true;
          this.logger.error(`Failed to save config for ${map.fPath}`, e.message);
          await fs.unlink(tempPath).catch(() => {});
        }
      }
    };

    if (appName) {
      const lock = this.saveLocks[appName] || Promise.resolve();
      this.saveLocks[appName] = lock.then(() => saveMap(appName, this.configMap[appName])).catch(e => this.logger.error(e));
      await this.saveLocks[appName];
    } else {
      const promises = Object.keys(this.configMap).map(app => {
        const lock = this.saveLocks[app] || Promise.resolve();
        this.saveLocks[app] = lock.then(() => saveMap(app, this.configMap[app])).catch(e => this.logger.error(e));
        return this.saveLocks[app];
      });
      await Promise.all(promises);
    }
  }

  // this can be called in primary or worker
  get(appName: string, key: string): Promise<string> {
    return new Promise((resolve, reject) => {
      // console.log(`${process.pid} - AppStorage get value for key: ${key}`);

      if (!cluster.isPrimary) {
        AppSharedStorageWorker.get(appName, key, resolve, reject);
        return;
      }

      // in primary
      resolve(this.getStorage(appName).get(key, ''));
    });
  }
  getWeb(appName: string, key: string): Promise<string> {
    return this.get(appName, AppSharedStorageWebPrefix + key);
  }
  getApi(appName: string, key: string): Promise<string> {
    return this.get(appName, AppSharedStorageApiPrefix + key);
  }
  async getWebAll(appName: string): Promise<SimpleStorageDataProps> {
    const webAll = await this.getWithPrefix(appName, AppSharedStorageWebPrefix);

    const webSettingShortKey: SimpleStorageDataProps = {};
    for (let item of Object.keys(webAll)) {
      const newItem = item.substring(AppSharedStorageWebPrefix.length);
      webSettingShortKey[newItem] = webAll[item];
    }

    return webSettingShortKey;
  }
  async getApiAll(appName: string): Promise<SimpleStorageDataProps> {
    const apiAll = await this.getWithPrefix(appName, AppSharedStorageApiPrefix);

    const apiSettingShortKey: SimpleStorageDataProps = {};
    for (let item of Object.keys(apiAll)) {
      const newItem = item.substring(AppSharedStorageApiPrefix.length);
      apiSettingShortKey[newItem] = apiAll[item];
    }

    return apiSettingShortKey;
  }
  getWithPrefix(appName: string, prefixKey: string): Promise<SimpleStorageDataProps> {
    return new Promise((resolve, reject) => {
      // console.log(`${process.pid} - AppStorage getWithPrefix for prefixKey: ${prefixKey}`);

      if (!cluster.isPrimary) {
        AppSharedStorageWorker.getWithPrefix(appName, prefixKey, resolve, reject);
        return;
      }

      // in primary
      resolve(this.getStorage(appName).getWithPrefix(prefixKey));
    });
  }

  // this can be called in primary or worker
  set(appName: string, key: string, value: any) {
    if (!cluster.isPrimary) {
      AppSharedStorageWorker.set(appName, key, value);
      return;
    }

    // in primary
    this.getStorage(appName).set(key, value);
  }
  setWeb(appName: string, key: string, value: any) {
    return this.set(appName, AppSharedStorageWebPrefix + key, value);
  }
  setApi(appName: string, key: string, value: any) {
    return this.set(appName, AppSharedStorageApiPrefix + key, value);
  }

  // this can be called in primary or worker
  getTemp(appName: string, key: string): Promise<string | undefined> {
    return new Promise((resolve, reject) => {
      if (!cluster.isPrimary) {
        AppSharedStorageWorker.get(appName, key, resolve, reject, 'getTemp');
        return;
      }
      resolve(this.getTempInPrimary(appName, key));
    });
  }
  getTempWithPrefix(appName: string, prefixKey: string): Promise<SimpleStorageDataProps> {
    return new Promise((resolve, reject) => {
      if (!cluster.isPrimary) {
        AppSharedStorageWorker.getWithPrefix(appName, prefixKey, resolve, reject, 'getTempWithPrefix');
        return;
      }
      resolve(this.getTempWithPrefixInPrimary(appName, prefixKey));
    });
  }
  setTemp(appName: string, key: string, value: string | undefined, ttlSeconds?: number) {
    if (!cluster.isPrimary) {
      AppSharedStorageWorker.set(appName, key, value, 'setTemp', ttlSeconds);
      return;
    }
    this.setTempInPrimary(appName, key, value, ttlSeconds);
  }
}

type AppSharedStorageWorkerMap = { [key: string]: { resolve: (val: any) => void; reject: (err: any) => void; timer?: NodeJS.Timeout } };
class AppSharedStorageWorker {
  static handleMap: AppSharedStorageWorkerMap = {};
  static logger = new Logger('app-shared-storage');

  static messageFromPrimaryProcess(msg: any) {
    const msgObject = msg as StorageMessageFromSubProcess;
    if (cluster.isPrimary || !msgObject.action || !msgObject.key || !msgObject.uniqueKey) {
      console.error('AppSharedStorageWorker got wrong message: ', msgObject);
      return;
    }

    const map = this.handleMap[msgObject.uniqueKey];
    delete this.handleMap[msgObject.uniqueKey];

    if (!map) {
      this.logger.warn(`Unknown or already resolved uniqueKey: ${msgObject.uniqueKey}`);
      return;
    }

    if (map.timer) {
      clearTimeout(map.timer);
    }

    if (msgObject.error) {
      map.reject(new Error(msgObject.error));
      return;
    }

    if (msgObject.action === 'get') {
      map.resolve(msgObject.value);
    } else if (msgObject.action === 'getTemp') {
      map.resolve(msgObject.value === null ? undefined : msgObject.value);
    } else if (msgObject.action === 'getWithPrefix' || msgObject.action === 'getTempWithPrefix') {
      map.resolve(JSON.parse(msgObject.value || '{}'));
    } else if (msgObject.action === 'saveDone') {
      map.resolve(undefined);
    } else {
      this.logger.warn(`Unknown message action: ${msgObject.action}`);
    }
  }

  static async load(appName: string, rootPath: string) {
    if (cluster.isPrimary) {
      throw new Error('AppSharedStorageWorker should be only called from workers');
    }
    const obj: StorageMessageFromSubProcess = {
      id: AppSharedStorageMessageId,
      pid: process.pid,
      workerId: cluster.worker?.id || 0,
      action: 'load',
      appName: appName,
      rootPath: rootPath,
      key: 'load',
    };
    process.send!(obj);
  }

  static async save(appName?: string) {
    if (cluster.isPrimary) {
      throw new Error('AppSharedStorageWorker should be only called from workers');
    }
    if (typeof process.send !== 'function') {
      throw new Error('AppSharedStorageWorker cannot save without worker IPC channel');
    }
    return new Promise<void>((resolve, reject) => {
      const uniqueKey = 'save:' + crypto.randomUUID();
      const timer = setTimeout(() => {
        const map = AppSharedStorageWorker.handleMap[uniqueKey];
        if (map) {
          delete AppSharedStorageWorker.handleMap[uniqueKey];
          reject(new Error(`IPC Timeout saving shared storage: ${appName || 'all'}`));
        }
      }, 5000);
      timer.unref?.();

      AppSharedStorageWorker.handleMap[uniqueKey] = { resolve, reject, timer };
      const obj: StorageMessageFromSubProcess = {
        id: AppSharedStorageMessageId,
        pid: process.pid,
        workerId: cluster.worker?.id || 0,
        action: 'save',
        appName: appName || '',
        uniqueKey,
        key: 'save',
      };
      process.send!(obj);
    });
  }

  static get(
    appName: string,
    key: string,
    resolve: (value: any) => void,
    reject: (reason: any) => void,
    action: 'get' | 'getTemp' = 'get'
  ) {
    if (cluster.isPrimary) {
      throw new Error('AppSharedStorageWorker should be only called from workers');
    }
    const uniqueKey = key + ':' + crypto.randomUUID();

    // Auto timeout leak prevention
    const timer = setTimeout(() => {
      const map = AppSharedStorageWorker.handleMap[uniqueKey];
      if (map) {
        delete AppSharedStorageWorker.handleMap[uniqueKey];
        reject(new Error(`IPC Timeout fetching key: ${key}`));
      }
    }, 5000);

    AppSharedStorageWorker.handleMap[uniqueKey] = { resolve, reject, timer };
    const obj: StorageMessageFromSubProcess = {
      id: AppSharedStorageMessageId,
      pid: process.pid,
      workerId: cluster.worker?.id || 0,
      action,
      appName,
      uniqueKey,
      key,
    };
    process.send!(obj);
  }

  static getWithPrefix(
    appName: string,
    prefixKey: string,
    resolve: (value: any) => void,
    reject: (reason: any) => void,
    action: 'getWithPrefix' | 'getTempWithPrefix' = 'getWithPrefix'
  ) {
    if (cluster.isPrimary) {
      throw new Error('AppSharedStorageWorker should be only called from workers');
    }
    const uniqueKey = prefixKey + ':' + crypto.randomUUID();

    const timer = setTimeout(() => {
      const map = AppSharedStorageWorker.handleMap[uniqueKey];
      if (map) {
        delete AppSharedStorageWorker.handleMap[uniqueKey];
        reject(new Error(`IPC Prefix Timeout fetching key: ${prefixKey}`));
      }
    }, 5000);

    AppSharedStorageWorker.handleMap[uniqueKey] = { resolve, reject, timer };
    const obj: StorageMessageFromSubProcess = {
      id: AppSharedStorageMessageId,
      pid: process.pid,
      workerId: cluster.worker?.id || 0,
      action,
      appName,
      uniqueKey,
      key: prefixKey,
    };
    process.send!(obj);
  }

  static set(appName: string, key: string, value: any, action: 'set' | 'setTemp' = 'set', ttl?: number) {
    if (cluster.isPrimary) {
      throw new Error('AppSharedStorageWorker should be only called from workers');
    }
    const obj: StorageMessageFromSubProcess = {
      id: AppSharedStorageMessageId,
      pid: process.pid,
      workerId: cluster.worker?.id || 0,
      action,
      appName,
      key,
      value,
      ttl,
    };
    process.send!(obj);
  }
}

// this can be used in app, but in api, it should use getAppStorage()
export const appStorage = /* @__PURE__ */ AppSharedStorage.getInstance();
