// The pages from the server: GET /api/cms/route. While the server renders a page it asks its API directly
// (fetchData); a browser asks its own site; an app the address of setCmsServer. What came once is kept (in memory, and
// in the app's storage: the app shows the pages it saw when it is offline); an app may bring pages along (snapshot).

import { createSignal, fetchData, Platform, serverRequest, setMeta, storage } from 'lupine.native.core';
import type { RouteResult, SiteInfo } from '../shared/model';

export interface RouteAnswer {
  route: RouteResult;
  site: SiteInfo;
  /** from the storage or the snapshot: the server didn't answer */
  stale?: boolean;
}

let server = '';
/** the site of an app ('https://example.com'); in a browser the page's own site */
export const setCmsServer = (url: string) => (server = url.replace(/\/+$/, ''));
export const cmsServer = () => server;
/** a file of the site (/api/cms/media/…, /assets/…): in an app, on the site of setCmsServer */
export const assetUrl = (src: string) => (server && src.startsWith('/') && !src.startsWith('//') ? server + src : src);

// ---- the member signed in (accounts of visitors): a browser has a cookie; an app keeps the token and sends it
const TOKEN = 'cms.member';
let token: string | null = null;
const memberToken = () => (Platform.OS === 'web' ? '' : (token ??= storage.get(TOKEN) || ''));
const setMemberToken = (value: string) => {
  if (Platform.OS === 'web') return;
  token = value;
  storage.set(TOKEN, value || null);
};
/** the headers of a request to the site: the member's token in an app */
export const authHeaders = (): { [k: string]: string } => {
  const t = memberToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
};

const memory = new Map<string, RouteAnswer>();
let snapshot: { [key: string]: RouteAnswer } = {};
/** pages that the app brings along: keys as queryOf ('path=/&lang=zh') */
export const setCmsSnapshot = (pages: { [key: string]: RouteAnswer }) => (snapshot = pages);

export interface RouteRequest {
  path?: string;
  id?: string;
  lang?: string;
  draft?: boolean;
}
export const queryOf = (r: RouteRequest) =>
  [r.id ? `id=${encodeURIComponent(r.id)}` : `path=${encodeURIComponent(r.path || '/')}`, r.lang ? `lang=${encodeURIComponent(r.lang)}` : '', r.draft ? 'draft=1' : '']
    .filter(Boolean)
    .join('&');

const STORE = 'cms.page:';
const keep = Platform.OS !== 'web';

// What the server rendered a page with goes into the page (a meta tag for each answer): the browser starts with it
// instead of asking the server again.
const EMBED = 'lupine-cms:';
const embedded = (key: string): RouteAnswer | undefined => {
  const tag = (globalThis as any).document?.head?.querySelector(`meta[name="${EMBED}${key.replace(/["\\]/g, '')}"]`);
  if (!tag) return undefined;
  tag.remove();
  try {
    const a = JSON.parse(tag.getAttribute('content') || '');
    return a && a.route && a.site ? a : undefined;
  } catch {
    return undefined;
  }
};

/** the page of a path (or an id); undefined: the server didn't answer and nothing is kept */
export const loadRoute = async (r: RouteRequest, opts: { fresh?: boolean } = {}): Promise<RouteAnswer | undefined> => {
  const key = queryOf(r);
  const url = `/api/cms/route?${key}`;
  if (serverRequest()) {
    const json: any = await fetchData(url);
    if (json?.status !== 'ok') return undefined;
    const answer: RouteAnswer = { route: json.route, site: json.site };
    if (!r.draft) setMeta(EMBED + key, JSON.stringify(answer));
    return answer;
  }
  if (!opts.fresh && !r.draft) {
    const e = Platform.OS === 'web' ? embedded(key) : undefined;
    if (e) memory.set(key, e);
  }
  if (!opts.fresh && !r.draft && memory.has(key)) return memory.get(key);
  try {
    const response = await fetch(server + url, { headers: { Accept: 'application/json', ...authHeaders() }, credentials: 'include' } as any);
    const json: any = await response.json();
    if (json?.status !== 'ok') throw new Error(json?.code || `http_${response.status}`);
    const answer: RouteAnswer = { route: json.route, site: json.site };
    if (!r.draft) {
      memory.set(key, answer);
      if (keep && answer.route.status === 200) keepPage(key, answer);
    }
    return answer;
  } catch {
    const kept = keep ? storage.get(STORE + key) : null;
    if (kept) {
      try {
        return { ...(JSON.parse(kept) as RouteAnswer), stale: true };
      } catch {
        // broken: none
      }
    }
    return snapshot[key] ? { ...snapshot[key], stale: true } : undefined;
  }
};

/** forget what was kept (after an editor published: the next pages are fresh) */
export const clearCmsCache = () => memory.clear();

const [reloads, setReloads] = createSignal(0);
/** how many times the pages were loaded again (the pages that are shown follow it) */
export const cmsReloads = reloads;
/** loads the pages that are shown again, fresh (after a form changed their data) */
export const reloadPages = () => {
  clearCmsCache();
  setReloads((n) => n + 1);
};

