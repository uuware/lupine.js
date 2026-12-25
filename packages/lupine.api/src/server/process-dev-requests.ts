import cluster from 'cluster';
import zlib from 'zlib';
import { CryptoUtils, Logger } from '../lib';
import { ServerResponse } from 'http';
import { appHelper } from './app-helper';
import { DevServiceProxyServer } from './dev-service-proxy-server';
import { AppCacheGlobal, AppCacheKeys, getAppCache, ServerRequest } from '../models';
import { cleanupAndExit } from './cleanup-exit';

import { handler200, handler400, handler403, handler404 } from '../shared';
import { nativeDevMessage, nativeDevStore } from '../lib/utils/native-dev-bundles';
const logger = new Logger('process-dev-requests');
const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

const isLoopbackIp = (rawIp: string | undefined): boolean => {
  if (!rawIp) return false;
  const normalized = rawIp.trim().toLowerCase();
  return normalized === '127.0.0.1' || normalized === '::1' || normalized === '::ffff:127.0.0.1';
};

const isDirectLocalhostRequest = (req: ServerRequest): boolean => {
  const remoteIp = req.socket?.remoteAddress;
  if (!isLoopbackIp(remoteIp)) {
    return false;
  }
  // Reject requests forwarded from non-loopback clients even when a local reverse proxy hits 127.0.0.1
  const xForwardedFor = req.headers?.['x-forwarded-for'];
  if (typeof xForwardedFor === 'string' && xForwardedFor.trim()) {
    // every hop: the left ones are what the client sent, the last one what the proxy saw
    if (!xForwardedFor.split(',').every((hop) => isLoopbackIp(hop.trim()))) {
      return false;
    }
  }
  const xRealIp = req.headers?.['x-real-ip'];
  if (typeof xRealIp === 'string' && xRealIp.trim() && !isLoopbackIp(xRealIp)) {
    return false;
  }
  return true;
};

// function deleteRequireCache(moduleName: string) {
//   var solvedName = require.resolve(moduleName),
//     nodeModule = require.cache[solvedName];
//   if (nodeModule) {
//     for (var i = 0; i < nodeModule.children.length; i++) {
//       var child = nodeModule.children[i];
//       deleteRequireCache(child.filename);
//     }
//     delete require.cache[solvedName];
//   }
// }

// this is a worker and msg is from Primary
// when debug is on, it's in primary, but it shouldn't receive those msgs
export const processDebugMessage = async (msgObject: any) => {
  logger.info(`processDebugMessage, id: ${msgObject && msgObject.id}, message: ${msgObject && msgObject.message}`);
  if (msgObject.id === 'debug' && msgObject.message === 'refresh') {
    const pendingRefreshes: Promise<any>[] = [];
    if (msgObject.appName) {
      const appConfig = getAppCache()?.get(msgObject.appName, AppCacheKeys.API_CONFIG);
      const ret = appHelper.refreshApi(appConfig) as any;
      if (ret && typeof ret.then === 'function') {
        pendingRefreshes.push(ret);
      }
    } else {
      // refresh all in a worker (app scope)
      let appList = getAppCache()?.get(AppCacheGlobal, AppCacheKeys.APP_LIST);
      if (Array.isArray(appList)) {
        for (const appName of appList) {
          const appConfig = getAppCache().get(appName, AppCacheKeys.API_CONFIG);
          const ret = appHelper.refreshApi(appConfig) as any;
          if (ret && typeof ret.then === 'function') {
            pendingRefreshes.push(ret);
          }
        }
      }
    }

    if (pendingRefreshes.length > 0) {
      await Promise.all(pendingRefreshes);
    }

    // this only works in debug mode (no clusters)
    DevServiceProxyServer.broadcastRefresh && DevServiceProxyServer.broadcastRefresh();
  }
  if (msgObject.id === 'debug' && msgObject.message === 'reloadCerts') {
    const webServer = getAppCache()?.get(AppCacheGlobal, AppCacheKeys.WEB_SERVER) as any;
    webServer?.reloadCertificates?.();
  }
  if (msgObject.id === 'debug' && msgObject.message === 'shutdown') {
    // Only when it's debug mode, it can go here, otherwise shutdown should be processed in processMessageFromWorker
    console.log(`${process.pid} - [server] Received shutdown command.`);
    await cleanupAndExit();
  }
};

