// Texts in several languages, for lupine.web and lupine.native alike.
//
//   t('home.hello', 'Hello, {name}', { name: 'Ann' });  tr('home.title', 'Home')   // English is in the code; tr: for JSX
//   addTexts('zh-Hans', { home: { title: '首页', hello: '你好，{name}' } });     // or flat: { 'home.title': '首页' }
//   setLanguages(['en', 'zh-Hans']);                                             // the first one is the fallback
//
// The language: what the user chose (setLang: a cookie on the web, stored on native platforms), else the system's.
// While a server renders a page: that of the request (its cookie, else Accept-Language), so the page is right.
import { AppKeys } from './app-constants';
import { canonicalLanguage, languageNames } from './languages';
import { createSignal } from './signal';

/** group -> name -> text */
export type Texts = { [group: string]: { [name: string]: string } };
/** what addTexts takes: Texts, deeper groups, keys with dots ('home.title'): all the same */
export type TextTree = { [key: string]: string | TextTree };

// canonical code -> 'group.name' -> text
const resources: { [code: string]: { [key: string]: string } } = {};

const flatten = (texts: TextTree, prefix: string, out: { [key: string]: string }) => {
  for (const key in texts) {
    const value = texts[key];
    if (typeof value === 'string') out[prefix + key] = value;
    else if (value) flatten(value, `${prefix}${key}.`, out);
  }
};

/** Texts of a language. More of them are added to those it has; the same key again replaces the text. */
export const addTexts = (code: string, texts: TextTree) => {
  flatten(texts, '', (resources[canonicalLanguage(code)] ||= {}));
};

/** The languages to choose from, as setLanguages set them. */
export let languages: { code: string; name: string }[] = [];

/** Called once, before anything is shown: codes ('en'), or codes with names. The first one is the fallback. */
export const setLanguages = (list: (string | { code: string; name?: string })[]) => {
  languages = list.map((item) => {
    const code = typeof item === 'string' ? item : item.code;
    return { code, name: (typeof item === 'object' && item.name) || languageNames[code] || code };
  });
  setLangSignal(detect());
};

/** The best of these codes for a tag such as zh-TW or pt (the same language, else the same base language). */
export const matchLanguage = (tag: string, codes: readonly string[]): string | undefined => {
  const want = canonicalLanguage(tag);
  const base = want.split('-')[0];
  // Portuguese outside Brazil (pt-AO, pt-MZ ...) is that of Portugal
  const near = base === 'pt' && want !== 'pt-br' ? 'pt-pt' : '';
  return (
    codes.find((c) => canonicalLanguage(c) === want) ??
    (near ? codes.find((c) => canonicalLanguage(c) === near) : undefined) ??
    (base === 'zh' ? undefined : codes.find((c) => canonicalLanguage(c) === base)) ??
    codes.find((c) => canonicalLanguage(c).split('-')[0] === base)
  );
};

/** Where the choice of the user is kept, and the language of the system. lupine.native.components sets its own. */
export interface LanguagePlatform {
  saved(): string | null | undefined;
  save(code: string): void;
  system(): string;
}
const doc = () => (globalThis as any).document as { cookie: string } | undefined;
// a browser: the cookie that the server reads, too
let platform: LanguagePlatform = {
  saved: () => {
    const found = doc()?.cookie.split('; ').find((part) => part.startsWith(`${AppKeys.lang}=`));
    return found ? decodeURIComponent(found.slice(AppKeys.lang.length + 1)) : null;
  },
  save: (code) => {
    const d = doc();
    if (d) d.cookie = `${AppKeys.lang}=${encodeURIComponent(code)}; path=/; max-age=${400 * 24 * 3600}; SameSite=Lax`;
  },
  system: () => (globalThis as any).navigator?.language || 'en',
};
export const setLanguagePlatform = (p: Partial<LanguagePlatform>) => {
  platform = { ...platform, ...p };
  if (languages.length) setLangSignal(detect());
};

// The request that a server of lupine.api renders a page for (lupine.web and lupine.native read the same store)
interface Store {
  renderPageProps?: object;
  requestContext?: { serverCookies?: { get(key: string, defaultValue: string): string } };
  req?: { headers?: { [name: string]: string | string[] | undefined } };
  lupineI18n?: { lang?: string };
}
const request = (): Store | undefined => {
  const als = (globalThis as any).__SSR_ALS_PROPS__;
  const store: Store | undefined = als && typeof als.getStore === 'function' ? als.getStore() : undefined;
  return store && (store.renderPageProps || store.requestContext) ? store : undefined;
};

const detect = (store = request()) => {
  const codes = languages.map((l) => l.code);
  let wanted: string[];
  if (store) {
    const cookie = store.requestContext?.serverCookies?.get(AppKeys.lang, '');
    const accept = String(store.req?.headers?.['accept-language'] || '');
    wanted = cookie ? [cookie] : accept.split(',').map((part) => part.split(';')[0].trim()).filter(Boolean);
  } else {
    const saved = platform.saved();
    wanted = saved ? [saved] : [platform.system()];
  }
  for (const tag of wanted) {
    const found = matchLanguage(tag, codes);
    if (found) return found;
  }
  return codes[0] || 'en';
};
const [langSignal, setLangSignal] = createSignal('en');

/** The language now, one of setLanguages. While a server renders a page: that of the request. */
export const lang = (): string => {
  const store = request();
  if (!store) return langSignal();
  const data = (store.lupineI18n ||= {});
  return (data.lang ??= detect(store));
};
/**
 * The user's choice: kept, and everything that shows texts follows. keep: false: for now only (a tool in its own
 * language, such as an admin, without changing the language the site remembers).
 */
export const setLang = (code: string, o?: { keep?: boolean }) => {
  setLangSignal(code);
  if (o?.keep !== false) platform.save(code);
};

const find = (key: string, code: string): string | undefined => resources[canonicalLanguage(code)]?.[key];

/**
 * The text now: of the language, else of its base language (pt for pt-BR), else of the first of setLanguages, else
 * the English one of addTexts('en', ...), else english. {name} is replaced by params.name.
 */
export const t = (key: string, english: string, params?: { [name: string]: unknown }): string => {
  const code = lang();
  const text = find(key, code) ?? find(key, code.split('-')[0]) ?? find(key, languages[0]?.code || 'en') ?? find(key, 'en') ?? english;
  return params ? text.replace(/\{(\w+)\}/g, (all, name) => (params[name] === undefined ? all : String(params[name]))) : text;
};
/** The text as a function, for JSX: it follows the language. */
export const tr = (key: string, english: string, params?: { [name: string]: unknown }) => () => t(key, english, params);
/** Is there a text for the key in this language (or the current one)? */
export const hasText = (key: string, code = lang()) => find(key, code) !== undefined;
