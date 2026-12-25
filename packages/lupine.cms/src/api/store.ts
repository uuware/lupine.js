// The documents in the database: drafts, what is published, revisions, the site's settings. What is published is
// kept in memory, and read again when another process (or this one) published something (the version setting).

import { migrateDoc } from '../shared/migrate';
import { newDoc, PageDoc, SiteInfo, DocKind, SCHEMA_VERSION } from '../shared/model';
import { comparePatterns, splitCopy } from '../shared/routes';
import { changed, db, now, onceAcrossProcesses } from './db';

export interface PageRow {
  id: string;
  kind: DocKind;
  path: string;
  title: string;
  rev: number;
  pub_rev: number;
  updated_at: string;
  updated_by: string;
  published_at: string;
}
const LIST_FIELDS = ['id', 'kind', 'path', 'title', 'rev', 'pub_rev', 'updated_at', 'updated_by', 'published_at'];

export interface DocSet {
  docs: Map<string, PageDoc>;
  /** pages with a path (not the language copies), the most specific first */
  routes: { path: string; id: string }[];
}

const parse = (json: string | null | undefined): PageDoc | undefined => {
  if (!json) return undefined;
  try {
    return migrateDoc(JSON.parse(json));
  } catch {
    return undefined;
  }
};

const toSet = (rows: { id: string; doc: string | null }[]): DocSet => {
  const docs = new Map<string, PageDoc>();
  for (const r of rows) {
    const d = parse(r.doc);
    if (d) docs.set(r.id, { ...d, id: r.id });
  }
  const routes = [...docs.values()]
    .filter((d) => d.kind === 'page' && d.path && !splitCopy(d.id).lang)
    .map((d) => ({ path: d.path!, id: d.id }))
    .sort((a, b) => comparePatterns(a.path, b.path));
  return { docs, routes };
};

// ---- settings

export const getSetting = async <T,>(name: string): Promise<T | undefined> => {
  const d = await db();
  const row = await d.selectOneRow<{ value: string }>('$__cms_setting', ['value'], { name });
  if (!row) return undefined;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return undefined;
  }
};
export const setSetting = async (name: string, value: unknown) => {
  const d = await db();
  const json = JSON.stringify(value);
  const r = await d.execute('UPDATE $__cms_setting SET value = ?, updated_at = ? WHERE name = ?', [json, now(), name]);
  if (!changed(r)) await d.insertObject('$__cms_setting', { name, value: json, updated_at: now() });
};
/**
 * A setting changed from what it is now, whatever the other processes of the server do at the same time: fn gets the value
 * and gives the new one (undefined: nothing to write); it runs again when another process was first.
 */
export const changeSetting = async <T,>(name: string, fn: (old: T | undefined) => T | undefined | Promise<T | undefined>): Promise<T | undefined> => {
  const d = await db();
  for (let i = 0; i < 30; i++) {
    const row = await d.selectOneRow<{ value: string }>('$__cms_setting', ['value'], { name });
    let old: T | undefined;
    try {
      old = row ? (JSON.parse(row.value) as T) : undefined;
    } catch {}
    const next = await fn(old);
    if (next === undefined) return old;
    const json = JSON.stringify(next);
    if (row && json === row.value) return next;
    const done = row
      ? changed(await d.execute('UPDATE $__cms_setting SET value = ?, updated_at = ? WHERE name = ? AND value = ?', [json, now(), name, row.value])) > 0
      : await d.insertObject('$__cms_setting', { name, value: json, updated_at: now() }).then(() => true, () => false);
    if (done) return next;
    await new Promise((r) => setTimeout(r, 5 + Math.random() * 30));
  }
  throw new Error(`The setting ${name} is changed by others all the time.`);
};
export const deleteSetting = async (name: string) => {
  const d = await db();
  await d.execute('DELETE FROM $__cms_setting WHERE name = ?', [name]);
};

