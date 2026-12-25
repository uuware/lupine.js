import { EventEmitter } from 'events';
import { STATUS_CODES } from 'http';
import { Duplex } from 'stream';

/**
 * The res of a WebSocket request (upgrade) while the router looks for its api.ws: there is no ServerResponse, only the
 * socket. What a filter or a 404 answers is written to the socket as a plain HTTP response, then the socket is closed.
 * When a MiniWebSocket accepts the socket, it is ended here (writableEnded), so the router stops.
 */
export class UpgradeResponse extends EventEmitter {
  statusCode = 200;
  statusMessage = '';
  headersSent = false;
  writableEnded = false;
  private headers: { [name: string]: number | string | string[] } = {};
  private chunks: Buffer[] = [];

  constructor(public socket: Duplex) {
    super();
  }

  get writable() {
    return !this.writableEnded && !this.socket.destroyed;
  }
  get destroyed() {
    return this.socket.destroyed;
  }
  /** the socket is a WebSocket now */
  accepted() {
    this.headersSent = true;
    this.writableEnded = true;
  }

  setHeader(name: string, value: number | string | string[]) {
    // as node's own response: a line break would start another header, or the body
    for (const v of [name, ...(Array.isArray(value) ? value : [value])]) {
      if (/[\r\n\0]/.test(String(v))) throw new TypeError(`Invalid character in header ${JSON.stringify(name)}`);
    }
    this.headers[name.toLowerCase()] = value;
    return this;
  }
  getHeader(name: string) {
    return this.headers[name.toLowerCase()];
  }
  getHeaders() {
    return { ...this.headers };
  }
  hasHeader(name: string) {
    return name.toLowerCase() in this.headers;
  }
  removeHeader(name: string) {
    delete this.headers[name.toLowerCase()];
  }
  writeHead(statusCode: number, message?: string | object, headers?: object) {
    if (typeof message === 'object') {
      headers = message;
      message = undefined;
    }
    this.statusCode = statusCode;
    if (message) this.statusMessage = message.replace(/[\r\n\0]+/g, ' ');
    for (const [name, value] of Object.entries(headers || {})) this.setHeader(name, value);
    return this;
  }
  flushHeaders() {}
  write(chunk: string | Buffer, ...rest: any[]) {
    if (this.writableEnded) return false;
    if (chunk !== undefined && chunk !== null) this.chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    const callback = rest.find((r) => typeof r === 'function');
    if (callback) callback();
    return true;
  }
  end(chunk?: string | Buffer | (() => void), ...rest: any[]): this {
    if (typeof chunk === 'function') return this.end(undefined, chunk);
    if (this.writableEnded) return this;
    if (chunk !== undefined && chunk !== null) this.write(chunk);
    this.writableEnded = true;
    this.headersSent = true;
    const body = Buffer.concat(this.chunks);
    const lines = [`HTTP/1.1 ${this.statusCode} ${this.statusMessage || STATUS_CODES[this.statusCode] || ''}`];
    for (const [name, value] of Object.entries(this.headers)) {
      if (name === 'content-length' || name === 'connection') continue;
      for (const v of Array.isArray(value) ? value : [value]) lines.push(`${name}: ${v}`);
    }
    lines.push(`content-length: ${body.length}`, 'connection: close', '', '');
    if (!this.socket.destroyed) {
      this.socket.end(Buffer.concat([Buffer.from(lines.join('\r\n')), body]));
      setTimeout(() => this.socket.destroy(), 1000).unref();
    }
    const callback = rest.find((r) => typeof r === 'function');
    if (callback) callback();
    this.emit('finish');
    this.emit('close');
    return this;
  }
}
