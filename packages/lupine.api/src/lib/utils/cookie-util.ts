import { SetCookieProps } from '../../models';

// STRICT_HOSTS=true (.env): the subdomains of the site are of others (their programs, users' pages). A subdomain then
// doesn't open the app of its domain (only the hosts of DOMAINS, '*.example.com' for all below), and the cookies of the
// sign-ins get the name __Host-… on https, which browsers let only the host itself set: a page of a subdomain could
// otherwise set one for the domain and have visitors work in an account of its own. Everybody signs in again once.
export const strictHosts = () => process.env['STRICT_HOSTS'] === 'true';
const HOST = '__Host-';
const SIGN_IN_COOKIES = new Set(['_token', '_token_dev', 'cms_member']);
/** the name a cookie is sent with */
export const cookieNameOf = (name: string, options?: Partial<SetCookieProps>) =>
  strictHosts() && SIGN_IN_COOKIES.has(name) && options?.secure && !options.domain && (options.path || '/') === '/' ? HOST + name : name;
/** the cookies of a request; with STRICT_HOSTS those of the sign-ins only by their __Host- name (an app sends the plain one) */
export const readCookies = (req: { headers: { [name: string]: string | string[] | undefined } }) => {
  const cookies = parseCookies(typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined);
  if (!strictHosts()) return cookies;
  // (browsers say Sec-Fetch-Site on https; native apps and programs don't, and no page can set their cookies)
  const browser = !!req.headers['sec-fetch-site'];
  for (const name of SIGN_IN_COOKIES) {
    const own = cookies[HOST + name];
    if (own !== undefined) cookies[name] = own;
    else if (browser) delete cookies[name];
  }
  return cookies;
};

const FORBIDDEN_COOKIE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const parseCookies = (str: string | undefined) => {
  let rx = /([^;=\s]*)=([^;]*)/g;
  let obj: { [key: string]: string } = {};
  if (str) {
    for (let m; (m = rx.exec(str)); ) {
      const key = m[1];
      if (!key || FORBIDDEN_COOKIE_KEYS.has(key)) {
        continue;
      }
      try {
        obj[key] = decodeURIComponent(m[2].trim());
      } catch (error) {
        // Graceful fallback to raw value when percent-decoding fails
        obj[key] = m[2].trim();
      }
    }
  }
  return obj;
};

export const serializeCookie = (name: string, value: string, options?: Partial<SetCookieProps>) => {
  let expiresStr = '';
  if (options && typeof options.expireDays === 'number') {
    const expires = new Date(Date.now() + options.expireDays * 24 * 3600000);
    expiresStr = '; Expires=' + expires.toUTCString();
  }
  const path = options?.path ? options.path : '/';
  const cookiePair =
    name +
    '=' +
    encodeURIComponent(value) +
    expiresStr +
    '; Path=' +
    path +
    (options?.domain ? '; Domain=' + options.domain : '') +
    (options?.httpOnly ? '; HttpOnly' : '') +
    (options?.Partitioned ? '; Partitioned' : '') +
    (options?.sameSite ? '; SameSite=' + options.sameSite : '') +
    (options?.secure ? '; Secure' : '');
  return cookiePair;
};
