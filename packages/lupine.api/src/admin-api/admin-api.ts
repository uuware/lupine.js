import { ServerResponse } from 'http';
// import { AdminUser } from './admin-user';
import { AdminDb } from './admin-db';
import { devAdminAuth, devAdminLogout, needDevAdminSession } from './admin-auth';
import { AdminPerformance } from './admin-performance';
import { AdminRelease } from './admin-release';
import { AdminTokens } from './admin-tokens';
import { AdminConfig } from './admin-config';
import { Logger, IApiBase, ServerRequest, ApiRouter } from 'lupine.api';
import { readWebConfig } from './web-config-api';
import { AdminImageApi, serveUploadImage } from './admin-image-api';
import { AdminImageAssetApi } from './admin-image-asset-api';
import { readWebSetting, writeWebSetting, readApiSetting, writeApiSetting } from './admin-setting-api';
import { AdminAudit } from './admin-audit';
import { AdminBackup } from './admin-backup';
import { AdminSiteBackup, needDevAdminOrKey, siteBackupOAuth } from './admin-site-backup';
import { AdminFiles } from './admin-files';
import { AdminLogs } from './admin-logs';
import { AdminMaintenance } from './admin-maintenance';
import { AdminServer } from './admin-server';
import { AdminTwoStep } from './admin-two-step';
import { AdminJobs } from './admin-jobs';
import { AdminCloudStorage } from './admin-cloud-storage';
import { getMaintenance, maintenanceStatus } from '../api/maintenance';
import { adminApiHelper } from './admin-api-helper';
import { ApiHelper } from '../api/api-helper';
import { isOwnOrigin } from '../lib/utils/cors-helper';

const logger = new Logger('admin-api');

/** what changes something with the cookies of the browser comes from the admin's own pages (its host, or one of the app) */
const ownPagesOnly = async (req: ServerRequest, res: ServerResponse) => {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS' || isOwnOrigin(req)) return false;
  logger.warn(`a page of another site refused: ${String(req.headers.origin).slice(0, 200).replace(/[\r\n]/g, ' ')}`);
  return ApiHelper.sendJson(req, res, { status: 'error', code: 'forbidden_origin', message: 'Forbidden: this call came from a page of another site (does the proxy pass the header Host?).' }, 403);
};

export class AdminApi implements IApiBase {
  protected router = new ApiRouter();
  adminUser: any;

  constructor() {
    this.router.use('*', ownPagesOnly);
    this.mountDashboard();
  }

  public getRouter(): ApiRouter {
    return this.router;
  }

  protected mountDashboard() {
    this.router.use('/web-config', readWebConfig);

    const adminDb = new AdminDb();
    this.router.use('/db', needDevAdminSession, adminDb.getRouter());

    // const adminUsers = new AdminUser();
    // this.router.use('/user', needDevAdminSession, adminUsers.getRouter());

    const adminPerformance = new AdminPerformance();
    this.router.use('/performance', needDevAdminSession, adminPerformance.getRouter());

    const adminRelease = new AdminRelease();
    // as some endpoints check the token, so add needDevAdminSession inside
    this.router.use('/release', adminRelease.getRouter());

    const adminConfig = new AdminConfig();
    this.router.use('/config', needDevAdminSession, adminConfig.getRouter());

    const adminTokens = new AdminTokens();
    this.router.use('/tokens', needDevAdminSession, adminTokens.getRouter());

    this.router.use('/audit', needDevAdminSession, new AdminAudit().getRouter());
    this.router.use('/backup', needDevAdminSession, new AdminBackup().getRouter());
    // the whole site: the admin, or lupine-backup with the key; the cloud drives send the admin back to /oauth
    this.router.get('/site-backup/oauth', siteBackupOAuth);
    this.router.use('/site-backup', needDevAdminOrKey, new AdminSiteBackup().getRouter());
    // the cloud storages with their keys, who uses them
    this.router.use('/cloud-storage', needDevAdminSession, new AdminCloudStorage().getRouter());
    this.router.use('/files', needDevAdminSession, new AdminFiles().getRouter());
    this.router.use('/logs', needDevAdminSession, new AdminLogs().getRouter());
    this.router.use('/maintenance', needDevAdminSession, new AdminMaintenance().getRouter());
    // the note of the maintenance mode in the corner of the admin pages: every signed-in admin
    this.router.use('/maintenance-status', async (req: ServerRequest, res: ServerResponse) => {
      if (!(await adminApiHelper.getLoginLevel(req, res)).isLogin) return ApiHelper.sendJson(req, res, { status: 'ok', mode: { enabled: false } });
      return ApiHelper.sendJson(req, res, { status: 'ok', mode: maintenanceStatus(await getMaintenance(), req) as any });
    });
    // the jobs at times: the dev admin, or a key (as the backups)
    this.router.use('/jobs', needDevAdminOrKey, new AdminJobs().getRouter());
    this.router.use('/server', needDevAdminSession, new AdminServer().getRouter());
    // two-step sign-in: each signed-in admin their own (the dev admin, an app admin whose app keeps it)
    this.router.use('/two-step', new AdminTwoStep().getRouter());

    const adminImageApi = new AdminImageApi();
    this.router.use('/image', needDevAdminSession, adminImageApi.getRouter());

    const adminImageAssetApi = new AdminImageAssetApi();
    this.router.use('/image-asset', needDevAdminSession, adminImageAssetApi.getRouter());

    this.router.use('/settings/read-web', needDevAdminSession, readWebSetting);
    this.router.post('/settings/write-web', needDevAdminSession, writeWebSetting);
    this.router.use('/settings/read-api', needDevAdminSession, readApiSetting);
    this.router.post('/settings/write-api', needDevAdminSession, writeApiSetting);

    this.router.use('/image/:id', serveUploadImage);

    this.router.use('/auth', async (req: ServerRequest, res: ServerResponse) => {
      return devAdminAuth(req, res);
    });
    this.router.post('/logout', async (req: ServerRequest, res: ServerResponse) => {
      return devAdminLogout(req, res);
    });
  }
}
