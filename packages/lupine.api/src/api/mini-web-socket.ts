import { IncomingMessage } from 'http';
import { Duplex } from 'stream';
import crypto from 'crypto';
import { ServerRequest } from '../models/locals-props';

// The server side of WebSockets (RFC 6455): text and binary messages, fragments, ping/pong, close codes with reasons,
// subprotocols. One MiniWebSocket has many sockets (clients); the callbacks get the socket.
// https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API/Writing_WebSocket_servers

const WEBSOCKET_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MASK_KEY_BYTES_LENGTH = 4;
const OPCODE_CONTINUATION = 0x0;
const OPCODE_TEXT = 0x1;
const OPCODE_BINARY = 0x2;
const OPCODE_CLOSE = 0x8;
const OPCODE_PING = 0x9;
const OPCODE_PONG = 0xa;
// the pieces of one fragmented message (empty continuations add nothing to its size)
const MAX_FRAGMENTS = 10000;

export type MiniWebSocketMsgProps = (msg: string, socket: Duplex) => void;
export type MiniWebSocketCloseProps = (socket: Duplex, status: string, code?: number, reason?: string) => void;
export type MiniWebSocketOptions = {
  /** the subprotocols that the server speaks: the first that the client asks for is chosen (protocol(socket)) */
  protocols?: string[];
  onOpen?: (socket: Duplex, req: IncomingMessage) => void;
  /** binary messages; without it a binary message closes the socket (1003) */
  onBinary?: (data: Buffer, socket: Duplex) => void;
  /** a pong of the client (to a ping of the server) */
  onPong?: (data: Buffer, socket: Duplex) => void;
  /** the largest message (bytes), 10 MB */
  maxPayload?: number;
  /** a ping this often (ms); a socket that didn't answer the last one is closed. 0: none (the default) */
  pingInterval?: number;
  /** what may wait to be sent to a slow client (bytes) before it is dropped, 16 MB */
  maxBuffered?: number;
};

type SocketState = {
  closing: boolean; // a close frame was sent
  closed: boolean;
  alive: boolean;
  protocol: string;
  timer?: NodeJS.Timeout;
  closeTimer?: NodeJS.Timeout;
};

export class MiniWebSocket {
  clientRefreshFlag = Date.now();
  clients = new Set<Duplex>();
  private _onMessage: MiniWebSocketMsgProps;
  private _onClose?: MiniWebSocketCloseProps;
  private options: MiniWebSocketOptions;
  private states = new WeakMap<Duplex, SocketState>();

  constructor(onMessage: MiniWebSocketMsgProps, onClose?: MiniWebSocketCloseProps, options: MiniWebSocketOptions = {}) {
    this._onMessage = onMessage;
    this._onClose = onClose;
    this.options = options;
  }

  /** In a handler of api.ws: takes the socket of the request (true), or false when it isn't a valid WebSocket request. */
  public accept(req: ServerRequest): boolean {
    const upgrade = req.locals.upgrade;
    if (!upgrade || upgrade.accepted) return false;
    upgrade.accepted = true;
    upgrade.done?.();
    return this.handleUpgrade(req, upgrade.socket, upgrade.head);
  }

  /** the subprotocol chosen for the socket ('' when none) */
  public protocol(socket: Duplex) {
    return this.states.get(socket)?.protocol || '';
  }

