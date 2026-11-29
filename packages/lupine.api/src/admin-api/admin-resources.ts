import { ServerResponse } from 'http';
import * as fs from 'fs/promises';
import {
  IApiBase,
  Logger,
  apiCache,
  ServerRequest,
  ApiRouter,
  ApiHelper,
  langHelper,
  FsUtils,
  adminApiHelper,
} from 'lupine.api';
import {
  checkCumulativeUploadSize,
  createChunkKeyPayload,
  isSafeFilename,
  resolveSafePath,
  sanitizeSvgContent,
  validateAndConsumeChunkKey,
} from '../lib/utils';
import path from 'path';

export class AdminResources implements IApiBase {
  private logger = new Logger('resources-api');
  protected router = new ApiRouter();

  constructor() {
    this.mountDashboard();
  }

  public getRouter(): ApiRouter {
    return this.router;
  }

  protected mountDashboard() {
    // called by FE
    this.router.use('/data', this.data.bind(this));
    this.router.use('/download', this.download.bind(this));
    this.router.post('/upload', this.upload.bind(this));
    this.router.post('/rename', this.rename.bind(this));
    this.router.post('/newFolder', this.newFolder.bind(this));
    this.router.post('/remove', this.remove.bind(this));
    this.router.post('/removeDir', this.removeDir.bind(this));
  }

  private getWebRoot(): string {
    return path.resolve(apiCache.getAppData().webPath);
  }

  private toRelativeFromWebRoot(rawPath: string): string {
    const rootNorm = this.getWebRoot().replace(/\\/g, '/').replace(/\/+$/, '');
    const normalized = String(rawPath || '').replace(/\\/g, '/').trim();
    if (normalized === rootNorm) {
      return '';
    }
    if (normalized.startsWith(rootNorm + '/')) {
      return normalized.slice(rootNorm.length + 1);
    }
    return normalized;
  }

  private resolveWebPath(rawPath: string, allowRoot = true): string | null {
    const rel = this.toRelativeFromWebRoot(rawPath);
    return resolveSafePath(this.getWebRoot(), rel, { allowRoot });
  }

