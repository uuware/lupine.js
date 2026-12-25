// What browsers have and bare Hermes hasn't. Imported by native.ts.
import { services } from './app-services';

const g = globalThis as any;
const define = (name: string, value: any) => {
  if (g[name]) return;
  // Douyin: some names (fetch) have only a getter, which gives nothing
  try {
    g[name] = value;
  } catch {}
  if (g[name] !== value) Object.defineProperty(g, name, { value, writable: true, configurable: true });
};

define('self', g);

// ---- random numbers of the system: they throw when there are none, never numbers that could be guessed

const crypto = {
  getRandomValues: <T extends ArrayBufferView>(into: T): T => {
    if (!ArrayBuffer.isView(into) || into instanceof Float32Array || into instanceof Float64Array || into instanceof DataView) throw new TypeError('getRandomValues: an array of integers');
    if (into.byteLength > 65536) throw new RangeError('getRandomValues: 65536 bytes at most');
    const bytes: ArrayBuffer | undefined = services().callSync('random.bytes', into.byteLength);
    if (bytes?.byteLength !== into.byteLength) throw new Error('getRandomValues: no random numbers here');
    new Uint8Array(into.buffer, into.byteOffset, into.byteLength).set(new Uint8Array(bytes));
    return into;
  },
  randomUUID: (): string => {
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64;
    b[8] = (b[8] & 63) | 128;
    const hex = Array.from(b, (n) => (n + 256).toString(16).slice(1)).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  },
};
define('crypto', crypto);

// ---- text

class Encoder {
  encode(text = ''): Uint8Array {
    const out: number[] = [];
    for (const ch of text) {
      const c = ch.codePointAt(0)!;
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return new Uint8Array(out);
  }
}
class Decoder {
  private latin: boolean;
  constructor(encoding = 'utf-8') {
    this.latin = /latin1|8859|1252/i.test(encoding);
  }
  decode(data?: ArrayBuffer | Uint8Array): string {
    const b = data instanceof Uint8Array ? data : data ? new Uint8Array(data) : new Uint8Array(0);
    let out = '';
    let part: number[] = [];
    const push = (c: number) => {
      part.push(c);
      if (part.length >= 4096) {
        out += String.fromCharCode(...part);
        part = [];
      }
    };
    for (let i = b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf && !this.latin ? 3 : 0; i < b.length; i++) {
      let c = b[i];
      if (c >= 0x80 && !this.latin) {
        const n = c >= 0xf0 ? 3 : c >= 0xe0 ? 2 : c >= 0xc0 ? 1 : 0;
        c = n ? c & (0x3f >> n) : 0xfffd;
        for (let k = 0; k < n; k++) c = (c << 6) | (b[++i] & 63);
      }
      if (c >= 0x10000) {
        push(0xd800 + ((c - 0x10000) >> 10));
        push(0xdc00 + (c & 0x3ff));
      } else push(c);
    }
    return out + String.fromCharCode(...part);
  }
}
define('TextEncoder', Encoder);
define('TextDecoder', Decoder);

const digits = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
define('btoa', (text: string) => {
  let out = '';
  for (let i = 0; i < text.length; i += 3) {
    const n = (text.charCodeAt(i) << 16) | ((text.charCodeAt(i + 1) || 0) << 8) | (text.charCodeAt(i + 2) || 0);
    out += digits[n >> 18] + digits[(n >> 12) & 63] + (i + 1 < text.length ? digits[(n >> 6) & 63] : '=') + (i + 2 < text.length ? digits[n & 63] : '=');
  }
  return out;
});
define('atob', (text: string) => {
  let out = '';
  let n = 0;
  let bits = 0;
  for (const ch of text.replace(/[\s=]/g, '')) {
    n = (n << 6) | digits.indexOf(ch);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((n >> bits) & 255);
    }
  }
  return out;
});

// ---- url