  public handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): boolean {
    const key = req.headers['sec-websocket-key'];
    const upgrade = (req.headers.upgrade || '').toString().toLowerCase();
    const connection = (req.headers.connection || '').toString().toLowerCase();
    const version = (req.headers['sec-websocket-version'] || '13').toString();

    if (!key || upgrade !== 'websocket' || !connection.includes('upgrade')) {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return false;
    }
    if (version !== '13') {
      socket.write('HTTP/1.1 426 Upgrade Required\r\nSec-WebSocket-Version: 13\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return false;
    }

    const asked = (req.headers['sec-websocket-protocol'] || '')
      .toString()
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    const protocol = asked.find((p) => (this.options.protocols || []).includes(p)) || '';
    const state: SocketState = { closing: false, closed: false, alive: true, protocol };
    this.states.set(socket, state);
    this.clients.add(socket);

    const cleanup = (status: string, code?: number, reason?: string) => {
      if (state.closed) return;
      state.closed = true;
      clearInterval(state.timer);
      clearTimeout(state.closeTimer);
      this.clients.delete(socket);
      if (!socket.destroyed) socket.destroy();
      if (this._onClose) {
        try {
          this._onClose(socket, status, code, reason);
        } catch {}
      }
    };
    socket.on('close', () => cleanup('close', 1006));
    socket.on('error', () => cleanup('error', 1006));
    socket.on('end', () => cleanup('end', 1006));
    (socket as any).setNoDelay?.(true);
    (socket as any).setTimeout?.(0);
    socket.write(this.handleHeaders(key.toString(), protocol));

    const maxPayload = this.options.maxPayload || 10 * 1024 * 1024;
    const fail = (code: number, status: string) => {
      this.sendClose(socket, code);
      cleanup(status, code);
    };
    let buffer: Buffer = head && head.length ? Buffer.from(head) : Buffer.alloc(0);
    // the chunks that came after buffer: joined when there are the bytes that parseFrames waits for (want), not at every
    // chunk, which copied a big frame again for each piece of it
    let pending: Buffer[] = [];
    let pendingSize = 0;
    let want = 2;
    let fragments: { opcode: number; parts: Buffer[]; size: number } | null = null;

    const message = (opcode: number, data: Buffer) => {
      if (opcode === OPCODE_TEXT) {
        let text: string;
        try {
          text = new TextDecoder('utf-8', { fatal: true }).decode(data);
        } catch {
          fail(1007, 'invalid utf-8');
          return false;
        }
        try {
          this._onMessage(text, socket);
        } catch {}
      } else if (this.options.onBinary) {
        try {
          this.options.onBinary(data, socket);
        } catch {}
      } else {
        fail(1003, 'unsupported binary');
        return false;
      }
      return true;
    };

    const parseFrames = () => {
      while (!state.closed) {
        if (buffer.length < 2) return void (want = 2);
        const fin = (buffer[0] & 0x80) !== 0;
        const rsv = buffer[0] & 0x70;
        const opcode = buffer[0] & 0x0f;
        const masked = (buffer[1] & 0x80) !== 0;
        let payloadLen = buffer[1] & 0x7f;
        let offset = 2;

        // no extensions (RSV), clients must mask
        if (rsv !== 0 || !masked) return fail(1002, 'protocol error');
        const control = opcode >= 0x8;
        if (control && (!fin || payloadLen > 125)) return fail(1002, 'protocol error');
        if (![OPCODE_CONTINUATION, OPCODE_TEXT, OPCODE_BINARY, OPCODE_CLOSE, OPCODE_PING, OPCODE_PONG].includes(opcode)) {
          return fail(1002, 'unknown opcode');
        }

        if (payloadLen === 126) {
          if (buffer.length < offset + 2) return void (want = offset + 2);
          payloadLen = buffer.readUInt16BE(offset);
          offset += 2;
        } else if (payloadLen === 127) {
          if (buffer.length < offset + 8) return void (want = offset + 8);
          const high32 = buffer.readUInt32BE(offset);
          const low32 = buffer.readUInt32BE(offset + 4);
          if (high32 !== 0 || low32 > maxPayload) return fail(1009, 'Payload too large');
          payloadLen = low32;
          offset += 8;
        }
        if (payloadLen + (fragments ? fragments.size : 0) > maxPayload) return fail(1009, 'Payload too large');

        const needed = offset + MASK_KEY_BYTES_LENGTH + payloadLen;
        if (buffer.length < needed) return void (want = needed);
        const maskKey = buffer.subarray(offset, offset + MASK_KEY_BYTES_LENGTH);
        offset += MASK_KEY_BYTES_LENGTH;
        const payload = Buffer.from(buffer.subarray(offset, offset + payloadLen));
        for (let i = 0; i < payload.length; i++) payload[i] ^= maskKey[i % MASK_KEY_BYTES_LENGTH];
        buffer = buffer.subarray(needed);

        switch (opcode) {
          case OPCODE_TEXT:
          case OPCODE_BINARY:
            if (fragments) return fail(1002, 'expected a continuation');
            if (fin) {
              if (!message(opcode, payload)) return;
            } else fragments = { opcode, parts: [payload], size: payload.length };
            break;
          case OPCODE_CONTINUATION:
            if (!fragments) return fail(1002, 'unexpected continuation');
            if (fragments.parts.length >= MAX_FRAGMENTS) return fail(1009, 'too many fragments');
            fragments.parts.push(payload);
            fragments.size += payload.length;
            if (fin) {
              const whole = fragments;
              fragments = null;
              if (!message(whole.opcode, Buffer.concat(whole.parts, whole.size))) return;
            }
            break;
          case OPCODE_PING:
            this.safeWrite(socket, this.encodeFrame(payload, OPCODE_PONG));
            break;
          case OPCODE_PONG:
            if (this.options.onPong) {
              try {
                this.options.onPong(payload, socket);
              } catch {}
            }
            break;
          case OPCODE_CLOSE: {
            const code = payload.length >= 2 ? payload.readUInt16BE(0) : 1005;
            const reason = payload.length > 2 ? payload.subarray(2).toString('utf8') : '';
            // answer it (when the server didn't begin), then the client closes the TCP connection
            if (!state.closing) this.sendClose(socket, code === 1005 ? 1000 : code, reason);
            state.closing = true;
            try {
              socket.end();
            } catch {}
            cleanup('close', code, reason);
            return;
          }
        }
      }
    };
    socket.on('data', (chunk: Buffer) => {
      state.alive = true;
      if (state.closed) return;
      if (buffer.length + pendingSize + chunk.length < want) {
        pending.push(chunk);
        pendingSize += chunk.length;
        return;
      }
      buffer = buffer.length || pending.length ? Buffer.concat([buffer, ...pending, chunk]) : chunk;
      pending = [];
      pendingSize = 0;
      parseFrames();
    });

    if (this.options.pingInterval) {
      state.timer = setInterval(() => {
        if (!state.alive) return cleanup('no answer to ping', 1006);
        state.alive = false;
        this.safeWrite(socket, this.encodeFrame(Buffer.alloc(0), OPCODE_PING));
      }, this.options.pingInterval);
      state.timer.unref?.();
    }

    if (this.options.onOpen) {
      try {
        this.options.onOpen(socket, req);
      } catch {}
    }
    if (buffer.length) parseFrames();
    return true;
  }

  private handleHeaders(key: string, protocol = '') {
    const acceptKey = crypto
      .createHash('sha1')
      .update(key + WEBSOCKET_GUID)
      .digest('base64');
    const headers = ['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Accept: ${acceptKey}`];
    if (protocol) headers.push(`Sec-WebSocket-Protocol: ${protocol}`);
    return headers.join('\r\n') + '\r\n\r\n';
  }

  public broadcast(msg: string) {
    const frame = this.encodeFrame(Buffer.from(msg), OPCODE_TEXT);
    for (const socket of this.clients) this.safeWrite(socket, frame);
  }
  public sendMessage(socket: Duplex, msg: string) {
    this.safeWrite(socket, this.encodeFrame(Buffer.from(msg), OPCODE_TEXT));
  }
  public sendBinary(socket: Duplex, data: Buffer) {
    this.safeWrite(socket, this.encodeFrame(data, OPCODE_BINARY));
  }
  public ping(socket: Duplex, data: Buffer = Buffer.alloc(0)) {
    this.safeWrite(socket, this.encodeFrame(data, OPCODE_PING));
  }

  encodeFrame(payload: Buffer, opcode: number) {
    const len = payload.length;
    if (len <= 125) return Buffer.concat([Buffer.from([0x80 | opcode, len]), payload]);
    if (len < 0x10000) {
      const header = Buffer.allocUnsafe(4);
      header[0] = 0x80 | opcode;
      header[1] = 126;
      header.writeUInt16BE(len, 2);
      return Buffer.concat([header, payload]);
    }
    const header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeUInt32BE(Math.floor(len / 0x100000000), 2);
    header.writeUInt32BE(len >>> 0, 6);
    return Buffer.concat([header, payload]);
  }

  sendClose(socket: Duplex, code = 1000, reason = '') {
    const state = this.states.get(socket);
    if (state) {
      if (state.closing) return;
      state.closing = true;
    }
    let text: Buffer = Buffer.from(reason);
    if (text.length > 123) text = text.subarray(0, 123);
    const payload = Buffer.allocUnsafe(2 + text.length);
    payload.writeUInt16BE(code, 0);
    text.copy(payload, 2);
    this.safeWrite(socket, this.encodeFrame(payload, OPCODE_CLOSE));
  }

  safeWrite(socket: Duplex, data: Buffer) {
    try {
      if (socket.destroyed) return;
      // a client that doesn't read: drop it rather than keep everything for it
      if (socket.writableLength > (this.options.maxBuffered || 16 * 1024 * 1024)) {
        socket.destroy();
        return;
      }
      socket.write(data);
    } catch {
      // ignore
    }
  }

  /** Closes it with a code: 1000 normal, 1001 going away, 1008 policy, 1011 error, 4000-4999 the app's (Apple's client reports codes from 1012 to 3999 as 1005). */
  close(socket: Duplex, code = 1000, reason = '') {
    const state = this.states.get(socket);
    this.sendClose(socket, code, reason);
    // the client answers with a close frame; one that doesn't is cut
    const timer = setTimeout(() => {
      if (!socket.destroyed) socket.destroy();
    }, 1000);
    timer.unref?.();
    if (state) state.closeTimer = timer;
  }

  closeAll(code = 1000, reason = '') {
    for (const s of this.clients) this.close(s, code, reason);
  }
}
