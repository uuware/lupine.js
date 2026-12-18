// A module of the site in one go (a blog, news, docs …; the designer's "Make pages" and "+ Module", and agents): the
// collection (a new one of the usual fields, or one that is there), the visitors' pages (list, record …), the admin's
// pages (every record, a column to add one, a page to change one, in the admin's menu) and their flows (save,
// publish, delete). What is there already is kept; each part says what happened to it.

import type { CollectionDef } from '../shared/collections';
import type { I18nText } from '../shared/model';
import { CrudPage, crudFlows, crudPages, moduleCollection } from '../templates/crud';
import { DataError, getCollection, saveCollection } from './collections';
import { FlowError, getFlow, saveFlow } from './flows';
import { newPage, PageError, publishDoc } from './page-ops';

export interface ModuleInput {
  /** the collection: a-z 0-9 _ */
  collection: string;
  /** make it (the fields of a module: title, status, date, picture, summary, text) when it isn't there */
  create?: boolean;
  /** its name (a new collection; the admin's menu) */
  label?: I18nText | string;
  /** the address of the visitors' list ('/blog'), and the start of the page ids ('blog') */
  base: string;
  id: string;
  /** which pages (default: list, detail, manage) */
  pages?: CrudPage[];
  /** the address of the admin's list (default /manage<base>) */
  manageBase?: string;
  /** the admin's menu: its text (default: the label) and icon */
  menu?: I18nText | string;
  icon?: string;
  /** the pages published at once (the admin's menu shows published pages) */
  publish?: boolean;
}

export interface ModulePart {
  kind: 'collection' | 'page' | 'flow';
  name: string;
  ok: boolean;
  path?: string;
  message?: string;
}

const messageOf = (e: unknown) => (e instanceof PageError || e instanceof DataError || e instanceof FlowError ? e.message : (e as Error)?.message || String(e));

export const makeModule = async (m: ModuleInput, user: string): Promise<{ parts: ModulePart[]; collection?: CollectionDef }> => {
  const parts: ModulePart[] = [];
  const name = String(m.collection || '');
  let def = await getCollection(name);
  if (!def) {
    if (!m.create) throw new DataError(404, 'no_collection', `No collection ${name}.`);
    const fresh = moduleCollection(name, m.label || name);
    try {
      await saveCollection(fresh, 0, user);
      def = await getCollection(name);
      parts.push({ kind: 'collection', name, ok: true });
    } catch (e) {
      parts.push({ kind: 'collection', name, ok: false, message: messageOf(e) });
      return { parts };
    }
  }
  if (!def) return { parts };
  const which: CrudPage[] = m.pages?.length ? m.pages : ['list', 'detail', 'manage'];
  const docs = crudPages(def, { base: m.base, id: m.id, pages: which, manageBase: m.manageBase, menu: m.menu || m.label, icon: m.icon });
  // the flows first: the admin's forms send to them
  if (which.includes('manage')) {
    for (const f of crudFlows(def, m.id)) {
      if (await getFlow(f.name)) {
        parts.push({ kind: 'flow', name: f.name, ok: false, message: 'There is a flow with this name (kept).' });
        continue;
      }
      try {
        await saveFlow(f, 0, user);
        parts.push({ kind: 'flow', name: f.name, ok: true });
      } catch (e) {
        parts.push({ kind: 'flow', name: f.name, ok: false, message: messageOf(e) });
      }
    }
  }
  for (const doc of docs) {
    try {
      await newPage({ id: doc.id, kind: 'page', path: doc.path, doc }, user);
      if (m.publish) await publishDoc(doc.id, undefined, user, 'made with the collection');
      parts.push({ kind: 'page', name: doc.id, path: doc.path, ok: true });
    } catch (e) {
      parts.push({ kind: 'page', name: doc.id, path: doc.path, ok: false, message: messageOf(e) });
    }
  }
  return { parts, collection: def };
};
