import { IncomingMessage, ServerResponse } from 'http';
import { Logger } from '../lib/logger';
import crypto from 'crypto';
import { cookieNameOf, readCookies } from '../lib/utils/cookie-util';
import { WebProcessor } from './web-processor';
import { handler403, handler404, handler500, handler503, SimpleStorage } from '../shared';
import { JsonObject, AsyncStorageProps, ServerRequest, SetCookieProps, HostToPathProps, LocalsProps, AppCacheKeys, getAppCache } from '../models';
import { Duplex } from 'stream';
import { isOwnOrigin } from '../lib/utils/cors-helper';
import { getRealtimeWorker } from './realtime';
import { UpgradeResponse } from './upgrade-response';
import { HostToPath } from './host-to-path';
import { parseFormData } from '../lib/utils/form-data-parser';
import { serializeCookie } from '../lib/utils/cookie-util';
import { sanitizeUrlForLog } from '../lib/utils/safe-path';
import { getClientIp, ipLimitKey, isTrustedProxyIp, normalizeIp } from '../lib/utils/client-ip';
import { setSecurityHeaders } from './middlewares/helmet';

const logger = new Logger('listener');

export const parseHostHeader = (rawHost: string | undefined): string => {
  const trimmed = (rawHost || '').trim().toLowerCase();
  if (!trimmed) return '';
  if (trimmed.startsWith('[')) {
    const closeIdx = trimmed.indexOf(']');
    if (closeIdx > 0) {
      return trimmed.slice(1, closeIdx);
    }
    return trimmed;
  }
  const firstColon = trimmed.indexOf(':');
  const lastColon = trimmed.lastIndexOf(':');
  // Unbracketed IPv6 literal without port has multiple colons
  if (firstColon !== -1 && firstColon !== lastColon) {
    return trimmed;
  }
  return firstColon !== -1 ? trimmed.slice(0, firstColon) : trimmed;
};

export const parseJsonBody = (req: ServerRequest, logWriter: Logger): JsonObject | undefined => {
  if (!req.locals._jsonParsed && !req.locals._json && req.locals.body) {
    const sBody = req.locals.body.toString();
    if (!sBody) {
      req.locals._json = undefined;
      req.locals._jsonParsed = true;
    } else {
      try {
        req.locals._json = JSON.parse(sBody);
        req.locals._jsonParsed = true;
      } catch (err: any) {
        logWriter.warn(`JSON.parse error: ${err.message}`);
      }
    }
  }
  return req.locals._json;
};

export const applySetCookie = (req: ServerRequest, res: ServerResponse, name: string, value: string, options?: Partial<SetCookieProps>): void => {
  const cookies: string[] = [];
  const cookiesOld = res.getHeader('Set-Cookie');
  if (cookiesOld) {
    if (!Array.isArray(cookiesOld)) {
      cookies.push(cookiesOld as any);
    } else {
      cookies.push(...cookiesOld);
    }
  }

  const cookiePair = serializeCookie(cookieNameOf(name, options), value, options);
  cookies.push(cookiePair);
  res.setHeader('Set-Cookie', cookies);

  const localCookies = req.locals.cookies();
  if (options && typeof options.expireDays === 'number' && options.expireDays < 0) {
    localCookies.set(name, undefined as any);
  } else {
    localCookies.set(name, value);
  }
};

export const getCookiesStorage = (req: ServerRequest): SimpleStorage => {
  if (!req.locals._cookies) {
    req.locals._cookies = new SimpleStorage(req.headers ? readCookies(req) : {});
  }
  return req.locals._cookies;
};

let MAX_REQUEST_SIZE = 1024 * 1024 * 5;
export const setMaxRequestSize = (size: number) => {
  MAX_REQUEST_SIZE = size;
};

// The maximum number of requests being processed. If there are no requests for 10 minutes, this number will be reset to 0.
let MAX_REQUEST_COUNT = 100;
let REQUEST_COUNT = 0;
export const setMaxRequestCount = (count: number) => {
  MAX_REQUEST_COUNT = count;
};
export const getRequestCount = () => {
  return REQUEST_COUNT;
};

