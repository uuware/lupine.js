// Globals of a lupine.native app on every platform (browsers have them, src/polyfills.ts adds them to Hermes).
// An app's tsconfig: "files" or "include" this file; "lib" without "dom".
interface Headers {
  get(name: string): string | null;
  has(name: string): boolean;
  set(name: string, value: string): void;
  append(name: string, value: string): void;
  forEach(fn: (value: string, name: string) => void): void;
}
declare var Headers: { new (init?: any): Headers };
interface Response {
  readonly ok: boolean;
  readonly status: number;
  readonly statusText: string;
  readonly url: string;
  readonly headers: Headers;
  text(): Promise<string>;
  json(): Promise<any>;
  arrayBuffer(): Promise<ArrayBuffer>;
}
interface RequestInit {
  method?: string;
  headers?: any;
  body?: any;
  signal?: AbortSignal | null;
  credentials?: string;
  /** follow (default; what the app sent for one site, Authorization and Cookie, doesn't go on to another), manual or error */
  redirect?: string;
  cache?: string;
  /** apps only: an answer that is larger is an error (default 256 MB, 0: no limit); files.download has none */
  maxBytes?: number;
}
declare function fetch(url: string, init?: RequestInit): Promise<Response>;
interface FormData {
  append(name: string, value: any, filename?: string): void;
}
declare var FormData: { new (): FormData };
/** the random numbers of the system */
declare var crypto: { getRandomValues<T extends ArrayBufferView>(into: T): T; randomUUID(): string };
interface AbortSignal {
  readonly aborted: boolean;
  addEventListener(type: 'abort', fn: () => void): void;
}
interface AbortController {
  readonly signal: AbortSignal;
  abort(): void;
}
declare var AbortController: { new (): AbortController };
interface WebSocket {
  readonly url: string;
  readonly protocol: string;
  readonly extensions: string;
  /** 0 connecting, 1 open, 2 closing, 3 closed */
  readonly readyState: number;
  readonly bufferedAmount: number;
  /** set it to 'arraybuffer': the only kind that works everywhere */
  binaryType: string;
  onopen: ((e: any) => void) | null;
  onmessage: ((e: { data: any }) => void) | null;
  onerror: ((e: any) => void) | null;
  onclose: ((e: { code: number; reason: string; wasClean: boolean }) => void) | null;
  send(data: string | ArrayBuffer | ArrayBufferView): void;
  close(code?: number, reason?: string): void;
  addEventListener(type: 'open' | 'message' | 'error' | 'close', fn: (e: any) => void): void;
  removeEventListener(type: 'open' | 'message' | 'error' | 'close', fn: (e: any) => void): void;
}
declare var WebSocket: { new (url: string, protocols?: string | string[]): WebSocket; readonly CONNECTING: 0; readonly OPEN: 1; readonly CLOSING: 2; readonly CLOSED: 3 };
interface URLSearchParams {
  get(name: string): string | null;
  getAll(name: string): string[];
  has(name: string): boolean;
  set(name: string, value: string): void;
  append(name: string, value: string): void;
  delete(name: string): void;
  forEach(fn: (value: string, name: string) => void): void;
  toString(): string;
}
declare var URLSearchParams: { new (init?: string | { [name: string]: string }): URLSearchParams };
interface URL {
  href: string;
  readonly origin: string;
  protocol: string;
  host: string;
  hostname: string;
  port: string;
  pathname: string;
  search: string;
  hash: string;
  readonly searchParams: URLSearchParams;
  toString(): string;
}
declare var URL: { new (url: string, base?: string): URL };
interface TextEncoder {
  encode(text: string): Uint8Array;
}
declare var TextEncoder: { new (): TextEncoder };
interface TextDecoder {
  decode(data?: ArrayBuffer | Uint8Array): string;
}
declare var TextDecoder: { new (encoding?: string): TextDecoder };
declare function btoa(text: string): string;
declare function atob(text: string): string;
declare function requestAnimationFrame(fn: (now: number) => void): number;
declare function cancelAnimationFrame(id: number): void;
/** process.env.NODE_ENV: NODE_ENV of the env file (lupine-native --env, lupine-build), else production with --release
 *  and development without; the bundle has only this key of process.env */
declare namespace NodeJS {
  interface ProcessEnv {
    NODE_ENV: string;
  }
  interface Process {
    env: ProcessEnv;
  }
}
// the same as that of @types/node, so that both can be there
declare var process: NodeJS.Process;
// APP_VARIANT, APP_VERSION, APP_BUILD: lupine.core (src/app-constants.ts)
declare var performance: { now(): number };
declare var console: { [K in 'debug' | 'log' | 'info' | 'warn' | 'error']: (...args: any[]) => void };
declare var setTimeout: (fn: (...args: any[]) => void, ms?: number, ...args: any[]) => number;
declare var setInterval: (fn: (...args: any[]) => void, ms?: number, ...args: any[]) => number;
declare var clearTimeout: (id?: number) => void;
declare var clearInterval: (id?: number) => void;
declare var queueMicrotask: (fn: () => void) => void;

// files that an app imports: their address (asset:/name on native, a url on the web)
declare module '*.png' { const src: string; export default src; }
declare module '*.jpg' { const src: string; export default src; }
declare module '*.jpeg' { const src: string; export default src; }
declare module '*.webp' { const src: string; export default src; }
declare module '*.gif' { const src: string; export default src; }
declare module '*.mp3' { const src: string; export default src; }
declare module '*.wav' { const src: string; export default src; }
declare module '*.mp4' { const src: string; export default src; }
declare module '*.ttf' { const src: string; export default src; }
declare module '*.otf' { const src: string; export default src; }
declare module '*.lcp' { const src: string; export default src; }
declare module '*.svg' { const text: string; export default text; }
declare module '*.txt' { const text: string; export default text; }
declare module '*.html' { const text: string; export default text; }
declare module '*.md' { const text: string; export default text; }
