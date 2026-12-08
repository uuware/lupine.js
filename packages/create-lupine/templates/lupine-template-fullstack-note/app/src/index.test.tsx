/// <reference path="../../../../node_modules/lupine.native.core/src/native-globals.d.ts" />
// Walks through the app inside a native shell built with --test: presses the real views, types into the real fields.
// There is no server: first the API is an address where nobody answers (the app shows that, it doesn't break), then
// fetch is a small fake of the API (api/src/service): accounts, the session, notes, errors of the server.
import { Platform, storage, windowInfo } from 'lupine.native.core';
import { isWide, setLang, setThemePref } from 'lupine.native.components';
import { runApp } from 'lupine.native.core/native';
import { App } from './app';
import { api, setServerAddress } from './shell/api';

const native = globalThis.__lupine;
const act = (id: string, action: string, arg?: unknown) => native.test!(id, action, arg);
const text = (id: string) => act(id, 'text');
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const exists = (id: string) => act(id, 'x') !== '<missing>';

let passed = 0;
let failed = 0;
const check = (name: string, actual: unknown, expected: unknown) => {
  const ok = actual === expected;
  if (ok) passed++;
  else failed++;
  console.log(`TEST ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` -> ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`}`);
};
/** The script that runs the test takes a picture; desktops do it themselves. */
const shot = async (name: string) => {
  await sleep(250);
  if (Platform.OS === 'macos' || Platform.OS === 'windows') act('', 'screenshot', `shot-${name}.png`);
  console.log(`SHOT ${name}`);
  await sleep(Platform.OS === 'macos' || Platform.OS === 'windows' ? 50 : 2500);
};
const press = async (id: string, wait = 600) => {
  check(`press ${id}`, exists(id) && act(id, 'click'), true);
  await sleep(wait);
};
const type = async (id: string, value: string) => {
  act(id, 'focus');
  await sleep(200);
  act(id, 'type', value);
  await sleep(200);
};
const toast = () => (exists('toast-text') ? text('toast-text') : '');
/** the toast, when it comes (on Windows an address where nobody answers takes about 2 s to fail) */
const toastSoon = async (ms = 6000) => {
  for (let t = 0; t < ms && !toast(); t += 100) await sleep(100);
  return toast();
};
const at = (id: string) => Math.round(act(id, 'screenX'));
/** waits until cond is true, at most ms; true when it is */
const until = async (cond: () => boolean, ms = 3000) => {
  for (let t = 0; t < ms && !cond(); t += 100) await sleep(100);
  return cond();
};
/** page 2 of the pager is in view (its left edge where the card begins, not one page further right) */
const onPage2 = () => act('pager-page-1', 'screenX') < 60;

