/**
 * A whole site in one file: export (the parts asked for) and import (first only checked, then written). An import keeps
 * what is there (pages, collections, flows of the same id or name), or replaces it when asked. New collections come in
 * the order of their references; their records keep their ids. A page's draft and what is published both come along.
 */
import { BUNDLE_FORMAT, BundleItem, BundlePart, BundleResult, bundleProblem, CmsBundle } from '../shared/bundle';
import { checkCollection, checkRecord, CollectionDef } from '../shared/collections';
import { FlowDef, walkSteps } from '../shared/flows';
import { migrateDoc } from '../shared/migrate';
import { isObject, PageDoc, SiteInfo } from '../shared/model';
import { ID_PATTERN, splitCopy } from '../shared/routes';
import { checkSwatches } from '../shared/swatches';
import { errorsOf, validateDoc } from '../shared/validate';
import { allCollections, DataError, deleteCollection, listCollections, listRecords, recomputeRollups, restoreRecord, saveCollection, withComputed } from './collections';
import { actionsReady, deleteFlow, FlowError, listFlows, problemsOf, saveFlow } from './flows';
import { moduleKey } from '../shared/code-modules';
import { allCodeModules, codeModulesIn, deleteCodeModule, exportCodeModules, importCodeModule, listCodeModules } from './code-modules';
import { codeStepProblem, deleteCodeStep, listCodeSteps, saveCodeStep } from './code-steps';
import { deleteMedia, isMediaName, listMedia, mediaStat, putMedia, readMedia } from './media';
import { createPage, deletePage, getPage, getSite, listPages, publishPage, resetSite, saveDraft, saveSite } from './store';
import { db, onceAcrossProcesses } from './db';
import { getRootFiles, rootFilesProblem, saveRootFiles } from './root-files';

/** media of an export: at most this much (base64 makes it a third more) */
const MEDIA_MAX = 200 * 1024 * 1024;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** only these (ids of pages, names of collections and flows); all of a part without its list */
export interface BundleChoice {
  pages?: string[];
  collections?: string[];
  flows?: string[];
}