// The requests of one address being processed (in this worker): one client can't take all the places with slow ones.
// MAX_REQUESTS_PER_IP (40; 0: no limit). Not for the address of a proxy that doesn't say whose requests they are.
let MAX_REQUESTS_PER_IP: number | undefined;
export const setMaxRequestsPerIp = (count: number | undefined) => {
  MAX_REQUESTS_PER_IP = count;
};
const requestsOf = new Map<string, number>();
const maxPerIp = () => {
  if (MAX_REQUESTS_PER_IP !== undefined) return MAX_REQUESTS_PER_IP;
  const n = parseInt(process.env['MAX_REQUESTS_PER_IP'] || '', 10);
  return n >= 0 ? n : 40;
};
/** takes a place of the address; null: it has too many. Gives back the function that ends it */
const takeIpPlace = (req: IncomingMessage): (() => void) | null => {
  const max = maxPerIp();
  const ip = getClientIp(req);
  if (!max || !ip || (ip === normalizeIp(req.socket?.remoteAddress) && isTrustedProxyIp(ip))) return () => undefined;
  const key = ipLimitKey(ip);
  const n = requestsOf.get(key) || 0;
  if (n >= max) return null;
  requestsOf.set(key, n + 1);
  return () => {
    const left = (requestsOf.get(key) || 1) - 1;
    if (left > 0) requestsOf.set(key, left);
    else requestsOf.delete(key);
  };
};

// Requests that wait for something to happen (long polls) do no work: they give their place among MAX_REQUEST_COUNT back
// (req.locals.longPoll()) and count here instead.
const SLOT = Symbol('request slot');
let MAX_LONG_POLL_COUNT = 1000;
let LONG_POLL_COUNT = 0;
export const setMaxLongPollCount = (count: number) => {
  MAX_LONG_POLL_COUNT = count;
};
export const getLongPollCount = () => LONG_POLL_COUNT;
const startLongPoll = (res: ServerResponse): boolean => {
  const release = (res as any)[SLOT] as (() => void) | undefined;
  if (!release) return true; // it waits already, or it isn't counted (a WebSocket, tests)
  if (LONG_POLL_COUNT >= MAX_LONG_POLL_COUNT) return false;
  (res as any)[SLOT] = undefined;
  LONG_POLL_COUNT++;
  let done = false;
  const end = () => {
    if (!done) LONG_POLL_COUNT--;
    done = true;
  };
  res.on('finish', end);
  res.on('close', end);
  release();
  return true;
};

let REQUEST_TIMEOUT = 1000 * 30;
export const setRequestTimeout = (timeout: number) => {
  REQUEST_TIMEOUT = timeout;
};



let SERVER_NAME: string = 'nginx/1.19.2';
export const setServerName = (serverName: string) => {
  SERVER_NAME = serverName;
};


const createLocals = (req: ServerRequest, res: ServerResponse, uuid: string, host: string, hostPath: HostToPathProps): LocalsProps => {
  const url = req.url || '';
  const urlSplit = url.split('?');
  return {
    uuid,
    host,
    url,
    hostPath,
    query: new URLSearchParams(urlSplit[1] || ''),
    urlWithoutQuery: urlSplit[0],
    urlParameters: new SimpleStorage({}),
    body: undefined,
    json: () => parseJsonBody(req, logger),
    text: async () => {
      return (req.locals.body || Buffer.alloc(0)).toString('utf8');
    },
    formData: async () => {
      if (!req.locals._formData) {
        if (!req.locals.body) throw new Error('Request body is empty');
        req.locals._formData = await parseFormData(req, req.locals.body);
      }
      return req.locals._formData;
    },
    cookies: () => getCookiesStorage(req),
    setCookie: (name: string, value: string, options?: Partial<SetCookieProps>) => applySetCookie(req, res, name, value, options),
    longPoll: () => startLongPoll(res),
    clearCookie: (name: string, path = '/') => {
      applySetCookie(req, res, name, '', { expireDays: -1, path });
    },
  };
};

/**
 * A WebSocket may come from the page's own site (Origin with the same host), from the hosts of the app (DOMAINS,
 * CORS_HOSTS), or
 * without an Origin (native apps and programs, which a browser's page can't pretend to be).
 */
export const isUpgradeOriginAllowed = (req: IncomingMessage, hostPath: HostToPathProps): boolean => {
  return isOwnOrigin({ headers: req.headers, locals: { hostPath } }, { corsHosts: true });
};

export type ServerMiddleware = (req: ServerRequest, res: ServerResponse, next: () => Promise<void>) => Promise<void>;

let lastRequestTime = new Date().getTime();

// type ProcessRequest = (req: ServerRequest, res: ServerResponse) => void;
export class WebListener {
  // process requests before business logic, for example IP filter, rate limit, etc.
  middlewares: ServerMiddleware[];
  processor: WebProcessor;

  constructor(processRequest: WebProcessor) {
    this.middlewares = [];
    this.processor = processRequest;
  }

  addMiddlewareChain(middleware: ServerMiddleware) {
    this.middlewares.push(middleware);
  }

  runMiddlewareChain(list: ServerMiddleware[], context: { req: ServerRequest; res: ServerResponse }) {
    const dispatch = async (i: number) => {
      const fn = list[i];
      if (!fn) return;
      await fn(context.req, context.res, () => dispatch(i + 1));
    };
    return dispatch(0);
  }

