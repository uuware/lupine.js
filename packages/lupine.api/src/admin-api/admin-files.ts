import * as fs from 'fs/promises';
import { createReadStream, Stats } from 'fs';
import path from 'path';
import { ServerResponse } from 'http';
import { pipeline } from 'stream/promises';
import { ApiHelper, ApiRouter, FsUtils, IApiBase, ServerRequest, adminApiHelper, apiCache, langHelper } from 'lupine.api';
import { serverContentType } from '../api/static-server-helper';
import { isDevFilesEnabled, machineRootDir } from './admin-api-helper';
import {
  checkCumulativeUploadSize,
  createChunkKeyPayload,
  resolveSafePath,
  sanitizeSvgContent,
  validateAndConsumeChunkKey,
} from '../lib/utils';
import { tarGzFolder } from '../lib/utils/tar-gz';
import { BadRequestException, ConflictException, HttpException, NotFoundException } from '../shared/http-exceptions';
import { adminAudit } from './admin-audit';

export const FILES_TEXT_MAX = 2 * 1024 * 1024;
const FILES_UPLOAD_MAX = 800 * 1024 * 1024;
const FILES_FIND_MAX = 500;
const PREVIEW = /^(image\/(png|jpeg|gif|webp|avif|svg\+xml|x-icon)|audio\/|video\/|application\/pdf$)/;

type Root = { key: string; label: string; dir: string };

/** files that hold secrets: they are never listed, read or written without DEV_ENABLE_FILES, and not changed unconfirmed */
export const isSensitiveFile = (name: string) => /^\.env/i.test(name) || /\.(pem|key|pfx|p12)$/i.test(name);

/**
 * The files of the server in folders ("roots"): the web files, the data and the logs of the app. With
 * DEV_ENABLE_FILES=true (like DEV_ENABLE_SHELL, as it means the same: who writes code runs it) also the built server and
 * the project folder with its .env files; with TEMPORARY_DEV_ADMIN (admin-api-helper.ts) also the root folder of the
 * machine. Links are followed only inside of their root.
 */
export class AdminFiles implements IApiBase {
  protected router = new ApiRouter();

  constructor() {
    this.router.use('/roots', this.roots.bind(this));
    this.router.use('/list', this.list.bind(this));
    this.router.get('/download', this.download.bind(this));
    this.router.use('/text', this.text.bind(this));
    this.router.post('/save-text', this.saveText.bind(this));
    this.router.post('/upload', this.upload.bind(this));
    this.router.post('/mkdir', this.mkdir.bind(this));
    this.router.post('/new-file', this.newFile.bind(this));
    this.router.post('/rename', this.rename.bind(this));
    this.router.post('/remove', this.remove.bind(this));
  }

  public getRouter(): ApiRouter {
    return this.router;
  }

  private allRoots(): Root[] {
    const app = apiCache.getAppData();
    const list: Root[] = [
      { key: 'web', label: 'Web', dir: app.webPath },
      { key: 'data', label: 'Data', dir: app.dataPath },
      { key: 'log', label: 'Logs', dir: path.resolve(app.apiPath, '../../log') },
    ];
    if (isDevFilesEnabled()) {
      list.push(
        { key: 'server', label: 'Server (all apps)', dir: path.resolve(app.apiPath, '..') },
        { key: 'project', label: 'Project folder', dir: path.resolve(app.apiPath, '../../..') }
      );
    }
    const machine = machineRootDir();
    if (machine) list.push({ key: 'machine', label: `Machine (${machine})`, dir: machine });
    return list;
  }

  private root(key: unknown): Root {
    const root = this.allRoots().find((r) => r.key === (key || 'web'));
    if (!root) throw new NotFoundException('Unknown root');
    return root;
  }

  private resolve(root: Root, rel: unknown, allowRoot = false): string {
    const abs = resolveSafePath(root.dir, String(rel ?? '/'), { allowRoot });
    if (!abs) throw new BadRequestException('Invalid path');
    if (!isDevFilesEnabled() && path.relative(root.dir, abs).split(path.sep).some(isSensitiveFile)) {
      throw new NotFoundException('Not found');
    }
    return abs;
  }

