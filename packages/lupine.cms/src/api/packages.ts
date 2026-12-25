// Packages of the design (shared/packages.ts): what is in each, the package that new things go to, what a package
// points to outside itself (the check before an export), the export of one package, and its release on another site
// (the live one): new and changed things written, what the package no longer has removed, the records kept.

import type { CmsBundle, BundleItem, BundleResult } from '../shared/bundle';
import { bundleProblem } from '../shared/bundle';
import type { CollectionDef } from '../shared/collections';
import { openValue, sealValue } from 'lupine.api';
import { FlowDef, walkSteps } from '../shared/flows';
import { isObject, PageDoc } from '../shared/model';
import {
  itemKey,
  PackageCheck,
  PackageInfo,
  PackageItem,
  PackageItemKind,
  PackageItemRef,
  PackageProblem,
  packageProblem,
  PACKAGE_ITEM_KINDS,
  ReleaseTarget,
} from '../shared/packages';
import { splitCopy } from '../shared/routes';
import { importBundle } from './bundle';
import { allCollections, DataError, deleteCollection, listCollections, listRecords } from './collections';
import { compareCollection } from './collection-drafts';
import { deleteCodeModule, exportCodeModules, listCodeModules } from './code-modules';
import { deleteCodeStep, listCodeSteps } from './code-steps';
import { db, now } from './db';
import { actionInfos, deleteFlow, listFlows } from './flows';
import { listMedia, readMedia } from './media';
import { deletePage, getPage, getSetting, getSite, listPages, setSetting } from './store';

const CURRENT = 'package:current';
const TARGETS = 'package:targets';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ---- packages

export const listPackages = async (): Promise<PackageInfo[]> => {
  const d = await db();
  const rows = await d.select<{ name: string; info: string }>('SELECT name, info FROM $__cms_package ORDER BY name');
  return rows.map((r) => ({ ...JSON.parse(r.info), name: r.name }));
};

export const getPackage = async (name: string): Promise<PackageInfo | undefined> => (await listPackages()).find((p) => p.name === name);

/** a new package, or its settings changed (its releases stay) */
export const savePackage = async (p: PackageInfo, user: string, isNew = false): Promise<PackageInfo> => {
  const problem = packageProblem(p);
  if (problem) throw new DataError(400, 'bad_package', problem);
  const d = await db();
  const old = await getPackage(p.name);
  if (isNew && old) throw new DataError(409, 'package_taken', `There is a package ${p.name}.`);
  const info: PackageInfo = {
    name: p.name,
    version: p.version.trim(),
    ...(p.label ? { label: String(p.label) } : {}),
    ...(p.description ? { description: String(p.description) } : {}),
    ...(p.requires?.length ? { requires: [...new Set(p.requires)] } : {}),
    ...(p.records?.length ? { records: [...new Set(p.records)] } : {}),
    ...(p.site ? { site: true } : {}),
    ...(old?.releases?.length ? { releases: old.releases } : p.releases?.length ? { releases: p.releases } : {}),
  };
  const json = JSON.stringify(info);
  if (old) await d.execute('UPDATE $__cms_package SET info = ?, updated_at = ?, updated_by = ? WHERE name = ?', [json, now(), user, p.name]);
  else await d.insertObject('$__cms_package', { name: p.name, info: json, updated_at: now(), updated_by: user });
  return info;
};

/** the package goes; what was in it goes to the draft area (nothing of the site is deleted) */
export const deletePackage = async (name: string) => {
  const d = await db();
  await d.execute('DELETE FROM $__cms_package_item WHERE package = ?', [name]);
  await d.execute('DELETE FROM $__cms_package WHERE name = ?', [name]);
  if ((await getSetting<string>(CURRENT)) === name) await setSetting(CURRENT, '');
  return true;
};

// ---- what is in each

const memberships = async () => {
  const d = await db();
  const rows = await d.select<{ kind: string; name: string; package: string }>('SELECT kind, name, package FROM $__cms_package_item');
  return new Map(rows.map((r) => [itemKey(r.kind, r.name), r.package]));
};

