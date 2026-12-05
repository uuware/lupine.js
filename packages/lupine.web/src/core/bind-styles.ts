import { CssProps } from '../jsx';
import { uniqueIdGenerator } from '../lib/unique-id';
import { getCurrentTheme, themeCookieName } from './bind-theme';
import { processStyle } from 'lupine.core/html';
// import { bindPageResetEvent } from './page-reset-events';
import { bindDomLoadedEvent } from './page-loaded-event';

// the css text of CSS in JS: lupine.core/html, which the renderer uses for css props, too
export { processStyle };

const updateCssDom = (uniqueStyleId: string, cssText: string, cssDom: HTMLElement | null) => {
  if (!cssDom) {
    cssDom = document.createElement('style');
    cssDom.id = `sty-${uniqueStyleId}`;
    document.head.appendChild(cssDom);
  }
  cssDom.textContent = cssText;
};

/*
If selectors in GlobalStyles have '&' at top level, then classSelector is needed, otherwise classSelector can be ''
This is ok:
{
  '.aa':{
    '&:hover': {...}
  }
}
This needs classSelector:
{
  'color': 'red', // will need and be put under .topUniqueClassName
  '&:hover': {...} // & will be replaced by .topUniqueClassName
}
Global styles including theme will not be updated once it's created.
topUniqueClassName is a className or a tag name.
classSelector is a selector used in styles ".xxx {}"
For example, it can be like this for all elements:
  html { ... } or :root { ... }

For themes like [data-theme="dark" i], the topUniqueClassName should be empty
*/
// g means global style; on the server others, so that the ids of a page from the server and those that the browser makes
// afterwards can't be the same
export const globalStyleUniqueId = /* @__PURE__ */ uniqueIdGenerator(typeof document === 'undefined' ? 'gs' : 'g');
// const _globalStyleIds = new Map<CssProps, string>();
export const getGlobalStylesId = (style: CssProps): string => {
  if (!getRequestContext().globalStyleIds.has(style)) {
    const id = globalStyleUniqueId();
    getRequestContext().globalStyleIds.set(style, id);
  }
  return getRequestContext().globalStyleIds.get(style)!;
};

import { appData, getRequestContext } from './use-request-context';

// this is app common styles, for all sessions, can be called out of component function
export const bindAppGlobalStyle = (
  topUniqueClassName: string,
  style: CssProps,
  forceUpdate = false,
  noTopClassName = false
) => {
  if (typeof document !== 'undefined') {
    let cssDom = document.getElementById(`sty-${topUniqueClassName}`);
    if (forceUpdate || !cssDom) {
      updateCssDom(topUniqueClassName, processStyle(topUniqueClassName, style, noTopClassName).join(''), cssDom);
    }
  } else {
    const _globalStyle = appData.appGlobalStyles;
    if (!_globalStyle.has(topUniqueClassName) || forceUpdate) {
      // don't overwrite it to have the same behavior as in the Browser
      _globalStyle.set(topUniqueClassName, { topUniqueClassName, noTopClassName, style });
    }
  }
};

// this is for per session, so this should be called from a component function
export const bindGlobalStyle = (
  topUniqueClassName: string,
  style: CssProps,
  forceUpdate = false,
  noTopClassName = false
) => {
  if (typeof document !== 'undefined') {
    let cssDom = document.getElementById(`sty-${topUniqueClassName}`);
    if (forceUpdate || !cssDom) {
      updateCssDom(topUniqueClassName, processStyle(topUniqueClassName, style, noTopClassName).join(''), cssDom);
    }
  } else {
    let _globalStyle;
    try {
      _globalStyle = getRequestContext().globalStyles;
    } catch {
      // called outside of a page (at the top of a module): then it is a style of the app
      console.warn(`bindGlobalStyle('${topUniqueClassName}') outside of a component: use bindAppGlobalStyle`);
      return bindAppGlobalStyle(topUniqueClassName, style, forceUpdate, noTopClassName);
    }
    if (!_globalStyle.has(topUniqueClassName) || forceUpdate) {
      // don't overwrite it to have the same behavior as in the Browser
      _globalStyle.set(topUniqueClassName, { topUniqueClassName, noTopClassName, style });
    }
  }
};

const generateThemeStyles = () => {
  const currentTheme = getCurrentTheme();
  const themeCss = [];
  for (let themeName in currentTheme.themes) {
    // i is for case-insensitive
    const safeTheme = themeName.replace(/["\\]/g, '\\$&');
    themeCss.push(
      ...processStyle('', {
        [`[data-theme="${safeTheme}" i]`]: currentTheme.themes[themeName],
      })
    );
  }
  return themeCss.join('\n');
};

if (typeof document !== 'undefined') {
  // Update theme in Browser when no SSR
  bindDomLoadedEvent(() => {
    const uniqueStyleId = themeCookieName;
    let cssDom = document.getElementById(`sty-${uniqueStyleId}`);
    if (!cssDom) {
      updateCssDom(uniqueStyleId, generateThemeStyles(), cssDom);
    }
  });
}

// can't clear global styles，because in index.tsx it is only loaded once, clear it it will be gone
// const clearGlobalStyles = () => {
//   // reset unique id
//   getRequestContext().globalStyles.clear();
// };
// bindPageResetEvent(clearGlobalStyles);

export const generateAllGlobalStyles = () => {
  const result = [];

  result.push(`<style id="sty-${themeCookieName}">${generateThemeStyles()}</style>`);
  // app common styles first
  for (let [uniqueStyleId, { topUniqueClassName, noTopClassName, style }] of appData.appGlobalStyles) {
    const cssText = processStyle(topUniqueClassName, style, noTopClassName).join('');
    result.push(`<style id="sty-${uniqueStyleId}">${cssText}</style>`);
  }
  // per session styles
  for (let [uniqueStyleId, { topUniqueClassName, noTopClassName, style }] of getRequestContext().globalStyles) {
    const cssText = processStyle(topUniqueClassName, style, noTopClassName).join('');
    result.push(`<style id="sty-${uniqueStyleId}">${cssText}</style>`);
  }

  // clearGlobalStyles();
  return result.join('');
};
