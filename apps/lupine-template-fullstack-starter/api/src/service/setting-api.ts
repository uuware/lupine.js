import { ServerResponse } from 'http';
import { ServerRequest, ApiHelper, langHelper } from 'lupine.api';
import { getUserFromCookie } from './user-api';
import { apiStorage } from 'lupine.api';

// const logger = new Logger('cfg-api');

// what the page /admin/cfg of this app sets (the pages get all of them): other keys belong to the server or to you.
// siteEmail (it gets the mails of the contact form) is for the server only: the visitors don't get it
const SETTINGS = ['title', 'footer', 'section1', 'section2', 'section3', 'section4', 'ourValueTitle', 'ourValue', 'pageLimit', 'sitePaypal', 'siteUrl', 'siteLogo', 'siteTitle'];

export const writeSetting = async (req: ServerRequest, res: ServerResponse) => {
  const data = req.locals.json();
  const loginJson = await getUserFromCookie(req, res, true);
  if (!data || Array.isArray(data) || typeof data !== 'object' || !loginJson || loginJson.t !== 'admin') {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:permission_denied'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  for (const key of SETTINGS) {
    const value = (data as any)[key];
    if (typeof value === 'string' || typeof value === 'number') await apiStorage.setWeb(key, String(value));
  }
  const { siteEmail } = data as any;
  if (typeof siteEmail === 'string' && siteEmail && siteEmail !== '(not set)') {
    apiStorage.setApi('siteEmail', siteEmail.trim().slice(0, 200));
    apiStorage.setWeb('siteEmail', '');
  }
  await apiStorage.save();

  const response = {
    status: 'ok',
    message: langHelper.getLang('shared:configuration_updated'),
  };
  ApiHelper.sendJson(req, res, response);
  return true;
};
