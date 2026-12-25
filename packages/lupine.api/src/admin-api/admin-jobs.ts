import { ServerResponse } from 'http';
import { ApiHelper, ApiRouter, IApiBase, ServerRequest } from 'lupine.api';
import { BadRequestException, HttpException } from '../shared/http-exceptions';
import { adminAudit } from './admin-audit';
import { getJobSettings, hasJob, jobRuns, listJobs, runJobNow, setJobSettings } from '../api/jobs';

/** Admin › Jobs (the dev admin, or a key like lupine-backup): the jobs, their runs; run now, pause, another time. */
export class AdminJobs implements IApiBase {
  protected router = new ApiRouter();

  constructor() {
    this.router.use('/list', this.list.bind(this));
    this.router.use('/runs', this.runs.bind(this));
    this.router.post('/run', this.run.bind(this));
    this.router.post('/pause', this.pause.bind(this));
    this.router.post('/when', this.when.bind(this));
    this.router.post('/reset', this.reset.bind(this));
  }

  public getRouter(): ApiRouter {
    return this.router;
  }

  private job(req: ServerRequest) {
    const data: any = req.locals.json() || {};
    const name = data.name ?? req.locals.query.get('name');
    if (typeof name !== 'string' || !hasJob(name)) throw new BadRequestException('No such job: ' + name);
    return { name, data };
  }
  private by(req: ServerRequest) {
    return (req.locals as any).backupBy === 'key' ? 'key' : 'admin';
  }

  async list(req: ServerRequest, res: ServerResponse) {
    return ApiHelper.sendJson(req, res, { status: 'ok', jobs: (await listJobs()) as any });
  }

  async runs(req: ServerRequest, res: ServerResponse) {
    const { name } = this.job(req);
    return ApiHelper.sendJson(req, res, { status: 'ok', runs: (await jobRuns(name)) as any });
  }

  // { name, wait? }
  async run(req: ServerRequest, res: ServerResponse) {
    const { name, data } = this.job(req);
    try {
      const run = await runJobNow(name, this.by(req), !!data.wait);
      await adminAudit(req, 'job.run', { name });
      return ApiHelper.sendJson(req, res, { status: 'ok', run: run as any });
    } catch (e: any) {
      throw e instanceof HttpException ? e : new BadRequestException(e?.message);
    }
  }

  // { name, paused }
  async pause(req: ServerRequest, res: ServerResponse) {
    const { name, data } = this.job(req);
    const s = await getJobSettings(name);
    await setJobSettings(name, { ...s, paused: !!data.paused });
    await adminAudit(req, data.paused ? 'job.pause' : 'job.resume', { name });
    return ApiHelper.sendJson(req, res, { status: 'ok' });
  }

  // { name, when: { every | at, days?, monthDays?, tz? } }
  async when(req: ServerRequest, res: ServerResponse) {
    const { name, data } = this.job(req);
    try {
      const s = await getJobSettings(name);
      await setJobSettings(name, { ...s, when: data.when });
      await adminAudit(req, 'job.when', { name, when: data.when });
      return ApiHelper.sendJson(req, res, { status: 'ok' });
    } catch (e: any) {
      throw e instanceof HttpException ? e : new BadRequestException(e?.message);
    }
  }

  // { name }: the time and pause of the code again
  async reset(req: ServerRequest, res: ServerResponse) {
    const { name } = this.job(req);
    await setJobSettings(name, null);
    await adminAudit(req, 'job.reset', { name });
    return ApiHelper.sendJson(req, res, { status: 'ok' });
  }
}
