import cluster, { Worker } from 'cluster';
import { ISharedLimit } from '../models/shared-limit-props';
import { LimitStore } from '../lib/utils/limit-store';
import { AppMessageProps, registerMessageHandlerFromPrimary, registerMessageHandlerFromWorker } from './app-message';

// The counts of all workers together (sharedLimit): the primary keeps them, the workers ask it by IPC. Without a
// primary (tests, one process) a worker keeps them itself.

const MESSAGE_ID = 'shared-limit';

/** The primary process: keeps the counts and answers the workers. */
export const initSharedLimitPrimary = () => {
  const store = new LimitStore();
  registerMessageHandlerFromWorker(MESSAGE_ID, (msg: AppMessageProps, worker?: Worker) => {
    const key = String(msg.key || '');
    if (msg.message === 'give') return store.give(key, Number(msg.n) || 1);
    if (msg.message === 'clear') return store.clear(key);
    if (msg.message !== 'take' || !worker) return;
    const result = store.take(key, Number(msg.most) || 0, Number(msg.ms) || 0, Number(msg.n) || 1);
    worker.send({ id: MESSAGE_ID, message: 'reply', seq: msg.seq, result });
  });
  return store;
};

/** A worker: the counts for the apps (appCache: AppCacheKeys.SHARED_LIMIT). */
export class SharedLimitWorker implements ISharedLimit {
  private alone = typeof process.send !== 'function' || !cluster.isWorker;
  // alone, or while the primary doesn't answer: the counts of this worker
  private local = new LimitStore();
  private seq = 0;
  private pending = new Map<number, (result: number) => void>();

  constructor() {
    if (this.alone) return;
    registerMessageHandlerFromPrimary(MESSAGE_ID, (msg: AppMessageProps) => {
      this.pending.get(msg.seq)?.(Number(msg.result) || 0);
      this.pending.delete(msg.seq);
    });
  }

  take(key: string, most: number, ms: number, n: number): Promise<number> {
    if (this.alone) return Promise.resolve(this.local.take(key, most, ms, n));
    const seq = ++this.seq;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(seq);
        resolve(this.local.take(key, most, ms, n));
      }, 5000);
      this.pending.set(seq, (result) => {
        clearTimeout(timer);
        resolve(result);
      });
      process.send?.({ id: MESSAGE_ID, message: 'take', key, most, ms, n, seq });
    });
  }
  give(key: string, n: number) {
    this.local.give(key, n);
    if (!this.alone) process.send?.({ id: MESSAGE_ID, message: 'give', key, n });
  }
  clear(key: string) {
    this.local.clear(key);
    if (!this.alone) process.send?.({ id: MESSAGE_ID, message: 'clear', key });
  }
}

let worker: SharedLimitWorker | undefined;
export const getSharedLimitWorker = () => (worker = worker || new SharedLimitWorker());
