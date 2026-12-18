// The CMS on the server: a router for /api/cms of the app (lupine.api).
//
//   import { CmsApi } from 'lupine.cms/api';
//   this.router.use('/cms', new CmsApi({ langs: ['zh', 'en'] }).getRouter());
//
// Visitors: GET route?path=/en/news/12 (the page, its frame, the global blocks, the data, the site), route?id=home.
// Editors (the admin of lupine.api: devadmin or the app's admin, or canEdit): admin/... below.
// Accounts of visitors (pages for members): the app says who is signed in (currentUser).

import { promises as fs } from 'fs';
import { ServerResponse } from 'http';
import { adminApiHelper, ApiHelper, ApiRouter, IApiBase, ServerRequest } from 'lupine.api';
import { isObject, newDoc, PageDoc, SiteInfo, DocKind, SCHEMA_VERSION } from '../shared/model';
import { checkPath, ID_PATTERN } from '../shared/routes';
import { errorsOf, validateDoc } from '../shared/validate';
import { CmsUser, resolveRoute } from './route';
import { deleteMedia, listMedia, mediaPath, putMedia, saveMedia } from './media';
import {
  createRecord, DataError, deleteCollection, deleteRecord, getCollection, getRecord, listCollections, listRecords, saveCollection, updateRecord, Who,
} from './collections';
import type { CollectionDef } from '../shared/collections';
import type { FlowDef, RunMode } from '../shared/flows';
import { TRIGGERS } from '../shared/flows';
import {
  actionInfos, deleteFlow, envNames, FlowError, flowTick, flowVersion, flowVersions, getFlow, getRun, hookFlows, hookKey, hookKeyIs, listFlows, listJobs, listRuns, mayRunFlow,
  problemsOf, retryJob, runFlow, saveFlow, setFlowServices, FlowServices,
} from './flows';
import './flow-actions';
import { exportCsv, importCsv } from './csv';
import { changePassword, deleteMember, listMembers, login, logout, memberOf, MemberError, MemberOptions, memberOptions, memberUser, register, saveMember, saveProfile, setMemberOptions, userOf } from './members';
import { exportBundle, importBundle, seedBundleIfEmpty } from './bundle';
import { BUNDLE_PARTS, BundlePart, CmsBundle } from '../shared/bundle';
import {
  cancelSchedule, createPage, deletePage, getPage, getRevision, getSite, listPages, listRevisions, listSchedules, publishPage, saveDraft, saveSite,
  onTick, ScheduleAction, seedIfEmpty, setSchedule, setSiteDefaults, startSchedules, unpublishPage,
} from './store';

export { defineData } from './route';
export { memberOf, memberUser, listMembers, saveMember } from './members';
export type { Member, MemberOptions } from './members';
export { listMedia, saveMedia, deleteMedia } from './media';
export type { MediaFile } from './media';
export type { CmsUser, DataContext, DataFunction } from './route';
export { getSite, listPages, getPage, publishPage, saveDraft, createPage, listSchedules, runSchedules } from './store';
export type { Schedule, ScheduleAction } from './store';
export { listCollections, getCollection, saveCollection, listRecords, getRecord, createRecord, updateRecord, deleteRecord, DataError, onRecord } from './collections';
export type { Who, ListQuery, RecordEvent, RecordHook } from './collections';
export { defineAction, runFlow, getFlow, listFlows, saveFlow, FlowError, enqueue, runJobs } from './flows';
export { exportBundle, importBundle, seedBundleIfEmpty } from './bundle';
export type { CmsBundle, BundleResult, BundleItem } from '../shared/bundle';
export type { ActionDef, FlowContext, FlowServices, MailMessage, RunResult } from './flows';
export type { FlowDef, FlowStep, FlowTrigger, FlowInput } from '../shared/flows';
export type { CollectionDef, CollectionField, AccessRule, Filter } from '../shared/collections';

export interface CmsApiOptions {
  /** the languages of the site, the default first (until they are set in the designer): ['zh', 'en'] */
  langs?: string[];
  /** other settings of a new site */
  site?: Partial<SiteInfo>;
  /**
   * Members: visitors sign up and sign in (/api/cms/member/...), editors give them roles (the designer: Members).
   * true, or { signup: false } (only editors add them), { roles: ['reader'] } (of a new member)
   */
  members?: boolean | MemberOptions;
  /** the visitor's account, for pages that need one (access); default: the member signed in (members), or nobody */
  currentUser?: (req: ServerRequest) => Promise<CmsUser | null>;
  /** may edit pages; default: signed in to the admin of lupine.api (devadmin, or the app's admin) */
  canEdit?: (req: ServerRequest, res: ServerResponse) => Promise<CmsUser | null>;
  /** the pages of a new site (no page yet): published at the first request (samples: lupine.cms/templates) */
  seed?: () => { docs: PageDoc[]; site?: Partial<SiteInfo> };
  /** a new site (no page, collection or flow yet) from a file of an export (pages, collections, records, flows, media) */
  seedBundle?: () => CmsBundle | Promise<CmsBundle>;
  /** how flows send mail (mail.send): the app's SMTP or service */
  mail?: FlowServices['mail'];
}

