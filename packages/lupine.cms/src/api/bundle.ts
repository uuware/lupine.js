/**
 * A whole site in one file: export (the parts asked for) and import (first only checked, then written). An import keeps
 * what is there (pages, collections, flows of the same id or name), or replaces it when asked. New collections come in
 * the order of their references; their records keep their ids. A page's draft and what is published both come along.
 */
import { BUNDLE_FORMAT, BundleItem, BundlePart, BundleResult, bundleProblem, CmsBundle } from '../shared/bundle';
import { checkCollection, checkRecord, CollectionDef } from '../shared/collections';
import { checkFlow, FlowDef } from '../shared/flows';
import { migrateDoc } from '../shared/migrate';
import { isObject, PageDoc, SiteInfo } from '../shared/model';
import { ID_PATTERN, splitCopy } from '../shared/routes';
import { errorsOf, validateDoc } from '../shared/validate';
import { allCollections, DataError, listCollections, listRecords, restoreRecord, saveCollection } from './collections';
import { actionTypes, FlowError, listFlows, saveFlow } from './flows';
import { listMedia, mediaPath, putMedia, readMedia } from './media';
import { createPage, getPage, getSite, listPages, publishPage, saveDraft, saveSite } from './store';
import { db, onceAcrossProcesses } from './db';

/** media of an export: at most this much (base64 makes it a third more) */
const MEDIA_MAX = 200 * 1024 * 1024;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export const exportBundle = async (parts: BundlePart[]): Promise<CmsBundle> => {
  const want = new Set(parts);
  const out: CmsBundle = { lupineCms: BUNDLE_FORMAT, exportedAt: new Date().toISOString() };
  if (want.has('site')) out.site = await getSite();
  if (want.has('pages')) {
    out.pages = [];
    for (const row of await listPages()) {
      const p = await getPage(row.id);
      if (!p) continue;
      out.pages.push({ draft: p.draft, published: p.published ? (same(p.published, p.draft) ? 'draft' : p.published) : undefined });
    }
  }
  if (want.has('collections') || want.has('records')) {
    const list = await listCollections();
    out.collections = list.map((c) => c.def!).filter(Boolean);
    if (want.has('records')) {
      out.records = {};
      const who = { user: null, editor: true };
      for (const def of out.collections) {
        const items: { [k: string]: unknown }[] = [];
        for (let offset = 0; ; offset += 200) {
          const r = await listRecords(def, { sort: ['id'], limit: 200, offset }, who);
          items.push(...(r.items as { [k: string]: unknown }[]));
          if (r.items.length < 200) break;
        }
        if (items.length) out.records[def.name] = items;
      }
    }
  }
  if (want.has('flows')) out.flows = (await listFlows()).map((f) => f.def!).filter(Boolean);
  if (want.has('media')) {
    out.media = [];
    let size = 0;
    for (const f of await listMedia()) {
      size += f.size;
      if (size > MEDIA_MAX) throw new DataError(400, 'too_big', `The media are more than ${MEDIA_MAX / 1024 / 1024} MB: export without them.`);
      const data = await readMedia(f.name);
      if (data) out.media.push({ name: f.name, data: data.toString('base64') });
    }
  }
  return out;
};

export interface ImportOptions {
  /** what is there with the same id or name: replaced (otherwise kept) */
  replace?: boolean;
  /** false: only checked */
  write: boolean;
  user: string;
}

const messageOf = (e: unknown) => (e instanceof DataError || e instanceof FlowError ? e.message : (e as Error)?.message || String(e));

