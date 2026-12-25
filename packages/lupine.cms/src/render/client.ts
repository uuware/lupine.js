// The pages from the server: GET /api/cms/route. While the server renders a page it asks its API directly
// (fetchData); a browser asks its own site; an app the address of setCmsServer. An app with a pack (setCmsPack) has the
// pages in it and asks only for their data (render/pack.ts). What came once is kept (in memory, and in the app's
// storage: an app starts with what it saw last, and shows it when it is offline, both while it asks again).

import { createSignal, fetchData, keptSecret, Platform, serverRequest, setMeta, storage, untrack } from 'lupine.native.core';
import { reached, setOutboxSender } from './outbox';
import { hideText, showText } from '../shared/obscure';
import { PackedPage, packedPage, packedMedia, PageDataGot } from './pack';
import type { RouteResult, SiteInfo } from '../shared/model';
import { STATIC_META, STATIC_PAGES } from '../static/site-files.mjs';

export interface RouteAnswer {
  route: RouteResult;
  site: SiteInfo;
  /** what the app kept (not fresh): 'updating' while it is asked again (the app starts), 'offline' the server didn't answer */
  stale?: 'updating' | 'offline';
}

let server = '';
/** the site of an app ('https://example.com'); in a browser the page's own site */
export const setCmsServer = (url: string) => {
  // the member's token goes there and the pages come from there: over http anybody on the way reads and changes them
  if (Platform.OS !== 'web' && /^http:\/\//i.test(url) && !isLocalHost(url)) throw new Error(`setCmsServer: ${url}: the site of an app needs https:// (http:// only on this machine and the local network).`);
  return (server = url.replace(/\/+$/, ''));
};
/** this machine, or one of the local network (a development server) */
const isLocalHost = (url: string) => {
  const host = (/^https?:\/\/(\[[^\]]*\]|[^/:?#]*)/i.exec(url)?.[1] || '').toLowerCase();
  return /^(localhost|.*\.(localhost|local|lan|internal|test)|[^.:[\]]+|127\..*|10\..*|192\.168\..*|169\.254\..*|172\.(1[6-9]|2\d|3[01])\..*|\[(::1|f[cd].*|fe80.*)\])$/.test(host);
};
export const cmsServer = () => server;
let mediaBase = '';
/** where the media are when not on the server (MEDIA_PUBLIC_URL, told by the route answers) */
export const setMediaBase = (url: string | undefined) => (mediaBase = (url || '').replace(/\/+$/, ''));
const MEDIA = '/api/cms/media/';
/** a file of the site (/api/cms/media/…, /assets/…): in an app, on the site of setCmsServer; in an exported site, in its
 * folder; the media on their own address (MEDIA_PUBLIC_URL) */
export const assetUrl = (src: string) => {
  if (!src.startsWith('/') || src.startsWith('//')) return src;
  if (mediaBase && src.startsWith(MEDIA)) return mediaBase + '/' + src.slice(MEDIA.length);
  if (server) return server + src;
  const base = cmsStaticBase();
  return base ? base + src : src;
};
/** a picture of the site: in an app, its file when the pack has it (a signal: it changes when the file is there) */
export const imageUrl = (src: string) => packedMedia(src) || assetUrl(src);

// ---- a site exported as files (Site › Pages › Export as a static site: GitHub Pages and other hosts without a server). Its pages
// have <meta name="lupine-cms-static" content='{"base":"/my-project"}'>; the pages that were exported are in
// <base>/cms-pages.json (keys as queryOf), the one of an address that wasn't exported is that of "*" (not found).
export { STATIC_META, STATIC_PAGES };
let staticSite: { base: string } | null | undefined;
const readStatic = () => {
  if (staticSite !== undefined) return staticSite;
  if (serverRequest()) return null;
  const tag = (globalThis as any).document?.head?.querySelector(`meta[name="${STATIC_META}"]`);
  staticSite = null;
  if (tag) {
    try {
      staticSite = { base: String(JSON.parse(tag.getAttribute('content') || '{}').base || '').replace(/\/+$/, '') };
    } catch {
      staticSite = { base: '' };
    }
  }
  return staticSite;
};
/** an exported site (files, no server): its folder ('' at the top of its site); null: a site with its server */
export const cmsStaticBase = (): string | null => readStatic()?.base ?? null;
let staticPages: Promise<{ [key: string]: RouteAnswer }> | null = null;
const loadStatic = (key: string): Promise<RouteAnswer | undefined> => {
  staticPages ??= fetch(`${cmsStaticBase()}/${STATIC_PAGES}`)
    .then((r) => r.json())
    .catch(() => ({}));
  // not exported: the "not found" page in the language of the address (its first part), or in the default one
  const first = /^path=%2F([a-z][a-z0-9-]*)(?:%2F|&|$)/i.exec(key)?.[1].toLowerCase();
  return staticPages.then((pages) => {
    if (pages[key]) return pages[key];
    const missing = (first ? pages[`*/${first}`] : undefined) || pages['*'];
    if (!missing?.route) return missing;
    // its path is that of the address (the switch of the language keeps it), not the one it was exported from
    const address = decodeURIComponent(/^path=([^&]*)/.exec(key)?.[1] || '%2F');
    const lang = missing.route.lang;
    const own = lang && lang !== missing.site?.langs?.[0] && (address === `/${lang}` || address.startsWith(`/${lang}/`));
    return { ...missing, route: { ...missing.route, path: own ? address.slice(lang.length + 1) || '/' : address } };
  });
};

// ---- the member signed in (accounts of visitors): a browser has a cookie; an app keeps the token (in the secrets of the
// device: Keychain, Keystore …) and sends it
const TOKEN = 'cms.m';
const session = keptSecret(TOKEN, { hide: (text) => hideText(text, TOKEN), show: (kept) => showText(kept, TOKEN) });
const setMemberToken = (value: string) => {
  if (Platform.OS !== 'web') void session.set(value);
};
// who is signed in as the app knows it (the pages of a pack that need nothing of the server show it); undefined: not
// known (the next page of the pack asks)
const USER = 'cms.u';
type ShownUser = NonNullable<RouteResult['user']>;
let user: ShownUser | null | undefined;
let userRead = false;
const knownUser = (): { known: boolean; user: ShownUser | null } => {
  if (Platform.OS === 'web' || !session.has()) return { known: true, user: null };
  if (!userRead) {
    userRead = true;
    try {
      const text = showText(storage.get(USER) || '', USER);
      user = text ? JSON.parse(text) : undefined;
    } catch {
      user = undefined;
    }
  }
  return user === undefined ? { known: false, user: null } : { known: true, user };
};
const setKnownUser = (u: ShownUser | null | undefined) => {
  if (Platform.OS === 'web') return;
  userRead = true;
  user = u;
  storage.set(USER, u === undefined ? null : hideText(JSON.stringify(u ?? null), USER));
};

const bearer = (t: string): { [k: string]: string } => (t ? { Authorization: `Bearer ${t}` } : {});
/** the headers of a request to the site: the member's token in an app (once a page was asked for: it is read by then) */
export const authHeaders = () => bearer(Platform.OS === 'web' ? '' : session.now());
/** the same, after the token was read (the first request of the app) */
const sentHeaders = async () => bearer(Platform.OS === 'web' ? '' : await session.get());

const memory = new Map<string, RouteAnswer>();
/** pages of the pack taken from the server instead, until the next start: the site doesn't take the pack's any more */
const fromServer = new Set<string>();
export const takeFromServer = (r: RouteRequest) => void fromServer.add(queryOf(r));
/** the requests on their way (the page of the app's start, asked before its pages are made: preloadPage) */
const asking = new Map<string, Promise<RouteAnswer | undefined>>();
/** how long a page may take to come (then: the server doesn't answer) */
const TIMEOUT = 15000;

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
export const loadRoute = (r: RouteRequest, opts: { fresh?: boolean } = {}): Promise<RouteAnswer | undefined> => {
  const key = queryOf(r) + (opts.fresh ? '#fresh' : '');
  if (serverRequest()) return askRoute(r, opts);
  const on = asking.get(key);
  if (on) return on;
  const p = askRoute(r, opts).finally(() => asking.delete(key));
  asking.set(key, p);
  return p;
};

/** the page for a page of the router (its load): an error when the server doesn't answer and nothing is kept */
export const pageAnswer = async (r: RouteRequest): Promise<RouteAnswer> => {
  const a = await loadRoute(r);
  if (!a) throw new Error('offline');
  return a;
};

/**
 * What the app has of a page at once (it starts with it while it asks again): what it kept, marked 'updating'; a page
 * of its pack that needs nothing of the server, whole. undefined: nothing (the app waits for the server).
 */
export const keptAnswer = async (r: RouteRequest): Promise<RouteAnswer | undefined> => {
  if (!keep || r.draft) return undefined;
  const key = queryOf(r);
  const k = knownUser();
  const packed = fromServer.has(key) ? undefined : packedPage(r, k.known);
  if (packed) {
    if (!packed.ask) return askPacked(key, packed, k.user);
    const got = keptGot(key);
    return got ? { ...(await packed.finish(got, k.user, server)), stale: 'updating' } : undefined;
  }
  const kept = storage.get(STORE + key);
  if (!kept) return undefined;
  try {
    const a = JSON.parse(kept);
    return a?.route ? { ...(a as RouteAnswer), stale: 'updating' } : undefined;
  } catch {
    return undefined;
  }
};

/** asks for a page early (the first page of an app, before the app is made): its load takes this request */
export const preloadPage = (r: RouteRequest) => {
  if (serverRequest() || Platform.OS === 'web') return;
  void keptAnswer(r).then((kept) => (kept ? undefined : loadRoute(r)), () => undefined).catch(() => undefined);
};

const withTimeout = <T,>(p: Promise<T>): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), TIMEOUT);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });

