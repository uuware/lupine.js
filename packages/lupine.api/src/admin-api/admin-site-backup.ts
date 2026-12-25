import crypto from 'crypto';
import * as fs from 'fs/promises';
import { createReadStream } from 'fs';
import path from 'path';
import { ServerResponse } from 'http';
import { pipeline } from 'stream/promises';
import { ApiHelper, ApiRouter, FsUtils, IApiBase, ServerRequest, adminApiHelper, apiCache, isHttpsRequest, langHelper, loginGuard } from 'lupine.api';
import { BadRequestException, HttpException, NotFoundException } from '../shared/http-exceptions';
import { adminAudit } from './admin-audit';
import { checkAccessToken } from './admin-access-token';
import { sharedLimit } from '../api/shared-limit';
import {
  SITE_NAME,
  backupDir,
  siteBackupRunning,
  backupFolders,
  backupTargets,
  fetchFromTarget,
  getRun,
  getSchedule,
  listRuns,
  restoreSiteBackup,
  runSiteBackup,
  setSchedule,
  lastBackupMs,
  BACKUP_MESSAGES,
} from './site-backup';

const MAX_UPLOAD = 50 * 1024 * 1024 * 1024;
const OAUTH_PATH = '/api/admin/site-backup/oauth';
const OAUTH_COOKIE = '_backup_connect';
const OAUTH_MINUTES = 15;

/** the key of a client (lupine-backup): Authorization: Bearer <a token of Access tokens, or DEV_ADMIN_USER:password> */
const keyOf = (req: ServerRequest) => {
  const h = String(req.headers['authorization'] || '');
  return h.startsWith('Bearer ') ? h.slice(7).trim() : '';
};

/** the signed-in dev admin, or a client with the key */
export const needDevAdminOrKey = async (req: ServerRequest, res: ServerResponse) => {
  const key = keyOf(req);
  if (key) {
    const access = await checkAccessToken(req, key);
    if (access === 'ok') {
      (req.locals as any).backupBy = 'key';
      return false;
    }
    if (access === 'locked') {
      loginGuard.sendLocked(req, res);
      return true;
    }
  } else if (await adminApiHelper.getDevAdminFromCookie(req, res, true)) {
    (req.locals as any).backupBy = 'admin';
    return false;
  }
  ApiHelper.sendJson(req, res, { status: 'error', message: langHelper.getLang('shared:permission_denied') });
  return true;
};

const originOf = (req: ServerRequest) => {
  return `${isHttpsRequest(req) ? 'https' : 'http'}://${req.headers.host}`;
};
/** the address that is registered at the cloud drive (its redirect URI) */
export const redirectUri = (req: ServerRequest) => (process.env.BACKUP_OAUTH_REDIRECT || '').trim() || originOf(req) + OAUTH_PATH;

/** Backups of the whole site (site-backup.ts): now, on a schedule, to targets; restore. */
export class AdminSiteBackup implements IApiBase {
  protected router = new ApiRouter();

  constructor() {
    this.router.use('/state', this.state.bind(this));
    this.router.post('/schedule', this.schedule.bind(this));
    this.router.post('/make', this.make.bind(this));
    this.router.use('/run', this.run.bind(this));
    this.router.post('/list', this.list.bind(this));
    this.router.post('/test', this.test.bind(this));
    this.router.post('/fetch', this.fetch.bind(this));
    this.router.post('/remove', this.remove.bind(this));
    this.router.get('/download', this.download.bind(this));
    this.router.post('/upload', this.upload.bind(this));
    this.router.post('/restore', this.restore.bind(this));
    this.router.post('/connect', this.connect.bind(this));
    this.router.post('/disconnect', this.disconnect.bind(this));
  }

  public getRouter(): ApiRouter {
    return this.router;
  }

  private body(req: ServerRequest): any {
    const data = req.locals.json();
    if (!data || Array.isArray(data)) throw new BadRequestException(langHelper.getLang('shared:wrong_data'));
    return data;
  }

  private async target(name: unknown) {
    const t = (await backupTargets()).find((x) => x.name === name);
    if (!t) throw new BadRequestException('Unknown target: ' + name);
    return t;
  }

