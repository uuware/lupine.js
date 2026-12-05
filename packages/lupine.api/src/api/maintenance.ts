import path from 'path';
import { ServerResponse } from 'http';
import { ServerRequest } from '../models/locals-props';
import { encodeHtml } from '../lib/utils/encode-html';
import { adminApiHelper } from '../admin-api/admin-api-helper';
import { apiCache } from './api-cache';
import { ApiHelper } from './api-helper';
import { apiStorage } from './api-shared-storage';
import { getClientIp, normalizeIp } from '../lib/utils/client-ip';

export type MaintenanceMode = { enabled: boolean; message?: string; allowIps?: string[]; since?: number };
export const MAINTENANCE_KEY = 'maintenance';
const DEFAULT_MESSAGE = 'We are doing some maintenance. Please come back soon.';
const CACHE_MS = 2000;
const cache = new Map<string, { time: number; mode: MaintenanceMode }>();

/** the setting is in the primary process: every worker asks for it at most every two seconds */
export const getMaintenance = async (fresh = false): Promise<MaintenanceMode> => {
  const app = apiCache.getAppName();
  const cached = cache.get(app);
  if (cached && !fresh && Date.now() - cached.time < CACHE_MS) return cached.mode;
  let mode: MaintenanceMode = { enabled: false };
  try {
    mode = JSON.parse((await apiStorage.getApi(MAINTENANCE_KEY)) || '{"enabled":false}');
  } catch {}
  cache.set(app, { time: Date.now(), mode });
  return mode;
};

export const setMaintenance = async (mode: MaintenanceMode) => {
  apiStorage.setApi(MAINTENANCE_KEY, JSON.stringify(mode));
  await apiStorage.save();
  cache.delete(apiCache.getAppName());
};

/**
 * Answers pages and APIs with 503 while the maintenance mode is on (true = answered). Files, the dev admin with its API,
 * signed-in admins and the allowed addresses pass.
 */
export const maintenanceGate = async (url: string, req: ServerRequest, res: ServerResponse): Promise<boolean> => {
  const isApi = url === '/api' || url.startsWith('/api/');
  if (isApi ? url.startsWith('/api/admin/') : /^\/admin(_dev)?(\/|$)/.test(url) || !/^(\.html?)?$/i.test(path.extname(url))) {
    return false;
  }
  const mode = await getMaintenance();
  if (!mode.enabled || (mode.allowIps || []).map(normalizeIp).includes(getClientIp(req))) return false;
  if ((await adminApiHelper.getLoginLevel(req, res)).isLogin) return false;
  const headers = { 'Retry-After': '600', 'Cache-Control': 'no-store' };
  const message = mode.message || DEFAULT_MESSAGE;
  if (isApi) return ApiHelper.sendJson(req, res, { status: 'error', message, maintenance: true }, 503, headers);
  return ApiHelper.sendHtml(
    req,
    res,
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Maintenance</title></head><body style="font:16px/1.6 system-ui,sans-serif;display:flex;min-height:90vh;align-items:center;justify-content:center;padding:16px;text-align:center"><p style="white-space:pre-line">${encodeHtml(message)}</p></body></html>`,
    503,
    headers
  );
};