let siteDefaults: SiteInfo = { langs: ['en'] };
export const setSiteDefaults = (site: Partial<SiteInfo>) => (siteDefaults = { ...siteDefaults, ...site, langs: site.langs?.length ? site.langs : siteDefaults.langs });
export const getSite = async (): Promise<SiteInfo> => {
  const saved = await getSetting<Partial<SiteInfo>>('site');
  const site = { ...siteDefaults, ...(saved || {}) };
  if (!Array.isArray(site.langs) || !site.langs.length) site.langs = siteDefaults.langs;
  return site;
};
export const saveSite = async (site: SiteInfo) => {
  await setSetting('site', site);
  await bump();
};
/** the settings of the site as a new site has them (those of the app's code) */
export const resetSite = async () => {
  const d = await db();
  await d.execute('DELETE FROM $__cms_setting WHERE name = ?', ['site']);
  await bump();
};

// ---- what is published: cached, until the version changes (or a scheduled publish/unpublish comes due)

let cache: { db: unknown; version: number; set: DocSet; nextScheduleAt: string | null } | null = null;
const version = async () => (await getSetting<number>('version')) ?? 0;
const bump = async () => setSetting('version', (await version()) + 1);
const nextSchedule = async (d: Awaited<ReturnType<typeof db>>): Promise<string | null> => {
  const rows = await d.select<{ at: string | null }>('SELECT MIN(at) AS at FROM $__cms_schedule');
  return rows[0]?.at || null;
};

export const publishedSet = async (): Promise<DocSet> => {
  const d = await db();
  let v = await version();
  if (cache && cache.db === d && cache.version === v) {
    if (!cache.nextScheduleAt || now() < cache.nextScheduleAt) return cache.set;
    await runSchedules();
    v = await version();
    if (cache && cache.db === d && cache.version === v) {
      cache.nextScheduleAt = await nextSchedule(d);
      return cache.set;
    }
  }
  const nextAt = await nextSchedule(d);
  if (nextAt && now() >= nextAt) {
    await runSchedules();
    v = await version();
  }
  const [rows, freshNext] = await Promise.all([
    d.select<{ id: string; doc: string | null }>('SELECT id, published AS doc FROM $__cms_page WHERE published IS NOT NULL'),
    nextSchedule(d),
  ]);
  cache = { db: d, version: v, set: toSet(rows), nextScheduleAt: freshNext };
  return cache.set;
};

/** the drafts (a preview for editors): never cached */
export const draftSet = async (): Promise<DocSet> => {
  const d = await db();
  return toSet(await d.select<{ id: string; doc: string }>('SELECT id, draft AS doc FROM $__cms_page'));
};

// ---- a new site: the pages it starts with

let seeding: Promise<void> | undefined;
/** when there is no page at all: these documents (published) and the site */
export const seedIfEmpty = (make: () => { docs: PageDoc[]; site?: Partial<SiteInfo> }) =>
  (seeding ??= (async () => {
    const d = await db();
    const n = await d.select<{ c: number }>('SELECT COUNT(*) AS c FROM $__cms_page');
    if (Number(n[0]?.c) > 0) return;
    await onceAcrossProcesses('seed-pages', async () => {
      const { docs, site } = make();
      if (site) await setSetting('site', { ...siteDefaults, ...site });
      for (const doc of docs) {
        await createPage(doc, 'seed');
        await publishPage(doc.id, 'seed', 'the first version');
      }
    });
  })().catch((e) => {
    seeding = undefined;
    throw e;
  }));

// ---- pages

export const listPages = async (): Promise<PageRow[]> => {
  const d = await db();
  return d.selectObject<PageRow>('$__cms_page', LIST_FIELDS, undefined, 'kind, path, id');
};

export const getPage = async (id: string): Promise<(PageRow & { draft: PageDoc; published?: PageDoc }) | undefined> => {
  const d = await db();
  const row = await d.selectOneRow<PageRow & { draft: string; published: string | null }>('$__cms_page', [...LIST_FIELDS, 'draft', 'published'], { id });
  if (!row) return undefined;
  const draft = parse(row.draft) ?? newDoc(id, row.kind, row.path);
  return { ...row, draft: { ...draft, id }, published: parse(row.published) };
};