type Answer = { [key: string]: unknown };
const send = (req: ServerRequest, res: ServerResponse, answer: Answer, httpStatus = 200, cache = 'no-store') => {
  ApiHelper.sendJson(req, res, answer as any, httpStatus, { 'Cache-Control': cache });
  return true;
};
const ok = (req: ServerRequest, res: ServerResponse, data: Answer = {}) => send(req, res, { status: 'ok', code: 'ok', message: 'OK.', ...data });
const fail = (req: ServerRequest, res: ServerResponse, httpStatus: number, code: string, message: string, data: Answer = {}) =>
  send(req, res, { status: 'error', code, message, ...data }, httpStatus);
const body = (req: ServerRequest): { [key: string]: any } => {
  const data = req.locals.json();
  return data && typeof data === 'object' && !Array.isArray(data) ? (data as { [key: string]: any }) : {};
};
const q = (req: ServerRequest, name: string) => req.locals.query?.get(name) ?? undefined;
const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : typeof v === 'string' && v ? v.split(',').map((x) => x.trim()).filter(Boolean) : undefined);
const json = (v: string | undefined) => {
  if (!v) return undefined;
  try {
    return JSON.parse(v);
  } catch {
    throw new DataError(400, 'bad_filter', 'The filter is not JSON.');
  }
};

/** the page of another id at the address (language copies, en:about, share the address of their page) */
const langOf = (id: string) => (id.includes(':') ? id.split(':')[0] : '');
const pathTaken = async (id: string, kind: string, path: string | undefined) => {
  if (kind !== 'page' || !path) return null;
  return (await listPages()).find((p) => p.kind === 'page' && p.path === path && p.id !== id && langOf(p.id) === langOf(id))?.id ?? null;
};

