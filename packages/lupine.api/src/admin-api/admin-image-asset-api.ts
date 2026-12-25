import { ServerResponse } from 'http';
import { IApiBase, Logger, ApiRouter, ServerRequest, apiCache, FsUtils, ApiHelper, langHelper } from 'lupine.api';
import path from 'path';
import { useChunkKey } from '../api/shared-limit';
import { adminApiHelper } from './admin-api-helper';
import {
  checkCumulativeUploadSize,
  createChunkKeyPayload,
  resolveSafePath,
  sanitizeSvgContent,
} from '../lib/utils';
import * as fs from 'fs/promises';

const logger = new Logger('admin-image-asset-api');
export class AdminImageAssetApi implements IApiBase {
  protected router = new ApiRouter();

  constructor() {
    this.mountDashboard();
  }

  public getRouter(): ApiRouter {
    return this.router;
  }

  protected mountDashboard() {
    this.router.use('/list', this.list.bind(this));
    this.router.post('/new-dir', this.newDir.bind(this));
    this.router.post('/upload', this.upload.bind(this));
    this.router.post('/delete', this.delete.bind(this));
    this.router.post('/del-dir', this.delDir.bind(this));
    this.router.post('/rename', this.rename.bind(this));
    this.router.post('/rn-dir', this.renameDir.bind(this));
  }