const askRoute = async (r: RouteRequest, opts: { fresh?: boolean }): Promise<RouteAnswer | undefined> => {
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
  if (cmsStaticBase() !== null) {
    const e = embedded(key) || memory.get(key) || (await loadStatic(key));
    if (e) memory.set(key, e);
    return e;
  }
  // a page of the app's pack: only its data from the server
  if (keep && !r.draft) {
    const k = knownUser();
    const packed = fromServer.has(key) ? undefined : packedPage(r, k.known);
    if (packed) return askPacked(key, packed, k.user);
  }
  try {
    // public pages are cached for a few seconds (max-age=10) by the browser and the app's HTTP client: after the pages
    // were loaded again (a form, a sign-in or out) the address is another one, so an older answer (a visitor's) can't come
    const n = untrack(reloads);
    const response: any = await withTimeout(fetch(server + url + (n ? `&v=${n}` : ''), { headers: { Accept: 'application/json', ...(await sentHeaders()) }, credentials: 'include' } as any));
    const json: any = await withTimeout(response.json());
    if (json?.status !== 'ok') throw new Error(json?.code || `http_${response.status}`);
    const answer: RouteAnswer = { route: json.route, site: json.site };
    if (!r.draft) {
      memory.set(key, answer);
      if (keep && answer.route.status === 200) keepPage(key, answer);
      if (keep) setKnownUser(answer.route.user ?? null);
    }
    return answer;
  } catch {
    const kept = keep && !r.draft ? storage.get(STORE + key) : null;
    if (kept) {
      try {
        const a = JSON.parse(kept);
        if (a?.route) return { ...(a as RouteAnswer), stale: 'offline' };
      } catch {
        // broken: none
      }
    }
    return undefined;
  }
};

