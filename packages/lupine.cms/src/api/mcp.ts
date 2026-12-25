// MCP (the Model Context Protocol) for AI agents, in the API of the app: POST /api/cms/mcp, JSON-RPC 2.0 over
// "Streamable HTTP" (each answer is JSON; there is no stream of the server's own messages). No other server to start.
//
// The key is that of lupine.api's clients (deploy, release): the header Authorization: Bearer <key>, the key a token of
// the admin's Access tokens, or <DEV_ADMIN_USER>:<password>. Wrong keys lock the address out for a while, as wrong
// sign-ins do. Never in the address (?key=): addresses end up in logs.
//
//   claude mcp add --transport http cms http://localhost:11080/api/cms/mcp --header "Authorization: Bearer <key>"
//
// Agents do what an editor does in the designer: pages (drafts; visitors see them after publish_page), collections and
// their records, flows (and test runs), the site in one file. What they change is by "mcp" (revisions, versions).

import { createHash } from 'crypto';
import { ServerResponse } from 'http';
import { checkAccessToken, loginGuard, ServerRequest } from 'lupine.api';
import { codeModuleVersions, listCodeModules, saveCodeModule } from './code-modules';
import type { CodeModuleDef } from '../shared/code-modules';
import type { BlockSchema, FieldDef } from '../blocks/registry';
import { BUNDLE_PARTS, BundlePart, CmsBundle } from '../shared/bundle';
import type { CollectionDef } from '../shared/collections';
import type { FlowDef, RunMode } from '../shared/flows';
import { TRIGGERS } from '../shared/flows';
import { isObject, langText, PageDoc, SCHEMA_VERSION } from '../shared/model';
import { exportBundle, importBundle } from './bundle';
import {
  createRecord, DataError, deleteCollection, deleteRecord, getCollection, getRecord, listCollections, listRecords, saveCollection, updateRecord, Who,
} from './collections';
import { actionInfos, actionsReady, deleteFlow, envNames, FlowError, flowVersion, flowVersions, getFlow, getRun, listFlows, listRuns, problemsOf, runFlow, saveFlow, warningsOf } from './flows';
import { MCP_GUIDE } from './mcp-guide';
import { docProblems, PageError, publishDoc, saveDoc, newPage } from './page-ops';
import { CmsUser, resolveRoute } from './route';
import { deletePage, getPage, getRevision, getSetting, getSite, listPages, listRevisions, setSetting, unpublishPage } from './store';
import { claimNew, forgetItem } from './packages';

/** the protocol versions this server speaks (the newest first) */
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const SERVER = { name: 'lupine-cms', version: '1.0.0' };
/** who changes things through MCP (revisions, versions of flows, created_by of records) */
const MCP_USER: CmsUser = { id: 'mcp', name: 'mcp', roles: ['devadmin', 'admin'] };

// ---- the blocks: they are code of the app's web side (the server doesn't load them); the designer reports them

export interface BlockCatalog {
  schemas: BlockSchema[];
  functions: { name: string; label?: unknown; args?: FieldDef[] }[];
  at: string;
}
/** the blocks and functions the designer was given by its canvas (kept when they changed); icons left out */
export const saveBlockCatalog = async (schemas: BlockSchema[], functions: BlockCatalog['functions']) => {
  const plain = schemas.filter((s) => isObject(s) && typeof s.type === 'string').map(({ icon, ...s }) => s as BlockSchema);
  const was = await getSetting<BlockCatalog>('blocks');
  if (was && JSON.stringify(was.schemas) === JSON.stringify(plain) && JSON.stringify(was.functions) === JSON.stringify(functions)) return false;
  await setSetting('blocks', { schemas: plain, functions: Array.isArray(functions) ? functions : [], at: new Date().toISOString() });
  return true;
};
const blockCatalog = () => getSetting<BlockCatalog>('blocks');

// ---- tools

type Args = { [key: string]: any };
interface Ctx {
  req: ServerRequest;
  who: Who;
}
interface Tool {
  name: string;
  description: string;
  inputSchema: { type: 'object'; properties: { [k: string]: unknown }; required?: string[] };
  /** reads only (true), or may lose something (destructive) */
  read?: boolean;
  destructive?: boolean;
  run: (a: Args, ctx: Ctx) => Promise<unknown>;
}

