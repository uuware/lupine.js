// The code modules of the site (shared/code-modules.ts), kept with each version: a version never changes, what is saved
// is the next one. Only devadmin writes them (the routes and the imports see to it); pages name a module and a version.

import type { CmsNode, PageDoc } from '../shared/model';
import { CodeModuleDef, codeModuleProblem, CodeModuleShown, CodeModuleVersion, moduleKey, moduleValue, refOf } from '../shared/code-modules';
import { isDynamic, isObject } from '../shared/model';
import { walk } from '../shared/tree';
import type { Problem } from '../shared/validate';
import { changed, db, now } from './db';
import { getSetting, setSetting } from './store';

export class CodeModuleError extends Error {
  constructor(public status: number, public code: string, message: string, public extra: { [key: string]: unknown } = {}) {
    super(message);
  }
}

interface Row {
  id: string;
  version: number;
  def: string;
  state: string;
  created_at: string;
  created_by: string;
}
const VERSION = 'code-modules-version';
const cache: { db: unknown; version: number; all: Map<string, CodeModuleVersion[]> } = { db: null, version: -1, all: new Map() };
const bump = async () => setSetting(VERSION, ((await getSetting<number>(VERSION)) ?? 0) + 1);

/** every module with its versions, the newest first (kept until something changes) */
const allModules = async () => {
  const v = (await getSetting<number>(VERSION)) ?? 0;
  const d = await db();
  if (cache.db === d && cache.version === v) return cache.all;
  const all = new Map<string, CodeModuleVersion[]>();
  for (const r of await d.select<Row>('SELECT id, version, def, state, created_at, created_by FROM $__cms_code_module ORDER BY id, version DESC')) {
    try {
      const m: CodeModuleVersion = { ...(JSON.parse(r.def) as CodeModuleDef), id: r.id, version: Number(r.version), created_at: r.created_at, created_by: r.created_by };
      if (r.state === 'off') m.off = true;
      else if (/^\d+$/.test(r.state)) m.replacedBy = Number(r.state);
      all.set(r.id, [...(all.get(r.id) || []), m]);
    } catch {
      // broken: left out
    }
  }
  Object.assign(cache, { db: d, version: v, all });
  return all;
};

/** the modules, the newest version of each */
export const listCodeModules = async (): Promise<CodeModuleVersion[]> => [...(await allModules()).values()].map((l) => l[0]);
/** every version of every module */
export const allCodeModules = async (): Promise<CodeModuleVersion[]> => [...(await allModules()).values()].flat();
/** the versions of a module, the newest first */
export const codeModuleVersions = async (id: string): Promise<CodeModuleVersion[]> => (await allModules()).get(id) || [];
export const getCodeModule = async (id: string, version: number) => (await codeModuleVersions(id)).find((m) => m.version === version);

/** what is shown for a version: itself, or the one that stands in for it; nothing: switched off, or not there */
const shownFor = (versions: CodeModuleVersion[], version: number): CodeModuleVersion | undefined => {
  let m = versions.find((x) => x.version === version);
  for (let i = 0; m?.replacedBy && i < 50; i++) {
    const next: number = m.replacedBy;
    m = versions.find((x) => x.version === next);
  }
  return m && !m.off && !m.replacedBy ? m : undefined;
};

