/// <reference path="../../../../node_modules/lupine.native.core/src/native-globals.d.ts" />
// The site as an app, inside a native shell built with --test: the pages come from the server (npm run dev on this
// computer, or WEB.API_BASE_URL of the build), as they do in the app itself. It opens the home page, the articles, an
// article and the contact form: the form's flow refuses what is missing, then takes a message.
import { runApp } from 'lupine.native.core/native';
import { Platform, windowInfo } from 'lupine.native.core';
import { clearCmsCache, navigator, setAppLang, shownPage } from 'lupine.cms';
import { App } from './app';

const act = (id: string, action: string, arg?: unknown) => __lupine.test!(id, action, arg);
const text = (id: string) => String(act(id, 'text'));
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const exists = (id: string) => act(id, 'x') !== '<missing>';
const until = async (ok: () => boolean, ms = 3000) => {
  for (let i = 0; i < ms / 50 && !ok(); i++) await sleep(50);
  return ok();
};

let passed = 0;
let failed = 0;
const check = (name: string, actual: unknown, expected: unknown) => {
  const ok = actual === expected;
  if (ok) passed++;
  else failed++;
  console.log(`TEST ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` -> ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`}`);
};
const desktop = Platform.OS === 'macos' || Platform.OS === 'windows';
/** The script that runs the test takes a picture; desktops do it themselves. */
const shot = async (name: string) => {
  await sleep(300);
  if (desktop) act('', 'screenshot', `shot-${name}.png`);
  console.log(`SHOT ${name}`);
  await sleep(desktop ? 50 : 2500);
};
const press = async (id: string, wait = 600) => {
  check(`press ${id}`, exists(id) && act(id, 'click'), true);
  await sleep(wait);
};
const type = async (id: string, value: string, atEnd = false) => {
  act(id, 'focus');
  await sleep(250);
  if (atEnd) act(id, 'caret', String(text(id)).length);
  act(id, 'type', value);
  await sleep(200);
};
/** zh or en: the language of the app */
const either = (id: string, zh: string, en: string) => [zh, en].includes(text(id));
const go = async (path: string, page: string) => {
  navigator.go(path);
  check(`shown: ${page}`, await until(() => shownPage() === page, 10000), true);
  await sleep(800);
};

clearCmsCache();
// the pictures of the README are in English (the site's first language is Chinese)
setAppLang('en');
const started = Date.now();
runApp(App);
console.log(`TEST mounted in ${Date.now() - started} ms, window ${JSON.stringify(windowInfo())}`);

const run = async () => {
  check('shown: home', await until(() => shownPage() === 'home', 10000), true);
  await sleep(1500);
  await shot('1-home');
  await go('/articles', 'articles');
  await shot('2-articles');
  await go('/articles/1', 'articles-item');
  await shot('3-article');

  // the contact form: its flow checks (all errors at once), then saves
  await go('/contact', 'contact');
  check('the form came', await until(() => exists('message.name'), 8000), true);
  await press('message.submit', 1200);
  check('name required', await until(() => exists('message.name-error'), 4000) && either('message.name-error', '必填', 'Required'), true);
  check('message required', exists('message.text-error'), true);
  await type('message.name', `App ${Platform.OS}`);
  await type('message.email', 'nope');
  await type('message.text', 'Hello from the test of the app.');
  await press('message.submit', 1200);
  check('email checked', await until(() => exists('message.email-error'), 4000), true);
  check('the others are fine now', exists('message.name-error') || exists('message.text-error'), false);
  await shot('4-contact-errors');
  // after what is there: nope@example.com
  await type('message.email', '@example.com', true);
  await press('message.submit', 1500);
  check('sent: no errors', await until(() => !exists('message.email-error'), 6000), true);
  await shot('5-contact-sent');
};

void (async () => {
  try {
    await run();
  } catch (e) {
    failed++;
    console.log(`TEST FAIL ${String(e)}`);
  }
  console.log(`TEST RESULT ${failed ? 'FAILED' : 'PASSED'} ${passed} ok, ${failed} failed`);
})();
