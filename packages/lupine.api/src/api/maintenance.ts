import path from 'path';
import { ServerResponse } from 'http';
import { ServerRequest } from '../models/locals-props';
import { encodeHtml } from '../lib/utils/encode-html';
import { adminApiHelper } from '../admin-api/admin-api-helper';
import { apiCache } from './api-cache';
import { ApiHelper } from './api-helper';
import { apiStorage } from './api-shared-storage';
import { lupineState } from './lupine-state';
import { getClientIp, normalizeIp } from '../lib/utils/client-ip';

export type MaintenanceMode = {
  enabled: boolean;
  /** what visitors see (all languages) */
  message?: string;
  /** what visitors see, by their language (en, zh, …): before message */
  messages?: { [lang: string]: string };
  allowIps?: string[];
  since?: number;
  /** it ends by itself then (a backup that stopped halfway does not leave the site closed) */
  until?: number;
  /** when it is likely to end (shown to the admins) */
  expect?: number;
  /** who opened it: backup, admin, an admin's name */
  by?: string;
  /** the one who opened it closes only its own */
  id?: string;
};
export const MAINTENANCE_KEY = 'maintenance';
export const DEFAULT_MAINTENANCE_MESSAGES: { [lang: string]: string } = {
  en: 'We are doing some maintenance. Please come back soon.',
  zh: '网站正在维护，请稍后再来。',
};
const CACHE_MS = 10000;
const cache = new Map<string, { time: number; mode: MaintenanceMode }>();
const appKey = () => {
  try {
    return apiCache.getAppName();
  } catch {
    return apiCache.getAppData()?.appName || '';
  }
};
const parse = (v: string | null | undefined): MaintenanceMode | null => {
  if (!v) return null;
  try {
    const m = JSON.parse(v);
    return m && typeof m === 'object' ? m : null;
  } catch {
    return null;
  }
};

/** as it is stored (enabled may be past its until) */
const readMode = async (): Promise<MaintenanceMode> => {
  // in the database when there is one: every server of the site sees the same
  if (apiCache.getDb()) {
    const m = parse(await lupineState.get(MAINTENANCE_KEY).catch(() => null));
    if (m) return m;
  }
  return parse(await Promise.resolve().then(() => apiStorage.getApi(MAINTENANCE_KEY)).catch(() => '')) || { enabled: false };
};

/** the mode now (off when its until has passed); every process reads it at most every ten seconds */
export const getMaintenance = async (fresh = false): Promise<MaintenanceMode> => {
  const app = appKey();
  const cached = cache.get(app);
  let mode: MaintenanceMode;
  if (cached && !fresh && Date.now() - cached.time < CACHE_MS) mode = cached.mode;
  else {
    mode = await readMode().catch(() => ({ enabled: false }) as MaintenanceMode);
    cache.set(app, { time: Date.now(), mode });
  }
  if (mode.enabled && mode.until && mode.until <= Date.now()) return { ...mode, enabled: false };
  return mode;
};

export const setMaintenance = async (mode: MaintenanceMode) => {
  const text = JSON.stringify(mode);
  const db = !!apiCache.getDb();
  if (db) await lupineState.set(MAINTENANCE_KEY, text);
  // also kept by the primary process (as before the database: what a server without one reads)
  try {
    apiStorage.setApi(MAINTENANCE_KEY, text);
    await apiStorage.save();
  } catch (e) {
    if (!db) throw e;
  }
  cache.delete(appKey());
};

/**
 * Opens the maintenance mode for a while (a backup): nothing when it is on already (an admin's stays as it is).
 * Returns the id to close it with, or null.
 */
export const openMaintenance = async (o: { by: string; messages?: { [lang: string]: string }; message?: string; until: number; expect?: number }) => {
  const now = await getMaintenance(true);
  if (now.enabled) return null;
  const id = o.by + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  await setMaintenance({
    enabled: true,
    // the admin's own message stays for next time (the backup's are in messages)
    message: o.message || now.message || '',
    messages: o.messages,
    allowIps: now.allowIps || [],
    since: Date.now(),
    until: o.until,
    expect: o.expect,
    by: o.by,
    id,
  });
  return id;
};
/** moves the end of the mode that id opened */
export const extendMaintenance = async (id: string, until: number) => {
  const now = await getMaintenance(true);
  if (now.enabled && now.id === id) await setMaintenance({ ...now, until });
};
/** closes the mode that id opened (not one that an admin opened since) */
export const closeMaintenance = async (id: string) => {
  const now = await readMode();
  if (now.id !== id) return false;
  await setMaintenance({ enabled: false, message: now.message, allowIps: now.allowIps });
  return true;
};

