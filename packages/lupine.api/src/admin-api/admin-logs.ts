import { createReadStream } from 'fs';
import path from 'path';
import { ServerResponse } from 'http';
import { pipeline } from 'stream/promises';
import { ApiHelper, ApiRouter, FsUtils, IApiBase, ServerRequest, apiCache, resolveSafePath } from 'lupine.api';
import { NotFoundException } from '../shared/http-exceptions';

/** The log files of this server; their lines come from /release/tail-log. */
export class AdminLogs implements IApiBase {
  protected router = new ApiRouter();

  constructor() {
    this.router.use('/files', this.files.bind(this));
    this.router.get('/download', this.download.bind(this));
  }

  public getRouter(): ApiRouter {
    return this.router;
  }

  private logDir() {
    return path.resolve(apiCache.getAppData().apiPath, '../../log');
  }

  async files(req: ServerRequest, res: ServerResponse) {
    const files = [];
    for (const name of await FsUtils.getDirAndFiles(this.logDir())) {
      const info = await FsUtils.fileInfo(path.join(this.logDir(), name));
      if (info?.isFile && !name.startsWith('.')) files.push({ name, size: info.size, mtime: info.mtime });
    }
    files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    return ApiHelper.sendJson(req, res, { status: 'ok', files });
  }

  async download(req: ServerRequest, res: ServerResponse) {
    const name = req.locals.query.get('name') || '';
    const file = resolveSafePath(this.logDir(), name, { allowRoot: false });
    const info = file ? await FsUtils.fileInfo(file) : undefined;
    if (!file || !info?.isFile) throw new NotFoundException('Log file not found');
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(file))}`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    // only what was there at the start: the active log grows
    await pipeline(createReadStream(file, info.size ? { end: info.size - 1 } : {}), res);
    return true;
  }
}
