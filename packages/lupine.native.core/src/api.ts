// What a platform can do besides showing views. The names are those of the native functions (cpp/lupine and the hosts).
import { createSignal, onCleanup } from 'lupine.core';
import { services, toBuffer, withWeb } from './app-services';
import * as web from './web-parts';
import { Platform } from './platform';
import { linkOf } from './links';

const call = (name: string, ...args: any[]) => services().call(name, ...args);

/** Native functions of the app itself (lupineNative.modules) or of the platform. */
export const native = {
  call,
  callSync: (name: string, ...args: any[]) => services().callSync(name, ...args),
  on: (event: string, fn: (payload?: any) => void) => services().on(event, fn),
};

/** Files. Paths start with files.documents or files.cache; asset:/name reads a bundled file. */
export const files = /* @__PURE__ */ withWeb(web.addFiles, {
  get documents() {
    return services().documents;
  },
  get cache() {
    return services().cache;
  },
  read: async (path: string): Promise<Uint8Array> => new Uint8Array(await call('fs.read', path)),
  readText: (path: string): Promise<string> => call('fs.readText', path),
  write: (path: string, data: string | ArrayBuffer | Uint8Array): Promise<void> => call('fs.write', path, toBuffer(data)),
  readBase64: (path: string): Promise<string> => call('fs.readBase64', path),
  writeBase64: (path: string, data: string): Promise<void> => call('fs.writeBase64', path, data),
  append: (path: string, data: string | ArrayBuffer | Uint8Array): Promise<void> => call('fs.append', path, toBuffer(data)),
  /** a file, or a folder with everything in it; nothing happens if it doesn't exist */
  remove: (path: string): Promise<void> => call('fs.remove', path),
  mkdir: (path: string): Promise<void> => call('fs.mkdir', path),
  move: (from: string, to: string): Promise<void> => call('fs.move', from, to),
  copy: (from: string, to: string): Promise<void> => call('fs.copy', from, to),
  list: async (path: string): Promise<string[]> => ((await call('fs.list', path)) || '').split('\n').filter(Boolean),
  stat: async (path: string): Promise<{ size: number; modified: number; directory: boolean } | null> => {
    const text: string | undefined = await call('fs.stat', path);
    if (!text) return null;
    const [size, modified, dir] = text.split(',').map(Number);
    return { size, modified, directory: !!dir };
  },
  exists: async (path: string): Promise<boolean> => !!(await call('fs.stat', path)),
  download: async (url: string, path: string): Promise<number> => {
    // into the file as it comes: a big one is never in memory as a whole
    await call('fs.mkdir', path.replace(/[\\/][^\\/]*$/, ''));
    const res = await fetch(url, { toFile: path, maxBytes: 0 } as any);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    if (Platform.OS !== 'web') return Number(await res.text());
    // (the fetch of a browser knows no files)
    const data = await res.arrayBuffer();
    await call('fs.write', path, data);
    return data.byteLength;
  },
});

/**
 * Packs (.lcp, made by lupine-cms app-pack: the pages of a site in an app): named entries in one file, read one at a
 * time (C++: inflate and the XOR of the format, cpp/lupine/pack.h). A pack is asset:/… (imported by the app) or a file.
 * Native only.
 */