const titleOf = (doc: PageDoc): string => {
  const t = doc.meta?.title as any;
  const s = typeof t === 'string' ? t : t && typeof t === 'object' ? Object.values(t).find((x) => typeof x === 'string') : '';
  return String(s || '').slice(0, 200);
};

export const createPage = async (doc: PageDoc, user: string) => {
  const d = await db();
  await d.insertObject('$__cms_page', {
    id: doc.id,
    kind: doc.kind,
    path: doc.path || '',
    title: titleOf(doc),
    draft: JSON.stringify({ ...doc, schemaVersion: SCHEMA_VERSION }),
    rev: 1,
    pub_rev: 0,
    updated_at: now(),
    updated_by: user,
    published_at: '',
  });
};

/** saves the draft when it is still the revision rev (nobody saved it in between): the new rev, or null */
export const saveDraft = async (doc: PageDoc, rev: number, user: string): Promise<number | null> => {
  const d = await db();
  const r = await d.execute(
    'UPDATE $__cms_page SET draft = ?, path = ?, title = ?, rev = ?, updated_at = ?, updated_by = ? WHERE id = ? AND rev = ?',
    [JSON.stringify(doc), doc.path || '', titleOf(doc), rev + 1, now(), user, doc.id, rev],
  );
  if (!changed(r)) return null;
  // a revision at most every 10 minutes while it is being edited
  const last = await d.select<{ created_at: string }>('SELECT created_at FROM $__cms_revision WHERE page_id = ? ORDER BY rev DESC LIMIT 1', [doc.id]);
  if (!last.length || Date.now() - Date.parse(last[0].created_at) > 10 * 60 * 1000) await addRevision(doc.id, rev + 1, doc, false, '', user);
  return rev + 1;
};

const addRevision = async (id: string, rev: number, doc: PageDoc, published: boolean, note: string, user: string) => {
  const d = await db();
  await d.execute('DELETE FROM $__cms_revision WHERE page_id = ? AND rev = ?', [id, rev]);
  await d.insertObject('$__cms_revision', { page_id: id, rev, doc: JSON.stringify(doc), published: published ? 1 : 0, note: note.slice(0, 200), created_at: now(), created_by: user });
  // the last 50 that were not published, and all that were
  const old = await d.select<{ rev: number }>('SELECT rev FROM $__cms_revision WHERE page_id = ? AND published = 0 ORDER BY rev DESC', [id]);
  for (const o of old.slice(50)) await d.execute('DELETE FROM $__cms_revision WHERE page_id = ? AND rev = ?', [id, o.rev]);
};

export const publishPage = async (id: string, user: string, note = ''): Promise<number | null> => {
  const page = await getPage(id);
  if (!page) return null;
  const d = await db();
  await d.execute('UPDATE $__cms_page SET published = ?, pub_rev = ?, published_at = ? WHERE id = ?', [JSON.stringify(page.draft), page.rev, now(), id]);
  await addRevision(id, page.rev, page.draft, true, note, user);
  // what was to be published later is in the draft that is published now (taking it offline later stays)
  await d.execute('DELETE FROM $__cms_schedule WHERE page_id = ? AND action = ?', [id, 'publish']);
  await bump();
  return page.rev;
};

export const unpublishPage = async (id: string) => {
  const d = await db();
  const r = await d.execute('UPDATE $__cms_page SET published = NULL, pub_rev = 0, published_at = ? WHERE id = ?', ['', id]);
  await bump();
  return changed(r) > 0;
};

export const deletePage = async (id: string) => {
  const d = await db();
  const r = await d.execute('DELETE FROM $__cms_page WHERE id = ?', [id]);
  await d.execute('DELETE FROM $__cms_revision WHERE page_id = ?', [id]);
  await d.execute('DELETE FROM $__cms_schedule WHERE page_id = ?', [id]);
  await bump();
  return changed(r) > 0;
};

