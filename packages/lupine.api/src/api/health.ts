import fs from 'fs/promises';
import path from 'path';
import { ServerResponse } from 'http';
import { ServerRequest } from '../models/locals-props';
import { apiCache } from './api-cache';
import { ApiHelper } from './api-helper';
import { getMaintenance } from './maintenance';

/** A check of the app's own: true or nothing = fine, false or a short word = not fine, a throw = not fine. */
export type HealthCheck = () => Promise<boolean | string | void> | boolean | string | void;

export const HEALTH_PATH = '/api/health';
const TIMEOUT_MS = 2000;
const DEEP_EVERY_MS = 10000;
const started = Date.now();
const checks = new Map<string, HealthCheck>();

/** Adds (or with no check removes) a check that /api/health runs on each call; keep it quick, it has two seconds. */
export const defineHealthCheck = (name: string, check?: HealthCheck) => {
  if (check) checks.set(name, check);
  else checks.delete(name);
};

const within = async (work: () => Promise<boolean | string | void> | boolean | string | void): Promise<string> => {
  let timer: NodeJS.Timeout | undefined;
  try {
    const result = await Promise.race([
      Promise.resolve().then(work),
      new Promise<string>((resolve) => (timer = setTimeout(() => resolve('timeout'), TIMEOUT_MS))),
    ]);
    if (result === false) return 'error';
    return typeof result === 'string' ? result : 'ok';
  } catch {
    return 'error';
  } finally {
    clearTimeout(timer);
  }
};

const checkDb = () =>
  within(async () => {
    await apiCache.getDb().select('SELECT 1 AS ok');
  });

// anyone may ask: the disk is checked once in 10 s, whoever asks
let diskCheck: { at: number; result: Promise<string> } | undefined;
/** writes and removes a small file in the data folder (deep checks only) */
const checkDisk = () => {
  if (!diskCheck || Date.now() - diskCheck.at > DEEP_EVERY_MS) diskCheck = { at: Date.now(), result: writeDisk() };
  return diskCheck.result;
};
const writeDisk = () =>
  within(async () => {
    const dataPath = apiCache.getAppData()?.dataPath;
    if (!dataPath) return 'none';
    const file = path.join(dataPath, `.health-${process.pid}-${Date.now()}`);
    await fs.writeFile(file, 'ok');
    await fs.unlink(file);
  });

/**
 * GET or HEAD /api/health: 200 when the app works (its database answers), 503 when not. Always answered, also in the
 * maintenance mode (reported as maintenance: true), never cached, and it tells no versions, paths or errors.
 * ?deep=1 also writes a file in the data folder.
 */
export const healthGate = async (url: string, req: ServerRequest, res: ServerResponse): Promise<boolean> => {
  if (url !== HEALTH_PATH && url !== HEALTH_PATH + '/') return false;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return ApiHelper.sendJson(req, res, { status: 'error', message: 'GET only' }, 405, { Allow: 'GET, HEAD' });
  }
  const result: { [key: string]: string } = {};
  const jobs: Promise<void>[] = [];
  const dbType = apiCache.getAppData()?.dbConfig?.type;
  if (apiCache.getDb()) jobs.push(checkDb().then((r) => void (result.db = r)));
  else if (dbType && dbType !== 'none') result.db = 'error'; // configured, but it did not open
  if (req.locals?.query?.get('deep') === '1') jobs.push(checkDisk().then((r) => void (result.disk = r)));
  for (const [name, check] of checks) jobs.push(within(check).then((r) => void (result[name] = r)));
  await Promise.all(jobs);

  const ok = Object.values(result).every((r) => r === 'ok' || r === 'none');
  let maintenance = false;
  try {
    maintenance = (await getMaintenance()).enabled;
  } catch {}
  const body = {
    status: ok ? 'ok' : 'error',
    app: apiCache.getAppName() || '',
    uptime: Math.round((Date.now() - started) / 1000),
    maintenance,
    checks: result,
  };
  const headers = { 'Cache-Control': 'no-store' };
  if (req.method === 'HEAD') {
    res.writeHead(ok ? 200 : 503, { ...headers, 'Content-Type': 'application/json' });
    res.end();
    return true;
  }
  return ApiHelper.sendJson(req, res, body, ok ? 200 : 503, headers);
};
