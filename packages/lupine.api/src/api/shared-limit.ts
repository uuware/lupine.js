import crypto from 'crypto';
import { LimitStore } from '../lib/utils/limit-store';
import { Logger } from '../lib/logger';
import { AppCacheGlobal, AppCacheKeys, getAppCache } from '../models/app-cache-props';
import { ISharedLimit } from '../models/shared-limit-props';
import { validateAndConsumeChunkKey } from '../lib/utils/safe-path';
import { apiCache } from './api-cache';
import { lupineState } from './lupine-state';

// How often something may be done (codes sent, uploads, mails, tries), counted over all workers of the server. A server
// that starts again counts from 0. Several servers (pods) of one site each count for themselves, unless
// SHARED_LIMITS=db: then the counts are in the database (one or two short queries each time).

const logger = new Logger('shared-limit');
const alone = new LimitStore();
const local: ISharedLimit = {
  take: async (key, most, ms, n) => alone.take(key, most, ms, n),
  give: (key, n) => alone.give(key, n),
  clear: (key) => alone.clear(key),
};
// a server without the shared counts (an older server bundle, tests): this worker only
const ofServer = (): ISharedLimit => getAppCache()?.get(AppCacheGlobal, AppCacheKeys.SHARED_LIMIT) || local;

const PREFIX = 'limit:';
type Row = { n: number; until: number; by: string };
const rowName = (key: string) => PREFIX + crypto.createHash('sha256').update(key).digest('hex').slice(0, 40);
const inDb: ISharedLimit = {
  async take(key, most, ms, n) {
    const name = rowName(key);
    for (let i = 0; i < 8; i++) {
      const now = Date.now();
      const text = await lupineState.get(name);
      let c: Row | null = null;
      try {
        c = text ? (JSON.parse(text) as Row) : null;
      } catch {}
      const used = c && c.until > now ? c.n : 0;
      if (used + n > most) return c && c.until > now ? c.until - now : ms;
      const next = JSON.stringify({ n: used + n, until: used ? c!.until : now + ms, by: crypto.randomUUID() });
      if (text === null ? await lupineState.claim(name, next) : await lupineState.swap(name, text, next)) {
        if (Math.random() < 0.005) void sweep();
        return 0;
      }
    }
    return 1000; // so many at the same time: that is too many
  },
  give(key, n) {
    void (async () => {
      const name = rowName(key);
      for (let i = 0; i < 8; i++) {
        const text = await lupineState.get(name);
        if (!text) return;
        const c = JSON.parse(text) as Row;
        if (await lupineState.swap(name, text, JSON.stringify({ ...c, n: Math.max(0, c.n - n), by: crypto.randomUUID() }))) return;
      }
    })().catch((e) => logger.warn(`give: ${e?.message}`));
  },
  clear(key) {
    void lupineState.remove(rowName(key)).catch((e) => logger.warn(`clear: ${e?.message}`));
  },
};
/** removes the counts that are over */
const sweep = async () => {
  try {
    for (const r of await lupineState.list(PREFIX)) {
      const until = Number((JSON.parse(r.value) as Row)?.until) || 0;
      if (until < Date.now()) await lupineState.remove(r.name);
    }
  } catch (e: any) {
    logger.warn(`sweep: ${e?.message}`);
  }
};

const counts = (): ISharedLimit => (process.env.SHARED_LIMITS === 'db' && apiCache.getDb() ? inDb : ofServer());
// each app of the server has its own
const keyOf = (key: string) => `${apiCache.getAppData()?.appName || ''}|${key}`;

export const sharedLimit = {
  /**
   * Counts one more of key: 0; or, when that would be more than `most` within `seconds` (from the first one on), the
   * seconds to wait (then it isn't counted). n: how much it counts (the bytes of an upload).
   */
  async wait(key: string, most: number, seconds: number, n = 1): Promise<number> {
    try {
      return Math.ceil((await counts().take(keyOf(key), most, seconds * 1000, n)) / 1000);
    } catch (e: any) {
      // a database that doesn't answer: this server alone
      logger.warn(`${e?.message}`);
      return Math.ceil((await ofServer().take(keyOf(key), most, seconds * 1000, n)) / 1000);
    }
  },
  /** as wait: true when it is too many */
  async over(key: string, most: number, seconds: number, n = 1): Promise<boolean> {
    return (await this.wait(key, most, seconds, n)) > 0;
  },
  /** true the first time within seconds, for one caller only (a number that may be used once) */
  async once(key: string, seconds: number): Promise<boolean> {
    return (await this.wait(`once:${key}`, 1, seconds)) === 0;
  },
  /** takes back what was counted (it didn't happen, or it was no failure) */
  undo(key: string, n = 1) {
    counts().give(keyOf(key), n);
  },
  /** forgets the count of key */
  clear(key: string) {
    counts().clear(keyOf(key));
  },
};

/**
 * The key of a part of an upload is right (validateAndConsumeChunkKey) and used for the first time, whichever worker gets
 * the part.
 */
export const useChunkKey = async (key: any, opts: { chunkNumber: number; totalChunks: number; targetKey?: string; maxAgeMs?: number }): Promise<boolean> =>
  validateAndConsumeChunkKey(key, opts) && (opts.chunkNumber === 0 || !key?.n || (await sharedLimit.once(`chunk:${key.n}`, 3600)));