/** a version written: the next of its module. base: the newest version when it was opened (another one since: a conflict) */
export const saveCodeModule = async (def: CodeModuleDef, user: string, base?: number): Promise<CodeModuleVersion> => {
  const problem = codeModuleProblem(def);
  if (problem) throw new CodeModuleError(400, 'bad_module', problem);
  const newest = (await codeModuleVersions(def.id))[0];
  if (base !== undefined && (newest?.version ?? 0) !== base) {
    if (base === 0) throw new CodeModuleError(409, 'id_taken', `There is a module ${def.id}.`);
    throw new CodeModuleError(409, 'conflict', 'Someone else saved this module after you opened it.', { base: newest?.version ?? 0, at: newest?.created_at, by: newest?.created_by });
  }
  const version = (newest?.version ?? 0) + 1;
  await insert({ ...cleanDef(def), version }, user);
  return (await getCodeModule(def.id, version))!;
};
const cleanDef = (m: CodeModuleDef): CodeModuleDef => ({
  id: m.id,
  ...(m.label ? { label: m.label } : {}),
  ...(m.hint ? { hint: m.hint } : {}),
  ...(m.fields?.length ? { fields: m.fields } : {}),
  html: m.html,
  ...(m.minHeight ? { minHeight: m.minHeight } : {}),
});
const insert = async (m: CodeModuleVersion, user: string) => {
  const d = await db();
  const { version, replacedBy, off, created_at, created_by, ...def } = m;
  await d.insertObject('$__cms_code_module', { id: m.id, version, def: JSON.stringify(cleanDef(def)), state: off ? 'off' : replacedBy ? String(replacedBy) : '', created_at: now(), created_by: user });
  await bump();
};

/** a version that went wrong: another one stands in for it (replacedBy), nothing is shown (off), or it is shown again ({}) */
export const setCodeModuleState = async (id: string, version: number, state: { replacedBy?: number; off?: boolean }) => {
  const versions = await codeModuleVersions(id);
  if (!versions.some((m) => m.version === version)) throw new CodeModuleError(404, 'no_module', `${id} has no version ${version}.`);
  const by = state.replacedBy;
  if (by !== undefined && !state.off) {
    const next = versions.map((m) => (m.version === version ? { ...m, off: undefined, replacedBy: by } : m));
    if (by === version || !next.some((m) => m.version === by) || !shownFor(next, version)) throw new CodeModuleError(400, 'bad_state', `Version ${by} can not stand in for ${version}.`);
  }
  const d = await db();
  const r = await d.execute('UPDATE $__cms_code_module SET state = ? WHERE id = ? AND version = ?', [state.off ? 'off' : by !== undefined ? String(by) : '', id, version]);
  if (changed(r)) await bump();
  return codeModuleVersions(id);
};

export const deleteCodeModule = async (id: string): Promise<boolean> => {
  const d = await db();
  const r = await d.execute('DELETE FROM $__cms_code_module WHERE id = ?', [id]);
  await bump();
  return changed(r) > 0;
};

/** a version of a file (an import, a release), under its own number: pages name it */
export const importCodeModule = async (m: CodeModuleVersion, o: { write: boolean; user: string; replace?: boolean }): Promise<'add' | 'keep' | 'replace'> => {
  const problem = codeModuleProblem(m) || (Number.isInteger(m.version) && m.version > 0 ? '' : 'No version.');
  if (problem) throw new CodeModuleError(400, 'bad_module', problem);
  const there = await getCodeModule(m.id, m.version);
  if (!there) {
    if (o.write) await insert(m, o.user);
    return 'add';
  }
  if (JSON.stringify(cleanDef(there)) !== JSON.stringify(cleanDef(m))) throw new CodeModuleError(409, 'version_taken', `Version ${m.version} of ${m.id} is another one here: save the module again where it comes from (its version goes up).`);
  if (!o.replace || (there.off === m.off && there.replacedBy === m.replacedBy)) return 'keep';
  if (o.write) await setCodeModuleState(m.id, m.version, { off: m.off, replacedBy: m.replacedBy });
  return 'replace';
};

// ---- the modules of pages

