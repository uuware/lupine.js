/// <reference path="../../../../node_modules/lupine.native.core/src/native-globals.d.ts" />
// Walks through the app inside a native shell built with --test: presses the real views, types into the real fields.
// There is no server: first the API is an address where nobody answers (the app shows that, it doesn't break), then
// fetch is a small fake of the API, to sign in and out.
import { Platform, storage, windowInfo } from 'lupine.native.core';
import { isWide, setLang, setThemePref } from 'lupine.native.components';
import { runApp } from 'lupine.native.core/native';
import { App } from './app';
import { api, setServerAddress } from './shell/api';
import { favorites } from './shell/stories';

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

// The fake API: what the app sends, and the answers of api/src/service/user-api.ts
const realFetch = globalThis.fetch;
const TOKEN = 'token+1/='; // as CryptoUtils.encrypt makes them: base64
const sent: { path: string; cookie: string; body: any }[] = [];
const fakeFetch = async (url: string, init: { headers?: { [name: string]: string }; body?: string } = {}) => {
  const path = url.replace(/^\w+:\/\/[^/]+/, '');
  const cookie: string = init.headers?.Cookie || '';
  const body = init.body ? JSON.parse(init.body) : undefined;
  sent.push({ path, cookie, body });
  const json = (value: object) => ({ ok: true, status: 200, statusText: '', url, headers: new Headers(), text: async () => JSON.stringify(value), json: async () => value, arrayBuffer: async () => new ArrayBuffer(0) });
  const session = cookie.includes(`_token=${encodeURIComponent(TOKEN)}`);
  if (path === '/api/login') return json(body.p === 'secret1' ? { status: 'ok', message: 'Login success', result: TOKEN, user: { nickname: 'ada', u: 'ada', t: 'user' } } : { status: 'error', message: 'Wrong user name or password' });
  if (path === '/api/user-info') return json(session ? { status: 'ok', results: { id: 7, email: 'ada@example.com', username: 'ada@example.com', nickname: 'Ada', usertype: 'user' } } : { status: 'error', message: 'Not logged in' });
  if (path === '/api/user-profile') return json(session ? { status: 'ok', message: 'Profile updated' } : { status: 'error', message: 'Permission denied.' });
  if (path === '/api/logout') return json({ status: 'ok', message: 'Logged out.' });
  return json({ status: 'error', message: `no ${path}` });
};

