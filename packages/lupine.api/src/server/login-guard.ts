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
        return reply(store.fail(key, Date.now(), String(msg.who || '')));
      case 'undo':
        return store.undo(key, String(msg.who || ''));
      case 'clear':
        return store.clear(key, String(msg.who || ''));
    }
  });
  return store;
};

/** A worker: the guard for the apps (appCache: AppCacheKeys.LOGIN_GUARD). */
export class LoginGuardWorker implements ILoginGuard {
  private alone = typeof process.send !== 'function' || !cluster.isWorker ? new LoginGuardStore() : undefined;
  // while the primary doesn't answer: the failures of this worker
  private local = this.alone || new LoginGuardStore();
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

  // no answer from the primary in 5 s: this worker's own count (a busy primary locks nobody out, and opens no door)
  private ask(message: string, key: string, fallback: () => number, who?: string): Promise<number> {
    const seq = ++this.seq;
    return new Promise<number>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(seq);
        resolve(fallback());
      }, 5000);
      this.pending.set(seq, (result) => {
        clearTimeout(timer);
        resolve(result);
      });
      process.send?.({ id: MESSAGE_ID, message, key, who, seq });
    });
  }

  lockedFor(key: string) {
    if (this.alone) return Promise.resolve(this.alone.lockedFor(key));
    return this.ask('lockedFor', key, () => this.local.lockedFor(key));
  }
  fail(key: string, who = '') {
    if (this.alone) return Promise.resolve(this.alone.fail(key, Date.now(), who));
    return this.ask('fail', key, () => this.local.fail(key, Date.now(), who), who);
  }
  undo(key: string, who = '') {
    this.local.undo(key, who);
    if (!this.alone) process.send?.({ id: MESSAGE_ID, message: 'undo', key, who });
  }
  clear(key: string, who = '') {
    this.local.clear(key, who);
    if (this.alone) return;
    process.send?.({ id: MESSAGE_ID, message: 'clear', key, who });
  }
}

let worker: LoginGuardWorker | undefined;
export const getLoginGuardWorker = () => (worker = worker || new LoginGuardWorker());
