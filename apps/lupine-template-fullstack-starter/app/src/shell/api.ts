import { createSignal, keptSecret, Platform, storage, webEnv } from 'lupine.native.core';
import { lang, t } from 'lupine.native.components';

// The API of this template (api/src/service/api.ts, routes under /api), with fetch on every platform.
//
// The server: in the browser the page comes from it, so it is the same address (''), whatever the env file says. A
// native app needs its address: WEB.API_BASE_URL of the env file (lupine-native --env; .env.mobile for the apps of the
// stores; the key is public, it goes into the bundle), otherwise `npm run dev` on this computer (from the Android
// emulator 10.0.2.2).
//
// The session: the API answers a sign-in with the cookie _token (httpOnly). The browser keeps it and sends it, and
// scripts never see it. A native app has no cookie jar: it keeps the token of the answer (`result`) in the secrets of
// the device (Keychain, Keystore …: keptSecret) and sends it as the cookie of each request itself, with the language of the messages of the API.

export interface User {
  id: number;
  email: string;
  username: string;
  nickname: string;
  usertype: string;
  /** false: signed in with a code only, no password yet */
  hasPassword?: boolean;
}
/** what the API answers: status 'ok' or 'error', a message; offline: the server wasn't reached */
export interface Answer {
  status: string;
  message?: string;
  offline?: boolean;
  [key: string]: any;
}

const native = Platform.OS !== 'web';
const port = webEnv('API_PORT', 11080);
const local = `http://${Platform.OS === 'android' ? '10.0.2.2' : 'lupine-template-fullstack-starter.app.localhost'}:${port}`;
let base = native ? (webEnv('API_BASE_URL', '') || local).replace(/\/+$/, '') : '';

/** 'http://host:port'; '' in the browser (the server of the page) */
export const serverAddress = () => base;
/** another server, such as one that isn't there (the tests) */
export const setServerAddress = (address: string) => {
  base = address.replace(/\/+$/, '');
};

// the copy for GitHub Pages (web/src/lupine-template-fullstack-starter): the app without a server, every call answers
// that (the app shows the message)
let noServer = false;
/** no server: what needs the API says that this is a static page */
export const setNoServer = () => {
  noServer = true;
};
export const noServerText = () => t('api.noServer', 'This is only a static page, without a back-end server: accounts and favourites work in a project made from this template');

// a native app only: the token of the session, and the user, so that the app knows it at once and offline
const session = keptSecret('session');
const USER = 'user';
const cached = (): User | null => {
  if (!native) return null;
  try {
    return JSON.parse(storage.get(USER) || 'null');
  } catch {
    return null;
  }
};
// On the web this stays null while the server renders a page (the modules are shared by all requests): the browser asks
// who is signed in (api.refresh in onMount of the app).
const [user, setUser] = createSignal<User | null>(cached());
const keep = (u: User | null) => {
  setUser(u);
  if (native) storage.set(USER, u ? JSON.stringify(u) : null);
};
const forget = () => {
  keep(null);
  if (native) void session.set(null);
};

const call = async (path: string, body?: object): Promise<Answer> => {
  if (noServer) return { status: 'error', message: noServerText() };
  const headers: { [name: string]: string } = { Accept: 'application/json' };
  if (body) headers['Content-Type'] = 'application/json';
  if (native) {
    // what a browser sends by itself
    const token = await session.get();
    headers.Cookie = `lang=${encodeURIComponent(lang())}` + (token ? `; _token=${encodeURIComponent(token)}` : '');
  }
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 20000);
  try {
    const response = await fetch(base + path, { method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined, signal: abort.signal });
    const text = await response.text();
    try {
      const json = JSON.parse(text);
      if (json && typeof json === 'object' && typeof json.status === 'string') return json;
    } catch {
      // not JSON: below
    }
    return { status: 'error', message: t('api.badAnswer', 'Unexpected answer of the server ({status})', { status: response.status }) };
  } catch {
    return { status: 'error', offline: true, message: t('api.offline', 'The server cannot be reached') };
  } finally {
    clearTimeout(timer);
  }
};

/** after a sign-in: an app keeps the token; then who it is */
const signedIn = async (answer: Answer) => {
  if (answer.status !== 'ok') return answer;
  if (native) await session.set(String(answer.result || ''));
  const info = await call('/api/user-info');
  const u = answer.user || {};
  keep(info.status === 'ok' ? info.results : { id: 0, email: '', username: String(u.u || ''), nickname: String(u.nickname || u.u || ''), usertype: String(u.t || 'user') });
  return answer;
};

export const api = {
  user,
  /** who is signed in: the browser by its cookie, an app by its token. Offline an app keeps the user it knows. */
  refresh: async () => {
    if (native && !session.has()) return forget();
    const answer = await call('/api/user-info');
    if (answer.status === 'ok') keep(answer.results);
    else if (!answer.offline) forget();
  },
  login: async (u: string, p: string) => signedIn(await call('/api/login', { u, p })),
  /** with the code of the e-mail; it also activates a new account, whose password stays when it is sent too (p) */
  loginWithCode: async (u: string, c: string, p = '') => signedIn(await call('/api/login', { u, c, ...(p ? { p } : {}) })),
  /** a code by e-mail, for loginWithCode and resetPassword (one a minute) */
  sendCode: (u: string) => call('/api/reset-code', { u }),
  register: (p: { u: string; p: string; preferredName: string; sex: string }) => call('/api/register', p),
  resetPassword: (u: string, p: string, a: string) => call('/api/reset-pw', { u, p, a }),
  /** password: '' keeps it; a new one needs the old one, and ends the session (the token holds a hash of it). */
  updateProfile: (nickname: string, password: string, old = '') => call('/api/user-profile', { nickname, password, ...(password ? { old } : {}) }),
  /** (tests) the token that the app keeps */
  token: () => session.get(),
  contact: (p: { name: string; email: string; subject: string; message: string }) => call('/api/add-contact', p),
  logout: async () => {
    await call('/api/logout', {});
    forget();
  },
  /** sign out on this device only */
  forget,
};
