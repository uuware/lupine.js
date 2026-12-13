/// <reference path="../../../lupine.native.core/src/native-globals.d.ts" />
// What the tests of the examples use: the test hook of a shell built with --test (__lupine.test), or the same in a page
// (webTest of lupine.native.core/web).
import { Handle, Platform } from 'lupine.native.core';
import { router } from '../router';
import { webTest } from './web-test';

let scroller: Handle | undefined;
/** the scrolling view of the page of a group (ExampleBrowser) */
export const setScroller = (h: Handle) => (scroller = h);

export const act = (id: string, action: string, arg?: unknown): any => {
  const hook = (globalThis as any).__lupine?.test || webTest;
  if (!hook) throw new Error('no test hook: a shell built with --test, or a page');
  return hook(id, action, arg);
};
export const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
export const until = async (fn: () => unknown, ms = 4000) => {
  for (let t = 0; t < ms && !fn(); t += 50) await sleep(50);
  return fn();
};
export const text = (id: string) => String(act(id, 'text'));
export const exists = (id: string) => Number(act(id, 'width')) >= 0;

let passed = 0;
let failed = 0;
const failures: string[] = [];
export const check = (name: string, actual: unknown, expected: unknown = true) => {
  const ok = typeof expected === 'function' ? expected(actual) : actual === expected;
  if (ok) passed++;
  else {
    failed++;
    failures.push(name);
  }
  console.log(`TEST ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` -> ${actual}${typeof expected === 'function' ? '' : `, expected ${expected}`}`}`);
};

let shots = 0;
export const shot = async (name: string, wait = 600) => {
  await sleep(wait);
  const file = `${++shots}-${name}`;
  if (Platform.OS === 'macos' || Platform.OS === 'windows') act('', 'screenshot', `shot-${file}.png`);
  else {
    console.log(`SHOT ${file}`);
    await sleep(2500);
  }
};

export const click = async (id: string, wait = 80) => {
  if (!act(id, 'click')) check(`click ${id}`, false);
  await sleep(wait);
};
/** a finger on a view, in its coordinates */
export const touch = (id: string, type: string, x: number, y: number, time = Math.round(performance.now())) => act(id, 'touch', `${type},${time},0|1,${x},${y},${x},${y}`);
/** however long the first tap takes */
export const doubleTap = (id: string, x: number, y: number) => {
  const time = Math.round(performance.now());
  for (const t of [time, time + 100]) {
    touch(id, 'start', x, y, t);
    touch(id, 'end', x, y, t);
  }
};
export const drag = async (id: string, from: [number, number], to: [number, number], o: { steps?: number; ms?: number; hold?: number } = {}) => {
  const { steps = 6, ms = 20, hold = 0 } = o;
  touch(id, 'start', ...from);
  if (hold) await sleep(hold);
  for (let i = 1; i <= steps; i++) {
    await sleep(ms);
    touch(id, 'move', from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps);
  }
  touch(id, 'end', ...to);
  await sleep(60);
};
/** two fingers on a view, in its coordinates: from [a, b] to [a, b] (a pinch, a spread) */
export const pinch = async (id: string, from: [[number, number], [number, number]], to: [[number, number], [number, number]], steps = 5) => {
  const two = (type: string, [[x1, y1], [x2, y2]]: [[number, number], [number, number]]) =>
    Platform.OS === 'web' ? act(id, 'touch', `${type},${Math.round(performance.now())},0|2,${x1},${y1},${x2},${y2}`) : act(id, 'touch', `${type},${Math.round(performance.now())},0|1,${x1},${y1},${x1},${y1};2,${x2},${y2},${x2},${y2}`);
  two('start', from);
  for (let i = 1; i <= steps; i++) {
    await sleep(20);
    const at = (k: 0 | 1, j: 0 | 1) => from[k][j] + ((to[k][j] - from[k][j]) * i) / steps;
    two('move', [[at(0, 0), at(0, 1)], [at(1, 0), at(1, 1)]]);
  }
  two('end', to);
  await sleep(60);
};
/** a pinch of a trackpad (a wheel with ctrl) at x, y of a view: scale since the last one */
export const trackpadZoom = (id: string, scale: number, x: number, y: number) =>
  Platform.OS === 'web' ? act(id, 'zoom', `${scale},${x},${y}`) : act(id, 'touch', `zoom,${Math.round(performance.now())},0,${scale}|0,${x},${y},${x},${y}`);
/** a long press (a right click on desktops) */
export const longPress = async (id: string, ms = 300) => {
  const ok = act(id, 'longPress');
  await sleep(ms);
  return ok;
};
export const type = async (id: string, value: string) => {
  if (!act(id, 'focused')) act(id, 'focus');
  await sleep(250);
  act(id, 'type', value);
  await sleep(80);
};
export const blur = async (id: string) => {
  act(id, 'blur');
  await sleep(150);
};

export const openGroup = async (id: string) => {
  router.replace(`/group/${id}`);
  await until(() => exists(`page-${id}`));
  await sleep(700);
};
/** back to the page before (a page that a link opened) */
export const back = async () => {
  router.back();
  await sleep(700);
};
/** a demo at the top of the page */
export const showDemo = async (id: string) => {
  scroller?.scrollTo({ y: Number(act(`demo-${id}`, 'y')) - 10, animated: false });
  await sleep(120);
};

export const result = () => {
  console.log(`TEST RESULT ${failed ? 'FAILED' : 'PASSED'} ${passed} ok, ${failed} failed`);
  return { passed, failed, failures: [...failures] };
};

/** what a test of an example gets */
export const tester = { act, check, click, longPress, type, blur, text, exists, until, sleep, touch, doubleTap, drag, pinch, trackpadZoom, shot, open: openGroup, show: showDemo, back };
export type Tester = typeof tester;