  async listener(reqOrigin: IncomingMessage, res: ServerResponse) {
    const now = Date.now();
    // 1. If there is no request in the last 10 minutes, reset the request count back to 0
    if (now - lastRequestTime > 1000 * 60 * 10) {
      if (REQUEST_COUNT !== 0) {
        // in case any errors skipped (--REQUEST_COUNT)
        logger.warn(`!!!!!!!!!! ========== REQUEST_COUNT is not counted properly: ${REQUEST_COUNT}`);
      }
      REQUEST_COUNT = 0;
    }
    // 2. Continually advance the clock marker on hitting activity
    lastRequestTime = now;

    // 3. Imposed back-pressure BEFORE async operations (Middleware Stampede vulnerability Fix)
    REQUEST_COUNT++;
    if (REQUEST_COUNT > MAX_REQUEST_COUNT) {
      REQUEST_COUNT--; // yield back the slot lock
      logger.warn(`Too many requests, count: ${REQUEST_COUNT} > ${MAX_REQUEST_COUNT}`);
      setSecurityHeaders(res);
      handler503(res, 'Server is busy, please retry later.');
      return;
    }

    const endIpPlace = takeIpPlace(reqOrigin);
    if (!endIpPlace) {
      REQUEST_COUNT--;
      logger.warn(`Too many requests at the same time from ${ipLimitKey(getClientIp(reqOrigin))} (MAX_REQUESTS_PER_IP)`);
      setSecurityHeaders(res);
      handler503(res, 'Too many requests at the same time, please retry later.');
      return;
    }

    // 4. Guarantee Exactly-Once decrement hook 
    let isFinished = false;
    const decrementCount = () => {
      if (!isFinished) {
        isFinished = true;
        REQUEST_COUNT--;
        endIpPlace();
      }
    };
    res.on('finish', decrementCount);
    res.on('close', decrementCount);

    try {
      setSecurityHeaders(res);
      (res as any)[SLOT] = decrementCount;
      await this.handleRequestInternal(reqOrigin, res);
    } catch (err: any) {
      logger.error(`Unhandled error inside request initialization: `, err);
      if (!res.headersSent) {
        handler500(res, 'Internal Server Error');
      } else {
        reqOrigin.socket.destroy();
      }
    }
  }

  /**
   * A WebSocket request that no handler of the server took (WebServer.onUpgrade): the app of the host gets it, by its
   * api.ws. The sockets of an app are limited (WS_MAX_CONNECTIONS, WS_MAX_PER_IP), the Origin is checked.
   */
  async upgrade(reqOrigin: IncomingMessage, socket: Duplex, head: Buffer) {
    const req = reqOrigin as ServerRequest;
    const refuse = (status: number, message: string) => {
      const res = new UpgradeResponse(socket);
      res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(message);
    };
    socket.on('error', () => socket.destroy());
    const uuid = crypto.randomUUID();
    const safeLogUrl = sanitizeUrlForLog(req.url || '');
    const host = parseHostHeader(req.headers.host);
    const hostPath = HostToPath.findHostPath(host, req.url || '');
    if (!hostPath || !hostPath.appName) {
      logger.debug(`WebSocket for an unknown host: ${host}, url: ${safeLogUrl}`);
      return refuse(404, 'Not Found');
    }
    if (!isUpgradeOriginAllowed(req, hostPath)) {
      logger.warn(`WebSocket from a foreign site refused: ${String(req.headers.origin)}, url: ${safeLogUrl}`);
      return refuse(403, 'Forbidden');
    }
    const api = getAppCache().get(hostPath.appName, AppCacheKeys.API_MODULE);
    if (!api || typeof api.processUpgrade !== 'function') return refuse(404, 'Not Found');

    const ip = ipLimitKey(getClientIp(req));
    const hub = getRealtimeWorker();
    // a socket that closes while the primary answers must still give its place back
    let closed = false;
    socket.once('close', () => (closed = true));
    if (!(await hub.reserve(hostPath.appName, ip))) {
      logger.warn(`Too many WebSockets of ${hostPath.appName} (or from ${ip}), url: ${safeLogUrl}`);
      return refuse(503, 'Too many connections');
    }
    if (closed || socket.destroyed) return hub.release(hostPath.appName, ip);
    socket.once('close', () => hub.release(hostPath.appName, ip));

    const res = new UpgradeResponse(socket);
    req.locals = createLocals(req, res as unknown as ServerResponse, uuid, host, hostPath);
    req.locals.body = Buffer.alloc(0);
    req.locals.upgrade = { socket, head, done: () => res.accepted() };
    const store: AsyncStorageProps = {
      uuid,
      hostPath,
      appName: hostPath.appName,
      locals: req.locals,
      lang: req.locals.cookies().get('lang', 'en') || 'en',
      req,
    };
    try {
      const done = await api.processUpgrade(store, req.locals.urlWithoutQuery, req, res);
      if (!done && !res.writableEnded && !req.locals.upgrade.accepted) refuse(404, 'Not Found');
    } catch (err: any) {
      logger.error(`WebSocket ${safeLogUrl}: `, err);
      if (!res.writableEnded && !req.locals.upgrade.accepted) refuse(500, 'Internal Server Error');
    }
  }

