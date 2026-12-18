import { AppKeys } from 'lupine.core';
import { setCookie } from '../lib/cookie';
import { ThemesProps } from '../models';
import { isFrontEnd } from '../lib/is-frontend';
import { getEitherCookie } from './server-cookie';
import { appData, getRequestContext } from './use-request-context';

// theme name is stored per session, themes & defaultTheme are global to all sessions

export const themeCookieName = AppKeys.theme;
export const updateThemeEventName = 'updateTheme';
export const themeAttributeName = 'data-theme';
export const bindTheme = (defaultTheme: string, themes: ThemesProps) => {
  appData.defaultTheme = defaultTheme;
  appData.themes = themes;
};

export const getCurrentTheme = () => {
  let themeName = getEitherCookie(themeCookieName) as string;
  if (!themeName || !appData.themes[themeName]) {
    themeName = appData.defaultTheme;
    // if getRequestContext().themeName is set but hasn't been saved, then put it into cookie
    if (isFrontEnd() && getRequestContext().themeName && getRequestContext().themeName !== appData.defaultTheme) {
      setCookie(themeCookieName, getRequestContext().themeName);
    }
  }
  return { themeName, themes: appData.themes };
};

/** save: false when the page only shows the theme it has (the cookie may hold a theme of an app of lupine.native) */
export const updateTheme = (themeName: string, save = true) => {
  getRequestContext().themeName = themeName;
  if (!isFrontEnd()) {
    return;
  }

  if (save) setCookie(themeCookieName, themeName);
  document.documentElement.setAttribute(themeAttributeName, themeName);

  // the pages in iframes of this site follow (a page of the site in a tab of the admin): their CSS variables, and their
  // own updateTheme event, which the native components of that page follow too. Not an iframe that shows a theme of
  // its own (data-own-theme: the canvas of a designer, a preview) or one of another site (it can't be reached)
  const allIframe = document.querySelectorAll('iframe');
  for (let i = 0; i < allIframe.length; i++) {
    const frame = allIframe[i];
    if (frame.hasAttribute('data-own-theme')) continue;
    try {
      const w = frame.contentWindow as (Window & typeof globalThis) | null;
      if (!w || !w.document?.documentElement) continue;
      w.document.documentElement.setAttribute(themeAttributeName, themeName);
      // in the page's own turn (its timer): not inside the handler of this page, whose reactive updates are not its own
      w.setTimeout(() => w.dispatchEvent(new w.CustomEvent(updateThemeEventName, { detail: themeName })));
    } catch {
      // another origin
    }
  }

  const event = new CustomEvent(updateThemeEventName, { detail: themeName });
  window.dispatchEvent(event);
};

// hexToRgb, rgbToHex, blendColor ...: in lupine.core (exported by lupine.web, too)
