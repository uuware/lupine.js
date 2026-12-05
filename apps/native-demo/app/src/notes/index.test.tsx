/// <reference path="../../../../../packages/lupine.native.core/src/native-globals.d.ts" />
// The notes against a running server (npm run dev in the repository): --define=SUITE=notes, and for another address
// than that of src/notes/api.ts --define=SERVER=http://...
import { runApp } from 'lupine.native.core/native';
import { App } from './app';
import { serverAddress } from './api';

const native = globalThis.__lupine;
const act = (id: string, action: string, arg?: unknown) => native.test!(id, action, arg);
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const until = async (ok: () => boolean, ms = 5000) => {
  for (let t = 0; t < ms && !ok(); t += 100) await sleep(100);
  return ok();
};

let passed = 0;
let failed = 0;
const check = (name: string, actual: unknown, expected: unknown) => {
  const ok = actual === expected;
  if (ok) passed++;
  else failed++;
  console.log(`TEST ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` -> ${actual}, expected ${expected}`}`);
};

runApp(App);

const main = async () => {
  console.log(`TEST server ${serverAddress()}`);
  await until(() => act('note-text', 'width') > 0);
  // loaded: either notes or an empty list, and no error
  await sleep(1500);
  const error = () => act('note-error', 'text') ?? '<missing>';
  check('no error after loading', error(), '<missing>');
  const text = `from ${Date.now()}`;
  act('note-text', 'focus');
  await sleep(200);
  act('note-text', 'type', text);
  await until(() => act('note-add', 'enabled') === true);
  act('note-add', 'click');
  check('added and shown first', await until(() => act('note-first', 'text') === text), true);
  act('note-delete', 'click');
  check('deleted', await until(() => act('note-first', 'text') !== text), true);
  check('no error', error(), '<missing>');
  console.log(`TEST RESULT ${failed ? 'FAILED' : 'PASSED'} ${passed} ok, ${failed} failed`);
};

main().catch((e) => console.log(`TEST RESULT FAILED ${e && e.stack}`));