const encode = (s: string) => encodeURIComponent(s).replace(/%20/g, '+');
const decode = (s: string) => {
  try {
    return decodeURIComponent(s.replace(/\+/g, ' '));
  } catch {
    return s;
  }
};
class SearchParams {
  list: [string, string][] = [];
  constructor(init?: any) {
    if (typeof init === 'string') {
      for (const part of init.replace(/^\?/, '').split('&')) {
        if (!part) continue;
        const i = part.indexOf('=');
        this.list.push(i < 0 ? [decode(part), ''] : [decode(part.slice(0, i)), decode(part.slice(i + 1))]);
      }
    } else if (Array.isArray(init)) this.list = init.map(([k, v]) => [String(k), String(v)]);
    else if (init) for (const k of Object.keys(init.list ? {} : init)) this.list.push([k, String(init[k])]);
    if (init && init.list) this.list = init.list.slice();
  }
  get = (k: string) => this.list.find((e) => e[0] === k)?.[1] ?? null;
  getAll = (k: string) => this.list.filter((e) => e[0] === k).map((e) => e[1]);
  has = (k: string) => this.list.some((e) => e[0] === k);
  append(k: string, v: any) {
    this.list.push([k, String(v)]);
  }
  delete(k: string) {
    this.list = this.list.filter((e) => e[0] !== k);
  }
  set(k: string, v: any) {
    const at = this.list.findIndex((e) => e[0] === k);
    if (at < 0) return this.append(k, v);
    this.list = this.list.filter((e, i) => e[0] !== k || i === at);
    this.list[at] = [k, String(v)];
  }
  forEach(fn: (v: string, k: string) => void) {
    this.list.forEach(([k, v]) => fn(v, k));
  }
  entries = () => this.list[Symbol.iterator]();
  [Symbol.iterator]() {
    return this.entries();
  }
  toString = () => this.list.map(([k, v]) => `${encode(k)}=${encode(v)}`).join('&');
}
class Address {
  protocol: string;
  host: string;
  pathname: string;
  hash: string;
  searchParams: SearchParams;
  constructor(url: string, base?: string) {
    let text = String(url);
    if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) {
      if (!base) throw new TypeError(`Invalid URL: ${url}`);
      const b = new Address(base);
      if (text.startsWith('//')) text = b.protocol + text;
      else if (text.startsWith('/')) text = b.origin + text;
      else if (text.startsWith('?')) text = b.origin + b.pathname + text;
      else if (text.startsWith('#')) text = b.origin + b.pathname + b.search + text;
      else text = b.origin + b.pathname.replace(/[^/]*$/, '') + text;
    }
    const m = /^([a-z][a-z0-9+.-]*:)(?:\/\/([^/?#]*))?([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(text)!;
    this.protocol = m[1].toLowerCase();
    this.host = (m[2] || '').replace(/^[^@]*@/, '');
    const parts: string[] = [];
    for (const p of m[3].split('/')) {
      if (p === '..') parts.length > 1 && parts.pop();
      else if (p !== '.') parts.push(p);
    }
    this.pathname = parts.join('/') || (this.host ? '/' : '');
    this.searchParams = new SearchParams(m[4] || '');
    this.raw = m[4] || '';
    this.hash = m[5] || '';
  }
  private raw: string;
  get search() {
    const s = this.searchParams.toString();
    return s ? (new SearchParams(this.raw).toString() === s ? this.raw : `?${s}`) : '';
  }
  set search(s: string) {
    this.raw = s && !s.startsWith('?') ? `?${s}` : s;
    this.searchParams = new SearchParams(this.raw);
  }
  get hostname() {
    return this.host.replace(/:\d+$/, '');
  }
  get port() {
    return /:(\d+)$/.exec(this.host)?.[1] || '';
  }
  get origin() {
    return `${this.protocol}//${this.host}`;
  }
  get href() {
    return (this.host ? this.origin : this.protocol) + this.pathname + this.search + this.hash;
  }
  toString() {
    return this.href;
  }
}
define('URLSearchParams', SearchParams);
define('URL', Address);

// ---- fetch

class HeaderList {
  map = new Map<string, string>();
  constructor(init?: any) {
    if (!init) return;
    if (init.map) (init as HeaderList).map.forEach((v, k) => this.map.set(k, v));
    else if (Array.isArray(init)) init.forEach(([k, v]) => this.append(k, v));
    else for (const k of Object.keys(init)) if (init[k] !== undefined) this.set(k, init[k]);
  }
  get = (k: string) => this.map.get(k.toLowerCase()) ?? null;
  has = (k: string) => this.map.has(k.toLowerCase());
  set(k: string, v: any) {
    this.map.set(k.toLowerCase(), String(v));
  }
  append(k: string, v: any) {
    const old = this.get(k);
    this.set(k, old === null ? v : `${old}, ${v}`);
  }
  delete(k: string) {
    this.map.delete(k.toLowerCase());
  }
  forEach(fn: (v: string, k: string) => void) {
    this.map.forEach(fn);
  }
  entries = () => this.map.entries();
  [Symbol.iterator]() {
    return this.map.entries();
  }
}
define('Headers', HeaderList);

/** A file part: append(name, { uri, name, type }) as in React Native, or bytes with a file name. */
class Form {
  parts: [string, any, string | undefined][] = [];
  append(name: string, value: any, filename?: string) {
    this.parts.push([name, value, filename]);
  }
}
define('FormData', Form);

class Signal {
  aborted = false;
  private list: (() => void)[] = [];
  addEventListener(_: string, fn: () => void) {
    this.list.push(fn);
  }
  removeEventListener() {}
  fire() {
    this.aborted = true;
    this.list.forEach((fn) => fn());
  }
}
define('AbortController', class {
  signal = new Signal();
  abort() {
    if (!this.signal.aborted) this.signal.fire();
  }
});

const join = (list: Uint8Array[]) => {
  const out = new Uint8Array(list.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of list) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

const bodyOf = async (body: any, headers: HeaderList): Promise<ArrayBuffer | null> => {
  if (body === undefined || body === null) return null;
  const type = (t: string) => !headers.has('content-type') && headers.set('content-type', t);
  let bytes: Uint8Array;
  if (body instanceof Form) {
    const boundary = `----lupine${Date.now()}${Math.random().toString(36).slice(2)}`;
    const e = new Encoder();
    const list: Uint8Array[] = [];
    for (const [name, value, filename] of body.parts) {
      const file = value && typeof value === 'object';
      const data = !file ? e.encode(String(value)) : value.uri ? new Uint8Array(await services().call('fs.read', String(value.uri).replace(/^file:\/\//, ''))) : new Uint8Array(value);
      list.push(e.encode(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"` + (file ? `; filename="${filename || value.name || 'file'}"\r\nContent-Type: ${value.type || 'application/octet-stream'}` : '') + '\r\n\r\n'), data, e.encode('\r\n'));
    }
    list.push(e.encode(`--${boundary}--\r\n`));
    headers.set('content-type', `multipart/form-data; boundary=${boundary}`);
    bytes = join(list);
  } else if (body instanceof SearchParams) {
    type('application/x-www-form-urlencoded;charset=UTF-8');
    bytes = new Encoder().encode(body.toString());
  } else if (typeof body === 'string') {
    type('text/plain;charset=UTF-8');
    bytes = new Encoder().encode(body);
  } else bytes = body instanceof Uint8Array ? body : new Uint8Array(body);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
};

class Reply {
  readonly ok: boolean;
  readonly statusText = '';
  bodyUsed = false;
  constructor(readonly status: number, readonly url: string, readonly headers: HeaderList, private data: ArrayBuffer) {
    this.ok = status >= 200 && status < 300;
  }
  arrayBuffer = async () => this.data;
  text = async () => new Decoder().decode(this.data);
  json = async () => JSON.parse(await this.text());
}
// what fetch gives (the glue of wasm-bindgen asks: instanceof Response)
define('Response', Reply);

// The answer is kept in memory: at most maxBytes of it (256 MB; init.maxBytes). init.toFile: a good answer goes into that
// file instead as it comes, the body is its size then (files.download).
const MAX_BYTES = 256 * 1024 * 1024;
const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
// The platforms don't follow redirects (a mini program does), fetch does it here as a browser: what the app sent for one
// site (Authorization, Cookie) never goes on to another one, and https never to http
const redirected = (status: number) => status === 301 || status === 302 || status === 303 || status === 307 || status === 308;
const checkAddress = (url: string) => {
  if (!/^(https?:\/\/|asset:|data:)/i.test(url)) throw new TypeError(`fetch: only http and https addresses, not ${url.slice(0, 100)}`);
};

define('fetch', async (input: any, init: any = {}) => {
  let url = String(input && input.url ? input.url : input);
  const headers = new HeaderList(init.headers);
  let body = await bodyOf(init.body, headers);
  let method = String(init.method || 'GET').toUpperCase();
  if (!TOKEN.test(method)) throw new TypeError(`fetch: not a method: ${method.slice(0, 40)}`);
  // (a line break in a value would be another header)
  headers.forEach((v, k) => {
    if (!TOKEN.test(k) || /[\r\n\0]/.test(v)) throw new TypeError(`fetch: the header ${JSON.stringify(k.slice(0, 40))} has characters that can't be in one`);
  });
  checkAddress(url);
  const abort = new Promise<never>((_, fail) => init.signal?.addEventListener('abort', () => fail(new Error('Aborted'))));
  abort.catch(() => {});
  for (let hops = 0; ; hops++) {
    if (init.signal?.aborted) throw new Error('Aborted');
    const list: string[] = [];
    headers.forEach((v, k) => list.push(`${k}: ${v}`));
    const request = services().call('http.fetch', method, url, list.join('\n'), body, init.maxBytes ?? MAX_BYTES, init.toFile || '');
    // 4 bytes: size of the head. head: status \n final url \n name: value ...
    const data: ArrayBuffer = await Promise.race([request, abort]);
    const size = new DataView(data).getUint32(0, true);
    const [code, finalUrl, ...lines] = new Decoder().decode(data.slice(4, 4 + size)).split('\n');
    const status = Number(code);
    const reply = new HeaderList();
    for (const line of lines) {
      const i = line.indexOf(':');
      if (i > 0) reply.append(line.slice(0, i).trim(), line.slice(i + 1).trim());
    }
    const location = redirected(status) && init.redirect !== 'manual' ? reply.get('location') : null;
    if (!location) return new Reply(status, finalUrl || url, reply, data.slice(4 + size));
    if (init.redirect === 'error') throw new TypeError(`fetch: ${url} sends on to another address`);
    if (hops >= 20) throw new TypeError(`fetch: ${url} sends on again and again`);
    const from = new Address(url);
    const to = new Address(location, url);
    if (!/^https?:$/.test(to.protocol) || (from.protocol === 'https:' && to.protocol === 'http:')) throw new TypeError(`fetch: ${from.origin} sends on to ${to.href.slice(0, 100)}, which is not followed`);
    if ((status === 303 && method !== 'GET' && method !== 'HEAD') || (status < 303 && method === 'POST')) {
      method = 'GET';
      body = null;
      for (const k of ['content-type', 'content-length', 'content-encoding', 'content-language', 'content-location']) headers.delete(k);
    }
    if (to.origin !== from.origin) for (const k of ['authorization', 'proxy-authorization', 'cookie', 'host']) headers.delete(k);
    url = to.href.replace(/#.*$/, '');
  }
});

// ---- numbers: hermes.dll shows 1280 as 1,280.000; without Intl it is 1280

if ((1280).toLocaleString('en') !== '1,280') {
  // [between thousands, before decimals] where the engine doesn't know
  const marks = (locale: string): [string, string] =>
    /^(de|es|it|pt|nl|da|id|tr|el|ro|vi|hr|sr|sl|is|ca|gl|mk|bs)\b/.test(locale) ? ['.', ','] : /^(fr|ru|uk|pl|cs|sk|sv|nb|no|nn|fi|hu|bg|lt|lv|et|be|kk)\b/.test(locale) ? ['\u00a0', ','] : [',', '.'];
  const plain = Number.prototype.toLocaleString as any;
  Number.prototype.toLocaleString = function (this: number, locale?: any, o: any = {}) {
    const n = Number(this);
    if ((o.style && o.style !== 'decimal') || !isFinite(n)) return plain.call(n, locale, o);
    const [, group, point] = /^1(\D)000(\D)5/.exec(plain.call(1000.5, locale)) || ['', ...marks(String(locale || (globalThis as any).__lupine.language))];
    const least = o.minimumFractionDigits ?? 0;
    const [whole, rest = ''] = Math.abs(n).toFixed(o.maximumFractionDigits ?? Math.max(least, 3)).split('.');
    const digits = rest.replace(/0+$/, '').padEnd(least, '0');
    const text = (o.useGrouping === false ? whole : whole.replace(/\B(?=(\d{3})+$)/g, group)) + (digits && point + digits);
    return (n < 0 && /[1-9]/.test(text) ? '-' : '') + text;
  };
  if (typeof Intl === 'object')
    Object.defineProperty(Intl.NumberFormat.prototype, 'format', {
      get() {
        const o = this.resolvedOptions();
        return (n: number) => Number(n).toLocaleString(o.locale, o);
      },
    });
}

// ---- order of words: QuickJS compares the numbers of the letters, which puts é after z

if ('\u00e9'.localeCompare('f') > 0) {
  const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const parts = (s: string) => s.normalize('NFD');
  const letters = (s: string) => parts(s).replace(/[\u0300-\u036f]/g, '').toLowerCase();
  String.prototype.localeCompare = function (this: string, other: string) {
    const [a, b] = [String(this), String(other)];
    // the letters, then their accents, then small before large
    return order(letters(a), letters(b)) || order(parts(a).toLowerCase(), parts(b).toLowerCase()) || order(b, a);
  };
}