/** records that visitors add (a form for everybody): at most this many a minute from one address */
const CREATES_A_MINUTE = 20;
const creates = new Map<string, { at: number; n: number }>();
const tooMany = (req: ServerRequest, counts = creates, most = CREATES_A_MINUTE) => {
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
  const now = Date.now();
  if (counts.size > 5000) for (const [k, v] of counts) if (now - v.at > 60000) counts.delete(k);
  const c = counts.get(ip);
  if (!c || now - c.at > 60000) {
    counts.set(ip, { at: now, n: 1 });
    return false;
  }
  return ++c.n > most;
};
/** calls of webhooks (services send bursts): at most this many a minute from one address */
const HOOKS_A_MINUTE = 120;
const hookCalls = new Map<string, { at: number; n: number }>();
/** the headers a webhook flow sees (trigger.headers): not cookies, not its key */
const hookHeaders = (req: ServerRequest) => {
  const out: { [k: string]: string } = {};
  for (const [k, v] of Object.entries(req.headers)) {
    if (k === 'cookie' || k === 'authorization' || k === 'x-cms-key' || v === undefined) continue;
    if (k === 'content-type' || k === 'user-agent' || k.startsWith('x-') || k.includes('signature')) out[k] = String(v).slice(0, 2000);
  }
  return out;
};
/** the input of a webhook: a JSON object, a form (a=1&b=2), or { text } */
const hookInput = (req: ServerRequest, raw: string): { [k: string]: unknown } => {
  const type = String(req.headers['content-type'] || '');
  if (type.includes('application/x-www-form-urlencoded')) return Object.fromEntries(new URLSearchParams(raw));
  if (type.includes('json') || /^\s*[[{]/.test(raw)) {
    try {
      const v = JSON.parse(raw);
      return isObject(v) ? v : { items: v };
    } catch {
      // not JSON: the text
    }
  }
  return raw ? { text: raw } : {};
};

/**
 * A hint for the pages of the site that this browser is an editor's (not a secret: it opens nothing): only then do they
 * ask admin/me, and show a button to the designer. Visitors never ask.
 */
const editorHint = (res: ServerResponse) => {
  const hint = 'lupine_cms_editor=1; Path=/; Max-Age=2592000; SameSite=Lax';
  const now = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', now === undefined ? hint : [...(Array.isArray(now) ? now : [String(now)]), hint]);
};

/** the editor of lupine.api's admin: devadmin or the app's admin */
const adminUser = async (req: ServerRequest, res: ServerResponse): Promise<CmsUser | null> => {
  const level = await adminApiHelper.getLoginLevel(req, res);
  if (!level.isLogin) return null;
  if (level.isDevAdmin) return { id: level.devAdminSession?.u || 'devadmin', name: level.devAdminSession?.u || 'devadmin', roles: ['devadmin', 'admin'] };
  const u = level.appUser || {};
  const name = String(u.name || u.username || u.u || 'admin');
  return { id: String(u.id || name), name, roles: ['admin'] };
};

export class CmsApi implements IApiBase {
  protected router = new ApiRouter();
  private currentUser: (req: ServerRequest) => Promise<CmsUser | null>;
  private canEdit: (req: ServerRequest, res: ServerResponse) => Promise<CmsUser | null>;

  constructor(options: CmsApiOptions = {}) {
    setSiteDefaults({ ...(options.site || {}), ...(options.langs ? { langs: options.langs } : {}) });
    const members = !!options.members;
    if (members) setMemberOptions(options.members === true ? {} : (options.members as MemberOptions));
    const appUser = options.currentUser;
    // a member signed in, otherwise the app's account
    this.currentUser = members ? async (req) => (await memberUser(req)) || (appUser ? await appUser(req) : null) : appUser || (async () => null);
    this.canEdit = options.canEdit || adminUser;
    const r = this.router;
    const seed = options.seed;
    const seedBundle = options.seedBundle;
    if (options.mail) setFlowServices({ mail: options.mail });
    hookFlows();
    onTick('flows', flowTick);
    startSchedules();
    const route = (handler: (req: ServerRequest, res: ServerResponse) => Promise<boolean>) => async (req: ServerRequest, res: ServerResponse) => {
      try {
        if (seedBundle) await seedBundleIfEmpty(seedBundle);
        if (seed) await seedIfEmpty(seed);
        return await handler(req, res);
      } catch (e: any) {
        console.error(`cms ${req.method} ${req.locals.urlWithoutQuery}: ${e?.stack || e?.message || e}`);
        if (!res.headersSent) fail(req, res, 500, 'server_error', 'Internal server error.');
        return true;
      }
    };
    // a POST from a page of another site is refused (the app's own filter may do it too)
    r.setFilter(async (req: ServerRequest, res: ServerResponse) => {
      const method = (req.method || 'GET').toUpperCase();
      const origin = req.headers.origin;
      if (method !== 'POST' || !origin) return false;
      try {
        if (new URL(origin).host.toLowerCase() === String(req.headers.host || '').toLowerCase()) return false;
        const hosts: string[] = (req.locals?.hostPath?.hosts || []).map((h: string) => h.toLowerCase());
        const host = new URL(origin).hostname.toLowerCase();
        if (hosts.some((h) => host === h || host.endsWith('.' + h))) return false;
      } catch {
        // Origin: null
      }
      return fail(req, res, 403, 'forbidden_origin', 'Forbidden: invalid request origin.');
    });

    // ---- visitors

    r.get('/route', route(async (req, res) => {
      const draft = q(req, 'draft') === '1';
      if (draft && !(await this.canEdit(req, res))) return fail(req, res, 401, 'sign_in', 'Sign in to see drafts.');
      const { route: result, site, personal } = await resolveRoute({ path: q(req, 'path') || '/', id: q(req, 'id'), lang: q(req, 'lang'), draft }, req, this.currentUser);
      // public pages may be cached a little by browsers; drafts, pages for members and what depends on the account never
      const open = !draft && !personal && result.status === 200 && !result.page?.access;
      return send(req, res, { status: 'ok', code: 'ok', message: 'OK.', route: result, site }, 200, open ? 'public, max-age=10' : 'no-store');
    }));
    r.get('/site', route(async (req, res) => ok(req, res, { site: await getSite() })));
    // the uploaded files (their names never change: kept by browsers for a while)
    r.get('/media', route(async (req, res) => {
      const url = String(req.locals.urlWithoutQuery || '');
      let name = '';
      try {
        name = decodeURIComponent(url.slice(url.lastIndexOf('/media/') + 7));
      } catch {
        // a broken name
      }
      const file = mediaPath(name);
      if (!file || !(await fs.stat(file).catch(() => null))?.isFile()) return fail(req, res, 404, 'no_file', 'No such file.');
      await ApiHelper.sendFile(req, res, file);
      return true;
    }));

    // ---- members: sign up, sign in (a browser gets a cookie, an app the token), sign out, the account
    const memberFail = (req: ServerRequest, res: ServerResponse, e: unknown) => {
      if (e instanceof MemberError) return fail(req, res, e.status, e.code, e.message, e.errors ? { errors: e.errors } : {});
      throw e;
    };
    const member = (handler: (req: ServerRequest, res: ServerResponse) => Promise<boolean>) =>
      route(async (req, res) => {
        if (!members) return fail(req, res, 404, 'no_members', 'This site has no accounts.');
        try {
          return await handler(req, res);
        } catch (e) {
          return memberFail(req, res, e);
        }
      });
    r.get('/member/me', member(async (req, res) => {
      const m = await memberOf(req);
      return ok(req, res, { user: m ? userOf(m) : null, signup: memberOptions().signup });
    }));
    r.post('/member/register', member(async (req, res) => {
      if (tooMany(req)) return fail(req, res, 429, 'too_many', 'Too many at once. Try again in a minute.');
      return ok(req, res, await register(req, body(req)));
    }));
    r.post('/member/login', member(async (req, res) => ok(req, res, await login(req, body(req)))));
    r.post('/member/logout', member(async (req, res) => {
      await logout(req);
      return ok(req, res);
    }));
    r.post('/member/password', member(async (req, res) => ok(req, res, await changePassword(req, body(req)))));
    r.post('/member/profile', member(async (req, res) => ok(req, res, await saveProfile(req, body(req)))));

    // ---- editors

    const editor = (handler: (req: ServerRequest, res: ServerResponse, user: CmsUser) => Promise<boolean>) =>
      route(async (req, res) => {
        const user = await this.canEdit(req, res);
        if (!user) return fail(req, res, 401, 'sign_in', 'Sign in to the admin first.');
        editorHint(res);
        return handler(req, res, user);
      });

    r.get('/admin/me', editor(async (req, res, user) => ok(req, res, { user })));
    r.get('/admin/pages', editor(async (req, res) => ok(req, res, { pages: await listPages(), site: await getSite(), schedules: await listSchedules() })));
    r.get('/admin/page', editor(async (req, res) => {
      const page = await getPage(q(req, 'id') || '');
      if (!page) return fail(req, res, 404, 'no_page', 'No such page.');
      const { published, ...rest } = page;
      return ok(req, res, { page: { ...rest, isPublished: !!published, changed: !!published && page.rev !== page.pub_rev }, schedules: await listSchedules(page.id) });
    }));
    r.post('/admin/page/create', editor(async (req, res, user) => {
      const b = body(req);
      const id = String(b.id || '');
      const kind = (['page', 'frame', 'global'].includes(b.kind) ? b.kind : 'page') as DocKind;
      if (!ID_PATTERN.test(id)) return fail(req, res, 400, 'bad_id', 'The id may have letters, digits, - _ . (and a language: en:home).');
      if (await getPage(id)) return fail(req, res, 409, 'id_taken', 'There is a page with this id.');
      const site = await getSite();
      let doc: PageDoc;
      if (b.copyOf) {
        const from = await getPage(String(b.copyOf));
        if (!from) return fail(req, res, 404, 'no_page', 'No page to copy.');
        doc = { ...from.draft, id };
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
        };
      } else doc = newDoc(id, kind, b.path === undefined ? undefined : String(b.path));
      if (b.title) doc.meta = { ...(doc.meta || {}), title: b.title };
      const problems = errorsOf(validateDoc(doc, { langs: site.langs }));
      if (problems.length) return fail(req, res, 400, problems[0].code, problems[0].message, { problems });
      const taken = await pathTaken(id, kind, doc.path);
      if (taken) return fail(req, res, 409, 'path_taken', `${doc.path} is the address of ${taken}.`, { page: taken });
      await createPage(doc, user.name || user.id);
      return ok(req, res, { page: await getPage(id) });
    }));
    r.post('/admin/page/save', editor(async (req, res, user) => {
      const b = body(req);
      const doc = b.doc as PageDoc;
      if (!isObject(doc) || typeof b.rev !== 'number') return fail(req, res, 400, 'bad_request', 'doc and rev are needed.');
      const site = await getSite();
      const problems = errorsOf(validateDoc(doc, { langs: site.langs }));
      if (problems.length) return fail(req, res, 400, problems[0].code, problems[0].message, { problems });
      const taken = await pathTaken(doc.id, doc.kind, doc.path);
      if (taken) return fail(req, res, 409, 'path_taken', `${doc.path} is the address of ${taken}.`, { page: taken });
      const rev = await saveDraft({ ...doc, schemaVersion: SCHEMA_VERSION }, b.rev, user.name || user.id);
      if (rev === null) {
        const now = await getPage(doc.id);
        if (!now) return fail(req, res, 404, 'no_page', 'No such page.');
        return fail(req, res, 409, 'conflict', 'Someone else saved this page. Load it again.', { rev: now.rev, by: now.updated_by, at: now.updated_at });
      }
      return ok(req, res, { rev });
    }));
    r.post('/admin/page/publish', editor(async (req, res, user) => {
      const b = body(req);
      const page = await getPage(String(b.id || ''));
      if (!page) return fail(req, res, 404, 'no_page', 'No such page.');
      if (typeof b.rev === 'number' && b.rev !== page.rev) return fail(req, res, 409, 'conflict', 'The page was changed after it was saved here. Load it again.');
      const site = await getSite();
      const problems = errorsOf(validateDoc(page.draft, { langs: site.langs }));
      if (problems.length) return fail(req, res, 400, problems[0].code, problems[0].message, { problems });
      return ok(req, res, { rev: await publishPage(page.id, user.name || user.id, String(b.note || '')) });
    }));
    // publish (a copy of the draft as it is now) or take offline at a time: { id, action, at (ISO), rev?, note? }
    r.post('/admin/page/schedule', editor(async (req, res, user) => {
      const b = body(req);
      const action = b.action as ScheduleAction;
      if (action !== 'publish' && action !== 'unpublish') return fail(req, res, 400, 'bad_request', 'action is publish or unpublish.');
      const page = await getPage(String(b.id || ''));
      if (!page) return fail(req, res, 404, 'no_page', 'No such page.');
      const time = Date.parse(String(b.at || ''));
      if (!Number.isFinite(time)) return fail(req, res, 400, 'bad_time', 'The time is not valid.');
      if (time < Date.now() - 60000) return fail(req, res, 400, 'past_time', 'The time has passed.');
      if (time > Date.now() + 2 * 366 * 86400000) return fail(req, res, 400, 'bad_time', 'The time is more than two years away.');
      const at = new Date(time).toISOString();
      const others = await listSchedules(page.id);
      const publishAt = action === 'publish' ? at : others.find((x) => x.action === 'publish')?.at;
      const offlineAt = action === 'unpublish' ? at : others.find((x) => x.action === 'unpublish')?.at;
      if (publishAt && offlineAt && offlineAt <= publishAt) return fail(req, res, 400, 'offline_first', 'It would go offline before it is published.');
      if (action === 'publish') {
        if (typeof b.rev === 'number' && b.rev !== page.rev) return fail(req, res, 409, 'conflict', 'The page was changed after it was saved here. Load it again.');
        const site = await getSite();
        const problems = errorsOf(validateDoc(page.draft, { langs: site.langs }));
        if (problems.length) return fail(req, res, 400, problems[0].code, problems[0].message, { problems });
      }
      await setSchedule(page.id, action, at, user.name || user.id, String(b.note || ''));
      return ok(req, res, { schedules: await listSchedules(page.id) });
    }));
    r.post('/admin/page/unschedule', editor(async (req, res) => {
      const b = body(req);
      const id = String(b.id || '');
      await cancelSchedule(id, b.action === 'unpublish' ? 'unpublish' : 'publish');
      return ok(req, res, { schedules: await listSchedules(id) });
    }));
    r.post('/admin/page/unpublish', editor(async (req, res) => ok(req, res, { done: await unpublishPage(String(body(req).id || '')) })));
    r.post('/admin/page/delete', editor(async (req, res) => ok(req, res, { done: await deletePage(String(body(req).id || '')) })));
    r.get('/admin/revisions', editor(async (req, res) => ok(req, res, { revisions: await listRevisions(q(req, 'id') || '') })));
    r.get('/admin/revision', editor(async (req, res) => {
      const doc = await getRevision(q(req, 'id') || '', Number(q(req, 'rev')));
      return doc ? ok(req, res, { doc }) : fail(req, res, 404, 'no_revision', 'No such revision.');
    }));
    r.post('/admin/page/revert', editor(async (req, res, user) => {
      const b = body(req);
      const page = await getPage(String(b.id || ''));
      const doc = page && (await getRevision(page.id, Number(b.rev)));
      if (!page || !doc) return fail(req, res, 404, 'no_revision', 'No such revision.');
      const rev = await saveDraft({ ...doc, id: page.id }, page.rev, user.name || user.id);
      return rev === null ? fail(req, res, 409, 'conflict', 'The page was just changed. Try again.') : ok(req, res, { rev });
    }));
    r.post('/admin/site/save', editor(async (req, res) => {
      const site = body(req).site as SiteInfo;
      if (!isObject(site) || !Array.isArray(site.langs) || !site.langs.length || site.langs.some((l) => typeof l !== 'string' || !/^[a-z]{2,3}(-[A-Za-z0-9]{2,4})?$/.test(l)))
        return fail(req, res, 400, 'bad_site', 'The languages are not valid.');
      await saveSite(site);
      return ok(req, res, { site: await getSite() });
    }));
    r.get('/admin/media', editor(async (req, res) => ok(req, res, { files: await listMedia() })));
    // the file is the body of the request (as it is, not a form): ?name=photo.jpg
    r.post('/admin/media/upload', editor(async (req, res) => {
      const data = req.locals.body;
      if (!data || !data.length) return fail(req, res, 400, 'empty', 'The file is empty (or bigger than the server takes).');
      const result = await saveMedia(q(req, 'name') || '', data);
      return 'error' in result ? fail(req, res, 400, result.error, result.message) : ok(req, res, result);
    }));
    // an import: a file under its own name (the pages point to it); one that is there stays
    r.post('/admin/media/put', editor(async (req, res) => {
      const data = req.locals.body;
      if (!data || !data.length) return fail(req, res, 400, 'empty', 'The file is empty (or bigger than the server takes).');
      const result = await putMedia(q(req, 'name') || '', data);
      return 'error' in result ? fail(req, res, 400, result.error, result.message) : ok(req, res, { exists: 'exists' in result });
    }));
    // the site in one file: ?parts=site,pages,collections,records,flows,media (a download)
    r.get('/admin/bundle', editor(async (req, res) => {
      const parts = (list(q(req, 'parts')) || BUNDLE_PARTS).filter((p): p is BundlePart => (BUNDLE_PARTS as string[]).includes(p));
      try {
        const text = JSON.stringify(await exportBundle(parts));
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="site-${new Date().toLocaleDateString('sv')}.cms.json"`,
          'Cache-Control': 'no-store',
        });
        res.end(text);
        return true;
      } catch (e) {
        if (e instanceof DataError) return fail(req, res, e.status, e.code, e.message);
        throw e;
      }
    }));
    // { bundle, replace, write } (write false: only checked)
    r.post('/admin/bundle/import', editor(async (req, res, user) => {
      const b = body(req);
      try {
        return ok(req, res, { result: await importBundle(b.bundle as CmsBundle, { replace: b.replace === true, write: b.write === true, user: user.name || user.id }) });
      } catch (e) {
        if (e instanceof DataError) return fail(req, res, e.status, e.code, e.message);
        throw e;
      }
    }));
    r.post('/admin/media/delete', editor(async (req, res) => ok(req, res, { done: await deleteMedia(String(body(req).name || '')) })));
    r.get('/admin/check-path', editor(async (req, res) => {
      const site = await getSite();
      const problem = checkPath(q(req, 'path') || '', site.langs);
      return ok(req, res, { problem });
    }));

    // ---- records of collections: visitors (/data, the rules of the collection) and editors (/admin/data, everything)
    const data = (prefix: string, whoOf: (req: ServerRequest, res: ServerResponse) => Promise<Who | null>) => {
      const handle = (fn: (req: ServerRequest, res: ServerResponse, def: CollectionDef, who: Who) => Promise<boolean>) =>
        route(async (req, res) => {
          const who = await whoOf(req, res);
          if (!who) return fail(req, res, 401, 'sign_in', 'Sign in to the admin first.');
          const def = await getCollection(String(q(req, 'c') || body(req).c || ''));
          if (!def) return fail(req, res, 404, 'no_collection', 'No such collection.');
          try {
            return await fn(req, res, def, who);
          } catch (e) {
            if (e instanceof DataError) return fail(req, res, e.status, e.code, e.message, e.errors ? { errors: e.errors } : {});
            throw e;
          }
        });
      // ?c=news&filter={"top":true}&sort=-id&limit=20&offset=0&fields=title,author&expand=author
      r.get(`${prefix}/list`, handle(async (req, res, def, who) =>
        ok(req, res, await listRecords(def, { filter: json(q(req, 'filter')), sort: list(q(req, 'sort')), limit: Number(q(req, 'limit')) || undefined, offset: Number(q(req, 'offset')) || 0, fields: list(q(req, 'fields')), expand: list(q(req, 'expand')) }, who))));
      r.get(`${prefix}/get`, handle(async (req, res, def, who) => {
        const item = await getRecord(def, Number(q(req, 'id')), who, list(q(req, 'expand')));
        return item ? ok(req, res, { item }) : fail(req, res, 404, 'no_record', 'No such record.');
      }));
      // { c, data }
      r.post(`${prefix}/create`, handle(async (req, res, def, who) => {
        if (!who.editor && tooMany(req)) return fail(req, res, 429, 'too_many', 'Too many at once. Try again in a minute.');
        return ok(req, res, { item: await createRecord(def, isObject(body(req).data) ? body(req).data : {}, who) });
      }));
      // { c, id, data }
      r.post(`${prefix}/update`, handle(async (req, res, def, who) => ok(req, res, { item: await updateRecord(def, Number(body(req).id), isObject(body(req).data) ? body(req).data : {}, who) })));
      r.post(`${prefix}/delete`, handle(async (req, res, def, who) => ok(req, res, { done: await deleteRecord(def, Number(body(req).id), who) })));
    };
    data('/data', async (req) => ({ user: await this.currentUser(req) }));
    data('/admin/data', async (req, res) => {
      const user = await this.canEdit(req, res);
      return user ? { user, editor: true } : null;
    });

    // ---- members (editors)
    r.get('/admin/members', editor(async (req, res) => {
      if (!members) return ok(req, res, { enabled: false, items: [], total: 0 });
      return ok(req, res, { enabled: true, ...(await listMembers({ q: q(req, 'q'), offset: Number(q(req, 'offset')) || 0, limit: Number(q(req, 'limit')) || 50 })) });
    }));
    r.post('/admin/member/save', editor(async (req, res) => {
      if (!members) return fail(req, res, 404, 'no_members', 'This site has no accounts.');
      try {
        return ok(req, res, { member: await saveMember(body(req)) });
      } catch (e) {
        return memberFail(req, res, e);
      }
    }));
    r.post('/admin/member/delete', editor(async (req, res) => {
      if (!members) return fail(req, res, 404, 'no_members', 'This site has no accounts.');
      try {
        await deleteMember(Number(body(req).id) || 0);
        return ok(req, res);
      } catch (e) {
        return memberFail(req, res, e);
      }
    }));

    // ---- collections (editors)
    const refusal = (req: ServerRequest, res: ServerResponse, e: unknown) => {
      if (e instanceof DataError) return fail(req, res, e.status, e.code, e.message, e.errors ? { errors: e.errors } : {});
      throw e;
    };
    r.get('/admin/collections', editor(async (req, res) => ok(req, res, { collections: await listCollections() })));
    // { def, rev } (rev 0: a new one)
    r.post('/admin/collection/save', editor(async (req, res, user) => {
      const b = body(req);
      if (!isObject(b.def) || typeof b.rev !== 'number') return fail(req, res, 400, 'bad_request', 'def and rev are needed.');
      try {
        return ok(req, res, { rev: await saveCollection(b.def as CollectionDef, b.rev, user.name || user.id) });
      } catch (e) {
        return refusal(req, res, e);
      }
    }));
    // { name, force? } (force: with its records)
    r.post('/admin/collection/delete', editor(async (req, res) => {
      const b = body(req);
      try {
        return ok(req, res, { done: await deleteCollection(String(b.name || ''), b.force === true) });
      } catch (e) {
        return refusal(req, res, e);
      }
    }));

    // the records as CSV: ?c=news&filter={…} (a download); import { c, csv, write } (write false: only checked)
    r.get('/admin/csv', editor(async (req, res, user) => {
      const def = await getCollection(String(q(req, 'c') || ''));
      if (!def) return fail(req, res, 404, 'no_collection', 'No such collection.');
      try {
        const text = await exportCsv(def, { user, editor: true }, json(q(req, 'filter')));
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${def.name}-${new Date().toLocaleDateString('sv')}.csv"`,
          'Cache-Control': 'no-store',
        });
        res.end(text);
        return true;
      } catch (e) {
        return refusal(req, res, e);
      }
    }));
    r.post('/admin/csv/import', editor(async (req, res, user) => {
      const b = body(req);
      const def = await getCollection(String(b.c || ''));
      if (!def) return fail(req, res, 404, 'no_collection', 'No such collection.');
      if (typeof b.csv !== 'string') return fail(req, res, 400, 'bad_request', 'csv is needed.');
      try {
        return ok(req, res, { result: await importCsv(def, b.csv, { user, editor: true }, b.write === true) });
      } catch (e) {
        return refusal(req, res, e);
      }
    }));

    // ---- flows: visitors run those of forms and buttons that their access allows; editors everything
    const flowFail = (req: ServerRequest, res: ServerResponse, e: unknown) => {
      if (e instanceof FlowError || e instanceof DataError) return fail(req, res, e.status, e.code, e.message, e.errors ? { errors: e.errors } : {});
      throw e;
    };
    // { flow, input, mode: 'check' | 'save' }
    r.post('/flow/run', route(async (req, res) => {
      const b = body(req);
      const def = await getFlow(String(b.flow || ''));
      if (!def) return fail(req, res, 404, 'no_flow', 'No such flow.');
      const user = await this.currentUser(req);
      const editorUser = def.access?.roles?.length ? null : await this.canEdit(req, res);
      const who: Who = editorUser ? { user: editorUser, editor: true } : { user };
      if (!mayRunFlow(def, who)) return fail(req, res, user ? 403 : 401, user ? 'forbidden' : 'sign_in', 'You may not run this.');
      const mode: RunMode = b.mode === 'check' ? 'check' : 'save';
      if (!who.editor && mode === 'save' && tooMany(req)) return fail(req, res, 429, 'too_many', 'Too many at once. Try again in a minute.');
      const r = await runFlow(def, { input: isObject(b.input) ? b.input : {}, mode, who, via: def.trigger.type });
      if (r.ok) return ok(req, res, { output: r.output ?? null });
      return fail(req, res, r.status && r.status < 500 ? r.status : 500, r.code || 'error', r.status && r.status < 500 ? r.message || '' : 'The flow failed.', r.errors ? { errors: r.errors } : {});
    }));
    // an outside service (a payment, another site): POST /api/cms/hook/<flow>?key=… (or the header X-Cms-Key); the body is the input.
    // A text answer is sent as text (some services want "success"), others as JSON.
    r.post('/hook', route(async (req, res) => {
      const url = String(req.locals.urlWithoutQuery || '');
      let name = '';
      try {
        name = decodeURIComponent(url.slice(url.lastIndexOf('/hook/') + 6));
      } catch {
        // a broken name
      }
      if (tooMany(req, hookCalls, HOOKS_A_MINUTE)) return fail(req, res, 429, 'too_many', 'Too many at once. Try again in a minute.');
      const def = name ? await getFlow(name) : undefined;
      const key = String(req.headers['x-cms-key'] || q(req, 'key') || '');
      // the same answer for no flow and a wrong key
      if (!def || def.trigger.type !== 'webhook' || !(await hookKeyIs(name, key))) return fail(req, res, 404, 'no_flow', 'No such flow.');
      const raw = req.locals.body ? req.locals.body.toString('utf8') : '';
      const query: { [k: string]: string } = {};
      req.locals.query?.forEach((v, k) => k !== 'key' && (query[k] = v));
      const r = await runFlow(def, {
        input: hookInput(req, raw), mode: 'save', who: { user: null }, via: 'webhook',
        trigger: { type: 'webhook', query, headers: hookHeaders(req), body: raw.length <= 256 * 1024 ? raw : undefined },
      });
      if (r.ok && typeof r.output === 'string') {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(r.output);
        return true;
      }
      if (r.ok) return ok(req, res, { output: r.output ?? null });
      return fail(req, res, r.status && r.status < 500 ? r.status : 500, r.code || 'error', r.status && r.status < 500 ? r.message || '' : 'The flow failed.', r.errors ? { errors: r.errors } : {});
    }));
    r.get('/admin/flows', editor(async (req, res) => ok(req, res, { flows: await listFlows() })));
    r.get('/admin/flow/actions', editor(async (req, res) => ok(req, res, { actions: actionInfos(), triggers: TRIGGERS, env: envNames() })));
    // { def, version } (version 0: a new one): a new version
    r.post('/admin/flow/save', editor(async (req, res, user) => {
      const b = body(req);
      if (!isObject(b.def) || typeof b.version !== 'number') return fail(req, res, 400, 'bad_request', 'def and version are needed.');
      try {
        return ok(req, res, { version: await saveFlow(b.def as FlowDef, b.version, user.name || user.id) });
      } catch (e) {
        return flowFail(req, res, e);
      }
    }));
    r.post('/admin/flow/delete', editor(async (req, res) => ok(req, res, { done: await deleteFlow(String(body(req).name || '')) })));
    // { def (saved or not), input, mode }: run by the editor, with each step's log
    r.post('/admin/flow/test', editor(async (req, res, user) => {
      const b = body(req);
      if (!isObject(b.def)) return fail(req, res, 400, 'bad_request', 'def is needed.');
      const def = b.def as FlowDef;
      const problems = problemsOf(def);
      if (problems.length) return fail(req, res, 400, 'bad_flow', 'The flow has problems.', { problems });
      const mode: RunMode = b.mode === 'init' || b.mode === 'check' ? b.mode : 'save';
      const r = await runFlow(def, { input: b.input ?? {}, mode, who: { user, editor: true }, via: 'test', trigger: b.trigger });
      return ok(req, res, { result: { ok: r.ok, output: r.output ?? null, code: r.code, message: r.message, errors: r.errors, step: r.step, steps: r.steps, runId: r.runId } });
    }));
    r.get('/admin/flow/runs', editor(async (req, res) =>
      ok(req, res, { runs: await listRuns(String(q(req, 'name') || ''), Number(q(req, 'limit')) || 50, Number(q(req, 'before')) || undefined) })));
    r.get('/admin/flow/run', editor(async (req, res) => {
      const run = await getRun(Number(q(req, 'id')));
      return run ? ok(req, res, { run }) : fail(req, res, 404, 'no_run', 'No such run.');
    }));
    r.get('/admin/flow/jobs', editor(async (req, res) => ok(req, res, { jobs: await listJobs(String(q(req, 'name') || ''), q(req, 'status')) })));
    // the key of a saved webhook flow (made the first time); rekey: a new one (the old stops working)
    r.get('/admin/flow/hook', editor(async (req, res) => {
      const name = String(q(req, 'name') || '');
      const def = await getFlow(name);
      if (!def || def.trigger.type !== 'webhook') return fail(req, res, 404, 'no_flow', 'No such webhook flow (save it first).');
      return ok(req, res, { key: await hookKey(name) });
    }));
    r.post('/admin/flow/rekey', editor(async (req, res) => {
      const name = String(body(req).name || '');
      const def = await getFlow(name);
      if (!def || def.trigger.type !== 'webhook') return fail(req, res, 404, 'no_flow', 'No such webhook flow (save it first).');
      return ok(req, res, { key: await hookKey(name, true) });
    }));
    // after /admin/flow/runs, /run, /jobs (a GET matches the first route it starts with)
    r.get('/admin/flow', editor(async (req, res) => {
      const name = String(q(req, 'name') || '');
      const v = Number(q(req, 'version')) || 0;
      const def = v ? await flowVersion(name, v) : await getFlow(name);
      if (!def) return fail(req, res, 404, 'no_flow', 'No such flow.');
      const all = await listFlows();
      return ok(req, res, { def, version: all.find((f) => f.name === name)?.version ?? 0, versions: await flowVersions(name), problems: problemsOf(def) });
    }));
    r.post('/admin/flow/retry', editor(async (req, res) => {
      try {
        return ok(req, res, { done: await retryJob(Number(body(req).id)) });
      } catch (e) {
        return flowFail(req, res, e);
      }
    }));

    r.use('*', route(async (req, res) => fail(req, res, 404, 'not_found', 'No such route.')));
  }

  public getRouter(): ApiRouter {
    return this.router;
  }
}