export const packs = {
  /** an entry as text, null when the pack has none of that name; throws when it isn't a pack or is broken */
  read: (pack: string, name: string): string | null => services().callSync('pack.read', pack, name) ?? null,
  /** every entry read and checked, on a thread of its own (a pack just downloaded): its name and how many there are */
  check: async (pack: string): Promise<{ name: string; entries: number }> => {
    const [name, n] = String(await call('pack.check', pack)).split('\n');
    return { name, entries: Number(n) };
  },
  /** the SHA-256 of a file (hex), any file, on a thread of its own */
  sha256: (path: string): Promise<string> => call('pack.sha256', path),
  /**
   * The entries whose names start with prefix as files of dir (the rest of the name is their path there), on a thread
   * of its own; a file that is there with its size stays. How many there are.
   */
  extract: async (pack: string, prefix: string, dir: string): Promise<number> => Number(await call('pack.extract', pack, prefix, dir)) || 0,
  /** forgets what it keeps of a pack (its index) before the file is replaced or deleted */
  forget: (pack: string): void => void services().callSync('pack.forget', pack),
  /**
   * The key of the packs from now on ('' none): an LCP2 is read with it (lupine.cms: CMS_PACK_KEY of the site, which
   * the app has through lupineNative.env). Before the first read.
   */
  key: (key: string): void => void services().callSync('pack.key', key),
};

/**
 * The splash screen of the app (its launch screen). It goes once the first page is there (runApp); keep() while the app
 * is made keeps it until done() (a first page that loads its data first: Pages does it), 10 s at most. iOS and Android;
 * elsewhere nothing.
 */
let splashKept = false;
let splashDone = false;
const splashCall = (name: string) => {
  try {
    services().callSync(name);
  } catch {
    // a platform without it
  }
};
export const splash = {
  keep: () => {
    if (splashDone || splashKept) return;
    splashKept = true;
    splashCall('splash.keep');
  },
  done: () => {
    if (splashDone) return;
    splashDone = true;
    splashCall('splash.done');
  },
  /** keep() was called and done() not yet */
  kept: () => splashKept && !splashDone,
};

export const clipboard = /* @__PURE__ */ withWeb(web.addClipboard, {
  set: (text: string): Promise<void> => call('clipboard.set', text),
  get: (): Promise<string> => call('clipboard.get'),
});

/**
 * Opens a link (another app, the browser): true. What linkOf refuses (javascript:, a file of the computer …) is not
 * opened: false. It rejects when the device has nothing that opens it.
 * content: the address is from content (a member's text, a record): only http(s), mailto, tel, sms and the schemes of
 * allowLinkSchemes.
 */
export const openURL = /* @__PURE__ */ withWeb(web.addLinks, (url: string, p: { content?: boolean } = {}): Promise<boolean> => {
  const to = linkOf(url, undefined, p.content);
  if (!to) {
    console.warn(`openURL: not a link to open: ${String(url).slice(0, 80)}`);
    return Promise.resolve(false);
  }
  return call('link.open', to).then(() => true);
});
export const canOpenURL = /* @__PURE__ */ withWeb(web.addLinks, (url: string): Promise<boolean> => {
  const to = linkOf(url);
  return to ? call('link.canOpen', to) : Promise.resolve(false);
});
/** Links that open the app. */
export const onURL = (fn: (url: string) => void) => services().on('url', fn);
/**
 * A WeChat mini program: the code of a subpackage (`lupineNative.weapp.subpackages`: name -> its entry file), loaded
 * when it is first needed, so it is not in the 2 MB of the main package. Other platforms have no subpackages.
 */
export const loadSubpackage = <T = any>(name: string): Promise<T> => {
  const load = (globalThis as any).__lupineModules?.[name];
  return load ? load() : Promise.reject(new Error(`${name}: not a subpackage of this mini program (lupineNative.weapp.subpackages)`));
};
/**
 * What became of a share: 'shared': an app was chosen, or it was copied (whether that app has sent it, nobody knows);
 * 'dismissed': the dialog was closed and nothing chosen; 'unknown': the system doesn't tell.
 */