  private async existing(root: Root, rel: unknown, allowRoot = false): Promise<{ abs: string; st: Stats }> {
    const abs = this.resolve(root, rel, allowRoot);
    const st = await fs.stat(abs).catch(() => null);
    if (!st) throw new NotFoundException('Not found');
    return { abs, st };
  }

  /** changing a file with secrets needs a second confirmation of the user */
  private confirmSensitive(names: string[], confirmed: unknown) {
    const hit = names.filter(isSensitiveFile);
    if (hit.length && confirmed !== true && confirmed !== '1') {
      throw new HttpException(428, `${hit.join(', ')} holds settings or keys of the server: please confirm`);
    }
  }

  private body(req: ServerRequest): any {
    const data = req.locals.json();
    if (!data || Array.isArray(data)) throw new BadRequestException(langHelper.getLang('shared:wrong_data'));
    return data;
  }

  private async info(dir: string, rel: string, name: string) {
    const abs = path.join(dir, name);
    const lst = await fs.lstat(abs);
    const st = lst.isSymbolicLink() ? await fs.stat(abs).catch(() => lst) : lst;
    return {
      name,
      path: (rel === '/' ? '' : rel) + '/' + name,
      dir: st.isDirectory(),
      size: st.isDirectory() ? 0 : st.size,
      mtime: st.mtimeMs,
      mode: (st.mode & 0o777).toString(8),
      link: lst.isSymbolicLink(),
    };
  }

  private hidden(name: string) {
    return name.endsWith('.uploading') || (!isDevFilesEnabled() && isSensitiveFile(name));
  }

  async roots(req: ServerRequest, res: ServerResponse) {
    const roots = [];
    for (const r of this.allRoots()) if (await FsUtils.pathExist(r.dir)) roots.push({ key: r.key, label: r.label });
    return ApiHelper.sendJson(req, res, { status: 'ok', roots });
  }

  // { root, path, q? }: the entries of a folder, or those below it whose name contains q
  async list(req: ServerRequest, res: ServerResponse) {
    const data = this.body(req);
    const root = this.root(data.root);
    const { abs, st } = await this.existing(root, data.path, true);
    if (!st.isDirectory()) throw new BadRequestException('Not a folder');
    const relOf = (dir: string) => '/' + path.relative(root.dir, dir).split(path.sep).join('/');
    const q = String(data.q || '').trim().toLowerCase();
    const items: any[] = [];
    const queue = [abs];
    let visited = 0;
    while (queue.length && items.length < (q ? FILES_FIND_MAX : Infinity) && visited < 100000) {
      const dir = queue.shift()!;
      for (const e of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
        visited++;
        if (this.hidden(e.name)) continue;
        if (q && e.isDirectory()) queue.push(path.join(dir, e.name));
        if (q && !e.name.toLowerCase().includes(q)) continue;
        const item = await this.info(dir, relOf(dir), e.name).catch(() => null);
        item && items.push(item);
      }
    }
    return ApiHelper.sendJson(req, res, { status: 'ok', root: root.key, path: relOf(abs), items: items.slice(0, 5000) });
  }

  // ?root=&path=[&inline=1]: a file, or a folder as .tar.gz
  async download(req: ServerRequest, res: ServerResponse) {
    const query = req.locals.query;
    const { abs, st } = await this.existing(this.root(query.get('root')), query.get('path'), true);
    const name = path.basename(abs) + (st.isDirectory() ? '.tar.gz' : '');
    const type = serverContentType[path.extname(abs).slice(1).toLowerCase()] || 'application/octet-stream';
    const inline = st.isFile() && query.get('inline') === '1' && PREVIEW.test(type);
    res.writeHead(200, {
      'Content-Type': st.isDirectory() ? 'application/gzip' : inline ? type : 'application/octet-stream',
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      ...(st.isFile() ? { 'Content-Length': st.size } : {}),
    });
    if (st.isDirectory()) await tarGzFolder(abs, res, (n) => this.hidden(n));
    else await pipeline(createReadStream(abs, st.size ? { end: st.size - 1 } : {}), res);
    return true;
  }