  private name(name: unknown) {
    if (typeof name !== 'string' || !SITE_NAME.test(name)) throw new BadRequestException('Not a backup of a site');
    return name;
  }

  async state(req: ServerRequest, res: ServerResponse) {
    const targets = [];
    for (const t of await backupTargets()) {
      targets.push({ name: t.name, label: t.label || t.name, missing: t.ready ? await t.ready().catch((e) => String(e?.message || e)) : null, connect: !!t.connect, sendOnly: !!t.sendOnly });
    }
    return ApiHelper.sendJson(req, res, {
      status: 'ok',
      app: apiCache.getAppName(),
      db: apiCache.getDb()?.type || 'none',
      folders: backupFolders(),
      schedule: await getSchedule(),
      targets,
      runs: (await listRuns()).slice(0, 20) as any,
      running: await siteBackupRunning(),
      lastMs: await lastBackupMs(),
      defaultMessages: BACKUP_MESSAGES,
    });
  }

  async schedule(req: ServerRequest, res: ServerResponse) {
    try {
      const schedule = await setSchedule(this.body(req));
      await adminAudit(req, 'site-backup.schedule', schedule);
      return ApiHelper.sendJson(req, res, { status: 'ok', schedule });
    } catch (e: any) {
      throw e instanceof HttpException ? e : new BadRequestException(e?.message);
    }
  }

  // { targets?, wait?, offline?, messages? }: the run (status running when not waiting); offline and messages: as the
  // schedule says when not given
  async make(req: ServerRequest, res: ServerResponse) {
    const data: any = req.locals.json() || {};
    try {
      const run = await runSiteBackup({
        by: (req.locals as any).backupBy || 'admin',
        targets: Array.isArray(data.targets) ? data.targets.map(String) : undefined,
        wait: !!data.wait,
        offline: typeof data.offline === 'boolean' ? data.offline : undefined,
        messages: data.messages && typeof data.messages === 'object' ? data.messages : undefined,
      });
      await adminAudit(req, 'site-backup.make', { id: run.id, targets: data.targets, offline: run.offline || false });
      return ApiHelper.sendJson(req, res, { status: 'ok', run: run as any });
    } catch (e: any) {
      throw new BadRequestException(e?.message);
    }
  }

  async run(req: ServerRequest, res: ServerResponse) {
    const id = req.locals.query.get('id') || (req.locals.json() as any)?.id;
    const run = typeof id === 'string' && (await getRun(id));
    if (!run) throw new NotFoundException('No such run');
    return ApiHelper.sendJson(req, res, { status: 'ok', run: run as any, running: await siteBackupRunning() });
  }

  async list(req: ServerRequest, res: ServerResponse) {
    const t = await this.target(this.body(req).target);
    try {
      const rows = (await t.list()).filter((e) => SITE_NAME.test(e.name)).sort((a, b) => (a.name < b.name ? 1 : -1));
      return ApiHelper.sendJson(req, res, { status: 'ok', rows });
    } catch (e: any) {
      throw new BadRequestException(`${t.label || t.name}: ${e?.message || e}`);
    }
  }

  // writes, lists and removes a small file
  async test(req: ServerRequest, res: ServerResponse) {
    const t = await this.target(this.body(req).target);
    const name = `.lupine-test-${Date.now()}.txt`;
    const file = path.join(backupDir(), name);
    try {
      const missing = t.ready ? await t.ready() : null;
      if (missing) throw new Error(missing);
      await fs.mkdir(backupDir(), { recursive: true, mode: 0o700 });
      await fs.writeFile(file, 'lupine backup test\n');
      await t.put(name, file, (await fs.stat(file)).size);
      // (a mail is only sent)
      const count = t.sendOnly ? undefined : (await t.list()).length;
      await t.remove(name);
      return ApiHelper.sendJson(req, res, { status: 'ok', ...(count === undefined ? {} : { count }) });
    } catch (e: any) {
      throw new BadRequestException(`${t.label || t.name}: ${e?.message || e}`);
    } finally {
      await fs.rm(file, { force: true });
    }
  }