const labelOf = (v: unknown): string => (typeof v === 'string' ? v : isObject(v) ? String(Object.values(v).find((x) => typeof x === 'string' && x) || '') : '');

/** everything of the design with its package (none: the draft area); a page in another language follows its page */
export const packageItems = async (): Promise<PackageItem[]> => {
  const map = await memberships();
  const out: PackageItem[] = [];
  const seen = new Set<string>();
  const add = (kind: PackageItemKind, name: string, extra: Partial<PackageItem> = {}) => {
    const key = itemKey(kind, name);
    seen.add(key);
    let pkg = map.get(key) ?? null;
    let inherited = false;
    if (!pkg && kind === 'page') {
      const base = splitCopy(name);
      if (base.lang && map.get(itemKey('page', base.base))) {
        pkg = map.get(itemKey('page', base.base))!;
        inherited = true;
      }
    }
    out.push({ kind, name, package: pkg, ...extra, ...(inherited ? { inherited } : {}) });
  };
  for (const p of await listPages()) add('page', p.id, { type: p.kind, label: labelOf(p.title) || (p.kind === 'page' ? p.path : '') });
  for (const c of await listCollections()) add('collection', c.name, { label: labelOf(c.def?.label) });
  for (const f of await listFlows()) add('flow', f.name, { label: labelOf(f.def?.label) });
  for (const s of await listCodeSteps()) add('step', s.type, { label: labelOf(s.label) });
  for (const m of await listCodeModules()) add('module', m.id, { label: m.label || '' });
  // what is gone (deleted, renamed): no longer in a package (a new thing of the same name starts in the draft area)
  const gone = [...map.keys()].filter((k) => !seen.has(k));
  if (gone.length) {
    const d = await db();
    for (const k of gone) {
      const i = k.indexOf(':');
      await d.execute('DELETE FROM $__cms_package_item WHERE kind = ? AND name = ?', [k.slice(0, i), k.slice(i + 1)]);
    }
  }
  return out;
};

/** these go into the package (none: to the draft area) */
export const setPackageOf = async (items: PackageItemRef[], pkg: string | null) => {
  if (pkg && !(await getPackage(pkg))) throw new DataError(404, 'no_package', `No package ${pkg}.`);
  const d = await db();
  for (const it of items) {
    if (!PACKAGE_ITEM_KINDS.includes(it?.kind) || typeof it.name !== 'string' || !it.name) throw new DataError(400, 'bad_item', 'Items are { kind, name }.');
    await d.execute('DELETE FROM $__cms_package_item WHERE kind = ? AND name = ?', [it.kind, it.name]);
    if (pkg) await d.insertObject('$__cms_package_item', { kind: it.kind, name: it.name, package: pkg });
  }
  return true;
};

/** the package that new things go to (none: the draft area) */
export const currentPackage = async () => {
  const name = (await getSetting<string>(CURRENT)) || '';
  return name && (await getPackage(name)) ? name : '';
};
export const setCurrentPackage = async (name: string) => {
  if (name && !(await getPackage(name))) throw new DataError(404, 'no_package', `No package ${name}.`);
  await setSetting(CURRENT, name || '');
  return name || '';
};

/** something new (not a copy): into the package that new things go to */
export const claimNew = async (kind: PackageItemKind, name: string) => {
  const pkg = await currentPackage();
  if (!pkg || !name) return;
  const map = await memberships();
  if (!map.has(itemKey(kind, name))) await setPackageOf([{ kind, name }], pkg);
};

/** a thing deleted or renamed: out of its package (renamed: the new name takes its place) */
export const forgetItem = async (kind: PackageItemKind, name: string, renamedTo?: string) => {
  const d = await db();
  const pkg = (await memberships()).get(itemKey(kind, name));
  await d.execute('DELETE FROM $__cms_package_item WHERE kind = ? AND name = ?', [kind, name]);
  if (pkg && renamedTo) await setPackageOf([{ kind, name: renamedTo }], pkg);
};