  async text(req: ServerRequest, res: ServerResponse) {
    const data = this.body(req);
    const { abs, st } = await this.existing(this.root(data.root), data.path);
    if (!st.isFile()) throw new BadRequestException('Not a file');
    if (st.size > FILES_TEXT_MAX) throw new BadRequestException('The file is too large to be edited here');
    const buf = await fs.readFile(abs);
    let content: string;
    try {
      if (buf.subarray(0, 8192).includes(0)) throw new Error();
      content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buf);
    } catch {
      throw new BadRequestException('Not a text file');
    }
    return ApiHelper.sendJson(req, res, { status: 'ok', content, mtime: st.mtimeMs, size: st.size });
  }

  // { root, path, content, mtime (of the version that was opened), force?, sensitive? }
  async saveText(req: ServerRequest, res: ServerResponse) {
    const data = this.body(req);
    const root = this.root(data.root);
    const { abs, st } = await this.existing(root, data.path);
    if (!st.isFile() || typeof data.content !== 'string') throw new BadRequestException('Not a file');
    if (Buffer.byteLength(data.content) > FILES_TEXT_MAX) throw new BadRequestException('The text is too large');
    this.confirmSensitive([path.basename(abs)], data.sensitive);
    if (!data.force && Number(data.mtime) !== st.mtimeMs) {
      throw new ConflictException('The file was changed after it was opened');
    }
    // a link inside of the root is written through
    const real = await fs.realpath(abs);
    const tmp = `${real}.${process.pid}.${Date.now().toString(36)}.uploading`;
    try {
      await fs.writeFile(tmp, data.content, { flag: 'wx', mode: st.mode & 0o777 });
      await fs.rename(tmp, real);
    } finally {
      await fs.rm(tmp, { force: true });
    }
    await adminAudit(req, 'file.write', { root: root.key, path: data.path });
    return ApiHelper.sendJson(req, res, { status: 'ok', mtime: (await fs.stat(real)).mtimeMs });
  }

  // ?root=&path=<file>[&overwrite=1][&sensitive=1], in chunks (uploadFile of lupine.core)
  async upload(req: ServerRequest, res: ServerResponse) {
    const query = req.locals.query;
    const root = this.root(query.get('root'));
    const rel = query.get('path');
    const abs = this.resolve(root, rel);
    const data = req.locals.body;
    const chunkNumber = Number(query.get('chunkNumber') ?? NaN);
    const totalChunks = Number(query.get('totalChunks') ?? NaN);
    const name = path.basename(abs);
    const key = (query.get('key') || '').replace(/ /g, '+');
    this.confirmSensitive([name], query.get('sensitive'));
    if (!data || !data.length) throw new BadRequestException(langHelper.getLang('shared:wrong_data'));
    const parent = await fs.stat(path.dirname(abs)).catch(() => null);
    if (!parent?.isDirectory()) throw new NotFoundException('Folder not found');
    const st = await fs.lstat(abs).catch(() => null);
    if (st?.isDirectory() || (st && query.get('overwrite') !== '1')) throw new ConflictException(`${name} already exists`);
    if (!(await checkCumulativeUploadSize(`${abs}.uploading`, data, chunkNumber, totalChunks, FILES_UPLOAD_MAX))) {
      throw new BadRequestException(langHelper.getLang('shared:file_too_large'));
    }
    const target = root.key + ':' + rel;
    const chunkKey = key && adminApiHelper.decryptJson(key);
    if (!validateAndConsumeChunkKey(chunkKey, { chunkNumber, totalChunks, targetKey: target })) {
      throw new HttpException(403, langHelper.getLang('shared:permission_denied'));
    }
    // a link in the place of the part would be written through
    if ((await fs.lstat(`${abs}.uploading`).catch(() => null))?.isSymbolicLink()) await fs.rm(`${abs}.uploading`);
    await FsUtils.writeUploadChunk(abs, data, chunkNumber, totalChunks, {
      onFinalizeTemp: async (tmp) => {
        if (/\.svg$/i.test(name)) await fs.writeFile(tmp, sanitizeSvgContent(await fs.readFile(tmp, 'utf8')), 'utf8');
        // an env file or a key: only the owner (the server's user) reads it
        if (isSensitiveFile(name)) await fs.chmod(tmp, 0o600).catch(() => {});
      },
    });
    if (chunkNumber === totalChunks - 1) await adminAudit(req, 'file.upload', { root: root.key, path: rel });
    return ApiHelper.sendJson(req, res, {
      status: 'ok',
      chunkNumber,
      totalChunks,
      message: langHelper.getLang('shared:file_part_updated'),
      key: adminApiHelper.encryptJson(createChunkKeyPayload(chunkNumber, totalChunks, target)),
    });
  }

  async mkdir(req: ServerRequest, res: ServerResponse) {
    const data = this.body(req);
    const root = this.root(data.root);
    const abs = this.resolve(root, data.path);
    if (await FsUtils.pathExist(abs)) throw new ConflictException('Already exists');
    await fs.mkdir(abs);
    await adminAudit(req, 'file.mkdir', { root: root.key, path: data.path });
    return ApiHelper.sendJson(req, res, { status: 'ok' });
  }

  async newFile(req: ServerRequest, res: ServerResponse) {
    const data = this.body(req);
    const root = this.root(data.root);
    const abs = this.resolve(root, data.path);
    this.confirmSensitive([path.basename(abs)], data.sensitive);
    try {
      await fs.writeFile(abs, '', { flag: 'wx' });
    } catch (e: any) {
      throw e.code === 'EEXIST' ? new ConflictException('Already exists') : new NotFoundException('Folder not found');
    }
    await adminAudit(req, 'file.new', { root: root.key, path: data.path });
    return ApiHelper.sendJson(req, res, { status: 'ok' });
  }

  // { root, from, to, sensitive? }: also moves inside of the root; never overwrites
  async rename(req: ServerRequest, res: ServerResponse) {
    const data = this.body(req);
    const root = this.root(data.root);
    const { abs: from } = await this.existing(root, data.from);
    const to = this.resolve(root, data.to);
    this.confirmSensitive([path.basename(from), path.basename(to)], data.sensitive);
    if (to.startsWith(from + path.sep)) throw new BadRequestException('A folder cannot be moved into itself');
    const [a, b] = [await fs.lstat(from), await fs.lstat(to).catch(() => null)];
    // the same entry: only upper and lower case change (macOS, Windows)
    if (b && (a.ino !== b.ino || a.dev !== b.dev)) throw new ConflictException('Already exists');
    const isSvg = /\.svg$/i.test(to) && !/\.svg$/i.test(from) && a.isFile();
    if (isSvg) await fs.writeFile(from, sanitizeSvgContent(await fs.readFile(from, 'utf8')), 'utf8');
    try {
      await fs.rename(from, to);
    } catch {
      throw new NotFoundException('Folder not found');
    }
    await adminAudit(req, 'file.rename', { root: root.key, from: data.from, to: data.to });
    return ApiHelper.sendJson(req, res, { status: 'ok' });
  }

  // { root, path, recursive? }
  async remove(req: ServerRequest, res: ServerResponse) {
    const data = this.body(req);
    const root = this.root(data.root);
    const abs = this.resolve(root, data.path);
    this.confirmSensitive([path.basename(abs)], data.sensitive);
    const st = await fs.lstat(abs).catch(() => null);
    if (!st) throw new NotFoundException('Not found');
    if (st.isDirectory() && data.recursive !== true && (await fs.readdir(abs)).length) {
      throw new ConflictException('The folder is not empty');
    }
    await fs.rm(abs, { recursive: st.isDirectory() });
    await adminAudit(req, 'file.remove', { root: root.key, path: data.path });
    return ApiHelper.sendJson(req, res, { status: 'ok' });
  }
}