  // { target, name }: copied into the folder backups
  async fetch(req: ServerRequest, res: ServerResponse) {
    const data = this.body(req);
    try {
      await fetchFromTarget((await this.target(data.target)).name, this.name(data.name));
      await adminAudit(req, 'site-backup.fetch', { target: data.target, name: data.name });
      return ApiHelper.sendJson(req, res, { status: 'ok' });
    } catch (e: any) {
      throw e instanceof HttpException ? e : new BadRequestException(e?.message);
    }
  }

  async remove(req: ServerRequest, res: ServerResponse) {
    const data = this.body(req);
    const t = await this.target(data.target);
    await t.remove(this.name(data.name));
    await adminAudit(req, 'site-backup.remove', { target: t.name, name: data.name });
    return ApiHelper.sendJson(req, res, { status: 'ok' });
  }

  // ?name=[&target=]: from the folder backups; with a key (lupine-backup) fetched from the target first. A page of the
  // admin asks for that itself (POST /fetch): a GET changes nothing
  async download(req: ServerRequest, res: ServerResponse) {
    const name = this.name(req.locals.query.get('name'));
    const target = req.locals.query.get('target') || 'local';
    let file: string;
    if (target !== 'local' && (req.locals as any).backupBy !== 'key') throw new BadRequestException('POST /site-backup/fetch first');
    try {
      file = await fetchFromTarget((await this.target(target)).name, name);
    } catch (e: any) {
      throw new NotFoundException(e?.message || 'Not found');
    }
    const st = await fs.stat(file).catch(() => null);
    if (!st?.isFile()) throw new NotFoundException('Not found');
    await adminAudit(req, 'site-backup.download', { name, target });
    res.writeHead(200, {
      'Content-Type': 'application/gzip',
      'Content-Disposition': `attachment; filename="${name}"`,
      'Content-Length': st.size,
      'Cache-Control': 'no-store',
    });
    await pipeline(createReadStream(file), res);
    return true;
  }

  // ?name=&offset=&total=, the body a part of the file (lupine-backup restore <file>); the last part makes it a backup
  async upload(req: ServerRequest, res: ServerResponse) {
    const q = req.locals.query;
    const name = this.name(q.get('name'));
    const offset = Number(q.get('offset'));
    const total = Number(q.get('total'));
    const data = req.locals.body as Buffer;
    if (!Number.isInteger(offset) || !Number.isInteger(total) || offset < 0 || total <= 0 || total > MAX_UPLOAD || !data?.length || offset + data.length > total) {
      throw new BadRequestException(langHelper.getLang('shared:wrong_data'));
    }
    const file = path.join(backupDir(), name);
    const part = path.join(backupDir(), `.${name}.uploading`);
    await fs.mkdir(backupDir(), { recursive: true, mode: 0o700 });
    if (offset === 0) {
      if (await FsUtils.pathExist(file)) return ApiHelper.sendJson(req, res, { status: 'ok', exists: true });
      await fs.writeFile(part, data, { mode: 0o600 });
    } else {
      const st = await fs.stat(part).catch(() => null);
      if (!st || st.size !== offset) throw new BadRequestException(`Expected the part at ${st?.size ?? 0}`);
      await fs.appendFile(part, data);
    }
    if (offset + data.length === total) {
      await fs.rename(part, file);
      await adminAudit(req, 'site-backup.upload', { name, size: total });
    }
    return ApiHelper.sendJson(req, res, { status: 'ok' });
  }

  // { name, confirm: 'REPLACE', target?, wait? }
  async restore(req: ServerRequest, res: ServerResponse) {
    const data = this.body(req);
    if (data.confirm !== 'REPLACE') throw new BadRequestException('Please confirm with "REPLACE"');
    const name = this.name(data.name);
    try {
      if (data.target && data.target !== 'local') await fetchFromTarget((await this.target(data.target)).name, name);
      const run = await restoreSiteBackup(name, { by: (req.locals as any).backupBy || 'admin', wait: !!data.wait });
      await adminAudit(req, 'site-backup.restore', { name, id: run.id });
      return ApiHelper.sendJson(req, res, { status: 'ok', run: run as any });
    } catch (e: any) {
      throw e instanceof HttpException ? e : new BadRequestException(e?.message);
    }
  }

