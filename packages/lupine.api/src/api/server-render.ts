import * as fs from 'fs';
import * as path from 'path';
import { ServerResponse } from 'http';
import { Logger } from '../lib';
import { getWebEnv } from '../lib';
import { ServerRequest } from '../models/locals-props';
import { ToClientDelivery } from './to-client-delivery';
import { IToClientDelivery } from '../models/to-client-delivery-props';
import { getTemplateCache, apiCache } from './api-cache';
import { getAppCache, AppCacheGlobal, AppCacheKeys } from '../models/app-cache-props';
import { apiStorage } from './api-shared-storage';
import { RuntimeRequire } from '../lib/runtime-require';
import { IRequestContextProps } from '../models';
import { getRenderPageFunctions } from './render-page-functions';
import { asyncLocalStorage } from './async-storage';
import zlib from 'zlib';
import { getEnableResponseGzip } from './api-helper';
import { setSafeCorsHeaders } from '../lib/utils/cors-helper';
import { encodeHtml } from '../lib/utils/encode-html';
import { maintenanceNoticeHtml } from './maintenance';

/**
 * Safely serialize a JSON value for embedding inside an HTML <script> tag.
 * Prevents script-breaking sequences: </script>, <!--, and JS line separators
 * that could allow an attacker to break out of the JSON context.
 */
const safeJsonForScript = (obj: any): string => {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
};

const getRequestContext = () => {
  try {
    const store = apiCache.getAsyncStore();
    if (!store['requestContext']) {
      const data: IRequestContextProps = {
        pageTitle: '',
        metaData: {},
        themeName: 'light',
        langName: 'en',
        globalStyles: new Map(),
        globalStyleIds: new Map(),
        coreData: {}, // for core development
        devData: {}, // for secondary development
      };
      store['requestContext'] = data;
    }
    return store['requestContext'] as IRequestContextProps;
  } catch (e) {
    throw new Error('Not in ALS context (e.g. startup or outside request)');
  }
};

const logger = new Logger('server-render');

export type PageResultProps = {
  content: string;
  title: string;
  metaData: string;
  themeName: string;
  globalCss: string;
  statusCode?: number;
  /** HTML before </body> for this request only */
  bodyEnd?: string;
};
type _LupineJs = {
  generatePage: (props: any, toClientDelivery: IToClientDelivery) => Promise<PageResultProps>;
};

export const isServerSideRenderUrl = (urlWithoutQuery: string) => {
  /*
    ""                            -->   ""
    "name"                        -->   ""
    "name.txt"                    -->   "txt"
    ".htpasswd"                   -->   ""
    "name.with.many.dots.myext"   -->   "myext"
  */
  // get last section from /
  const lastSection = urlWithoutQuery.split('/').pop() || '';
  const ext = lastSection.slice(((lastSection.lastIndexOf('.') - 1) >>> 0) + 2);
  return ext === '' || ext === 'html';
};

const findNearestRootSync = (webRoot: string, urlWithoutQuery: string) => {
  if (urlWithoutQuery === '/' || urlWithoutQuery === '/index.html') {
    return webRoot;
  }
  if (urlWithoutQuery.endsWith('/')) {
    urlWithoutQuery = urlWithoutQuery.slice(0, -1);
  }

  let nearRoot = path.join(webRoot, urlWithoutQuery);

  const ssrRootsMap = getAppCache().get(AppCacheGlobal, AppCacheKeys.SSR_ROOTS) as Map<string, Set<string>>;
  const validRoots = ssrRootsMap?.get(webRoot);

  while (nearRoot.length > webRoot.length) {
    if (validRoots && validRoots.has(nearRoot)) {
      return nearRoot;
    }
    // Bubble upwards towards webroot until we find the parent SSR handler
    nearRoot = path.dirname(nearRoot);
  }

  return webRoot;
};

export const titleText = '<!--META-TITLE-->';
export const metaTextStart = '<!--META-ENV-START-->';
export const metaTextEnd = '<!--META-ENV-END-->';
export const containerText = '<div class="lupine-root">'; // '</div>'

