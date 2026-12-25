// Counts of all workers together (LimitStore). The server's copy of lupine.api keeps them in the primary process
// (appCache: AppCacheKeys.SHARED_LIMIT); the apps use it by sharedLimit.

export interface ISharedLimit {
  /** counts n more of key: 0; or, when that is more than most within ms, the milliseconds until it starts again */
  take(key: string, most: number, ms: number, n: number): Promise<number>;
  /** takes n back */
  give(key: string, n: number): void;
  clear(key: string): void;
}