// ---- the fake API: what the app sends, and the answers of api/src/service (user-api.ts, notes-api.ts)
const realFetch = globalThis.fetch;
type Sent = { method: string; path: string; query: string; cookie: string; type: string; body: any };
const sent: Sent[] = [];
const last = () => sent[sent.length - 1] || ({} as Sent);
/** ok; 500: a page of an error instead of JSON; offline: nobody answers; expired: the session is over; nokey: no CRYPTO_KEY */
let mode: 'ok' | '500' | 'offline' | 'expired' | 'nokey' = 'ok';
const accounts = new Map<string, { id: number; password: string }>();
const notes: { id: number; owner: string; text: string; created_at: string; updated_at: string }[] = [];
const PAGE = 3; // the API: 100
let ids = 0;
const fakeFetch = async (url: string, init: { method?: string; headers?: { [name: string]: string }; body?: string } = {}) => {
  const [path, query = ''] = url.replace(/^\w+:\/\/[^/]+/, '').split('?');
  const cookie = init.headers?.Cookie || '';
  const body = init.body ? JSON.parse(init.body) : undefined;
  sent.push({ method: init.method || 'GET', path, query, cookie, type: init.headers?.['Content-Type'] || '', body });
  if (mode === 'offline') throw new TypeError('Network request failed');
  const reply = (status: number, value: object | string) => {
    const t = typeof value === 'string' ? value : JSON.stringify(value);
    return { ok: status < 300, status, statusText: '', url, headers: new Headers(), text: async () => t, json: async () => JSON.parse(t), arrayBuffer: async () => new ArrayBuffer(0) };
  };
  if (mode === '500') return reply(500, '<html><body>Internal Server Error</body></html>');
  if (mode === 'nokey') return reply(500, { status: 'error', code: 'no_crypto_key', message: 'server: no_crypto_key' });
  const answer = (code: string, data: object = {}) => reply(200, { status: 'ok', code, message: `server: ${code}`, ...data });
  const error = (status: number, code: string, data: object = {}) => reply(status, { status: 'error', code, message: `server: ${code}`, ...data });
  const token = decodeURIComponent((/(?:^|; )_token=([^;]*)/.exec(cookie) || [])[1] || '');
  const owner = mode === 'expired' ? '' : (/^tok\+(\w+)\/=$/.exec(token) || [])[1] || '';
  const session = (name: string) => ({ user: { id: accounts.get(name)!.id, username: name }, token: `tok+${name}/=` }); // base64, as CryptoUtils.encrypt
  const name = String(body?.username || '').trim().toLowerCase();
  if (path === '/api/register') {
    if (!/^[a-z0-9_.@-]{3,50}$/.test(name)) return error(400, 'bad_username');
    if (accounts.has(name)) return error(409, 'username_taken');
    accounts.set(name, { id: ++ids, password: body.password });
    return answer('registered', session(name));
  }
  if (path === '/api/login') return accounts.get(name)?.password === body.password ? answer('signed_in', session(name)) : error(401, 'login_failed');
  if (path === '/api/logout') return answer('signed_out');
  if (!owner) return error(401, 'not_signed_in');
  if (path === '/api/me') return answer('ok', { user: session(owner).user });
  const mine = notes.filter((n) => n.owner === owner).sort((a, b) => b.id - a.id);
  const plain = ({ owner: _, ...n }: (typeof notes)[0]) => n;
  if (path === '/api/notes') {
    const before = Number(new URLSearchParams(query).get('before') || 0);
    const list = mine.filter((n) => !before || n.id < before);
    return answer('ok', { notes: list.slice(0, PAGE).map(plain), more: list.length > PAGE });
  }
  if (path === '/api/notes/add') {
    const value = String(body.text || '').trim();
    if (!value) return error(400, 'bad_note');
    const n = { id: ++ids, owner, text: value, created_at: '2026-12-04T09:30:00.000Z', updated_at: '2026-12-04T09:30:00.000Z' };
    notes.push(n);
    return answer('note_added', { note: plain(n) });
  }
  const i = notes.findIndex((n) => n.id === body.id && n.owner === owner);
  if (path === '/api/notes/update') return i < 0 ? error(404, 'note_not_found') : ((notes[i].text = body.text), answer('note_updated', { note: plain(notes[i]) }));
  if (path === '/api/notes/delete') return i < 0 ? error(404, 'note_not_found') : (notes.splice(i, 1), answer('note_deleted', { id: body.id }));
  return error(404, 'not_found');
};
const useFake = (on: boolean) => ((globalThis as any).fetch = on ? fakeFetch : realFetch);

// a known start: signed out, and nobody answers at port 9
setThemePref('light');
setLang('en');
api.forget();
setServerAddress('http://127.0.0.1:9');

const started = Date.now();
runApp(App);
console.log(`TEST mounted in ${Date.now() - started} ms, window ${JSON.stringify(windowInfo())}`);

