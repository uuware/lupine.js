// const request = require('request');
import * as fs from 'fs';
import * as path from 'path';
import { IncomingHttpHeaders, ServerResponse } from 'http';
import { Logger } from '../lib';
import { ServerRequest } from '../models/locals-props';
import { handler403, handler404, handler500 } from '../shared/handle-status';
import { serverSideRenderPage } from './server-render';
import { apiCache } from './api-cache';
import { defaultSSOptions, isSkipSsrUrl, serveStaticFileStream } from './static-server-helper';
import { setSafeCorsHeaders } from '../lib/utils/cors-helper';
import { sanitizeUrlForLog } from '../lib/utils/safe-path';
import { maintenanceGate } from './maintenance';

const getHeaderValue = (headers: IncomingHttpHeaders, name: string) => {
  const value = headers[name];
  if (Array.isArray(value)) return value.join(', ');
  return value?.trim() || '';
};

const sanitizeLogValue = (val: string): string => String(val || '').replace(/[\r\n\x00-\x1f]/g, ' ');

export class StaticServer {
  logger = new Logger('StaticServer');

  private isSkipSsr(requestPath: string): boolean {
    return isSkipSsrUrl(requestPath, defaultSSOptions.skipSsrPaths);
  }

  private async sendFile(req: ServerRequest, res: ServerResponse, realPath: string, requestPath: string, contentType?: string) {
    return serveStaticFileStream(req, res, realPath, requestPath, defaultSSOptions, contentType, this.logger);
  }

  async processRequest(req: ServerRequest, res: ServerResponse, rootUrl?: string) {
    const remoteAddress = req.socket.remoteAddress || '';
    const xRealIp = sanitizeLogValue(getHeaderValue(req.headers, 'x-real-ip'));
    const xForwardedFor = sanitizeLogValue(getHeaderValue(req.headers, 'x-forwarded-for'));
    const userAgent = sanitizeLogValue(getHeaderValue(req.headers, 'user-agent'));
    const xForwardedForStr = xForwardedFor && xForwardedFor !== xRealIp ? `, xForwardedFor: ${xForwardedFor}` : '';
    this.logger.info(
      `StaticServer, host: ${sanitizeLogValue(req.locals.host)}, remoteAddress: ${remoteAddress}, xRealIp: ${xRealIp}${xForwardedForStr}, userAgent: ${userAgent}, url: ${sanitizeUrlForLog(req.locals.url)}`
    );

    const hostPath = apiCache.getAsyncStore().hostPath;
    // the path, and the query of the address (the page that the server renders reads it: /search?q=…)
    const [pathOnly, ownQuery] = (rootUrl || req.locals.urlWithoutQuery).split('?');
    const urlSplit = [pathOnly, ownQuery ?? (req.locals.url || '').split('?')[1]];
    const triggerSSR = async () => {
      // an address like a file (/news.php) that is none is a page as the others: closed in the maintenance mode too
      if (path.extname(urlSplit[0]) && (await maintenanceGate(urlSplit[0], req, res, { page: true }))) return true;
      await serverSideRenderPage(hostPath.appName, hostPath.webPath, urlSplit[0], urlSplit[1], req, res);
      return true;
    };

    const isFileSafe = async (p: string) => {
      try {
        return (await fs.promises.lstat(p)).isFile();
      } catch {
        return false;
      }
    };

    const resolveSafePath = async (webPath: string, rawUrl: string) => {
      let decodedPath: string;
      try {
        decodedPath = decodeURIComponent(rawUrl);
      } catch {
        return null; // Malformed URI
      }

      if (decodedPath.includes('\0')) return null;

      const resolvedWebPath = path.resolve(webPath);
      const targetPath = path.join(resolvedWebPath, decodedPath);
      const webPathWithSep = resolvedWebPath.endsWith(path.sep) ? resolvedWebPath : resolvedWebPath + path.sep;

      // 1. FAST MEMORY CHECK: Prevent OOM/DOS by stripping 99.9% of attacks in O(1) time
      if (!targetPath.startsWith(webPathWithSep) && targetPath !== resolvedWebPath) {
        return null;
      }

      // 2. ABSOLUTE OS CHECK: Prevent Symlink attacks (resolving both webPath and targetPath)
      // NOTE: We do not try/catch realpath(targetPath) here because callers rely on ENOENT for SSR fallback.
      const realWebPath = await fs.promises.realpath(resolvedWebPath).catch(() => resolvedWebPath);
      const realWebPathWithSep = realWebPath.endsWith(path.sep) ? realWebPath : realWebPath + path.sep;
      const realTargetPath = await fs.promises.realpath(targetPath);

      if (!realTargetPath.startsWith(realWebPathWithSep) && realTargetPath !== realWebPath) {
        return null; // Symlink attack! Deny
      }

      return realTargetPath;
    };

    try {
      if (urlSplit[0] === '/' || urlSplit[0] === '/index.html') {
        return await triggerSSR();
      }

      const realPath = await resolveSafePath(hostPath.webPath, urlSplit[0]);
      if (!realPath) {
        this.logger.warn(`ACCESS DENIED or Malformed URI: ${urlSplit[0]}`);
        handler403(res, `ACCESS DENIED: ${urlSplit[0]}`);
        return true;
      }

      // console.log(`${process.pid} - request: ${realPath}`);

      let finalPath = '';
      if ((await fs.promises.lstat(realPath)).isDirectory()) {
        if (this.isSkipSsr(urlSplit[0])) {
          this.logger.warn(`Directory not found (SSR skipped): ${urlSplit[0]}`);
          handler404(res, `File not found: ${urlSplit[0]}`);
          return true;
        }
        return await triggerSSR();
      } else {
        // it's a file, and if it's index.html and the same directory has index.js, it will trigger SSR
        if (path.basename(realPath) === 'index.html' && (await isFileSafe(path.join(path.dirname(realPath), 'index.js')))) {
          return await triggerSSR();
        }
        finalPath = realPath;
      }

      // now we need to send finalPath file. If finalPath doesn't exist, it will cause error and jump to serverSideRenderPage
      try {
        // Validate Origin against trusted hosts instead of wildcard '*'
        setSafeCorsHeaders(req, res, false);
        await this.sendFile(req, res, finalPath, urlSplit[0]);
      } catch (err: any) {
        this.logger.warn(`File not found: ${urlSplit[0]}`);
        handler404(res, `File not found: ${urlSplit[0]}`);
      }
      return true;
    } catch (err: any) {
      // file doesn't exist
      if (err.code === 'ENOENT') {
        if (this.isSkipSsr(urlSplit[0])) {
          this.logger.warn(`File not found (SSR skipped): ${urlSplit[0]}`);
          handler404(res, `File not found: ${urlSplit[0]}`);
          return true;
        }
        await triggerSSR();
      } else {
        this.logger.error(`Error for: ${urlSplit[0]}`, err);
        handler500(res, 'Internal Server Error');
      }
      return true;
    }
  }
}
