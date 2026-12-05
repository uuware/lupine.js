import { IApiBase, Logger, ServerRequest, ApiRouter, AdminApi, adminApiHelper, ApiHelper } from 'lupine.api';
import {
  userLogin,
  userReg,
  getUserList,
  updateUser,
  blockUser,
  getUserInfo,
  sendUserNote,
  updateProfile,
  userResetCode,
  userResetPw,
  userLogout,
  appAdminHookSetCookie,
  appAdminHookCheckLogin,
  appAdminHookLogout,
} from './user-api';
import { writeSetting } from './setting-api';
import { addCfgFile, serveCfgImage } from './admin-api';
import { addContact } from './contact-api';
import { ServerResponse } from 'http';

// The version we be set since the app is started
// addApiVersion('20250409');
const logger = new Logger('api');

const patchAdminLogin = () => {
  adminApiHelper.setAppAdminHookSetCookie(appAdminHookSetCookie);
  adminApiHelper.setAppAdminHookCheckLogin(appAdminHookCheckLogin);
  adminApiHelper.setAppAdminHookLogout(appAdminHookLogout);
};

export class Api implements IApiBase {
  protected router = new ApiRouter();
  adminUser: any;

  constructor() {
    patchAdminLogin();
    this.mountDashboard();
  }

  public getRouter(): ApiRouter {
    return this.router;
  }

  protected mountDashboard() {
    this.router.setFilter(async (req: ServerRequest, res: ServerResponse) => {
      const method = (req.method || 'GET').toUpperCase();
      if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
        return false;
      }
      const origin = req.headers.origin;
      if (!origin) {
        return false;
      }
      try {
        const originHost = new URL(origin).host.toLowerCase();
        const requestHost = (req.headers.host || '').toLowerCase();
        const trustedHosts = (req.locals?.hostPath?.hosts || []).map((h: string) => h.toLowerCase());
        const originHostname = originHost.split(':')[0];
        if (
          originHost === requestHost ||
          trustedHosts.some((h: string) => originHostname === h || originHost === h || originHostname.endsWith('.' + h))
        ) {
          return false;
        }
      } catch {
        // invalid origin header
      }
      ApiHelper.sendJson(req, res, { status: 'error', message: 'Forbidden: Invalid request origin.' }, 403);
      return true;
    });

    const adminApi = new AdminApi();
    this.router.use('/admin', adminApi.getRouter());

    this.router.use('/health-check', this.healthCheck.bind(this));

    this.router.post('/write-settings', writeSetting);
    this.router.post('/add-cfg-file', addCfgFile);
    this.router.use('/image/:id', serveCfgImage);

    this.router.use('/user-info', getUserInfo);
    this.router.post('/user-note', sendUserNote);
    this.router.use('/users', getUserList);
    this.router.post('/user-update', updateUser);
    this.router.post('/user-profile', updateProfile);
    this.router.post('/user-block', blockUser);

    this.router.post('/login', userLogin);
    this.router.post('/logout', userLogout);
    this.router.post('/register', userReg);
    // this.router.use('/user-activate', userActivation);
    this.router.post('/reset-code', userResetCode);
    this.router.post('/reset-pw', userResetPw);
    // the contact page
    this.router.post('/add-contact', addContact);
  }

  async healthCheck(req: ServerRequest, res: ServerResponse) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.write(
      JSON.stringify({
        status: 'OK',
        message: 'Health Check Successful',
      })
    );
    res.end();
    return true;
  }
}