  isSafeFilename(s: string): boolean {
    return /^(?!\.)(?!.*\.\.)[A-Za-z0-9_\-#.]+$/.test(s);
  }

  async listImageFiles(folder: string, subPath: string) {
    const subDirs = [];
    const files = [];
    const list = await FsUtils.getDirentFullpath(folder);
    for (let entry of list) {
      const ext = path.extname(entry.name).toLowerCase();
      if (entry.isFile()) {
        if (['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.tiff', '.ico'].includes(ext)) {
          files.push(entry.name);
        }
      } else {
        subDirs.push(path.join('/', subPath, entry.name).replace(/\\/g, '/'));
      }
    }
    return { subDirs, files };
  }

  async list(req: ServerRequest, res: ServerResponse) {
    const subPath = req.locals.query.get('p') || '/';
    const appData = apiCache.getAppData();
    const webPath = resolveSafePath(appData.webPath, subPath, { allowRoot: true });
    if (!webPath) {
      const response = {
        status: 'error',
        message: 'Wrong data.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    const result = await this.listImageFiles(webPath, subPath);

    const upFolders = [];
    if (subPath.length > 1) {
      let upFolder = subPath.slice(0, subPath.lastIndexOf('/'));
      if (!upFolder) {
        upFolder = '/';
      }
      const webPath2 = resolveSafePath(appData.webPath, upFolder, { allowRoot: true });
      if (webPath2) {
        const result2 = await this.listImageFiles(webPath2, upFolder);
        upFolders.push(...result2.subDirs);
      }
    }

    const response = {
      status: 'ok',
      result: {
        path: subPath,
        subDirs: result.subDirs,
        files: result.files,
        upFolders,
      },
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async newDir(req: ServerRequest, res: ServerResponse) {
    const currentDir = req.locals.query.get('p') || '';
    const newDir = (req.locals.query.get('f') || '').toLowerCase();
    const appData = apiCache.getAppData();
    const webPath1 = resolveSafePath(appData.webPath, currentDir, { allowRoot: true });
    if (!currentDir || !webPath1 || !newDir || !this.isSafeFilename(newDir)) {
      const response = {
        status: 'error',
        message: 'Wrong data.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    if (!(await FsUtils.pathExist(webPath1))) {
      const response = {
        status: 'error',
        message: 'Directory not found.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }
    const webPath = resolveSafePath(webPath1, newDir, { allowRoot: false });
    if (!webPath) {
      ApiHelper.sendJson(req, res, { status: 'error', message: 'Wrong data.' });
      return true;
    }

    const result = await FsUtils.mkdir(webPath);
    const response = {
      status: result ? 'ok' : 'error',
      message: result
        ? 'Subdirectory created successfully. Please refresh the current directory.'
        : 'Directory creation failed.',
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async upload(req: ServerRequest, res: ServerResponse) {
    const data = req.locals.body;
    const currentDir = req.locals.query.get('p') || '';
    const filename = (req.locals.query.get('f') || '').replace(/\s+/g, '_').toLowerCase();
    let newName = (req.locals.query.get('n') || '').replace(/\s+/g, '_').toLowerCase();
    const force = req.locals.query.get('force') || '';
    const appData = apiCache.getAppData();
    const webPath = currentDir ? resolveSafePath(appData.webPath, currentDir, { allowRoot: true }) : null;
    if (!data || data.length < 1 || !webPath || !filename) {
      const response = {
        status: 'error',
        message: 'Wrong data.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    const allowExts = [
      '.jpg',
      '.jpeg',
      '.png',
      '.gif',
      '.webp',
      '.svg',
      '.tiff',
      '.ico',
      '.bmp',
      '.mp4',
      '.mp3',
      '.mov',
    ];
    const nowExt = filename.substring(filename.lastIndexOf('.'));
    if (!nowExt || !allowExts.includes(nowExt)) {
      const response = {
        status: 'error',
        message: 'Wrong extension.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    if (newName) {
      const newExt = newName.substring(newName.lastIndexOf('.'));
      if (nowExt !== newExt) {
        newName += nowExt;
      }
    } else {
      newName = filename;
    }

    if (!this.isSafeFilename(newName)) {
      const response = {
        status: 'error',
        message: 'Filename is not valid. Please rename it',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    const key = req.locals.query.get('key') as string;
    const chunkNumberStr = req.locals.query.get('chunkNumber') as string;
    const chunkNumber = Number(chunkNumberStr);
    const totalChunks = Number(req.locals.query.get('totalChunks') as string);
    const decryptedKey = key && adminApiHelper.decryptJson(key.replace(/ /g, '+'));
    const MAX_CHUNK_WINDOW_MS = 3600000;
    const keyBasicOk =
      Boolean(chunkNumberStr) &&
      Number.isInteger(chunkNumber) &&
      Number.isInteger(totalChunks) &&
      chunkNumber >= 0 &&
      totalChunks > 0 &&
      chunkNumber < totalChunks &&
      (chunkNumber === 0 ||
        (decryptedKey &&
          typeof decryptedKey.t === 'number' &&
          Date.now() - decryptedKey.t <= MAX_CHUNK_WINDOW_MS &&
          decryptedKey.ind === chunkNumber &&
          decryptedKey.cnt === totalChunks &&
          decryptedKey.fn === newName));

    if (!keyBasicOk) {
      const response = {
        status: 'error',
        message: 'Permission denied',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    if (!(await FsUtils.pathExist(webPath))) {
      const response = {
        status: 'error',
        message: 'Directory not found.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }
    const fullpath = resolveSafePath(webPath, newName, { allowRoot: false });
    if (!fullpath) {
      ApiHelper.sendJson(req, res, { status: 'error', message: 'Wrong data.' });
      return true;
    }
    const tempPath = `${fullpath}.uploading`;
    const fileExists = await FsUtils.pathExist(fullpath);
    const tempExists = await FsUtils.pathExist(tempPath);
    if (chunkNumber === 0) {
      if (fileExists && force !== '1') {
        const response = {
          status: 'error',
          message: 'A file with the same name already exists. Please select overwrite.',
        };
        ApiHelper.sendJson(req, res, response);
        return true;
      }
    } else {
      if (!tempExists) {
        const response = {
          status: 'error',
          message: 'File not found for appending.',
        };
        ApiHelper.sendJson(req, res, response);
        return true;
      }
    }

    const MAX_FILE_SIZE = 1024 * 1024 * 10; // MB
    if (!(await checkCumulativeUploadSize(tempPath, data, chunkNumber, totalChunks, MAX_FILE_SIZE))) {
      const response = {
        status: 'error',
        message: langHelper.getLang('shared:file_too_large'),
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }
    if (!(await useChunkKey(decryptedKey, { chunkNumber, totalChunks, targetKey: newName }))) {
      ApiHelper.sendJson(req, res, { status: 'error', message: 'Permission denied' });
      return true;
    }

    await FsUtils.writeUploadChunk(
      fullpath,
      data,
      chunkNumber,
      totalChunks,
      nowExt === '.svg'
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
      key: adminApiHelper.encryptJson(createChunkKeyPayload(chunkNumber, totalChunks, newName)),
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async delete(req: ServerRequest, res: ServerResponse) {
    const currentDir = req.locals.query.get('p') || '';
    const filename = req.locals.query.get('f') || '';
    const appData = apiCache.getAppData();
    const webPath = currentDir ? resolveSafePath(appData.webPath, currentDir, { allowRoot: true }) : null;
    if (!webPath || !filename || !this.isSafeFilename(filename)) {
      const response = {
        status: 'error',
        message: 'Wrong data.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    if (!(await FsUtils.pathExist(webPath))) {
      const response = {
        status: 'error',
        message: 'Directory not found.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }
    const fullpath = resolveSafePath(webPath, filename, { allowRoot: false });
    if (fullpath) {
      await FsUtils.unlinkFile(fullpath);
    }

    const response = {
      status: 'ok',
      message: 'File deleted successfully. Please refresh the current directory.',
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async delDir(req: ServerRequest, res: ServerResponse) {
    const currentDir = req.locals.query.get('p') || '';
    const appData = apiCache.getAppData();
    const webPath = resolveSafePath(appData.webPath, currentDir, { allowRoot: false });
    if (!currentDir || !webPath) {
      const response = {
        status: 'error',
        message: 'Wrong data.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    const result = await FsUtils.unlinkFolderEmpty(webPath);
    const response = {
      status: result ? 'ok' : 'error',
      message: result
        ? 'Directory deleted successfully. Please refresh the parent directory.'
        : 'Directory deletion failed.',
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async rename(req: ServerRequest, res: ServerResponse) {
    const currentDir = req.locals.query.get('p') || '';
    const filename = (req.locals.query.get('f') || '').toLowerCase();
    let newName = (req.locals.query.get('n') || '').toLowerCase();
    const dirResolved = currentDir ? resolveSafePath(apiCache.getAppData().webPath, currentDir, { allowRoot: true }) : null;
    if (
      !dirResolved ||
      !filename ||
      !this.isSafeFilename(filename) ||
      !newName ||
      !this.isSafeFilename(newName)
    ) {
      const response = {
        status: 'error',
        message: 'Wrong data.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    const nowExt = filename.substring(filename.lastIndexOf('.'));
    const newExt = newName.substring(newName.lastIndexOf('.'));
    if (nowExt !== newExt) {
      newName += nowExt;
    }

    const webPath = resolveSafePath(dirResolved, filename.toLowerCase(), { allowRoot: false });
    if (!webPath || !(await FsUtils.pathExist(webPath))) {
      const response = {
        status: 'error',
        message: 'File not found.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }
    const newPath = resolveSafePath(dirResolved, newName.toLowerCase(), { allowRoot: false });
    if (!newPath || (await FsUtils.pathExist(newPath))) {
      const response = {
        status: 'error',
        message: 'A file with the same name already exists. Cannot rename.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    const result = await FsUtils.rename(webPath, newPath);
    const response = {
      status: result ? 'ok' : 'error',
      message: result ? 'File renamed successfully.' : 'File rename failed.',
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async renameDir(req: ServerRequest, res: ServerResponse) {
    const currentDir = req.locals.query.get('p') || '';
    let newName = (req.locals.query.get('n') || '').toLowerCase();
    const appData = apiCache.getAppData();
    const webPath = resolveSafePath(appData.webPath, currentDir, { allowRoot: false });
    if (!currentDir || !webPath || !newName || !this.isSafeFilename(newName)) {
      const response = {
        status: 'error',
        message: 'Wrong data.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    if (!(await FsUtils.pathExist(webPath))) {
      const response = {
        status: 'error',
        message: 'Directory not found.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    const parentDir = path.dirname(webPath);
    const newPath = resolveSafePath(appData.webPath, path.relative(appData.webPath, path.join(parentDir, newName)), {
      allowRoot: false,
    });
    if (!newPath || (await FsUtils.pathExist(newPath))) {
      const response = {
        status: 'error',
        message: 'A directory with the same name already exists. Cannot rename.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    const result = await FsUtils.rename(webPath, newPath);
    const response = {
      status: result ? 'ok' : 'error',
      message: result ? 'Directory renamed successfully.' : 'Directory rename failed.',
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }
}