// ---- what points to what

const fixed = (v: unknown): v is string => typeof v === 'string' && !!v && !v.includes('{{');

/** pages, collections and flows that a page points to: its frame, global blocks, menus, data sources, forms, actions */
export const pageRefs = (doc: PageDoc, defaultFrame?: string): PackageItemRef[] => {
  const out: PackageItemRef[] = [];
  if (doc.kind === 'page') {
    const frame = doc.frame === undefined ? defaultFrame : doc.frame;
    if (fixed(frame) && frame !== 'none') out.push({ kind: 'page', name: frame });
  }
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!isObject(v)) return;
    if (v.type === '$ref' && fixed(v.ref)) out.push({ kind: 'page', name: v.ref });
    if (fixed(v.collection)) out.push({ kind: 'collection', name: v.collection });
    if (fixed(v.flow)) out.push({ kind: 'flow', name: v.flow });
    if (fixed(v.menu)) out.push({ kind: 'page', name: v.menu });
    if (v.type === 'CodeModule' && isObject(v.props) && isObject(v.props.module) && fixed(v.props.module.id)) out.push({ kind: 'module', name: v.props.module.id });
    // the card of a List (a block's props)
    if (isObject(v.props) && fixed(v.props.card)) out.push({ kind: 'page', name: v.props.card });
    // an item of a menu
    if (fixed(v.page) && (v.to === undefined || v.to === 'page') && doc.kind === 'menu') out.push({ kind: 'page', name: v.page });
    for (const x of Object.values(v)) if (typeof x === 'object' && x) walk(x);
  };
  walk({ root: doc.root, data: doc.data, meta: doc.meta });
  if (doc.kind === 'card' && doc.sample?.collection) out.push({ kind: 'collection', name: doc.sample.collection });
  return out;
};

export const collectionRefs = (def: CollectionDef): PackageItemRef[] => {
  const out: PackageItemRef[] = [];
  for (const f of def.fields || []) {
    if (f.type === 'ref' && fixed(f.ref) && f.ref !== def.name) out.push({ kind: 'collection', name: f.ref });
    if (f.rollup && fixed(f.rollup.from) && f.rollup.from !== def.name) out.push({ kind: 'collection', name: f.rollup.from });
  }
  return out;
};

/** the collections, flows and steps of code that a flow uses (by the kinds of its steps' options) */
export const flowRefs = (def: FlowDef, codeTypes: Set<string>): PackageItemRef[] => {
  const out: PackageItemRef[] = [];
  if (fixed(def.collection)) out.push({ kind: 'collection', name: def.collection });
  const trig = def.trigger as { collection?: unknown };
  if (fixed(trig?.collection)) out.push({ kind: 'collection', name: trig.collection });
  const infos = new Map(actionInfos().map((a) => [a.type, a]));
  walkSteps(def.steps || [], (s) => {
    if (codeTypes.has(s.type)) out.push({ kind: 'step', name: s.type });
    const opts = (s.opts || {}) as { [k: string]: unknown };
    for (const o of infos.get(s.type)?.options || []) {
      if (o.type === 'collection' && fixed(opts[o.name])) out.push({ kind: 'collection', name: opts[o.name] as string });
      if (o.type === 'flow' && fixed(opts[o.name]) && opts[o.name] !== def.name) out.push({ kind: 'flow', name: opts[o.name] as string });
    }
  });
  return out;
};

/** the packages a package requires, and theirs */
const requiredOf = (name: string, all: PackageInfo[]) => {
  const out = new Set<string>();
  const add = (n: string) => {
    for (const r of all.find((p) => p.name === n)?.requires || []) if (!out.has(r)) (out.add(r), add(r));
  };
  add(name);
  return out;
};

