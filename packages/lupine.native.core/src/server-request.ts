
// The page that a server of lupine.api renders (SSR of an app on the web). The app's code runs in a sandbox that the
// server shares between all requests, so whatever belongs to a request is in its store (AsyncLocalStorage: still the
// same request after an await), never in variables of a module. Nothing of this exists in a browser or on native
// platforms.

interface Store {
  renderPageProps?: {
    url?: string;
    query?: { [name: string]: string };
    renderPageFunctions?: { fetchData?: (url: string, postBody?: any, returnRawResponse?: boolean) => Promise<any> };
  };
  requestContext?: {
    statusCode?: number;
    serverCookies?: { get(key: string, defaultValue: string): string };
  };
  req?: { headers?: { [name: string]: string | string[] | undefined } };
  lupineNative?: { [key: string]: any };
}
const store = (): Store | undefined => {
  const als = (globalThis as any).__SSR_ALS_PROPS__;
  return als && typeof als.getStore === 'function' ? als.getStore() : undefined;
};

export interface ServerRequest {
  /** path and query: '/item/1?tab=2' */
  url: string;
  /** a cookie of the browser (AppKeys.theme ...) */
  cookie(name: string): string | undefined;
  /** what the browser asks for (Accept-Language), the first first: ['zh-CN', 'zh', 'en'] */
  languages: string[];
  /** the browser (User-Agent): a page for phones, a link to the store of the visitor's phone */
  userAgent: string;
  /** values that the app keeps while it renders this page (in place of variables of modules) */
  data: { [key: string]: any };
}

/** The request that the server renders the page for: only while the server renders a page, otherwise undefined. */
export const serverRequest = (): ServerRequest | undefined => {
  const s = store();
  if (!s || !s.renderPageProps) return undefined;
  const query = s.renderPageProps.query || {};
  const search = Object.keys(query).map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(query[k])}`).join('&');
  const accept = s.req?.headers?.['accept-language'];
  return {
    url: (s.renderPageProps.url || '/') + (search ? `?${search}` : ''),
    cookie: (name) => s.requestContext?.serverCookies?.get(name, '') || undefined,
    languages: String(accept || '').split(',').map((part) => part.split(';')[0].trim()).filter(Boolean),
    userAgent: String(s.req?.headers?.['user-agent'] || ''),
    data: (s.lupineNative = s.lupineNative || {}),
  };
};

// setTitle, setMeta: lupine.core (page-meta.ts); on desktops the window (native.ts registers it).
export { setMeta, setTitle } from 'lupine.core';

/** The status code of the page that the server renders (404: the app doesn't know the path). Nothing elsewhere. */
export const setStatus = (code: number) => {
  const context = store()?.requestContext;
  if (context) context.statusCode = code;
};

/**
 * Data of the app's server, by a path of its API: await fetchData('/api/notes'). While the server renders the page it
 * calls the API directly (no network, the cookies of the request), otherwise fetch (in a browser the same server; elsewhere
 * pass the whole address). Returns the JSON, or undefined when it fails.
 */
export const fetchData = async <T = any>(url: string, body?: string | object): Promise<T | undefined> => {
  const local = store()?.renderPageProps?.renderPageFunctions?.fetchData;
  try {
    if (local) return (await local(url, body))?.json;
    const response = await fetch(url, body === undefined ? undefined : {
      method: 'POST',
      headers: { 'Content-Type': typeof body === 'string' ? 'text/plain' : 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    return response.ok ? await response.json() : undefined;
  } catch {
    return undefined;
  }
};