export type ShareResult = 'shared' | 'dismissed' | 'unknown';
/** The share dialog of the system. It answers when the dialog is closed (iOS, Android, the web), elsewhere at once. */
export const share = /* @__PURE__ */ withWeb(web.addShare, async (p: { text?: string; url?: string; file?: string; title?: string }): Promise<ShareResult> => {
  const result = await call('share', p.text || '', p.url || '', p.file || '', p.title || '');
  return result === 'shared' || result === 'dismissed' ? result : 'unknown';
});
export const haptics = /* @__PURE__ */ withWeb(web.addHaptics, (kind: 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'error' | 'selection' = 'light') => void call('haptics', kind).catch(() => {}));
let awake = 0;
/**
 * How many times a second decoration moves on Android: transitions of half a second or more (a light that runs along a
 * line, colours that fade into each other) and `repeat`. Android draws the whole window again for every such step, so a
 * page with endless decoration costs CPU for as long as it is shown, in proportion to this: 30 (the default) is smooth,
 * 20 costs a third less, 15 almost half (measured on a Huawei: 34 % of a core at 30, 22 % at 20, 19 % at 15). Other platforms move it in
 * their compositor, at the rate of the screen and at almost no cost to the app.
 */
export const decorationRate = (perSecond: number) => {
  if (Platform.OS === 'android') void call('decorationRate', perSecond).catch(() => {});
};

/** The screen stays on until every keepAwake(true) has had its keepAwake(false). */
export const keepAwake = /* @__PURE__ */ withWeb(web.addKeepAwake, (on: boolean) => void call('keepAwake', (awake += on ? 1 : -1) > 0).catch(() => {}));
export const lockOrientation = /* @__PURE__ */ withWeb(web.addOrientation, (o: 'portrait' | 'landscape' | 'any') => void call('orientation', o).catch(() => {}));
/**
 * The color of the texts in the status bar (phones), if it isn't the one of the appearance. buttons: that of the buttons
 * below the app (Android, 8 and later), for a page that is dark or light down to the edge.
 */
export const statusBar = (text: 'light' | 'dark', buttons?: 'light' | 'dark') => void call('statusBar', text, buttons ?? '').catch(() => {});
/** 'granted' or 'denied'; asks if it hasn't been asked before */
export const requestPermission = /* @__PURE__ */ withWeb(() => (web.addPermission?.(), web.addGeolocation?.(), web.addNotifications?.()), (kind: 'microphone' | 'camera' | 'photos' | 'location' | 'notifications'): Promise<'granted' | 'denied'> =>
  call(kind === 'location' ? 'geolocation.permission' : kind === 'notifications' ? 'notifications.permission' : 'permission', kind));
/** Paths of copies in the cache folder; empty if cancelled. */
export const pickImages = /* @__PURE__ */ withWeb(web.addPick, async (p: { camera?: boolean; multiple?: boolean } = {}): Promise<string[]> => ((await call('pick.image', !!p.camera, !!p.multiple)) || '').split('\n').filter(Boolean));
/** types: mime types, separated by commas, such as audio/*; not on Android: also extensions (.mxl,.xml) */
export const pickFiles = /* @__PURE__ */ withWeb(web.addPick, async (p: { types?: string; multiple?: boolean } = {}): Promise<string[]> => ((await call('pick.file', p.types || '', !!p.multiple)) || '').split('\n').filter(Boolean));
/** Into the photo library (phones) or the Pictures folder. */
export const saveImage = /* @__PURE__ */ withWeb(web.addSaveImage, (path: string): Promise<void> => call('save.image', path));
export const print = /* @__PURE__ */ withWeb(web.addPrint, (path: string): Promise<void> => call('print', path));
export const launchArgs = (): string[] => String(services().callSync('launchArgs') || '').split('\n').filter(Boolean);

const [appState, setAppState] = createSignal<'active' | 'background'>('active');
/** Is the app in front? Reactive. */
export { appState };
export const watchAppState = () => services().on('appState', (s) => setAppState(s));

/** Calls fn with the time (ms) before every frame, until the owner is gone or stop is called. */
export const onFrame = (fn: (now: number) => void): (() => void) => {
  let id = requestAnimationFrame(function step(now: number) {
    id = requestAnimationFrame(step);
    fn(now);
  });
  const stop = () => cancelAnimationFrame(id);
  onCleanup(stop);
  return stop;
};