/** a package's items, what they point to outside it, the media they use, the pages never published */
export const checkPackage = async (name: string): Promise<PackageCheck> => {
  const all = await listPackages();
  if (!all.some((p) => p.name === name)) throw new DataError(404, 'no_package', `No package ${name}.`);
  const items = await packageItems();
  const where = new Map(items.map((i) => [itemKey(i.kind, i.name), i.package]));
  const mine = items.filter((i) => i.package === name);
  const required = requiredOf(name, all);
  const site = await getSite();
  const codeTypes = new Set((await listCodeSteps()).map((s) => s.type));
  const defs = await allCollections();
  const flows = new Map((await listFlows()).map((f) => [f.name, f.def]));
  const problems: PackageProblem[] = [];
  const drafts: string[] = [];
  const texts: string[] = [];
  for (const it of mine) {
    let refs: PackageItemRef[] = [];
    if (it.kind === 'page') {
      const p = await getPage(it.name);
      if (!p) continue;
      if (!p.published) drafts.push(it.name);
      const doc = p.published || p.draft;
      texts.push(JSON.stringify(doc));
      refs = pageRefs(doc, site.defaultFrame);
    } else if (it.kind === 'collection') {
      const def = defs.get(it.name);
      if (def) refs = collectionRefs(def);
    } else if (it.kind === 'flow') {
      const def = flows.get(it.name);
      if (def) refs = flowRefs(def, codeTypes);
    }
    const done = new Set<string>();
    for (const r of refs) {
      const key = itemKey(r.kind, r.name);
      if (done.has(key)) continue;
      done.add(key);
      // a page in a language: the one of the site's language may stand for it
      const pkg = where.has(key) ? where.get(key) : r.kind === 'page' && where.has(itemKey('page', splitCopy(r.name).base)) ? where.get(itemKey('page', splitCopy(r.name).base)) : undefined;
      const from = { kind: it.kind, name: it.name };
      if (pkg === undefined) problems.push({ kind: 'missing', from, to: r });
      else if (pkg === null) problems.push({ kind: 'draft', from, to: r });
      else if (pkg !== name && !required.has(pkg)) problems.push({ kind: 'other', from, to: r, package: pkg });
    }
  }
  // records that go along: their pictures too
  const info = all.find((p) => p.name === name)!;
  for (const c of info.records || []) {
    const def = defs.get(c);
    if (def) texts.push(JSON.stringify((await listRecords(def, { limit: 1000 }, { user: null, editor: true })).items));
  }
  const text = texts.join('\n');
  const media = (await listMedia()).map((m) => m.name).filter((m) => text.includes(m));
  return { items: mine, problems, media, drafts };
};

/** errors that stop an export: things in the draft area or in a package it doesn't require (gone things: only noted) */
export const blocking = (c: PackageCheck) => c.problems.filter((p) => p.kind !== 'missing');

// ---- export

export type PackageBundle = CmsBundle & { package: PackageInfo & { items: PackageItemRef[] } };

/** one package in a file: what is published of its pages (a page never published: its draft), its collections (records
 * of those it names), flows, steps of code, the media they use (data: false: their names only) */
