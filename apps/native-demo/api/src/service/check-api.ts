import fs from 'fs';
import path from 'path';
import { ServerResponse } from 'http';
import { Duplex } from 'stream';
import { apiCache, ApiRouter, MiniWebSocket, ServerRequest } from 'lupine.api';

// /api/check: what the checks of the gallery talk to (apps/native-demo/app/src/gallery/features.check.ts): pictures and
// a video that need a header, a font, an empty answer, and a WebSocket that answers with the frames that clients must
// understand (fragments, pings between them, a close with a reason). The files are copied to <app>_data/resources/check.

const pixels = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFUlEQVR4nGP4z8DAcACIGf7/f8AAABx6BJ6Y0hFiAAAAAElFTkSuQmCC', 'base64');
const resource = (name: string) => () => fs.readFileSync(path.join(apiCache.getAppData().dataPath, 'resources', 'check', name));
const files: { [name: string]: { type: string; data: () => Buffer; header?: boolean } } = {
  'picture.png': { type: 'image/png', data: () => pixels, header: true },
  'clip.mp4': { type: 'video/mp4', data: resource('test.mp4'), header: true },
  'blocks.ttf': { type: 'font/ttf', data: resource('blocks.ttf') },
};

const sendFile = async (req: ServerRequest, res: ServerResponse) => {
  const file = files[req.locals.urlParameters.get('name', '')];
  if (!file) return false;
  if (file.header && req.headers['x-session'] !== 'lupine') {
    res.writeHead(403).end();
    return true;
  }
  const data = file.data();
  const headers = { 'content-type': file.type, 'accept-ranges': 'bytes', 'cache-control': 'max-age=3600' };
  const range = /bytes=(\d+)-(\d*)/.exec(String(req.headers.range || ''));
  if (!range) {
    res.writeHead(200, { ...headers, 'content-length': data.length }).end(req.method === 'HEAD' ? undefined : data);
    return true;
  }
  const from = Number(range[1]);
  const to = Math.min(range[2] ? Number(range[2]) : data.length - 1, data.length - 1);
  if (from > to) {
    res.writeHead(416, { 'content-range': `bytes */${data.length}` }).end();
    return true;
  }
  res.writeHead(206, { ...headers, 'content-length': to - from + 1, 'content-range': `bytes ${from}-${to}/${data.length}` }).end(data.subarray(from, to + 1));
  return true;
};

// frames written as they are, for what MiniWebSocket doesn't send by itself (fragments)
const frame = (opcode: number, data: Buffer, fin = true) => {
  const n = data.length;
  const size = n < 126 ? Buffer.from([n]) : n < 65536 ? Buffer.from([126, n >> 8, n & 255]) : Buffer.from([127, 0, 0, 0, 0, n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255]);
  return Buffer.concat([Buffer.from([(fin ? 0x80 : 0) | opcode]), size, data]);
};
const text = (s: string, fin = true, opcode = 1) => frame(opcode, Buffer.from(s), fin);

// what a client sends: echoed, but these words ask for something
const commands: { [word: string]: (socket: Duplex) => void } = {
  bye: (socket) => ws.close(socket, 4001, 'done 你'),
  cut: (socket) => socket.destroy(),
  ping: (socket) => ws.ping(socket, Buffer.from('p')),
  ping0: (socket) => ws.ping(socket),
  parts: (socket) => ws.safeWrite(socket, Buffer.concat([text('one ', false), frame(9, Buffer.from('q')), text('two ', false, 0), text('three', true, 0)])),
  frag: (socket) => ws.safeWrite(socket, Buffer.concat([text('a ', false), text('b', true, 0)])),
  burst: (socket) => {
    ws.safeWrite(socket, Buffer.concat(Array.from({ length: 50 }, (_, i) => text(String(i)))));
    ws.close(socket, 1000);
  },
  // the start of a message, then a frame that says it has nearly 2^63 bytes
  huge: (socket) => ws.safeWrite(socket, Buffer.concat([frame(2, Buffer.from('12345'), false), Buffer.from([0x80, 127, 0x7f, 255, 255, 255, 255, 255, 255, 255]), Buffer.alloc(64)])),
  // the worker of the server (to see that several are used)
  pid: (socket) => ws.sendMessage(socket, `pid ${process.pid}`),
};
const ws = new MiniWebSocket(
  (msg, socket) => (commands[msg] ? commands[msg](socket) : ws.sendMessage(socket, msg)),
  undefined,
  {
    protocols: ['echo'],
    onBinary: (data, socket) => ws.sendBinary(socket, data),
    // the client answered a ping by itself
    onPong: (data, socket) => ws.sendMessage(socket, `pong ${data.toString()}`),
  }
);

export const checkApi = () => {
  const router = new ApiRouter();
  router.get('/empty', async (req, res) => (res.writeHead(204).end(), true));
  router.get('/length0', async (req, res) => (res.writeHead(200, { 'content-length': 0 }).end(), true));
  const hop = async (req: ServerRequest, res: ServerResponse) => (res.writeHead(302, { location: '/api/check/seen' }).end(), true);
  router.get('/hop', hop);
  router.post('/hop', hop);
  router.get('/seen', async (req, res) => (res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ cookie: req.headers.cookie, authorization: req.headers.authorization, method: req.method })), true));
  router.ws('/ws', async (req) => ws.accept(req));
  router.get('/:name', sendFile);
  return router;
};
