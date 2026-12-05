import crypto from 'crypto';
import * as fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { monitorEventLoopDelay } from 'perf_hooks';
import { ServerResponse } from 'http';
import { ApiHelper, ApiRouter, FsUtils, IApiBase, ServerRequest, apiCache } from 'lupine.api';
import { isDevShellEnabled } from './admin-api-helper';
import { AppCacheGlobal, AppCacheKeys, getAppCache } from '../models';
import { ServerControlProxy } from '../api/server-control-proxy';
import { ShellService } from '../api/shell-service';

let delay: ReturnType<typeof monitorEventLoopDelay> | undefined;
let lastCpu = { at: Date.now(), usage: process.cpuUsage() };

const certificate = async (file: string) => {
  try {
    const cert = new crypto.X509Certificate(await fs.readFile(file));
    return { file, subject: cert.subjectAltName || cert.subject, issuer: cert.issuer, validTo: cert.validTo };
  } catch (e: any) {
    return { file, error: e.code || e.message };
  }
};

/** What runs here: numbers of this process and host, the apps, the certificates, the names of the settings. */
export class AdminServer implements IApiBase {
  protected router = new ApiRouter();

  constructor() {
    this.router.use('/status', this.status.bind(this));
    this.router.use('/info', this.info.bind(this));
    this.router.use('/shell', this.shell.bind(this));
  }

  public getRouter(): ApiRouter {
    return this.router;
  }

  async status(req: ServerRequest, res: ServerResponse) {
    if (!delay) {
      delay = monitorEventLoopDelay({ resolution: 20 });
      delay.enable();
    }
    const app = apiCache.getAppData();
    const now = Date.now();
    const used = process.cpuUsage(lastCpu.usage);
    const cpu = Math.round(((used.user + used.system) / 10 / Math.max(1, now - lastCpu.at)) * 10) / 10;
    lastCpu = { at: now, usage: process.cpuUsage() };
    const disk = await fs.statfs(app.dataPath).catch(() => null);
    const memory = process.memoryUsage();
    const ms = (ns: number) => (Number.isFinite(ns) ? Math.round(ns / 1e4) / 100 : 0);
    const eventLoop = { mean: ms(delay.mean), p99: ms(delay.percentile(99)), max: ms(delay.max) };
    delay.reset();
    const db = apiCache.getDb();
    return ApiHelper.sendJson(req, res, {
      status: 'ok',
      app: app.appName,
      env: process.env.NODE_ENV || '',
      pid: process.pid,
      ppid: process.ppid,
      node: process.version,
      platform: `${os.platform()} ${os.release()} ${os.arch()}`,
      hostname: os.hostname(),
      uptime: Math.round(process.uptime()),
      hostUptime: Math.round(os.uptime()),
      cpu,
      cpus: os.cpus().length,
      load: os.loadavg(),
      eventLoop,
      memory: { rss: memory.rss, heapUsed: memory.heapUsed, heapTotal: memory.heapTotal, external: memory.external },
      totalMem: os.totalmem(),
      freeMem: os.freemem(),
      disk: disk ? { total: disk.blocks * disk.bsize, free: disk.bavail * disk.bsize } : null,
      db: db?.type || 'none',
      requests: ServerControlProxy.getRequestCount?.() ?? 0,
    } as any);
  }

  async info(req: ServerRequest, res: ServerResponse) {
    const app = apiCache.getAppData();
    const root = path.resolve(app.apiPath, '..');
    const built = async (file: string) => {
      const info = await FsUtils.fileInfo(path.join(root, file));
      return info ? { time: info.mtime, size: info.size } : null;
    };
    const running: string[] = getAppCache()?.get(AppCacheGlobal, AppCacheKeys.APP_LIST) || [];
    const names = new Set<string>(running);
    for (const dir of await FsUtils.getDirAndFiles(root)) if (dir.endsWith('_web')) names.add(dir.slice(0, -4));
    const apps = [];
    for (const name of [...names].sort()) {
      apps.push({
        name,
        running: running.includes(name),
        current: name === app.appName,
        web: await built(`${name}_web/index.html`),
        api: await built(`${name}_api/index.js`),
      });
    }
    // only names: values are secrets or may be
    const project = path.resolve(root, '../..');
    const env = [];
    const certFiles = new Set<string>([process.env.SSL_CRT_PATH || ''].filter(Boolean));
    for (const file of (await FsUtils.getDirAndFiles(project)).filter((n) => /^\.env(\.[\w-]+)?$/.test(n)).sort()) {
      const lines = ((await fs.readFile(path.join(project, file), 'utf8').catch(() => '')) || '').split(/\r?\n/);
      env.push({
        file,
        keys: lines.flatMap((l) => /^([A-Za-z_][\w.:-]*)\+?\*?=/.exec(l)?.[1] ?? []),
        imports: lines.flatMap((l) => /^#!import\s+(\S+)/.exec(l)?.[1] ?? []),
      });
    }
    for (const [key, value] of Object.entries(process.env)) {
      if (/^SSL_CRT_PATH:/.test(key) && value) certFiles.add(value);
    }
    return ApiHelper.sendJson(req, res, {
      status: 'ok',
      pid: process.pid,
      started: new Date(getAppCache()?.get(AppCacheGlobal, AppCacheKeys.START_TIME) || Date.now() - process.uptime() * 1000).getTime(),
      debug: Boolean(getAppCache()?.get(AppCacheGlobal, AppCacheKeys.APP_DEBUG)),
      workers: getAppCache()?.get(AppCacheGlobal, AppCacheKeys.APP_DEBUG) ? 1 : os.cpus().length,
      hosts: app.hosts || [],
      http: process.env.HTTP_PORT || '',
      https: process.env.HTTPS_PORT || '',
      root,
      apps,
      certs: await Promise.all([...certFiles].map((f) => certificate(path.resolve(f)))),
      env,
    } as any);
  }

  async shell(req: ServerRequest, res: ServerResponse) {
    const enabled = isDevShellEnabled();
    const shell = ShellService.getDefaultShell();
    return ApiHelper.sendJson(req, res, {
      status: 'ok',
      enabled,
      ...(enabled ? { shell, cwd: process.cwd(), posix: os.platform() !== 'win32' } : {}),
    });
  }
}
