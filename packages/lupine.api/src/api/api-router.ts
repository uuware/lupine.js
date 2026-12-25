import { ServerResponse } from 'http';
import { Logger } from '../lib';
import { ServerRequest } from '../models/locals-props';
import { handler404 } from '../shared/handle-status';
import { SimpleStorage } from '../shared/simple-storage';
import { ApiRouterCallback, ApiRouterData, ApiRouterMethod, IApiRouter } from '../models/api-router-props';
import { HttpException } from '../shared/http-exceptions';
const logger = new Logger('api-router');

/*
If there is a common logic to be called all endpoints, then you can set filter.
Or, for a particular endpoint, if you want a logic to be called before any other 
WebRouterCallback or WebRouter it can be done like this:

const commLogic: WebRouterCallback = async (req: ServerRequest, res: ServerResponse) => {
  console.log('this is called by all...');
  return false;
}
router.use('/auth', commLogic, otherLogic);
*/

function isIApiRouter(handler: ApiRouterCallback | IApiRouter): handler is IApiRouter {
  return (handler as IApiRouter).findRoute !== undefined;
}

export class ApiRouter implements IApiRouter {
  private routerData: ApiRouterData[] = [];
  private filter: ApiRouterCallback | undefined;

  setFilter(filter: ApiRouterCallback) {
    this.filter = filter;
  }

  // the path should start with / and end without /, and it can be
  //    /aaa/:bbb/ccc/:ddd (ccc is a fixed section)
  //    /aaa/:bbb/ccc/?ddd/?eee (from ddd, all sections are optional)
  private storeRouter(path: string, handler: (ApiRouterCallback | IApiRouter)[], method: ApiRouterMethod) {
    let fixedPath;
    if (path === '*' || path === '/' || path === '' || path === '/*') {
      fixedPath = '*';
    } else {
      fixedPath = path;
      if (!fixedPath.startsWith('/')) {
        fixedPath = '/' + fixedPath;
      }
      if (fixedPath.endsWith('/')) {
        fixedPath = fixedPath.substring(0, fixedPath.length - 1);
      }
    }

    let parameterLength = 0;
    let parameterVariables: string[] = [];
    const ind = fixedPath.indexOf('/:');
    if (ind >= 0) {
      parameterVariables = fixedPath.substring(ind + 1).split('/');
      fixedPath = fixedPath.substring(0, ind);
      // from optionInd, all will be optional
      const optionInd = parameterVariables.findIndex((item) => item.startsWith('?'));
      parameterLength = optionInd >= 0 ? optionInd : parameterVariables.length;
    }

    this.routerData.push({
      path: fixedPath,
      handler,
      method: method,
      parameterVariables,
      parameterLength,
    });
  }

  get(path: string, ...handler: (ApiRouterCallback | IApiRouter)[]) {
    this.storeRouter(path, handler, ApiRouterMethod.GET);
  }
  post(path: string, ...handler: (ApiRouterCallback | IApiRouter)[]) {
    this.storeRouter(path, handler, ApiRouterMethod.POST);
  }

  use(path: string, ...handler: (ApiRouterCallback | IApiRouter)[]) {
    this.storeRouter(path, handler, ApiRouterMethod.ALL);
  }

  /**
   * A WebSocket: only upgrade requests come here, and on the way the routers of use(), their filters, and the functions
   * before another handler in a use() (use('/x', needLogin, router)); a function that is the last one is for HTTP. A handler accepts the socket (MiniWebSocket.accept(req), WsRooms) and returns true, or
   * refuses it with res as an HTTP answer (403 ...).
   */
  ws(path: string, ...handler: (ApiRouterCallback | IApiRouter)[]) {
    this.storeRouter(path, handler, ApiRouterMethod.WS);
  }