/** a mistake in the arguments: the agent is told, and may try again */
class ArgError extends Error {}
const need = (a: Args, name: string) => {
  const v = a[name];
  if (v === undefined || v === null || v === '') throw new ArgError(`${name} is needed.`);
  return v;
};
const text = (a: Args, name: string) => String(need(a, name));
const object = <T>(a: Args, name: string): T => {
  const v = need(a, name);
  if (!isObject(v)) throw new ArgError(`${name} is an object.`);
  return v as T;
};
const strings = (v: unknown) => (Array.isArray(v) ? v.map(String) : typeof v === 'string' && v ? v.split(',').map((x) => x.trim()).filter(Boolean) : undefined);
const collectionOf = async (a: Args) => {
  const def = await getCollection(text(a, 'collection'));
  if (!def) throw new DataError(404, 'no_collection', `No collection ${a.collection} (list_collections).`);
  return def;
};
const label = (v: unknown) => (typeof v === 'string' ? v : isObject(v) ? langText(v as { [lang: string]: string }, 'en') ?? Object.values(v)[0] : undefined);

const S = {
  str: (description: string) => ({ type: 'string', description }),
  num: (description: string) => ({ type: 'number', description }),
  bool: (description: string) => ({ type: 'boolean', description }),
  obj: (description: string) => ({ type: 'object', description }),
  strs: (description: string) => ({ type: 'array', items: { type: 'string' }, description }),
};
const schema = (properties: Tool['inputSchema']['properties'], required: string[] = []): Tool['inputSchema'] =>
  ({ type: 'object', properties, ...(required.length ? { required } : {}) });

