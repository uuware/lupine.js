/// <reference path="../../../../../packages/lupine.native.core/src/native-globals.d.ts" />
// The whiteboard against a running server (npm run dev in the repository): --define=SUITE=board. The app draws, the test
// is the other people (WebSockets of its own) in a room of its own.
import { runApp } from 'lupine.native.core/native';
import { App } from './app';
import { serverAddress, socketAddress } from '../server';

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

const room = `test-${Date.now()}`;
runApp(() => App({ room }));

/** somebody else at the board */
const person = (name: string) =>
  new Promise<{ ws: WebSocket; got: any[]; closed: Promise<string> }>((resolve) => {
    const ws = new WebSocket(socketAddress(`/api/board/ws/${room}?name=${name}`));
    const got: any[] = [];
    const closed = new Promise<string>((done) => (ws.onclose = (e) => done(`${e.code} ${e.reason}`)));
    ws.onmessage = (e) => got.push(JSON.parse(String(e.data)));
    ws.onopen = () => resolve({ ws, got, closed });
  });

const main = async () => {
  console.log(`TEST server ${serverAddress()} room ${room}`);
  check('online', await until(() => String(act('board-status', 'text')).includes(room)), true);
  check('alone', await until(() => act('board-members', 'text') === '1 here:'), true);

  const other = await person('Tester');
  check('the other is there', await until(() => act('board-members', 'text') === '2 here:'), true);
  check('the other is welcomed', await until(() => other.got.some((m) => m.t === 'welcome' && m.name === 'Tester')), true);

  // the app draws: the other sees the line while it is drawn, then the whole line
  const width = act('board-canvas', 'width') as number;
  const at = (type: string, x: number, y: number) => act('board-canvas', 'touch', `${type},${Date.now()},0|1,${x},${y},${x},${y}`);
  at('start', 20, 20);
  for (let i = 1; i <= 10; i++) {
    at('move', 20 + i * 10, 20 + i * 5);
    await sleep(30);
  }
  await sleep(150);
  check('lines while drawing', other.got.some((m) => m.t === 'move' && m.pts.length >= 2), true);
  at('end', 130, 80);
  check('the whole line', await until(() => other.got.some((m) => m.t === 'stroke' && m.stroke.pts.length === 24)), true);
  check('its position', Math.round(other.got.find((m) => m.t === 'stroke').stroke.pts[0] * width), 20);
  check('drawn here', act('board-count', 'text'), '1 strokes');

  // the other draws
  other.ws.send(JSON.stringify({ t: 'move', id: 'o-1', width: 4, pts: [0.5, 0.5, 0.6, 0.6] }));
  other.ws.send(JSON.stringify({ t: 'stroke', stroke: { id: 'o-1', width: 4, pts: [0.5, 0.5, 0.6, 0.6, 0.7, 0.6] } }));
  check('the line of the other', await until(() => act('board-count', 'text') === '2 strokes'), true);
  const saved = await (await fetch(`${serverAddress()}/api/board/${room}`)).json();
  check('kept by the server', saved.strokes.length, 2);

  // ten people at most
  const more = [];
  for (let i = 0; i < 8; i++) more.push(await person(`P${i}`));
  check('ten here', await until(() => act('board-members', 'text') === '10 here:'), true);
  const eleventh = new WebSocket(socketAddress(`/api/board/ws/${room}?name=late`));
  check('the eleventh', await new Promise<string>((done) => (eleventh.onclose = (e) => done(`${e.code} ${e.reason}`))), '4013 full');
  for (const p of more) p.ws.close();
  check('they left', await until(() => act('board-members', 'text') === '2 here:'), true);

  other.ws.send(JSON.stringify({ t: 'clear' }));
  check('cleared by the other', await until(() => act('board-count', 'text') === '0 strokes'), true);
  check('cleared on the server', (await (await fetch(`${serverAddress()}/api/board/${room}`)).json()).strokes.length, 0);
  other.ws.close();
  check('alone again', await until(() => act('board-members', 'text') === '1 here:'), true);
  console.log(`TEST RESULT ${failed ? 'FAILED' : 'PASSED'} ${passed} ok, ${failed} failed`);
};

main().catch((e) => console.log(`TEST RESULT FAILED ${e && e.stack}`));
