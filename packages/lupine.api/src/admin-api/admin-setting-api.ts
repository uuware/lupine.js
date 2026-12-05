import { ServerResponse } from 'http';
import { ServerRequest, ApiHelper, langHelper, apiStorage } from 'lupine.api';
import { adminAudit } from './admin-audit';

export const readWebSetting = async (req: ServerRequest, res: ServerResponse) => {
  const response = {
    status: 'ok',
    result: await apiStorage.getWebAll(),
    message: langHelper.getLang('shared:operation_success'),
  };
  ApiHelper.sendJson(req, res, response);
  return true;
};

const FORBIDDEN_SETTING_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const isSafeSettingKey = (key: string): boolean => !FORBIDDEN_SETTING_KEYS.has(key);

export const writeWebSetting = async (req: ServerRequest, res: ServerResponse) => {
  const data = req.locals.json();
  if (!data || Array.isArray(data) || typeof data !== 'object') {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:wrong_data'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  for (const key of Object.keys(data)) {
    if (isSafeSettingKey(key)) {
      apiStorage.setWeb(key, data[key]);
    }
  }
  await apiStorage.save();
  await adminAudit(req, 'settings.web', Object.keys(data));

  const response = {
    status: 'ok',
    message: langHelper.getLang('shared:configuration_updated'),
  };
  ApiHelper.sendJson(req, res, response);
  return true;
};

export const readApiSetting = async (req: ServerRequest, res: ServerResponse) => {
  const response = {
    status: 'ok',
    result: await apiStorage.getApiAll(),
    message: langHelper.getLang('shared:operation_success'),
  };
  ApiHelper.sendJson(req, res, response);
  return true;
};

export const writeApiSetting = async (req: ServerRequest, res: ServerResponse) => {
  const data = req.locals.json();
  if (!data || Array.isArray(data) || typeof data !== 'object') {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:wrong_data'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  for (const key of Object.keys(data)) {
    if (isSafeSettingKey(key)) {
      apiStorage.setApi(key, data[key]);
    }
  }
  await apiStorage.save();
  await adminAudit(req, 'settings.api', Object.keys(data));

  const response = {
    status: 'ok',
    message: 'Configuration saved successfully.',
  };
  ApiHelper.sendJson(req, res, response);
  return true;
};
