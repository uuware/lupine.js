// Paths of pages: '/', '/about', '/news/:id' (a part of the path is a param), '/docs/*' (the rest of the path: params.rest).
// The server finds the page of an address with these; the designer checks the paths that are typed.
import { sameLang } from './model';

/** the params of a path, or null when the pattern doesn't match */
export const matchPath = (pattern: string, path: string): { [name: string]: string } | null => {
  const want = split(pattern);
  const have = split(path);
  const params: { [name: string]: string } = {};
  for (let i = 0; i < want.length; i++) {
    const w = want[i];
    if (w === '*') {
      params.rest = have.slice(i).map(dec).join('/');
      return params;
    }
    if (i >= have.length) return null;
    if (w[0] === ':') params[w.slice(1)] = dec(have[i]);
    else if (w !== have[i]) return null;
  }
  return have.length === want.length ? params : null;
};

const split = (p: string) => p.split('?')[0].split('/').filter(Boolean);
const dec = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** how specific a pattern is: fixed parts before params before *; longer first */
const rank = (pattern: string): number[] => split(pattern).map((p) => (p === '*' ? 0 : p[0] === ':' ? 1 : 2));
export const comparePatterns = (a: string, b: string): number => {
  const ra = rank(a);
  const rb = rank(b);
  for (let i = 0; i < Math.max(ra.length, rb.length); i++) {
    const x = ra[i] ?? -1;
    const y = rb[i] ?? -1;
    if (x !== y) return y - x;
  }
  return 0;
};

/** the first of the patterns (sorted by comparePatterns) that matches */
export const findRoute = <T extends { path: string }>(list: T[], path: string): { item: T; params: { [name: string]: string } } | null => {
  for (const item of list) {
    const params = matchPath(item.path, path);
    if (params) return { item, params };
  }
  return null;
};

/** what is wrong with a path of a page (null: nothing); langs: a path must not start with a language */
export const checkPath = (path: string, langs: string[] = []): string | null => {
  if (!path.startsWith('/')) return 'starts_with_slash';
  if (path.length > 1 && path.endsWith('/')) return 'ends_with_slash';
  if (/[?#\s]/.test(path)) return 'bad_characters';
  const parts = split(path);
  if (parts.some((p, i) => p === '*' && i !== parts.length - 1)) return 'star_not_last';
  if (parts.some((p) => p[0] === ':' && !/^:[a-zA-Z_]\w*$/.test(p))) return 'bad_param';
  if (parts[0] && langs.slice(1).includes(parts[0])) return 'language_prefix';
  if (parts[0] === 'api' || parts[0] === 'admin') return 'reserved';
  return null;
};

/** a page id: letters, digits, - _ . and a language copy 'en:home' */
export const ID_PATTERN = /^([a-z]{2,3}(-[A-Za-z0-9]{2,4})?:)?[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/;
/** the language of a language copy ('en:home' → en, home), or none */
export const splitCopy = (id: string): { lang?: string; base: string } => {
  const m = /^([a-z]{2,3}(?:-[A-Za-z0-9]{2,4})?):(.+)$/.exec(id);
  return m ? { lang: m[1], base: m[2] } : { base: id };
};

/** the language at the start of a path, and the path without it ('/en/about' → en, '/about'); not the default one */
export const splitLang = (path: string, langs: string[]): { lang?: string; path: string } => {
  const m = /^\/([a-z]{2,3}(?:-[a-z0-9]{2,4})?)(?=\/|$|\?)(.*)$/i.exec(path);
  // the case ignored: /zh-cn/ is zh-CN of the site
  const lang = m ? sameLang(langs, m[1]) : undefined;
  if (m && lang && lang !== langs[0]) return { lang, path: m[2] || '/' };
  return { path: path || '/' };
};
