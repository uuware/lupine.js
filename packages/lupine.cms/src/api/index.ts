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
import { adminApiHelper, adminAudit, ApiHelper, ApiRouter, checkAccessToken, getClientIp, IApiBase, ipLimitKey, isOwnOrigin, isTrustedProxyIp, MockServerResponse, parseFormData, ServerRequest, sharedLimit } from 'lupine.api';
import { accessOf, isObject, PageDoc, SiteInfo } from '../shared/model';
import { checkPath } from '../shared/routes';
import { checkSwatches } from '../shared/swatches';
import { addComment, deleteComment, editComment, listComments, setCommentStatus } from './comments';
import { listNotices, notify, readNotices } from './notices';
import { getPayment, mockPage, paymentProvider, qrPage, settlePayment } from './payments';
import { openLive, touch, waitForChange } from './live';
import { errorsOf, validateDoc } from '../shared/validate';
import { cmsText } from '../shared/i18n';
import { pickText } from '../shared/values';
import { adminMenuOf, CmsUser, resolveRoute } from './route';
import { keepPlans, planData, PlanQuery } from './page-plans';
import { menuAlone } from './menus';
import { AppPackQuery, appPackEntries } from './app-pack';
import {
  addApp,
  AppPackError,
  appPackApps,
  appPackFile,
  appPackFileAny,
  appPackReport,
  appPackUpdate,
  appPackVersion,
  buildAppPack,
  countDownload,
  deleteAppPack,
  mayChangePacks,
  noteEditor,
  packAdmins,
  planAppPack,
  putAppPack,
  releasePreview,
  rollbackAppPack,
  setAppPackKeep,
  setAppPackMin,
  setAppPackOptions,
  setPackAdmins,
  setPreviewCode,
  withdrawAppPack,
} from './app-packs';
import { NewPage, newPage, PageError, publishDoc, saveDoc } from './page-ops';
import { keyOf, mcpGet, mcpPost, saveBlockCatalog } from './mcp';
import { deleteMedia, isMediaName, listMedia, putMedia, saveMedia, sendMedia } from './media';
import { mediaPublicUrl, sendStored } from './media-store';
import { useCmsBackups } from './site-backup';
import { RateLimit } from './limits';
import { defineMediaUse } from './media-store';
import { cmsWebhook } from './webhooks';
import { pushPlatforms, registerDevice, removeDevice } from './push';
import { applyCollectionDraft, compareCollection, discardDraft, draftOf, planRebuild, saveCollectionDraft } from './collection-drafts';
import {
  createRecord, DataError, deleteCollection, grantOf, deleteRecord, getCollection, getRecord, listCollections, listRecords, saveCollection, tryRecord, updateRecord, Who,
} from './collections';
import type { CollectionDef } from '../shared/collections';
import type { FlowDef, RunMode } from '../shared/flows';
import { TRIGGERS } from '../shared/flows';
import {
  actionInfos, actionsReady, deleteFlow, envNames, FlowError, startFlowJobs, flowVersion, flowVersions, getFlow, getRun, hookFlows, hookKey, hookKeyIs, inRequest, listFlows, listJobs, listRuns, mayRunFlow,
  problemsOf, warningsOf, retryJob, runFlow, RunResult, saveFlow, setFlowServices, FlowServices, warningsNow,
} from './flows';
import './flow-actions';
import { csvParts, importCsv } from './csv';
import { checkTable, dropBackup, fixTable, listBackups, rebuildTable, restoreBackup } from './tables';
import { defineSmsSender, loginsOn, loginWith, loginWithPhone, newNonce, sendPhoneCode } from './member-login';
import {
  purchaseIdOf, changePassword, deleteMember, deleteOwnAccount, forgotPassword, listMembers, login, logout, memberOf, MemberError, MemberOptions, memberOptions, memberUser, register, resetPassword, saveMember, saveProfile, secondSignIn, setMemberOptions, useMemberAdmins, userOf } from './members';
import { appEnv, setSiteMail, siteMail } from './mail';
import { listPlugins, pluginsReady } from './plugins';
import { getRootFiles, rootFilesProblem, saveRootFiles } from './root-files';
import type { RootFile } from './root-files';
import { exportBundle, importBundle, resetToBundle, seedBundleIfEmpty } from './bundle';
import { CodeModuleError, codeModuleUse, codeModuleVersions, deleteCodeModule, getCodeModule, listCodeModules, saveCodeModule, setCodeModuleState } from './code-modules';
import type { CodeModuleDef } from '../shared/code-modules';
import { allSteps, deleteCodeStep, saveCodeStep, StepError, syncCodeSteps } from './code-steps';
import { makeModule, ModuleInput } from './module';
import { UPLOAD_MAX, uploadFits, uploadToField, uploadUndo } from './uploads';
import { startUploadClean } from './upload-clean';
import { sendPrivate } from './private-files';
import { HumanAction, isHuman } from './human';
import { seoRoutes } from './seo';
import {
  checkPackage,
  claimNew,
  currentPackage,
  deletePackage,
  exportPackage,
  forgetItem,
  listPackages,
  listTargets,
  PackageBundle,
  packageItems,
  packagesAt,
  releasePackage,
  releaseTo,
  saveTarget,
  savePackage,
  setCurrentPackage,
  setPackageOf,
} from './packages';
import { BUNDLE_PARTS, BundlePart, CmsBundle } from '../shared/bundle';
import {
  cancelSchedule, deletePage, getPage, getRevision, getSite, listPages, listRevisions, listSchedules, publishedSet, saveDraft, saveSite,
  ScheduleAction, seedIfEmpty, setSchedule, setSiteDefaults, unpublishPage,
} from './store';

export { defineData, flushViews } from './route';
export { memberOf, memberUser, listMembers, saveMember, useMemberAdmins, deleteMember, onMemberDeleted } from './members';
export { defineSmsSender, verifyIdToken, identitiesOf } from './member-login';
export { defineHumanCheck, turnstile } from './human';
export type { HumanCheck, HumanAction } from './human';
export type { SmsSender, LoginProvider } from './member-login';
export { appEnv, mimeOf, outboxMail, smtpMail } from './mail';
export type { SendMail } from './mail';
export { makeModule } from './module';
export { listPackages, packageItems, checkPackage, exportPackage, releasePackage, setPackageOf } from './packages';
export type { PackageBundle } from './packages';
export type { ModuleInput, ModulePart } from './module';
export { listCodeModules, saveCodeModule, setCodeModuleState } from './code-modules';
export type { CodeModuleDef, CodeModuleVersion, ModuleField } from '../shared/code-modules';
export { listCodeSteps, saveCodeStep, deleteCodeStep, cmsOf } from './code-steps';
export type { CmsStepApi } from './code-steps';
export type { CodeStep } from '../shared/flows';
export type { Member, MemberOptions } from './members';
export { listMedia, saveMedia, deleteMedia } from './media';
export { defineMediaStore, localMediaStore, mediaStore, mediaPublicUrl } from './media-store';
export type { MediaStore, StoredFile } from './media-store';
export type { MediaFile } from './media';
export type { CmsUser, DataContext, DataFunction } from './route';
export { getSite, listPages, getPage, publishPage, saveDraft, createPage, listSchedules, runSchedules } from './store';
export type { Schedule, ScheduleAction } from './store';
export { listCollections, getCollection, saveCollection, listRecords, getRecord, createRecord, updateRecord, deleteRecord, DataError, onRecord } from './collections';
export { notify, listNotices, readNotices } from './notices';
export { definePaymentProvider, createPayment, settlePayment, getPayment, paymentProvider, shownPayment } from './payments';
export type { PayContext, PayNotice } from './payments';
export { defineCmsWebhook } from './webhooks';
export { definePushSender, pushTo, registerDevice, removeDevice } from './push';
export type { CmsPushSender, PushPlatform } from './push';
export type { WebhookHandler, WebhookAnswer } from './webhooks';
export { changeMemberRoles } from './members';
export type { Payment, PaymentProvider, PaymentStatus } from './payments';
export { sitemapXml, rssXml, robotsTxt, cmsSeoRoutes, cmsRootRoutes } from './seo';
export { definePlugin, listPlugins, pluginsReady } from './plugins';
export type { CmsPlugin, PluginRouter } from './plugins';
export { getRootFiles, saveRootFiles } from './root-files';
export type { RootFile } from './root-files';
export { touch } from './live';
export { listComments, addComment } from './comments';
export type { Who, ListQuery, RecordEvent, RecordHook } from './collections';
export { defineAction, runFlow, getFlow, listFlows, saveFlow, FlowError, enqueue, runJobs } from './flows';
export { exportBundle, importBundle, resetToBundle, seedBundleIfEmpty } from './bundle';
export { cmsTestSite } from './testing';
export { splitSections, cleanText } from './text-sections';
export type { TextSection } from './text-sections';
export type { CmsTestSite } from './testing';
export type { CmsBundle, BundleResult, BundleItem } from '../shared/bundle';
export type { ActionDef, FlowContext, FlowServices, MailMessage, RunResult } from './flows';
export type { FlowDef, FlowStep, FlowTrigger, FlowInput } from '../shared/flows';
export type { CollectionDef, CollectionField, AccessRule, Filter } from '../shared/collections';

