// WebSocket for Hermes. The connections are native: ws.open(id, url, protocols), ws.send(id, data), ws.close(id, code, reason).
// They answer with the event "ws": the text "id,open,protocol" "id,text,message" "id,error,message" "id,close,code,clean,reason"
// (the last one, always), or bytes: the id as u32 and a binary message.
import { services } from './app-services';

type Handler = ((e: any) => void) | null;

const sockets = new Map<number, Socket>();
// a reloaded app (lupine-native dev): the connections of the one before may still be there
let nextId = ((globalThis as any).__lupine?.idBase || 0) + 1;
let listening = false;

const onEvent = (p: string | ArrayBuffer) => {
  if (typeof p !== 'string') return sockets.get(new DataView(p).getUint32(0, true))?.emit('message', { data: p.slice(4) });
  const a = p.indexOf(',');
  const b = p.indexOf(',', a + 1);
  const id = Number(p.slice(0, a));
  const kind = p.slice(a + 1, b);
  const rest = p.slice(b + 1);
  const socket = sockets.get(id);
  if (!socket) return;
  if (kind === 'text') socket.emit('message', { data: rest });
  else if (kind === 'error') socket.emit('error', { message: rest });
  else if (kind === 'open') {
    socket.protocol = rest;
    socket.readyState = 1;
    socket.emit('open', {});
  } else if (kind === 'close') {
    const [code, clean] = rest.split(',', 2);
    sockets.delete(id);
    socket.readyState = 3;
    socket.emit('close', { code: Number(code), wasClean: clean === '1', reason: rest.slice(code.length + clean.length + 2) });
  }
};

class Socket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  readonly CONNECTING = 0;
  readonly OPEN = 1;
  readonly CLOSING = 2;
  readonly CLOSED = 3;
  readyState = 0;
  /** the only kind there is */
  binaryType = 'arraybuffer';
  readonly bufferedAmount = 0;
  readonly extensions = '';
  protocol = '';
  onopen: Handler = null;
  onmessage: Handler = null;
  onerror: Handler = null;
  onclose: Handler = null;
  private id = nextId++;
  private listeners: { [type: string]: Set<(e: any) => void> } = {};

  constructor(readonly url: string, protocols: string | string[] = []) {
    if (!/^wss?:\/\//i.test(url)) throw new SyntaxError(`not a WebSocket address: ${url}`);
    // (as a browser: each a token and only once; a line break would be a header of the request)
    const wanted = ([] as string[]).concat(protocols).map(String);
    if (wanted.some((p, i) => !/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(p) || wanted.indexOf(p) !== i)) throw new SyntaxError(`not the names of protocols: ${JSON.stringify(protocols).slice(0, 100)}`);
    if (!listening) services().on('ws', onEvent);
    listening = true;
    sockets.set(this.id, this);
    this.call('open', url.replace(/#.*$/, ''), wanted.join(', ')).catch((e) => {
      onEvent(`${this.id},error,${e.message}`);
      onEvent(`${this.id},close,1006,0,`);
    });
  }

  private call(name: string, ...args: any[]) {
    return services().call(`ws.${name}`, this.id, ...args);
  }

  send(data: string | ArrayBuffer | ArrayBufferView) {
    if (this.readyState === 0) throw new Error('the WebSocket is still connecting');
    if (this.readyState !== 1) return;
    const bytes = ArrayBuffer.isView(data) ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data;
    this.call('send', bytes instanceof ArrayBuffer ? bytes : String(bytes)).catch(() => {}); // the close event tells
  }

  close(code = 1000, reason = '') {
    if (code !== 1000 && !(code >= 3000 && code <= 4999)) throw new Error(`a WebSocket is closed with 1000 or 3000 - 4999, not ${code}`);
    if (new TextEncoder().encode(reason).length > 123) throw new SyntaxError('the reason is longer than 123 bytes');
    if (this.readyState >= 2) return;
    this.readyState = 2;
    this.call('close', code, reason).catch(() => {});
  }

  addEventListener(type: string, fn: (e: any) => void) {
    (this.listeners[type] = this.listeners[type] || new Set()).add(fn);
  }
  removeEventListener(type: string, fn: (e: any) => void) {
    this.listeners[type]?.delete(fn);
  }
  /** of the platform */
  emit(type: 'open' | 'message' | 'error' | 'close', fields: object) {
    const event = { type, target: this, currentTarget: this, ...fields };
    this[`on${type}`]?.(event);
    this.listeners[type]?.forEach((fn) => fn(event));
  }
}

const g = globalThis as any;
if (!g.WebSocket) g.WebSocket = Socket;