/** the data of a page of the pack (POST /api/cms/page-data), kept like a page; offline: what was kept */
const askPacked = async (key: string, packed: PackedPage, known: ShownUser | null): Promise<RouteAnswer | undefined> => {
  if (!packed.ask) {
    const answer = await packed.finish(null, known, server);
    memory.set(key, answer);
    return answer;
  }
  try {
    const response: any = await withTimeout(
      fetch(server + '/api/cms/page-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(await sentHeaders()) },
        credentials: 'include',
        body: JSON.stringify(packed.ask),
      } as any),
    );
    const json: any = await withTimeout(response.json());
    // the site doesn't take this page of the pack any more: not what was kept of it either (it could not be sent)
    if (json?.code === 'page_outdated') return packed.outdated(known);
    if (json?.status !== 'ok') throw new Error(json?.code || `http_${response.status}`);
    const got: PageDataGot = { data: json.data || {}, missing: !!json.missing, user: json.user ?? null, live: json.live, collections: json.collections, checks: json.checks, menus: json.menus, panels: json.panels };
    setKnownUser(got.user ?? null);
    const answer = await packed.finish(got, got.user ?? null, server);
    memory.set(key, answer);
    if (answer.route.status === 200) keepPage(key, { packed: 1, got });
    return answer;
  } catch {
    const got = keptGot(key);
    return got ? { ...(await packed.finish(got, known, server)), stale: 'offline' } : undefined;
  }
};
/** the data kept of a page of the pack */
const keptGot = (key: string): PageDataGot | undefined => {
  const kept = storage.get(STORE + key);
  if (!kept) return undefined;
  try {
    const a = JSON.parse(kept);
    return a?.packed && a.got && typeof a.got === 'object' ? (a.got as PageDataGot) : undefined;
  } catch {
    return undefined;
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
  /** done, but a mail of it didn't go out: [{ code: 'mail_failed' }] (mail-warning.ts) */
  warnings?: { code: string; message: string }[];
  [key: string]: unknown;
}

/**
 * The records of collections, by the rules of the collection (as the visitor: the account of the app):
 * list { c, filter, sort, limit, offset, fields, expand }, get { c, id }, create { c, data }, update { c, id, data },
 * delete { c, id }. Never throws: a failure is { status: 'error', code }.
 */
/** the token of the check that it is a person (window.cmsHuman of the site, see defineHumanCheck), as a header */
const humanHeader = async (action: 'register' | 'phone' | 'forgot' | 'form'): Promise<{ [k: string]: string }> => {
  const ask = (globalThis as any).cmsHuman;
  if (typeof ask !== 'function') return {};
  try {
    const token = await ask(action);
    return typeof token === 'string' && token ? { 'X-Human': token } : {};
  } catch {
    return {};
  }
};

/**
 * Runs a flow on the server (a form's, a button's): its answer (output), or the errors of fields. check: only its
 * checks (a page that asks to confirm before it saves). Never throws.
 */
/** hp: what a form's hidden field (the honeypot) has: a person leaves it empty, a bot that fills every field doesn't */
export const cmsFlow = async (flow: string, input: unknown, mode: 'check' | 'save' = 'save', hp = ''): Promise<DataAnswer> => {
  if (serverRequest()) return { status: 'error', code: 'server', message: '' };
  try {
    const response = await fetch(server + '/api/cms/flow/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(await sentHeaders()), ...(mode === 'save' ? await humanHeader('form') : {}) },
      credentials: 'include',
      body: JSON.stringify({ flow, input, mode, ...(hp ? { _hp: hp } : {}) }),
    } as any);
    const json: any = await response.json().catch(() => null);
    reached();
    return json && typeof json === 'object' ? json : { status: 'error', code: `http_${response.status}`, message: '' };
  } catch (e: any) {
    return { status: 'error', code: 'offline', message: String(e?.message || e) };
  }
};