export interface CmsApiOptions {
  /** false: backups of the whole site (Admin › Backups) leave out the media and app packs of the CMS */
  backups?: boolean;
  /** the languages of the site, the default first (until they are set in the designer): ['zh', 'en'] */
  langs?: string[];
  /** other settings of a new site */
  site?: Partial<SiteInfo>;
  /**
   * Members: visitors sign up and sign in (/api/cms/member/...), editors give them roles (the designer: Members).
   * true, or { signup: false } (only editors add them), { roles: ['reader'] } (of a new member)
   */
  members?: boolean | MemberOptions;
  /**
   * Members with these roles sign in to the admin (/admin) with their email and password, as the app's admin (default
   * ['admin'] when there are members; false: none). An editor gives a member the role in Members.
   */
  memberAdmins?: string[] | false;
  /** the visitor's account, for pages that need one (access); default: the member signed in (members), or nobody */
  currentUser?: (req: ServerRequest) => Promise<CmsUser | null>;
  /** may edit pages; default: signed in to the admin of lupine.api (devadmin, or the app's admin) */
  canEdit?: (req: ServerRequest, res: ServerResponse) => Promise<CmsUser | null>;
  /** the pages of a new site (no page yet): published at the first request (samples: lupine.cms/templates) */
  seed?: () => { docs: PageDoc[]; site?: Partial<SiteInfo> };
  /** a new site (no page, collection or flow yet) from a file of an export (pages, collections, records, flows, media) */
  seedBundle?: () => CmsBundle | Promise<CmsBundle>;
  /** how the site sends mail (mail.send, codes to reset a password): the app's own; none: CMS_MAIL of the .env */
  mail?: FlowServices['mail'];
  /**
   * MCP for AI agents at /api/cms/mcp: they read and write pages, collections and flows with the key of lupine.api's
   * clients (a token of Access tokens, or DEV_ADMIN_USER:password). Default: on with NODE_ENV=development (as debug),
   * off otherwise; true: on in production too.
   */
  mcp?: boolean;
}

type Answer = { [key: string]: unknown };
const send = (req: ServerRequest, res: ServerResponse, answer: Answer, httpStatus = 200, cache = 'no-store') => {
  ApiHelper.sendJson(req, res, answer as any, httpStatus, { 'Cache-Control': cache });
  return true;
};
const ok = (req: ServerRequest, res: ServerResponse, data: Answer = {}) => {
  // what went wrong besides (a mail of the write): [{ code, message }]
  const warnings = warningsNow();
  return send(req, res, { status: 'ok', code: 'ok', message: 'OK.', ...data, ...(warnings.length ? { warnings } : {}) });
};
const fail = (req: ServerRequest, res: ServerResponse, httpStatus: number, code: string, message: string, data: Answer = {}) =>
  send(req, res, { status: 'error', code, message, ...data }, httpStatus);
/**
 * A flow that failed: what is wrong with the input is told, not what broke on the server; but a mail that didn't go out
 * is (mail_failed, no_mail): who sent the form must know that nobody got it. Editors see what the mail server said.
 */
const flowFailed = (req: ServerRequest, res: ServerResponse, r: RunResult, editor = false) => {
  const theirs = !!r.status && r.status < 500;
  const mail = r.code === 'mail_failed' || r.code === 'no_mail';
  const message = theirs ? r.message || '' : r.code === 'no_mail' ? "This site can't send mail." : mail ? r.message || '' : 'The flow failed.';
  return fail(req, res, theirs ? r.status! : 500, r.code || 'error', message, { ...(r.errors ? { errors: r.errors } : {}), ...(editor && r.detail ? { detail: r.detail } : {}) });
};
/** the honeypot of a form (_hp: a field people don't see) was filled: a bot; it is told ok and nothing is written */
const caught = (req: ServerRequest) => {
  const v = body(req)._hp;
  if (typeof v !== 'string' || !v.trim()) return false;
  return true;
};
const body = (req: ServerRequest): { [key: string]: any } => {
  const data = req.locals.json();
  return data && typeof data === 'object' && !Array.isArray(data) ? (data as { [key: string]: any }) : {};
};
/** live requests that wait, by address: more than this many are too many (a page has one; an office shares its address) */
const LIVE_PER_ADDRESS = 60;
const liveOf = new Map<string, number>();
/** the waiting live request of each page or app (its client id): a new one ends the one before */
const livePolls = new Map<string, { replaced: boolean }>();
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

/** records that visitors add (a form for everybody): at most this many a minute from one address */
const creates = new RateLimit(20);
// the address as the trusted proxies give it (CLIENT_IP_HEADER, TRUSTED_PROXY_HOPS), not a header anybody can send
// (an IPv6 one by its /64: a machine has all of them)
const tooMany = (req: ServerRequest, limit = creates) => limit.over(ipLimitKey(getClientIp(req as any)));
/**
 * pages and their data (/route, /page-data): at most this many a minute from one address, which an office or a phone
 * network may share. CMS_PAGES_PER_MINUTE: another number; 0: no limit (the proxy in front has one)
 */
const PAGES_A_MINUTE = 300;
let pageAsks: RateLimit | undefined;
const tooManyPages = (req: ServerRequest, res: ServerResponse) => {
  // (a page that the server renders asks for its data itself: the page was asked for once, and has to be whole)
  if (res instanceof MockServerResponse) return false;
  const set = Number(appEnv('CMS_PAGES_PER_MINUTE') ?? PAGES_A_MINUTE);
  const most = Number.isFinite(set) && set >= 0 ? set : PAGES_A_MINUTE;
  if (!most) return false;
  // the address of the proxy itself: it doesn't say whose request it is (no X-Real-IP), all visitors would be one
  const ip = getClientIp(req as any);
  if (!ip || isTrustedProxyIp(ip)) return false;
  if (pageAsks?.most !== most) pageAsks = new RateLimit(most);
  return tooMany(req, pageAsks);
};
/** forms that ask what is wrong before they are sent (a field left, a step of a form): at most this many a minute from one address */
const checks = new RateLimit(60);
/** calls of webhooks (services send bursts): at most this many a minute from one address */
const hookCalls = new RateLimit(120);
/** apps that ask for a newer pack: at most this many a minute from one address */
const packAsks = new RateLimit(120);
/** the exports running now: one at a time for a person */
const exporting = new Set<string>();
/** the records as CSV, sent while they are read; one export at a time for a person, 5 a minute (big ones cost the database) */
const sendCsv = async (req: ServerRequest, res: ServerResponse, def: CollectionDef, who: Who) => {
  const by = who.user?.id || ipLimitKey(getClientIp(req as any));
  if (exporting.has(by) || (await sharedLimit.over(`csv:${by}`, 5, 60))) throw new DataError(429, 'too_many', 'Too many exports at once. Try again in a minute.');
  exporting.add(by);
  try {
    const parts = csvParts(def, who, json(q(req, 'filter')));
    // (what is wrong is said before the file starts)
    let next = await parts.next();
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${def.name}-${new Date().toLocaleDateString('sv')}.csv"`,
      'Cache-Control': 'no-store',
    });
    while (!next.done && !res.destroyed) {
      if (!res.write(next.value)) await new Promise<void>((go) => (res.once('drain', go), res.once('close', go)));
      next = await parts.next();
    }
    res.end();
  } catch (e) {
    if (!res.headersSent) throw e;
    console.error(`cms csv ${def.name}: ${(e as Error)?.message || e}`);
    res.destroy();
  } finally {
    exporting.delete(by);
  }
  return true;
};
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