export const exportPackage = async (name: string, o: { data?: boolean } = {}): Promise<PackageBundle> => {
  const check = await checkPackage(name);
  const bad = blocking(check);
  if (bad.length) throw new DataError(409, 'package_problems', `${bad.length} things it points to are not in it (Check).`, undefined, { problems: bad });
  const info = (await getPackage(name))!;
  const { releases, ...rest } = info;
  const items = check.items.map((i) => ({ kind: i.kind, name: i.name }));
  const out: PackageBundle = { lupineCms: 1, exportedAt: new Date().toISOString(), package: { ...rest, items } };
  if (info.site) out.site = await getSite();
  out.pages = [];
  for (const it of check.items.filter((i) => i.kind === 'page')) {
    const p = await getPage(it.name);
    if (p) out.pages.push(p.published ? { draft: p.published, published: 'draft' } : { draft: p.draft });
  }
  const defs = await allCollections();
  out.collections = check.items.filter((i) => i.kind === 'collection').map((i) => defs.get(i.name)!).filter(Boolean);
  const records: { [k: string]: { [f: string]: unknown }[] } = {};
  for (const c of info.records || []) {
    const def = defs.get(c);
    if (!def) continue;
    const rows: { [f: string]: unknown }[] = [];
    for (let offset = 0; ; offset += 200) {
      const r = await listRecords(def, { sort: ['id'], limit: 200, offset }, { user: null, editor: true });
      rows.push(...(r.items as { [f: string]: unknown }[]));
      if (r.items.length < 200) break;
    }
    if (rows.length) records[c] = rows;
  }
  if (Object.keys(records).length) out.records = records;
  const flows = new Map((await listFlows()).map((f) => [f.name, f.def]));
  out.flows = check.items.filter((i) => i.kind === 'flow').map((i) => flows.get(i.name)!).filter(Boolean) as FlowDef[];
  const steps = new Set(check.items.filter((i) => i.kind === 'step').map((i) => i.name));
  const code = (await listCodeSteps()).filter((s) => steps.has(s.type)).map(({ updated_at, updated_by, ...s }) => s);
  if (code.length) out.steps = code;
  // the code modules in it: the versions its pages show, and the newest
  const mine = new Set(check.items.filter((i) => i.kind === 'module').map((i) => i.name));
  const modules = (await exportCodeModules((out.pages || []).map((p) => p.draft), [...mine])).filter((m) => mine.has(m.id));
  if (modules.length) out.modules = modules;
  out.media = [];
  for (const m of check.media) {
    if (o.data === false) out.media.push({ name: m, data: '' });
    else {
      const data = await readMedia(m);
      if (data) out.media.push({ name: m, data: data.toString('base64') });
    }
  }
  return out;
};

// ---- release (on the live site)

export interface ReleaseOptions {
  write: boolean;
  user: string;
  /** steps of code may be written (devadmin, or a release by the key) */
  code?: boolean;
}
export type ReleaseResult = BundleResult & { package: string; version: string };

/** a page as it would be after the release (what is published), against what is there */
const pageNow = async (id: string) => {
  const p = await getPage(id);
  return p ? p.published || p.draft : undefined;
};

/**
 * A package released here: checked first (write false: only that). What it has and this site hasn't: added; what
 * changed: replaced (a collection's table follows, its records stay: a field that goes or changes must fit them); what
 * this site has in the package and the release hasn't: removed (a collection with records stays). A thing of the same
 * name in another package of this site, a package it requires that isn't here: errors, and nothing is written.
 */
