import cluster, { Worker } from 'cluster';
import { IRealtimeHub, RealtimeDelivery, RealtimeMember } from '../models/realtime-props';
import { AppMessageProps, registerMessageHandlerFromPrimary, registerMessageHandlerFromWorker } from './app-message';
import { RealtimeHub } from './realtime-hub';

// WebSockets of all workers: the primary keeps the rooms (RealtimeHub), the workers ask it by IPC.
// Limits of the sockets of one app (every worker together): WS_MAX_CONNECTIONS (200), from one address WS_MAX_PER_IP (20).

const MESSAGE_ID = 'realtime';
const envNumber = (name: string, fallback: number) => {
  const value = parseInt(process.env[name] || '', 10);
  return value > 0 ? value : fallback;
};

/** The primary process: answers the workers and relays the messages of the rooms. */
export const initRealtimePrimary = () => {
  const hub = new RealtimeHub({ maxConnections: envNumber('WS_MAX_CONNECTIONS', 200), maxPerIp: envNumber('WS_MAX_PER_IP', 20) });
  const send = (worker: number, msg: object) => cluster.workers?.[worker]?.send({ id: MESSAGE_ID, message: 'deliver', ...msg });
  const deliver = (appName: string, channel: string, delivery: RealtimeDelivery) => {
    for (const worker of hub.workersOf(appName, channel)) send(worker, { appName, delivery });
  };
  const sendMembers = (appName: string, channel: string, extraWorker?: number) => {
    const delivery: RealtimeDelivery = { kind: 'members', channel, members: hub.members(appName, channel) };
    deliver(appName, channel, delivery);
    // the one that left has no members there now, but its other sockets in the room may
    if (extraWorker !== undefined && !hub.workersOf(appName, channel).includes(extraWorker)) send(extraWorker, { appName, delivery });
  };

  registerMessageHandlerFromWorker(MESSAGE_ID, (msg: AppMessageProps, worker?: Worker) => {
    if (!worker) return;
    const w = worker.id;
    const reply = (result: any) => worker.send({ id: MESSAGE_ID, message: 'reply', seq: msg.seq, result });
    const appName = String(msg.appName);
    const channel = String(msg.channel);
    switch (msg.message) {
      case 'reserve':
        return reply(hub.reserve(w, appName, msg.ip));
      case 'release':
        return hub.release(w, appName, msg.ip);
      case 'join': {
        const ok = hub.join(w, appName, channel, msg.member, msg.max);
        reply({ ok, members: hub.members(appName, channel) });
        if (ok) sendMembers(appName, channel);
        return;
      }
      case 'leave':
        if (hub.leave(appName, channel, msg.memberId)) sendMembers(appName, channel, w);
        return;
      case 'publish':
        return deliver(appName, channel, { kind: 'message', channel, data: msg.data, except: msg.except });
      case 'members':
        return reply(hub.members(appName, channel));
    }
  });
  cluster.on('exit', (worker: Worker) => {
    for (const room of hub.removeWorker(worker.id)) sendMembers(room.appName, room.channel);
  });
  return hub;
};

/**
 * A worker: the hub for the apps (appCache: AppCacheKeys.REALTIME). In a process without a primary (tests, one process)
 * it keeps the rooms itself.
 */
export class RealtimeWorker implements IRealtimeHub {
  private alone = typeof process.send !== 'function' ? new RealtimeHub({ maxConnections: envNumber('WS_MAX_CONNECTIONS', 200), maxPerIp: envNumber('WS_MAX_PER_IP', 20) }) : undefined;
  private seq = 0;
  private pending = new Map<number, (result: any) => void>();
  private listeners = new Map<string, Map<string, (delivery: RealtimeDelivery) => void>>();

  constructor() {
    registerMessageHandlerFromPrimary(MESSAGE_ID, (msg: AppMessageProps) => {
      if (msg.message === 'reply') {
        this.pending.get(msg.seq)?.(msg.result);
        this.pending.delete(msg.seq);
      } else if (msg.message === 'deliver') this.deliver(String(msg.appName), msg.delivery);
    });
  }

  private deliver(appName: string, delivery: RealtimeDelivery) {
    for (const listener of [...(this.listeners.get(appName)?.values() || [])]) {
      try {
        listener(delivery);
      } catch (e: any) {
        console.error(`realtime listener of ${appName}: `, e?.message || e);
      }
    }
  }
  private aloneMembers(appName: string, channel: string) {
    this.deliver(appName, { kind: 'members', channel, members: this.alone!.members(appName, channel) });
  }

  private post(message: string, data: object) {
    process.send?.({ id: MESSAGE_ID, message, ...data });
  }
  private ask<T>(message: string, data: object, fallback: T): Promise<T> {
    if (!process.send) return Promise.resolve(fallback);
    const seq = ++this.seq;
    return new Promise<T>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(seq);
        resolve(fallback);
      }, 5000);
      this.pending.set(seq, (result) => {
        clearTimeout(timer);
        resolve(result);
      });
      this.post(message, { ...data, seq });
    });
  }

  reserve(appName: string, ip: string) {
    if (this.alone) return Promise.resolve(this.alone.reserve(0, appName, ip));
    return this.ask('reserve', { appName, ip }, false);
  }
  release(appName: string, ip: string) {
    if (this.alone) return this.alone.release(0, appName, ip);
    this.post('release', { appName, ip });
  }
  async join(appName: string, channel: string, member: RealtimeMember, max: number) {
    if (this.alone) {
      const ok = this.alone.join(0, appName, channel, member, max);
      if (ok) setImmediate(() => this.aloneMembers(appName, channel));
      return { ok, members: this.alone.members(appName, channel) };
    }
    return this.ask('join', { appName, channel, member, max }, { ok: false, members: [] as RealtimeMember[] });
  }
  leave(appName: string, channel: string, id: string) {
    if (this.alone) {
      if (this.alone.leave(appName, channel, id)) this.aloneMembers(appName, channel);
      return;
    }
    this.post('leave', { appName, channel, memberId: id });
  }
  publish(appName: string, channel: string, data: string, except?: string) {
    if (this.alone) return this.deliver(appName, { kind: 'message', channel, data, except });
    this.post('publish', { appName, channel, data, except });
  }
  members(appName: string, channel: string) {
    if (this.alone) return Promise.resolve(this.alone.members(appName, channel));
    return this.ask('members', { appName, channel }, [] as RealtimeMember[]);
  }
  subscribe(appName: string, key: string, listener: (delivery: RealtimeDelivery) => void) {
    const map = this.listeners.get(appName) || new Map();
    map.set(key, listener);
    this.listeners.set(appName, map);
    return () => {
      if (map.get(key) === listener) map.delete(key);
    };
  }
}

let worker: RealtimeWorker | undefined;
export const getRealtimeWorker = () => (worker = worker || new RealtimeWorker());