const TOOLS: Tool[] = [
  {
    name: 'guide', read: true,
    description: 'How pages, data sources, collections and flows are written, and how to work with these tools. Read it first.',
    inputSchema: schema({}),
    run: async () => MCP_GUIDE,
  },
  {
    name: 'site', read: true,
    description: 'The settings of the site (languages, texts, colors, the default frame) and how many pages, collections and flows it has.',
    inputSchema: schema({}),
    run: async () => {
      const pages = await listPages();
      const kinds: { [k: string]: number } = {};
      for (const p of pages) kinds[p.kind] = (kinds[p.kind] || 0) + 1;
      const blocks = await blockCatalog();
      return { site: await getSite(), pages: kinds, collections: (await listCollections()).length, flows: (await listFlows()).length, blocksReported: blocks?.at ?? null };
    },
  },
  {
    name: 'blocks', read: true,
    description: 'The block types of pages: their fields (props), slots, events and where they may go; and the functions of the app (data source "call", action "call"). Without type: a short list; with type: that block in full.',
    inputSchema: schema({ type: S.str('a block type, e.g. "List"') }),
    run: async (a) => {
      const c = await blockCatalog();
      if (!c) return { note: 'No list of blocks yet: it is sent when an editor opens the designer (Site › Pages › Design) once. The pages of the site show the blocks in use (get_page).' };
      if (a.type) {
        const s = c.schemas.find((x) => x.type === a.type);
        if (!s) throw new ArgError(`No block ${a.type}. Blocks: ${c.schemas.map((x) => x.type).join(', ')}.`);
        return s;
      }
      const field = (f: FieldDef) => `${f.name}:${f.type}${f.options ? `(${f.options.map((o) => o.value).join('|')})` : ''}`;
      return {
        blocks: c.schemas.map((s) => ({
          type: s.type, label: label(s.label), category: s.category, fields: s.fields.map(field), slots: s.slots.map((x) => x.name),
          ...(s.events.length ? { events: s.events } : {}), ...(s.parents ? { parents: s.parents } : {}), ...(s.hidden ? { hidden: true } : {}), ...(s.app ? { app: true } : {}),
        })),
        functions: c.functions.map((f) => ({ name: f.name, label: label(f.label), args: (f.args || []).map(field) })),
        reported: c.at,
      };
    },
  },
  {
    name: 'code_modules', read: true,
    description: 'The code modules (html with scripts for the web site: ads, widgets), their parameters and versions; a page shows one with the block CodeModule. With id: its html too.',
    inputSchema: schema({ id: S.str('a module') }),
    run: async (a) => {
      if (a.id) return (await codeModuleVersions(String(a.id)))[0] ?? { note: 'No such module.' };
      return { modules: (await listCodeModules()).map(({ html, ...m }) => m) };
    },
  },
  {
    name: 'save_code_module',
    description: 'A new version of a code module (or a new one): { id, label, hint, fields: [{ name, type, label, required, default, pattern, options, min, max }], html, minHeight }. Pages keep the version they name. The guide says how values get into the html.',
    inputSchema: schema({ module: S.obj('the module') }, ['module']),
    run: async (a) => {
      const m = await saveCodeModule(a.module as CodeModuleDef, MCP_USER.name!);
      return { id: m.id, version: m.version };
    },
  },
  // ---- pages
  {
    name: 'list_pages', read: true,
    description: 'The pages, frames and global blocks: id, kind, path, title, rev (of the draft), whether published and changed since.',
    inputSchema: schema({
      kind: S.str('page, frame or global'), q: S.str('a part of the id, path or title'),
      offset: S.num('from (default 0)'), limit: S.num('how many (default 200)'),
    }),
    run: async (a) => {
      const q = String(a.q || '').toLowerCase();
      const all = (await listPages()).filter((p) => (!a.kind || p.kind === a.kind) && (!q || `${p.id} ${p.path} ${p.title}`.toLowerCase().includes(q)));
      const offset = Number(a.offset) || 0;
      const items = all.slice(offset, offset + (Number(a.limit) || 200)).map((p) => ({
        id: p.id, kind: p.kind, path: p.path || undefined, title: p.title || undefined, rev: p.rev,
        published: !!p.pub_rev, changed: !!p.pub_rev && p.pub_rev !== p.rev, updated_at: p.updated_at, updated_by: p.updated_by,
      }));
      return { total: all.length, items };
    },
  },
  {
    name: 'get_page', read: true,
    description: 'A page (or frame, global block) as a document: the draft (default), the published one, or a revision (a number). rev is what save_page needs.',
    inputSchema: schema({ id: S.str('the page id'), version: { description: '"draft" (default), "published", or a revision number' } }, ['id']),
    run: async (a) => {
      const page = await getPage(text(a, 'id'));
      if (!page) throw new PageError(404, 'no_page', `No page ${a.id} (list_pages).`);
      const info = { id: page.id, rev: page.rev, published: !!page.published, changed: !!page.published && page.rev !== page.pub_rev, published_at: page.published_at || undefined };
      if (a.version === 'published') {
        if (!page.published) throw new PageError(404, 'not_published', 'It is not published.');
        return { ...info, doc: page.published };
      }
      if (a.version !== undefined && a.version !== 'draft') {
        const doc = await getRevision(page.id, Number(a.version));
        if (!doc) throw new PageError(404, 'no_revision', 'No such revision (page_revisions).');
        return { ...info, revision: Number(a.version), doc };
      }
      return { ...info, doc: page.draft };
    },
  },
  {
    name: 'check_page', read: true,
    description: 'The problems of a page document (errors stop a save; warnings don\'t), with the blocks known to the designer. Nothing is saved.',
    inputSchema: schema({ doc: S.obj('a page document (PageDoc)') }, ['doc']),
    run: async (a) => {
      const doc = withVersion(object<PageDoc>(a, 'doc'));
      const problems = await docProblems(doc, (await blockCatalog())?.schemas);
      return { ok: !problems.some((p) => p.level === 'error'), problems };
    },
  },
  {
    name: 'save_page',
    description: 'Saves a page document as the draft: a new page (no rev, or 0) or over the revision it was read at (rev). Visitors see it after publish_page. Answers the new rev and the warnings.',
    inputSchema: schema({ doc: S.obj('the whole document (PageDoc), its id included'), rev: S.num('the rev it was read at (get_page); 0 or none: a new page') }, ['doc']),
    run: async (a) => {
      const doc = withVersion(object<PageDoc>(a, 'doc'));
      const schemas = (await blockCatalog())?.schemas;
      const rev = Number(a.rev) || 0;
      if (!rev) {
        if (await getPage(String(doc.id))) throw new PageError(409, 'id_taken', `There is a page ${doc.id}: read it (get_page) and save with its rev.`);
        const saved = await newPage({ id: doc.id, kind: doc.kind, path: doc.path, doc }, MCP_USER.name!, schemas);
        await claimNew('page', saved.id);
        // newPage takes what a template has; the rest of the document (exposed, its own fields) is the first save
        const page = await getPage(saved.id);
        const r = await saveDoc({ ...doc, id: saved.id }, page!.rev, MCP_USER.name!, schemas);
        return { id: saved.id, rev: r.rev, created: true, warnings: r.warnings };
      }
      const r = await saveDoc(doc, rev, MCP_USER.name!, schemas);
      return { id: doc.id, rev: r.rev, warnings: r.warnings };
    },
  },
  {
    name: 'publish_page',
    description: 'Publishes the draft of a page: visitors see it now. rev: only if the draft is still that revision.',
    inputSchema: schema({ id: S.str('the page id'), rev: S.num('the rev you saved'), note: S.str('a note in the revisions') }, ['id']),
    run: async (a) => ({ rev: await publishDoc(text(a, 'id'), typeof a.rev === 'number' ? a.rev : undefined, MCP_USER.name!, String(a.note || 'mcp')) }),
  },
  {
    name: 'unpublish_page', destructive: true,
    description: 'Takes a page offline (its draft stays).',
    inputSchema: schema({ id: S.str('the page id') }, ['id']),
    run: async (a) => ({ done: await unpublishPage(text(a, 'id')) }),
  },
  {
    name: 'delete_page', destructive: true,
    description: 'Deletes a page with its revisions. It can\'t be brought back.',
    inputSchema: schema({ id: S.str('the page id') }, ['id']),
    run: async (a) => ({ done: (await deletePage(text(a, 'id'))) && (await forgetItem('page', text(a, 'id')), true) }),
  },
  {
    name: 'page_revisions', read: true,
    description: 'The revisions of a page (kept at publishes, and at saves some minutes apart): rev, published, note, when, who.',
    inputSchema: schema({ id: S.str('the page id') }, ['id']),
    run: async (a) => ({ revisions: await listRevisions(text(a, 'id')) }),
  },
  {
    name: 'revert_page',
    description: 'Makes a revision the draft again (publish_page to show it).',
    inputSchema: schema({ id: S.str('the page id'), rev: S.num('the revision') }, ['id', 'rev']),
    run: async (a) => {
      const page = await getPage(text(a, 'id'));
      const doc = page && (await getRevision(page.id, Number(a.rev)));
      if (!page || !doc) throw new PageError(404, 'no_revision', 'No such revision (page_revisions).');
      return { rev: (await saveDoc({ ...doc, id: page.id }, page.rev, MCP_USER.name!)).rev };
    },
  },
  {
    name: 'preview', read: true,
    description: 'What the site sends for an address (or a page id): the status (200, 404, 403), the language, the params, the page and frame ids, and the data of its sources. The drafts by default.',
    inputSchema: schema({
      path: S.str('an address of the site: "/events/3", "/en/about"'), id: S.str('or a page id'),
      lang: S.str('the language (with an id)'), published: S.bool('the published pages instead of the drafts'),
    }),
    run: async (a, ctx) => {
      if (!a.path && !a.id) throw new ArgError('path or id is needed.');
      const { route } = await resolveRoute({ path: a.path, id: a.id, lang: a.lang, draft: a.published !== true }, ctx.req, async () => ctx.who.user);
      return {
        status: route.status, lang: route.lang, path: route.path, params: route.params,
        page: route.page?.id, frame: route.frame?.id, globals: Object.keys(route.globals || {}), data: route.data,
      };
    },
  },
  // ---- collections and records
  {
    name: 'list_collections', read: true,
    description: 'The collections (their definitions, rev and how many records each has).',
    inputSchema: schema({}),
    run: async () => ({ collections: (await listCollections()).map((c) => ({ name: c.name, rev: c.rev, count: c.count, def: c.def })) }),
  },
  {
    name: 'save_collection',
    description: 'Saves a collection definition (its table is made or changed): a new one with rev 0, or over the rev it was read at. A field is removed or changes type only while empty (or when the values fit).',
    inputSchema: schema({ def: S.obj('the definition (CollectionDef)'), rev: S.num('the rev it was read at; 0: a new one') }, ['def', 'rev']),
    run: async (a) => {
      const rev = await saveCollection(object<CollectionDef>(a, 'def'), Number(a.rev) || 0, MCP_USER.name!);
      if (rev === 1) await claimNew('collection', object<CollectionDef>(a, 'def').name);
      return { rev };
    },
  },
  {
    name: 'delete_collection', destructive: true,
    description: 'Deletes a collection. With records it is refused unless force (then they are gone too).',
    inputSchema: schema({ name: S.str('the collection'), force: S.bool('with its records') }, ['name']),
    run: async (a) => ({ done: (await deleteCollection(text(a, 'name'), a.force === true)) && (await forgetItem('collection', text(a, 'name')), true) }),
  },
  {
    name: 'list_records', read: true,
    description: 'Records of a collection: { items, total }.',
    inputSchema: schema({
      collection: S.str('the collection'), filter: S.obj('{ "open": true, "date": { "_gte": "$TODAY" } }'), sort: S.strs('["-date", "title"]'),
      limit: S.num('default 20, at most 200'), offset: S.num('from'), fields: S.strs('only these fields'), expand: S.strs('ref fields as { id, title }'),
    }, ['collection']),
    run: async (a, ctx) => listRecords(await collectionOf(a), {
      filter: isObject(a.filter) ? a.filter : undefined, sort: strings(a.sort), limit: Number(a.limit) || undefined, offset: Number(a.offset) || 0, fields: strings(a.fields), expand: strings(a.expand),
    }, ctx.who),
  },
  {
    name: 'get_record', read: true,
    description: 'One record by its id.',
    inputSchema: schema({ collection: S.str('the collection'), id: S.num('the id'), expand: S.strs('ref fields as { id, title }') }, ['collection', 'id']),
    run: async (a, ctx) => {
      const item = await getRecord(await collectionOf(a), Number(need(a, 'id')), ctx.who, strings(a.expand));
      if (!item) throw new DataError(404, 'no_record', 'No such record.');
      return { item };
    },
  },
  {
    name: 'create_record',
    description: 'Adds a record (checked against the fields; record flows run as for the designer).',
    inputSchema: schema({ collection: S.str('the collection'), data: S.obj('field values; i18n fields as { "en": "…", "zh": "…" }') }, ['collection', 'data']),
    run: async (a, ctx) => ({ item: await createRecord(await collectionOf(a), object(a, 'data'), ctx.who) }),
  },
  {
    name: 'update_record',
    description: 'Changes fields of a record (only those given).',
    inputSchema: schema({ collection: S.str('the collection'), id: S.num('the id'), data: S.obj('the fields to change') }, ['collection', 'id', 'data']),
    run: async (a, ctx) => ({ item: await updateRecord(await collectionOf(a), Number(need(a, 'id')), object(a, 'data'), ctx.who) }),
  },
  {
    name: 'delete_record', destructive: true,
    description: 'Deletes a record.',
    inputSchema: schema({ collection: S.str('the collection'), id: S.num('the id') }, ['collection', 'id']),
    run: async (a, ctx) => ({ done: await deleteRecord(await collectionOf(a), Number(need(a, 'id')), ctx.who) }),
  },
  // ---- flows
  {
    name: 'list_flows', read: true,
    description: 'The flows: name, label, trigger, version, the last run and failed jobs.',
    inputSchema: schema({}),
    run: async () => ({
      flows: (await listFlows()).map((f) => ({ name: f.name, label: label(f.def?.label), trigger: f.def?.trigger, version: f.version, updated_at: f.updated_at, updated_by: f.updated_by, last: f.last, failedJobs: f.failedJobs })),
    }),
  },
  {
    name: 'get_flow', read: true,
    description: 'A flow definition (or an older version), its version (save_flow needs it), its versions and problems.',
    inputSchema: schema({ name: S.str('the flow'), version: S.num('an older version') }, ['name']),
    run: async (a) => {
      const name = text(a, 'name');
      const def = a.version ? await flowVersion(name, Number(a.version)) : await getFlow(name);
      if (!def) throw new FlowError(404, 'no_flow', `No flow ${name} (list_flows).`);
      const version = (await listFlows()).find((f) => f.name === name)?.version ?? 0;
      return { def, version, versions: await flowVersions(name), problems: problemsOf(def), warnings: warningsOf(def) };
    },
  },
  {
    name: 'flow_actions', read: true,
    description: 'The step types of flows with their options and modes, the triggers, and the names of env values (CMS_FLOW_* of .env).',
    inputSchema: schema({}),
    run: async () => (await actionsReady(), {
      actions: actionInfos().map((x) => ({ type: x.type, source: x.source, label: label(x.label), group: x.group, mode: x.mode, nested: x.nested, hint: label(x.hint), options: x.options.map((o) => ({ name: o.name, type: o.type, required: o.required || undefined, options: o.options?.map((v) => v.value), hint: label(o.hint) })) })),
      triggers: TRIGGERS, env: envNames(),
    }),
  },
  {
    name: 'save_flow',
    description: 'Saves a flow definition as a new version: 0 for a new flow, or the version it was read at. Checked first (steps, options, expressions).',
    inputSchema: schema({ def: S.obj('the definition (FlowDef)'), version: S.num('the version it was read at; 0: a new flow') }, ['def', 'version']),
    run: async (a) => {
      const version = await saveFlow(object<FlowDef>(a, 'def'), Number(a.version) || 0, MCP_USER.name!);
      if (!Number(a.version)) await claimNew('flow', object<FlowDef>(a, 'def').name);
      return { version, warnings: warningsOf(object<FlowDef>(a, 'def')) };
    },
  },
  {
    name: 'delete_flow', destructive: true,
    description: 'Deletes a flow with its versions.',
    inputSchema: schema({ name: S.str('the flow') }, ['name']),
    run: async (a) => {
      await deleteFlow(text(a, 'name'));
      await forgetItem('flow', text(a, 'name'));
      return { done: true };
    },
  },
  {
    name: 'test_flow',
    description: 'Runs a flow (saved, by name, or a definition not saved yet) with an input, and answers the log of each step. mode check (default): only the checks; init: what it gives when a form or page opens; save: really writes records, sends mail and calls other servers.',
    inputSchema: schema({
      name: S.str('a saved flow'), def: S.obj('or a definition'), input: S.obj('the input'),
      mode: { type: 'string', enum: ['check', 'init', 'save'], description: 'default check' }, trigger: S.obj('for record flows: { collection, action, before, after }'),
    }),
    run: async (a, ctx) => {
      const def = isObject(a.def) ? (a.def as FlowDef) : a.name ? await getFlow(String(a.name)) : undefined;
      if (!def) throw new ArgError(a.name ? `No flow ${a.name}.` : 'name or def is needed.');
      const problems = problemsOf(def);
      if (problems.length) return { ok: false, problems };
      const mode: RunMode = a.mode === 'init' || a.mode === 'save' ? a.mode : 'check';
      const r = await runFlow(def, { input: isObject(a.input) ? a.input : {}, mode, who: ctx.who, via: 'test', trigger: a.trigger });
      return { ok: r.ok, output: r.output ?? null, code: r.code, message: r.message, errors: r.errors, step: r.step, steps: r.steps, runId: r.runId };
    },
  },
  {
    name: 'flow_runs', read: true,
    description: 'The last runs of a flow, or one run in full (id): its input, each step and the error.',
    inputSchema: schema({ name: S.str('the flow'), id: S.num('one run'), limit: S.num('default 20') }),
    run: async (a) => {
      if (a.id) {
        const run = await getRun(Number(a.id));
        if (!run) throw new FlowError(404, 'no_run', 'No such run.');
        return { run };
      }
      return { runs: await listRuns(text(a, 'name'), Number(a.limit) || 20) };
    },
  },
  // ---- the site in one file
  {
    name: 'export_bundle', read: true,
    description: 'The site (or chosen pages, collections, flows) in the format of Export / import: parts site, pages, collections, records, flows, media (default: all but records and media).',
    inputSchema: schema({ parts: S.strs('which parts'), pages: S.strs('only these page ids'), collections: S.strs('only these collections'), flows: S.strs('only these flows') }),
    run: async (a) => {
      const parts = (strings(a.parts) || BUNDLE_PARTS.filter((p) => p !== 'records' && p !== 'media')).filter((p): p is BundlePart => (BUNDLE_PARTS as string[]).includes(p));
      return exportBundle(parts, { pages: strings(a.pages), collections: strings(a.collections), flows: strings(a.flows) });
    },
  },
  {
    name: 'import_bundle',
    description: 'Imports a bundle (export_bundle\'s format). write false (default): only checked, says what would change. replace: things with the same name are replaced (otherwise they are kept).',
    inputSchema: schema({ bundle: S.obj('the bundle'), write: S.bool('really import'), replace: S.bool('replace those with the same names') }, ['bundle']),
    run: async (a) => importBundle(object<CmsBundle>(a, 'bundle'), { write: a.write === true, replace: a.replace === true, user: MCP_USER.name! }),
  },
];

