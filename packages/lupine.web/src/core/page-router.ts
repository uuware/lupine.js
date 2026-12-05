import { createVNode } from 'lupine.core/render';
import { VNode } from '../jsx';
import { isFrontEnd } from '../lib/is-frontend';
import { PageProps } from '../models/page-props';
import { mountInnerComponent } from './render';
import { evaluateComponent } from './evaluate-component';
import { IPageRouter, PageRouterCallback, PageRouterData, FramePageProps, PageRouteResultProps, PageRouterOptions } from '../models/page-router-props';

// the pages that stay (PageRouterOptions.keep): data-keep="<key>" on their box, a child of .lupine-root
let keepCount = 0;
const keptPage = (key: string) => document.querySelector(`.lupine-root > [data-keep="${key}"]`);

export class PageRouter implements IPageRouter {
  private routerData: PageRouterData[] = [];
  private filter: PageRouterCallback | undefined;
  private framePage: FramePageProps | undefined;
  private errorHandler: ((error: any, path: string, props: PageProps) => Promise<VNode<any> | null>) | undefined;
  private subDir: string = '';

  // if the filter returns null (passed filter), the router will continue.
  // it works in the same way as in use method
  setFilter(filter: PageRouterCallback) {
    this.filter = filter;
  }

  setErrorHandler(handler: (error: any, path: string, props: PageProps) => Promise<VNode<any> | null>) {
    this.errorHandler = handler;
  }

  // if the script is under a sub-dir (without last /), then findRoute needs to remove it from the url
  setSubDir(subDir: string) {
    this.subDir = subDir;
  }

  setFramePage(framePage: FramePageProps) {
    this.framePage = framePage;
  }

  // The path should start with / and end without /, and it can be
  //    /aaa/:bbb/ccc/:ddd (ccc is a fixed section)
  //    /aaa/:bbb/ccc/?ddd/?eee (from ddd, all sections are optional)
  //    /aaa/?bbb/ccc/ (from bbb, all sections are optional)
  // The value can be accessed in a page as props.urlParameters['bbb']
  private storeRouter(path: string, handler: (PageRouterCallback | IPageRouter)[], options?: PageRouterOptions) {
    let fixedPath;
    if (path === '*' || path === '' || path === '/*') {
      // removed path === '/' ||
      fixedPath = '*';
    } else {
      fixedPath = path;
      if (!fixedPath.startsWith('/')) {
        fixedPath = '/' + fixedPath;
      }
      if (fixedPath.endsWith('/') && fixedPath.length > 1) {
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
      parameterVariables,
      parameterLength,
      keep: options?.keep ? `k${++keepCount}` : undefined,
    });
  }

  // use('/note/:id', NotePage); use('*', AppPage, { keep: true }): the options come last
  use(path: string, ...handler: (PageRouterCallback | IPageRouter | PageRouterOptions)[]) {
    const last = handler[handler.length - 1];
    const options = last && typeof last === 'object' && typeof (last as IPageRouter).handleRoute !== 'function' ? (handler.pop() as PageRouterOptions) : undefined;
    this.storeRouter(path, handler as (PageRouterCallback | IPageRouter)[], options);
  }

  private async callHandle(handle: PageRouterCallback, path: string, props: PageProps): Promise<VNode<any> | null> {
    try {
      const dom = await evaluateComponent(handle, props);
      return dom ? dom : null;
    } catch (e: any) {
      console.error(`Processed path: ${path}, error: ${e.message}`);
      console.error(e.stack);
      if (this.errorHandler) {
        return await this.errorHandler(e, path, props);
      }
    }
    return null;
  }

  async findRoute(url: string, props: PageProps, renderPartPage: boolean): Promise<PageRouteResultProps> {
    for (let i = 0, routerList; (routerList = this.routerData[i]); i++) {
      if (routerList.path === '*' || url === routerList.path || url.startsWith(routerList.path + '/')) {
        const parameters: { [key: string]: string } = {};
        let meet = true;
        if (routerList.parameterVariables.length > 0) {
          meet = false;
          let newUrl = url.substring(routerList.path.length + 1);
          if (newUrl.endsWith('/')) {
            newUrl = newUrl.substring(0, newUrl.length - 1);
          }
          const restPath = newUrl.split('/');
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
            props.urlParameters = parameters;
          }
        } else {
          props.urlParameters = {};
        }

        if (meet) {
          for (let j = 0, router; (router = routerList.handler[j]); j++) {
            if (typeof router !== 'function') {
              // it's a sub-level router
              const nextPath =
                routerList.path === '*' || (url === '/' && routerList.path === '/')
                  ? url
                  : url.substring(routerList.path.length);
              const subResult = await router.handleRoute(nextPath, props, renderPartPage);
              if (subResult && (subResult.frameMounted || subResult.kept || subResult.vnode)) {
                return subResult;
              }
            } else {
              const keep = routerList.keep;
              // a page that stays and is there already: initializePage shows it again
              if (keep && renderPartPage && isFrontEnd() && keptPage(keep)) {
                return { kept: keep };
              }
              const dom = await this.callHandle(router, url, props);
              if (dom) {
                // the box of a page that stays (display: contents, the page is laid out as without it)
                return keep ? { vnode: createVNode('div', { 'data-keep': keep, style: { display: 'contents' }, children: dom }) as VNode<any>, keep } : { vnode: dom };
              }
            }
          }
          // stop process for this path if no page is found
          return { routeNotFound: true, vnode: null };
        }
      }
    }
    return { routeNotFound: true, vnode: null };
  }

  async handleRoute(url: string, props: PageProps, renderPartPage: boolean): Promise<PageRouteResultProps> {
    if (this.subDir && (url === this.subDir || url.startsWith(this.subDir + '/'))) {
      url = url.substring(this.subDir.length) || '/';
    }
    let routeResult: PageRouteResultProps | null = null;
    if (this.filter) {
      const filterNode = await this.callHandle(this.filter, url, props);
      if (filterNode) {
        routeResult = { vnode: filterNode };
      }
    }
    if (!routeResult) {
      routeResult = await this.findRoute(url, props, renderPartPage);
    }

    if (routeResult.frameMounted || routeResult.routeNotFound || routeResult.kept) {
      return routeResult;
    }

    const matchedVNode = routeResult.vnode;
    if (!matchedVNode) {
      return { routeNotFound: true, vnode: null };
    }

    if (this.framePage) {
      const selector = '.' + this.framePage.placeholderClassname;
      if (renderPartPage && isFrontEnd() && document.querySelector(selector)) {
        await mountInnerComponent(selector, matchedVNode);
        // only in this case, it doesn't need to update '.lupine-root' in initializePage
        return { frameMounted: true };
      } else {
        const fullVNode = await this.framePage.component(this.framePage.placeholderClassname, matchedVNode);
        return { vnode: fullVNode };
      }
    }
    return { vnode: matchedVNode, keep: routeResult.keep };
  }
}