  private async handleRequestInternal(reqOrigin: IncomingMessage, res: ServerResponse) {
    if (res.writableEnded || res.headersSent) {
      return;
    }

    // const requestStart = process.hrtime.bigint();
    const uuid = crypto.randomUUID();
    const url = reqOrigin.url || '';
    const safeLogUrl = sanitizeUrlForLog(url);
    const requestInfo = `uuid: ${uuid}, Access url: ${safeLogUrl}`;
    const req = reqOrigin as ServerRequest;

    const host = parseHostHeader(req.headers.host); // handles IPv4, domain:port, and [IPv6]:port
    const hostPath = HostToPath.findHostPath(host, url);
    if (!hostPath || !hostPath.webPath || !hostPath.appName) {
      const msg = `Web root is not defined properly for host: ${host}.`;
      logger.error(msg);
      handler404(res, msg);
      return;
    }

    // REQUEST_COUNT++; // Removed: Now inherently tracked globally upfront
    logger.debug(
      `Request started. Count: ${REQUEST_COUNT}, Log uuid: ${uuid}, access: ${
        req.headers.host
      }, url: ${safeLogUrl}, time: ${new Date().toISOString()}, from: ${req.socket.remoteAddress}`
    );

    req.setTimeout(REQUEST_TIMEOUT);
    req.on('timeout', () => {
      // REQUEST_COUNT decremented safely via res.on('close') cascading when socket destroys
      logger.warn('timeout');
      req.destroy(new Error('timeout handling'));
    });

    req.locals = createLocals(req, res, uuid, host, hostPath);

    let bigRequest = false;
    let totalLength = 0;
    const bodyData: any[] = [];
    req.on('error', (err: any) => {
      // Decremented safely via res.on('close') cascading through socket
      logger.error(`${requestInfo}, count: ${REQUEST_COUNT}, Request Error: `, err);
      if (!res.headersSent) {
        handler500(res, `listener error: ${err && err.message}`);
      }
    });

    req.on('data', (chunk: any) => {
      totalLength += chunk.length;
      logger.debug(`${requestInfo}, Request data length: ${chunk.length}, total: ${totalLength}`);
      // Limit Request Size
      if (!bigRequest && totalLength < MAX_REQUEST_SIZE) {
        bodyData.push(chunk);
      } else {
        if (!bigRequest) {
          bigRequest = true;
          logger.warn(`Warn, request data is too big: ${totalLength} > ${MAX_REQUEST_SIZE}`);
          
          // Pause reading to block kernel memory overflow unconditionally
          req.pause();
          
          // Send polite 403 gracefully if protocol heads aren't frozen
          if (!res.headersSent) {
            // Advise client that socket is closing via header (Wait for finish hook)
            res.setHeader('Connection', 'close');
            handler403(res, `Request data is too big to process: ${totalLength} bytes`);
            
            // As soon as Node successfully pushes the 403 buffer out to the network card, DESTROY instantly
            res.on('finish', () => {
              if (!req.socket.destroyed) req.socket.destroy();
            });
          } else {
             // If headers are already dispatched, protocol is unrecoverable, assassinate the socket.
             req.socket.destroy();
          }
        }
      }
    });

    req.on('end', async () => {
      try {
        if (bigRequest) {
          return;
        }

        const body = Buffer.concat(bodyData);
        const contentType = req.headers['content-type'];
        logger.debug(`url: ${safeLogUrl}, Request body length: ${body.length}, contentType: ${contentType}`);
        req.locals.body = body;

        res.setHeader('Server', SERVER_NAME);

        const store: AsyncStorageProps = {
          uuid: uuid,
          hostPath: hostPath,
          appName: hostPath.appName,
          locals: req.locals,
          lang: req.locals.cookies().get('lang', 'en') || 'en',
          req: req,
        };

        // Run all Server Middlewares
        await this.runMiddlewareChain(this.middlewares, { req, res });
        if (res.writableEnded || res.headersSent) {
          return;
        }

        await this.processor.processRequest(store, req, res);
      } catch (err: any) {
        logger.error(`Error terminating processRequest loop for url ${safeLogUrl}: `, err);
      }
    });
  }
}

import { ServerControlProxyServer } from './server-control-proxy-server';
ServerControlProxyServer.getRequestCount = getRequestCount;
