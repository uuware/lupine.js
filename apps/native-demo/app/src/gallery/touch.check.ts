/// <reference path="../../../../../packages/lupine.native.core/src/native-globals.d.ts" />
import { Platform } from 'lupine.native.core';
import { at, handles, log, setFront, setLog, snapped } from './touch';

const act = (id: string, action: string, arg?: unknown) => globalThis.__lupine.test!(id, action, arg);
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const waitFor = async (fn: () => unknown, ms: number) => {
  for (const end = Date.now() + ms; Date.now() < end && !fn(); ) await sleep(100);
};

/** what a finger in the middle of a view reaches */
const tap = async (id: string) => {
  setLog('');
  const [x, y] = [act(id, 'width') / 2, act(id, 'height') / 2];
  if (Platform.OS === 'ios' || Platform.OS === 'web') act(id, 'tap');
  else {
    act(id, 'finger', `down,${x},${y}`);
    act(id, 'finger', `up,${x},${y}`);
  }
  // harmony: the script of the cloud phone gives the finger (uitest) when it reads the log, a moment later
  if (Platform.OS === 'harmony') await waitFor(() => log(), 30000);
  else await sleep(150);
  return log();
};

/** from the middle of a view; where the platform can be given a real finger */
const drag = async (name: string, dx: number, dy: number, steps = 8) => {
  const m = handles[name].measure();
  const [x, y] = [m.pageX + m.width / 2, m.pageY + m.height / 2];
  act('', 'finger', `down,${x},${y}`);
  for (let i = 1; i <= steps; i++) {
    await sleep(16);
    act('', 'finger', `move,${x + (dx * i) / steps},${y + (dy * i) / steps}`);
  }
  act('', 'finger', `up,${x + dx},${y + dy}`);
  await sleep(900);
};

export const checkTouch = async ({ check, until, shot }: { check: (name: string, actual: unknown, expected?: unknown) => void; until: (fn: () => unknown, ms?: number) => Promise<unknown>; shot: (name: string) => Promise<void> }) => {
  await until(() => act('snap', 'width') > 0);
  await sleep(300);
  check('zIndex: in front', await tap('z-probe'), 'a');
  await shot('30-touch');
  setFront(false);
  await sleep(100);
  check('zIndex: no longer', await tap('z-probe'), 'b');
  check('box-none: what is behind', await tap('under'), 'under');
  check('box-none: what is inside', await tap('over'), 'over');

  if (Platform.OS === 'android') {
    act('field', 'focus');
    await until(() => act('field', 'focused'));
    act('cover', 'finger', 'down,73,60');
    act('cover', 'finger', 'up,73,60');
    check('keyboard: a tap on a box-none view closes it', await until(() => !act('field', 'focused')), true);
    await sleep(500);
  }

  handles.snap.scrollTo({ y: 95, animated: true });
  check('snap: scrollTo stops there', await until(() => snapped() === 2 && Math.abs(at().wheel - 80) < 1), true);
  handles.snap.scrollTo({ y: 400, animated: false });
  check('snap: at once', await until(() => snapped() === 10), true);
  handles.cards.scrollTo({ x: 250, y: 0, animated: true });
  check('snap: sideways', await until(() => snapped() === 2), true);
  if (Platform.OS === 'macos' || Platform.OS === 'windows') {
    act('snap', 'wheel', -50);
    check('snap: a wheel', await until(() => snapped() === 11 && Math.abs(at().wheel - 440) < 1), true);
  }
  if (Platform.OS !== 'android' && Platform.OS !== 'windows') return;

  await drag('snap', 0, -50);
  check('snap: a finger', await until(() => snapped() >= 11 && Math.abs(at().wheel - snapped() * 40) < 1), true);
  check('snap: the page stays', at().page, 0);
  await drag('list', 0, -60);
  check('nested scrolling: the inner one', at().list > 30 && at().page === 0);
  setLog('');
  await drag('grab', 80, 12);
  check('grabTouches x: sideways', `${log()} ${at().page}`, 'pan 80 0');
  setLog('');
  await drag('grab', 10, -90);
  check('grabTouches x: up', log() === '' && at().page > 30);
};
