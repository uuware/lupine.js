import { generateAllGlobalStyles } from './bind-styles';
import { getCurrentTheme, updateTheme } from './bind-theme';
import { mountInnerComponent } from './mount-component';
import { renderComponentAsync } from './render-component';
// import { callPageResetEvent } from './page-reset-events';
import { callDomLoadedEvent } from './page-loaded-event';

import { IRequestContextProps, IToClientDelivery } from '../models';
import { getMetaDataObject, getMetaDataTags, getPageTitle } from './bind-meta';
import { initWebEnv } from '../lib/web-env';
import { PageProps, PageResultProps } from '../models/page-props';
import { PageRouteResultProps } from '../models/page-router-props';
import { setRenderPageProps } from './export-lupine';
import { isFrontEnd } from '../lib/is-frontend';
import { encodeHtml } from '../lib/encode-html';
import { WebConfig } from '../lib/web-config';
import { bindRequestContext } from './use-request-context';
import { CssProps, VNode } from '../jsx';
import { _lupineJs } from './lupine-instance';

const renderTargetPage = async (props: PageProps, renderPartPage: boolean): Promise<PageRouteResultProps> => {
  if (typeof _lupineJs.router !== 'function') {
    return _lupineJs.router.handleRoute(props.url, props, renderPartPage);
  }
  return await _lupineJs.router(props);
};

// this is called by server side for SSR (server-side-rendering)
const generatePage = async (props: PageProps, toClientDelivery: IToClientDelivery): Promise<PageResultProps> => {
  const gThis = globalThis as any;
  if (!gThis.__SSR_ALS_PROPS__) {
    throw new Error('__SSR_ALS_PROPS__ is not defined');
  }
  // Provide isolated tracking for this branch of execution against the shared V8 script Object memory
  // not thread-safe
  // setRenderPageProps(props);

  // can't do bindRequestContext, because it's not thread-safe
  // bindRequestContext(() => toClientDelivery.getRequestContext());
  initWebEnv(toClientDelivery.getWebEnv());
  WebConfig.initFromData(toClientDelivery.getWebSetting());
  // initWebSetting(toClientDelivery.getWebSetting());

  // callPageResetEvent();
  callDomLoadedEvent();

  const routeResult = await renderTargetPage(props, false);
  if (routeResult.routeNotFound || !routeResult.vnode || !routeResult.vnode.props) {
    return {
      content: `Unexpected url: ${encodeHtml(props.url)}`,
      title: '',
      metaData: '',
      globalCss: '',
      themeName: getCurrentTheme().themeName,
      statusCode: 404,
    };
  }

  const jsxNodes = routeResult.vnode;
  await renderComponentAsync(jsxNodes.type, jsxNodes.props);
  const currentTheme = getCurrentTheme();
  const cssText = generateAllGlobalStyles();
  const content = jsxNodes.props._html.join('');

  return {
    content,
    title: encodeHtml(getPageTitle()),
    metaData: getMetaDataTags(),
    globalCss: cssText,
    themeName: currentTheme.themeName,
    // metaObject: getMetaDataObject(),
  };
};
_lupineJs.generatePage = generatePage;

