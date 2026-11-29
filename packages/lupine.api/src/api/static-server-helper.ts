// const request = require('request');
import * as fs from 'fs';
import * as path from 'path';
import { ServerResponse } from 'http';
import { Logger } from '../lib';
import { ServerRequest } from '../models/locals-props';
import { handler404, handler500 } from '../shared/handle-status';
import { defaultServerContentType } from './server-content-type';

export const serverContentType: Record<string, string> = { ...defaultServerContentType };

export const bindServerContentType = (customContentType?: Record<string, string>) => {
  if (customContentType) {
    Object.assign(serverContentType, customContentType);
    if (defaultSSOptions.serverContentType) {
      Object.assign(defaultSSOptions.serverContentType, customContentType);
    } else {
      defaultSSOptions.serverContentType = { ...customContentType };
    }
  }
};

export interface StaticServerOptions {
  // Can be a global max-age (in seconds), or a map of extensions to max-age.
  maxAge?: number | Record<string, number>;
  etag?: boolean;
  lastModified?: boolean;
  setHeaders?: (res: ServerResponse, path: string, stat: fs.Stats) => void;
  serverContentType?: Record<string, string>;
  skipSsrPaths?: string[] | string;
}

export const defaultSSOptions: StaticServerOptions = {
  maxAge: {
    html: 0,
    htm: 0,
    json: 0,
    js: 31536000, // 365 days (1 year)
    mjs: 31536000, // 365 days (1 year)
    css: 31536000, // 365 days (1 year)
    woff: 31536000, // 365 days (1 year)
    woff2: 31536000, // 365 days (1 year)
    ttf: 31536000, // 365 days (1 year)
    eot: 31536000, // 365 days (1 year)
    default: 604800, // 7 days (1 week)
  },
  etag: true,
  lastModified: true,
  skipSsrPaths: [],
};
export const bindStaticServerOptions = (options?: Partial<StaticServerOptions>) => {
  if (options?.maxAge) {
    if (typeof options.maxAge === 'number') {
      defaultSSOptions.maxAge = options.maxAge;
    } else {
      defaultSSOptions.maxAge = {
        ...(typeof defaultSSOptions.maxAge === 'object' ? defaultSSOptions.maxAge : {}),
        ...options.maxAge,
      };
    }
  }
  if (options?.etag !== undefined) {
    defaultSSOptions.etag = options.etag;
  }
  if (options?.lastModified !== undefined) {
    defaultSSOptions.lastModified = options.lastModified;
  }
  if (options?.setHeaders) {
    defaultSSOptions.setHeaders = options.setHeaders;
  }
  if (options?.serverContentType) {
    defaultSSOptions.serverContentType = {
      ...(defaultSSOptions.serverContentType || {}),
      ...options.serverContentType,
    };
    Object.assign(serverContentType, options.serverContentType);
  }
  if (options?.skipSsrPaths !== undefined) {
    const newPaths = Array.isArray(options.skipSsrPaths) ? options.skipSsrPaths : [options.skipSsrPaths];
    const existing = Array.isArray(defaultSSOptions.skipSsrPaths)
      ? defaultSSOptions.skipSsrPaths
      : defaultSSOptions.skipSsrPaths
      ? [defaultSSOptions.skipSsrPaths]
      : [];
    defaultSSOptions.skipSsrPaths = Array.from(new Set([...existing, ...newPaths]));
  }
};

export const bindSkipSsrPaths = (paths: string | string[]) => {
  bindStaticServerOptions({ skipSsrPaths: paths });
};

/**
 * Checks whether a requested URL matches any of the registered skip-SSR path prefixes.
 */
export const isSkipSsrUrl = (url: string, skipPaths?: string[] | string): boolean => {
  if (!skipPaths) return false;
  const list = Array.isArray(skipPaths) ? skipPaths : [skipPaths];
  if (list.length === 0) return false;

  return list.some((item) => {
    if (!item) return false;
    const prefix = item.startsWith('/') ? item : '/' + item;
    // 1. Exact match (e.g. /favicon.ico)
    if (url === prefix) return true;
    // 2. Directory prefix match (e.g. /assets/ or /assets matching /assets/...)
    if (prefix.endsWith('/')) {
      return url.startsWith(prefix);
    }
    return url.startsWith(prefix + '/');
  });
};

