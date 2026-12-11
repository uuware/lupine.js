/// <reference path="../../../../../packages/lupine.native.core/src/native-globals.d.ts" />
// A real finger and a real keyboard on a phone: --define=SUITE=feel with `test weapp --device` (the test runner gives
// what the FINGER lines ask for with adb). How long until a drag is on the screen, and controlled fields that change
// what was typed.
import { runApp } from 'lupine.native.core/native';
import { App, ended, handles, moves, typed } from './app';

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
  for (const end = Date.now() + ms; Date.now() < end && !fn(); ) await sleep(50);
  return fn();
};
/** the screen's pixels */
const ratio = (globalThis as any).wx?.getWindowInfo?.().pixelRatio || 1;
const px = (v: number) => Math.round(v * ratio);
const finger = (what: string) => console.log(`FINGER ${what}`);
const median = (a: number[]) => (a.length ? [...a].sort((p, q) => p - q)[a.length >> 1] : 0);

runApp(App);

const main = async () => {
  await until(() => act('box', 'width') > 0, 10000);
  await sleep(1500);

  // a drag: 150 to the right and 60 down in 600 ms
  const b = handles.box.measure();
  const [x, y] = [b.pageX + b.width / 2, b.pageY + b.height / 2];
  const before = ended();
  const stats = (globalThis as any).__lupineMp?.stats || { sent: 0, done: 0, ms: 0, max: 0 };
  const s0 = { ...stats };
  finger(`swipe ${px(x)} ${px(y)} ${px(x + 150)} ${px(y + 60)} 600`);
  check('the drag came', await until(() => ended() > before, 15000), true);
  await sleep(500);
  const a = handles.box.measure();
  check('the box is where the finger stopped', `${Math.round(a.pageX - b.pageX)} ${Math.round(a.pageY - b.pageY)}`, (s: string) => {
    const [dx, dy] = s.split(' ').map(Number);
    return Math.abs(dx - 150) <= 8 && Math.abs(dy - 60) <= 8;
  });
  const gaps = moves.slice(1).map((m, i) => m.at - moves[i].at);
  // the event's time has another clock (since boot): how much later than the quickest one each move came
  const raw = moves.map((m) => m.at - m.time);
  const late = raw.map((d) => d - Math.min(...raw));
  const [got, ms] = [stats.done - s0.done, stats.ms - s0.ms];
  const each = got ? Math.round(ms / got) : 0;
  console.log(`TEST info drag: ${moves.length} moves in ${moves.length ? moves[moves.length - 1].at - moves[0].at : 0} ms; between moves ${median(gaps)} ms (max ${Math.max(0, ...gaps)}); ${got} setData, each ${each} ms until the page had it; handlers later than the quickest by ${median(late)} ms (max ${Math.max(0, ...late)})`);
  check('moves while dragging', moves.length, (n: number) => n >= 10);
  check('a move is on the page within 50 ms (average)', each, (n: number) => n > 0 && n <= 50);

  // controlled fields that change what was typed: the field shows the changed text
  const type = async (id: string, keys: string[]) => {
    const f = handles[id].measure();
    finger(`tap ${px(f.pageX + f.width / 2)} ${px(f.pageY + f.height / 2)}`);
    await until(() => act(id, 'focused'), 8000);
    await sleep(800);
    for (const k of keys) {
      const n = typed[id].length;
      finger(`text ${k}`);
      await until(() => typed[id].length > n, 5000);
      await sleep(400);
    }
  };
  await type('digits', ['1', 'a', 'b', '2']);
  console.log(`TEST info digits typed: ${typed.digits.join(' | ')}`);
  // the field went back to "1" after a and after b: the next key gives "12"
  check('digits only: a refused key is gone from the field', typed.digits[typed.digits.length - 1], '12');
  check('digits only: the value', act('digits', 'text'), '12');
  await type('upper', ['a', 'b']);
  console.log(`TEST info upper typed: ${typed.upper.join(' | ')}`);
  check('upper case: the field shows it', typed.upper[typed.upper.length - 1], 'Ab');
  check('upper case: the value', act('upper', 'text'), 'AB');
  console.log('SHOT feel');
  await sleep(1500);
  console.log(`TEST RESULT ${failed ? 'FAILED' : 'PASSED'} ${passed} ok, ${failed} failed`);
};
main().catch((e) => console.log(`TEST RESULT FAILED ${e && (e.stack || e)}`));