const withVersion = (doc: PageDoc): PageDoc => (typeof doc.schemaVersion === 'number' ? doc : { ...doc, schemaVersion: SCHEMA_VERSION });

/** the tools as tools/list gives them */
const toolList = () =>
  TOOLS.map((t) => ({
    name: t.name, description: t.description, inputSchema: t.inputSchema,
    annotations: { readOnlyHint: !!t.read, destructiveHint: !!t.destructive, ...(t.read ? { idempotentHint: true } : {}), openWorldHint: false },
  }));

const result = (value: unknown, isError = false) => ({
  content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 1) }],
  ...(isError ? { isError: true } : {}),
});

const callTool = async (name: string, args: Args, ctx: Ctx) => {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return null;
  try {
    return result(await tool.run(isObject(args) ? args : {}, ctx));
  } catch (e) {
    if (e instanceof ArgError) return result({ code: 'bad_arguments', message: e.message }, true);
    if (e instanceof PageError) return result({ code: e.code, message: e.message, ...e.data }, true);
    if (e instanceof DataError || e instanceof FlowError) return result({ code: e.code, message: e.message, ...(e.errors ? { errors: e.errors } : {}) }, true);
    console.error(`cms mcp ${name}: ${(e as any)?.stack || e}`);
    return result({ code: 'server_error', message: 'The server failed (see its log).' }, true);
  }
};

