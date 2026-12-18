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

export const navigator: CmsNavigator = {
  go: (to, replace) => {
    if (isExternal(to)) return void openURL(to);
    if (replace) router.replace(to);
    else router.push(to);
  },
  back: () => void router.back(),
  open: (url) => void openURL(url),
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