/** the checks of a session send nothing: for a check outside of a request of the admin (the visitor's account) */
const NO_RESPONSE = { headersSent: true, setHeader: () => undefined, getHeader: () => undefined, end: () => undefined, writeHead: () => undefined } as unknown as ServerResponse;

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
    if (options.backups !== false) useCmsBackups();
    defineMediaUse();
    const members = !!options.members;
    if (members) setMemberOptions(options.members === true ? {} : (options.members as MemberOptions));
    const appUser = options.currentUser;
    this.canEdit = options.canEdit || adminUser;
    // a member signed in, otherwise the app's account, otherwise the admin of lupine.api (devadmin, the app's admin:
    // the pages for admins, the admin's menu)
    const editorOf = this.canEdit;
    const asAdmin = async (req: ServerRequest) => editorOf(req, NO_RESPONSE).catch(() => null);
    const own = members ? async (req: ServerRequest) => (await memberUser(req)) || (appUser ? await appUser(req) : null) : appUser || (async () => null);
    this.currentUser = async (req) => (await own(req)) || (await asAdmin(req));
    if (members && options.memberAdmins !== false) useMemberAdmins(options.memberAdmins || ['admin']);
    // early, the database may not be open yet: a flow (actionsReady) loads them again before it runs
    void syncCodeSteps().catch(() => undefined);
    const r = this.router;
    const seed = options.seed;
    const seedBundle = options.seedBundle;
    setSiteMail(options.mail);
    if (options.mail) setFlowServices({ mail: siteMail() });
    hookFlows();
    startFlowJobs();
    startUploadClean();
    const route = (handler: (req: ServerRequest, res: ServerResponse) => Promise<boolean>) => async (req: ServerRequest, res: ServerResponse) => {
      try {
        if (seedBundle) await seedBundleIfEmpty(seedBundle);
        if (seed) await seedIfEmpty(seed);
        await pluginsReady();
        return await inRequest(() => handler(req, res));
      } catch (e: any) {
        console.error(`cms ${req.method} ${req.locals.urlWithoutQuery}: ${e?.stack || e?.message || e}`);
        if (!res.headersSent) fail(req, res, 500, 'server_error', 'Internal server error.');
        return true;
      }
    };
    // a POST from a page of another site (not in DOMAINS, CORS_HOSTS) is refused (the app's own filter may do it too)
    r.setFilter(async (req: ServerRequest, res: ServerResponse) => {
      const method = (req.method || 'GET').toUpperCase();
      if (method !== 'POST' || isOwnOrigin(req, { corsHosts: true })) return false;
      // its own key (Authorization: Bearer, an app or another site's page) and no cookies: nothing that the browser adds
      // by itself is in it, nothing to forge (a page of another site reads the answer only with CORS of the app)
      if (/^Bearer\s+\S/i.test(String(req.headers.authorization || '')) && !req.headers.cookie) return false;
      return fail(req, res, 403, 'forbidden_origin', 'Forbidden: invalid request origin.');
    });

    // ---- visitors

    r.get('/route', route(async (req, res) => {
      const draft = q(req, 'draft') === '1';
      if (draft && !(await this.canEdit(req, res))) return fail(req, res, 401, 'sign_in', 'Sign in to see drafts.');
      if (!draft && tooManyPages(req, res)) return fail(req, res, 429, 'too_many', 'Too many at once. Try again in a minute.');
      const { route: result, site, personal } = await resolveRoute({ path: q(req, 'path') || '/', id: q(req, 'id'), lang: q(req, 'lang'), draft }, req, this.currentUser);
      // public pages may be cached a little by browsers; drafts, pages for members and what depends on the account never
      const open = !draft && !personal && result.status === 200 && !(result.page && accessOf(result.page));
      return send(req, res, { status: 'ok', code: 'ok', message: 'OK.', route: result, site }, 200, open ? 'public, max-age=10' : 'no-store');
    }));
    // the data of a page of an app's pack, by the id of what the page needs (page-plans.ts: the site keeps it when the
    // pack is made): its data sources run with the visitor's rights
    r.post('/page-data', route(async (req, res) => {
      if (tooManyPages(req, res)) return fail(req, res, 429, 'too_many', 'Too many at once. Try again in a minute.');
      const got = await planData(body(req) as PlanQuery, req, this.currentUser);
      if (!got) return fail(req, res, 409, 'page_outdated', 'This page has changed: load the new one.');
      return ok(req, res, got);
    }));
    r.get('/site', route(async (req, res) => ok(req, res, { site: await getSite() })));
    // a menu of the site for the visitor (an app's own navigation): ?id=main&path=/en/news (the active item)&lang=
    r.get('/menu', route(async (req, res) => {
      const user = await this.currentUser(req);
      const { menu, panels } = await menuAlone(q(req, 'id') || '', { path: q(req, 'path'), lang: q(req, 'lang') }, user);
      if (!menu) return fail(req, res, 404, 'no_menu', 'No such menu.');
      return send(req, res, { status: 'ok', code: 'ok', message: 'OK.', menu, panels }, 200, user ? 'no-store' : 'public, max-age=10');
    }));
    // the uploaded files (their names never change: kept by browsers for a while)
    r.get('/media', route(async (req, res) => {
      const url = String(req.locals.urlWithoutQuery || '');
      let name = '';
      try {
        name = decodeURIComponent(url.slice(url.lastIndexOf('/media/') + 7));
      } catch {
        // a broken name
      }
      // MEDIA_PUBLIC_URL: the files are on a bucket or a CDN of their own (a page that names this address: sent there)
      const pub = mediaPublicUrl();
      if (pub && isMediaName(name)) {
        res.writeHead(301, { Location: `${pub}/${name}`, 'Cache-Control': 'public, max-age=31536000, immutable' });
        res.end();
        return true;
      }
      if (!(await sendMedia(req, res, name))) return fail(req, res, 404, 'no_file', 'No such file.');
      return true;
    }));

    // a private file of a record (private-files.ts): by its signed address only
    r.get('/file', route(async (req, res) => {
      const url = String(req.locals.urlWithoutQuery || '');
      let name = '';
      try {
        name = decodeURIComponent(url.slice(url.lastIndexOf('/file/') + 6));
      } catch {
        // a broken name
      }
      if (!(await sendPrivate(req, res, name))) return fail(req, res, 404, 'no_file', 'No such file, or its address has ended: load the page again.');
      return true;
    }));

    // ---- the packs of the apps (app-packs.ts): is there a newer one (?app=&have=&device=, preview=<code>: the newest
    // preview too, cannot=<version>: one the app couldn't read), and its file (Range: a download goes on where it stopped)
    r.get('/app/update', route(async (req, res) => {
      if (tooMany(req, packAsks)) return fail(req, res, 429, 'too_many', 'Too many at once. Try again in a minute.');
      try {
        const a = await appPackUpdate(q(req, 'app'), Number(q(req, 'have')) || 0, q(req, 'device') || undefined, {
          preview: q(req, 'preview') || undefined,
          cannot: Number(q(req, 'cannot')) || undefined,
          who: ipLimitKey(getClientIp(req)),
        });
        return send(req, res, { status: 'ok', code: 'ok', message: 'OK.', ...a }, 200, 'no-store');
      } catch (e) {
        if (e instanceof AppPackError) return fail(req, res, e.status, e.code, e.message);
        throw e;
      }
    }));
    r.get('/app/pack', route(async (req, res) => {
      const url = String(req.locals.urlWithoutQuery || '');
      const [app, version] = url.slice(url.lastIndexOf('/app/pack/') + 10).split('/');
      let name = '';
      try {
        name = decodeURIComponent(app || '');
      } catch {
        // a broken name
      }
      const found = await appPackFile(name, Number(version), { preview: q(req, 'preview'), who: ipLimitKey(getClientIp(req)) });
      if (!found) return fail(req, res, 404, 'no_pack', 'No such pack.');
      countDownload(name, Number(version), found.size, String(req.headers.range || ''));
      if (!(await sendStored(req, res, found.key, { contentType: 'application/octet-stream' }))) return fail(req, res, 404, 'no_pack', 'No such pack.');
      return true;
    }));

    // ---- members: sign up, sign in (a browser gets a cookie, an app the token), sign out, the account
    const memberFail = (req: ServerRequest, res: ServerResponse, e: unknown) => {
      if (e instanceof MemberError) return fail(req, res, e.status, e.code, e.message, { ...(e.errors ? { errors: e.errors } : {}), ...e.more });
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
    const person = async (req: ServerRequest, action: HumanAction) => {
      if (!(await isHuman(req, action))) throw new MemberError(403, 'not_human', 'Show that you are a person, then try again.');
    };
    r.get('/member/me', member(async (req, res) => {
      const m = await memberOf(req);
      return ok(req, res, { user: m ? userOf(m) : null, signup: memberOptions().signup, reset: !!siteMail(), logins: loginsOn(), ...(m ? { purchaseId: purchaseIdOf(m.id) } : {}) });
    }));
    r.post('/member/register', member(async (req, res) => {
      if (tooMany(req)) return fail(req, res, 429, 'too_many', 'Too many at once. Try again in a minute.');
      if (caught(req)) return ok(req, res, {});
      await person(req, 'register');
      return ok(req, res, await register(req, body(req)));
    }));
    r.post('/member/login', member(async (req, res) => ok(req, res, await login(req, body(req)))));
    // the code of the authenticator app after a sign-in without the password ({ step, code }; step: of the answer two_step)
    r.post('/member/two-step', member(async (req, res) => ok(req, res, await secondSignIn(req, body(req)))));
    r.post('/member/logout', member(async (req, res) => {
      await logout(req);
      return ok(req, res);
    }));
    r.post('/member/password', member(async (req, res) => ok(req, res, await changePassword(req, body(req)))));
    // a forgotten password: a code by mail ({ email, lang }), then { email, code, password, password2 }
    r.post('/member/forgot', member(async (req, res) => {
      if (caught(req)) return ok(req, res, {});
      await person(req, 'forgot');
      const b = body(req);
      const site = await getSite();
      const lang = typeof b.lang === 'string' && site.langs.some((l) => l.toLowerCase() === b.lang.toLowerCase()) ? b.lang : site.langs[0];
      return ok(req, res, await forgotPassword(req, b, lang));
    }));
    r.post('/member/reset', member(async (req, res) => ok(req, res, await resetPassword(req, body(req)))));
    r.post('/member/profile', member(async (req, res) => ok(req, res, await saveProfile(req, body(req)))));
    // the member deletes their own account ({ password }; an account without one: signed in a few minutes ago)
    r.post('/member/delete', member(async (req, res) => ok(req, res, await deleteOwnAccount(req, body(req)))));
    // another account: { provider: apple | google, token, nonce, name } or { provider: wechat | weapp | douyin, code }
    r.post('/member/external', member(async (req, res) => {
      if (tooMany(req)) return fail(req, res, 429, 'too_many', 'Too many at once. Try again in a minute.');
      return ok(req, res, await loginWith(req, body(req)));
    }));
    // a nonce for one sign-in with Apple, Google or WeChat (10 minutes, once): the app gives it to them, the token has it
    r.post('/member/nonce', member(async (req, res) => {
      if (tooMany(req)) return fail(req, res, 429, 'too_many', 'Too many at once. Try again in a minute.');
      return ok(req, res, { nonce: await newNonce() });
    }));
    // a phone: a code by SMS ({ phone, lang }), then { phone, code }
    r.post('/member/phone-code', member(async (req, res) => {
      if (caught(req)) return ok(req, res, {});
      await person(req, 'phone');
      const b = body(req);
      const site = await getSite();
      const lang = typeof b.lang === 'string' && site.langs.some((l) => l.toLowerCase() === b.lang.toLowerCase()) ? b.lang : site.langs[0];
      const name = (typeof site?.name === 'string' ? site.name : site?.name ? pickText(site.name, lang, site.langs?.[0] || lang) : '') || String(req.headers.host || '').split(':')[0];
      return ok(req, res, await sendPhoneCode(req, { ...b, lang }, (code, minutes) => cmsText('account.smsCode', '{code} is your code for {site}. It works for {minutes} minutes.', lang, { code, site: name, minutes })));
    }));
    r.post('/member/phone', member(async (req, res) => {
      if (tooMany(req)) return fail(req, res, 429, 'too_many', 'Too many at once. Try again in a minute.');
      return ok(req, res, await loginWithPhone(req, body(req)));
    }));

    // ---- editors

    const editor = (handler: (req: ServerRequest, res: ServerResponse, user: CmsUser) => Promise<boolean>) =>
      route(async (req, res) => {
        const user = await this.canEdit(req, res);
        if (!user) return fail(req, res, 401, 'sign_in', 'Sign in to the admin first.');
        editorHint(res);
        return handler(req, res, user);
      });

    r.get('/admin/me', editor(async (req, res, user) => ok(req, res, { user })));
    // a menu as the designer's canvas shows it (the drafts): ?id=main&lang=en&page=about&params={"id":"3"} (the item
    // of that page is active), or &path=/about
    r.get('/admin/menu/view', editor(async (req, res, user) => {
      let params: { [name: string]: string } | undefined;
      try {
        const p = JSON.parse(q(req, 'params') || '{}');
        if (isObject(p)) params = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, String(v)]));
      } catch {
        params = undefined;
      }
      const { menu, panels } = await menuAlone(q(req, 'id') || '', { path: q(req, 'path'), lang: q(req, 'lang'), draft: true, pageId: q(req, 'page') || undefined, params }, user);
      return menu ? ok(req, res, { menu, panels }) : fail(req, res, 404, 'no_menu', 'No such menu.');
    }));
    r.get('/admin/pages', editor(async (req, res) => {
      await publishedSet();
      return ok(req, res, { pages: await listPages(), site: await getSite(), schedules: await listSchedules() });
    }));
    r.get('/admin/page', editor(async (req, res) => {
      await publishedSet();
      const page = await getPage(q(req, 'id') || '');
      if (!page) return fail(req, res, 404, 'no_page', 'No such page.');
      const { published, ...rest } = page;
      return ok(req, res, { page: { ...rest, isPublished: !!published, changed: !!published && page.rev !== page.pub_rev }, schedules: await listSchedules(page.id) });
    }));
    const pageFail = (req: ServerRequest, res: ServerResponse, e: unknown) => {
      if (e instanceof PageError) return fail(req, res, e.status, e.code, e.message, e.data);
      throw e;
    };
    r.post('/admin/page/create', editor(async (req, res, user) => {
      try {
        const b = body(req) as NewPage;
        const doc = await newPage(b, user.name || user.id);
        // a copy stays in the draft area; something new goes to the package of new things
        if (!b.copyOf && !b.copy) await claimNew('page', doc.id);
        return ok(req, res, { page: await getPage(doc.id) });
      } catch (e) {
        return pageFail(req, res, e);
      }
    }));
    r.post('/admin/page/save', editor(async (req, res, user) => {
      const b = body(req);
      if (!isObject(b.doc) || typeof b.rev !== 'number') return fail(req, res, 400, 'bad_request', 'doc and rev are needed.');
      try {
        return ok(req, res, { rev: (await saveDoc(b.doc as PageDoc, b.rev, user.name || user.id)).rev });
      } catch (e) {
        return pageFail(req, res, e);
      }
    }));
    r.post('/admin/page/publish', editor(async (req, res, user) => {
      const b = body(req);
      try {
        return ok(req, res, { rev: await publishDoc(String(b.id || ''), typeof b.rev === 'number' ? b.rev : undefined, user.name || user.id, String(b.note || '')) });
      } catch (e) {
        return pageFail(req, res, e);
      }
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
    r.post('/admin/page/delete', editor(async (req, res) => {
      const id = String(body(req).id || '');
      const done = await deletePage(id);
      if (done) await forgetItem('page', id);
      return ok(req, res, { done });
    }));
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
    r.post('/admin/site/save', editor(async (req, res, user) => {
      const site = body(req).site as SiteInfo;
      // the code in the head of every page (scripts of analytics or ads): only devadmin changes it
      if (isObject(site) && !user.roles?.includes('devadmin')) {
        const head = (await getSite()).head;
        if (head) site.head = head;
        else delete site.head;
      }
      if (isObject(site) && site.head !== undefined && typeof site.head !== 'string') return fail(req, res, 400, 'bad_site', 'head: a text (html).');
      if (!isObject(site) || !Array.isArray(site.langs) || !site.langs.length || site.langs.some((l) => typeof l !== 'string' || !/^[a-z]{2,3}(-[A-Za-z0-9]{2,4})?$/.test(l)))
        return fail(req, res, 400, 'bad_site', 'The languages are not valid.');
      const wrong = checkSwatches(site);
      if (wrong) return fail(req, res, 400, 'bad_site', wrong);
      await saveSite(site);
      return ok(req, res, { site: await getSite() });
    }));
    // the text files at the root of the site (app-ads.txt …): .html ones only devadmin writes
    r.get('/admin/site/files', editor(async (req, res) => ok(req, res, { files: await getRootFiles() })));
    r.post('/admin/site/files/save', editor(async (req, res, user) => {
      const files = body(req).files;
      const code = !!user.roles?.includes('devadmin');
      const problem = rootFilesProblem(files, { code, old: await getRootFiles() });
      if (problem) return fail(req, res, 400, 'bad_files', problem);
      return ok(req, res, { files: await saveRootFiles(files as RootFile[], { code }) });
    }));
    // their names, for a static export (it asks for each one at the root)
    r.get('/files', route(async (req, res) => ok(req, res, { names: (await getRootFiles()).map((f) => f.name) })));
    r.get('/admin/plugins', editor(async (req, res) => ok(req, res, { plugins: listPlugins() })));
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
    // the site in one file: ?parts=site,pages,collections,records,flows,media (a download); a POST of
    // { parts, pages, collections, flows }: only those pages, collections and flows (lists too long for an address)
    const exported = editor(async (req, res) => {
      const b = req.method === 'POST' ? body(req) : {};
      const names = (v: unknown) => (Array.isArray(v) ? v.map(String) : undefined);
      const parts = ((Array.isArray(b.parts) ? b.parts.map(String) : list(q(req, 'parts'))) || BUNDLE_PARTS).filter((p): p is BundlePart => (BUNDLE_PARTS as string[]).includes(p));
      try {
        const text = JSON.stringify(await exportBundle(parts, { pages: names(b.pages), collections: names(b.collections), flows: names(b.flows) }));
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
    });
    // { bundle, replace, write } (write false: only checked)
    r.post('/admin/bundle/import', editor(async (req, res, user) => {
      const b = body(req);
      try {
        return ok(req, res, { result: await importBundle(b.bundle as CmsBundle, { replace: b.replace === true, write: b.write === true, user: user.name || user.id, code: user.roles?.includes('devadmin') }) });
      } catch (e) {
        if (e instanceof DataError) return fail(req, res, e.status, e.code, e.message);
        throw e;
      }
    }));
    // the default template of the app (seedBundle, or the pages of seed): is there one
    const defaultBundle = async (): Promise<CmsBundle | null> => {
      if (seedBundle) return seedBundle();
      if (seed) {
        const s = seed();
        return { lupineCms: 1, ...(s.site ? { site: { ...(await getSite()), ...s.site } } : {}), pages: s.docs.map((draft) => ({ draft, published: 'draft' as const })) };
      }
      return null;
    };
    r.get('/admin/bundle/reset', editor(async (req, res) => ok(req, res, { available: !!(seedBundle || seed) })));
    // { confirm: 'reset' }: everything deleted, then the default template (devadmin only; members stay)
    r.post('/admin/bundle/reset', editor(async (req, res, user) => {
      if (!user.roles?.includes('devadmin')) return fail(req, res, 403, 'devadmin_only', 'Only devadmin may do this.');
      if (body(req).confirm !== 'reset') return fail(req, res, 400, 'not_confirmed', 'Send confirm: "reset".');
      const bundle = await defaultBundle();
      if (!bundle) return fail(req, res, 404, 'no_template', 'This app has no default template (seedBundle).');
      try {
        return ok(req, res, { result: await resetToBundle(bundle, { user: user.name || user.id, code: true }) });
      } catch (e) {
        if (e instanceof DataError) return fail(req, res, e.status, e.code, e.message);
        throw e;
      }
    }));
    // after /admin/bundle/import and /reset: an address matches the first route that it starts with
    r.get('/admin/bundle', exported);
    r.post('/admin/bundle', exported);
    r.post('/admin/media/delete', editor(async (req, res) => ok(req, res, { done: await deleteMedia(String(body(req).name || '')) })));
    // the blocks and functions that the designer's canvas has (the server doesn't load the blocks): for agents (mcp.ts)
    r.post('/admin/blocks', editor(async (req, res) => {
      const b = body(req);
      if (!Array.isArray(b.schemas)) return fail(req, res, 400, 'bad_request', 'schemas are needed.');
      return ok(req, res, { changed: await saveBlockCatalog(b.schemas, Array.isArray(b.functions) ? b.functions : []) });
    }));
    // the pages of the admin's menu (Manage) that this account may open
    r.get('/admin/menu', editor(async (req, res, user) => ok(req, res, { items: await adminMenuOf(user) })));
    // a module: the collection, the visitors' and the admin's pages, their flows (ModuleInput)
    r.post('/admin/module/make', editor(async (req, res, user) => {
      const b = body(req) as ModuleInput;
      if (!b.collection || !b.base || !b.id) return fail(req, res, 400, 'bad_request', 'collection, base and id are needed.');
      try {
        const made = await makeModule(b, user.name || user.id);
        for (const part of made.parts) if (part.ok) await claimNew(part.kind, part.name);
        return ok(req, res, made);
      } catch (e) {
        if (e instanceof DataError) return fail(req, res, e.status, e.code, e.message);
        throw e;
      }
    }));
    // ---- packages (packages.ts): what is in each, the check, the export, releases
    const isDev = (user: CmsUser) => !!user.roles?.includes('devadmin');
    const devOnly = (req: ServerRequest, res: ServerResponse) => fail(req, res, 403, 'devadmin_only', 'Only devadmin may do this.');
    const pkgFail = (req: ServerRequest, res: ServerResponse, e: unknown) => {
      if (e instanceof DataError) return fail(req, res, e.status, e.code, e.message, (e.extra || {}) as Answer);
      throw e;
    };
    const pkgRoute = (fn: (req: ServerRequest, res: ServerResponse, user: CmsUser) => Promise<boolean>) =>
      editor(async (req, res, user) => {
        try {
          return await fn(req, res, user);
        } catch (e) {
          return pkgFail(req, res, e);
        }
      });
    // the packs of the apps: { apps: [{ app, min, latest, versions (devices), changes }] }
    const packRoute = (fn: (req: ServerRequest, res: ServerResponse, user: CmsUser) => Promise<boolean>) =>
      editor(async (req, res, user) => {
        try {
          return await fn(req, res, user);
        } catch (e) {
          if (e instanceof AppPackError) return fail(req, res, e.status, e.code, e.message);
          throw e;
        }
      });
    // ?app=&version=: its pages, what changed against the one before, its downloads by day
    r.get('/admin/app-packs/version', packRoute(async (req, res) => ok(req, res, await appPackVersion(q(req, 'app') || '', Number(q(req, 'version'))))));
    // ?app=&version=: its file
    r.get('/admin/app-packs/file', packRoute(async (req, res) => {
      const app = q(req, 'app') || '';
      const version = Number(q(req, 'version'));
      const key = await appPackFileAny(app, version);
      res.setHeader('Content-Disposition', `attachment; filename="${app}-${version}.lcp"`);
      if (!(await sendStored(req, res, key, { contentType: 'application/octet-stream' }))) return fail(req, res, 410, 'no_file', 'The file is not kept any more.');
      return true;
    }));
    // every editor sees them (after the routes under it: the router matches the start of the path); devadmin and the editors devadmin allows change them (packChange)
    r.get('/admin/app-packs', packRoute(async (req, res, user) => {
      await noteEditor(user);
      const may = await mayChangePacks(user);
      const devadmin = !!user.roles?.includes('devadmin');
      return ok(req, res, { apps: await Promise.all((await appPackApps()).map((a) => appPackReport(a, may))), mayChange: may, ...(devadmin ? { admins: await packAdmins() } : {}) });
    }));
    const packChange = (action: string, fn: (b: { [k: string]: any }, user: CmsUser, req: ServerRequest) => Promise<unknown>) =>
      packRoute(async (req, res, user) => {
        if (!(await mayChangePacks(user))) return fail(req, res, 403, 'not_pack_admin', 'Only devadmin and those devadmin allows may change the packs of the apps.');
        const b = body(req) as { [k: string]: any };
        const result = await fn(b, user, req);
        await adminAudit(req, `cms.app-pack.${action}`, { app: b.app, version: b.version ?? b.from }, user.name || user.id);
        return ok(req, res, { result, app: typeof b.app === 'string' && b.app ? await appPackReport(b.app, true) : undefined });
      });
    const by = (user: CmsUser) => user.name || user.id;
    // { app }: what a pack made now would be
    r.post('/admin/app-packs/plan', packRoute(async (req, res) => ok(req, res, { plan: await planAppPack(body(req).app) })));
    // { app, note, preview, must, confirmKey }
    r.post('/admin/app-packs/build', packChange('build', (b, user) => buildAppPack(b.app, by(user), { note: b.note, preview: b.preview === true, must: b.must === true, confirmKey: b.confirmKey === true })));
    // { app, from, withdraw: [versions], must, note, confirmKey }
    r.post('/admin/app-packs/rollback', packChange('rollback', (b, user) =>
      rollbackAppPack(b.app, Number(b.from), by(user), { withdraw: Array.isArray(b.withdraw) ? b.withdraw.map(Number) : [], must: b.must === true, note: b.note, confirmKey: b.confirmKey === true })));
    // { app, version, withdrawn }
    r.post('/admin/app-packs/withdraw', packChange('withdraw', (b) => withdrawAppPack(String(b.app || ''), Number(b.version), b.withdrawn !== false)));
    // { app, version }: a preview made the release
    r.post('/admin/app-packs/release-preview', packChange('release-preview', (b) => releasePreview(String(b.app || ''), Number(b.version))));
    // { app, version }: its file deleted
    r.post('/admin/app-packs/delete', packChange('delete', (b, user) => deleteAppPack(String(b.app || ''), Number(b.version), by(user))));
    // { app, min }
    r.post('/admin/app-packs/min', packChange('min', (b) => setAppPackMin(String(b.app || ''), Number(b.min) || 0)));
    // { app, code }: the preview code ('' none)
    r.post('/admin/app-packs/preview-code', packChange('preview-code', (b) => setPreviewCode(String(b.app || ''), String(b.code || '').trim())));
    // { app, options, keep }
    r.post('/admin/app-packs/options', packChange('options', async (b) => {
      if (isObject(b.options)) await setAppPackOptions(b.app, b.options);
      if (b.keep !== undefined) await setAppPackKeep(String(b.app || ''), Number(b.keep));
      return true;
    }));
    // { app, options }: a new app
    r.post('/admin/app-packs/add', packChange('add', (b) => addApp(b.app, isObject(b.options) ? b.options : {})));
    // a pack file (base64), as lupine-cms app-pack release does: { app, data, confirmKey }
    // (only devadmin: those who may release make the packs from the pages of the site; a file comes from anywhere)
    r.post('/admin/app-packs/put', packChange('put', (b, user) => {
      if (!user.roles?.includes('devadmin')) throw new AppPackError(403, 'devadmin_only', 'Only devadmin may upload a pack file. Build it here instead.');
      return putAppPack(b.app, Buffer.from(String(b.data || ''), 'base64'), by(user), { how: 'file', confirmKey: b.confirmKey === true });
    }));
    // devadmin: { ids } who may change packs
    r.post('/admin/app-packs/admins', packRoute(async (req, res, user) => {
      if (!user.roles?.includes('devadmin')) return fail(req, res, 403, 'devadmin_only', 'Only devadmin may do this.');
      const b = body(req);
      const a = await setPackAdmins(Array.isArray(b.ids) ? b.ids.map(String) : []);
      await adminAudit(req, 'cms.app-pack.admins', { ids: a.admins }, user.name || user.id);
      return ok(req, res, { admins: a });
    }));
    r.get('/admin/packages', pkgRoute(async (req, res) =>
      ok(req, res, { packages: await listPackages(), items: await packageItems(), current: await currentPackage(), targets: await listTargets() })));
    // { package, isNew }
    r.post('/admin/package/save', pkgRoute(async (req, res, user) => ok(req, res, { package: await savePackage(body(req).package as any, user.name || user.id, body(req).isNew === true) })));
    r.post('/admin/package/delete', pkgRoute(async (req, res) => ok(req, res, { done: await deletePackage(String(body(req).name || '')) })));
    // { items: [{ kind, name }], package (null: the draft area) }
    r.post('/admin/package/move', pkgRoute(async (req, res) => {
      const b = body(req);
      if (!Array.isArray(b.items)) return fail(req, res, 400, 'bad_request', 'items are needed.');
      return ok(req, res, { done: await setPackageOf(b.items as any, typeof b.package === 'string' && b.package ? b.package : null) });
    }));
    r.post('/admin/package/current', pkgRoute(async (req, res) => ok(req, res, { current: await setCurrentPackage(String(body(req).name || '')) })));
    r.get('/admin/package/check', pkgRoute(async (req, res) => ok(req, res, { check: await checkPackage(String(q(req, 'name') || '')) })));
    r.get('/admin/package/export', pkgRoute(async (req, res) => {
      const b = await exportPackage(String(q(req, 'name') || ''));
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${b.package.name}-${b.package.version.replace(/[^\w.-]/g, '_')}.cms.json"`,
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify(b));
      return true;
    }));
    // a package file released on this site: { bundle, write } (the media sent first: admin/media/put)
    r.post('/admin/package/import', pkgRoute(async (req, res, user) => {
      const b = body(req);
      return ok(req, res, { result: await releasePackage(b.bundle as PackageBundle, { write: b.write === true, user: user.name || user.id, code: user.roles?.includes('devadmin') }) });
    }));
    // where releases go: { target: { name, url, key }, remove }
    // (devadmin only: a target holds a key of another site, and the server asks its address)
    r.post('/admin/package/targets', pkgRoute(async (req, res, user) => {
      if (!isDev(user)) return devOnly(req, res);
      const b = body(req);
      return ok(req, res, { targets: await saveTarget(b.target as any, b.remove === true) });
    }));
    r.get('/admin/package/target', pkgRoute(async (req, res, user) => !isDev(user) ? devOnly(req, res) : ok(req, res, { packages: await packagesAt(String(q(req, 'name') || '')) })));
    // { name, target, write }: compared on the target (write false), or released there
    r.post('/admin/package/release', pkgRoute(async (req, res, user) => {
      if (!isDev(user)) return devOnly(req, res);
      const b = body(req);
      return ok(req, res, { result: await releaseTo(String(b.name || ''), String(b.target || ''), b.write === true) });
    }));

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
            if (e instanceof DataError) return fail(req, res, e.status, e.code, e.message, { ...(e.extra || {}), ...(e.errors ? { errors: e.errors } : {}) });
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
        if (!who.editor && caught(req)) return ok(req, res, { item: {} });
        if (!who.editor && !who.user && !(await isHuman(req, 'form'))) return fail(req, res, 403, 'not_human', 'Show that you are a person, then try again.');
        return ok(req, res, { item: await createRecord(def, isObject(body(req).data) ? body(req).data : {}, who) });
      }));
      // { c, id, data, base? } (base: its updated_at when it was opened: refused when it was saved after that)
      r.post(`${prefix}/update`, handle(async (req, res, def, who) => {
        const b = body(req);
        if (!who.editor && tooMany(req, checks)) return fail(req, res, 429, 'too_many', 'Too many at once. Try again in a minute.');
        return ok(req, res, { item: await updateRecord(def, Number(b.id), isObject(b.data) ? b.data : {}, who, typeof b.base === 'string' ? b.base : undefined) });
      }));
      // { c, id?, data }: what would be wrong with it ({ errors }); nothing is written
      r.post(`${prefix}/check`, handle(async (req, res, def, who) => {
        const b = body(req);
        if (!who.editor && tooMany(req, checks)) return fail(req, res, 429, 'too_many', 'Too many at once. Try again in a minute.');
        return ok(req, res, { errors: await tryRecord(def, isObject(b.data) ? b.data : {}, who, Number(b.id) || undefined) });
      }));
      r.post(`${prefix}/delete`, handle(async (req, res, def, who) => {
        if (!who.editor && tooMany(req, checks)) return fail(req, res, 429, 'too_many', 'Too many at once. Try again in a minute.');
        return ok(req, res, { done: await deleteRecord(def, Number(body(req).id), who) });
      }));
      // ?c=&filter= : the records as CSV, by the rules of export (a member: their own, the fields it allows)
      r.get(`${prefix}/csv`, handle(async (req, res, def, who) => {
        return sendCsv(req, res, def, who);
      }));
    };
    data('/data', async (req) => ({ user: await this.currentUser(req) }));

    // ---- comments on records (comments.ts): ?c=&id= (the record), the rules of the collection's comments
    const commentRoute = (fn: (req: ServerRequest, res: ServerResponse, def: CollectionDef, who: Who) => Promise<boolean>) =>
      route(async (req, res) => {
        const def = await getCollection(String(q(req, 'c') || body(req).c || ''));
        if (!def) return fail(req, res, 404, 'no_collection', 'No such collection.');
        try {
          return await fn(req, res, def, { user: await this.currentUser(req) });
        } catch (e) {
          if (e instanceof DataError) return fail(req, res, e.status, e.code, e.message, e.errors ? { errors: e.errors } : undefined);
          throw e;
        }
      });
    r.get('/comments', commentRoute(async (req, res, def, who) => ok(req, res, await listComments(def, Number(q(req, 'id')), who, { limit: Number(q(req, 'limit')) || undefined, before: Number(q(req, 'before')) || undefined }))));
    r.post('/comment/edit', commentRoute(async (req, res, def, who) => ok(req, res, { item: await editComment(def, Number(body(req).comment), body(req).body, who) })));
    r.post('/comment/delete', commentRoute(async (req, res, def, who) => ok(req, res, { done: await deleteComment(def, Number(body(req).comment), who) })));
    r.post('/comment/status', commentRoute(async (req, res, def, who) => ok(req, res, { done: await setCommentStatus(def, Number(body(req).comment), body(req).status, who, { lang: body(req).lang }) })));
    // { c, id, body, rating?, parent?, lang? } (after /comment/…: the router takes the first route whose path starts the address)
    r.post('/comment', commentRoute(async (req, res, def, who) => {
      const b = body(req);
      return ok(req, res, { item: await addComment(def, Number(b.id), b, who, { lang: typeof b.lang === 'string' ? b.lang : undefined }) });
    }));

    // ---- notices of the member who asks (notices.ts)
    r.get('/notices', route(async (req, res) => {
      const user = await this.currentUser(req);
      if (!user) return fail(req, res, 401, 'sign_in', 'Sign in first.');
      return ok(req, res, await listNotices(user.id, { limit: q(req, 'limit') === '0' ? 0 : Number(q(req, 'limit')) || undefined, before: Number(q(req, 'before')) || undefined, lang: q(req, 'lang') || undefined }));
    }));
    // { ids? } (none: all)
    r.post('/notices/read', route(async (req, res) => {
      const user = await this.currentUser(req);
      if (!user) return fail(req, res, 401, 'sign_in', 'Sign in first.');
      const ids = body(req).ids;
      return ok(req, res, { done: await readNotices(user.id, Array.isArray(ids) ? ids : undefined) });
    }));

    // ---- push (push.ts): the app's device token { platform, token, app?, lang? }; the member signed in owns it
    // { token }: a device that signs out, or turns push off (before /push/device: the router matches the start of a path)
    r.post('/push/device/remove', route(async (req, res) => {
      await removeDevice(String(body(req).token || ''));
      return ok(req, res, { done: true });
    }));
    r.post('/push/device', route(async (req, res) => {
      if (tooMany(req)) return fail(req, res, 429, 'too_many', 'Too many at once. Try again in a minute.');
      const b = body(req);
      const user = await this.currentUser(req);
      const member = user && /^m\d+$/.test(user.id) ? Number(user.id.slice(1)) : null;
      try {
        await registerDevice({ platform: b.platform, token: b.token, member, app: b.app, lang: b.lang });
      } catch (e: any) {
        return fail(req, res, 400, 'bad_device', e?.message || 'Not a device.');
      }
      return ok(req, res, { member: member ? `m${member}` : null, platforms: pushPlatforms() });
    }));

    // ---- live (live.ts): ?names=task,comment:task,$notice&since={"task":3} → { changes } when one grew (or after 25 s)
    r.get('/live', route(async (req, res) => {
      const user = await this.currentUser(req);
      const who: Who = { user };
      const asked = String(q(req, 'names') || '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 20);
      // the names they may follow: collections they may list or get, their comments, their own notices
      const names: [string, string][] = [];
      for (const a of asked) {
        if (a === '$notice') {
          if (user) names.push([a, `notice:${user.id}`]);
          continue;
        }
        // a record that the page read by its secret: its signed name
        const own = a.includes('.') ? await openLive(a) : null;
        if (own) {
          names.push([a, own]);
          continue;
        }
        const coll = a.startsWith('comment:') ? a.slice(8) : a;
        const def = await getCollection(coll);
        if (def && (grantOf(def, 'list', who) || grantOf(def, 'get', who)) && (a === coll || def.comments)) names.push([a, a]);
      }
      // nothing to wait for: said at once (a wait would only hold the connection)
      if (!names.length) return fail(req, res, 403, 'nothing_to_follow', 'Nothing of it may be followed.');
      const address = ipLimitKey(getClientIp(req as any));
      if ((liveOf.get(address) || 0) >= LIVE_PER_ADDRESS || req.locals.longPoll?.() === false) return fail(req, res, 429, 'too_many', 'Too many at once. Try again in a minute.');
      let since: { [k: string]: number } = {};
      try {
        since = JSON.parse(String(q(req, 'since') || '{}')) || {};
      } catch {
        since = {};
      }
      let gone = false;
      req.on?.('close', () => (gone = true));
      // the same page or app asks again (other names): the request that waited ends now (its connection is free)
      const client = String(q(req, 'client') || '');
      const mine = { replaced: false };
      if (/^[A-Za-z0-9]{8,40}$/.test(client)) {
        const before = livePolls.get(client);
        if (before) before.replaced = true;
        livePolls.set(client, mine);
      }
      const inner = Object.fromEntries(names.filter(([a]) => typeof since[a] === 'number').map(([a, n]) => [n, Number(since[a])]));
      liveOf.set(address, (liveOf.get(address) || 0) + 1);
      let now: { [name: string]: number };
      try {
        now = await waitForChange(names.map(([, n]) => n), inner, Number(q(req, 'wait')) || undefined, () => gone || mine.replaced);
      } finally {
        const left = (liveOf.get(address) || 1) - 1;
        if (left > 0) liveOf.set(address, left);
        else liveOf.delete(address);
        if (livePolls.get(client) === mine) livePolls.delete(client);
      }
      return ok(req, res, { changes: Object.fromEntries(names.map(([a, n]) => [a, now[n]])) });
    }));

    // a picture or a file into a field (uploads.ts): ?c=<collection>&f=<field>, a form post (its part file, as
    // formUpload of lupine.native.components sends it) or the bytes alone (&name=<file name>) → { url, name, size }
    const uploads = new RateLimit(30);
    r.post('/upload', route(async (req, res) => {
      if (tooMany(req, uploads)) return fail(req, res, 429, 'too_many', 'Too many uploads: wait a minute.');
      const def = await getCollection(String(q(req, 'c') || ''));
      if (!def) return fail(req, res, 404, 'no_collection', 'No such collection.');
      let filename = String(q(req, 'name') || '');
      let data: Buffer | undefined = req.locals.body;
      if (String(req.headers['content-type'] || '').startsWith('multipart/form-data')) {
        try {
          const form = await parseFormData(req as any, req.locals.body || Buffer.alloc(0), { allowAllMimeTypes: true, maxFileSize: UPLOAD_MAX, maxBodySize: 5 * 1024 * 1024 });
          const file = form.files.file || Object.values(form.files)[0];
          filename = file?.filename || filename;
          data = file?.data;
        } catch (e) {
          return fail(req, res, 400, 'bad_form', (e as Error)?.message || 'Not a form.');
        }
      }
      const user = await this.currentUser(req);
      const by = user ? user.id : ipLimitKey(getClientIp(req as any));
      const size = data?.length || 0;
      if (!(await uploadFits(by, size))) return fail(req, res, 429, 'too_many', 'Too many uploads today.');
      // (an editor in the designer: any field)
      const ed = await this.canEdit(req, NO_RESPONSE).catch(() => null);
      const r2 = await uploadToField(def, String(q(req, 'f') || ''), filename, data, ed ? { user: ed, editor: true } : { user });
      if (!('url' in r2)) uploadUndo(by, size);
      return 'url' in r2 ? ok(req, res, { ...r2 }) : fail(req, res, r2.status, r2.code, r2.message);
    }));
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
      if (e instanceof DataError) return fail(req, res, e.status, e.code, e.message, { ...(e.extra || {}), ...(e.errors ? { errors: e.errors } : {}) });
      throw e;
    };
    // each with its draft (saved, not yet applied to the table) and what of it waits
    r.get('/admin/collections', editor(async (req, res) => {
      const list = await listCollections();
      return ok(req, res, { collections: await Promise.all(list.map(async (c) => ({ ...c, draft: (await draftOf(c.name)) || undefined }))) });
    }));
    // { def, rev } (rev 0: a new one); draft: Save of the designer (the table is not changed: Apply; collection-drafts.ts)
    r.post('/admin/collection/save', editor(async (req, res, user) => {
      const b = body(req);
      if (!isObject(b.def) || typeof b.rev !== 'number') return fail(req, res, 400, 'bad_request', 'def and rev are needed.');
      try {
        const renames = isObject(b.renames) ? (b.renames as { [to: string]: string }) : undefined;
        if (b.rev === 0) await claimNew('collection', String((b.def as CollectionDef).name || ''));
        if (b.draft === true) return ok(req, res, await saveCollectionDraft(b.def as CollectionDef, b.rev, user.name || user.id, renames));
        const rev = await saveCollection(b.def as CollectionDef, b.rev, user.name || user.id, { renames, keep: b.keep === true });
        // what the table didn't follow (keep): the differences to see in the Table tab
        const def = await getCollection((b.def as CollectionDef).name);
        const differences = b.keep === true && def ? (await checkTable(def)).problems.length : 0;
        return ok(req, res, { rev, differences });
      } catch (e) {
        return refusal(req, res, e);
      }
    }));
    // { name, rev, force?, rebuild? }: the table follows the saved definition (force: also what loses data, the table
    // backed up first; rebuild: rebuilt by it, backed up)
    r.post('/admin/collection/apply', editor(async (req, res, user) => {
      const b = body(req);
      if (typeof b.rev !== 'number') return fail(req, res, 400, 'bad_request', 'name and rev are needed.');
      try {
        return ok(req, res, await applyCollectionDraft(String(b.name || ''), b.rev, user.name || user.id, b.force === true, b.rebuild === true));
      } catch (e) {
        return refusal(req, res, e);
      }
    }));
    // { name }: the draft goes (the applied definition stays)
    r.post('/admin/collection/discard', editor(async (req, res) => ok(req, res, { done: await discardDraft(String(body(req).name || '')) })));
    // { def, renames }: the table against a definition being edited
    r.post('/admin/collection/compare', editor(async (req, res) => {
      const b = body(req);
      try {
        return ok(req, res, { check: await compareCollection(b.def as CollectionDef, isObject(b.renames) ? (b.renames as { [to: string]: string }) : {}) });
      } catch (e) {
        return refusal(req, res, e);
      }
    }));
    // the table against the definition: ?c= ; { c } fix: the changes that lose nothing; { c } rebuild (?plan: what it does)
    r.get('/admin/collection/table', editor(async (req, res) => {
      const def = await getCollection(String(q(req, 'c') || ''));
      if (!def) return fail(req, res, 404, 'no_collection', 'No such collection.');
      try {
        return ok(req, res, { check: await checkTable(def), backups: await listBackups(def.name) });
      } catch (e) {
        return refusal(req, res, e);
      }
    }));
    r.post('/admin/collection/table', editor(async (req, res) => {
      const b = body(req);
      const def = await getCollection(String(b.c || ''));
      if (!def) return fail(req, res, 404, 'no_collection', 'No such collection.');
      try {
        if (b.action === 'fix') return ok(req, res, { check: await fixTable(def) });
        if (b.action === 'plan') return ok(req, res, { plan: await planRebuild(def.name) });
        // a rebuild: the name typed again
        if (b.action === 'rebuild') {
          if (b.confirm !== def.name) return fail(req, res, 400, 'confirm', 'Type the name of the collection to rebuild its table.');
          return ok(req, res, { done: await rebuildTable(def) });
        }
        if (b.action === 'restore') return ok(req, res, { done: await restoreBackup(def, String(b.backup || '')) });
        if (b.action === 'drop') return ok(req, res, { done: await dropBackup(def.name, String(b.backup || '')) });
        return fail(req, res, 400, 'bad_request', 'action: fix, plan, rebuild, restore or drop.');
      } catch (e) {
        return refusal(req, res, e);
      }
    }));
    // { name, force? } (force: with its records)
    r.post('/admin/collection/delete', editor(async (req, res) => {
      const b = body(req);
      try {
        const done = await deleteCollection(String(b.name || ''), b.force === true);
        if (done) await forgetItem('collection', String(b.name || ''));
        return ok(req, res, { done });
      } catch (e) {
        return refusal(req, res, e);
      }
    }));

    // the records as CSV: ?c=news&filter={…} (a download); import { c, csv, write } (write false: only checked)
    r.get('/admin/csv', editor(async (req, res, user) => {
      const def = await getCollection(String(q(req, 'c') || ''));
      if (!def) return fail(req, res, 404, 'no_collection', 'No such collection.');
      try {
        return await sendCsv(req, res, def, { user, editor: true });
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
      if (e instanceof FlowError || e instanceof DataError) return fail(req, res, e.status, e.code, e.message, { ...(e.extra || {}), ...(e.errors ? { errors: e.errors } : {}) });
      throw e;
    };
    // { flow, input, mode: 'check' | 'save' }
    // ---- releases from another site (its Packages › Release, or lupine-cms release): with a key of this site, as
    // deploys of lupine-build and MCP have it (Authorization: Bearer <key>): a token of its Access tokens page, or
    // <DEV_ADMIN_USER>:<password>. Wrong keys count as failed logins of the client (they lock it out for a while).
    const releaseCalls = new RateLimit(120);
    const released = (fn: (req: ServerRequest, res: ServerResponse) => Promise<boolean>) =>
      route(async (req, res) => {
        if (tooMany(req, releaseCalls)) return fail(req, res, 429, 'too_many', 'Too many requests: wait a minute.');
        const access = await checkAccessToken(req, keyOf(req));
        if (access === 'locked') return fail(req, res, 429, 'locked', 'Too many wrong keys from here: wait a while.');
        if (access !== 'ok') return fail(req, res, 403, 'bad_key', "The key is not this site's (a token of its Access tokens page, or <DEV_ADMIN_USER>:<password>).");
        try {
          return await fn(req, res);
        } catch (e) {
          return pkgFail(req, res, e);
        }
      });
    r.get('/release/packages', released(async (req, res) => ok(req, res, { packages: await listPackages() })));
    r.post('/release/media', released(async (req, res) => {
      const b = body(req);
      const name = String(b.name || '');
      if (!isMediaName(name) || typeof b.data !== 'string') return fail(req, res, 400, 'bad_request', 'name and data (base64) are needed.');
      const r2 = await putMedia(name, Buffer.from(b.data, 'base64'));
      if ('error' in r2) return fail(req, res, 400, 'bad_media', r2.message);
      return ok(req, res, { done: true });
    }));
    // a pack released (lupine-cms app-pack release): { app, data (base64) }
    // { app, data (base64), must: apps with an older pack load this one at once (min) }
    r.post('/release/app-pack/put', released(async (req, res) => {
      const b = body(req);
      try {
        const version = await putAppPack(b.app, Buffer.from(String(b.data || ''), 'base64'), 'release', { how: 'cli', note: typeof b.note === 'string' ? b.note : undefined, preview: b.preview === true });
        if (b.must === true && b.preview !== true) await setAppPackMin(String(b.app), version.version);
        return ok(req, res, { version, must: b.must === true });
      } catch (e) {
        if (e instanceof AppPackError) return fail(req, res, e.status, e.code, e.message);
        throw e;
      }
    }));
    const releasedPack = (fn: (b: { [k: string]: any }) => Promise<unknown>) =>
      released(async (req, res) => {
        try {
          return ok(req, res, { result: await fn(body(req) as { [k: string]: any }) });
        } catch (e) {
          if (e instanceof AppPackError) return fail(req, res, e.status, e.code, e.message);
          throw e;
        }
      });
    // { app }: its versions (lupine-cms app-pack list)
    r.post('/release/app-pack/list', releasedPack((b) => appPackReport(String(b.app || ''), true)));
    // { app, to, withdraw, must, keyChange } (lupine-cms app-pack rollback)
    r.post('/release/app-pack/rollback', releasedPack((b) =>
      rollbackAppPack(b.app, Number(b.to), 'release', { withdraw: Array.isArray(b.withdraw) ? b.withdraw.map(Number) : [], must: b.must === true, confirmKey: b.keyChange === true })));
    // the pages of a pack of an app (lupine-cms app-pack build; after the routes under it): { app, version, include, exclude, langs }
    // the options are kept for the packs made in the designer
    r.post('/release/app-pack', released(async (req, res) => {
      const b = body(req) as AppPackQuery;
      if (typeof b.app === 'string' && /^[A-Za-z0-9._-]{1,60}$/.test(b.app)) await setAppPackOptions(b.app, b);
      const made = await appPackEntries(b);
      await keepPlans(made.plans);
      const { plans, ...answer } = made;
      return ok(req, res, { ...answer });
    }));
    r.post('/release', released(async (req, res) => {
      const b = body(req);
      return ok(req, res, { result: await releasePackage(b.bundle as PackageBundle, { write: b.write === true, user: 'release', code: true }) });
    }));

    r.post('/flow/run', route(async (req, res) => {
      const b = body(req);
      const def = await getFlow(String(b.flow || ''));
      if (!def) return fail(req, res, 404, 'no_flow', 'No such flow.');
      const user = await this.currentUser(req);
      const editorUser = def.access?.roles?.length ? null : await this.canEdit(req, res);
      const who: Who = editorUser ? { user: editorUser, editor: true } : { user };
      if (!mayRunFlow(def, who)) return fail(req, res, user ? 403 : 401, user ? 'forbidden' : 'sign_in', 'You may not run this.');
      const mode: RunMode = b.mode === 'check' ? 'check' : 'save';
      if (!who.editor && mode === 'save' && caught(req)) return ok(req, res, { output: null });
      if (!who.editor && (mode === 'save' ? tooMany(req) : tooMany(req, checks))) return fail(req, res, 429, 'too_many', 'Too many at once. Try again in a minute.');
      if (!user && !who.editor && mode === 'save' && !(await isHuman(req, 'form'))) return fail(req, res, 403, 'not_human', 'Show that you are a person, then try again.');
      const r = await runFlow(def, { input: isObject(b.input) ? b.input : {}, mode, who, via: def.trigger.type });
      if (r.ok) return ok(req, res, { output: r.output ?? null });
      return flowFailed(req, res, r, who.editor);
    }));
    // an outside service (a payment, another site): POST /api/cms/hook/<flow>?key=… (or the header X-Cms-Key); the body is the input.
    // A hook of code (defineCmsWebhook) of that name comes first.
    // A text answer is sent as text (some services want "success"), others as JSON.
    r.post('/hook', route(async (req, res) => {
      const url = String(req.locals.urlWithoutQuery || '');
      let name = '';
      try {
        name = decodeURIComponent(url.slice(url.lastIndexOf('/hook/') + 6));
      } catch {
        // a broken name
      }
      if (tooMany(req, hookCalls)) return fail(req, res, 429, 'too_many', 'Too many at once. Try again in a minute.');
      // one of code (webhooks.ts: lupine.cms/revenuecat, the app's): it checks the call itself
      const handler = name ? cmsWebhook(name) : undefined;
      if (handler) {
        const a = await handler(req);
        res.writeHead(a.status || 200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify(a.body ?? { ok: (a.status || 200) < 400 }));
        return true;
      }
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
      return flowFailed(req, res, r);
    }));
    // ---- payments (payments.ts): the page of the mock provider, the calls of a provider, how one went
    const mockOn = () => paymentProvider()?.name === 'mock';
    r.get('/pay/mock', route(async (req, res) => {
      const p = mockOn() ? await getPayment(String(q(req, 't') || '')) : null;
      if (!p || p.provider !== 'mock') return fail(req, res, 404, 'no_payment', 'No such payment.');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(mockPage(p));
      return true;
    }));
    // { t, result: paid | failed | cancelled }: { back } (where the payer goes)
    r.post('/pay/mock', route(async (req, res) => {
      const b = body(req);
      const p = mockOn() ? await getPayment(String(b.t || '')) : null;
      if (!p || p.provider !== 'mock') return fail(req, res, 404, 'no_payment', 'No such payment.');
      const status = b.result === 'paid' || b.result === 'failed' || b.result === 'cancelled' ? b.result : null;
      if (!status) return fail(req, res, 400, 'bad_result', 'paid, failed or cancelled.');
      const after = await settlePayment(p.token, status);
      return ok(req, res, { status: after?.status, back: p.back });
    }));
    // the code to scan of a payment (WeChat Native pay), and how a payment goes (?t=: its secret)
    r.get('/pay/qr', route(async (req, res) => {
      const p = await getPayment(String(q(req, 't') || ''));
      if (!p || !String(p.provider_ref || '').startsWith('qr:')) return fail(req, res, 404, 'no_payment', 'No such payment.');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(qrPage(p));
      return true;
    }));
    r.get('/pay/status', route(async (req, res) => {
      const p = await getPayment(String(q(req, 't') || ''));
      if (!p) return fail(req, res, 404, 'no_payment', 'No such payment.');
      return ok(req, res, { status: p.status, back: p.status === 'paid' ? p.back : null });
    }));
    r.post('/pay/notify', route(async (req, res) => {
      const url = String(req.locals.urlWithoutQuery || '');
      const name = url.slice(url.lastIndexOf('/notify/') + 8);
      const provider = paymentProvider(name);
      if (!provider?.notify) return fail(req, res, 404, 'no_provider', 'No such provider.');
      const said = await provider.notify(req);
      if (!said) return fail(req, res, 400, 'bad_notify', 'Not a call of the provider.');
      if (!('ignore' in said)) {
        const p = await getPayment(said.token);
        if (!p || p.provider !== name) return fail(req, res, 404, 'no_payment', 'No such payment.');
        // the provider's amount must be the payment's
        const cents = Math.round(p.amount * 100);
        if ((said.amount !== undefined && said.amount !== cents) || (said.currency && said.currency.toUpperCase() !== p.currency)) {
          console.error(`[lupine.cms] payment ${p.id}: ${name} said ${said.amount} ${said.currency || ''}, not ${cents} ${p.currency}`);
          return fail(req, res, 400, 'bad_amount', 'Not the amount of the payment.');
        }
        await settlePayment(p.token, said.status, said.ref);
      }
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(said.answer ?? 'ok');
      return true;
    }));
    r.get('/admin/flows', editor(async (req, res) => ok(req, res, { flows: await listFlows() })));
    r.get('/admin/flow/actions', editor(async (req, res) => {
      await actionsReady();
      return ok(req, res, { actions: actionInfos(), triggers: TRIGGERS, env: envNames() });
    }));

    // ---- steps of code (devadmin): Site › Steps
    const devadmin = (handler: (req: ServerRequest, res: ServerResponse, user: CmsUser) => Promise<boolean>) =>
      editor(async (req, res, user) => {
        if (!user.roles?.includes('devadmin')) return fail(req, res, 403, 'devadmin_only', 'Only devadmin may do this.');
        try {
          return await handler(req, res, user);
        } catch (e) {
          if (e instanceof StepError) return fail(req, res, e.status, e.code, e.message, e.extra || {});
          throw e;
        }
      });
    // ---- code modules (code-modules.ts): whoever makes pages chooses one and fills in its parameters; only devadmin
    // sees and writes the html
    r.get('/admin/code-modules', editor(async (req, res, user) => {
      const used = await codeModuleUse();
      const modules = (await listCodeModules()).map(async (m) => ({
        id: m.id,
        versions: (await codeModuleVersions(m.id)).map(({ html, ...v }) => v),
        used: used.filter((u) => u.id === m.id).map(({ id, ...u }) => u),
      }));
      return ok(req, res, { modules: await Promise.all(modules), mayWrite: !!user.roles?.includes('devadmin') });
    }));
    const moduleFail = (req: ServerRequest, res: ServerResponse, e: unknown) => {
      if (e instanceof CodeModuleError) return fail(req, res, e.status, e.code, e.message, e.extra);
      throw e;
    };
    // { module: { id, label, hint, fields, html, minHeight }, base (the version it was opened with; 0: a new one) }
    r.post('/admin/code-module/save', devadmin(async (req, res, user) => {
      const b = body(req);
      try {
        const module = await saveCodeModule(b.module as CodeModuleDef, user.name || user.id, typeof b.base === 'number' ? b.base : undefined);
        if (module.version === 1) await claimNew('module', module.id);
        await adminAudit(req, 'cms.code-module.save', { id: module.id, version: module.version }, user.name || user.id);
        return ok(req, res, { module });
      } catch (e) {
        return moduleFail(req, res, e);
      }
    }));
    // { id, version, replacedBy | off }: another version stands in for it, nothing is shown, or (neither) it is shown again
    r.post('/admin/code-module/state', devadmin(async (req, res, user) => {
      const b = body(req);
      try {
        const by = Number(b.replacedBy) || undefined;
        await setCodeModuleState(String(b.id || ''), Number(b.version), { off: b.off === true, replacedBy: by });
        await adminAudit(req, 'cms.code-module.state', { id: b.id, version: b.version, ...(b.off === true ? { off: true } : {}), ...(by ? { replacedBy: by } : {}) }, user.name || user.id);
        return ok(req, res, { done: true });
      } catch (e) {
        return moduleFail(req, res, e);
      }
    }));
    // html=…: the preview of the editor, as a page without an origin (its scripts can't reach the site or its cookies)
    r.post('/admin/code-module/preview', devadmin(async (req, res) => {
      const html = new URLSearchParams((req.locals.body || Buffer.alloc(0)).toString('utf8')).get('html') || '';
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "sandbox allow-scripts; frame-ancestors 'self'" });
      res.end(html);
      return true;
    }));
    r.post('/admin/code-module/delete', devadmin(async (req, res, user) => {
      const id = String(body(req).id || '');
      const pages = [...new Set((await codeModuleUse()).filter((u) => u.id === id).map((u) => u.page))];
      if (pages.length) return fail(req, res, 409, 'in_use', `These pages show it: ${pages.slice(0, 10).join(', ')}.`, { pages });
      const done = await deleteCodeModule(id);
      if (done) await forgetItem('module', id);
      await adminAudit(req, 'cms.code-module.delete', { id }, user.name || user.id);
      return ok(req, res, { done });
    }));
    r.get('/admin/code-module', devadmin(async (req, res) => {
      const m = await getCodeModule(q(req, 'id') || '', Number(q(req, 'v')) || (await codeModuleVersions(q(req, 'id') || ''))[0]?.version || 0);
      return m ? ok(req, res, { module: m }) : fail(req, res, 404, 'no_module', 'No such code module.');
    }));
    r.get('/admin/steps', editor(async (req, res, user) => ok(req, res, { steps: await allSteps(isDev(user)), mayWrite: isDev(user) })));
    // { step, oldType? }
    r.post('/admin/step/save', devadmin(async (req, res, user) => {
      const b = body(req);
      if (!isObject(b.step)) return fail(req, res, 400, 'bad_request', 'step is needed.');
      const oldType = typeof b.oldType === 'string' ? b.oldType : undefined;
      const step = await saveCodeStep(b.step as any, user.name || user.id, oldType, typeof b.base === 'string' ? b.base : undefined);
      if (oldType && oldType !== step.type) await forgetItem('step', oldType, step.type);
      else if (!oldType) await claimNew('step', step.type);
      return ok(req, res, { step });
    }));
    r.post('/admin/step/delete', devadmin(async (req, res) => {
      const type = String(body(req).type || '');
      const done = await deleteCodeStep(type);
      if (done) await forgetItem('step', type);
      return ok(req, res, { done });
    }));
    // { def, version } (version 0: a new one): a new version
    r.post('/admin/flow/save', editor(async (req, res, user) => {
      const b = body(req);
      if (!isObject(b.def) || typeof b.version !== 'number') return fail(req, res, 400, 'bad_request', 'def and version are needed.');
      try {
        const version = await saveFlow(b.def as FlowDef, b.version, user.name || user.id);
        if (b.version === 0) await claimNew('flow', String((b.def as FlowDef).name || ''));
        return ok(req, res, { version, warnings: warningsOf(b.def as FlowDef) });
      } catch (e) {
        return flowFail(req, res, e);
      }
    }));
    r.post('/admin/flow/delete', editor(async (req, res) => {
      const name = String(body(req).name || '');
      const done = await deleteFlow(name);
      if (done !== false) await forgetItem('flow', name);
      return ok(req, res, { done });
    }));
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

    // ---- AI agents (MCP): their own key (Authorization: Bearer …), not the admin's cookie
    if (options.mcp ?? process.env.NODE_ENV === 'development') {
      r.post('/mcp', route(mcpPost));
      r.get('/mcp', route(mcpGet));
    }

    // ---- for search engines: /sitemap.xml, /rss.xml, /robots.txt (cmsSeoRoutes puts them at the root of the site)
    seoRoutes(r, route);

    r.use('*', route(async (req, res) => fail(req, res, 404, 'not_found', 'No such route.')));
  }

  public getRouter(): ApiRouter {
    return this.router;
  }
}
