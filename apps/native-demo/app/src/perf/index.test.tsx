/// <reference path="../../../../../packages/lupine.native.core/src/native-globals.d.ts" />
// Long lists, an animation and a drag on a phone: --define=SUITE=perf with `test weapp --device` (FINGER lines: a
// real finger from the test runner). The times are printed (TEST info) and checked against loose limits.
import { runApp } from 'lupine.native.core/native';
import { App, frames, handles, order, part, rowText, scrolls, setMarked, setPart, setRowText } from './app';

const act = (id: string, action: string, arg?: unknown) => globalThis.__lupine.test!(id, action, arg);
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
let passed = 0;
let failed = 0;
const check = (name: string, actual: unknown, expected: unknown) => {
  const ok = typeof expected === 'function' ? expected(actual) : actual === expected;
  if (ok) passed++;
  else failed++;
  console.log(`TEST ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` -> ${actual}${typeof expected === 'function' ? '' : `, expected ${expected}`}`}`);
};
const until = async (fn: () => unknown, ms: number) => {
  for (const end = Date.now() + ms; Date.now() < end && !fn(); ) await sleep(30);
  return fn();
};
const idle = () => ((globalThis as any).__lupineMp?.whenIdle?.() ?? Promise.resolve()) as Promise<void>;
/** from a change until it is on the screen */
const stats = () => ({ sent: 0, done: 0, ms: 0, max: 0, ...(globalThis as any).__lupineMp?.stats });
/** what the last timed() sent: setData calls, their time back */
export let lastSent = '';
const timed = async (fn: () => void) => {
  const before = stats();
  const t = Date.now();
  fn();
  const made = Date.now() - t;
  // lupine's effects (a microtask) make the change first
  await sleep(0);
  await idle();
  const after = stats();
  const n = after.done - before.done;
  lastSent = `made in ${made} ms, ${after.sent - before.sent} setData, ${n ? Math.round((after.ms - before.ms) / n) : 0} ms each`;
  return Date.now() - t;
};
const ratio = (globalThis as any).wx?.getWindowInfo?.().pixelRatio || 1;
const px = (v: number) => Math.round(v * ratio);
const finger = (what: string) => console.log(`FINGER ${what}`);
const show = async (name: string) => {
  const ms = await timed(() => setPart(name));
  await sleep(500);
  return ms;
};

runApp(App);

const main = async () => {
  await until(() => part() === '' && act('', 'width') !== undefined, 3000);
  await sleep(1500);
  const w = (globalThis as any).wx?.getWindowInfo?.() || { windowWidth: 360, windowHeight: 700 };

  // 300 rows
  const mount = await show('rows');
  check('300 rows: shown', act('row299', 'text'), 'row 299');
  const star = await timed(() => setMarked(150));
  console.log(`TEST info a star in one row: ${star} ms, ${lastSent}`);
  check('300 rows: the star', act('n150', 'text'), '★');
  check('a change in one row of 300 within 100 ms', star, (n: number) => n < 100);
  const one = await timed(() => setRowText(rowText().map((t, i) => (i === 150 ? 'changed' : t))));
  console.log(`TEST info one row replaced: ${lastSent}`);
  check('300 rows: one changed', act('row150', 'text'), 'changed');
  const all = await timed(() => setRowText(rowText().map((_, i) => `again ${i}`)));
  console.log(`TEST info 300 rows: on the screen after ${mount} ms; one row changed ${one} ms; all changed ${all} ms`);
  check('300 rows within 1.5 s', mount, (n: number) => n < 1500);
  // a new row is a new component: one setData for the list, one for the row
  check('one row of 300 replaced within 150 ms', one, (n: number) => n < 150);

  // 5000 rows: flicks
  const vmount = await show('virtual');
  check('5000 rows: the first is shown', act('v0', 'text'), 'item 0');
  const madeAtStart = scrolls.rows;
  const flicks: string[] = [];
  for (let k = 0; k < 3; k++) {
    const [events, y] = [scrolls.events, scrolls.y];
    const t = Date.now();
    finger(`swipe ${px(w.windowWidth / 2)} ${px(w.windowHeight * 0.8)} ${px(w.windowWidth / 2)} ${px(w.windowHeight * 0.25)} 120`);
    await until(() => scrolls.events > events, 8000);
    await sleep(1800);
    flicks.push(`${Math.round(scrolls.y - y)} px, ${scrolls.events - events} scroll events in ${Date.now() - t} ms`);
  }
  console.log(`TEST info 5000 rows: shown after ${vmount} ms (${madeAtStart} rows made); flicks: ${flicks.join('; ')}; rows made in all ${scrolls.rows}`);
  check('5000 rows: flicks scroll', scrolls.y, (n: number) => n > 1000);
  // what is visible after the flicks exists (no empty rows)
  const first = Math.floor(scrolls.y / 56);
  check('5000 rows: the visible rows exist', [first + 1, first + 4].map((i) => act(`v${i}`, 'text')).join(), `item ${first + 1},item ${first + 4}`);
  console.log('SHOT perf-virtual');
  await sleep(1200);

  // a box that moves every frame, 3 s
  await show('moving');
  const stats = (globalThis as any).__lupineMp?.stats || { sent: 0, done: 0, ms: 0, max: 0 };
  const s0 = { ...stats };
  frames.asked = 0;
  await sleep(3000);
  handles.stopFrames?.();
  const [sent, got, ms] = [stats.sent - s0.sent, stats.done - s0.done, stats.ms - s0.ms];
  console.log(`TEST info animation: ${Math.round(frames.asked / 3)} frames per second, ${Math.round(sent / 3)} setData per second sent, ${Math.round(got / 3)} came back, each ${got ? Math.round(ms / got) : 0} ms (max of all so far ${stats.max} ms)`);
  check('animation: at least 30 changes on the screen per second', got / 3, (n: number) => n >= 30);

  // a finger moves A down by three rows
  await show('sort');
  const g = handles.gripA.measure();
  const [x, y] = [g.pageX + g.width / 2, g.pageY + g.height / 2];
  finger(`swipe ${px(x)} ${px(y)} ${px(x)} ${px(y + 3 * 56)} 900`);
  check('sort: the finger moved A', await until(() => order()[0] !== 'A', 10000), true);
  await sleep(800);
  check('sort: A is fourth', order().join(''), 'BCDAEFGH');
  console.log('SHOT perf-sort');
  await sleep(1500);
  console.log(`TEST RESULT ${failed ? 'FAILED' : 'PASSED'} ${passed} ok, ${failed} failed`);
};
main().catch((e) => console.log(`TEST RESULT FAILED ${e && (e.stack || e)}`));
