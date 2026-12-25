import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import { AddressInfo } from 'net';
import { PassThrough } from 'stream';
import { WebServer } from './web-server';
import { getLongPollCount, getRequestCount } from './web-listener';
import { HostToPath } from './host-to-path';
import { appCache } from './app-cache';
import { getRealtimeWorker } from './realtime';
import { AppCacheGlobal, AppCacheKeys, setAppCache, ServerRequest } from '../models';
import { ApiRouter } from '../api/api-router';
import { asyncLocalStorage } from '../api/async-storage';
import { apiCache } from '../api/api-cache';
import { MiniWebSocket } from '../api/mini-web-socket';
import { WsRooms } from '../api/ws-rooms';

// The WebSockets of an app (api.ws) through a real server, with the client of Node.

process.env.WS_MAX_PER_IP = '6';
const APP = 'ws-app';
let port = 0;
let server: http.Server;

const open = (path: string, protocols?: string[]) =>
  new Promise<WebSocket>((resolve, reject) => {
    const ws = new WebSocket(`ws://localhost:${port}${path}`, protocols);
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => resolve(ws);
    ws.onerror = () => reject(new Error('failed'));
  });
const next = (ws: WebSocket) => new Promise<any>((resolve) => ws.addEventListener('message', (e) => resolve(e.data), { once: true }));
const closed = (ws: WebSocket) => new Promise<{ code: number; reason: string }>((resolve) => ws.addEventListener('close', (e) => resolve({ code: e.code, reason: e.reason }), { once: true }));
/** the status of an upgrade request that is refused */
const status = (path: string, headers: { [name: string]: string } = {}) =>
  new Promise<number>((resolve, reject) => {
    const req = http.request({
      port,
      path,
      headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==', 'Sec-WebSocket-Version': '13', ...headers },
    });
    req.on('response', (res) => {
      res.resume();
      resolve(res.statusCode || 0);
    });
    req.on('upgrade', (res, socket) => {
      socket.destroy();
      resolve(101);
    });
    req.on('error', reject);
    req.end();
  });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const echo = new MiniWebSocket(
  (msg, socket) => {
    if (msg === 'bye') echo.close(socket, 4001, 'done 你');
    else echo.sendMessage(socket, msg);
  },
  undefined,
  { protocols: ['echo'], onBinary: (data, socket) => echo.sendBinary(socket, data) }
);
const board = new WsRooms('board', {
  maxPerRoom: 2,
  onMessage: (client, text) => board.publish(client.room, `${client.info.name}:${text}`, client),
  onMembers: (_room, members) => JSON.stringify({ members: members.map((m) => m.info?.name) }),
});

before(async () => {
  setAppCache(appCache);
  appCache.set(AppCacheGlobal, AppCacheKeys.REALTIME, getRealtimeWorker());
  apiCache.set(apiCache.KEYS.APP_DATA, { appName: APP });
  HostToPath.setHostToPathList([{ hosts: ['localhost'], appName: APP, webPath: '/tmp', dataPath: '/tmp', apiPath: '', dbConfig: { type: 'none' } as any }]);

  const router = new ApiRouter();
  router.ws('/api/echo', async (req: ServerRequest) => echo.accept(req));
  router.ws('/api/board/:room', async (req: ServerRequest) => {
    return !!(await board.join(req, req.locals.urlParameters.get('room', ''), { name: req.locals.query.get('name') }));
  });
  const secret = new ApiRouter();
  secret.setFilter(async (req, res) => {
    res.writeHead(401, { 'Content-Type': 'text/plain' });
    res.end('sign in');
    return true;
  });
  secret.ws('/ws', async (req: ServerRequest) => echo.accept(req));
  router.use('/api/secret', secret);
  // a check before the router of a use(): for WebSockets too
  const members = new ApiRouter();
  members.ws('/ws', async (req: ServerRequest) => echo.accept(req));
  router.use(
    '/api/members',
    async (req, res) => {
      if (req.headers.cookie) return false;
      res.writeHead(401, { 'Content-Type': 'text/plain' });
      res.end('sign in');
      return true;
    },
    members
  );
  router.get('/api/wait', async (req, res) => {
    const before = getRequestCount();
    const ok = req.locals.longPoll!();
    res.end(JSON.stringify([ok, before - getRequestCount(), getLongPollCount()]));
    return true;
  });
  router.use('*', async (req, res) => {
    res.end('a page'); // HTTP only
    return true;
  });
  appCache.set(APP, AppCacheKeys.API_MODULE, {
    processApi: (store: any, url: string, req: any, res: any) => asyncLocalStorage.run(store, () => router.handleRequest(url, req, res)),
    processUpgrade: (store: any, url: string, req: any, res: any) => asyncLocalStorage.run(store, () => router.handleRequest(url, req, res)),
  });

  server = new WebServer().startHttp(0, '127.0.0.1') as http.Server;
  await new Promise((r) => server.once('listening', r));
  port = (server.address() as AddressInfo).port;
});
after(() => {
  board.closeAll();
  echo.closeAll();
  server.closeAllConnections();
  server.close();
});

