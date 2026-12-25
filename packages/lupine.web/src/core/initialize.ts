import { generateAllGlobalStyles } from './bind-styles';
import { getCurrentTheme, updateTheme } from './bind-theme';
import { createVNode } from 'lupine.core/render';
import { mountInnerComponent, mountOuterComponent, renderToHtml } from './render';
import { bindLinks } from './bind-links';
// import { callPageResetEvent } from './page-reset-events';
import { callDomLoadedEvent } from './page-loaded-event';

import { IRequestContextProps, IToClientDelivery } from '../models';
import { getMetaDataObject, getMetaDataTags, getPageTitle } from './bind-meta';
import { initWebEnv, webEnv } from '../lib/web-env';
import { debugWatch } from '../lib/debug-watch';
import { PageProps, PageResultProps } from '../models/page-props';
import { PageRouteResultProps } from '../models/page-router-props';
import { setRenderPageProps } from './export-lupine';
import { isFrontEnd } from '../lib/is-frontend';
import { encodeHtml, setPageMetaTarget } from 'lupine.core';
import { WebConfig } from '../lib/web-config';
import { bindRequestContext, getRequestContext } from './use-request-context';
import { CssProps, VNode } from '../jsx';
import { _lupineJs } from './lupine-instance';

// ---- the pages that stay (PageRouterOptions.keep): boxes with data-keep in .lupine-root, hidden while another page is
// shown; that one is in a box of its own beside them (.lupine-page, display: contents)
const keptPages = (root: Element) => Array.from(root.children).filter((e) => e.hasAttribute('data-keep')) as HTMLElement[];
const removePage = async (root: Element) => {
  const page = root.querySelector(':scope > .lupine-page');
  if (!page) return;
  await mountInnerComponent(page, createVNode('Fragment', { children: [] }) as VNode<any>);
  page.remove();
};
/** A page that stays is shown again; the others are hidden, the page beside them goes. */
const showKept = async (key: string) => {
  const root = document.querySelector('.lupine-root');
  if (!root) return;
  for (const e of keptPages(root)) {
    const shown = e.getAttribute('data-keep') === key;
    e.style.display = shown ? 'contents' : 'none';
    // its title again (it sets its own: setTitle of the app; lupine.web doesn't know it)
    if (shown && e.dataset.title !== undefined) {
      document.title = e.dataset.title;
      delete e.dataset.title;
    }
  }
  await removePage(root);
};
/** The kept page that is shown keeps its title for when it is shown again. */
const saveKeptTitle = (kept: HTMLElement[]) => {
  for (const e of kept) if (e.style.display !== 'none') e.dataset.title = document.title;
};
/** Another page while a page that stays is there: that one is hidden, this one goes beside it. False: none is there. */
const mountBeside = async (result: PageRouteResultProps) => {
  const root = document.querySelector('.lupine-root');
  const kept = root ? keptPages(root) : [];
  if (!root || !kept.length || !result.vnode) return false;
  saveKeptTitle(kept);
  kept.forEach((e) => (e.style.display = 'none'));
  if (result.keep) {
    // another page that stays
    await removePage(root);
    const box = document.createElement('div');
    root.appendChild(box);
    await mountOuterComponent(box, result.vnode);
  } else {
    let page = root.querySelector(':scope > .lupine-page') as HTMLElement | null;
    if (!page) {
      page = document.createElement('div');
      page.className = 'lupine-page';
      page.style.display = 'contents';
      root.appendChild(page);
    }
    await mountInnerComponent(page, result.vnode);
  }
  return true;
};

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

  const content = await renderToHtml(routeResult.vnode as any);
  const currentTheme = getCurrentTheme();
  const cssText = generateAllGlobalStyles();

  return {
    content,
    title: encodeHtml(getPageTitle()),
    metaData: getMetaDataTags(),
    globalCss: cssText,
    themeName: currentTheme.themeName,
    statusCode: getRequestContext().statusCode,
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
  if (routeResult.kept) {
    await showKept(routeResult.kept);
    // the page that stays is shown at this address (a link: pushed; the back / forward buttons: not): a router in it
    // (lupine.native.components router.followUrl) opens its page of the address
    window.dispatchEvent(new CustomEvent('lupine-kept', { detail: { key: routeResult.kept, pushed: !!safeNewUrl } }));
  }
  if (routeResult.frameMounted || routeResult.kept) {
    updateTheme(getCurrentTheme().themeName, false);
    // a kept page: its own title (showKept)
    if (!routeResult.kept) document.title = getPageTitle();
    return;
  }
  if (routeResult.routeNotFound || !routeResult.vnode || !routeResult.vnode.props) {
    const rootEl = document.querySelector('.lupine-root');
    if (rootEl) rootEl.textContent = `Error happened or unexpected url: ${url}`;
    return;
  }

  // generateAllGlobalStyles will be updated directly in Browser
  // (the first time the whole root: what the server rendered goes, also a page that stays)
  if (!(currentPageInitialized && (await mountBeside(routeResult)))) await mountInnerComponent('.lupine-root', routeResult.vnode);
  updateTheme(getCurrentTheme().themeName, false);

  // title (a page that stays sets its own, e.g. the router of an app: only a title of setPageTitle replaces it)
  if (!routeResult.keep || getRequestContext().pageTitle) document.title = getPageTitle();
  const metaData = getMetaDataObject();
  // meta data?
};
_lupineJs.initializePage = initializePage;

/** a path of this site (/orders?x=1), else undefined: not //host, nor what a browser reads as one (/<tab>/host) */
export const isSafeRedirectUrl = (redirect: string | null | undefined): string | undefined => {
  if (!redirect) return undefined;
  const trimmed = redirect.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !/[\u0000-\u001f\u007f\\]/.test(trimmed)) {
    return trimmed;
  }
  return undefined;
};

// this is called in bindRouter to avoid tree shaking
export const initializeApp = () => {
  if (isFrontEnd()) {
    if (_initSaved.appInitialized) return;
    _initSaved.appInitialized = true;

    // setTitle of lupine.core (also of the native components in a page): the title of this page, which the router puts
    // back when the page is rendered again, and the document now
    setPageMetaTarget({
      title: (title) => {
        getRequestContext().pageTitle = title;
        document.title = title;
      },
    });
    // the theme that the native components chose (pickTheme of lupine.native.components): the page's CSS variables,
    // when it has that theme ('system': light or dark of the system)
    addEventListener('lupine-theme-pref', (e: any) => {
      let name = e.detail;
      if (name === 'system') name = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      const { themeName, themes } = getCurrentTheme();
      if (themes[name] && name !== themeName) updateTheme(name, false);
    });
    bindLinks();
    addEventListener('popstate', (event) => {
      initializePage();
    });
    addEventListener('load', (event) => {
      // development: reload when the build changes
      if (webEnv('NODE_ENV', '') === 'development') debugWatch();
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