export const exportBundle = async (parts: BundlePart[], only: BundleChoice = {}): Promise<CmsBundle> => {
  const want = new Set(parts);
  const chosen = (list: string[] | undefined, name: string) => !list || list.includes(name);
  const out: CmsBundle = { lupineCms: BUNDLE_FORMAT, exportedAt: new Date().toISOString() };
  if (want.has('site')) {
    out.site = await getSite();
    const files = await getRootFiles();
    if (files.length) out.files = files;
  }
  if (want.has('pages')) {
    out.pages = [];
    for (const row of await listPages()) {
      if (!chosen(only.pages, row.id)) continue;
      const p = await getPage(row.id);
      if (!p) continue;
      out.pages.push({ draft: p.draft, published: p.published ? (same(p.published, p.draft) ? 'draft' : p.published) : undefined });
    }
    // the code modules that these pages show (all of them: with every page)
    const modules = await exportCodeModules(out.pages.flatMap((p) => [p.draft, isObject(p.published) ? p.published : undefined]), only.pages ? [] : (await listCodeModules()).map((m) => m.id));
    if (modules.length) out.modules = modules;
  }
  if (want.has('collections') || want.has('records')) {
    const list = await listCollections();
    out.collections = list.map((c) => c.def!).filter((d) => d && chosen(only.collections, d.name));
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
  if (want.has('flows')) {
    out.flows = (await listFlows()).map((f) => f.def!).filter((d) => d && chosen(only.flows, d.name));
    // the steps of code that these flows use
    const used = new Set<string>();
    for (const f of out.flows) walkSteps(f.steps || [], (s) => void used.add(s.type));
    const steps = (await listCodeSteps()).filter((s) => used.has(s.type)).map(({ updated_at, updated_by, ...s }) => s);
    if (steps.length) out.steps = steps;
  }
  // the packages and what of this file is in each
  const pk = await import('./packages');
  const pkgs = await pk.listPackages();
  if (pkgs.length && (want.has('pages') || want.has('collections') || want.has('flows'))) {
    const inFile = new Set([
      ...(out.pages || []).map((p) => `page:${p.draft.id}`),
      ...(out.collections || []).map((c) => `collection:${c.name}`),
      ...(out.flows || []).map((f) => `flow:${f.name}`),
      ...(out.steps || []).map((s) => `step:${s.type}`),
      ...(out.modules || []).map((m) => `module:${m.id}`),
    ]);
    const items = (await pk.packageItems()).filter((i) => i.package && !i.inherited && inFile.has(`${i.kind}:${i.name}`));
    out.packages = pkgs.map(({ releases, ...p }) => ({ ...p, items: items.filter((i) => i.package === p.name).map((i) => ({ kind: i.kind, name: i.name })) }));
  }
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
  /** steps of code may be imported (devadmin) */
  code?: boolean;
}

const messageOf = (e: unknown) => (e instanceof DataError || e instanceof FlowError ? e.message : (e as Error)?.message || String(e));

export const importBundle = async (b: CmsBundle, o: ImportOptions): Promise<BundleResult> => {
  await actionsReady();
  const problem = bundleProblem(b);
  if (problem) throw new DataError(400, 'bad_bundle', problem);
  const items: BundleItem[] = [];
  const add = (x: BundleItem) => items.push(x);
  const { write, replace } = o;

  // ---- site: replaced, or what is missing added (texts, colors, names of languages)
  const site = await getSite();
  if (b.site) {
    const s = { ...(b.site as SiteInfo) };
    // the code in the head of the pages: only devadmin brings it
    if (!o.code) {
      if (site.head) s.head = site.head;
      else delete s.head;
    }
    if (!Array.isArray(s.langs) || !s.langs.length || s.langs.some((l) => typeof l !== 'string')) add({ kind: 'site', name: 'site', action: 'error', message: 'langs: a list of languages.' });
    else if (checkSwatches(s)) add({ kind: 'site', name: 'site', action: 'error', message: checkSwatches(s) });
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
        swatches: { ...(s.swatches || {}), ...(site.swatches || {}) },
        palettes: { ...(s.palettes || {}), ...(site.palettes || {}) },
      };
      for (const k of ['swatches', 'palettes'] as const) if (!Object.keys(merged[k] || {}).length) delete merged[k];
      const changed = !same(merged, site);
      add({ kind: 'site', name: 'site', action: changed ? 'add' : 'keep', message: changed ? 'what is missing (texts, colors)' : undefined });
      if (write && changed) await saveSite(merged);
    }
  }
  // ---- the text files at the root (app-ads.txt …): replaced, or the missing ones added
  if (b.files) {
    const problem = rootFilesProblem(b.files, { code: o.code, old: await getRootFiles() });
    if (problem) add({ kind: 'site', name: 'files', action: 'error', message: problem });
    else {
      const old = await getRootFiles();
      const next = replace ? b.files : [...old, ...b.files.filter((f) => !old.some((x) => x.name === f.name))];
      const changed = JSON.stringify(next) !== JSON.stringify(old);
      add({ kind: 'site', name: 'files', action: changed ? (replace ? 'replace' : 'add') : 'keep', count: b.files.length });
      if (write && changed) await saveRootFiles(next, { code: o.code });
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
  // without the references and the rollups of collections that aren't there yet (nor sorted by those fields)
  const missing = (def: CollectionDef, f: CollectionDef['fields'][number]) =>
    (f.type === 'ref' && !!f.ref && f.ref !== def.name && !saved.has(f.ref)) || (!!f.rollup && f.rollup.from !== def.name && !saved.has(f.rollup.from));
  const partOf = (def: CollectionDef): CollectionDef => {
    const fields = def.fields.filter((f) => !missing(def, f));
    const kept = new Set(fields.map((f) => f.name));
    return { ...def, fields, ...(def.sort ? { sort: def.sort.filter((x) => typeof x !== 'string' || kept.has(x.replace(/^-/, '')) || !def.fields.some((f) => f.name === x.replace(/^-/, ''))) } : {}) };
  };
  const save = async (def: CollectionDef, full: boolean) => {
    const there = existing.get(def.name);
    try {
      if (write) {
        const rev = (await allCollections()).has(def.name) ? (await listCollections()).find((c) => c.name === def.name)?.rev ?? 0 : 0;
        await saveCollection(full ? def : partOf(def), rev, o.user);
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
    if (ready && !def.fields.some((f) => missing(def, f))) await save(def, true);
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
        await restoreRecord(def, { ...withComputed(def, c.values), id: r.id, created_at: r.created_at || new Date().toISOString(), updated_at: r.updated_at || new Date().toISOString(), created_by: r.created_by ?? null, updated_by: r.updated_by ?? null });
      }
    }
  }

  // the fields worked out from other records (not imported: they follow what is there now)
  if (write && Object.keys(b.records || {}).length) for (const def of (await allCollections()).values()) if (def.fields.some((f) => f.rollup)) await recomputeRollups(def);

  // ---- steps of code (before the flows that use them)
  if (b.steps?.length) {
    const there = new Map((await listCodeSteps()).map((s) => [s.type, s]));
    for (const st of b.steps) {
      const type = String(st?.type ?? '');
      const problem = codeStepProblem(st);
      const old = there.get(type);
      if (problem) add({ kind: 'step', name: type, action: 'error', message: problem });
      else if (!o.code) add({ kind: 'step', name: type, action: 'error', message: 'Only devadmin imports steps of code.' });
      else if (old && !replace) add({ kind: 'step', name: type, action: 'keep' });
      else if (old && old.code === st.code && same(old.options || [], st.options || [])) add({ kind: 'step', name: type, action: 'keep' });
      else {
        try {
          if (write) await saveCodeStep(st, o.user);
          add({ kind: 'step', name: type, action: old ? 'replace' : 'add' });
        } catch (e) {
          add({ kind: 'step', name: type, action: 'error', message: (e as Error)?.message || String(e) });
        }
      }
    }
  }

  // ---- flows
  const flows = new Map((await listFlows()).map((f) => [f.name, f]));
  for (const def of (b.flows || []) as FlowDef[]) {
    const name = String(def?.name ?? '');
    const problems = problemsOf(def);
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
    if (!isMediaName(name)) {
      add({ kind: 'media', name, action: 'error', message: 'Not a name of a file of the media.' });
      continue;
    }
    if (!write) {
      add({ kind: 'media', name, action: (await mediaStat(name)) ? 'keep' : 'add' });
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

  // ---- code modules (before the pages that show them)
  const modules = new Set((await listCodeModules()).length ? (await allCodeModules()).map((m) => moduleKey({ id: m.id, v: m.version })) : []);
  for (const m of b.modules || []) {
    const name = `${String(m?.id ?? '')}@${String(m?.version ?? '')}`;
    if (!o.code) {
      if (!modules.has(name)) add({ kind: 'module', name, action: 'error', message: 'Only devadmin imports code modules.' });
      continue;
    }
    try {
      add({ kind: 'module', name, action: await importCodeModule(m, { write, user: o.user, replace }) });
      modules.add(name);
    } catch (e) {
      add({ kind: 'module', name, action: 'error', message: messageOf(e) });
    }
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
    // the modules they name: here, or in the file
    const gone = [draft, published].flatMap((x) => (x ? codeModulesIn(x) : [])).find((m) => !modules.has(moduleKey(m)));
    if (gone) {
      fail(`There is no code module ${gone.id} of version ${gone.v}.`);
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
  // ---- packages: made (or their settings replaced), and what of the file is in each
  if (b.packages?.length) {
    const pk = await import('./packages');
    const { packageProblem } = await import('../shared/packages');
    const there = new Set((await pk.listPackages()).map((p) => p.name));
    const everything = [
      ...(b.pages || []).map((p) => ({ kind: 'page' as const, name: String(p?.draft?.id ?? '') })),
      ...(b.collections || []).map((c) => ({ kind: 'collection' as const, name: String(c?.name ?? '') })),
      ...(b.flows || []).map((f) => ({ kind: 'flow' as const, name: String(f?.name ?? '') })),
      ...(b.steps || []).map((s) => ({ kind: 'step' as const, name: String(s?.type ?? '') })),
      ...[...new Set((b.modules || []).map((m) => String(m?.id ?? '')))].map((name) => ({ kind: 'module' as const, name })),
    ].filter((i) => i.name);
    const failed = new Set(items.filter((i) => i.action === 'error').map((i) => `${i.kind}:${i.name}`));
    for (const p of b.packages) {
      const problem = packageProblem(p);
      if (problem) {
        add({ kind: 'package', name: String(p?.name ?? ''), action: 'error', message: problem });
        continue;
      }
      const has = there.has(p.name);
      add({ kind: 'package', name: p.name, action: has ? (replace ? 'replace' : 'keep') : 'add' });
      if (!write) continue;
      const { items: list, releases, ...info } = p;
      if (!has || replace) await pk.savePackage(info, o.user);
      const members = (Array.isArray(list) ? list : everything).filter((i) => !failed.has(`${i.kind}:${i.name}`));
      await pk.setPackageOf(members, p.name);
    }
    // new things go to the first package (a site from a template)
    if (write && !(await pk.currentPackage())) {
      const first = b.packages.find((p) => !packageProblem(p));
      if (first) await pk.setCurrentPackage(first.name);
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
    const r = await onceAcrossProcesses('seed', async () => importBundle(await load(), { write: true, replace: true, user: 'seed', code: true }));
    // what the template has that could not be written (a page with an action that isn't known …): said, not lost silently
    for (const it of r?.items || []) if (it.action === 'error') console.error(`[lupine.cms] the template: ${it.kind} ${it.name} left out: ${it.message}`);
    return r;
  })().catch((e) => {
    seeding = undefined;
    throw e;
  }));

/**
 * The site as it was at the start: everything deleted (pages, collections with their records, flows with their runs,
 * steps of code, media, packages, the settings of the site, numbers in turn), then the file of a new site written (the default
 * template of the app). The accounts of members stay. Not undone: an export first keeps what there was.
 */
export const resetToBundle = async (bundle: CmsBundle, o: { user: string; code?: boolean }): Promise<BundleResult> => {
  const problem = bundleProblem(bundle);
  if (problem) throw new DataError(400, 'bad_bundle', problem);
  for (const p of await listPages()) await deletePage(p.id);
  for (const f of await listFlows()) await deleteFlow(f.name);
  for (const s of await listCodeSteps()) await deleteCodeStep(s.type);
  for (const m of await listCodeModules()) await deleteCodeModule(m.id);
  // collections that others point to go last
  let left = (await listCollections()).map((c) => c.name);
  for (let pass = 0; left.length && pass < 20; pass++) {
    const next: string[] = [];
    for (const name of left) {
      try {
        await deleteCollection(name, true);
      } catch (e) {
        if (e instanceof DataError && e.code === 'referenced') next.push(name);
        else throw e;
      }
    }
    left = next;
  }
  for (const m of await listMedia()) await deleteMedia(m.name);
  const d = await db();
  await d.execute("DELETE FROM $__cms_flow_job WHERE status <> 'running'");
  await d.execute('DELETE FROM $__cms_flow_run');
  await d.execute("DELETE FROM $__cms_setting WHERE name LIKE 'counter:%'");
  // packages: the template's own, if it has them (the targets of releases stay)
  await d.execute('DELETE FROM $__cms_package_item');
  await d.execute('DELETE FROM $__cms_package');
  await d.execute("DELETE FROM $__cms_setting WHERE name = 'package:current'");
  await resetSite();
  return importBundle(bundle, { write: true, replace: true, user: o.user, code: o.code });
};
