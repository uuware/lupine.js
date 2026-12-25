import crypto from 'crypto';
import { Logger } from '../lib/logger';
import { AppCacheGlobal, AppCacheKeys, getAppCache } from '../models/app-cache-props';
import { apiCache } from './api-cache';
import { fileStateOf, lupineState } from './lupine-state';

// Sessions that are in an encrypted cookie (the dev admin's, ADMIN_USER's, the users' of the templates): the server
// keeps no list of them, only of those that ended before their time (a sign-out), until that time comes, and for a
// person the moment before which all are over ("sign out the other devices", a changed two-step sign-in). So a copied
// cookie ends with the sign-out too. In files of the data folder (of every app of the server: they share the dev admin)
// and in the database when there is one (several servers). A worker looks again every 5 seconds.

const logger = new Logger('session-revoke');
const GONE = 'session-gone:';
const FROM = 'session-from:';
const LOOK_AGAIN_MS = 5000;

/** a session as the cookie holds it (decrypted): the text, or its fields. The same session gives the same */
const hashOf = (session: unknown) =>
  crypto.createHash('sha256').update(typeof session === 'string' ? session : JSON.stringify(session)).digest('hex').slice(0, 48);

const looked = new Map<string, { value: string | null; at: number }>();
const ownPath = () => apiCache.getAppData()?.dataPath;
const allPaths = (): string[] => {
  const cache = getAppCache();
  const list = cache?.get(AppCacheGlobal, AppCacheKeys.APP_LIST);
  const others = Array.isArray(list) ? list.map((app: string) => cache.get(app, AppCacheKeys.API_CONFIG)?.dataPath) : [];
  return [...new Set([ownPath(), ...others].filter(Boolean) as string[])];
};

const write = async (name: string, value: string) => {
  looked.set(name, { value, at: Date.now() });
  const done = await Promise.allSettled([
    ...allPaths().map((p) => fileStateOf(p).set(name, value)),
    ...(apiCache.getDb() ? [lupineState.set(name, value)] : []),
  ]);
  for (const d of done) if (d.status === 'rejected') logger.error(`${name.split(':')[0]}: ${d.reason?.message}`);
};
const read = async (name: string): Promise<string | null> => {
  const l = looked.get(name);
  if (l && Date.now() - l.at < LOOK_AGAIN_MS) return l.value;
  let value = ownPath() ? await fileStateOf(ownPath()).get(name).catch(() => null) : null;
  // (a database that doesn't answer closes the admin to nobody: that is where it is put right)
  if (apiCache.getDb()) {
    const v = await lupineState.get(name).catch(() => null);
    if (v !== null && Number(v) > Number(value || 0)) value = v;
  }
  if (looked.size > 5000) looked.clear();
  looked.set(name, { value, at: Date.now() });
  return value;
};

/** this session is over (a sign-out): until (ms) it would have ended by itself */
export const revokeSession = async (kind: string, session: unknown, until: number) => {
  await write(`${GONE}${kind}:${hashOf(session)}`, String(Math.floor(until)));
  void clean();
};
/** all sessions of who (of this kind) that started before the time are over */
export const revokeSessionsBefore = (kind: string, who: string, time = Date.now()) => write(`${FROM}${kind}:${who}`, String(Math.floor(time)));

/** the session was ended before its time: signed out, or it started (ms) before revokeSessionsBefore of its person */
export const isSessionRevoked = async (kind: string, session: unknown, who: string, started: number | undefined): Promise<boolean> => {
  const from = Number(await read(`${FROM}${kind}:${who}`)) || 0;
  if (from && !(Number(started) >= from)) return true;
  return (Number(await read(`${GONE}${kind}:${hashOf(session)}`)) || 0) > Date.now();
};

// those that have ended by themselves need no row any more
let cleaned = 0;
const clean = async () => {
  if (Date.now() - cleaned < 3600000) return;
  cleaned = Date.now();
  try {
    const stores = [...(ownPath() ? [fileStateOf(ownPath())] : []), ...(apiCache.getDb() ? [lupineState] : [])];
    for (const s of stores) for (const r of await s.list(GONE)) if (Number(r.value) < Date.now()) await s.remove(r.name);
  } catch (e: any) {
    logger.warn(`clean: ${e?.message}`);
  }
};
