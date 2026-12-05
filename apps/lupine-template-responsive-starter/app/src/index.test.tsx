/// <reference path="../../../../node_modules/lupine.native.core/src/native-globals.d.ts" />
// Walks through the app inside a native shell built with --test: presses the real views, types into the real fields.
// The app is started twice (TEST RESTART): the second start checks what the first one kept on the device.
// first: it installs the storage of the device, which the controls and the app read when they start
import { runApp } from 'lupine.native.core/native';
import { Platform, storage, windowInfo } from 'lupine.native.core';
import { isWide, setLang, setThemePref, theme, themePref } from 'lupine.native.components';
import { App } from './app';
import { layout, setLayout } from './shell/layout';
import { clearAllData, notes } from './shell/store';

// the shell built with --test drives its views: __lupine.test(testID, action, argument)
const act = (id: string, action: string, arg?: unknown) => __lupine.test!(id, action, arg);
const text = (id: string) => act(id, 'text');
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
const type = async (id: string, value: string, atEnd = false) => {
  act(id, 'focus');
  await sleep(250);
  if (atEnd) act(id, 'caret', String(text(id)).length);
  act(id, 'type', value);
  await sleep(150);
};
// a finger on a view: rows that can be pushed aside (Swipeable) take touches, not presses
const touch = (id: string, kind: string, x: number) => act(id, 'touch', `${kind},${Date.now()},0|1,${x},30,${x},30`);
const tap = async (id: string, wait = 800) => {
  check(`tap ${id}`, touch(id, 'start', 60), true);
  await sleep(60);
  touch(id, 'end', 60);
  await sleep(wait);
};
const swipeLeft = async (id: string) => {
  touch(id, 'start', 320);
  for (let x = 300; x >= 120; x -= 20) {
    touch(id, 'move', x);
    await sleep(16);
  }
  touch(id, 'end', 120);
  await sleep(500);
};
const shown = (id: string) => exists(id) && act(id, 'width') > 0;
/** to a tab: the tab bar, or the side menu (a drawer on phones) */
const go = async (name: string) => {
  if (layout() === 'tabs') return press(`tab-${name}`);
  if (isWide()) return press(`side-${name}`);
  await press('menu-button');
  await press(`menu-${name}`, 900);
};

const second = storage.get('test-phase') === 'restart';
// the checks of the first start count, too
const before = second ? Number(storage.get('test-passed')) || 0 : 0;
storage.set('test-phase', null);
storage.set('test-passed', null);
if (!second) {
  // a known start
  setThemePref('light');
  setLang('en');
  setLayout('tabs');
  clearAllData();
}

const started = Date.now();
runApp(App);
console.log(`TEST ${second ? 'second start' : 'mounted'} in ${Date.now() - started} ms, window ${JSON.stringify(windowInfo())}`);