  async upload(req: ServerRequest, res: ServerResponse) {
    const fPath = req.locals.query.get('p');
    const fName = req.locals.query.get('n');
    const data = req.locals.body;
    if (!data || data.length < 1 || !fPath || !fName || !isSafeFilename(fName)) {
      const response = {
        status: 'error',
        message: langHelper.getLang('shared:wrong_data'),
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    const locPath = this.resolveWebPath(fPath, true);
    const filename = locPath ? resolveSafePath(locPath, fName, { allowRoot: false }) : null;
    if (!locPath || !filename || !(await FsUtils.pathExist(locPath))) {
      const response = {
        status: 'error',
        message: langHelper.getLang('shared:wrong_data'),
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    const key = req.locals.query.get('key') as string;
    const chunkNumberStr = req.locals.query.get('chunkNumber') as string;
    const chunkNumber = parseInt(chunkNumberStr, 10);
    const totalChunks = parseInt(req.locals.query.get('totalChunks') as string, 10);
    const decryptedKey = key && adminApiHelper.decryptJson(key.replace(/ /g, '+'));
    const MAX_CHUNK_WINDOW_MS = 3600000; // 1 hour
    const keyValid =
      decryptedKey &&
      decryptedKey.ind === chunkNumber &&
      decryptedKey.cnt === totalChunks &&
      decryptedKey.fn === fName &&
      typeof decryptedKey.t === 'number' &&
      Date.now() - decryptedKey.t <= MAX_CHUNK_WINDOW_MS;
    const keyNG =
      !chunkNumberStr ||
      !Number.isInteger(chunkNumber) ||
      !Number.isInteger(totalChunks) ||
      chunkNumber < 0 ||
      totalChunks <= 0 ||
      chunkNumber >= totalChunks ||
      (chunkNumber !== 0 && !keyValid);
    if (keyNG) {
      const response = {
        status: 'error',
        message: langHelper.getLang('shared:permission_denied'),
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }
    const MAX_FILE_SIZE = 1024 * 1024 * 800; // MB
    if (!(await checkCumulativeUploadSize(`${filename}.uploading`, data, chunkNumber, totalChunks, MAX_FILE_SIZE))) {
      const response = {
        status: 'error',
        message: langHelper.getLang('shared:file_too_large'),
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }
    if (!validateAndConsumeChunkKey(decryptedKey, { chunkNumber, totalChunks, targetKey: fName })) {
      ApiHelper.sendJson(req, res, { status: 'error', message: langHelper.getLang('shared:permission_denied') });
      return true;
    }

    const isSvg = path.extname(fName).toLowerCase() === '.svg';
    await FsUtils.writeUploadChunk(
      filename,
      data,
      chunkNumber,
      totalChunks,
      isSvg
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
      message: langHelper.getLang('shared:file_part_updated'),
      key: adminApiHelper.encryptJson(createChunkKeyPayload(chunkNumber, totalChunks, fName)),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  private chkData(data: any, req: ServerRequest, res: ServerResponse, chkCredential: boolean) {
    if (!data || Array.isArray(data) || typeof data !== 'object') {
      this.logger.error('chkData, missing parameters');
      const response = {
        status: 'error',
        message: 'Wrong data [missing parameters].', //langHelper.getLang('shared:wrong_data'),
      };
      ApiHelper.sendJson(req, res, response);
      return false;
    }
    return data;
  }

  private async getFolders(locPath: string) {
    const results: any[] = [];
    const folders = await FsUtils.getDirAndFiles(locPath);

    const relFromRoot = path.relative(this.getWebRoot(), locPath).replace(/\\/g, '/');
    results.push({
      fullPath: relFromRoot ? '/' + relFromRoot : '/',
    });
    for (let i = 0; i < folders.length; i++) {
      const oneFolder = folders[i];
      const fileInfo = await FsUtils.fileInfo(path.join(locPath, oneFolder));
      if (fileInfo?.isFile) {
        results.push({
          name: oneFolder,
          time: new Date(fileInfo!.mtime).toLocaleString(),
          size: fileInfo?.size,
        });
      } else {
        const subFolders = await FsUtils.getDirAndFiles(path.join(locPath, oneFolder));
        const subFoldersWithTime = [];
        for (let j = 0; j < subFolders.length; j++) {
          const subFile = subFolders[j];
          const fileInfo2 = await FsUtils.fileInfo(path.join(locPath, oneFolder, subFile));

          if (fileInfo2?.isFile) {
            subFoldersWithTime.push({
              name: subFile,
              time: new Date(fileInfo2.mtime).toLocaleString(),
              size: fileInfo2?.size,
            });
          } else {
            subFoldersWithTime.push({
              name: subFile,
              time: fileInfo2?.mtime && new Date(fileInfo2.mtime).toLocaleString(),
            });
          }
        }
        results.push({
          name: oneFolder,
          time: fileInfo?.mtime && new Date(fileInfo.mtime).toLocaleString(),
          items: subFoldersWithTime,
        });
      }
    }
    return results;
  }

  async data(req: ServerRequest, res: ServerResponse) {
    const data = this.chkData(req.locals.json(), req, res, false);
    if (!data) return true;
    if (typeof data.folder === 'string') {
      const locPath = this.resolveWebPath(data.folder, true);
      if (!locPath) {
        ApiHelper.sendJson(req, res, { status: 'error', message: 'Invalid path.' });
        return true;
      }
      const results = await this.getFolders(locPath);
      ApiHelper.sendJson(req, res, {
        status: 'ok',
        message: 'OK',
        results,
      });
      return true;
    }
    ApiHelper.sendJson(req, res, {
      status: 'ok',
      message: 'OK',
      results: [],
    });
    return true;
  }

  // called by clients
  async download(req: ServerRequest, res: ServerResponse) {
    const data = this.chkData(req.locals.json(), req, res, true);
    if (!data) return true;

    if (typeof data.resource === 'string') {
      const resPath = this.resolveWebPath(data.resource, false);
      if (resPath && (await FsUtils.pathExist(resPath))) {
        ApiHelper.sendFile(req, res, resPath);
        return true;
      }
    }
    const response = {
      status: 'error',
      message: 'Resource not found',
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async rename(req: ServerRequest, res: ServerResponse) {
    const data = this.chkData(req.locals.json(), req, res, true);
    if (!data) return true;

    if (
      typeof data.resource === 'string' &&
      isSafeFilename(data.oldName) &&
      isSafeFilename(data.newName)
    ) {
      const resPath = this.resolveWebPath(data.resource, false);
      if (resPath) {
        const basePath = path.dirname(resPath);
        const oldPath = resolveSafePath(basePath, data.oldName, { allowRoot: false });
        const newPath = resolveSafePath(basePath, data.newName, { allowRoot: false });
        if (oldPath && newPath && (await FsUtils.pathExist(oldPath))) {
          await FsUtils.rename(oldPath, newPath);
          if (await FsUtils.pathExist(newPath)) {
            const relNew = '/' + path.relative(this.getWebRoot(), newPath).replace(/\\/g, '/');
            ApiHelper.sendJson(req, res, {
              status: 'ok',
              message: 'Resource renamed to ' + relNew,
            });
          } else {
            ApiHelper.sendJson(req, res, {
              status: 'error',
              message: 'Resource not renamed',
            });
          }
          return true;
        }
      }
    }
    const response = {
      status: 'error',
      message: 'Resource not found',
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async remove(req: ServerRequest, res: ServerResponse) {
    const data = this.chkData(req.locals.json(), req, res, true);
    if (!data) return true;

    if (typeof data.resource === 'string') {
      const resPath = this.resolveWebPath(data.resource, false);
      if (resPath && (await FsUtils.pathExist(resPath))) {
        await FsUtils.unlinkFile(resPath);
        const response = {
          status: 'ok',
          message: 'Resource removed',
        };
        ApiHelper.sendJson(req, res, response);
        return true;
      }
    }
    const response = {
      status: 'error',
      message: 'Resource not found',
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async removeDir(req: ServerRequest, res: ServerResponse) {
    const data = this.chkData(req.locals.json(), req, res, true);
    if (!data) return true;

    if (typeof data.resource === 'string') {
      const resPath = this.resolveWebPath(data.resource, false);
      if (resPath && (await FsUtils.pathExist(resPath))) {
        await FsUtils.unlinkFolderEmpty(resPath);
        const response = {
          status: 'ok',
          message: 'Directory removed',
        };
        ApiHelper.sendJson(req, res, response);
        return true;
      }
    }
    const response = {
      status: 'error',
      message: 'Directory not found or has files',
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async newFolder(req: ServerRequest, res: ServerResponse) {
    const data = this.chkData(req.locals.json(), req, res, true);
    if (!data) return true;

    if (typeof data.resource === 'string' && isSafeFilename(data.newName)) {
      const parentPath = this.resolveWebPath(data.resource, true);
      const resPath = parentPath ? resolveSafePath(parentPath, data.newName, { allowRoot: false }) : null;
      if (resPath && !(await FsUtils.pathExist(resPath))) {
        await FsUtils.mkdir(resPath);
        const response = {
          status: 'ok',
          message: 'Folder created',
        };
        ApiHelper.sendJson(req, res, response);
        return true;
      }
    }
    const response = {
      status: 'error',
      message: 'Folder not created',
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }
}