export const getHtmlTemplateIndices = (contentWithEnv: string) => {
  const titleIndex = contentWithEnv.indexOf(titleText);
  const metaIndexStart = contentWithEnv.indexOf(metaTextStart);
  const metaIndexEnd = contentWithEnv.indexOf(metaTextEnd);
  const containerIndex = contentWithEnv.indexOf(containerText);
  if (
    titleIndex < 0 ||
    metaIndexStart < 0 ||
    metaIndexEnd < metaIndexStart ||
    containerIndex < 0 ||
    metaIndexStart < titleIndex + titleText.length ||
    containerIndex < metaIndexEnd + metaTextEnd.length
  ) {
    throw new Error('Invalid HTML template: missing or out-of-order markers');
  }
  return {
    titleIndex,
    metaIndexStart,
    metaIndexEnd,
    containerIndex,
  };
};

export const outputHtmlToResponse = (
  req: ServerRequest,
  res: ServerResponse,
  currentCache: any,
  page: PageResultProps,
  webSetting: any
) => {
  if (
    !currentCache ||
    typeof currentCache.content !== 'string' ||
    currentCache.titleIndex < 0 ||
    currentCache.metaIndexStart < 0 ||
    currentCache.metaIndexEnd < currentCache.metaIndexStart ||
    currentCache.containerIndex < 0 ||
    currentCache.metaIndexStart < currentCache.titleIndex + titleText.length ||
    currentCache.containerIndex < currentCache.metaIndexEnd + metaTextEnd.length
  ) {
    throw new Error('Invalid HTML template cache bounds');
  }

  const enableGzip = getEnableResponseGzip();
  const acceptEncoding = typeof req.headers['accept-encoding'] === 'string' ? req.headers['accept-encoding'] : '';
  const shouldGzip = enableGzip && acceptEncoding.includes('gzip');

  let outputStream: { write: (str: string | Buffer) => void; end: () => void } = res;

  const statusCode = page.statusCode || 200;
  if (shouldGzip) {
    res.writeHead(statusCode, {
      'Content-Type': 'text/html',
      'Content-Encoding': 'gzip',
      Vary: 'Accept-Encoding',
    });
    const z = zlib.createGzip();
    z.on('error', (err) => {
      logger.warn('SSR gzip stream error:', err.message);
      if (!res.destroyed) res.destroy();
    });
    res.on('close', () => {
      if (!z.destroyed) z.destroy();
    });
    z.pipe(res);
    outputStream = z;
  } else {
    res.writeHead(statusCode, { 'Content-Type': 'text/html', Vary: 'Accept-Encoding' });
  }

  const safeTheme = encodeHtml(page.themeName || '');
  outputStream.write(
    currentCache.content.substring(0, currentCache.titleIndex).replace('<!--META-THEME-->', () => safeTheme)
  );
  outputStream.write(page.title);
  outputStream.write(currentCache.content.substring(currentCache.titleIndex + titleText.length, currentCache.metaIndexStart));
  outputStream.write(page.metaData);
  outputStream.write(page.globalCss);
  outputStream.write('<script id="web-env" type="application/json">' + safeJsonForScript(currentCache.webEnv) + '</script>');
  outputStream.write('<script id="web-setting" type="application/json">' + safeJsonForScript(webSetting) + '</script>');
  outputStream.write(
    currentCache.content.substring(
      currentCache.metaIndexEnd + metaTextEnd.length,
      currentCache.containerIndex + containerText.length
    )
  );
  outputStream.write(page.content);
  const rest = currentCache.content.substring(currentCache.containerIndex + containerText.length);
  // what only this request gets at the end of the body (the admins' note of the maintenance mode)
  const end = page.bodyEnd ? rest.lastIndexOf('</body>') : -1;
  outputStream.write(end >= 0 ? rest.slice(0, end) + page.bodyEnd + rest.slice(end) : rest);

  outputStream.end();
};

type CachedHtmlProps = {
  content: string;
  webEnv: { [k: string]: string };
  titleIndex: number;
  metaIndexStart: number;
  metaIndexEnd: number;
  containerIndex: number;
  _lupineJs?: _LupineJs;
};
const pendingSsrLoads = new Map<string, Promise<CachedHtmlProps>>();

