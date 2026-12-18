// Save and Apply of a collection's definition (the data screen of the designer): Save keeps what was asked (a draft)
// and never touches the table; what doesn't change the table (labels, hints, required, defaults, the title field, the
// order, the rules) takes effect at once. Fields that come, go, are renamed or change their type, length, range,
// choices or unique wait for Apply: the table follows then (when that loses data: only with force, the table backed up
// first). The definition that the site and the API use (cms_collection) is the applied one, so it matches the table.

import { checkCollection, COLLECTION_NAME, CollectionDef, CollectionField } from '../shared/collections';
import { allCollections, DataError, draftKey, saveCollection, table } from './collections';
import { db } from './db';
import { deleteSetting, getSetting, setSetting } from './store';
import { checkTable, fixTable, rebuildPlan, rebuildTable, repeats } from './tables';
import type { PendingChange } from '../shared/tables';

export interface CollectionDraft {
  def: CollectionDef;
  /** { new name: name in the table } */
  renames: { [to: string]: string };
  at: string;
  by: string;
}

export type { PendingChange };

/** what of a field the table holds: a change of it waits for Apply */
const structure = (f: CollectionField) => JSON.stringify([f.type, !!f.unique, f.max ?? null, f.min ?? null, f.type === 'select' ? (f.options || []).map((o) => o.value) : null]);

export const getDraft = (name: string) => getSetting<CollectionDraft>(draftKey(name));

/** renames that may be done: each from a field of the applied definition, to a field of the draft that is new */
const checkRenames = (applied: CollectionDef, def: CollectionDef, renames: { [to: string]: string } = {}) => {
  const out: { [to: string]: string } = {};
  for (const [to, from] of Object.entries(renames || {})) {
    if (to === from) continue;
    if (!applied.fields.some((f) => f.name === from) || !def.fields.some((f) => f.name === to) || applied.fields.some((f) => f.name === to))
      throw new DataError(400, 'bad_rename', `${from} can't be renamed to ${to}.`);
    if (Object.values(out).includes(from)) throw new DataError(400, 'bad_rename', `${from} is renamed twice.`);
    out[to] = from;
  }
  return out;
};

/** the changes of the draft that wait for Apply */
export const pendingOf = (applied: CollectionDef, def: CollectionDef, renames: { [to: string]: string }): PendingChange[] => {
  const out: PendingChange[] = [];
  const taken = new Set<string>();
  for (const f of def.fields) {
    const from = renames[f.name] ?? f.name;
    const was = applied.fields.find((x) => x.name === from);
    if (!was) {
      out.push({ kind: 'add', name: f.name });
      continue;
    }
    taken.add(from);
    if (from !== f.name) out.push({ kind: 'rename', name: f.name, from });
    if (structure(was) !== structure(f)) out.push({ kind: 'change', name: f.name });
  }
  for (const f of applied.fields) if (!taken.has(f.name)) out.push({ kind: 'drop', name: f.name });
  return out;
};

/** the definition that takes effect now: the applied fields (in the draft's order, those that go at the end), each with
 * what the draft has of it that doesn't change the table */
export const liveOf = (applied: CollectionDef, def: CollectionDef, renames: { [to: string]: string }, others: string[]): CollectionDef => {
  const fields: CollectionField[] = [];
  const taken = new Set<string>();
  for (const f of def.fields) {
    const from = renames[f.name] ?? f.name;
    const was = applied.fields.find((x) => x.name === from);
    if (!was) continue;
    taken.add(from);
    if (structure(was) === structure(f)) fields.push({ ...f, name: was.name });
    // its type is the applied one: of the draft only what any type has
    else fields.push({ ...was, label: f.label, hint: f.hint, required: f.required, secret: f.secret });
  }
  for (const f of applied.fields) if (!taken.has(f.name)) fields.push(f);
  const live: CollectionDef = { ...def, fields };
  // the title field, the order and the rules may name fields that are not there yet: those stay as they were
  const codes = () => new Set(checkCollection(live, others).map((p) => p.code));
  if (codes().has('bad_title_field')) live.titleField = applied.titleField;
  if (codes().has('bad_sort')) live.sort = applied.sort;
  if (codes().has('bad_access')) live.access = applied.access;
  return live;
};