/** check { c, id?, data }: what would be wrong with it (errors), nothing is written */
export const cmsData = async (action: 'list' | 'get' | 'create' | 'update' | 'delete' | 'check', args: { [key: string]: unknown }): Promise<DataAnswer> => {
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
        ? { headers: { Accept: 'application/json', ...(await sentHeaders()) }, credentials: 'include' }
        : { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(await sentHeaders()), ...(action === 'create' ? await humanHeader('form') : {}) }, credentials: 'include', body: JSON.stringify(args) }) as any,
    );
    const json: any = await response.json().catch(() => null);
    reached();
    return json && typeof json === 'object' ? json : { status: 'error', code: `http_${response.status}`, message: '' };
  } catch (e: any) {
    return { status: 'error', code: 'offline', message: String(e?.message || e) };
  }
};

// the outbox (forms with offline): sent with these, the pages loaded again when some went
setOutboxSender(
  (item) => (item.flow ? cmsFlow(item.flow, item.data) : cmsData('create', { c: item.c, data: item.data })),
  () => reloadPages(),
);

/**
 * The account of a visitor (members of the site): login { email, password }, register { name, email, password,
 * password2 }, password { old, password, password2 }, profile { name }, logout, forgot { email, lang } (a code by mail),
 * reset { email, code, password, password2 } (a new password, signed in), delete { password } (the account is
 * deleted, signed out), two-step { step, code } (after an answer two_step with a step). The pages are loaded again after it
 * (they show who is signed in). Never throws.
 */