export const serverSideRenderPage = async (
  appName: string,
  webRoot: string,
  urlWithoutQuery: string,
  urlQuery: string,
  req: ServerRequest,
  res: ServerResponse
) => {
  // console.log(`=========SSR, root: ${webRoot}, url: ${urlWithoutQuery}`);

  // cache multiple folders
  const cachedHtml = getTemplateCache();

  // in order to support virtual path and also sub folders, find nearest sub folder synchronously from pre-cached physical SSR roots
  const nearRoot = findNearestRootSync(webRoot, urlWithoutQuery);

  // Address Cache Stampede Concurrency Vulnerability natively
  if (!cachedHtml[nearRoot]) {
    let loadPromise = pendingSsrLoads.get(nearRoot);
    if (!loadPromise) {
      loadPromise = (async () => {
        try {
          const store = asyncLocalStorage.getStore();
          const appWebEnv = getWebEnv(appName);
          const webSetting = await apiStorage.getWebAll();
          if (store) {
            store.webEnv = appWebEnv;
            store.webSetting = webSetting;
          }
          const content = await fs.promises.readFile(path.join(nearRoot, 'index.html'));
          let _lupineJs: _LupineJs | undefined;
          try {
            const gThis = await RuntimeRequire.loadModuleIsolated(path.join(nearRoot, 'index.js'), {
              _lupineJs: null,
              __SSR_ALS_PROPS__: asyncLocalStorage,
            });
            // a page without the router of lupine.web (bindRouter) is only made in the browser: index.html as it is
            if (gThis && typeof gThis._lupineJs === 'function') _lupineJs = gThis._lupineJs() as _LupineJs;
            else logger.debug(`${nearRoot}: no bindRouter, the page isn't rendered on the server`);
          } catch (e: any) {
            logger.error(e.stack || e.message);
            throw e;
          }

          const contentWithEnv = content.toString();
          const indices = getHtmlTemplateIndices(contentWithEnv);

          return {
            content: contentWithEnv,
            webEnv: appWebEnv,
            ...indices,
            _lupineJs: _lupineJs,
          } as CachedHtmlProps;
        } catch (error: any) {
          logger.error(`SSR load failed: ${error.message}`);
          throw error;
        } finally {
          // Promise self-cleanup pattern guarantees cleanup safely
          // to prevent permanent blockage across all future API calls
          // regardless if readFile succceeded or rejected
          pendingSsrLoads.delete(nearRoot);
        }
      })();
      pendingSsrLoads.set(nearRoot, loadPromise);
    }

    // Await either the fresh logic above, or lock onto existing synchronous Promise!
    try {
      const result = await loadPromise;
      if (result) {
        cachedHtml[nearRoot] = result;
      }
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end('Internal Server Error');
      return;
    }
  }

  const props = {
    url: urlWithoutQuery,
    query: Object.fromEntries(new URLSearchParams(urlQuery || '')), //new URLSearchParams(urlQuery || ''),
    urlParameters: {},
    renderPageFunctions: getRenderPageFunctions(),
  };

  const currentCache = cachedHtml[nearRoot] as CachedHtmlProps;
  if (!currentCache) {
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Internal Server Error: No cache available');
    return;
  }
  const _lupineJs = currentCache._lupineJs;
  const webSetting = await apiStorage.getWebAll();
  const requestContext = getRequestContext();
  requestContext.coreData = requestContext.coreData || {};
  requestContext.serverCookies = req.locals.cookies();

  const clientDelivery = new ToClientDelivery(
    currentCache.webEnv,
    webSetting,
    requestContext
  );

  let page: any = {
    content: '',
    title: '',
    metaData: '',
    themeName: '',
    globalCss: '',
  };
  if (_lupineJs) {
    try {
      // Inject Frontend-required data properties onto the unique, per-request backend Store
      const store = asyncLocalStorage.getStore();
      if (store) {
        store.webEnv = currentCache.webEnv;
        store.webSetting = webSetting;
        store.renderPageProps = props;
        store.requestContext = clientDelivery.getRequestContext();
      }

      page = await _lupineJs.generatePage(props, clientDelivery);
    } catch (e: any) {
      logger.error(e.message);
      page.statusCode = 500;
    }
  }

  // Validate Origin against the trusted hosts configured for this app.
  // Prevents credential-bearing CORS attacks from untrusted origins.
  setSafeCorsHeaders(req, res, true);

  // Disable caching for SSR HTML pages
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  page.bodyEnd = await maintenanceNoticeHtml(req, res).catch(() => '');
  outputHtmlToResponse(req, res, currentCache, page, webSetting);
};
