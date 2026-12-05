import { ServerResponse } from 'http';
import * as fs from 'fs/promises';
import {
  FsUtils,
  Logger,
  apiCache,
  ServerRequest,
  ApiHelper,
  langHelper,
  adminApiHelper,
  resolveSafePath,
  sanitizeSvgContent,
  checkCumulativeUploadSize,
  createChunkKeyPayload,
  validateAndConsumeChunkKey,
} from 'lupine.api';
import { getUserFromCookie } from './user-api';
import path from 'path';
import { sendFile } from './file-api-base';

const MAX_FILE_SIZE = 1024 * 1024 * 50; // 50MB
const SAFE_CFG_FILENAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
const ALLOWED_CFG_EXTS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.ico', '.mp3', '.mp4', '.pdf']);
const logger = new Logger('qa');

export const addCfgFile = async (req: ServerRequest, res: ServerResponse) => {
  const data = req.locals.body;
  if (!data || data.length < 1) {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:wrong_data'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  const loginJson = await getUserFromCookie(req, res, true);
  if (!loginJson || loginJson.t !== 'admin') {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:permission_denied'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  const key = req.locals.query.get('key') as string;
  const chunkNumberStr = req.locals.query.get('chunkNumber') as string;
  const chunkNumber = Number(chunkNumberStr);
  const totalChunks = Number(req.locals.query.get('totalChunks') as string);
  const decryptedKey = key && adminApiHelper.decryptJson(key.replace(/ /g, '+'));
  const fname = req.locals.query.get('fn') as string;
  const ext = fname ? path.extname(fname).toLowerCase() : '';
  if (
    !fname ||
    !SAFE_CFG_FILENAME_RE.test(fname) ||
    !ALLOWED_CFG_EXTS.has(ext) ||
    fname.includes('..') ||
    !chunkNumberStr ||
    !validateAndConsumeChunkKey(decryptedKey, { chunkNumber, totalChunks, targetKey: fname })
  ) {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:wrong_data'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  const appData = apiCache.getAppData();
  const dataPath = path.join(appData.dataPath, 'cfg-files');
  if (!(await FsUtils.pathExist(dataPath))) {
    await FsUtils.mkdir(dataPath);
  }
  const filename = resolveSafePath(dataPath, fname, { allowRoot: false });
  if (!filename) {
    ApiHelper.sendJson(req, res, { status: 'error', message: langHelper.getLang('shared:wrong_data') });
    return true;
  }
  if (!(await checkCumulativeUploadSize(`${filename}.uploading`, data, chunkNumber, totalChunks, MAX_FILE_SIZE))) {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:file_too_large'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }
  await FsUtils.writeUploadChunk(
    filename,
    data,
    chunkNumber,
    totalChunks,
    ext === '.svg'
      ? {
          onFinalizeTemp: async (tmp) => {
            const rawSvg = await fs.readFile(tmp, 'utf8');
            await fs.writeFile(tmp, sanitizeSvgContent(rawSvg), 'utf8');
          },
        }
      : undefined
  );

  const response = {
    status: 'ok',
    chunkNumber,
    totalChunks,
    message: langHelper.getLang('shared:file_uploaded'),
    key: adminApiHelper.encryptJson(createChunkKeyPayload(chunkNumber, totalChunks, fname)),
  };
  ApiHelper.sendJson(req, res, response);
  return true;
};

export const serveCfgImage = async (req: ServerRequest, res: ServerResponse) => {
  const id = req.locals.urlParameters.get('id', '');
  const ext = id ? path.extname(id).toLowerCase() : '';
  if (!id || !SAFE_CFG_FILENAME_RE.test(id) || !ALLOWED_CFG_EXTS.has(ext) || id.includes('..')) {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:wrong_data'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  const appData = apiCache.getAppData();
  const cfgDir = path.join(appData.dataPath, 'cfg-files');
  const filename = resolveSafePath(cfgDir, id, { allowRoot: false });
  if (!filename || !(await FsUtils.pathExist(filename))) {
    const response = {
      status: 'error',
      message: langHelper.getLang('shared:file_not_found'),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }
  await sendFile(req, res, filename);
  return true;
};