// a known start: nobody answers at port 9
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
  check('home fills the window', Math.round(act('page-home', 'width')), Math.round(windowInfo().width - left));

  // the stories: search, categories, more, a story
  check('stories', text('home-count'), '100 stories');
  check('the first page of them', exists('story-20') && !exists('story-21'), true);
  await shot('1-home');
  await press('home-more', 400);
  check('more', exists('story-40') && !exists('story-41'), true);
  await type('home-search', 'title 7');
  check('search: the words', text('home-count'), '19 stories');
  await shot('2-search');
  await press('home-search-clear', 300);
  check('search cleared', text('home-count'), '100 stories');
  await press('home-cat-europe', 300);
  check('category', text('home-count'), '17 stories');
  check('category: the stories', exists('story-2') && !exists('story-1'), true);
  await press('home-cat-all', 300);
  await press('story-3', 800);
  check('the page of a story', text('story-title'), 'Title 3');
  await press('story-favorite');
  check('favorites need a sign-in', text('dialog-text'), 'Sign in to keep your favorites');
  await shot('3-story');
  await press('dialog-cancel');
  check('dialog closed', exists('dialog'), false);
  await press('header-back', 800);
  check('back on the list', exists('page-story'), false);

  // without a sign-in
  await press('tab-favorite');
  check('favorites: sign in first', exists('favorite-signin'), true);
  await press('tab-mine');
  check('guest', text('mine-name'), 'Guest');
  check('no admin pages', exists('mine-admin'), false);
  await shot('4-mine');

  // sign-in: the checks of the form, and no server
  await press('mine-signin', 800);
  await press('login-submit', 300);
  check('user name required', text('login-user-error'), 'Required');
  check('password required', text('login-password-error'), 'Required');
  await shot('5-login-checks');
  await type('login-user', 'ada');
  await type('login-password', 'secret1');
  check('no errors now', exists('login-user-error') || exists('login-password-error'), false);
  await press('login-submit', 300);
  check('no server: a message', await toastSoon(), 'The server cannot be reached');
  check('still on the page', exists('page-login'), true);
  check('not signed in', api.user(), null);
  await shot('6-login-offline');
  // with a code of the e-mail
  await press('login-mode-code', 400);
  check('code mode: no password', exists('login-password'), false);
  await press('login-submit', 300);
  check('code required', text('login-code-error'), 'Required');
  await type('login-code', '12ab');
  check('code: digits', text('login-code-error'), 'The code of the e-mail: digits only');
  await press('login-send-code', 300);
  check('send code: no server', await toastSoon(), 'The server cannot be reached');
  await shot('7-login-code');
  await press('login-mode-password', 400);

  // a new account: the checks (each field is typed into once: a new page for the second round)
  await press('login-register', 800);
  await press('register-submit', 300);
  check('e-mail required', text('register-email-error'), 'Required');
  check('name required', text('register-name-error'), 'Required');
  check('gender required', text('register-sex-error'), 'Choose one');
  await type('register-email', 'ada');
  check('e-mail address', text('register-email-error'), 'Enter a valid e-mail address');
  await type('register-password', '12345');
  check('password length', text('register-password-error'), 'At least 6 characters');
  await type('register-password2', '1');
  check('passwords differ', text('register-password2-error'), 'The two passwords differ');
  await shot('8-register-checks');
  await press('header-back', 800);
  await press('login-register', 800);
  await type('register-email', 'ada@example.com');
  await type('register-password', '123456');
  await type('register-password2', '123456');
  await type('register-name', 'Ada');
  await press('register-sex-female', 300);
  await press('register-submit', 1500);
  check('no errors', ['email', 'password', 'password2', 'name', 'sex'].some((f) => exists(`register-${f}-error`)), false);
  check('register: no server', await toastSoon(), 'The server cannot be reached');
  await press('header-back', 800);
  // a new password
  await press('login-forgot', 800);
  check('the e-mail goes along', text('reset-email'), 'ada');
  await press('reset-submit', 300);
  check('code required', text('reset-code-error'), 'Required');
  check('new password required', text('reset-password-error'), 'Required');
  await press('header-back', 800);
  await press('header-back', 800);

  // the contact form
  await press('mine-contact', 800);
  await press('contact-send', 300);
  check('name required', text('contact-name-error'), 'Required');
  await type('contact-name', 'Ada');
  await type('contact-email', 'ada@example.com');
  await type('contact-subject', 'Hello');
  await type('contact-message', 'A message 你好 😀');
  check('message typed', text('contact-message'), 'A message 你好 😀');
  await press('contact-send', 300);
  check('contact: no server', await toastSoon(), 'The server cannot be reached');
  await shot('9-contact');
  await press('header-back', 800);

  // settings: theme, language
  await press('mine-settings', 800);
  check('the page slid in', Math.round(act('page-settings', 'screenX')), left);
  check('theme', text('settings-theme-value'), 'Light');
  check('the server of the app', text('settings-server-value'), 'http://127.0.0.1:9');
  await press('settings-theme');
  await shot('10-theme-sheet');
  await press('option-dark');
  check('sheet closed', exists('sheet'), false);
  check('dark', text('settings-theme-value'), 'Dark');
  await shot('11-dark');
  await press('settings-language');
  await press('option-zh-CN');
  check('Chinese', text('settings-language-value'), '简体中文');
  check('Chinese: the theme', text('settings-theme-value'), '深色');
  await shot('12-chinese');
  await press('header-back', 800);
  check('Chinese: guest', text('mine-name'), '游客');
  await press('mine-settings', 800);
  await press('settings-language');
  await press('option-en');
  await press('settings-theme');
  await press('option-light');
  check('back to English and light', `${text('settings-language-value')} ${text('settings-theme-value')}`, 'English Light');
  await press('settings-about', 800);
  check('about', exists('page-about'), true);
  await press('header-back', 800);
  await press('header-back', 800);

  // a server (the fake): sign in, the session, favorites, profile, sign out
  (globalThis as any).fetch = fakeFetch;
  await press('mine-signin', 800);
  await type('login-user', 'ada');
  await type('login-password', 'wrong!');
  await press('login-submit', 800);
  check('the message of the API', toast(), 'Wrong user name or password');
  check('the language of the API', sent[0]?.cookie, 'lang=en');
  await press('header-back', 800);
  await press('mine-signin', 800);
  await type('login-user', 'ada');
  await type('login-password', 'secret1');
  await press('login-submit', 1200);
  check('signed in', text('mine-name'), 'Ada');
  check('the token is kept', await api.token(), TOKEN);
  check('in the secrets of the device', storage.get('session') !== TOKEN, true);
  check('and sent as the cookie', sent.find((s) => s.path === '/api/user-info')?.cookie, `lang=en; _token=${encodeURIComponent(TOKEN)}`);
  await shot('13-signed-in');
  // the favorites of this user from an earlier run stay on the device
  favorites.clear();
  await press('tab-home');
  await press('story-5', 800);
  await press('story-favorite');
  check('favorite', toast(), 'Added to your favorites');
  await press('header-back', 800);
  await press('tab-favorite');
  check('in the favorites', exists('fav-5'), true);
  await shot('14-favorites');
  await press('tab-mine');
  await press('mine-profile', 800);
  check('profile: e-mail', text('profile-email-value'), 'ada@example.com');
  check('profile: name', text('profile-nickname'), 'Ada');
  await type('profile-password', '12345');
  await type('profile-password2', '1');
  await press('profile-save', 300);
  check('profile: password length', text('profile-password-error'), 'At least 6 characters');
  check('profile: passwords differ', text('profile-password2-error'), 'The two passwords differ');
  await shot('15-profile');
  await press('header-back', 800);
  await press('mine-profile', 800);
  await type('profile-password', '123456');
  await type('profile-password2', '123456');
  await press('profile-save', 300);
  check('profile: the old password', text('profile-old-error'), 'Required');
  await type('profile-old', 'secret1');
  await press('profile-save', 1200);
  check('profile: sent', JSON.stringify(sent[sent.length - 2]?.body), JSON.stringify({ nickname: 'Ada', password: '123456', old: 'secret1' }));
  check('profile: saved', toast(), 'Profile updated');
  await press('header-back', 800);
  await press('mine-signout');
  check('sign out?', text('dialog-text'), 'Sign out on this device?');
  await shot('16-sign-out');
  await press('dialog-ok', 800);
  check('signed out', text('mine-name'), 'Guest');
  check('told the API', sent[sent.length - 1]?.path, '/api/logout');
  check('the token is gone', `${storage.get('session')} ${await api.token()}`, 'null ');
  check('a page of the user again', exists('mine-signout'), false);
  (globalThis as any).fetch = realFetch;
  console.log(`TEST RESULT ${failed ? 'FAILED' : 'PASSED'} ${passed} ok, ${failed} failed`);
};

main().catch((e) => console.log(`TEST RESULT FAILED ${e && e.stack}`));