export const cmsMember = async (kind: 'login' | 'register' | 'password' | 'profile' | 'logout' | 'forgot' | 'reset' | 'delete' | 'external' | 'phone-code' | 'phone' | 'two-step', input: { [k: string]: unknown } = {}): Promise<DataAnswer> => {
  if (serverRequest()) return { status: 'error', code: 'server', message: '' };
  try {
    const response = await fetch(server + `/api/cms/member/${kind}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json', Accept: 'application/json', ...(await sentHeaders()),
        ...(kind === 'register' || kind === 'forgot' ? await humanHeader(kind) : kind === 'phone-code' ? await humanHeader('phone') : {}),
      },
      credentials: 'include',
      body: JSON.stringify(input),
    } as any);
    const json: any = await response.json().catch(() => null);
    const answer: DataAnswer = json && typeof json === 'object' ? json : { status: 'error', code: `http_${response.status}`, message: '' };
    if (answer.status === 'ok') {
      if (kind === 'logout' || kind === 'delete') setMemberToken('');
      else if (typeof answer.token === 'string') setMemberToken(answer.token);
      // who it is now: the next page asks (a page of the pack too)
      const signed = kind === 'login' || kind === 'register' || kind === 'reset' || kind === 'external' || kind === 'phone' || kind === 'two-step';
      if (signed || kind === 'logout' || kind === 'profile' || kind === 'delete') setKnownUser(undefined);
      // the pages kept in the app were someone's: not shown to another
      if (signed || kind === 'logout' || kind === 'delete') forgetKept();
      // the device is theirs now (or nobody's)
      if (signed || kind === 'logout' || kind === 'delete') void cmsPushDevice();
      reloadPages();
    } else if (kind === 'logout' || answer.code === 'sign_in') {
      setMemberToken('');
      setKnownUser(undefined);
    }
    return answer;
  } catch (e: any) {
    return { status: 'error', code: 'offline', message: String(e?.message || e) };
  }
};

export type MemberProvider = 'apple' | 'google' | 'wechat' | 'weapp' | 'douyin';
/**
 * What the app gets from Apple, Google, WeChat (lupine.native.plugins): { token, nonce, name } or { code, state }; null:
 * cancelled. o.nonce: a nonce of the site for this sign-in, to give to the plugin and send back ('' with an older site)
 */
export type MemberProof = (provider: MemberProvider, o: { nonce: string }) => Promise<{ [k: string]: unknown } | null>;
let proofOf: MemberProof | null = null;
/**
 * How the app signs in with another account (the action member.with): it asks the plugin and gives what it got.
 *   setMemberProof(async (p, { nonce }) => p === 'apple' ? await AppleSignIn.signIn({ nonce }) : p === 'google' ? { token: await GoogleSignIn.signIn({ webClientId, nonce }), nonce } : null)
 * In a mini program (weapp, douyin) the code of mini.login is used without it.
 */
export const setMemberProof = (fn: MemberProof | null) => void (proofOf = fn);
const siteNonce = async (): Promise<string> => {
  try {
    const r = await fetch(server + '/api/cms/member/nonce', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(await sentHeaders()) }, credentials: 'include', body: '{}' } as any);
    const j: any = await r.json();
    return typeof j?.nonce === 'string' ? j.nonce : '';
  } catch {
    return '';
  }
};
/** signs in with another account; code 'cancelled' when the member stopped */
export const cmsMemberWith = async (provider: MemberProvider): Promise<DataAnswer> => {
  let proof: { [k: string]: unknown } | null = null;
  try {
    if ((provider === 'weapp' && Platform.OS === 'weapp') || (provider === 'douyin' && Platform.OS === 'douyin')) proof = { code: await (globalThis as any).native?.call('mini.login') };
    else if (proofOf) proof = await proofOf(provider, { nonce: await siteNonce() });
    else return { status: 'error', code: 'no_login', message: `Signing in with ${provider} is not set up in this app.` };
  } catch (e: any) {
    if (String(e?.message || e) === 'cancelled') return { status: 'error', code: 'cancelled', message: '' };
    return { status: 'error', code: 'no_login', message: String(e?.message || e) };
  }
  if (!proof) return { status: 'error', code: 'cancelled', message: '' };
  return cmsMember('external', { ...proof, provider });
};

// ---- push: the device of the app (lupine.native.plugins/push gives it). Its token goes to the site when the app sets
// it and after each sign-in or sign-out: the member signed in owns it (pushes to them come to this device), none after.
export type PushDevice = () => Promise<{ platform: 'ios' | 'android' | 'harmony'; token: string; lang?: string } | null>;
let pushDevice: PushDevice | null = null;
/**
 * How the app gets its device for push notifications:
 *   setPushDevice(() => Push.device());
 * (Push.device() asks for the permission once.) The site sends to it (the flow step push.send, notices with push).
 */
export const setPushDevice = (fn: PushDevice | null) => {
  pushDevice = fn;
  void cmsPushDevice();
};
/** the device to the site again (a new token: Push.onToken) */
export const cmsPushDevice = async (): Promise<boolean> => {
  if (!pushDevice || serverRequest() || Platform.OS === 'web') return false;
  try {
    const d = await pushDevice();
    if (!d?.token) return false;
    const lang = d.lang || (globalThis as any).__lupine?.language || '';
    return (await cmsCall('/api/cms/push/device', { platform: d.platform, token: d.token, lang: String(lang).slice(0, 10) })).status === 'ok';
  } catch {
    return false;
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
/** a page (a RouteAnswer), or the data of a page of the pack ({ packed: 1, got }) */
const keepPage = (key: string, answer: RouteAnswer | { packed: 1; got: PageDataGot }) => {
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

/** a call of the API of the CMS (GET without a body, POST with one), as the visitor. Never throws. */
/** a text of the server (a CSV) with the session of the member; an error: its answer */
export const cmsText = async (path: string): Promise<{ text?: string; error?: DataAnswer }> => {
  if (serverRequest()) return { error: { status: 'error', code: 'server', message: '' } };
  try {
    const response = await fetch(server + path, { headers: { Accept: 'text/csv, application/json', ...(await sentHeaders()) }, credentials: 'include' } as any);
    if (response.ok) return { text: await response.text() };
    const json: any = await response.json().catch(() => null);
    return { error: json && typeof json === 'object' ? json : { status: 'error', code: `http_${response.status}`, message: '' } };
  } catch (e: any) {
    return { error: { status: 'error', code: 'offline', message: String(e?.message || e) } };
  }
};

export const cmsCall = async (path: string, body?: unknown): Promise<DataAnswer> => {
  if (serverRequest()) return { status: 'error', code: 'server', message: '' };
  try {
    const response = await fetch(
      server + path,
      (body === undefined
        ? { headers: { Accept: 'application/json', ...(await sentHeaders()) }, credentials: 'include' }
        : { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(await sentHeaders()) }, credentials: 'include', body: JSON.stringify(body) }) as any,
    );
    const json: any = await response.json().catch(() => null);
    return json && typeof json === 'object' ? json : { status: 'error', code: `http_${response.status}`, message: '' };
  } catch (e: any) {
    return { status: 'error', code: 'offline', message: String(e?.message || e) };
  }
};

// ---- live: what the pages and blocks follow (a collection, comment:<collection>, $notice), one request for all of
// them at a time (/api/cms/live answers when a number grows, or after 25 seconds)
const watchers = new Map<string, Set<(name: string) => void>>();
let round = 0;
/** who asks (this page or app): the server ends its waiting request when it asks again */
const LIVE_CLIENT = Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
/** a new request for the names now: once for the names added or removed at the same moment (a page with several) */
let restartTimer: ReturnType<typeof setTimeout> | undefined;
const restart = () => {
  clearTimeout(restartTimer);
  restartTimer = setTimeout(() => {
    round++;
    if (watchers.size) void liveLoop(round);
  }, 30);
};
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
/** the numbers of changes each name is known at (a page's from the data it shows) */
const since: { [name: string]: number } = {};
const liveLoop = async (me: number) => {
  while (me === round && watchers.size) {
    const names = [...watchers.keys()];
    const known = Object.fromEntries(names.filter((n) => since[n] !== undefined).map((n) => [n, since[n]]));
    const a = await cmsCall(`/api/cms/live?names=${encodeURIComponent(names.join(','))}&since=${encodeURIComponent(JSON.stringify(known))}&client=${LIVE_CLIENT}`);
    if (me !== round) return;
    if (a.status !== 'ok' || !a.changes || typeof a.changes !== 'object') {
      // (nothing here may be followed, by this visitor: seldom asked again, a sign-in loads the page anew)
      await pause(a.code === 'nothing_to_follow' ? 60000 : 5000);
      continue;
    }
    const now = a.changes as { [name: string]: number };
    for (const n of Object.keys(now)) {
      if (since[n] !== undefined && now[n] !== since[n]) for (const fn of [...(watchers.get(n) || [])]) fn(n);
      since[n] = now[n];
    }
  }
};
/**
 * calls changed when the data of name changes on the server (another visitor, a flow); returns: stop. at: the number of
 * changes the data shown is of (a page's live: a change since then is told at once), else from the next one.
 */
export const watchLive = (name: string, changed: (name: string) => void, at?: number): (() => void) => {
  if (serverRequest()) return () => undefined;
  const fresh = !watchers.has(name);
  if (typeof at === 'number') since[name] = fresh || since[name] === undefined ? at : Math.min(since[name], at);
  else if (fresh) delete since[name];
  if (fresh) watchers.set(name, new Set());
  watchers.get(name)!.add(changed);
  // a new name: a new request (the one that waits ends: the server is told by the client id)
  if (fresh) restart();
  return () => {
    const set = watchers.get(name);
    if (!set) return;
    set.delete(changed);
    if (!set.size) {
      watchers.delete(name);
      restart();
    }
  };
};