export const releasePackage = async (b: PackageBundle, o: ReleaseOptions): Promise<ReleaseResult> => {
  const problem = bundleProblem(b) || (isObject(b?.package) ? packageProblem(b.package) : 'Not a package (no package).');
  if (problem) throw new DataError(400, 'bad_package', problem);
  const pkg = b.package;
  if (!Array.isArray(pkg.items)) throw new DataError(400, 'bad_package', 'package.items: a list.');
  const items: BundleItem[] = [];
  const error = (kind: BundleItem['kind'], name: string, message: string) => items.push({ kind, name, action: 'error', message });

  const here = await listPackages();
  for (const r of pkg.requires || []) if (!here.some((p) => p.name === r)) error('package', r, `It needs the package ${r}: release that first.`);
  const there = await packageItems();
  const owner = new Map(there.map((i) => [itemKey(i.kind, i.name), i]));
  const inRelease = new Set(pkg.items.map((i) => itemKey(i.kind, i.name)));

  // what changes (the rest is kept as it is)
  const sub: CmsBundle = { lupineCms: b.lupineCms };
  const keep = (kind: BundleItem['kind'], name: string) => items.push({ kind, name, action: 'keep' });
  const taken = (kind: PackageItemKind, name: string) => {
    const t = owner.get(itemKey(kind, name));
    if (t?.package && t.package !== pkg.name && !t.inherited) {
      error(kind, name, `It is in the package ${t.package} here.`);
      return true;
    }
    return false;
  };
  sub.pages = [];
  for (const p of b.pages || []) {
    const id = String(p?.draft?.id ?? '');
    if (taken('page', id)) continue;
    const doc = p.published === 'draft' ? p.draft : p.published || p.draft;
    const now = await pageNow(id);
    if (now && same(now, doc) && (!!p.published === !!(await getPage(id))?.published)) keep('page', id);
    else sub.pages.push(p);
  }
  const defs = await allCollections();
  sub.collections = [];
  for (const def of b.collections || []) {
    if (taken('collection', def.name)) continue;
    const old = defs.get(def.name);
    if (old && same(old, def)) {
      keep('collection', def.name);
      continue;
    }
    if (old) {
      // what would change in the table: nothing of the records may be lost
      const t = await compareCollection(def).catch((e) => ({ problems: [{ safe: false, name: def.name, kind: (e as Error).message }] }) as any);
      const changing = new Set(old.fields.filter((f) => !same(f, def.fields.find((n) => n.name === f.name))).map((f) => f.name));
      const lost = (t.problems || []).filter((x: any) => !x.safe && (changing.has(x.name) || x.name === def.name));
      if (lost.length) {
        error('collection', def.name, `${lost.map((x: any) => x.name).join(', ')}: the records here have values that the release would lose (empty them, or change the field here first).`);
        continue;
      }
    }
    sub.collections.push(def);
  }
  if (b.records) sub.records = Object.fromEntries(Object.entries(b.records).filter(([c]) => sub.collections!.some((d) => d.name === c) || defs.has(c)));
  const flows = new Map((await listFlows()).map((f) => [f.name, f.def]));
  sub.flows = [];
  for (const def of b.flows || []) {
    if (taken('flow', def.name)) continue;
    if (flows.get(def.name) && same(flows.get(def.name), def)) keep('flow', def.name);
    else sub.flows.push(def);
  }
  const code = new Map((await listCodeSteps()).map((s) => [s.type, s]));
  sub.steps = [];
  for (const s of b.steps || []) {
    if (taken('step', s.type)) continue;
    const c = code.get(s.type);
    if (c && c.code === s.code && same(c.options || [], s.options || []) && same(c.label, s.label)) keep('step', s.type);
    else sub.steps.push(s);
  }
  // a version never changes: the import keeps those that are there (another one of the same number: an error)
  sub.modules = [];
  const elsewhere = new Map<string, boolean>();
  for (const m of b.modules || []) {
    if (!elsewhere.has(m.id)) elsewhere.set(m.id, taken('module', m.id));
    if (!elsewhere.get(m.id)) sub.modules.push(m);
  }
  if (b.media?.length) sub.media = b.media;

  // what the release no longer has
  const gone = there.filter((i) => i.package === pkg.name && !i.inherited && !inRelease.has(itemKey(i.kind, i.name)));
  const removals: PackageItemRef[] = [];
  for (const g of gone) {
    if ((g.kind === 'step' || g.kind === 'module') && !o.code) {
      items.push({ kind: g.kind, name: g.name, action: 'keep', message: 'not in the release, but only the devadmin deletes code' });
      continue;
    }
    if (g.kind === 'collection') {
      const def = defs.get(g.name);
      const n = def ? (await listRecords(def, { limit: 1 }, { user: null, editor: true })).total : 0;
      if (n > 0) {
        items.push({ kind: 'collection', name: g.name, action: 'keep', message: 'not in the release, but it has records: delete it here yourself' });
        continue;
      }
    }
    items.push({ kind: g.kind, name: g.name, action: 'remove' });
    removals.push(g);
  }

  // the checks of the import (the shape of each thing), then, when nothing is wrong, the writing
  const checked = await importBundle(sub, { write: false, replace: true, user: o.user, code: o.code });
  const site = b.site ? await importBundle({ lupineCms: b.lupineCms, site: b.site }, { write: false, replace: false, user: o.user }) : null;
  const all = [...items, ...(site?.items || []), ...checked.items];
  const result: ReleaseResult = { items: all, written: false, package: pkg.name, version: pkg.version };
  if (!o.write || all.some((i) => i.action === 'error')) return result;

  if (b.site) await importBundle({ lupineCms: b.lupineCms, site: b.site }, { write: true, replace: false, user: o.user });
  const written = await importBundle(sub, { write: true, replace: true, user: o.user, code: o.code });
  const order: PackageItemKind[] = ['page', 'flow', 'step', 'module', 'collection'];
  const removed: BundleItem[] = [];
  for (const kind of order) {
    for (const r of removals.filter((x) => x.kind === kind)) {
      try {
        if (kind === 'page') await deletePage(r.name);
        else if (kind === 'flow') await deleteFlow(r.name);
        else if (kind === 'step') await deleteCodeStep(r.name);
        else if (kind === 'module') await deleteCodeModule(r.name);
        else await deleteCollection(r.name);
        await forgetItem(kind, r.name);
        removed.push({ kind, name: r.name, action: 'remove' });
      } catch (e) {
        removed.push({ kind, name: r.name, action: 'error', message: (e as Error)?.message || String(e) });
      }
    }
  }
  // the package here: its settings (from the release), what is in it, the release in its list
  const old = here.find((p) => p.name === pkg.name);
  const { items: list, releases, ...info } = pkg;
  const count = (a: string) => written.items.filter((i) => i.action === a && i.kind !== 'records' && i.kind !== 'media' && i.kind !== 'site').length;
  const entry = { version: pkg.version, at: now(), by: o.user, added: count('add'), replaced: count('replace'), removed: removed.filter((r) => r.action === 'remove').length };
  await savePackage(info as PackageInfo, o.user);
  await setReleases(pkg.name, [entry, ...(old?.releases || [])].slice(0, 30));
  await setPackageOf(list, pkg.name);
  const keptOrDone = items.filter((i) => i.action !== 'remove');
  return { items: [...keptOrDone, ...written.items, ...removed], written: true, package: pkg.name, version: pkg.version };
};