/**
 * A highly reusable core function to serve file streams handling HTTP 206, Cache-Control, ETag and 304 logic.
 * Extracting this allows developers to serve arbitrary files on their own logic with production-ready heuristics.
 */
export async function serveStaticFileStream(
  req: ServerRequest,
  res: ServerResponse,
  realPath: string,
  requestPath: string,
  options?: Partial<StaticServerOptions>,
  contentType?: string,
  logger?: Logger
) {
  const opts: StaticServerOptions = { ...defaultSSOptions, ...options };
  // Deep merge maxAge when both are objects, so partial overrides are additive
  if (typeof defaultSSOptions.maxAge === 'object' && typeof options?.maxAge === 'object') {
    opts.maxAge = { ...defaultSSOptions.maxAge, ...options.maxAge };
  }
  if (defaultSSOptions.serverContentType && options?.serverContentType) {
    opts.serverContentType = { ...defaultSSOptions.serverContentType, ...options.serverContentType };
  }
  try {
    const stat = await fs.promises.stat(realPath);
    if (!stat.isFile()) {
      logger?.warn(`Path is not a file: ${realPath}`);
      handler404(res, `File not found: ${requestPath}`);
      return true;
    }
    // 1. Generate ETag and Last-Modified
    const mtime = stat.mtime;
    const size = stat.size;
    const etag = `W/"${size.toString(16)}-${mtime.getTime().toString(16)}"`;
    const lastModified = mtime.toUTCString();
    const mtimeSec = Math.floor(mtime.getTime() / 1000) * 1000;

    // 2. Determine Content-Type and Cache-Control
    let ext = path.extname(realPath);
    ext = ext ? ext.slice(1).toLowerCase() : 'unknown';
    const customContentType = opts.serverContentType || defaultSSOptions.serverContentType;
    const cType = contentType || customContentType?.[ext] || serverContentType[ext] || defaultServerContentType[ext] || 'application/octet-stream';

    // Evaluate smart max-age
    let computedMaxAge = 31536000;
    if (typeof opts.maxAge === 'number') {
      computedMaxAge = opts.maxAge;
    } else if (opts.maxAge) {
      computedMaxAge = typeof opts.maxAge[ext] === 'number' ? opts.maxAge[ext] : opts.maxAge['default'] ?? 0;
    }

    let cacheControl = '';
    if (computedMaxAge <= 0 || ['html', 'htm', 'json'].includes(ext)) {
      cacheControl = 'no-cache, no-store, must-revalidate';
    } else {
      cacheControl = 'public, max-age=' + computedMaxAge;
    }

    const isText =
      cType.startsWith('text/') ||
      cType === 'application/json' ||
      cType === 'application/javascript' ||
      cType === 'application/xhtml+xml' ||
      cType === 'application/xml' ||
      cType === 'application/x-yaml';

    const headerContentType = isText && !cType.includes('charset') ? `${cType}; charset=UTF-8` : cType;
    res.setHeader('Content-Type', headerContentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (ext === 'svg' || cType === 'image/svg+xml') {
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    }
    res.setHeader('Cache-Control', cacheControl);
    if (opts.etag) res.setHeader('ETag', etag);
    if (opts.lastModified) res.setHeader('Last-Modified', lastModified);

    // Let developers easily override these via custom hook
    if (opts.setHeaders) {
      opts.setHeaders(res, requestPath, stat);
    }

    // 3. Validate Conditional Requests (304 Not Modified) - RFC 9110 Section 13
    const ifNoneMatch = typeof req.headers['if-none-match'] === 'string' ? req.headers['if-none-match'] : undefined;
    const ifModifiedSince = typeof req.headers['if-modified-since'] === 'string' ? req.headers['if-modified-since'] : undefined;

    let is304 = false;
    if (opts.etag && ifNoneMatch) {
      if (ifNoneMatch === '*') {
        is304 = true;
      } else {
        const rawEtag = etag.replace(/^W\//, '');
        const clientEtags = ifNoneMatch.split(',').map((t) => t.trim().replace(/^W\//, ''));
        if (clientEtags.includes(rawEtag)) {
          is304 = true;
        }
      }
    } else if (opts.lastModified && ifModifiedSince) {
      const imsTime = Date.parse(ifModifiedSince);
      if (!isNaN(imsTime) && imsTime >= mtimeSec) {
        is304 = true;
      }
    }

    if (is304) {
      res.writeHead(304);
      res.end();
      return true;
    }

    // 4. Handle HTTP Range Requests (206) for Media Files - RFC 9110 Section 14
    res.setHeader('Accept-Ranges', 'bytes');

    let isRange = false;
    let start = 0;
    let end = size > 0 ? size - 1 : 0;
    const rangeHeader = req.headers.range;

    if (rangeHeader && typeof rangeHeader === 'string' && rangeHeader.startsWith('bytes=')) {
      const match = rangeHeader.trim().match(/^bytes=\s*(?:(\d+)\s*-\s*(\d*)|-\s*(\d+))$/);
      if (match) {
        if (match[3] !== undefined) {
          // Suffix range: bytes=-N
          const suffixLength = parseInt(match[3], 10);
          if (suffixLength === 0 || size === 0) {
            res.setHeader('Content-Range', `bytes */${size}`);
            res.statusCode = 416;
            res.end();
            return true;
          }
          start = Math.max(0, size - suffixLength);
          end = size - 1;
          isRange = true;
        } else {
          // Range: bytes=START-[END]
          const parsedStart = parseInt(match[1], 10);
          const hasEnd = match[2] !== '';
          const parsedEnd = hasEnd ? parseInt(match[2], 10) : size - 1;

          if (size === 0 || parsedStart >= size || (hasEnd && parsedEnd < parsedStart)) {
            res.setHeader('Content-Range', `bytes */${size}`);
            res.statusCode = 416;
            res.end();
            return true;
          }

          start = parsedStart;
          end = Math.min(parsedEnd, size - 1);
          isRange = true;
        }

        // Validate If-Range Header (RFC 9110 Section 13.1.5)
        const ifRange = typeof req.headers['if-range'] === 'string' ? req.headers['if-range'].trim() : undefined;
        if (ifRange && isRange) {
          let matches = false;
          if (ifRange.startsWith('"') || ifRange.startsWith('W/"')) {
            matches = ifRange.replace(/^W\//, '') === etag.replace(/^W\//, '');
          } else {
            const ifRangeDate = Date.parse(ifRange);
            if (!isNaN(ifRangeDate) && ifRangeDate === mtimeSec) {
              matches = true;
            }
          }
          // If-Range does NOT match: fallback to serving the entire representation with 200 OK
          if (!matches) {
            isRange = false;
          }
        }
      }
    }

    if (isRange) {
      const chunksize = end - start + 1;
      res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
      res.setHeader('Content-Length', chunksize);
      res.statusCode = 206;
    } else {
      res.setHeader('Content-Length', size);
      res.statusCode = 200;
    }

    if (req.method === 'HEAD') {
      res.end();
      return true;
    }

    const fileStream = fs.createReadStream(realPath, isRange ? { start, end } : undefined);
    fileStream.on('error', (error) => {
      logger?.warn(`File stream read error: ${realPath}`);
      if (!res.headersSent && !res.writableEnded) {
        handler404(res);
      } else if (!res.destroyed) {
        res.destroy();
      }
      return true;
    });

    // Cleanup file descriptor immediately on client abort
    res.on('close', () => {
      if (!fileStream.destroyed) {
        fileStream.destroy();
      }
    });

    fileStream.pipe(res);

    return true;
  } catch (err: any) {
    if (err.code === 'ENOENT') {
      logger?.warn(`File not found: ${realPath}`);
      handler404(res, `File not found: ${requestPath}`);
    } else {
      logger?.error(`Error for: ${realPath}`, err);
      handler500(res, 'Internal Server Error');
    }
    return true;
  }
}
