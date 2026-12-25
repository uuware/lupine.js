// Addresses of pages and languages. On the web the language is in the address: the default language has none
// ('/about'), the others have theirs first ('/en/about'); search engines see each language at its own address. Apps
// have no addresses to share: the language is a setting of the app (appLang), the paths have no language.

import { createSignal, openURL, Platform, serverRequest, storage } from 'lupine.native.core';
import { router } from 'lupine.native.components';
import { addLnTexts, lang as uiLang, languages, lnJa, lnZhHans, setLang } from 'lupine.core';
import type { SiteInfo } from '../shared/model';

/** an address outside the site: https:, mailto:, tel: … */
export const isExternal = (to: string) => /^[a-z][a-z0-9+.-]*:/i.test(to) || to.startsWith('//');

export { splitLang } from '../shared/routes';

/** the address of a path in a language (web: with the language unless it is the default one) */
export const pathIn = (path: string, lang: string, site: SiteInfo): string => {
  if (isExternal(path) || path.startsWith('#')) return path;
  // '/#games': the path in the language, then its part
  const at = path.indexOf('#');
  if (at > 0) return pathIn(path.slice(0, at), lang, site) + path.slice(at);
  const clean = path.startsWith('/') ? path : `/${path}`;
  if (Platform.OS !== 'web' || !lang || lang === site.langs[0]) return clean;
  return clean === '/' ? `/${lang}` : `/${lang}${clean}`;
};

// ---- the language of an app (not the web)

const KEY = 'cms.lang';
const [appLangSignal, setAppLangSignal] = createSignal<string>('');
/** the language chosen in the app ('' : not chosen, the site's default or the device's) */
export const appLang = () => appLangSignal() || storage.get(KEY) || '';
export const setAppLang = (lang: string) => {
  storage.set(KEY, lang || null);
  setAppLangSignal(lang);
};

// ---- what actions do (an app may replace these: its own router, a web view …)

export interface CmsNavigator {
  go: (to: string, replace?: boolean) => void;
  back: () => void;
  open: (url: string) => void;
  /** another language: the web goes to the address in that language, an app sets its language */
  lang: (lang: string, current: { path: string; site: SiteInfo }) => void;
}

// the window of a browser (none in an app); the app's types have no DOM
const page: any = typeof (globalThis as any).document === 'object' ? globalThis : undefined;

/**
 * scrolls to the node of that anchor (its testID) once it is shown: a page that was just opened shows it a moment
 * later (its data). Only on the web; an app has no addresses of its parts.
 */
export const scrollToAnchor = (anchor: string, tries = 40) => {
  if (!page || !anchor) return;
  const find = () => {
    const el = page.document.querySelector(`[data-testid="${String(anchor).replace(/["\\]/g, '\\$&')}"]`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    else if (tries-- > 0) page.setTimeout(find, 50);
  };
  find();
};

export const navigator: CmsNavigator = {
  go: (to, replace) => {
    if (isExternal(to)) return void openURL(to, { content: true });
    // '#games' or '/#games': a part of this page or of another one (the address keeps no #: the router's paths have none)
    const at = to.indexOf('#');
    if (at >= 0) {
      const path = to.slice(0, at);
      const anchor = decodeURIComponent(to.slice(at + 1));
      const here = page ? page.location.pathname : '';
      if (path && path !== here) {
        if (replace) router.replace(path);
        else router.push(path);
      }
      return scrollToAnchor(anchor);
    }
    if (replace) router.replace(to);
    else router.push(to);
  },
  back: () => void router.back(),
  open: (url) => void openURL(url, { content: true }),
  lang: (lang, current) => {
    if (Platform.OS === 'web') router.replace(pathIn(current.path, lang, current.site));
    else setAppLang(lang);
  },
};

/** the app's own navigation in place of the router's */
export const setNavigator = (nav: Partial<CmsNavigator>) => Object.assign(navigator, nav);

// The texts of the controls of lupine.native.components (OK, Cancel, the months of a date picker) in the language of
// the page shown: their Chinese and Japanese come along. In the browser and the apps (a page of the server is rendered
// in the language of its request).
let lnAdded = false;
export const followLang = (code: string) => {
  if (!code || serverRequest()) return;
  if (!lnAdded) {
    lnAdded = true;
    addLnTexts({ zh: lnZhHans, 'zh-Hans': lnZhHans, ja: lnJa });
  }
  // an app that chose its languages (setLanguages) without this one: its choice stays
  if (languages.length && !languages.some((l) => l.code === code || l.code.split('-')[0] === code.split('-')[0])) return;
  if (uiLang() !== code) setLang(code);
};
