import { ServerResponse } from 'http';
import { ServerRequest } from '../models/locals-props';
import { JsonObject } from '../models/json-object';
import zlib from 'zlib';
import { serveStaticFileStream } from './static-server-helper';
import { setSafeCorsHeaders } from '../lib/utils/cors-helper';

let ENABLE_RESPONSE_GZIP = false;
export const setEnableResponseGzip = (enable: boolean) => {
  ENABLE_RESPONSE_GZIP = enable;
};
export const getEnableResponseGzip = () => {
  return ENABLE_RESPONSE_GZIP;
};

export class ApiHelper {
  private static sendWithGzipFallback(
    req: ServerRequest,
    res: ServerResponse,
    statusCode: number,
    contentType: string,
    payload: string | Buffer,
    headers?: { [key: string]: string }
  ) {
    const bufferPayload = Buffer.isBuffer(payload) ? payload : Buffer.from(payload, 'utf8');
    const enableGzip = getEnableResponseGzip();
    const acceptEncoding = typeof req.headers['accept-encoding'] === 'string' ? req.headers['accept-encoding'] : '';
    const shouldGzip = enableGzip && acceptEncoding.includes('gzip') && bufferPayload.length > 512;

    if (shouldGzip) {
      zlib.gzip(bufferPayload, (err, buffer) => {
        if (res.headersSent || res.destroyed || res.writableEnded) return;
        if (err || !buffer) {
          res.writeHead(
            statusCode,
            Object.assign(
              { 'Content-Type': contentType, 'Content-Length': bufferPayload.length.toString(), Vary: 'Accept-Encoding' },
              headers
            )
          );
          res.end(bufferPayload);
        } else {
          res.writeHead(
            statusCode,
            Object.assign(
              {
                'Content-Type': contentType,
                'Content-Encoding': 'gzip',
                'Content-Length': buffer.length.toString(),
                Vary: 'Accept-Encoding',
              },
              headers
            )
          );
          res.end(buffer);
        }
      });
    } else {
      if (res.headersSent || res.destroyed || res.writableEnded) return;
      res.writeHead(
        statusCode,
        Object.assign(
          { 'Content-Type': contentType, 'Content-Length': bufferPayload.length.toString(), Vary: 'Accept-Encoding' },
          headers
        )
      );
      res.end(bufferPayload);
    }
  }

  static sendJson(
    req: ServerRequest,
    res: ServerResponse,
    json: JsonObject,
    statusCode = 200,
    headers?: { [key: string]: string }
  ) {
    this.sendWithGzipFallback(req, res, statusCode, 'application/json', JSON.stringify(json), headers);
    return true;
  }

  static sendHtml(
    req: ServerRequest,
    res: ServerResponse,
    html: string,
    statusCode = 200,
    headers?: { [key: string]: string }
  ) {
    this.sendWithGzipFallback(req, res, statusCode, 'text/html', html, headers);
    return true;
  }

  /** a file with ranges, ETag and 304; immutable: a file that never changes under its name (a year, CDNs keep it) */
  static async sendFile(req: ServerRequest, res: ServerResponse, filepath: string, contentType?: string, o: { immutable?: boolean } = {}) {
    // Validate Origin against trusted hosts instead of wildcard '*'
    setSafeCorsHeaders(req, res, false);
    await serveStaticFileStream(
      req,
      res,
      filepath,
      filepath,
      {
        maxAge: 86400, // 1 day, then revalidate via ETag
        ...(o.immutable ? { setHeaders: (r: ServerResponse) => r.setHeader('Cache-Control', 'public, max-age=31536000, immutable') } : {}),
      },
      contentType
    );

    return true;
  }

  static async sendVideo(req: ServerRequest, res: ServerResponse, filepath: string) {
    // Validate Origin against trusted hosts instead of wildcard '*'
    setSafeCorsHeaders(req, res, false);
    await serveStaticFileStream(req, res, filepath, filepath, {
      maxAge: 86400, // 1 day, then revalidate via ETag
    });

    return true;
  }
}
