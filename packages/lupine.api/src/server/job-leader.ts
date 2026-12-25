import cluster, { Worker } from 'cluster';
import { AppMessageProps, registerMessageHandlerFromPrimary, registerMessageHandlerFromWorker } from './app-message';

// The timer of the jobs runs in one worker of the server. The primary says which: it has no apps and no database of its
// own (so it can't run a job itself, and it stays free to pass the messages of all workers), but it knows who is alive.
// The first worker that asks is it, until it ends or stops asking.

const MESSAGE_ID = 'job-leader';
/** a worker asks every 30 s: one that didn't for this long hangs */
const SILENT_MS = 3 * 60000;

export interface IJobLeader {
  /** this worker runs the jobs of the server */
  isLeader(): Promise<boolean>;
}

/** who runs the jobs (the primary keeps it) */
export class JobLeaderStore {
  private id = 0;
  private seen = 0;
  ask(workerId: number, alive: (id: number) => boolean, now = Date.now()): boolean {
    if (this.id !== workerId && (!this.id || !alive(this.id) || now - this.seen > SILENT_MS)) this.id = workerId;
    if (this.id !== workerId) return false;
    this.seen = now;
    return true;
  }
}

export const initJobLeaderPrimary = () => {
  const store = new JobLeaderStore();
  registerMessageHandlerFromWorker(MESSAGE_ID, (msg: AppMessageProps, worker?: Worker) => {
    if (!worker) return;
    const result = store.ask(worker.id, (id) => !!cluster.workers?.[id] && !cluster.workers[id]!.isDead());
    worker.send({ id: MESSAGE_ID, message: 'reply', seq: msg.seq, result });
  });
  return store;
};

export class JobLeaderWorker implements IJobLeader {
  private alone = typeof process.send !== 'function' || !cluster.isWorker;
  private seq = 0;
  private pending = new Map<number, (result: boolean) => void>();
  constructor() {
    if (this.alone) return;
    registerMessageHandlerFromPrimary(MESSAGE_ID, (msg: AppMessageProps) => {
      this.pending.get(msg.seq)?.(msg.result === true);
      this.pending.delete(msg.seq);
    });
  }
  isLeader(): Promise<boolean> {
    if (this.alone) return Promise.resolve(true);
    const seq = ++this.seq;
    return new Promise((resolve) => {
      // no answer: not now, it asks again
      const timer = setTimeout(() => {
        this.pending.delete(seq);
        resolve(false);
      }, 5000);
      this.pending.set(seq, (result) => {
        clearTimeout(timer);
        resolve(result);
      });
      process.send?.({ id: MESSAGE_ID, message: 'ask', seq });
    });
  }
}

let worker: JobLeaderWorker | undefined;
export const getJobLeaderWorker = () => (worker = worker || new JobLeaderWorker());
