/// <reference path="../../../../node_modules/lupine.native.core/src/native-globals.d.ts" />
// Plays the game inside a native shell built with --test: taps the real canvas where the tiles are.
// The app is started twice (TEST RESTART): the second start checks what the first one kept on the device.
// first: it installs the storage of the device, which the controls and the app read when they start
import { runApp } from 'lupine.native.core/native';
import { Platform, storage } from 'lupine.native.core';
import { setLang, setThemePref } from 'lupine.native.components';
import { App } from './app';
import { config } from './game.config';
import { game, progress } from './game';
import levels from './levels.json';
import { deal, isFree, Level, makeLevel, positions, solve, start, State } from './rules';
import { centerOf, hitTest, playing } from './pages/play';

// the shell built with --test drives its views: __lupine.test(testID, action, argument)
const act = (id: string, action: string, arg?: unknown) => __lupine.test!(id, action, arg);
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const exists = (id: string) => act(id, 'x') !== '<missing>';
const shown = (id: string) => exists(id) && act(id, 'width') > 0;
const until = async (ok: () => boolean, ms = 6000) => {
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
  return ok;
};
/** The script that runs the test takes a picture; desktops do it themselves. */
const shot = async (name: string) => {
  await sleep(300);
  if (Platform.OS === 'macos' || Platform.OS === 'windows') act('', 'screenshot', `shot-${name}.png`);
  console.log(`SHOT ${name}`);
  await sleep(Platform.OS === 'macos' || Platform.OS === 'windows' ? 50 : 2500);
};
const press = async (id: string, wait = 600) => {
  check(`press ${id}`, exists(id) && act(id, 'click'), true);
  await sleep(wait);
};
/** a page that was just opened: a mini program measures it a moment later */
const opened = (id: string) => until(() => shown(id), 6000);
const state = () => playing.state!();
/** a finger on the tile, where the page painted it */
const tap = async (id: number, wait = 280) => {
  const g = playing.geometry?.();
  const at = g && centerOf(state(), g, id);
  if (!at) return check(`tile ${id} on the canvas`, false, true);
  act('board', 'touch', `start,${Math.round(performance.now())},0|1,${at.x},${at.y},${at.x},${at.y}`);
  act('board', 'touch', `end,${Math.round(performance.now())},0|1,${at.x},${at.y},${at.x},${at.y}`);
  await sleep(wait);
};
const count = (s: State) => s.board.length + s.aside.length + s.tray.length;
const rules = { tray: config.tray, match: config.match };

const second = storage.get('test-phase') === 'restart';
const before = second ? Number(storage.get('test-passed')) || 0 : 0;
storage.set('test-phase', null);
storage.set('test-passed', null);
if (!second) {
  // a known start
  setThemePref('light');
  setLang('en');
  for (const name of ['-levels', '-daily', '-play']) game.store.set(name, null);
}
runApp(App);