export function processReloadCerts() {
  if (!cluster.isPrimary && process.send) {
    process.send({ id: 'debug', message: 'reloadCerts' });
  } else {
    const webServer = getAppCache()?.get(AppCacheGlobal, AppCacheKeys.WEB_SERVER) as any;
    webServer?.reloadCertificates?.();
  }
}

export async function processRefreshCache(req: ServerRequest) {
  // if this is a child process, we need to notice parent process to broadcast to all clients
  if (!cluster.isPrimary && process.send) {
    const appName = req.locals.query.get('appName');
    process.send({ id: 'debug', message: 'refresh', appName });
  }
  // in case if it's only one process (primary process)
  else {
    // if (getAppCache().get(APP_GLOBAL, AppCacheKeys.API_DEBUG) === true)
    const appName = req.locals.query.get('appName');
    await processDebugMessage({ id: 'debug', message: 'refresh', appName });
  }
}

export async function processRestartApp() {
  // if this is a child process, we need to notice parent process to broadcast to all clients
  if (!cluster.isPrimary && process.send) {
    // send message to Primary to handle it
    process.send({ id: 'debug', message: 'restartApp' });
  }
  // in case if it's only one process (primary process)
  else {
    sendRestartAppMsgToLoader();
  }
}

export async function processShell(req: ServerRequest) {
  const data = req.locals.json();
  if (!data || Array.isArray(data) || !data.cmd) {
    return 'Wrong data.';
  }
  const cmd = data.cmd as string;
  const shell = DevServiceProxyServer.shellDirectCmd ? await DevServiceProxyServer.shellDirectCmd(cmd) : '';
  return shell;
}

// lupine-native dev: a phone or desktop of the developer loads the newest build of its app. Debug mode only, from
// anywhere (the phone is in the local network): the code of the app, which the dev server of the site serves anyway.
const serveNativeBundle = (req: ServerRequest, res: ServerResponse) => {
  const bundle = nativeDevStore().bundles.get(req.locals.query.get('key') || '');
  if (!bundle) {
    handler404(res, 'No such build.');
    return;
  }
  const accept = req.headers['accept-encoding'];
  const gzip = bundle.gzip && /\bgzip\b/.test(Array.isArray(accept) ? accept.join(',') : accept || '');
  const data = gzip ? bundle.gzip! : bundle.data;
  res.writeHead(200, {
    'Content-Type': 'application/octet-stream',
    'Content-Length': data.length,
    'Cache-Control': 'no-store',
    Vary: 'Accept-Encoding',
    ...(gzip && { 'Content-Encoding': 'gzip' }),
  });
  res.end(data);
};

// lupine-native dev sends a build in parts (a request has at most MAX_REQUEST_SIZE): ?key=&version=&file=&part=&parts=
const receiveNativeBundle = (req: ServerRequest): string => {
  const query = req.locals.query;
  const key = query.get('key') || '';
  const version = query.get('version') || '';
  const file = query.get('file') || 'app.hbc';
  const part = Number(query.get('part') || 0);
  const parts = Number(query.get('parts') || 1);
  if (!key || !version || !/^[\w.-]+$/.test(file) || !(parts >= 1 && parts <= 100) || !(part >= 0 && part < parts)) return 'Wrong parameters.';
  const store = nativeDevStore();
  let pending = store.parts.get(key);
  if (part === 0 || !pending || pending.version !== version) store.parts.set(key, (pending = { version, file, list: [] }));
  if (pending.list.length !== part) return 'A part is missing.';
  pending.list.push(req.locals.body || Buffer.alloc(0));
  if (pending.list.length < parts) return '';
  store.parts.delete(key);
  const data = Buffer.concat(pending.list);
  // the fastest level: about 30 ms for 3.5 MB of JavaScript (a quarter of it), 60 ms for 4.6 MB of bytecode (less than half)
  store.bundles.set(key, { version, file, data, gzip: zlib.gzipSync(data, { level: 1 }) });
  logger.info(`native build ${key} ${version}`);
  DevServiceProxyServer.broadcast && DevServiceProxyServer.broadcast(nativeDevMessage(key));
  return '';
};