const first = async () => {
  await until(() => shown('page-notes'), 10000);
  await sleep(500);
  const left = isWide() ? 240 : 0;
  check('notes fill the window', Math.round(act('page-notes', 'width')), Math.round(windowInfo().width - left));
  check('no notes', exists('notes-empty'), true);
  check('tabs', exists('tab-notes'), true);
  await shot('1-empty');
  if (!isWide()) {
    // the drawer of the tabs layout: settings and the theme, not the tabs
    await press('menu-button');
    check('drawer without the tabs', `${exists('menu-settings')} ${exists('menu-notes')}`, 'true false');
    await press('side-menu-mask');
    check('drawer closed', exists('side-menu'), false);
  }

  // add: a title is needed
  await press('note-add', 800);
  check('edit page', shown('page-edit'), true);
  await press('edit-save', 300);
  check('needs a title', text('toast-text'), 'Please enter a title');
  await type('edit-title', 'Shopping list');
  await press('edit-color-e53935', 200);
  await type('edit-content', 'Milk, eggs, bread 你好 😀');
  await shot('2-edit');
  await press('edit-save', 900);
  check('added', text('toast-text'), 'Note added');
  check('edit page closed', exists('page-edit'), false);
  await press('note-add', 800);
  await type('edit-title', 'Meeting notes');
  await press('edit-color-1e88e5', 200);
  await type('edit-content', 'Project kickoff at 10:00, room 3');
  await press('edit-save', 900);
  const [meet, shop] = notes.list();
  check('two notes, the newest first', `${notes.list().length} ${meet?.title} ${shop?.title}`, '2 Meeting notes Shopping list');
  check('row', text(`note-title-${shop.id}`), 'Shopping list');
  await shot('3-notes');

  // read, edit, delete
  await tap(`note-${shop.id}`);
  check('detail', text('detail-title'), 'Shopping list');
  check('detail text', text('detail-content'), 'Milk, eggs, bread 你好 😀');
  await shot('4-detail');
  await press('detail-edit', 800);
  check('edit has the note', text('edit-title'), 'Shopping list');
  await type('edit-title', ' for Sunday', true);
  await press('edit-save', 900);
  check('saved', text('toast-text'), 'Saved');
  check('detail follows', text('detail-title'), 'Shopping list for Sunday');
  check('row follows', text(`note-title-${shop.id}`), 'Shopping list for Sunday');
  await press('detail-delete');
  check('asks', text('dialog-text'), 'Delete this note?');
  await shot('5-confirm');
  await press('dialog-ok', 900);
  check('deleted', `${exists('page-detail')} ${exists(`note-${shop.id}`)} ${notes.list().length}`, 'false false 1');

  // push a row aside: edit and delete
  const x = act(`note-${meet.id}`, 'screenX');
  await swipeLeft(`note-${meet.id}`);
  check('the row moved aside', x - act(`note-${meet.id}`, 'screenX') > 100, true);
  await shot('6-swipe');
  await press(`note-delete-${meet.id}`);
  await press('dialog-cancel', 500);
  check('kept', exists(`note-${meet.id}`), true);
  check('the row closed', Math.round(act(`note-${meet.id}`, 'screenX')), Math.round(x));

  // search, and what was searched for
  await press('notes-search', 800);
  check('search page', shown('page-search'), true);
  await type('search-input', 'zzz');
  check('nothing found', exists('search-empty'), true);
  act('search-input-clear', 'click');
  await sleep(200);
  await type('search-input', 'kickoff');
  await sleep(200);
  check('found', exists(`search-result-${meet.id}`), true);
  await shot('7-search');
  await press(`search-result-${meet.id}`, 800);
  check('found note', text('detail-title'), 'Meeting notes');
  await press('header-back', 800);
  await press('search-input-clear', 300);
  check('history', exists('search-history-0'), true);
  await press('search-history-0', 300);
  check('from the history', text('search-input'), 'kickoff');
  await press('search-input-clear', 300);
  await press('search-clear-history', 300);
  check('history cleared', exists('search-history-0'), false);
  await press('header-back', 800);
  check('search closed', exists('page-search'), false);

  // the other tabs
  await go('finance');
  check('finance', shown('page-finance'), true);
  check('balance', text('finance-balance-value'), '$4,184.50');
  await shot('8-finance');
  await go('tools');
  await press('tool-stopwatch', 800);
  check('stopwatch', text('stopwatch-time'), '00:00.0');
  await press('stopwatch-start', 1300);
  await press('stopwatch-start', 300);
  check('it ran', /^00:0[1-3]\.\d$/.test(text('stopwatch-time')), true);
  await shot('9-stopwatch');
  await press('stopwatch-reset', 200);
  check('reset', text('stopwatch-time'), '00:00.0');
  await press('header-back', 800);
  await press('tool-calendar', 800);
  check('calendar', text('calendar-days'), 'Today');
  await press('header-back', 800);
  await go('about');
  check('about', text('about-title'), 'My Note App');
  await shot('10-about');
  await go('mine');
  check('notes counted', text('mine-notes-value'), '1');
  await press('mine-premium', 800);
  check('premium', shown('page-premium'), true);
  await press('header-back', 800);

  // settings: theme, language, layout
  await press('mine-settings', 800);
  check('theme', text('settings-theme-value'), 'Light');
  await press('settings-theme');
  await press('option-dark');
  check('dark', `${text('settings-theme-value')} ${theme().mode}`, 'Dark dark');
  await shot('11-dark');
  await press('settings-language');
  await press('option-zh-CN');
  check('Chinese', `${text('settings-language-value')} ${text('settings-theme-value')}`, '简体中文 深色');
  await shot('12-chinese');
  await press('settings-language');
  await press('option-en');
  check('layout', text('settings-layout-value'), 'Tabs');
  await press('settings-layout');
  await press('option-sidemenu', 800);
  check('side menu', `${text('settings-layout-value')} ${layout()}`, 'Side menu sidemenu');
  check('no tab bar', exists('frame-nav'), false);
  check('still on the settings', shown('page-settings'), true);
  await shot('13-sidemenu-settings');
  await press('header-back', 800);
  if (isWide()) {
    check('menu column', exists('frame-side'), true);
  } else {
    await press('menu-button');
    await shot('14-drawer');
  }
  await go('notes');
  check('notes again', shown('page-notes'), true);
  check('drawer closed', exists('side-menu'), false);
  if (!isWide()) {
    await press('menu-button');
    await press('menu-theme');
    check('light from the menu', theme().mode, 'light');
    await press('menu-theme');
    check('dark from the menu', theme().mode, 'dark');
    await press('side-menu-mask');
  }
  await shot('15-sidemenu-notes');

  storage.set('test-phase', 'restart');
  storage.set('test-passed', String(passed));
  console.log(failed ? `TEST RESULT FAILED ${passed} ok, ${failed} failed` : 'TEST RESTART');
};

const again = async () => {
  await until(() => shown('page-notes'), 10000);
  await sleep(500);
  const [meet] = notes.list();
  check('the layout was kept', `${layout()} ${exists('frame-nav')}`, 'sidemenu false');
  check('the theme was kept', `${themePref()} ${theme().mode}`, 'dark dark');
  check('the note was kept', `${notes.list().length} ${meet && text(`note-title-${meet.id}`)}`, '1 Meeting notes');
  await shot('16-restart');
  if (isWide()) await press('side-settings', 800);
  else {
    await press('menu-button');
    await press('menu-settings', 900);
  }
  await press('settings-clear-all');
  await shot('17-clear-all');
  await press('dialog-ok', 500);
  check('cleared', `${text('toast-text')} ${notes.list().length}`, 'All data cleared 0');
  await press('header-back', 800);
  check('no notes', exists('notes-empty'), true);
  // tabs again, then the default
  setLayout('tabs');
  await sleep(500);
  check('tabs again', `${exists('frame-nav')} ${exists('tab-notes')} ${exists('frame-side')}`, 'true true false');
  setLayout(null);
  setThemePref('light');
  await sleep(300);
  await shot('18-default');
  console.log(`TEST RESULT ${failed ? 'FAILED' : 'PASSED'} ${before + passed} ok, ${failed} failed`);
};

(second ? again() : first()).catch((e) => console.log(`TEST RESULT FAILED ${e && e.stack}`));