/**
 * Save: a new collection is made (its table too); for one there is, the draft is kept and what doesn't change the
 * table takes effect. The new revision and the changes that wait for Apply.
 */
export const saveCollectionDraft = async (def: CollectionDef, rev: number, user: string, renames: { [to: string]: string } = {}) => {
  const defs = await allCollections();
  const applied = defs.get(def?.name);
  if (!applied) return { rev: await saveCollection(def, rev, user), pending: [] as PendingChange[] };
  const problems = checkCollection(def, [...defs.keys()]);
  if (problems.length) throw new DataError(400, problems[0].code, problems[0].message);
  const clean: CollectionDef = JSON.parse(JSON.stringify(def));
  const ok = checkRenames(applied, clean, renames);
  const pending = pendingOf(applied, clean, ok);
  const live = liveOf(applied, clean, ok, [...defs.keys()]);
  const next = await saveCollection(live, rev, user, { keepDraft: true });
  if (pending.length) await setSetting(draftKey(def.name), { def: clean, renames: ok, at: new Date().toISOString(), by: user } as CollectionDraft);
  else await deleteSetting(draftKey(def.name));
  return { rev: next, pending };
};

/** the changes of a collection's draft (none: nothing waits) */
export const draftOf = async (name: string) => {
  const draft = await getDraft(name);
  const applied = (await allCollections()).get(name);
  if (!draft?.def || !applied) return null;
  return { ...draft, pending: pendingOf(applied, draft.def, draft.renames || {}) };
};

export const discardDraft = async (name: string) => {
  await deleteSetting(draftKey(name));
  return true;
};

/**
 * Apply: the table follows the saved definition (the draft; none: the applied one, for a table changed by hand). What
 * loses data (values in a column that goes, values that don't fit) only with force: then the table is rebuilt, the old
 * one kept as a backup (rebuild: rebuilt anyway). Values that repeat in a unique field: never (they must differ first).
 */
export const applyCollectionDraft = async (name: string, rev: number, user: string, force = false, rebuild = false) => {
  const draft = await getDraft(name);
  const applied = (await allCollections()).get(name);
  if (!applied) throw new DataError(404, 'no_collection', 'No such collection.');
  const def = draft?.def || applied;
  const renames = draft?.def ? checkRenames(applied, def, draft.renames) : {};
  if (force || rebuild) {
    // a unique field whose values repeat: refused before anything changes
    const d = await db();
    const cols = new Set(((await checkTable(applied)).columns || []).map((c) => c.name));
    for (const f of def.fields.filter((x) => x.unique)) {
      const col = renames[f.name] ?? f.name;
      if (cols.has(col) && (await repeats(d, table(name), col))) throw new DataError(409, 'not_unique', `${f.name} has values that are there more than once.`);
    }
  }
  const next = draft?.def ? await saveCollection(def, rev, user, { renames, keep: force || rebuild }) : rev;
  let check = await fixTable(def);
  let backup: string | undefined;
  if (rebuild || (force && check.problems.some((p) => !p.safe))) {
    backup = (await rebuildTable(def)).backup;
    check = await checkTable(def);
  }
  return { rev: next, check, backup };
};

/** what a rebuild by the saved definition does (the draft's renames: their values kept) */
export const planRebuild = async (name: string) => {
  const draft = await getDraft(name);
  const applied = (await allCollections()).get(name);
  if (!applied) throw new DataError(404, 'no_collection', 'No such collection.');
  return draft?.def ? rebuildPlan(draft.def, checkRenames(applied, draft.def, draft.renames)) : rebuildPlan(applied);
};

/** the table against a definition being edited (renames: { new name: name in the table }) */
export const compareCollection = async (def: CollectionDef, renames: { [to: string]: string } = {}) => {
  if (typeof def?.name !== 'string' || !COLLECTION_NAME.test(def.name) || !Array.isArray(def.fields)) throw new DataError(400, 'bad_collection', 'Not a collection.');
  const applied = (await allCollections()).get(def.name);
  const ok = applied ? checkRenames(applied, def, renames) : {};
  return checkTable(def, ok);
};
