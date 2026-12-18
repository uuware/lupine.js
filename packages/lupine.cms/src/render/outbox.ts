// The outbox (S16): what a form with `offline` sends without a connection is kept on the device (local.outbox: pages
// show it, {{ len(local.outbox) }} waiting) and sent again, in its order, when there is one: at the start, every 20
// seconds while there is something, and after anything that reached the server. What the server refuses then (a
// value no longer valid) leaves the outbox with a message (local.outboxFailed keeps the last ten).

import { Platform, serverRequest } from 'lupine.native.core';
import { isObject } from '../shared/model';
import { localState, setLocal } from './local';

export interface OutboxItem {
  /** a random id (the same write is never sent twice by two loops) */
  id: string;
  /** when it was made (ISO) */
  at: string;
  /** a record of a collection, or the input of a flow */
  c?: string;
  flow?: string;
  data: { [key: string]: unknown };
  /** a few words for a list of what waits (its first text) */
  title?: string;
  /** what went wrong (outboxFailed) */
  error?: string;
}

type Send = (item: OutboxItem) => Promise<{ status: string; code?: string; message?: string }>;
let send: Send | null = null;
let onSent: (() => void) | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let running = false;

const items = (): OutboxItem[] => {
  const v = localState().outbox;
  return Array.isArray(v) ? (v.filter((x) => isObject(x) && typeof (x as any).id === 'string') as OutboxItem[]) : [];
};

/** what waits to be sent */
export const outbox = items;

/** a write kept until there is a connection */
export const queueWrite = (item: Omit<OutboxItem, 'id' | 'at'>) => {
  const title = item.title ?? Object.values(item.data).find((v) => typeof v === 'string' && v.trim()) as string | undefined;
  const full: OutboxItem = { ...item, id: Math.random().toString(36).slice(2, 12), at: new Date().toISOString(), ...(title ? { title: String(title).slice(0, 80) } : {}) };
  setLocal('outbox', [...items(), full]);
  later(20000);
  return full;
};

const later = (ms: number) => {
  if (serverRequest() || !send) return;
  clearTimeout(timer);
  timer = setTimeout(() => void flushOutbox(), ms);
};

/** sends what waits, in its order; stops at the first that still finds no connection. Gives how many were sent. */
export const flushOutbox = async (): Promise<number> => {
  if (serverRequest() || !send || running) return 0;
  running = true;
  let sent = 0;
  try {
    for (const item of items()) {
      const a = await send(item);
      if (a.status !== 'ok' && (a.code === 'offline' || /^http_5/.test(a.code || ''))) break;
      setLocal('outbox', items().filter((x) => x.id !== item.id));
      if (a.status === 'ok') sent++;
      else {
        const failed = Array.isArray(localState().outboxFailed) ? (localState().outboxFailed as OutboxItem[]) : [];
        setLocal('outboxFailed', [...failed, { ...item, error: a.message || a.code || 'error' }].slice(-10));
      }
    }
  } finally {
    running = false;
  }
  if (items().length) later(20000);
  if (sent) onSent?.();
  return sent;
};

/** the client gives the way to send (cmsData, cmsFlow) and calls reached() after an answer of the server */
export const setOutboxSender = (fn: Send, sentSome?: () => void) => {
  send = fn;
  onSent = sentSome;
  // an app or a browser (not the server, which renders pages): what waits from before goes soon after the start
  if (Platform.OS !== 'web' || typeof (globalThis as any).window !== 'undefined') setTimeout(() => !serverRequest() && items().length && later(0), 1500);
};
/** the server answered: what waits may go now */
export const reached = () => {
  if (!running && items().length) later(300);
};
