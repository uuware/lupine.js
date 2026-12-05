import { ServerResponse } from 'http';
import { ServerRequest, ApiHelper, langHelper } from 'lupine.api';
import { getUserFromCookie } from './user-api';
import { apiStorage } from 'lupine.api';

// const logger = new Logger('cfg-api');

const FORBIDDEN_SETTING_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const readSetting = async (req: ServerRequest, res: ServerResponse) => {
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

  for (const key of Object.keys(data)) {
    if (FORBIDDEN_SETTING_KEYS.has(key)) continue;
    await apiStorage.setWeb(key, (data as any)[key]);
  }
  await apiStorage.save();

  const response = {
    status: 'ok',
    message: langHelper.getLang('shared:configuration_updated'),
  };
  ApiHelper.sendJson(req, res, response);
  return true;
};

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

  for (const key of Object.keys(data)) {
    if (FORBIDDEN_SETTING_KEYS.has(key)) continue;
    await apiStorage.setWeb(key, (data as any)[key]);
  }
  await apiStorage.save();

  const response = {
    status: 'ok',
    message: langHelper.getLang('shared:configuration_updated'),
  };
  ApiHelper.sendJson(req, res, response);
  return true;
};