/** the releases of a package (savePackage keeps the old ones) */
const setReleases = async (name: string, releases: PackageInfo['releases']) => {
  const d = await db();
  const p = await getPackage(name);
  if (!p) return;
  await d.execute('UPDATE $__cms_package SET info = ? WHERE name = ?', [JSON.stringify({ ...p, releases }), name]);
};

// ---- where releases go (kept on this site; the keys never leave it)

// (the keys encrypted with CRYPTO_KEY: a dump of the database doesn't show them; without that key they are given again)
const targetsKept = async (): Promise<ReleaseTarget[]> => ((await getSetting<ReleaseTarget[]>(TARGETS)) || []).map((t) => ({ ...t, key: openValue<string>(t.key) || '' }));

export const listTargets = async (): Promise<ReleaseTarget[]> => (await targetsKept()).map(({ key, ...t }) => ({ ...t, hasKey: !!key }));

export const targetOf = async (name: string) => (await targetsKept()).find((t) => t.name === name);

/** a target added or changed (key empty: the one it had stays, for the same address only); remove: it goes */
export const saveTarget = async (t: ReleaseTarget, remove = false) => {
  const list = await targetsKept();
  const old = list.find((x) => x.name === t.name);
  const rest = list.filter((x) => x.name !== t.name);
  if (!remove) {
    if (!t.name || typeof t.name !== 'string' || t.name.length > 40) throw new DataError(400, 'bad_target', 'name: a text.');
    let url: URL;
    try {
      url = new URL(String(t.url));
    } catch {
      throw new DataError(400, 'bad_target', 'url: the address of the live site (https://…).');
    }
    if (!/^https?:$/.test(url.protocol)) throw new DataError(400, 'bad_target', 'url: http or https.');
    // the key of a live site goes to its address only: another address needs its key again
    if (!t.key && old?.key && old.url !== url.origin) throw new DataError(400, 'bad_target', 'key: the key of the site at the new address.');
    rest.push({ name: t.name, url: url.origin, key: t.key || old?.key || '' });
  }
  await setSetting(TARGETS, rest.map((t) => ({ ...t, key: t.key ? sealValue(t.key) : '' })));
  return listTargets();
};