describe('WebSockets of an app', () => {
  it('echoes text, long text and binary, with the subprotocol', async () => {
    const ws = await open('/api/echo', ['other', 'echo']);
    assert.equal(ws.protocol, 'echo');
    ws.send('hi 你');
    assert.equal(await next(ws), 'hi 你');
    const long = 'x'.repeat(70000);
    ws.send(long);
    assert.equal(await next(ws), long);
    ws.send(new Uint8Array([1, 2, 255]));
    assert.deepEqual([...new Uint8Array(await next(ws))], [1, 2, 255]);
    const end = closed(ws);
    ws.send('bye');
    assert.deepEqual(await end, { code: 4001, reason: 'done 你' });
  });

  it('a long poll gives its place among the requests back; early answers have the security headers', async () => {
    const r = await fetch(`http://localhost:${port}/api/wait`);
    assert.deepEqual(await r.json(), [true, 1, 1]);
    await wait(20);
    assert.equal(getLongPollCount(), 0);
    assert.equal(getRequestCount(), 0);
    const unknown = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(unknown.status, 404);
    assert.equal(unknown.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.match(unknown.headers.get('content-security-policy') || '', /frame-ancestors 'self'/);
  });

  it('refuses unknown paths, foreign sites and filters with HTTP', async () => {
    assert.equal(await status('/api/none'), 404);
    assert.equal(await status('/api/echo', { Origin: 'http://evil.example' }), 403);
    assert.equal(await status('/api/echo', { Origin: `http://localhost:${port}` }), 101);
    assert.equal(await status('/api/secret/ws'), 401);
    assert.equal(await status('/api/members/ws'), 401);
    assert.equal(await status('/api/members/ws', { Cookie: 'a=1' }), 101);
    assert.equal(await status('/api/echo', { 'Sec-WebSocket-Version': '8' }), 426);
  });

  it('keeps api.ws away from HTTP requests', async () => {
    const res = await fetch(`http://localhost:${port}/api/echo`);
    assert.equal(await res.text(), 'a page');
  });

  it('relays rooms to the others, tells the members, and refuses a full room', async () => {
    const a = await open('/api/board/r1?name=A');
    const aMembers = next(a);
    assert.deepEqual(JSON.parse(await aMembers), { members: ['A'] });
    const b = await open('/api/board/r1?name=B');
    assert.deepEqual(JSON.parse(await next(b)), { members: ['A', 'B'] });
    assert.deepEqual(JSON.parse(await next(a)), { members: ['A', 'B'] });

    const c = new WebSocket(`ws://localhost:${port}/api/board/r1?name=C`);
    assert.deepEqual(await closed(c), { code: 4013, reason: 'full' });

    const other = await open('/api/board/r2?name=D');
    assert.deepEqual(JSON.parse(await next(other)), { members: ['D'] });
    let otherGot = '';
    other.onmessage = (e) => (otherGot = e.data);
    let aGot = '';
    const bGets = next(b);
    a.onmessage = (e) => (aGot = e.data);
    a.send('line 1');
    assert.equal(await bGets, 'A:line 1');
    await wait(50);
    assert.equal(aGot, '', 'not to the sender');
    assert.equal(otherGot, '', 'not to another room');

    const aGets = next(a);
    b.close();
    assert.deepEqual(JSON.parse(await aGets), { members: ['A'] });
    assert.deepEqual(await board.members('r1'), [{ id: (await board.members('r1'))[0].id, info: { name: 'A' } }]);
    a.close();
    other.close();
    await wait(50);
  });

  it('limits the sockets from one address', async () => {
    const list = await Promise.all([1, 2, 3, 4, 5, 6].map(() => open('/api/echo')));
    assert.equal(await status('/api/echo'), 503);
    list.forEach((ws) => ws.close());
    await wait(100);
    assert.equal(await status('/api/echo'), 101);
  });
});

describe('MiniWebSocket frames', () => {
  const frame = (opcode: number, fin: boolean, text: string) => {
    const payload = Buffer.from(text);
    const mask = Buffer.from([1, 2, 3, 4]);
    const masked = Buffer.from(payload.map((b, i) => b ^ mask[i % 4]));
    return Buffer.concat([Buffer.from([(fin ? 0x80 : 0) | opcode, 0x80 | payload.length]), mask, masked]);
  };
  const connect = (ws: MiniWebSocket) => {
    const socket = new PassThrough() as any;
    const written: Buffer[] = [];
    socket.write = (chunk: any) => (written.push(Buffer.from(chunk)), true);
    ws.handleUpgrade({ headers: { 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', upgrade: 'websocket', connection: 'Upgrade' } } as any, socket, Buffer.alloc(0));
    return { socket, written };
  };

  it('joins fragments, with a ping between them', () => {
    const got: string[] = [];
    const ws = new MiniWebSocket((msg) => got.push(msg));
    const { socket, written } = connect(ws);
    socket.emit('data', Buffer.concat([frame(0x1, false, 'Hel'), frame(0x9, true, 'p')]));
    socket.emit('data', frame(0x0, true, 'lo'));
    assert.deepEqual(got, ['Hello']);
    assert.deepEqual([...written[written.length - 1]], [0x8a, 1, 'p'.charCodeAt(0)], 'pong');
  });

  it('closes on broken utf-8 and on a continuation without a start', () => {
    const closes: number[] = [];
    const ws = new MiniWebSocket(() => {}, (_s, _status, code) => closes.push(code!));
    const one = connect(ws);
    const bad = Buffer.concat([Buffer.from([0x81, 0x81, 0, 0, 0, 0]), Buffer.from([0xff])]);
    one.socket.emit('data', bad);
    const two = connect(ws);
    two.socket.emit('data', frame(0x0, true, 'x'));
    assert.deepEqual(closes, [1007, 1002]);
    assert.equal(ws.clients.size, 0);
  });

  it('a big frame in small chunks is joined once; endless empty fragments close', () => {
    const got: Buffer[] = [];
    const closes: number[] = [];
    const ws = new MiniWebSocket(() => {}, (_s, _status, code) => closes.push(code!), { onBinary: (data) => got.push(data) });
    const { socket } = connect(ws);
    const payload = Buffer.alloc(4 * 1024 * 1024, 7);
    const mask = Buffer.from([1, 2, 3, 4]);
    const head = Buffer.from([0x82, 0x80 | 127, 0, 0, 0, 0, 0, 0, 0, 0]);
    head.writeUInt32BE(payload.length, 6);
    const whole = Buffer.concat([head, mask, Buffer.from(payload.map((b, i) => b ^ mask[i % 4]))]);
    const started = Date.now();
    for (let i = 0; i < whole.length; i += 512) socket.emit('data', whole.subarray(i, i + 512));
    const took = Date.now() - started;
    assert.equal(got.length, 1);
    assert.ok(got[0].equals(payload));
    assert.ok(took < 1500, `took ${took} ms`);

    // a start and empty continuations without an end: 6 bytes each, never a size
    socket.emit('data', frame(0x2, false, 'a'));
    const empty = frame(0x0, false, '');
    socket.emit('data', Buffer.concat(Array.from({ length: 10001 }, () => empty)));
    assert.deepEqual(closes, [1009]);
  });
});
