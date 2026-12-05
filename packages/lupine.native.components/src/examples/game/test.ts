/// <reference path="../../../../lupine.native.core/src/native-globals.d.ts" />
import { act, check, click, drag, exists, openGroup, shot, showDemo, sleep, text, touch, until } from '../tester';
import { squareBoard } from '../../game';
import { slide } from './pebbles';

export const testGame = async () => {
  const p = (c: number, r: number, n: number, id: number) => ({ c, r, n, id });
  const s = slide([p(0, 0, 1, 1), p(1, 0, 1, 2), p(3, 0, 2, 3), p(0, 1, 4, 4)], 'right')!;
  check('Pebbles: rules', s.pebbles.map((x) => `${x.c},${x.r}=${x.n}`).sort().join(' '), '2,0=2 3,0=2 3,1=4');
  check('Pebbles: nothing moves', slide([p(0, 0, 1, 1), p(0, 1, 2, 2)], 'left'), null);

  (globalThis as any).__lupineEvent?.(0, 'appState', 'active'); // games pause in a window that isn't in front
  await openGroup('game');
  await click('pebbles-tool-new');
  const w = Number(act('pebbles', 'width'));
  for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, 1], [1, 0], [0, -1], [-1, 0], [0, 1]]) {
    await drag('pebbles', [w / 2, w / 2], [w / 2 + dx * 60, w / 2 + dy * 60], { steps: 3, ms: 8 });
    await sleep(420);
  }
  check('Pebbles: moves', text('pebbles-moves'), (m: string) => parseInt(m, 10) >= 5);
  await shot('pebbles', 100);
  const moves = parseInt(text('pebbles-moves'), 10);
  await click('pebbles-tool-undo', 200);
  check('Pebbles: undo', parseInt(text('pebbles-moves'), 10), moves - 1);

  await showDemo('pieces');
  // as the demo places them
  const board = squareBoard({ cols: 6, rows: 4, width: Number(act('pieces', 'width')), height: 360 * 0.68, maxCell: 56, gap: 3, padding: 4 });
  const below = (i: number): [number, number] => [board.area.x + 8 + i * (board.area.w / 4) + 10, board.area.y + board.area.h + 32];
  const corner = board.cell(0, 0);
  await drag('pieces', below(2), [corner.x + 12, corner.y + 14], { steps: 8 });
  check('createDragging: dropped on the grid', text('pieces-value').split(' ')[2], (v: string) => v === '0,0' || v === '0,1');
  touch('pieces', 'start', ...below(3));
  touch('pieces', 'end', ...below(3));
  await sleep(80);
  check('createDragging: tapped', text('pieces-value').split(' ')[4], '2323');
  await shot('pieces');

  await showDemo('hexes');
  const [hw, hh] = [Number(act('hexes', 'width')), Number(act('hexes', 'height'))];
  touch('hexes', 'start', hw / 2, hh / 2);
  touch('hexes', 'end', hw / 2, hh / 2);
  await sleep(50);
  check('hexBoard', text('hexes-value'), '6 lit');
  await shot('hexes');
  await showDemo('pad');
  touch('pad-left', 'start', 10, 10);
  await sleep(50);
  touch('pad-left', 'end', 10, 10);
  check('DPad', text('pad-value'), 'left');
  touch('stick', 'start', 110, 60);
  await sleep(50);
  await shot('controls');
  touch('stick', 'end', 110, 60);

  await showDemo('levels');
  await click('level-1', 900);
  await shot('passed', 100);
  check('GamePassed', exists('passed-next'));
  await click('passed-next', 300);
  check('createProgress: the next level', exists('passed-next'), false);
  await click('level-2', 600);
  check('LevelGrid: open', exists('passed-next'));
  await click('passed-next', 300);
  await shot('levels');
  check('createTimer', text('countdown'), (v: string) => /^[01]:[0-5]\d$/.test(v) && v !== '1:30');
  await click('open-settings', 600);
  await shot('settings');
  await click('settings-theme', 600);
  await click('theme-sage_green', 400);
  await shot('themes');
  await click('theme-light', 200);
  await click('header-back', 500);
  await click('settings-about', 600);
  await shot('about');
  await until(() => exists('settings-about-page'));
};
