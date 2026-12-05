import cluster, { Worker } from 'cluster';
import { ILoginGuard } from '../models/login-guard-props';
import { LoginGuardStore } from '../lib/utils/login-guard-store';
import { AppMessageProps, registerMessageHandlerFromPrimary, registerMessageHandlerFromWorker } from './app-message';

// Failed logins of all workers together: the primary keeps them (LoginGuardStore), the workers ask it by IPC.
// Without a primary (tests, one process) a worker keeps them itself.

const MESSAGE_ID = 'login-guard';

/** The primary process: keeps the failures and answers the workers. */
export const initLoginGuardPrimary = () => {
  const store = new LoginGuardStore();
  registerMessageHandlerFromWorker(MESSAGE_ID, (msg: AppMessageProps, worker?: Worker) => {
    if (!worker) return;
    const key = String(msg.key || '');
    const reply = (result: number) => worker.send({ id: MESSAGE_ID, message: 'reply', seq: msg.seq, result });
    switch (msg.message) {
      case 'lockedFor':
        return reply(store.lockedFor(key));
      case 'fail':
        return reply(store.fail(key));
      case 'clear':
        return store.clear(key);
    }
  });
  return store;
};

/** A worker: the guard for the apps (appCache: AppCacheKeys.LOGIN_GUARD). */
export class LoginGuardWorker implements ILoginGuard {
  private alone = typeof process.send !== 'function' || !cluster.isWorker ? new LoginGuardStore() : undefined;
  private seq = 0;
  private pending = new Map<number, (result: number) => void>();

  constructor() {
    if (this.alone) return;
    registerMessageHandlerFromPrimary(MESSAGE_ID, (msg: AppMessageProps) => {
      if (msg.message !== 'reply') return;
      this.pending.get(msg.seq)?.(Number(msg.result) || 0);
      this.pending.delete(msg.seq);
    });
  }

  // no answer from the primary in 5 s: the fallback (lockedFor: not locked, so a busy primary can't lock everyone out)
  private ask(message: string, key: string, fallback: number): Promise<number> {
    const seq = ++this.seq;
    return new Promise<number>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(seq);
        resolve(fallback);
      }, 5000);
      this.pending.set(seq, (result) => {
        clearTimeout(timer);
        resolve(result);
      });
      process.send?.({ id: MESSAGE_ID, message, key, seq });
    });
  }

  lockedFor(key: string) {
    if (this.alone) return Promise.resolve(this.alone.lockedFor(key));
    return this.ask('lockedFor', key, 0);
  }
  fail(key: string) {
    if (this.alone) return Promise.resolve(this.alone.fail(key));
    return this.ask('fail', key, 0);
  }
  clear(key: string) {
    if (this.alone) return this.alone.clear(key);
    process.send?.({ id: MESSAGE_ID, message: 'clear', key });
  }
}

let worker: LoginGuardWorker | undefined;
export const getLoginGuardWorker = () => (worker = worker || new LoginGuardWorker());
