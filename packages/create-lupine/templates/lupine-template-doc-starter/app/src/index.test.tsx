/// <reference path="../../../../node_modules/lupine.native.core/src/native-globals.d.ts" />
// Walks through the app inside a native shell built with --test: presses the real views.
// npm run native -- test macos --app=lupine-template-doc-starter
import { Platform, windowInfo } from 'lupine.native.core';
import { isWide, router, setLang, setThemePref, theme } from 'lupine.native.components';
import { runApp } from 'lupine.native.core/native';
import { App } from './app';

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
/** a page of the sidebar: beside the text on wide windows, in the drawer of the menu button on phones */
const side = async (link: string) => {
  if (!isWide()) await press('press-menu', 500);
  await press(`press-side-${link}`, 800);
};

setThemePref('light');
setLang('en');
runApp(App);
console.log(`TEST window ${JSON.stringify(windowInfo())}`);

const main = async () => {
  for (let i = 0; i < 100 && !(act('press-content', 'width') > 0); i++) await sleep(100);
  await sleep(500);
  check('the title of the site', text('press-title'), 'Doc Starter');
  check('the home page', text('press-hero-name'), 'Doc Starter');
  await shot('1-home');

  await press('press-action-0', 900);
  check('Get Started', router.path(), '/en/guide/started');
  await shot('2-page');

  await side('/en/guide/install');
  check('a page of the sidebar', router.path(), '/en/guide/install');
  await shot('3-sidebar');

  await press('press-lang');
  await press('option-zh', 900);
  check('the same page in Chinese', router.path(), '/zh/guide/install');
  check('the title in Chinese', text('press-title'), '文档演示');
  await shot('4-chinese');

  await press('press-theme');
  check('dark', theme().mode, 'dark');
  await shot('5-dark');
  await press('press-theme');

  router.back();
  await sleep(600);
  check('back', router.path(), '/en/guide/started');
  await press('press-title', 800);
  check('home again', router.path(), '/');

  console.log(`TEST RESULT ${failed ? 'FAILED' : 'PASSED'} ${passed} ok, ${failed} failed`);
};
main().catch((e) => console.log(`TEST RESULT FAILED ${e && e.stack}`));