// this is called from a request in debug mode
export async function processDevRequests(
  req: ServerRequest,
  res: ServerResponse,
  rootUrl: string,
  debug: boolean,
  devToken?: string
) {
  if (req.locals.urlWithoutQuery === '/debug/native' && req.method === 'GET') {
    // (with the secret that lupine-native dev built into the app: a build has the keys of the .env in it, and the whole
    // local network can reach this server)
    const given = String(req.headers['x-dev-secret'] || '');
    const secret = devToken ? CryptoUtils.sha256(`lupine native|${devToken}`).slice(0, 32) : '';
    if (!debug || !secret || !CryptoUtils.timingSafeEqual(given, secret)) {
      if (debug && !given) logger.warn('A native app asked for a build without its secret: update lupine.native.core and run lupine-native dev again.');
      handler403(res, `Unauthorized request.`);
    } else serveNativeBundle(req, res);
    return;
  }

  const headerTokenRaw = req.headers?.['x-dev-token'];
  const headerToken = Array.isArray(headerTokenRaw) ? headerTokenRaw[0] : headerTokenRaw || '';
  const token = headerToken || req.locals.query.get('t') || '';
  if (!devToken || devToken === EMPTY_SHA256 || !token || !CryptoUtils.timingSafeEqual(token, devToken)) {
    handler403(res, `Unauthorized request.`);
    return;
  }

  const urlWithQuery = req.locals.urlWithoutQuery;
  const isExplicitProdRestart =
    !debug && urlWithQuery === '/debug/restart' && process.env.DEV_ALLOW_DEBUG_RESTART === 'true';
  if (!debug && !isExplicitProdRestart) {
    handler403(res, `Unauthorized request.`);
    return;
  }

  if (debug && process.env.DEV_ALLOW_REMOTE_DEBUG !== 'true' && !isDirectLocalhostRequest(req)) {
    logger.warn(`Blocked non-local dev request ${urlWithQuery} from ${req.socket?.remoteAddress || 'unknown'}`);
    handler403(res, `Dev endpoint only accepts localhost requests.`);
    return;
  }

  // in some cases, the server is not updated properly, so we need to restart to rescue it
  if (urlWithQuery === '/debug/restart') {
    await processRestartApp();
    handler200(res, `Restarting app...`);
    return;
  }

  // lupine-native dev: a new build of a native app, or what went wrong (text; '': it builds again)
  if (urlWithQuery === '/debug/native') {
    const error = receiveNativeBundle(req);
    if (error) handler400(res, error);
    else handler200(res, 'ok');
    return;
  }
  if (urlWithQuery === '/debug/native-error') {
    const key = req.locals.query.get('key') || '';
    const text = req.locals.body ? req.locals.body.toString('utf8') : '';
    DevServiceProxyServer.broadcast && DevServiceProxyServer.broadcast(JSON.stringify({ message: 'native-error', key, text }));
    handler200(res, 'ok');
    return;
  }

  res.end();
  // const address = req.socket.address() as AddressInfo;
  // if (address.address !== '127.0.0.1') {
  //   console.log(`${process.pid} - [server] Ignore request from: `, req.url, address.address);
  //   return;
  // }
  if (urlWithQuery === '/debug/shutdown') {
    console.log(`${process.pid} - [server] Received shutdown command.`);
    if (process.send) {
      // send to parent process to kill all
      process.send({ id: 'debug', message: 'shutdown' });
    }
    // if it's debug mode (only one process)
    else if (getAppCache().get(AppCacheGlobal, AppCacheKeys.APP_DEBUG) === true) {
      await processDebugMessage({ id: 'debug', message: 'shutdown' });
    }
  } else if (urlWithQuery === '/debug/refresh') {
    await processRefreshCache(req);
  }
  // else if (req.url === '/debug/client') {
  // }
  return;
}

// this is called from a request and passes the restartApp message to loader
export const sendRestartAppMsgToLoader = async () => {
  if (!cluster.isPrimary) {
    console.warn(`restartApp: shouldn't come here`);
    return;
  }

  if (!process.send) {
    console.log(`${process.pid} - The primary process is not focked from loader, so cannot restart.`);
  } else {
    console.log(`${process.pid} - Old app sends restartApp to loader (${process.execPath})`);

    process.send({ id: 'debug', message: 'restartApp' });
  }
};

import { ServerControlProxyServer } from './server-control-proxy-server';
ServerControlProxyServer.processRefreshCache = processRefreshCache;
ServerControlProxyServer.processRestartApp = processRestartApp;
ServerControlProxyServer.processShell = processShell;
ServerControlProxyServer.processReloadCerts = processReloadCerts;