export const listRevisions = async (id: string) => {
  const d = await db();
  return d.select<{ rev: number; published: number; note: string; created_at: string; created_by: string }>(
    'SELECT rev, published, note, created_at, created_by FROM $__cms_revision WHERE page_id = ? ORDER BY rev DESC',
    [id],
  );
};

export const getRevision = async (id: string, rev: number): Promise<PageDoc | undefined> => {
  const d = await db();
  const row = await d.selectOneRow<{ doc: string }>('$__cms_revision', ['doc'], { page_id: id, rev });
  return row ? parse(row.doc) : undefined;
};

// ---- publishing, or taking offline, at a time

export type ScheduleAction = 'publish' | 'unpublish';
export interface Schedule {
  page_id: string;
  action: ScheduleAction;
  /** ISO time (UTC) */
  at: string;
  /** publish: the revision of the draft that was copied (what is published then; later changes are not) */
  rev: number;
  note: string;
  created_at: string;
  created_by: string;
}
const SCHEDULE_FIELDS = ['page_id', 'action', 'at', 'rev', 'note', 'created_at', 'created_by'];

/** all of them (soonest first), or a page's */
export const listSchedules = async (id?: string): Promise<Schedule[]> => {
  const d = await db();
  return d.selectObject<Schedule>('$__cms_schedule', SCHEDULE_FIELDS, id === undefined ? undefined : { page_id: id }, 'at');
};

/** publish: a copy of the draft as it is now, published at `at` (ISO). Replaces the page's earlier one of this action. */
export const setSchedule = async (id: string, action: ScheduleAction, at: string, user: string, note = ''): Promise<Schedule | null> => {
  const page = await getPage(id);
  if (!page) return null;
  const d = await db();
  const row: Schedule = { page_id: id, action, at, rev: action === 'publish' ? page.rev : 0, note: note.slice(0, 200), created_at: now(), created_by: user };
  await d.execute('DELETE FROM $__cms_schedule WHERE page_id = ? AND action = ?', [id, action]);
  await d.insertObject('$__cms_schedule', { ...row, doc: action === 'publish' ? JSON.stringify(page.draft) : undefined });
  await bump();
  return row;
};

export const cancelSchedule = async (id: string, action: ScheduleAction) => {
  const d = await db();
  const ok = changed(await d.execute('DELETE FROM $__cms_schedule WHERE page_id = ? AND action = ?', [id, action])) > 0;
  if (ok) await bump();
  return ok;
};

/**
 * Does what is due: the number of pages that changed. Every process of the app looks; the one whose DELETE took the
 * row does it. A copy older than what is published by then (it was published by hand later) is not published.
 */
export const runSchedules = async (time = now()): Promise<number> => {
  const d = await db();
  const due = await d.select<Schedule & { doc: string | null }>(
    `SELECT ${SCHEDULE_FIELDS.join(', ')}, doc FROM $__cms_schedule WHERE at <= ? ORDER BY at`,
    [time],
  );
  let n = 0;
  for (const s of due) {
    if (!changed(await d.execute('DELETE FROM $__cms_schedule WHERE page_id = ? AND action = ? AND at = ?', [s.page_id, s.action, s.at]))) continue;
    try {
      if (s.action === 'publish') {
        const doc = parse(s.doc);
        if (!doc) continue;
        const r = await d.execute('UPDATE $__cms_page SET published = ?, pub_rev = ?, published_at = ? WHERE id = ? AND pub_rev < ?', [
          s.doc, s.rev, now(), s.page_id, s.rev,
        ]);
        if (!changed(r)) continue;
        await addRevision(s.page_id, s.rev, { ...doc, id: s.page_id }, true, s.note || 'scheduled', s.created_by);
      } else {
        const r = await d.execute('UPDATE $__cms_page SET published = NULL, pub_rev = 0, published_at = ? WHERE id = ? AND published IS NOT NULL', ['', s.page_id]);
        if (!changed(r)) continue;
      }
      n++;
    } catch (e) {
      // again at the next look
      await d.insertObject('$__cms_schedule', { ...s, doc: s.doc ?? undefined }).catch(() => undefined);
      throw e;
    }
  }
  if (n) await bump();
  return n;
};