  private async callHandle(
    handle: ApiRouterCallback,
    path: string,
    req: ServerRequest,
    res: ServerResponse
  ): Promise<boolean> {
    try {
      if ((await handle(req, res, path)) || res.writableEnded) {
        logger.debug(`Processed path: ${path}`);
        return true;
      }
    } catch (e: any) {
      if (!res.headersSent && !res.writableEnded) {
        if (e instanceof HttpException) {
          logger.debug(`Processed path ${path} intercepted by API Boundary: [${e.statusCode}] ${e.message}`);
          res.writeHead(e.statusCode, { 'Content-Type': 'application/json' });
          res.write(
            JSON.stringify({
              status: 'error',
              statusCode: e.statusCode,
              message: e.message,
            })
          );
        } else {
          // Log full error details server-side only; do not leak internals to client
          logger.error(`Processed path: ${path}, error: ${e.message}`, e);
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.write(
            JSON.stringify({
              status: 'error',
              statusCode: 500,
              message: 'Internal Server Error',
            })
          );
        }
        res.end();
      } else {
        logger.error(`Processed path: ${path} threw after headers sent: ${e.message}`, e);
      }
      return true;
    }
    return false;
  }

  async findRoute(url: string, req: ServerRequest, res: ServerResponse, handleNotFound: boolean): Promise<boolean> {
    const upgrade = !!req.locals.upgrade;
    for (let i = 0, routerList; (routerList = this.routerData[i]); i++) {
      if (
        (routerList.method === ApiRouterMethod.ALL ||
          (upgrade ? routerList.method === ApiRouterMethod.WS : routerList.method === req.method)) &&
        (routerList.path === '*' || url === routerList.path || url.startsWith(routerList.path + '/'))
      ) {
        const parameters: { [key: string]: string } = {};
        let meet = true;
        if (routerList.parameterVariables.length > 0) {
          meet = false;
          const restPath = url
            .substring(routerList.path.length + 1)
            .split('/')
            .filter(Boolean);
          // the path must have mandatory parameters but some parameters can be optional
          if (
            restPath.length >= routerList.parameterLength &&
            restPath.length <= routerList.parameterVariables.length
          ) {
            meet = true;
            for (const [index, item] of routerList.parameterVariables.entries()) {
              if (!item.startsWith(':') && !item.startsWith('?') && item !== restPath[index]) {
                meet = false;
                break;
              } else if ((item.startsWith(':') || item.startsWith('?')) && index < restPath.length) {
                try {
                  parameters[item.replace(/[:?]/g, '')] = decodeURIComponent(restPath[index]);
                } catch {
                  parameters[item.replace(/[:?]/g, '')] = restPath[index];
                }
              }
            }
          }
        }

        if (meet) {
          req.locals.urlParameters = new SimpleStorage(parameters);
          for (let j = 0, router; (router = routerList.handler[j]); j++) {
            if (isIApiRouter(router)) {
              // it's a sub-level router
              const nextPath = routerList.path === '*' ? url : url.substring(routerList.path.length);
              const subFilter = (router as any).filter;
              if (typeof subFilter === 'function' && (await this.callHandle(subFilter, nextPath, req, res))) {
                return true;
              }
              // the sub-level router will not have the appName
              if ((await router.findRoute(nextPath, req, res, handleNotFound)) || res.writableEnded) {
                return true;
              }
            } else if (upgrade && routerList.method !== ApiRouterMethod.WS && j === routerList.handler.length - 1) {
              // the function that answers a use() is for HTTP requests; those before it (a sign-in check) are for both
              continue;
            } else {
              // it should be a function
              // the query's url should match the api's path
              if (await this.callHandle(router, url, req, res)) {
                return true;
              }
            }
          }
          // Do not throw 404 early here. Allow subsequent router rules in the loop a chance to match!
        }
      }
    }

    if (handleNotFound && !res.writableEnded) {
      // no match entirely in this router scope
      logger.debug(`Processed path under 404: ${url}`);
      const html = JSON.stringify({
        status: 'error',
        message: `Can't find any matches for path: ${url}.`,
      });
      handler404(res, html, 'application/json');
      return true;
    }
    return false;
  }

  async handleRequest(url: string, req: ServerRequest, res: ServerResponse): Promise<boolean> {
    if (this.filter && (await this.callHandle(this.filter, url, req, res))) {
      return true;
    }

    return await this.findRoute(url, req, res, true);
  }
}
