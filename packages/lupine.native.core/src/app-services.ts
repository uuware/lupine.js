import { AppKeys, createMemo, createSignal, onCleanup } from 'lupine.core';
import { serverRequest } from './server-request';

export interface WindowInfo {
  width: number;
  height: number;
  /** what system bars, notches and the keyboard cover */
  insets: { top: number; right: number; bottom: number; left: number };
  /** the system is in dark mode */
  dark: boolean;
  /**
   * A mini program (and mini game): the row of its capsule (··· ⊙) at the top. top: below the status bar; height: of
   * the row; right: what the capsule covers from the right edge. A header can put its title in that row
   * (insets.top is below it).
   */
  bar?: { top: number; height: number; right: number };
}

/** What a platform offers besides views. Installed by lupine.native.core/native and the web shell. */
export interface Services {
  language: string;
  getItem(key: string): string | null;
  setItem(key: string, value: string | null): void;
  setAppearance(mode: 'light' | 'dark'): void;
  exit(): void;
  /** whether the app has an onBack (a mini program takes the back button only then) */
  backWanted?(on: boolean): void;
  /** folders for files, '' where there are none */
  documents: string;
  cache: string;
  /** platform and native functions by name, see api.ts */
  call(name: string, ...args: any[]): Promise<any>;
  callSync(name: string, ...args: any[]): any;
  /** events of the app itself: mic, audioEnded, appState, url, ... */
  on(event: string, fn: (payload?: any) => void): () => void;
  measureText(text: string, font: string): number;
  createPath(d?: string): any;
  /** headers: "Name: value" lines */
  loadImage(src: string, headers: string): Promise<{ width: number; height: number }>;
  loadFont(family: string, src: string): Promise<void>;
  createOffscreen(width: number, height: number): any;
  createImage(image: { width: number; height: number; data: Uint8ClampedArray | Uint8Array }, opaque: boolean): any;
  paintPng(width: number, height: number, scale: number, paint: (ctx: any) => void): Promise<Uint8Array>;
  paintPixels(width: number, height: number, paint: (ctx: any) => void): Promise<Uint8Array>;
  createAudioContext(options?: { ambient?: boolean }): any;
  createOfflineAudioContext(channels: number, length: number, rate: number): any;
}

const [windowSignal, setWindow] = createSignal<WindowInfo>({
  width: 390,
  height: 844,
  insets: { top: 0, right: 0, bottom: 0, left: 0 },
  dark: false,
});

/** Size of the window, safe area, dark mode. Reactive. */
export const windowInfo = windowSignal;
export const insets = createMemo(() => windowSignal().insets);
export const setWindowInfo = setWindow;

const missing = (name: string) => () => {
  throw new Error(`${name} is not available here`);
};
let current: Services = {
  language: 'en',
  getItem: () => null,
  setItem: () => {},
  setAppearance: () => {},
  exit: () => {},
  documents: '',
  cache: '',
  call: async (name) => missing(name)(),
  callSync: (name) => missing(name)(),
  on: () => () => {},
  measureText: (text, font) => text.length * (parseFloat(/([\d.]+)px/.exec(font)?.[1] || '10') / 2),
  createPath: missing('createPath'),
  loadImage: async () => missing('loadImage')(),
  loadFont: async () => missing('loadFont')(),
  createOffscreen: missing('createOffscreen'),
  createImage: missing('createImage'),
  paintPng: async () => missing('paintPng')(),
  paintPixels: async () => missing('paintPixels')(),
  createAudioContext: missing('createAudioContext'),
  createOfflineAudioContext: missing('createOfflineAudioContext'),
};
// what the parts of the api add on the web (addServices), whenever the shell installs its services
const added: Partial<Services> = {};
export const installServices = (s: Services) => void (current = { ...s, ...added });
/** More of what the platform offers: the web shell adds them with the parts of the api that need them. */
export const addServices = (s: Partial<Services>) => {
  Object.assign(added, s);
  Object.assign(current, s);
};

/**
 * The api, after `add` (web-parts.web.ts: what a browser does for it; nothing on the other platforms). The call has
 * the comment @__PURE__ before it: without the api, the part of the web shell is not in the bundle either.
 */
export const withWeb = <T>(add: (() => void) | undefined, api: T): T => (add?.(), api);
export const services = () => current;

/** what native functions accept */
export const toBuffer = <T extends string | ArrayBuffer | Uint8Array>(data: T): T extends string ? string : ArrayBuffer =>
  (typeof data === 'string' || data instanceof ArrayBuffer ? data : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)) as any;

/** the language of the system; while the server renders a page, the browser's first (Accept-Language) */
export const language = () => serverRequest()?.languages[0] || current.language;
const cookieKeys: string[] = Object.values(AppKeys);
/**
 * Small values that survive a restart. On the web AppKeys (theme, lang) are cookies, so the server renders the page as
 * the user chose; while it renders a page it reads only those.
 */
export const storage = {
  get: (key: string): string | null => {
    const request = serverRequest();
    if (request) return (cookieKeys.includes(key) && request.cookie(key)) || null;
    return current.getItem(key);
  },
  set: (key: string, value: string | null) => {
    if (!serverRequest()) current.setItem(key, value);
  },
};
/** The look of system bars and native controls, if the app's theme isn't the system's. */
export const setAppearance = (mode: 'light' | 'dark') => {
  if (!serverRequest()) current.setAppearance(mode);
};

const backHandlers: (() => boolean | void)[] = [];
/** The back button of Android. The newest handler is asked first; return false to pass it on. Nobody: the app exits. */
export const onBack = (fn: () => boolean | void) => {
  backHandlers.push(fn);
  current.backWanted?.(true);
  const remove = () => {
    const i = backHandlers.indexOf(fn);
    if (i >= 0) backHandlers.splice(i, 1);
    current.backWanted?.(backHandlers.length > 0);
  };
  onCleanup(remove);
  return remove;
};
// Escape on a desktop or in a page is a key and then back: what has used the key says so, and that back is not
// passed to the next handler (a palette closed by its Escape must not also take the page back)
let escapeAt = -1;
/** A handler of the Escape key has done something with it: the back that comes with that key is skipped. */
export const escapeUsed = () => {
  escapeAt = Date.now();
};
/** kind 'key': a key on a desktop, which never exits the app */
export const handleBack = (kind?: string) => {
  if (kind === 'key' && escapeAt >= 0 && Date.now() - escapeAt < 500) return void (escapeAt = -1);
  escapeAt = -1;
  for (let i = backHandlers.length - 1; i >= 0; i--) if (backHandlers[i]() !== false) return;
  if (kind !== 'key') current.exit();
};

// the shells: more of webEnv()
export { addWebEnv } from './web-env';