const main = async () => {
  for (let i = 0; i < 100 && !(act('page-home', 'width') > 0); i++) await sleep(100);
  await sleep(500);
  const left = isWide() ? 240 : 0;
  check('home', text('app-name'), 'Lupine Notes');
  check('home fills the window', Math.round(act('page-home', 'width')), Math.round(windowInfo().width - left));
  await shot('1-home');

  // settings: push, sheet, theme, language, slider, switch, the server
  await press('shortcut-settings', 800);
  check('the page slid in', at('page-settings'), left);
  check('theme row', text('settings-theme-value'), 'Light');
  check('the server of the app', text('settings-server-value'), 'http://127.0.0.1:9');
  await press('settings-theme');
  await shot('2-sheet');
  await press('option-dark');
  check('sheet closed', exists('sheet'), false);
  check('theme changed', text('settings-theme-value'), 'Dark');
  await shot('3-dark');
  check('switch', act('settings-push', 'value'), true);
  act('settings-push', 'toggle');
  await sleep(100);
  check('switch toggled', act('settings-push', 'value'), false);
  check('slider', Math.abs(act('size-slider', 'value') - 1) < 0.05, true);
  await press('settings-language');
  await press('option-zh-CN');
  check('language', text('settings-language-value'), '简体中文');
  check('Chinese: the server row', text('settings-server-value'), 'http://127.0.0.1:9');
  await shot('4-chinese');
  await press('settings-language');
  await press('option-en');
  await press('settings-theme');
  await press('option-light');
  await press('settings-clear');
  await shot('5-dialog');
  await press('dialog-ok');
  check('toast', toast(), 'Cache cleared');
  await press('header-back', 800);
  check('page removed', exists('page-settings'), false);

  // slide panel, pager
  await press('shortcut-layers');
  await shot('6-panel');
  await press('panel-close');
  check('panel removed', exists('home-panel'), false);
  // the dot scrolls smoothly; on a slow phone that may take longer than the wait of press, so wait until it is there
  await press('pager-dot-1', 0);
  check('the dot turns the pager to page 2', await until(onPage2), true);
  await shot('7-pager');

  // tabs
  const tab = (name: string) => press(`tab-${name}`);
  await tab('components');
  await press('native-button', 100);
  check('native button', text('native-taps'), '1 taps');
  await shot('8-components');
  await tab('inbox');
  check('unread', text('unread'), '3 unread');
  await shot('9-inbox');
  await press('mark-read');
  check('all read', exists('unread'), false);
  await tab('discover');
  await press('create-button');
  await press('option-task');
  check('created', toast(), 'Created: New task');

  // signed out: the notes invite to sign in
  await tab('me');
  check('guest', text('me-name'), 'Guest');
  await shot('10-me');
  await press('me-notes', 800);
  check('notes: sign in first', exists('notes-signed-out') && exists('notes-signin'), true);
  check('notes: no field', exists('note-input'), false);
  await shot('11-notes-signed-out');
  await press('notes-signin', 800);
  check('notes: to the sign-in', exists('page-login'), true);
  await press('header-back', 800);
  await press('header-back', 800);

  // the sign-in page: the checks of the form (a new page for each round: each field is typed into once)
  await press('me-signin', 800);
  check('the server on the page', text('login-server'), 'Server: http://127.0.0.1:9');
  await press('login-submit', 300);
  check('user name required', text('login-username-error'), 'Required');
  check('password required', text('login-password-error'), 'Required');
  await press('login-switch', 300);
  check('register: a second password', exists('login-password2'), true);
  await type('login-username', 'ab');
  check('register: the rule of user names', text('login-username-error'), '3 to 50 characters: letters, digits, _ . @ -');
  await type('login-password', '12345');
  check('register: password length', text('login-password-error'), 'At least 6 characters');
  await type('login-password2', '1');
  check('register: passwords differ', text('login-password2-error'), 'The two passwords differ');
  await shot('12-register-checks');
  await press('login-switch', 300);
  check('sign in again: no second password', exists('login-password2'), false);
  check('sign in: no rule for the name', exists('login-username-error'), false);
  await press('header-back', 800);

  // no server: a message, nothing breaks
  await press('me-signin', 800);
  await type('login-username', 'ada');
  await type('login-password', 'secret1');
  await press('login-submit', 300);
  check('no server: a message', await toastSoon(), 'The server cannot be reached');
  check('still on the page', exists('page-login'), true);
  check('not signed in', api.user(), null);
  await shot('13-login-offline');
  await press('header-back', 800);

  // a server (the fake)
  useFake(true);
  await press('me-signin', 800);
  await type('login-username', 'Ada');
  await type('login-password', 'wrong!!');
  await press('login-submit', 800);
  check('the text of the app for the code', toast(), 'Wrong user name or password');
  check('a POST with JSON', `${last().method} ${last().path} ${last().type}`, 'POST /api/login application/json');
  check('the user name and the password', JSON.stringify(last().body), JSON.stringify({ username: 'Ada', password: 'wrong!!' }));
  check('the language goes along, no token yet', last().cookie, 'lang=en');
  setLang('zh-CN');
  await sleep(300);
  await press('login-submit', 800);
  check('the text of the code in Chinese', toast(), '用户名或密码错误');
  check('the language of the request', last().cookie, 'lang=zh-CN');
  await shot('14-login-chinese');
  setLang('en');
  await sleep(300);
  mode = 'nokey';
  await press('login-submit', 800);
  check('no CRYPTO_KEY on the server: said so', toast(), 'The server has no CRYPTO_KEY in its .env');
  mode = 'ok';
  await press('header-back', 800);

  // a new account: signed in at once
  await press('me-signin', 800);
  await press('login-switch', 300);
  await type('login-username', 'Ada');
  await type('login-password', 'secret1');
  await type('login-password2', 'secret1');
  await shot('15-register');
  await press('login-submit', 1200);
  check('registered', last().path, '/api/register');
  check('welcome', toast(), 'Welcome, ada: your account is ready');
  check('signed in', text('me-name'), 'ada');
  check('the token is kept', storage.get('session'), 'tok+ada/=');
  await shot('16-signed-in');

  // the notes on the server
  await press('me-notes', 800);
  check('notes: loaded with the token', `${last().method} ${last().path} ${last().cookie}`, `GET /api/notes lang=en; _token=${encodeURIComponent('tok+ada/=')}`);
  check('notes: none yet, no error', exists('notes-error') || exists('notes-more'), false);
  await type('note-input', 'first note 你好 😀');
  await press('note-add', 500);
  check('add: sent', JSON.stringify(last().body), JSON.stringify({ text: 'first note 你好 😀' }));
  check('add: shown', text('note-2'), 'first note 你好 😀');
  check('add: the field is cleared', text('note-input'), '');
  for (const value of ['second', 'third', 'fourth']) {
    await type('note-input', value);
    await press('note-add', 400);
  }
  check('four notes', ['note-2', 'note-3', 'note-4', 'note-5'].every(exists), true);
  await shot('17-notes');
  await press('notes-refresh', 800);
  check('refresh: a page of three', exists('note-5') && exists('note-3') && !exists('note-2'), true);
  check('refresh: older ones', exists('notes-more'), true);
  await press('notes-more', 800);
  check('older notes: before the last one', `${last().path}?${last().query}`, '/api/notes?before=3');
  check('older notes: all four', exists('note-2') && !exists('notes-more'), true);
  check('update (the client)', (await api.updateNote(3, 'second, changed')).code, 'note_updated');

  // the server answers with an error page, then not at all: the notes stay, a message and a button
  mode = '500';
  await press('notes-refresh', 800);
  check('server error: a message', text('notes-error'), 'Unexpected answer of the server (500)');
  check('server error: the notes stay', exists('note-5'), true);
  await shot('18-server-error');
  mode = 'offline';
  await press('notes-retry', 800);
  check('offline: a message', text('notes-error'), 'The server cannot be reached');
  await type('note-input', 'written offline');
  await press('note-add', 800);
  check('offline: add fails with a message', toast(), 'The server cannot be reached');
  check('offline: the text stays', text('note-input'), 'written offline');
  check('offline: still signed in', api.user()?.username, 'ada');
  await shot('19-offline');
  mode = 'ok';
  await press('notes-retry', 800);
  check('online again: no message', exists('notes-error'), false);
  check('online again: the change of the update', text('note-3'), 'second, changed');
  await press('note-add', 600);
  check('online again: added', text('note-6'), 'written offline');
  await press('note-delete-4', 600);
  check('delete: sent', `${last().path} ${JSON.stringify(last().body)}`, '/api/notes/delete {"id":4}');
  check('delete: a message', toast(), 'Note deleted');
  check('delete: gone', exists('note-4'), false);

  // the session is over (a new password ...): signed out, and asked to sign in again
  mode = 'expired';
  await press('notes-refresh', 800);
  check('session over: signed out', api.user(), null);
  check('session over: a message', toast(), 'Please sign in again');
  check('session over: the token is gone', storage.get('session'), null);
  check('session over: sign in again', exists('notes-signed-out'), true);
  check('session over: no notes of before', exists('note-5'), false);
  await shot('20-session-over');
  mode = 'ok';
  await press('notes-signin', 800);
  await type('login-username', 'ada');
  await type('login-password', 'secret1');
  await press('login-submit', 1200);
  check('signed in again: back on the notes', exists('page-notes') && !exists('page-login'), true);
  check('signed in again: the notes', exists('note-6') && exists('note-5') && !exists('note-4'), true);
  await press('header-back', 800);

  // sign out
  check('me', text('me-name'), 'ada');
  await press('me-signout', 800);
  check('signed out', text('me-name'), 'Guest');
  check('told the API', last().path, '/api/logout');
  check('the token is gone', storage.get('session'), null);
  // the name is taken
  await press('me-signin', 800);
  await press('login-switch', 300);
  await type('login-username', 'ADA');
  await type('login-password', 'another1');
  await type('login-password2', 'another1');
  await press('login-submit', 800);
  check('register: the name is taken', toast(), 'This user name is taken');
  check('register: not signed in', api.user(), null);
  await press('header-back', 800);
  useFake(false);

  // a note from the Create tab: the page of the notes
  await tab('discover');
  await press('create-button');
  await press('option-note', 800);
  check('create a note: the notes', exists('page-notes'), true);
  await press('header-back', 800);
  await tab('home');
  await press('recent-12', 800);
  check('route parameter', text('item-title'), 'Team photos');
  await press('header-back', 800);
  if (!isWide()) {
    await press('menu-button');
    await shot('21-menu');
    await press('menu-theme');
    await press('side-menu-mask');
    check('menu closed', exists('side-menu'), false);
    check('the pager is still on page 2', onPage2(), true);
    await shot('22-home-dark');
  }
  console.log(`TEST RESULT ${failed ? 'FAILED' : 'PASSED'} ${passed} ok, ${failed} failed`);
};

main().catch((e) => console.log(`TEST RESULT FAILED ${e && e.stack}`));