/** the language a visitor reads (Accept-Language), from those the mode has */
const langOf = (req: ServerRequest, langs: string[]) => {
  const want = String(req.headers['accept-language'] || '')
    .split(',')
    .map((s) => s.split(';')[0].trim().toLowerCase())
    .filter(Boolean);
  for (const w of want) {
    if (langs.includes(w)) return w;
    const base = w.split('-')[0];
    if (langs.includes(base)) return base;
  }
  return '';
};
export const maintenanceMessage = (mode: MaintenanceMode, req: ServerRequest) => {
  const messages = Object.fromEntries(Object.entries(mode.messages || {}).filter(([, v]) => String(v || '').trim()));
  const lang = langOf(req, Object.keys(messages));
  if (lang) return messages[lang];
  if (messages.en) return messages.en;
  if (mode.message) return mode.message;
  const first = Object.values(messages)[0];
  if (first) return first;
  return DEFAULT_MAINTENANCE_MESSAGES[langOf(req, Object.keys(DEFAULT_MAINTENANCE_MESSAGES)) || 'en'];
};

/**
 * Answers pages and APIs with 503 while the maintenance mode is on (true = answered). Files, the dev admin with its API,
 * signed-in admins and the allowed addresses pass. page: the address looks like a file but there is none, a page is made.
 */
export const maintenanceGate = async (url: string, req: ServerRequest, res: ServerResponse, opts: { page?: boolean } = {}): Promise<boolean> => {
  const isApi = url === '/api' || url.startsWith('/api/');
  if (isApi ? url.startsWith('/api/admin/') : /^\/admin(_dev)?(\/|$)/.test(url) || (!opts.page && !/^(\.html?)?$/i.test(path.extname(url)))) {
    return false;
  }
  const mode = await getMaintenance();
  if (!mode.enabled || (mode.allowIps || []).map(normalizeIp).includes(getClientIp(req))) return false;
  if ((await adminApiHelper.getLoginLevel(req, res)).isLogin) return false;
  const headers: { [k: string]: string } = { 'Retry-After': String(retryAfter(mode)), 'Cache-Control': 'no-store' };
  const message = maintenanceMessage(mode, req);
  if (isApi) return ApiHelper.sendJson(req, res, { status: 'error', message, maintenance: true }, 503, headers);
  return ApiHelper.sendHtml(
    req,
    res,
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Maintenance</title></head><body style="font:16px/1.6 system-ui,sans-serif;display:flex;min-height:90vh;align-items:center;justify-content:center;padding:16px;text-align:center"><p style="white-space:pre-line">${encodeHtml(message)}</p></body></html>`,
    503,
    headers
  );
};
const retryAfter = (mode: MaintenanceMode) => {
  const end = mode.expect || mode.until;
  if (!end) return 600;
  return Math.min(3600, Math.max(30, Math.round((end - Date.now()) / 1000)));
};

/** what the admins see in a corner of the pages while the site is closed to others */
export const maintenanceStatus = (mode: MaintenanceMode, req: ServerRequest) =>
  mode.enabled
    ? { enabled: true, message: maintenanceMessage(mode, req), by: mode.by || '', since: mode.since || 0, until: mode.until || 0, expect: mode.expect || 0 }
    : { enabled: false };

/**
 * The note in the bottom right corner of a page for a signed-in admin while the maintenance mode is on ('' otherwise):
 * the visitors' message, who opened it, since when and until when.
 */
export const maintenanceNoticeHtml = async (req: ServerRequest, res: ServerResponse) => {
  const mode = await getMaintenance();
  if (!mode.enabled) return '';
  if (!(await adminApiHelper.getLoginLevel(req, res)).isLogin) return '';
  return noticeHtml(maintenanceStatus(mode, req) as any);
};
const time = (ms: number) => (ms ? new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + ' UTC' : '');
const noticeHtml = (s: { message: string; by: string; since: number; until: number; expect: number }) => {
  const rows = [
    s.by ? `By: ${encodeHtml(s.by)}` : '',
    s.since ? `Since: ${time(s.since)}` : '',
    s.expect ? `Expected to end: ${time(s.expect)}` : '',
    s.until ? `Ends by itself: ${time(s.until)}` : '',
  ].filter(Boolean);
  return (
    `<details id="lupine-maintenance-note" style="position:fixed;right:12px;bottom:12px;z-index:2147483000;max-width:320px;` +
    `font:13px/1.5 system-ui,sans-serif;background:#7a1f1f;color:#fff;border-radius:8px;padding:8px 12px;box-shadow:0 2px 12px #0005">` +
    `<summary style="cursor:pointer;font-weight:600">Maintenance mode: visitors can't see the site</summary>` +
    `<p style="margin:6px 0;white-space:pre-line">${encodeHtml(s.message)}</p>` +
    (rows.length ? `<p style="margin:6px 0 0;opacity:.85">${rows.join('<br>')}</p>` : '') +
    `<p style="margin:6px 0 0;opacity:.85">Only signed-in admins and allowed addresses see the site.</p></details>`
  );
};