// ---- a release sent to a live site (its /api/cms/release, with a key of it: a token of its Access tokens page)

/** a JSON request to another server (a name under .localhost is this computer, asked by its name) */
export const sendJson = async (url: string, payload: unknown, key: string, method = 'POST'): Promise<any> => {
  const u = new URL(url);
  const local = u.hostname === 'localhost' || u.hostname.endsWith('.localhost');
  const lib = u.protocol === 'https:' ? await import('node:https') : await import('node:http');
  const data = method === 'GET' ? '' : JSON.stringify(payload);
  return new Promise((resolve, reject) => {
    const req = lib.request(
      {
        protocol: u.protocol,
        hostname: local ? '127.0.0.1' : u.hostname,
        port: u.port,
        path: u.pathname + u.search,
        method,
        headers: { host: u.host, 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), authorization: `Bearer ${key}`, 'user-agent': 'lupine-cms-release' },
        ...(local ? { servername: u.hostname } : {}),
        timeout: 120000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          try {
            resolve(JSON.parse(text));
          } catch {
            reject(new DataError(502, 'bad_answer', `${u.origin} answered ${res.statusCode}: ${text.slice(0, 200)}`));
          }
        });
      },
    );
    req.on('timeout', () => req.destroy(new Error('No answer in 2 minutes.')));
    req.on('error', (e) => reject(new DataError(502, 'no_answer', `${u.origin}: ${e.message}`)));
    if (data) req.write(data);
    req.end();
  });
};

/** the media a release needs that the live site lacks: sent one by one (a request takes a few MB at most) */
const sendMedia = async (base: string, names: string[], key: string) => {
  for (const name of names) {
    const data = await readMedia(name);
    if (!data) continue;
    const r = await sendJson(`${base}/api/cms/release/media`, { name, data: data.toString('base64') }, key);
    if (r?.status !== 'ok') throw new DataError(502, r?.code || 'media', `${name}: ${r?.message || 'not taken'}`);
  }
};

/**
 * A package released to a target: compared first (write false: only that, the answer of the live site); written
 * when nothing is wrong (the media it lacks first, then the rest).
 */
export const releaseTo = async (name: string, target: string, write: boolean): Promise<ReleaseResult> => {
  const t = await targetOf(target);
  if (!t) throw new DataError(404, 'no_target', `No target ${target}.`);
  if (!t.key) throw new DataError(400, 'no_key', `${target} has no key (a token of the Access tokens page of the live site).`);
  const bundle = await exportPackage(name, { data: false });
  const ask = async (b: PackageBundle, w: boolean) => {
    const r = await sendJson(`${t.url}/api/cms/release`, { bundle: b, write: w }, t.key!);
    if (r?.status !== 'ok') throw new DataError(r?.code === 'bad_key' ? 403 : 502, r?.code || 'release', `${t.url}: ${r?.message || 'refused'}`);
    return r.result as ReleaseResult;
  };
  const check = await ask(bundle, false);
  if (!write || check.items.some((i) => i.action === 'error')) return check;
  await sendMedia(t.url, check.items.filter((i) => i.kind === 'media' && i.action === 'add').map((i) => i.name), t.key);
  const { media, ...rest } = bundle;
  return ask(rest as PackageBundle, true);
};

/** what a target has: its packages and their versions */
export const packagesAt = async (target: string) => {
  const t = await targetOf(target);
  if (!t) throw new DataError(404, 'no_target', `No target ${target}.`);
  const r = await sendJson(`${t.url}/api/cms/release/packages`, null, t.key || '', 'GET');
  if (r?.status !== 'ok') throw new DataError(r?.code === 'bad_key' ? 403 : 502, r?.code || 'release', `${t.url}: ${r?.message || 'refused'}`);
  return r.packages as PackageInfo[];
};
