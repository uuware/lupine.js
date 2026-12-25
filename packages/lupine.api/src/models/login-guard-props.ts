// Failed logins of all workers. The server's copy of lupine.api keeps them in the primary process
// (appCache: AppCacheKeys.LOGIN_GUARD); the apps' copies use it by this interface.

export interface ILoginGuard {
  /** milliseconds until the key may try again; 0: it may try now */
  lockedFor(key: string): Promise<number>;
  /** one more failure of the key (who: the name that was tried); the milliseconds of its lockout when this one locked it, otherwise 0 */
  fail(key: string, who?: string): Promise<number>;
  /** takes one failure back (a try that was counted before it was checked, and was no failure) */
  undo?(key: string, who?: string): void;
  /** who signed in: the failures of the key with this name are forgotten */
  clear(key: string, who?: string): void;
}
