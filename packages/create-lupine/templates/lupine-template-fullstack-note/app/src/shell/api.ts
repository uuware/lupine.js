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
// scripts never see it. A native app has no cookie jar: it keeps the token of the answer in the secrets of the device
// (Keychain, Keystore …: keptSecret) and sends it as the cookie of each request itself.
//
// The answers: { status: 'ok' | 'error', code, message }. The app shows its own text for the code (messageOf), in the
// language of the user; the message of the API is English.

export interface User {
  id: number;
  username: string;
}
export interface Note {
  id: number;
  text: string;
  created_at: string;
  updated_at: string;
}
/** what the API answers; code 'offline': the server wasn't reached, 'bad_answer': not an answer of the API */
export interface Answer {
  status: 'ok' | 'error';
  code: string;
  message?: string;
  [key: string]: any;
}

const native = Platform.OS !== 'web';
const port = webEnv('API_PORT', 11080);
const local = `http://${Platform.OS === 'android' ? '10.0.2.2' : 'lupine-template-fullstack-note.app.localhost'}:${port}`;
let base = native ? (webEnv('API_BASE_URL', '') || local).replace(/\/+$/, '') : '';

/** 'http://host:port'; '' in the browser (the server of the page) */
export const serverAddress = () => base;
/** another server, such as one that isn't there (the tests) */
export const setServerAddress = (address: string) => {
  base = address.replace(/\/+$/, '');
};

// the copy for GitHub Pages (web/src/lupine-template-fullstack-note): the app without a server, every call answers
// no_server and the app says why
let noServer = false;
/** no server: sign-in and notes say that this is a demo */
export const setNoServer = () => {
  noServer = true;
};

/** The text of an answer for the user, by its code. A code the app doesn't know: the message of the API. */
export const messageOf = (a: Answer): string => {
  switch (a.code) {
    case 'offline': return t('api.offline', 'The server cannot be reached');
    case 'no_server': return t('api.no_server', 'This is only a static page, without a back-end server: sign-in and notes work in a project made from this template');
    case 'bad_answer': return t('api.bad_answer', 'Unexpected answer of the server ({status})', { status: a.httpStatus ?? '?' });
    case 'bad_request': return t('api.bad_request', 'The server did not understand the request');
    case 'bad_username': return t('api.bad_username', 'User name: 3 to 50 characters (letters, digits, _ . @ -)');
    case 'bad_password': return t('api.bad_password', 'Password: 6 to 256 characters');
    case 'username_taken': return t('api.username_taken', 'This user name is taken');
    case 'login_failed': return t('api.login_failed', 'Wrong user name or password');
    case 'too_many_attempts': return t('api.too_many_attempts', 'Too many failed sign-ins. Try again in {minutes} minutes', { minutes: a.minutes ?? 15 });
    case 'not_signed_in': return t('api.not_signed_in', 'Please sign in again');
    case 'bad_note': return t('api.bad_note', 'A note has 1 to 2000 characters');
    case 'too_many_notes': return t('api.too_many_notes', 'At most {max} notes: delete some first', { max: a.max ?? 500 });
    case 'note_not_found': return t('api.note_not_found', 'This note is gone');
    case 'no_crypto_key': return t('api.no_crypto_key', 'The server has no CRYPTO_KEY in its .env');
    case 'forbidden_origin': return t('api.forbidden_origin', 'The server refused a request from this page');
    case 'server_error': return t('api.server_error', 'Something went wrong on the server');
    default: return a.message || t('api.failed', 'Something went wrong');
  }
};

// a native app only: the token of the session, and the user, so that the app knows it at once and offline
const session = keptSecret('session');
const USER = 'user';
const cached = (): User | null => {
  if (!native) return null;
  try {
    const u = JSON.parse(storage.get(USER) || 'null');
    return u && typeof u.username === 'string' ? u : null;
  } catch {
    return null;
  }
};
// On the web this stays null while the server renders a page (the modules are shared by all requests): the browser asks
// who is signed in (api.refresh in onMount of the app).
const [user, setUser] = createSignal<User | null>(cached());
const keep = (u: User | null | undefined) => {
  const value = u ? { id: Number(u.id), username: String(u.username) } : null;
  setUser(value);
  if (native) storage.set(USER, value ? JSON.stringify(value) : null);
};
const forget = () => {
  keep(null);
  if (native) void session.set(null);
};

const call = async (path: string, body?: object): Promise<Answer> => {
  if (noServer) return { status: 'error', code: 'no_server' };
  const headers: { [name: string]: string } = { Accept: 'application/json' };
  if (body) headers['Content-Type'] = 'application/json';
  if (native) {
    // what a browser sends by itself
    const token = await session.get();
    headers.Cookie = `lang=${encodeURIComponent(lang())}` + (token ? `; _token=${encodeURIComponent(token)}` : '');
  }
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 20000);
  let answer: Answer;
  try {
    const response = await fetch(base + path, { method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined, signal: abort.signal });
    const text = await response.text();
    try {
      const json = JSON.parse(text);
      answer = json && typeof json === 'object' && typeof json.status === 'string' ? { code: json.status === 'ok' ? 'ok' : 'failed', ...json } : { status: 'error', code: 'bad_answer', httpStatus: response.status };
    } catch {
      answer = { status: 'error', code: 'bad_answer', httpStatus: response.status };
    }
  } catch {
    answer = { status: 'error', code: 'offline' };
  } finally {
    clearTimeout(timer);
  }
  // the session is over (a new password, too old): signed out here as well
  if (answer.code === 'not_signed_in' && user()) forget();
  return answer;
};

/** after a sign-in or a new account: an app keeps the token */
const signedIn = async (answer: Answer) => {
  if (answer.status !== 'ok') return answer;
  if (native) await session.set(String(answer.token || ''));
  keep(answer.user);
  return answer;
};

export const api = {
  user,
  /** who is signed in: the browser by its cookie, an app by its token. Offline an app keeps the user it knows. */
  refresh: async () => {
    if (native && !session.has()) return forget();
    const answer = await call('/api/me');
    if (answer.status === 'ok') keep(answer.user);
    else if (answer.code === 'not_signed_in') forget();
  },
  login: async (username: string, password: string) => signedIn(await call('/api/login', { username, password })),
  /** (tests) the token that the app keeps */
  token: () => session.get(),
  /** a new account, signed in at once */
  register: async (username: string, password: string) => signedIn(await call('/api/register', { username, password })),
  logout: async () => {
    // the request has the token already: signed out here at once, also offline
    const told = call('/api/logout', {});
    forget();
    await told;
  },
  /** sign out on this device only */
  forget,

  /** the newest notes (before: the id of the last one shown, for the next page); more: there are older ones */
  notes: (before?: number) => call(`/api/notes${before ? `?before=${before}` : ''}`) as Promise<Answer & { notes?: Note[]; more?: boolean }>,
  addNote: (text: string) => call('/api/notes/add', { text }) as Promise<Answer & { note?: Note }>,
  updateNote: (id: number, text: string) => call('/api/notes/update', { id, text }) as Promise<Answer & { note?: Note }>,
  deleteNote: (id: number) => call('/api/notes/delete', { id }),
};