export interface DataAnswer {
  status: 'ok' | 'error';
  code: string;
  message: string;
  /** the fields that are not valid: { name: { error, params } } */
  errors?: { [field: string]: { error: string; params?: { [key: string]: unknown } } };
  [key: string]: unknown;
}

/**
 * The records of collections, by the rules of the collection (as the visitor: the account of the app):
 * list { c, filter, sort, limit, offset, fields, expand }, get { c, id }, create { c, data }, update { c, id, data },
 * delete { c, id }. Never throws: a failure is { status: 'error', code }.
 */
/**
 * Runs a flow on the server (a form's, a button's): its answer (output), or the errors of fields. check: only its
 * checks (a page that asks to confirm before it saves). Never throws.
 */
export const cmsFlow = async (flow: string, input: unknown, mode: 'check' | 'save' = 'save'): Promise<DataAnswer> => {
  if (serverRequest()) return { status: 'error', code: 'server', message: '' };
  try {
    const response = await fetch(server + '/api/cms/flow/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...authHeaders() },
      credentials: 'include',
      body: JSON.stringify({ flow, input, mode }),
    } as any);
    const json: any = await response.json().catch(() => null);
    return json && typeof json === 'object' ? json : { status: 'error', code: `http_${response.status}`, message: '' };
  } catch (e: any) {
    return { status: 'error', code: 'offline', message: String(e?.message || e) };
  }
};

export const cmsData = async (action: 'list' | 'get' | 'create' | 'update' | 'delete', args: { [key: string]: unknown }): Promise<DataAnswer> => {
  const read = action === 'list' || action === 'get';
  let url = `/api/cms/data/${action}`;
  if (read) {
    const q = Object.keys(args)
      .filter((k) => args[k] !== undefined && args[k] !== null)
      .map((k) => {
        const v = args[k];
        return `${encodeURIComponent(k)}=${encodeURIComponent(Array.isArray(v) ? v.join(',') : typeof v === 'object' ? JSON.stringify(v) : String(v))}`;
      });
    url += `?${q.join('&')}`;
  }
  try {
    if (serverRequest()) return read ? ((await fetchData(url)) as DataAnswer) || { status: 'error', code: 'no_answer', message: '' } : { status: 'error', code: 'server', message: '' };
    const response = await fetch(
      server + url,
      (read
        ? { headers: { Accept: 'application/json', ...authHeaders() }, credentials: 'include' }
        : { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...authHeaders() }, credentials: 'include', body: JSON.stringify(args) }) as any,
    );
    const json: any = await response.json().catch(() => null);
    return json && typeof json === 'object' ? json : { status: 'error', code: `http_${response.status}`, message: '' };
  } catch (e: any) {
    return { status: 'error', code: 'offline', message: String(e?.message || e) };
  }
};

/**
 * The account of a visitor (members of the site): login { email, password }, register { name, email, password,
 * password2 }, password { old, password, password2 }, profile { name }, logout. The pages are loaded again after it
 * (they show who is signed in). Never throws.
 */
export const cmsMember = async (kind: 'login' | 'register' | 'password' | 'profile' | 'logout', input: { [k: string]: unknown } = {}): Promise<DataAnswer> => {
  if (serverRequest()) return { status: 'error', code: 'server', message: '' };
  try {
    const response = await fetch(server + `/api/cms/member/${kind}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...authHeaders() },
      credentials: 'include',
      body: JSON.stringify(input),
    } as any);
    const json: any = await response.json().catch(() => null);
    const answer: DataAnswer = json && typeof json === 'object' ? json : { status: 'error', code: `http_${response.status}`, message: '' };
    if (answer.status === 'ok') {
      if (kind === 'logout') setMemberToken('');
      else if (typeof answer.token === 'string') setMemberToken(answer.token);
      // the pages kept in the app were someone's: not shown to another
      if (kind === 'logout' || kind === 'login' || kind === 'register') forgetKept();
      reloadPages();
    } else if (kind === 'logout' || answer.code === 'sign_in') {
      setMemberToken('');
    }
    return answer;
  } catch (e: any) {
    return { status: 'error', code: 'offline', message: String(e?.message || e) };
  }
};

// The pages kept in the app's storage (offline), the latest KEPT of them (a list of their keys says which)
const KEPT_LIST = 'cms.kept';
const KEPT = 300;
const keptKeys = (): string[] => {
  try {
    const v = JSON.parse(storage.get(KEPT_LIST) || '[]');
    return Array.isArray(v) ? v.filter((k) => typeof k === 'string') : [];
  } catch {
    return [];
  }
};
const keepPage = (key: string, answer: RouteAnswer) => {
  const keys = keptKeys().filter((k) => k !== key);
  keys.push(key);
  for (const old of keys.splice(0, Math.max(0, keys.length - KEPT))) storage.set(STORE + old, null);
  storage.set(STORE + key, JSON.stringify(answer));
  storage.set(KEPT_LIST, JSON.stringify(keys));
};
/** forgotten when another signs in (they were someone's) */
const forgetKept = () => {
  if (!keep) return;
  for (const key of keptKeys()) storage.set(STORE + key, null);
  storage.set(KEPT_LIST, null);
};