export const importBundle = async (b: CmsBundle, o: ImportOptions): Promise<BundleResult> => {
  const problem = bundleProblem(b);
  if (problem) throw new DataError(400, 'bad_bundle', problem);
  const items: BundleItem[] = [];
  const add = (x: BundleItem) => items.push(x);
  const { write, replace } = o;

  // ---- site: replaced, or what is missing added (texts, colors, names of languages)
  const site = await getSite();
  if (b.site) {
    const s = b.site as SiteInfo;
    if (!Array.isArray(s.langs) || !s.langs.length || s.langs.some((l) => typeof l !== 'string')) add({ kind: 'site', name: 'site', action: 'error', message: 'langs: a list of languages.' });
    else if (replace) {
      add({ kind: 'site', name: 'site', action: 'replace' });
      if (write) await saveSite(s);
    } else {
      const merged: SiteInfo = {
        ...s,
        ...site,
        texts: { ...(s.texts || {}), ...(site.texts || {}) },
        colors: { ...(s.colors || {}), ...(site.colors || {}) },
        langNames: { ...(s.langNames || {}), ...(site.langNames || {}) },
      };
      const changed = !same(merged, site);
      add({ kind: 'site', name: 'site', action: changed ? 'add' : 'keep', message: changed ? 'what is missing (texts, colors)' : undefined });
      if (write && changed) await saveSite(merged);
    }
  }
  const langs = (replace && b.site?.langs?.length ? b.site.langs : site.langs) || ['en'];

  // ---- collections: in the order of their references (a cycle: first without the references that aren't there yet)
  const existing = new Map((await listCollections()).map((c) => [c.name, c]));
  const incoming = (b.collections || []).filter((d) => isObject(d) && typeof d.name === 'string');
  const names = new Set([...existing.keys(), ...incoming.map((d) => d.name)]);
  const fresh = new Set<string>();
  const pending: CollectionDef[] = [];
  for (const def of incoming) {
    const problems = checkCollection(def, [...names]);
    const there = existing.get(def.name);
    if (problems.length) add({ kind: 'collection', name: def.name, action: 'error', message: problems[0].message });
    else if (there && !replace) add({ kind: 'collection', name: def.name, action: 'keep' });
    else pending.push(def);
  }
  const refsOf = (def: CollectionDef) => def.fields.filter((f) => f.type === 'ref' && f.ref && f.ref !== def.name).map((f) => f.ref!);
  const saved = new Set(existing.keys());
  const later: CollectionDef[] = [];
  const save = async (def: CollectionDef, full: boolean) => {
    const there = existing.get(def.name);
    try {
      if (write) {
        const rev = (await allCollections()).has(def.name) ? (await listCollections()).find((c) => c.name === def.name)?.rev ?? 0 : 0;
        const d = full ? def : { ...def, fields: def.fields.filter((f) => f.type !== 'ref' || !f.ref || saved.has(f.ref) || f.ref === def.name) };
        await saveCollection(d, rev, o.user);
      }
      if (full) add({ kind: 'collection', name: def.name, action: there ? 'replace' : 'add' });
      if (!there) fresh.add(def.name);
      saved.add(def.name);
    } catch (e) {
      add({ kind: 'collection', name: def.name, action: 'error', message: messageOf(e) });
    }
  };
  let queue = [...pending];
  while (queue.length) {
    const ready = queue.find((d) => refsOf(d).every((r) => saved.has(r)));
    const def = ready || queue[0];
    if (ready) await save(def, true);
    else {
      // a cycle: this one first without what isn't there yet, again in full at the end
      await save(def, false);
      later.push(def);
    }
    queue = queue.filter((d) => d !== def);
  }
  for (const def of later) await save(def, true);

  // ---- records: into collections that have none (new ones, or empty)
  const counts = new Map((await listCollections()).map((c) => [c.name, c.count]));
  const defs = write ? await allCollections() : new Map([...(await allCollections()), ...pending.map((d) => [d.name, d] as [string, CollectionDef])]);
  for (const [name, rows] of Object.entries(b.records || {})) {
    const def = defs.get(name);
    if (!def) {
      add({ kind: 'records', name, action: 'error', message: 'No such collection.' });
      continue;
    }
    if ((counts.get(name) ?? 0) > 0 && !fresh.has(name)) {
      add({ kind: 'records', name, action: 'keep', count: rows.length, message: 'the collection has records' });
      continue;
    }
    let bad = '';
    for (const r of rows) {
      const c = checkRecord(def, Object.fromEntries(Object.entries(r).filter(([k]) => def.fields.some((f) => f.name === k))), 'create');
      if (!c.ok || !Number.isInteger(r.id)) {
        bad = `id ${r.id}: ${Object.keys(c.errors).join(', ') || 'no id'}`;
        break;
      }
    }
    if (bad) {
      add({ kind: 'records', name, action: 'error', count: rows.length, message: bad });
      continue;
    }
    add({ kind: 'records', name, action: 'add', count: rows.length });
    if (write) {
      for (const r of rows) {
        const c = checkRecord(def, Object.fromEntries(Object.entries(r).filter(([k]) => def.fields.some((f) => f.name === k))), 'create');
        await restoreRecord(def, { ...c.values, id: r.id, created_at: r.created_at || new Date().toISOString(), updated_at: r.updated_at || new Date().toISOString(), created_by: r.created_by ?? null, updated_by: r.updated_by ?? null });
      }
    }
  }

  // ---- flows
  const flows = new Map((await listFlows()).map((f) => [f.name, f]));
  for (const def of (b.flows || []) as FlowDef[]) {
    const name = String(def?.name ?? '');
    const problems = checkFlow(def, actionTypes());
    const there = flows.get(name);
    if (problems.length) add({ kind: 'flow', name, action: 'error', message: problems.map((p) => (p.step ? `${p.step}: ${p.message}` : p.message)).join(' ') });
    else if (there && !replace) add({ kind: 'flow', name, action: 'keep' });
    else {
      try {
        if (write) await saveFlow(def, there?.version ?? 0, o.user);
        add({ kind: 'flow', name, action: there ? 'replace' : 'add' });
      } catch (e) {
        add({ kind: 'flow', name, action: 'error', message: messageOf(e) });
      }
    }
  }

  // ---- media (a file that is there stays)
  // (a check needs only the names: the designer sends the files one by one before it writes)
  for (const m of b.media || []) {
    const name = String(m?.name ?? '');
    if (!mediaPath(name)) {
      add({ kind: 'media', name, action: 'error', message: 'Not a name of a file of the media.' });
      continue;
    }
    if (!write) {
      add({ kind: 'media', name, action: (await readMedia(name)) ? 'keep' : 'add' });
      continue;
    }
    const data = typeof m?.data === 'string' ? Buffer.from(m.data, 'base64') : null;
    if (!data?.length) {
      add({ kind: 'media', name, action: 'error', message: 'No data.' });
      continue;
    }
    const r = await putMedia(name, data);
    add({ kind: 'media', name, action: 'exists' in r ? 'keep' : 'error' in r ? 'error' : 'add', message: 'error' in r ? r.message : undefined });
  }

  // ---- pages: frames and global blocks first (pages point to them)
  const rows = new Map((await listPages()).map((p) => [p.id, p]));
  const order = { global: 0, frame: 1, page: 2 } as { [k: string]: number };
  const pages = [...(b.pages || [])].sort((x, y) => (order[x?.draft?.kind] ?? 3) - (order[y?.draft?.kind] ?? 3));
  const paths = new Map<string, string>();
  for (const r of rows.values()) if (r.kind === 'page' && r.path) paths.set(`${splitCopy(r.id).lang || ''} ${r.path}`, r.id);
  for (const p of pages) {
    const id = String(p?.draft?.id ?? '');
    const fail = (message: string) => add({ kind: 'page', name: id, action: 'error', message });
    if (!ID_PATTERN.test(id)) {
      fail('Not an id.');
      continue;
    }
    let draft: PageDoc;
    let published: PageDoc | undefined;
    try {
      draft = migrateDoc(p.draft);
      published = p.published === 'draft' ? draft : p.published ? migrateDoc(p.published) : undefined;
    } catch (e) {
      fail(messageOf(e));
      continue;
    }
    const problems = errorsOf(validateDoc(draft, { langs })).concat(published && published !== draft ? errorsOf(validateDoc(published, { langs })) : []);
    if (problems.length) {
      fail(problems[0].message);
      continue;
    }
    const there = rows.get(id);
    if (there && !replace) {
      add({ kind: 'page', name: id, action: 'keep' });
      continue;
    }
    const key = draft.kind === 'page' && draft.path ? `${splitCopy(id).lang || ''} ${draft.path}` : '';
    if (key && paths.get(key) && paths.get(key) !== id) {
      fail(`${draft.path} is the address of ${paths.get(key)}.`);
      continue;
    }
    if (key) paths.set(key, id);
    add({ kind: 'page', name: id, action: there ? 'replace' : 'add', message: published ? undefined : 'draft' });
    if (!write) continue;
    // what is published first (when it isn't the draft), then the draft
    let rev = there?.rev ?? 0;
    const put = async (doc: PageDoc) => {
      if (!rev) {
        await createPage({ ...doc, id }, o.user);
        rev = 1;
      } else {
        const next = await saveDraft({ ...doc, id }, rev, o.user);
        if (next === null) throw new DataError(409, 'conflict', 'The page was changed meanwhile.');
        rev = next;
      }
    };
    if (published && published !== draft) {
      await put(published);
      await publishPage(id, o.user, 'imported');
      await put(draft);
    } else {
      await put(draft);
      if (published) await publishPage(id, o.user, 'imported');
    }
  }
  return { items, written: write };
};

/** a new site: when it has no page, no collection and no flow, the file's (written as they are) */
let seeding: Promise<BundleResult | null> | undefined;
export const seedBundleIfEmpty = (load: () => CmsBundle | Promise<CmsBundle>) =>
  (seeding ??= (async () => {
    const d = await db();
    const n = async (t: string) => Number((await d.select<{ c: number }>(`SELECT COUNT(*) AS c FROM ${t}`))[0]?.c ?? 0);
    if ((await n('$__cms_page')) || (await n('$__cms_collection')) || (await n('$__cms_flow'))) return null;
    return onceAcrossProcesses('seed', async () => importBundle(await load(), { write: true, replace: true, user: 'seed' }));
  })().catch((e) => {
    seeding = undefined;
    throw e;
  }));
