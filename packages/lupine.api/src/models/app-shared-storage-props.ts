import { ISimpleStorage, SimpleStorageDataProps } from './simple-storage-props';

// interface of AppSharedStorage
export const AppSharedStorageMessageId = 'AppSharedStorage';
export type StorageMessageAction = 'get' | 'set' | 'load' | 'save' | 'saveDone' | 'getWithPrefix' | 'getTemp' | 'setTemp' | 'getTempWithPrefix';
export interface StorageMessageFromSubProcess {
  id: string;
  pid: number | undefined;
  workerId: number;
  action: StorageMessageAction;
  key: string;
  prefixKey?: string;
  value?: any;
  uniqueKey?: string;
  error?: string;
  appName: string;
  rootPath?: string;
  /** setTemp: seconds */
  ttl?: number;
}

// also used in packages\lupine.api\src\common-js\web-env.js
export const AppSharedStorageWebPrefix = 'WEB.';
export const AppSharedStorageApiPrefix = 'API.';

export interface IAppSharedStorage {
  initializeIPC(): void;
  // this is a worker and msg is from Primary (but when debug is on, it's primary)
  messageFromPrimaryProcess(msgObject: any): void;
  // this is primary, msg is from a client
  messageFromSubProcess(msgObject: any): void;
  load(appName: string, rootPath: string): Promise<void>;
  save(appName?: string, exit?: boolean): Promise<void>;
  get(appName: string, key: string): Promise<string>;
  getWeb(appName: string, key: string): Promise<string>;
  getApi(appName: string, key: string): Promise<string>;
  getWebAll(appName: string): Promise<SimpleStorageDataProps>;
  getApiAll(appName: string): Promise<SimpleStorageDataProps>;
  getWithPrefix(appName: string, prefixKey: string): Promise<SimpleStorageDataProps>;
  set(appName: string, key: string, value: any): void;
  setWeb(appName: string, key: string, value: any): void;
  setApi(appName: string, key: string, value: any): void;
  /** A value that is never saved (lost when the server restarts), undefined when there is none or it expired. */
  getTemp(appName: string, key: string): Promise<string | undefined>;
  /** Keeps it for ttlSeconds (an hour); undefined removes it. An app has at most TEMP_MAX_ENTRIES (10000): the oldest go. */
  setTemp(appName: string, key: string, value: string | undefined, ttlSeconds?: number): void;
  /** The temporary values whose keys start with prefixKey (not expired), the oldest written first. */
  getTempWithPrefix(appName: string, prefixKey: string): Promise<SimpleStorageDataProps>;
}
