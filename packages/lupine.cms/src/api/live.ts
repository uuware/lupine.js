// Pages that follow their data (S12): every change of a collection adds one to its number in $__cms_change (also the
// notices of a member: notice:<id>, the comments of a collection: comment:<collection>). A page with data sources
// marked `live` asks /api/cms/live with the numbers it has; the answer comes when one of them grows (or after 25
// seconds, the same), then the page loads its data again. The numbers are in the database, so every process of the
// server sees them; a request asks the database once a second while it waits.
//
// One record read by its secret (a data source with `key`: an order by its code) is followed without the right to list
// the collection: the page gets a signed name of the record (<collection>.<id>.<signature>), which only the server
// can make, and the record's own number grows with each change of it (collections with a unique field: those a key
// reads by).
import { createHmac, randomBytes } from 'crypto';
import { changed, db } from './db';
import { getSetting, setSetting } from './store';

export const LIVE_NAME = /^[A-Za-z0-9_$:.-]{1,100}$/;
const WAIT = 25000;
const STEP = 1000;

/** one more change of a name (a collection, notice:<member>, comment:<collection>) */
export const touch = async (name: string) => {
  if (!LIVE_NAME.test(name)) return;
  const d = await db();
  if (changed(await d.execute('UPDATE $__cms_change SET n = n + 1 WHERE name = ?', [name]))) return;
  try {
    await d.execute('INSERT INTO $__cms_change (name, n) VALUES (?, 1)', [name]);
  } catch {
    // another process made it just now
    await d.execute('UPDATE $__cms_change SET n = n + 1 WHERE name = ?', [name]);
  }
};
/** the same, a moment later (once for the writes of that moment: a flow's records are all in before pages load
 * again), without failing what changed */
const pending = new Set<string>();
export const touchLater = (name: string) => {
  if (pending.has(name)) return;
  pending.add(name);
  setTimeout(() => {
    pending.delete(name);
    void touch(name).catch(() => undefined);
  }, 150);
};

/** the name of one record (its own number: collections with a unique field) */
export const recordLive = (collection: string, id: number | string) => `${collection}.${id}`;

// the secret of the signed names: one for the site, kept in its database (every process of the server knows it; each
// app of a server has its own)
const secrets = new WeakMap<object, Promise<string>>();
const secretOf = async (): Promise<string> => {
  const d = await db();
  let s = secrets.get(d);
  if (!s) {
    s = (async () => {
      const kept = await getSetting<string>('live:secret');
      if (kept) return kept;
      const made = randomBytes(24).toString('base64url');
      await setSetting('live:secret', made);
      // (another process may have made one just now: the one kept wins)
      return (await getSetting<string>('live:secret')) || made;
    })();
    s.catch(() => secrets.delete(d));
    secrets.set(d, s);
  }
  return s;
};
const signatureOf = async (name: string) => createHmac('sha256', await secretOf()).update(name).digest('base64url').slice(0, 16);
/** a name that may be followed without other rights (a record read by its secret) */
export const signLive = async (name: string) => `${name}.${await signatureOf(name)}`;
/** the name inside a signed one, or null (not signed by this site) */
export const openLive = async (signed: string): Promise<string | null> => {
  const at = signed.lastIndexOf('.');
  if (at <= 0) return null;
  const name = signed.slice(0, at);
  return /^[A-Za-z0-9_$-]+\.\d{1,15}$/.test(name) && signed.slice(at + 1) === (await signatureOf(name)) ? name : null;
};
/** the numbers of the names now (0: never changed) */
export const changesOf = async (names: string[]): Promise<{ [name: string]: number }> => {
  const out: { [name: string]: number } = {};
  for (const n of names) out[n] = 0;
  if (!names.length) return out;
  const d = await db();
  const rows = await d.select<{ name: string; n: number }>(`SELECT name, n FROM $__cms_change WHERE name IN (${names.map(() => '?').join(', ')})`, names);
  for (const r of rows) out[r.name] = Number(r.n);
  return out;
};

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** the numbers as soon as one differs from since (a name not in since: the numbers now, at once), or after ms */
export const waitForChange = async (names: string[], since: { [name: string]: number }, ms = WAIT, gone: () => boolean = () => false) => {
  const end = Date.now() + Math.min(ms, WAIT);
  for (;;) {
    const now = await changesOf(names);
    if (names.some((n) => since[n] === undefined || Number(since[n]) !== now[n]) || Date.now() + STEP > end || gone()) return now;
    // (a request that ends early is seen within a fifth of the step)
    for (let i = 0; i < 5 && !gone(); i++) await sleep(STEP / 5);
  }
};
