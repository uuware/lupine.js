// What editors do with pages, the same for the designer (admin/page/...) and for agents (mcp.ts): the checks of a
// document (and of its address), a new page, a saved draft, a publish. A refusal is a PageError: its status, code and
// message, and what goes with it (the problems, the page at the address, who saved in between).

import type { BlockSchema } from '../blocks/registry';
import { CmsNode, DOC_KINDS, DocKind, isObject, newDoc, newId, PageDoc, SCHEMA_VERSION } from '../shared/model';
import { htmlOf, walk } from '../shared/tree';
import { ID_PATTERN } from '../shared/routes';
import { errorsOf, Problem, validateDoc } from '../shared/validate';
import { createPage, getPage, getSite, listPages, publishPage, saveDraft } from './store';

export class PageError extends Error {
  constructor(public status: number, public code: string, message: string, public data: { [key: string]: unknown } = {}) {
    super(message);
  }
}

/** the page of another id at the address (language copies, en:about, share the address of their page) */
const langOf = (id: string) => (id.includes(':') ? id.split(':')[0] : '');
const pathTaken = async (id: string, kind: string, path: string | undefined) => {
  if (kind !== 'page' || !path) return null;
  return (await listPages()).find((p) => p.kind === 'page' && p.path === path && p.id !== id && langOf(p.id) === langOf(id))?.id ?? null;
};

/** the problems of a document (errors and warnings); schemas: the blocks (unknown ones, slots, parents are checked too) */
export const docProblems = async (doc: PageDoc, schemas?: BlockSchema[]): Promise<Problem[]> => {
  const site = await getSite();
  return validateDoc(doc, { langs: site.langs, schemas });
};

/** refused: errors of the document, or its address is another page's */
const mustBeFine = async (doc: PageDoc, schemas?: BlockSchema[]) => {
  const problems = await docProblems(doc, schemas);
  const errors = errorsOf(problems);
  if (errors.length) throw new PageError(400, errors[0].code, errors[0].message, { problems: errors });
  const taken = await pathTaken(doc.id, doc.kind, doc.path);
  if (taken) throw new PageError(409, 'path_taken', `${doc.path} is the address of ${taken}.`, { page: taken });
  return problems;
};

/**
 * A document as another kind: a global block is what was inside (a Box around it, unless it was one block); a frame
 * keeps the page and gets a Slot (where pages go) at the end when it has none; a page gets an address.
 */
export const asKind = (d: PageDoc, kind: DocKind): PageDoc => {
  const { path, frame, adminMenu, data, access, exposed, ...rest } = d;
  const kids = (n: CmsNode) => [...(n.slots?.top || []), ...(n.slots?.default || []), ...(n.slots?.bottom || [])];
  if (kind === 'global' || kind === 'card') {
    const inside = d.root.type === 'Page' ? kids(d.root) : [d.root];
    const root: CmsNode = inside.length === 1 && d.root.type === 'Page' ? { ...inside[0], id: 'root' } : { id: 'root', type: 'Box', slots: { default: inside } };
    return { ...rest, kind, root, ...(exposed ? { exposed } : {}) };
  }
  if (kind === 'frame') {
    let root: CmsNode = d.root.type === 'Page' ? d.root : { id: 'root', type: 'Page', slots: { default: [{ ...d.root, id: newId() }] } };
    let slot = false;
    walk(root, (n) => void (n.type === 'Slot' && (slot = true)));
    if (!slot) root = { ...root, slots: { ...(root.slots || {}), default: [...(root.slots?.default || []), { id: newId(), type: 'Slot' }] } };
    return { ...rest, kind, root };
  }
  const root: CmsNode = d.root.type === 'Page' ? d.root : { id: 'root', type: 'Page', slots: { default: [{ ...d.root, id: newId() }] } };
  return { ...rest, kind, root, path: `/${d.id.replace(/^.*:/, '')}` };
};

export interface NewPage {
  id: string;
  kind?: DocKind;
  path?: string;
  title?: unknown;
  /** a copy of this page (its draft) */
  copyOf?: string;
  /** a copy of this document (the designer's Save as: with what is not saved yet) */
  copy?: PageDoc;
  /** a template (or a whole document): its root, frame, data, meta, access */
  doc?: Partial<PageDoc>;
  /** the page that copy is a copy of (Save as): its Html blocks may stay in the copy */
  from?: string;
}

/**
 * The html of Html blocks is code (scripts that run in the visitors' browsers): only devadmin adds or changes it.
 * Others use what is there: they keep, copy or remove Html blocks of a page, never write their html. Each html of
 * the new document must be one of the old one (as many times at most). A precaution: devadmin may change the code.
 */
export const mustKeepHtml = (root: CmsNode | undefined, old: CmsNode | undefined) => {
  const have = htmlOf(old);
  for (const h of htmlOf(root)) {
    const at = have.indexOf(h);
    if (at < 0) throw new PageError(403, 'html_devadmin', 'Only devadmin adds or changes the html of an Html block.');
    have.splice(at, 1);
  }
};

