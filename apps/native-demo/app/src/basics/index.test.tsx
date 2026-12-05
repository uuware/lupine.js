/// <reference path="../../../../../packages/lupine.native.core/src/native-globals.d.ts" />
// Runs the demo inside a native shell built with --test, drives the real controls and reads them back.
import { Platform } from 'lupine.native.core';
import { runApp } from 'lupine.native.core/native';
import { App } from './app';

const native = globalThis.__lupine;
const act = (id: string, action: string, arg?: unknown) => native.test!(id, action, arg);
const text = (id: string) => act(id, 'text');
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

let passed = 0;
let failed = 0;
const check = (name: string, actual: unknown, expected: unknown) => {
  const ok = typeof expected === 'function' ? expected(actual) : actual === expected;
  if (ok) passed++;
  else failed++;
  console.log(`TEST ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` -> ${actual}${typeof expected === 'function' ? '' : `, expected ${expected}`}`}`);
};

const started = Date.now();
runApp(App);
console.log(`TEST mounted in ${Date.now() - started} ms`);

const main = async () => {
  // the first layout, at most 10 seconds
  for (let i = 0; i < 100 && !(act('name', 'width') > 0); i++) await sleep(100);
  await sleep(300);
  // engine
  const fns: (() => number)[] = [];
  for (let i = 0; i < 3; i++) fns.push(() => i);
  check('block scoping', fns.map((f) => f()).join(), '0,1,2');

  // signal -> control
  check('title', text('title'), `Lupine on ${Platform.OS}`);
  check('initial text', text('count'), 'Count: 0');
  check('reset is disabled', act('reset', 'enabled'), false);
  check('click', act('inc', 'click'), true);
  act('inc', 'click');
  act('inc', 'click');
  check('text after 3 clicks', text('count'), 'Count: 3');
  check('memo', text('double'), 'Double: 6');
  check('reset is enabled', act('reset', 'enabled'), true);
  act('reset', 'click');
  check('reset', text('count'), 'Count: 0');

  // controlled input
  act('name', 'focus');
  await sleep(200);
  check('focused', act('name', 'focused'), true);
  act('name', 'type', 'lupin');
  check('upper case', text('name'), 'LUPIN');
  check('echo', text('hello'), 'Hello LUPIN');
  act('name', 'caret', 2);
  act('name', 'type', 'x');
  check('caret stays in the middle', `${text('name')} ${act('name', 'caret')}`, 'LUXPIN 3');

  // list: rows move, focus elsewhere is kept
  const rowsBefore = act('add', 'y');
  act('rotate', 'click');
  act('add', 'click');
  await sleep(100);
  check('focus survives list changes', act('name', 'focused'), true);
  check('layout: buttons do not move', act('add', 'y'), rowsBefore);

  // timer + Show + cleanup
  await sleep(1100);
  check('clock is running', text('clock'), (t: string) => /^Seconds: [1-9]/.test(t));
  act('switch', 'toggle');
  await sleep(100);
  check('switch', act('switch', 'value'), false);
  check('clock removed', text('clock'), '<missing>');
  check('fallback shown', text('off'), 'The clock is off');

  // layout
  check('layout: count has a size', act('count', 'width') > 50 && act('count', 'height') > 10, true);
  check('layout: buttons side by side', act('reset', 'x') >= act('inc', 'x') + act('inc', 'width'), true);

  // speed
  const t = Date.now();
  for (let i = 0; i < 500; i++) act('inc', 'click');
  console.log(`TEST 500 clicks (event -> signal -> 4 native updates): ${Date.now() - t} ms`);
  check('500 clicks', text('count'), 'Count: 500');
  await sleep(1000);
  check('longer text is completely visible', ['title', 'count', 'double', 'hello', 'off'].filter((id) => act(id, 'fits') !== true).join(), '');
  if (Platform.OS === 'macos' || Platform.OS === 'windows') act('', 'screenshot', 'lupine-test.png');
  console.log(`TEST RESULT ${failed ? 'FAILED' : 'PASSED'} ${passed} ok, ${failed} failed`);
};

main().catch((e) => console.log(`TEST RESULT FAILED ${e && e.stack}`));