const first = async () => {
  // the rules: every level can be solved, a whole number of groups
  for (let i = 0; i < levels.length; i++) {
    const tiles = deal(levels[i] as Level, `level-${i + 1}`, rules, config.tiles.length);
    check(`level ${i + 1}: groups of three, solvable`, tiles.length % 3 === 0 && tiles.length >= positions(levels[i] as Level).length - 2 && !!solve(start(tiles), rules), true);
  }
  check('daily level', !!solve(start(deal(makeLevel('daily-2026-01-01', config.daily), 'daily-2026-01-01', rules, config.tiles.length)), rules), true);

  check('home', await opened('page-home'), true);
  await shot('1-home');

  // level 1: a covered tile says no, then the way that solves it, with one undo on the way
  await press('home-play', 900);
  check('level 1', await opened('page-play'), true);
  // the simulator of WeChat's DevTools has no canvas in a mini program (a mini game and phones have)
  if (!check('the board is painted', await until(() => !!playing.geometry?.()), true)) return;
  const tiles = count(state());
  // a corner of a covered tile that can be seen: tapping it takes nothing
  const g = playing.geometry!()!;
  const corner = state()
    .board.filter((t) => !isFree(t, state().board))
    .flatMap((t) => [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]].map(([dx, dy]) => ({ id: t.id, x: g.board(t).x + dx * g.size, y: g.board(t).y + dy * g.size })))
    .find((p) => hitTest(state(), g, p.x, p.y) === p.id);
  check('a covered tile can be seen', !!corner, true);
  if (corner) {
    act('board', 'touch', `start,${Math.round(performance.now())},0|1,${corner.x},${corner.y},${corner.x},${corner.y}`);
    act('board', 'touch', `end,${Math.round(performance.now())},0|1,${corner.x},${corner.y},${corner.x},${corner.y}`);
    await sleep(300);
    check('a covered tile stays', state().tray.length, 0);
  }
  await shot('2-level');
  let way = solve(state(), rules)!;
  for (const id of way.slice(0, 4)) await tap(id);
  check('tiles in the tray', state().tray.length + (tiles - count(state())), 4);
  await shot('3-tray');
  const last = state().last;
  await press('tool-undo', 400);
  check('undo', state().last === null && state().board.some((t) => t.id === last), true);
  way = solve(state(), rules)!;
  for (const id of way) await tap(id, 260);
  check('level 1 cleared', await until(() => exists('passed')), true);
  check('two stars (one helper)', progress.best('levels', 1)?.stars, 2);
  await shot('4-cleared');
  await press('passed-next', 900);
  check('level 2', await until(() => !!playing.state && state().board.length === deal(levels[1] as Level, 'level-2', rules, config.tiles.length).length), true);

  // the challenge of the day: a full tray (two of each picture), then try again
  await press('header-back', 700);
  await press('home-daily', 900);
  check('daily', await opened('page-play'), true);
  await until(() => !!playing.geometry?.());
  for (let i = 0; i < config.tray; i++) {
    const s = state();
    const inTray = (k: number) => s.tray.filter((t) => t.kind === k).length;
    const t = s.board.find((x) => isFree(x, s.board) && inTray(x.kind) < 2);
    if (!t) break;
    await tap(t.id, 300);
  }
  check('the tray is full', await until(() => exists('lost')), true);
  check('share to keep going', exists('lost-revive'), config.revive);
  await shot('5-full');
  await press('lost-again', 700);
  check('again', `${exists('lost')} ${state().tray.length}`, 'false 0');
  await press('tool-shuffle', 300);
  check('shuffle', state().used.shuffle, 1);
  await press('header-back', 700);

  await press('home-levels', 900);
  check('levels', await opened('page-levels'), true);
  check('level 2 open, 3 locked', `${exists('level-2')} ${progress.isOpen('levels', 3, levels.length)}`, 'true false');
  await shot('6-levels');
  await press('header-back', 700);
  await press('home-help', 900);
  check('how to play', await opened('how-to-play'), true);
  await shot('7-help');
  await press('header-back', 700);

  // dark and Chinese
  setThemePref('dark');
  setLang('zh-Hans');
  await sleep(300);
  await shot('8-home-dark');
  await press('home-play', 900);
  await until(() => !!playing.geometry?.());
  way = solve(state(), rules)!;
  for (const id of way.slice(0, 2)) await tap(id);
  await shot('9-level-dark');
  // the game that is left: kept for next time (when the page is left)
  await press('header-back', 700);
  await press('home-settings', 900);
  check('settings', await opened('settings-page'), true);
  await shot('10-settings');
  await press('header-back', 700);
};

const restart = async () => {
  check('home again', await opened('page-home'), true);
  check('stars kept', progress.best('levels', 1)?.stars, 2);
  const kept = game.store.getJson<{ which: string; state: State } | null>('-play', null);
  check('the game that was left is kept', kept?.which, '2');
  await press('home-play', 900);
  await until(() => !!playing.state);
  check('it goes on', kept ? count(state()) === count(kept.state) && state().tray.length === kept.state.tray.length : false, true);
  setThemePref('light');
  setLang('en');
};

void (async () => {
  try {
    await (second ? restart() : first());
  } catch (e) {
    failed++;
    console.log(`TEST FAIL ${String(e)}`);
  }
  if (!second && !failed) {
    storage.set('test-phase', 'restart');
    storage.set('test-passed', String(passed));
    console.log('TEST RESTART');
    return;
  }
  console.log(`TEST RESULT ${failed ? 'FAILED' : 'PASSED'} ${before + passed} ok, ${failed} failed`);
})();