const refsOfNode = (n: CmsNode) => (n.type === 'CodeModule' ? refOf(n.props?.module) : undefined);
/** the modules (and versions) that a document shows */
export const codeModulesIn = (doc: Pick<PageDoc, 'root'>) => {
  const out = new Map<string, { id: string; v: number }>();
  walk(doc.root, (n) => {
    const r = refsOfNode(n);
    if (r) out.set(moduleKey(r), { id: r.id, v: r.v });
  });
  return [...out.values()];
};
/** for a file: the versions that these docs show (and those that stand in for them), and the newest of these modules */
export const exportCodeModules = async (docs: (PageDoc | undefined)[], ids: string[]): Promise<CodeModuleVersion[]> => {
  const out = new Map<string, CodeModuleVersion>();
  const add = async (id: string, v: number) => {
    const m = await getCodeModule(id, v);
    if (!m || out.has(moduleKey({ id, v }))) return;
    const { created_at, created_by, ...rest } = m;
    out.set(moduleKey({ id, v }), rest);
    if (m.replacedBy) await add(id, m.replacedBy);
  };
  const named = docs.flatMap((d) => (d ? codeModulesIn(d) : []));
  for (const r of named) await add(r.id, r.v);
  for (const id of new Set([...ids, ...named.map((r) => r.id)])) await add(id, (await codeModuleVersions(id))[0]?.version ?? 0);
  // (a version that another stands in for comes after it)
  return [...out.values()].sort((a, b) => a.id.localeCompare(b.id) || b.version - a.version);
};

/** what the web page gets: the modules its docs name, as they are shown now */
export const codeModulesOf = async (docs: (PageDoc | undefined)[]): Promise<{ [key: string]: CodeModuleShown } | undefined> => {
  let out: { [key: string]: CodeModuleShown } | undefined;
  for (const d of docs)
    for (const r of d ? codeModulesIn(d) : []) {
      const m = shownFor(await codeModuleVersions(r.id), r.v);
      if (m) (out ||= {})[moduleKey(r)] = { html: m.html, ...(m.fields ? { fields: m.fields } : {}), ...(m.minHeight ? { minHeight: m.minHeight } : {}) };
    }
  return out;
};

/** the pages that show modules: their drafts and what is published */
export const codeModuleUse = async (): Promise<{ id: string; v: number; page: string; published: boolean }[]> => {
  const out: { id: string; v: number; page: string; published: boolean }[] = [];
  const d = await db();
  for (const r of await d.select<{ id: string; draft: string; published: string | null }>("SELECT id, draft, published FROM $__cms_page WHERE draft LIKE '%CodeModule%' OR published LIKE '%CodeModule%'")) {
    for (const [doc, published] of [[r.published, true], [r.draft, false]] as const) {
      try {
        for (const m of doc ? codeModulesIn(JSON.parse(doc) as PageDoc) : []) if (!out.some((x) => x.page === r.id && x.id === m.id && x.v === m.v)) out.push({ ...m, page: r.id, published });
      } catch {
        // broken: not counted
      }
    }
  }
  return out;
};

/** what is wrong with the modules of a document: one that isn't there; a value that its parameter doesn't take (a warning) */
export const codeModuleProblems = async (doc: PageDoc): Promise<Problem[]> => {
  const out: Problem[] = [];
  const nodes: CmsNode[] = [];
  walk(doc.root, (n) => void (n.type === 'CodeModule' && nodes.push(n)));
  for (const n of nodes) {
    const given = n.props?.module;
    if (given === undefined || given === '' || given === null) continue;
    const r = refOf(given);
    const m = r && (await getCodeModule(r.id, r.v));
    if (!r || !m) {
      out.push({ level: 'error', code: 'no_module', message: r ? `There is no code module ${r.id} of version ${r.v}.` : 'A code module: { id, v, values }.', node: n.id, field: 'module' });
      continue;
    }
    const values = isObject(r.values) ? r.values : {};
    for (const f of m.fields || []) {
      const v = values[f.name];
      // worked out when the page is shown: checked then
      if (isObject(v) || (typeof v === 'string' && v.includes('{{')) || isDynamic(v)) continue;
      const x = moduleValue(f, v === undefined || v === '' ? f.default : v);
      if ('error' in x) out.push({ level: 'warning', code: 'bad_module_value', message: `${r.id}: ${f.name} ${x.error}.`, node: n.id, field: 'module' });
    }
  }
  return out;
};