  // { target }: the address to sign in at (the account of the cloud drive)
  async connect(req: ServerRequest, res: ServerResponse) {
    const t = await this.target(this.body(req).target);
    if (!t.connect) throw new BadRequestException(t.name + ' needs no sign-in');
    // once, and in this browser: the cookie comes back with the answer (unless that goes to another host of the server,
    // BACKUP_OAUTH_REDIRECT), so that nobody can have the backups go to an account of theirs with a state they found
    const once = crypto.randomBytes(16).toString('base64url');
    const bound = new URL(redirectUri(req)).host === req.headers.host;
    const state = adminApiHelper.encryptJson({ target: t.name, once, bound, until: Date.now() + OAUTH_MINUTES * 60 * 1000, back: String(req.headers.referer || '') });
    if (!state) throw new BadRequestException('DEV_CRYPTO_KEY is needed');
    if (bound) req.locals.setCookie(OAUTH_COOKIE, once, { expireDays: OAUTH_MINUTES / 1440, path: OAUTH_PATH, httpOnly: true, secure: isHttpsRequest(req), sameSite: 'lax' });
    return ApiHelper.sendJson(req, res, { status: 'ok', url: t.connect.authorizeUrl(redirectUri(req), state), redirectUri: redirectUri(req) });
  }

  async disconnect(req: ServerRequest, res: ServerResponse) {
    const t = await this.target(this.body(req).target);
    await t.connect?.disconnect();
    await adminAudit(req, 'site-backup.disconnect', { target: t.name });
    return ApiHelper.sendJson(req, res, { status: 'ok' });
  }
}

/**
 * The address the cloud drive sends the admin back to (?code=&state=): no cookie comes along (it is set SameSite
 * strict), the state says that the admin asked for it (made by connect, encrypted, 15 minutes, once), and the cookie of
 * connect that it was in this browser.
 */
export const siteBackupOAuth = async (req: ServerRequest, res: ServerResponse) => {
  const q = req.locals.query;
  const state = adminApiHelper.decryptJson((q.get('state') || '').replace(/ /g, '+'));
  const page = (title: string, text: string) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
    const back = state?.back && /^https?:\/\//.test(state.back) ? `<p><a href="${esc(state.back)}">Back to the admin</a></p>` : '';
    res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)}</title><body style="font-family:sans-serif;padding:2em"><h2>${esc(title)}</h2><p>${esc(text)}</p>${back}</body>`);
    return true;
  };
  if (!state || typeof state.target !== 'string' || !(state.until > Date.now())) return page('Cloud storage', 'The link has expired: connect again from the admin page.');
  if (state.bound && !adminApiHelper.timingSafeEqual(String(req.locals.cookies().get(OAUTH_COOKIE, '')), String(state.once))) {
    return page('Cloud storage', 'This link belongs to another browser: connect again from the admin page.');
  }
  if (!(await sharedLimit.once(`backup-connect:${state.once}`, OAUTH_MINUTES * 60))) return page('Cloud storage', 'This link was used already: connect again from the admin page.');
  req.locals.setCookie(OAUTH_COOKIE, '', { expireDays: -1, path: OAUTH_PATH, httpOnly: true, secure: isHttpsRequest(req), sameSite: 'lax' });
  const t = (await backupTargets()).find((x) => x.name === state.target);
  if (!t?.connect) return page('Cloud storage', 'Unknown target.');
  const code = q.get('code');
  if (!code) return page('Cloud storage', `${t.label || t.name}: ${q.get('error_description') || q.get('error') || 'not connected'}`);
  try {
    const account = (await t.connect.exchange(code, redirectUri(req))) || '';
    await adminAudit(req, 'site-backup.connect', { target: t.name, ...(account ? { account } : {}) }, 'devadmin');
    return page('Cloud storage', `${t.label || t.name} is connected${account ? ` to ${account}` : ''}. You can close this page.`);
  } catch (e: any) {
    return page('Cloud storage', `${t.label || t.name}: ${e?.message || e}`);
  }
};