// ---- JSON-RPC

type Message = { jsonrpc?: string; id?: string | number | null; method?: string; params?: any };
const rpcError = (id: Message['id'], code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

const answer = async (m: Message, ctx: Ctx): Promise<object | null> => {
  if (!isObject(m) || m.jsonrpc !== '2.0' || typeof m.method !== 'string') {
    // answers of the client (to requests this server never makes) are fine
    if (isObject(m) && m.id !== undefined && !m.method && ('result' in m || 'error' in m)) return null;
    return rpcError(isObject(m) ? m.id : null, -32600, 'Invalid request.');
  }
  // a notification (no id): nothing to answer
  if (m.id === undefined) return null;
  const ok = (r: object) => ({ jsonrpc: '2.0', id: m.id, result: r });
  const p = isObject(m.params) ? m.params : {};
  switch (m.method) {
    case 'initialize':
      return ok({
        protocolVersion: VERSIONS.includes(p.protocolVersion) ? p.protocolVersion : VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER,
        instructions: 'The CMS of this site: pages (block trees), collections (records) and flows. Call guide first. Pages are saved as drafts; visitors see them after publish_page.',
      });
    case 'ping':
      return ok({});
    case 'tools/list':
      return ok({ tools: toolList() });
    case 'tools/call': {
      const r = await callTool(String(p.name || ''), p.arguments, ctx);
      return r ? ok(r) : rpcError(m.id, -32602, `Unknown tool: ${p.name}`);
    }
    case 'resources/list':
      return ok({ resources: [] });
    case 'prompts/list':
      return ok({ prompts: [] });
    default:
      return rpcError(m.id, -32601, `Method not found: ${m.method}`);
  }
};

const sendRaw = (res: ServerResponse, status: number, body: unknown, headers: { [k: string]: string } = {}) => {
  res.writeHead(status, { 'Cache-Control': 'no-store', ...(body === undefined ? {} : { 'Content-Type': 'application/json; charset=utf-8' }), ...headers });
  res.end(body === undefined ? undefined : JSON.stringify(body));
  return true;
};

/** the key of the header Authorization: Bearer <key> (only there; releases send theirs so too) */
export const keyOf = (req: ServerRequest) => {
  const h = String(req.headers.authorization || '');
  return /^Bearer\s+/i.test(h) ? h.replace(/^Bearer\s+/i, '').trim() : '';
};

/**
 * A key that was right a moment ago is right without asking again (a password is checked with scrypt, slowly, and an
 * agent sends many requests); a token that is taken back stops working within that moment.
 */
const GOOD_FOR = 60 * 1000;
const goodKeys = new Map<string, number>();
const keyIsGood = async (req: ServerRequest, key: string) => {
  const hash = createHash('sha256').update(key).digest('hex');
  const now = Date.now();
  if ((goodKeys.get(hash) || 0) > now && !(await loginGuard.isLocked(req))) return 'ok';
  const access = await checkAccessToken(req, key);
  if (access === 'ok') {
    if (goodKeys.size > 100) for (const [k, t] of goodKeys) if (t <= now) goodKeys.delete(k);
    goodKeys.set(hash, now + GOOD_FOR);
  } else goodKeys.delete(hash);
  return access;
};

/** POST /mcp: the messages of an agent (one, or a list) */
export const mcpPost = async (req: ServerRequest, res: ServerResponse): Promise<boolean> => {
  const key = keyOf(req);
  const access = key ? await keyIsGood(req, key) : 'wrong';
  if (access === 'locked') return sendRaw(res, 429, rpcError(null, -32001, 'Too many wrong keys: try again later.'));
  if (access !== 'ok')
    return sendRaw(res, 401, rpcError(null, -32001, 'The header Authorization: Bearer <key> is needed: a token of the admin (Access tokens) or DEV_ADMIN_USER:password.'), {
      'WWW-Authenticate': 'Bearer realm="lupine-cms"',
    });
  let msg: unknown;
  try {
    msg = JSON.parse(req.locals.body ? req.locals.body.toString('utf8') : '');
  } catch {
    return sendRaw(res, 400, rpcError(null, -32700, 'Parse error.'));
  }
  const ctx: Ctx = { req, who: { user: MCP_USER, editor: true } };
  if (Array.isArray(msg)) {
    if (!msg.length) return sendRaw(res, 400, rpcError(null, -32600, 'Invalid request.'));
    const out = (await Promise.all(msg.map((m) => answer(m, ctx)))).filter(Boolean);
    return out.length ? sendRaw(res, 200, out) : sendRaw(res, 202, undefined);
  }
  const one = await answer(msg as Message, ctx);
  return one ? sendRaw(res, 200, one) : sendRaw(res, 202, undefined);
};

/** GET /mcp: this server sends no messages of its own (no event stream) */
export const mcpGet = async (req: ServerRequest, res: ServerResponse): Promise<boolean> =>
  sendRaw(res, 405, rpcError(null, -32000, 'Method not allowed: POST the messages.'), { Allow: 'POST' });

export const mcpToolNames = () => TOOLS.map((t) => t.name);