/** a new page (its first draft): the document as it was saved */
export const newPage = async (b: NewPage, user: string, schemas?: BlockSchema[], o: { code?: boolean } = {}): Promise<PageDoc> => {
  const id = String(b.id || '');
  const kind = (DOC_KINDS.includes(b.kind as DocKind) ? b.kind : 'page') as DocKind;
  if (!ID_PATTERN.test(id)) throw new PageError(400, 'bad_id', 'The id may have letters, digits, - _ . (and a language: en:home).');
  if (await getPage(id)) throw new PageError(409, 'id_taken', 'There is a page with this id.');
  let doc: PageDoc;
  // the Html blocks that may be in the new page (not devadmin): those of the page it is a copy of
  let source: CmsNode | undefined;
  if (b.copyOf || isObject(b.copy)) {
    const from = isObject(b.copy) ? (b.copy as PageDoc) : (await getPage(String(b.copyOf)))?.draft;
    if (!from || !isObject(from.root)) throw new PageError(404, 'no_page', 'No page to copy.');
    if (!o.code) source = isObject(b.copy) ? (b.from ? (await getPage(String(b.from)))?.draft?.root : undefined) : from.root;
    doc = { ...from, id };
    // a page saved as a frame or a global block (or the other way round); a menu stays a menu
    if (b.kind && b.kind !== from.kind) {
      if (kind === 'menu' || from.kind === 'menu') throw new PageError(400, 'bad_kind', 'A menu is copied only as a menu.');
      doc = asKind(doc, kind);
    }
    if (kind === 'page' && b.path !== undefined) doc.path = String(b.path);
  } else if (isObject(b.doc)) {
    // a template: its root (and a frame: 'none' for pages with their own header)
    const from = b.doc as Partial<PageDoc>;
    doc = {
      ...newDoc(id, kind, b.path === undefined ? undefined : String(b.path)),
      ...(isObject(from.root) ? { root: from.root } : {}),
      ...(typeof from.frame === 'string' && kind === 'page' ? { frame: from.frame } : {}),
      // pages of a collection (the CRUD generator): their data and meta
      ...(isObject(from.data) ? { data: from.data } : {}),
      ...(isObject(from.meta) ? { meta: from.meta } : {}),
      ...(isObject(from.access) ? { access: from.access } : {}),
      ...(isObject(from.adminMenu) && kind === 'page' ? { adminMenu: from.adminMenu } : {}),
      ...(isObject(from.exposed) && (kind === 'global' || kind === 'card') ? { exposed: from.exposed } : {}),
      ...(isObject(from.sample) && kind === 'card' ? { sample: from.sample } : {}),
    };
  } else doc = newDoc(id, kind, b.path === undefined ? undefined : String(b.path));
  if (b.title) doc.meta = { ...(doc.meta || {}), title: b.title as any };
  if (!o.code) mustKeepHtml(doc.root, source);
  await mustBeFine(doc, schemas);
  await createPage(doc, user);
  return doc;
};

/** a draft saved over revision rev (nobody saved it in between): its new revision, and the warnings */
export const saveDoc = async (doc: PageDoc, rev: number, user: string, schemas?: BlockSchema[], o: { code?: boolean } = {}): Promise<{ rev: number; warnings: Problem[] }> => {
  const warnings = (await mustBeFine(doc, schemas)).filter((p) => p.level === 'warning');
  // the html of Html blocks (scripts that run in the visitors' browsers) only devadmin writes or changes
  if (!o.code) mustKeepHtml(doc.root, (await getPage(doc.id))?.draft?.root);
  const next = await saveDraft({ ...doc, schemaVersion: SCHEMA_VERSION }, rev, user);
  if (next === null) {
    const now = await getPage(doc.id);
    if (!now) throw new PageError(404, 'no_page', 'No such page.');
    throw new PageError(409, 'conflict', 'Someone else saved this page. Load it again.', { rev: now.rev, by: now.updated_by, at: now.updated_at });
  }
  return { rev: next, warnings };
};

/** the draft published (when it is still revision rev, if given): the revision published */
export const publishDoc = async (id: string, rev: number | undefined, user: string, note = ''): Promise<number> => {
  const page = await getPage(id);
  if (!page) throw new PageError(404, 'no_page', 'No such page.');
  if (typeof rev === 'number' && rev !== page.rev) throw new PageError(409, 'conflict', 'The page was changed after it was saved here. Load it again.', { rev: page.rev });
  const site = await getSite();
  const errors = errorsOf(validateDoc(page.draft, { langs: site.langs }));
  if (errors.length) throw new PageError(400, errors[0].code, errors[0].message, { problems: errors });
  return (await publishPage(page.id, user, note)) ?? page.rev;
};
