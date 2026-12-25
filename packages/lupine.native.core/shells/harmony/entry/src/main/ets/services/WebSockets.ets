import { BusinessError } from '@kit.BasicServicesKit';
import { webSocket } from '@kit.NetworkKit';
import native from 'libentry.so';

// WebSocket of the app (src/websocket.ts): what happens goes back as the event "ws" of the app: "id,open,protocol",
// "id,text,message", "id,error,message", "id,close,code,clean,reason" (the last one, always) or bytes: the id as u32 and
// a binary message.

class Connection {
  id: number;
  socket: webSocket.WebSocket = webSocket.createWebSocket();
  protocol: string = '';
  // open, but the header with the protocol has not come yet (the two events come in any order)
  waiting: boolean = false;
  opened: boolean = false;
  ended: boolean = false;
  // what the app closed it with
  closing: boolean = false;
  code: number = 1005;
  reason: string = '';

  constructor(id: number) {
    this.id = id;
  }
}

function say(id: number, what: string): void {
  native.webEvent(0, 'ws', `${id},${what}`);
}

// the value of a header, whose name may come in any case
function headerOf(headers: webSocket.ResponseHeaders, name: string): string {
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === name) return String((headers as Record<string, Object>)[key] ?? '').trim();
  }
  return '';
}

export class WebSockets {
  private list: Map<number, Connection> = new Map();

  open(id: number, url: string, protocols: string): void {
    const c = new Connection(id);
    this.list.set(id, c);
    const s = c.socket;
    s.on('headerReceive', (headers: webSocket.ResponseHeaders) => {
      c.protocol = headerOf(headers, 'sec-websocket-protocol');
      if (c.waiting) this.opened(c);
    });
    s.on('open', () => {
      if (!protocols || c.protocol) return this.opened(c);
      c.waiting = true;
      setTimeout(() => this.opened(c), 200);
    });
    s.on('message', (e, data: string | ArrayBuffer) => {
      if (c.ended) return;
      this.opened(c);
      if (typeof data === 'string') return say(id, `text,${data}`);
      const all = new Uint8Array(4 + data.byteLength);
      new DataView(all.buffer).setUint32(0, id, true);
      all.set(new Uint8Array(data), 4);
      native.webEvent(0, 'ws', all.buffer as ArrayBuffer);
    });
    s.on('close', (e, r) => {
      const code = r && r.code ? r.code : 1006;
      // it says 1000 for any code that the app closes it with, and has words of its own where there is no reason
      if (c.closing && code !== 1006) return this.end(c, c.code, true, c.reason);
      this.end(c, code, code !== 1006, r && r.reason && r.reason !== 'The link is down' && r.reason !== 'CLOSE_NORMAL' ? r.reason : '');
    });
    s.on('error', (e: BusinessError) => this.failed(c, e));
    const options: webSocket.WebSocketRequestOptions = {};
    if (protocols) options.protocol = protocols;
    s.connect(url, options).catch((e: BusinessError) => this.failed(c, e));
  }

  async send(id: number, data: string | ArrayBuffer): Promise<null> {
    await this.list.get(id)?.socket.send(data);
    return null;
  }

  async close(id: number, code: number, reason: string): Promise<null> {
    const c = this.list.get(id);
    if (!c || c.closing) return null;
    c.closing = true;
    c.code = code;
    c.reason = reason;
    // the other side may never answer, or it was not open yet
    setTimeout(() => this.end(c, 1006, false, ''), c.opened ? 5000 : 0);
    await c.socket.close({ code: code, reason: reason }).catch(() => false);
    return null;
  }

  private opened(c: Connection): void {
    if (c.opened || c.ended) return;
    c.opened = true;
    say(c.id, `open,${c.protocol}`);
  }

  private failed(c: Connection, e: BusinessError): void {
    if (c.ended) return;
    say(c.id, `error,${e && e.message ? e.message : 'the connection failed'}`);
    this.end(c, 1006, false, '');
  }

  private end(c: Connection, code: number, clean: boolean, reason: string): void {
    if (c.ended) return;
    c.ended = true;
    this.list.delete(c.id);
    say(c.id, `close,${code},${clean ? 1 : 0},${reason}`);
    // (a connection that is not closed keeps its thread)
    c.socket.close().catch(() => false);
  }
}