const _initSaved = {
  pageInitialized: false,
  appInitialized: false,
};
// this is called in the FE when the document is loaded
// to avoid circular reference, bindLinks can't call initializePage directly
export const initializePage = async (newUrl?: string) => {
  // Default context for Browser (singleton)
  const defaultContext: IRequestContextProps = {
    pageTitle: '',
    metaData: {},
    themeName: '',
    langName: '',
    globalStyles: new Map<string, { topUniqueClassName: string; noTopClassName: boolean; style: CssProps }>(),
    globalStyleIds: new Map<CssProps, string>(),
    coreData: {}, // for core development
    devData: {}, // for secondary development
  };
  bindRequestContext(() => defaultContext);

  const json = document.querySelector('#web-env')?.textContent;
  if (json) {
    try {
      initWebEnv(JSON.parse(json));
    } catch (e) {
      console.warn('web-env parse failed', e);
    }
  } else {
    console.warn('web-env is not defined');
  }
  const json2 = document.querySelector('#web-setting')?.textContent;
  if (json2) {
    try {
      WebConfig.initFromData(JSON.parse(json2));
    } catch (e) {
      console.warn('web-setting parse failed', e);
    }
  } else {
    console.warn('web-setting is not defined');
  }

  const currentPageInitialized = _initSaved.pageInitialized;
  _initSaved.pageInitialized = true;
  console.log('initializePage: ', newUrl);
  if (newUrl && newUrl.startsWith('/') && !newUrl.startsWith('//') && !newUrl.startsWith('/\\')) {
    window.history.pushState({ urlPath: newUrl }, '', newUrl);
    // prevents browser from storing history with each change:
    // window.history.replaceState({ html: '', pageTitle: newUrl }, '', newUrl);
  }
  const safeNewUrl = newUrl && newUrl.startsWith('/') && !newUrl.startsWith('//') && !newUrl.startsWith('/\\') ? newUrl : undefined;
  const splitUrl = safeNewUrl ? safeNewUrl.split('?') : [];
  const url = splitUrl[0] || document.location.pathname;
  const queryString = splitUrl[1] || document.location.search;

  const props: PageProps = {
    url,
    // urlSections: url.split('/').filter((i) => !!i),
    query: Object.fromEntries(new URLSearchParams(queryString)), // new URLSearchParams(queryString),
    urlParameters: {},
    renderPageFunctions: _lupineJs.renderPageFunctions,
  };

  setRenderPageProps(props);
  // can only call callPageLoadedEvent once after page refreshed
  !currentPageInitialized && callDomLoadedEvent();

  const routeResult = await renderTargetPage(props, currentPageInitialized);
  if (routeResult.frameMounted) {
    updateTheme(getCurrentTheme().themeName);
    document.title = getPageTitle();
    return;
  }
  if (routeResult.routeNotFound || !routeResult.vnode || !routeResult.vnode.props) {
    const rootEl = document.querySelector('.lupine-root');
    if (rootEl) rootEl.textContent = `Error happened or unexpected url: ${url}`;
    return;
  }

  // generateAllGlobalStyles will be updated directly in Browser
  await mountInnerComponent('.lupine-root', routeResult.vnode);
  updateTheme(getCurrentTheme().themeName);

  // title
  document.title = getPageTitle();
  const metaData = getMetaDataObject();
  // meta data?
};
_lupineJs.initializePage = initializePage;

export const isSafeRedirectUrl = (redirect: string | null | undefined): string | undefined => {
  if (!redirect) return undefined;
  const trimmed = redirect.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.startsWith('/\\')) {
    return trimmed;
  }
  return undefined;
};

// this is called in bindRouter to avoid tree shaking
export const initializeApp = () => {
  if (isFrontEnd()) {
    if (_initSaved.appInitialized) return;
    _initSaved.appInitialized = true;

    addEventListener('popstate', (event) => {
      initializePage();
    });
    addEventListener('load', (event) => {
      let redirect = new URLSearchParams(window.location.search).get('redirect');
      if (!redirect) {
        redirect = new URLSearchParams(window.location.hash.substring(1)).get('redirect');
      }
      initializePage(isSafeRedirectUrl(redirect));
    });
  }

  // for SSR, it exports _lupineJs function for the server to call
  // this should be loaded in a sandbox
  if (typeof globalThis !== 'undefined') {
    const gThis = globalThis as any;
    if (gThis._lupineJs === null) {
      gThis._lupineJs = () => {
        return _lupineJs;
      };
    }
  }
  // if (typeof exports !== 'undefined') {
  //   // ignore esbuild's warnings:
  //   // The CommonJS "exports" variable is treated as a global variable in an ECMAScript module and may not work as expected [commonjs-variable-in-esm]
  //   exports._lupineJs = () => {
  //     return _lupineJs;
  //   };
  // }
};
