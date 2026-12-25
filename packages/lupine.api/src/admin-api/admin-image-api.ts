import { ServerResponse } from 'http';
import {
  IApiBase,
  Logger,
  ApiRouter,
  ServerRequest,
  apiCache,
  FsUtils,
  ApiHelper,
  langHelper,
  CryptoUtils,
} from 'lupine.api';
import {
  checkCumulativeUploadSize,
  createChunkKeyPayload,
  resolveSafePath,
  sanitizeSvgContent,
} from '../lib/utils';
import path from 'path';
import { useChunkKey } from '../api/shared-limit';
import { adminApiHelper } from './admin-api-helper';
import * as fs from 'fs/promises';

export const serveUploadImage = async (req: ServerRequest, res: ServerResponse) => {
  return AdminImageApi.serverImage(req, res);
};

const IMG_ROOT_FOLDER = 'img_upload';
const logger = new Logger('admin-image-api');
export class AdminImageApi implements IApiBase {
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
    this.router.post('/rn-dir', this.renameDir.bind(this));
    this.router.post('/rename', this.rename.bind(this));
  }

  public static async serverImage(req: ServerRequest, res: ServerResponse) {
    const file_id = req.locals.urlParameters.get('id', '');
    if (!file_id || file_id.indexOf('.') < 0 || !/^(?!\.)(?!.*\.\.)[A-Za-z0-9_\-#.]+$/.test(file_id)) {
      const response = {
        status: 'error',
        message: langHelper.getLang('shared:wrong_data'),
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    const db = apiCache.getDb();
    const records = await db.selectObject('$__image', ['*'], {
      file_id,
    });
    if (records.length !== 1) {
      const response = {
        status: 'error',
        message: 'File not found.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    const appData = apiCache.getAppData();
    const imgRoot = path.join(appData.dataPath, IMG_ROOT_FOLDER);
    const dataPath = resolveSafePath(imgRoot, path.join(String(records[0].parent_full_path || ''), String(records[0].file_id)), {
      allowRoot: false,
    });
    if (!dataPath || !(await FsUtils.pathExist(dataPath))) {
      const response = {
        status: 'error',
        message: langHelper.getLang('shared:file_not_found'),
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }
    // redirect to \assets\images\no-image.jpg ?
    await ApiHelper.sendFile(req, res, dataPath);
    return true;
  }

  checkCurrentDir(currentDir: string): boolean {
    if (!currentDir || currentDir[0] !== '/' || currentDir.includes('..') || currentDir.includes('\\')) {
      return false;
    }
    if (currentDir === '/') return true;
    const segments = currentDir.split('/').filter(Boolean);
    return segments.every((seg) => /^(?!\.)(?!.*\.\.)[A-Za-z0-9_\-#.]+$/.test(seg));
  }

  isSafeFilename(s: string): boolean {
    return /^(?!\.)(?!.*\.\.)[A-Za-z0-9_\-#.]+$/.test(s);
  }

  isSafeFolderLabel(s: string): boolean {
    return Boolean(s && s.length <= 40 && !s.includes('..') && !/[<>:"/\\|?*\x00-\x1f]/.test(s));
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
    // subPath is id path
    let currentDir = req.locals.query.get('p') || '';
    if (!this.checkCurrentDir(currentDir)) {
      currentDir = '/';
    }

    if (currentDir.length > 1 && currentDir.endsWith('/')) {
      currentDir = currentDir.slice(0, -1);
    }
    const pathSections = currentDir.split('/').filter(Boolean);
    if (pathSections.length > 6) {
      const response = {
        status: 'error',
        message: 'Too many directory levels.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    const db = apiCache.getDb();
    if (currentDir !== '/') {
      const folderExist = await db.selectObject('$__image_folder', undefined, { full_path: currentDir });
      if (folderExist.length === 0) {
        const response = {
          status: 'error',
          message: 'Directory not found.',
        };
        ApiHelper.sendJson(req, res, response);
        return true;
      }
    }

    let folderIdMap: { [key: string]: string } = {};
    if (pathSections.length > 0) {
      let orSql =
        'SELECT folder_id, display_name FROM $__image_folder WHERE ' +
        pathSections.map((item) => `folder_id=?`).join(' OR ');
      const sectionRecords = await db.select(orSql, pathSections);
      if (sectionRecords.length !== pathSections.length) {
        const response = {
          status: 'error',
          message: 'Directory not found.',
        };
        ApiHelper.sendJson(req, res, response);
        return true;
      }
      sectionRecords.forEach((item: any) => {
        folderIdMap[item.folder_id] = item.display_name;
      });
    }

    const appData = apiCache.getAppData();
    const dataPath = path.join(appData.dataPath, IMG_ROOT_FOLDER, currentDir);

    const folders = await db.selectObject('$__image_folder', undefined, { parent_full_path: currentDir });
    const images = await db.selectObject('$__image', undefined, { parent_full_path: currentDir }, 'updatetime desc');
    let upFolders = [];
    if (currentDir.length > 1) {
      let upFolder = currentDir.slice(0, currentDir.lastIndexOf('/'));
      if (!upFolder) {
        upFolder = '/';
      }
      upFolders = await db.selectObject('$__image_folder', undefined, { parent_full_path: upFolder });
    }

    // const result = await this.listImageFiles(dataPath, currentDir);
    const response = {
      status: 'ok',
      result: {
        path: currentDir,
        // subDirs: result.subDirs,
        // files: result.files,
        folders,
        images,
        folderIdMap,
        upFolders,
      },
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async newDir(req: ServerRequest, res: ServerResponse) {
    // currentDir is id path
    let currentDir = req.locals.query.get('p') || '';
    const newDir = req.locals.query.get('f') || '';
    if (
      !this.checkCurrentDir(currentDir) ||
      !this.isSafeFolderLabel(newDir) ||
      newDir.length > 40 ||
      currentDir.length + newDir.length > 250 ||
      currentDir.split('/').length > 4
    ) {
      const response = {
        status: 'error',
        message: 'Wrong data.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    if (currentDir.length > 1 && currentDir.endsWith('/')) {
      currentDir = currentDir.slice(0, -1);
    }
    const db = apiCache.getDb();
    if (currentDir !== '/') {
      const records = await db.selectObject('$__image_folder', ['count(*) as cnt'], { full_path: currentDir });
      if (records.length !== 1 || records[0].cnt !== 1) {
        const response = {
          status: 'error',
          message: 'Parent directory not found.',
        };
        ApiHelper.sendJson(req, res, response);
        return true;
      }
    }

    const records = await db.selectObject('$__image_folder', ['count(*) as cnt'], {
      parent_full_path: currentDir,
      display_name: newDir,
    });
    if (records.length !== 1 || records[0].cnt !== 0) {
      const response = {
        status: 'error',
        message: 'Directory already exists.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    // Generate a random string as the actual directory name, not considering hierarchy, should be globally unique
    let folderId = CryptoUtils.randomCharNumberString(10);
    while (true) {
      const records = await db.selectObject('$__image_folder', ['count(*) as cnt'], { folder_id: folderId });
      if (records.length === 1 && records[0].cnt === 0) {
        break;
      }
      folderId = CryptoUtils.randomCharNumberString(10);
    }

    const appData = apiCache.getAppData();
    const dataPath = path.join(appData.dataPath, IMG_ROOT_FOLDER, currentDir, folderId);
    const result = await FsUtils.mkdir(dataPath);

    if (result) {
      await db.insertObject('$__image_folder', {
        folder_id: folderId,
        display_name: newDir,
        full_path: path.join(currentDir, folderId).replace(/\\/g, '/'),
        parent_full_path: currentDir,
      });
    }

    const response = {
      status: result ? 'ok' : 'error',
      message: result ? 'Directory created successfully.' : 'Directory creation failed.',
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async upload(req: ServerRequest, res: ServerResponse) {
    const data = req.locals.body;
    let currentDir = req.locals.query.get('p') || '';
    const filename = (req.locals.query.get('f') || '').replace(/\s+/g, '_');
    let newName = (req.locals.query.get('n') || '').replace(/\s+/g, '_');
    const force = req.locals.query.get('force') || '';
    if (!data || data.length < 1 || !this.checkCurrentDir(currentDir) || !filename) {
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
    const nowExt = filename.substring(filename.lastIndexOf('.')).toLocaleLowerCase();
    if (!nowExt || !allowExts.includes(nowExt)) {
      const response = {
        status: 'error',
        message: 'Wrong extension.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    if (newName) {
      const newExt = newName.substring(newName.lastIndexOf('.')).toLocaleLowerCase();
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

    if (currentDir === '/') {
      const response = {
        status: 'error',
        message: 'Cannot upload files to the root directory.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    if (currentDir.length > 1 && currentDir.endsWith('/')) {
      currentDir = currentDir.slice(0, -1);
    }

    if (newName.length > 40) {
      const response = {
        status: 'error',
        message: 'File name is too long.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }
    // Convert extension to lowercase
    newName = newName.slice(0, -nowExt.length) + nowExt;

    const key = req.locals.query.get('key') as string;
    const chunkNumberStr = req.locals.query.get('chunkNumber') as string;
    const chunkNumber = Number(chunkNumberStr);
    const totalChunks = Number(req.locals.query.get('totalChunks') as string);
    const decryptedKey = key && adminApiHelper.decryptJson(key.replace(/ /g, '+'));
    const validKeyTime = decryptedKey && typeof decryptedKey.t === 'number' && Date.now() - decryptedKey.t <= 3600000;
    const keyNG =
      !chunkNumberStr ||
      !Number.isInteger(chunkNumber) ||
      !Number.isInteger(totalChunks) ||
      chunkNumber < 0 ||
      totalChunks <= 0 ||
      chunkNumber >= totalChunks ||
      (chunkNumber !== 0 &&
        (!decryptedKey || !validKeyTime || decryptedKey.ind !== chunkNumber || decryptedKey.cnt !== totalChunks || decryptedKey.fn !== newName));

    if (keyNG) {
      const response = {
        status: 'error',
        message: 'Permission denied',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }
    const MAX_FILE_SIZE = 1024 * 1024 * 10; // MB

    const db = apiCache.getDb();
    const hasRecord = await db.selectObject('$__image_folder', ['*'], { full_path: currentDir });
    if (hasRecord.length !== 1) {
      const response = {
        status: 'error',
        message: 'Directory not found.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    let file_id = '';
    const imgRecords = await db.selectObject('$__image', ['*'], {
      parent_full_path: currentDir,
      display_name: newName,
    });
    if (chunkNumber === 0) {
      if (force !== '1' && imgRecords.length > 0) {
        const response = {
          status: 'error',
          message: '同名文件已存在',
        };
        ApiHelper.sendJson(req, res, response);
        return true;
      }
      if (!imgRecords || imgRecords.length !== 1) {
        file_id = CryptoUtils.randomCharNumberString(12) + nowExt;
        while (true) {
          const records = await db.selectObject('$__image', ['count(*) as cnt'], {
            file_id,
          });
          if (records.length === 1 && records[0].cnt === 0) {
            break;
          }
          file_id = CryptoUtils.randomCharNumberString(12) + nowExt;
        }
      } else {
        file_id = imgRecords[0].file_id;
      }
    } else {
      if (!imgRecords || imgRecords.length !== 1) {
        const response = {
          status: 'error',
          message: 'File not found.',
        };
        ApiHelper.sendJson(req, res, response);
        return true;
      }

      file_id = imgRecords[0].file_id;
    }

    const appData = apiCache.getAppData();
    const imgRoot = path.join(appData.dataPath, IMG_ROOT_FOLDER);
    const dataPath = resolveSafePath(imgRoot, currentDir, { allowRoot: false });

    if (!dataPath || !(await FsUtils.pathExist(dataPath))) {
      const response = {
        status: 'error',
        message: 'Current directory not found.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }
    const fullpath = resolveSafePath(dataPath, file_id, { allowRoot: false });
    if (!fullpath) {
      ApiHelper.sendJson(req, res, { status: 'error', message: 'Wrong data.' });
      return true;
    }
    if (!(await checkCumulativeUploadSize(`${fullpath}.uploading`, data, chunkNumber, totalChunks, MAX_FILE_SIZE))) {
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

    if (chunkNumber === 0 && (!imgRecords || imgRecords.length !== 1)) {
      await db.insertObject('$__image', {
        file_id,
        display_name: newName,
        parent_full_path: currentDir,
        version: 1,
        updatetime: Date.now(),
      });
    } else if (chunkNumber === totalChunks - 1 && imgRecords && imgRecords.length === 1) {
      await db.updateObject('$__image', { version: imgRecords[0].version + 1, updatetime: Date.now() }, { file_id });
    }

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
    const file_id = req.locals.query.get('f') || '';
    if (!file_id || !this.isSafeFilename(file_id)) {
      const response = {
        status: 'error',
        message: 'Wrong data.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    const db = apiCache.getDb();
    const records = await db.selectObject('$__image', ['*'], {
      file_id,
    });
    if (records.length !== 1) {
      const response = {
        status: 'error',
        message: 'File not found.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    const appData = apiCache.getAppData();
    const imgRoot = path.join(appData.dataPath, IMG_ROOT_FOLDER);
    const dataPath = resolveSafePath(imgRoot, records[0].parent_full_path || '', { allowRoot: true });
    if (!dataPath || !(await FsUtils.pathExist(dataPath))) {
      const response = {
        status: 'error',
        message: 'Current directory not found.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }
    const fullpath = resolveSafePath(dataPath, records[0].file_id, { allowRoot: false });
    if (fullpath) {
      await FsUtils.unlinkFile(fullpath);
    }
    await db.deleteObject('$__image', { file_id });

    const response = {
      status: 'ok',
      message: 'File deleted successfully. Please refresh the current directory.',
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async delDir(req: ServerRequest, res: ServerResponse) {
    let currentDir = req.locals.query.get('p') || '';
    if (!this.checkCurrentDir(currentDir)) {
      const response = {
        status: 'error',
        message: 'Wrong data.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    if (currentDir === '/') {
      const response = {
        status: 'error',
        message: 'Cannot delete root directory.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    if (currentDir.length > 1 && currentDir.endsWith('/')) {
      currentDir = currentDir.slice(0, -1);
    }

    const db = apiCache.getDb();
    const hasRecord = await db.selectObject('$__image_folder', ['count(*) as cnt'], { full_path: currentDir });
    if (hasRecord.length !== 1 || hasRecord[0].cnt !== 1) {
      const response = {
        status: 'error',
        message: 'Directory not found.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    const subFolders = await db.selectObject('$__image_folder', ['count(*) as cnt'], { parent_full_path: currentDir });
    if (subFolders.length !== 1 || subFolders[0].cnt !== 0) {
      const response = {
        status: 'error',
        message: 'Directory is not empty (has sub-directories).',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    const records = await db.selectObject('$__image', ['count(*) as cnt'], { parent_full_path: currentDir });
    if (records.length !== 1 || records[0].cnt !== 0) {
      const response = {
        status: 'error',
        message: 'Directory is not empty (has files).',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    const appData = apiCache.getAppData();
    const imgRoot = path.join(appData.dataPath, IMG_ROOT_FOLDER);
    const dataPath = resolveSafePath(imgRoot, currentDir, { allowRoot: false });
    if (!dataPath) {
      ApiHelper.sendJson(req, res, { status: 'error', message: 'Wrong data.' });
      return true;
    }

    let result = await FsUtils.unlinkFolderEmpty(dataPath);
    if (!result && !(await FsUtils.pathExist(dataPath))) {
      result = true;
    }
    if (result) {
      await db.deleteObject('$__image_folder', { full_path: currentDir });
    }
    const response = {
      status: result ? 'ok' : 'error',
      message: result ? 'Directory deleted successfully.' : 'Directory deletion failed.',
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async rename(req: ServerRequest, res: ServerResponse) {
    const file_id = req.locals.query.get('f') || '';
    let newName = req.locals.query.get('n') || '';
    if (!file_id || !this.isSafeFilename(file_id) || !newName || !this.isSafeFilename(newName)) {
      const response = {
        status: 'error',
        message: 'Wrong data.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    const db = apiCache.getDb();
    const records = await db.selectObject('$__image', ['*'], {
      file_id,
    });
    if (records.length !== 1) {
      const response = {
        status: 'error',
        message: 'File not found.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    const nowExt = records[0].display_name.substring(records[0].display_name.lastIndexOf('.')).toLowerCase();
    const newExt = newName.substring(newName.lastIndexOf('.')).toLowerCase();
    if (nowExt !== newExt) {
      newName += nowExt;
    }
    // Convert extension to lowercase
    newName = newName.slice(0, -nowExt.length) + nowExt.toLowerCase();

    await db.updateObject('$__image', { display_name: newName }, { file_id });
    const response = {
      status: 'ok',
      message: 'File renamed successfully.',
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  async renameDir(req: ServerRequest, res: ServerResponse) {
    const currentDir = req.locals.query.get('p') || '';
    let newName = req.locals.query.get('n') || '';
    if (!this.checkCurrentDir(currentDir) || !this.isSafeFolderLabel(newName)) {
      const response = {
        status: 'error',
        message: 'Wrong data.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    const db = apiCache.getDb();
    const records = await db.selectObject('$__image_folder', ['*'], {
      full_path: currentDir,
    });
    if (records.length !== 1) {
      const response = {
        status: 'error',
        message: 'Directory not found.',
      };
      ApiHelper.sendJson(req, res, response);
      return true;
    }

    await db.updateObject('$__image_folder', { display_name: newName }, { full_path: currentDir });
    const response = {
      status: 'ok',
      message: 'Directory renamed successfully.',
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }
}
