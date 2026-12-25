/// <reference path="./native-globals.d.ts" />
// Entry for android / ios / macos / windows: runs inside Hermes, talks to the C++ runtime (cpp/lupine/runtime.cpp).
import { flush, setPageMetaTarget } from 'lupine.core';
import './polyfills';
import './websocket';
import { files, keepAwake, splash, watchAppState } from './api';
import { handleBack, installServices, setWindowInfo } from './app-services';
import { createNativeAudioContext, createNativeOfflineContext } from './audio';
import { createPicture, parseFont, RecordedCanvas, RecordedContext, RecordedPath } from './canvas';
import { lookAgain } from './fonts';
import { EventHandler, Host } from './host';
import { Child } from './jsx';
import { createRenderer } from './render';

const native = globalThis.__lupine;

// Bare Hermes has no console and no timers. A runtime in JavaScript (mini programs: native.js) has its own, which
// can't be replaced there.
const own = !!native.js;
const format = (v: any): string => {
  if (typeof v === 'string') return v;
  if (v instanceof Error) return v.stack || String(v);
  try {
    return typeof v === 'object' ? JSON.stringify(v) : String(v);
  } catch {
    return String(v);
  }
};
const logger = (level: number) => (...args: any[]) => native.log(level, args.map(format).join(' '));
if (!own) globalThis.console = { debug: logger(0), log: logger(1), info: logger(1), warn: logger(2), error: logger(3) };

/** What the app does, counted in tests only: __lupineWork() gives it. twins: frames that came at once after another one that was in time */
const work = native.test ? { frames: 0, twins: 0, timers: 0, events: 0, props: 0, styles: 0, draws: 0, ms: 0 } : null;
let lastFrame = 0;
let lastTook = 0;
/** a turn that the platform began: its time in JavaScript */
const spend = (from: number) => void (work!.ms += native.now() - from);

const timers = new Map<number, { fn: () => void; every: number }>();
let nextTimer = 1;
const addTimer = (fn: (...args: any[]) => void, ms: number | undefined, repeat: boolean, args: any[]) => {
  const id = nextTimer++;
  const delay = Math.max(0, Number(ms) || 0);
  timers.set(id, { fn: args.length ? () => fn(...args) : fn, every: repeat ? Math.max(1, delay) : -1 });
  native.setTimer(id, delay);
  return id;
};
const clearTimer = (id?: number) => void (id !== undefined && timers.delete(id));
/** a global; Douyin has some names with only a getter, which gives nothing */
const put = (name: string, value: any) => {
  const g = globalThis as any;
  try {
    g[name] = value;
  } catch {}
  if (g[name] !== value) Object.defineProperty(g, name, { value, writable: true, configurable: true });
};
if (!own) {
  globalThis.setTimeout = (fn, ms, ...args) => addTimer(fn, ms, false, args);
  globalThis.setInterval = (fn, ms, ...args) => addTimer(fn, ms, true, args);
  globalThis.clearTimeout = globalThis.clearInterval = clearTimer;
}
if (!globalThis.queueMicrotask) put('queueMicrotask', (fn: () => void) => void Promise.resolve().then(fn));

globalThis.__lupineTimer = (id) => {
  const timer = timers.get(id);
  if (!timer) return;
  const from = work ? (work.timers++, native.now()) : 0;
  if (timer.every < 0) timers.delete(id);
  else native.setTimer(id, timer.every);
  try {
    timer.fn();
  } finally {
    flush();
    if (work) spend(from);
  }
};

/** canvas -> the pictures that were made for it */
const pictures = new Map<number, object[]>();
/** node -> its event handlers; 0: the app */
const handlers = new Map<number, { [name: string]: EventHandler }>();

// ---- frames

if (!globalThis.performance) put('performance', { now: () => native.now() });
let frames = new Map<number, (now: number) => void>();
let running = frames;
let nextFrame = 1;
if (!own || !globalThis.requestAnimationFrame) {
  put('requestAnimationFrame', (fn: (now: number) => void) => {
    if (!frames.size) native.requestFrame();
    frames.set(nextFrame, fn);
    return nextFrame++;
  });
  put('cancelAnimationFrame', (id: number) => void (frames.delete(id) || running.delete(id)));
}
globalThis.__lupineFrame = () => {
  const list = (running = frames);
  frames = new Map();
  const now = native.now();
  if (work) {
    work.frames++;
    // after one that took too long the next one comes at once anyway
    if (now - lastFrame < 2 && lastTook < 8) work.twins++;
  }
  try {
    list.forEach((fn) => fn(now));
  } finally {
    flush();
    if (work) spend(now), (lastFrame = native.now()), (lastTook = lastFrame - now);
  }
};

// ---- native functions

const calls = new Map<number, [(v: any) => void, (e: Error) => void]>();
let nextCall = 1;
const call = (name: string, ...args: any[]) =>
  new Promise<any>((done, fail) => {
    const id = nextCall++;
    calls.set(id, [done, fail]);
    native.call(id, name, ...args);
  });
globalThis.__lupineAnswer = (id, ok, value) => {
  const c = calls.get(id);
  calls.delete(id);
  if (c) ok ? c[0](value) : c[1](new Error(String(value)));
};

const listeners = new Map<string, Set<(payload?: any) => void>>();
const on = (event: string, fn: (payload?: any) => void) => {
  let set = listeners.get(event);
  if (!set) {
    listeners.set(event, (set = new Set()));
    handlers.get(0)![event] = (payload) => set!.forEach((f) => f(payload));
  }
  set.add(fn);
  return () => void set!.delete(fn);
};

const updateWindow = (text: string) => {
  const [width, height, top, right, bottom, left, dark, barTop, barHeight, barRight] = text.split(',').map(Number);
  setWindowInfo({ width, height, insets: { top, right, bottom, left }, dark: !!dark, ...(barHeight > 0 ? { bar: { top: barTop, height: barHeight, right: barRight } } : {}) });
};
handlers.set(0, { resize: updateWindow, back: handleBack, looks: lookAgain });
updateWindow(native.windowInfo());

// the title of the window of a desktop app (setTitle of lupine.core)
if (native.platform === 'macos' || native.platform === 'windows') setPageMetaTarget({ title: (title) => native.callSync('desktop.setTitle', title) });

installServices({
  language: native.language,
  getItem: (key) => native.getItem(key) ?? null,
  setItem: (key, value) => native.setItem(key, value),
  documents: native.documents,
  cache: native.cache,
  call: (name, ...args) => {
    // an AudioContext on native has one rate and one engine: the context is not needed
    if (name === 'audio.decodeFile') return args[0].decodeAudioData(args[1]);
    return call(name, ...args);
  },
  callSync: (name, ...args) => native.callSync(name, ...args),
  on,
  measureText: (text, font) => {
    const f = parseFont(font);
    return native.callSync('text.measure', text, f.size, f.weight, f.italic, f.family);
  },
  createPath: (d) => new RecordedPath(d),
  loadImage: async (src, headers) => {
    const [id, width, height] = String(await call('image.load', src, headers)).split(',').map(Number);
    // the host lets go of it when nobody has this object any more
    return { id, width, height, handle: native.handle?.(-id, width * height * 4) } as any;
  },
  loadFont: async (family, src) => {
    let file = src;
    if (/^https?:/.test(src)) {
      // kept for the next start
      file = `${native.cache}/font-${src.replace(/\W+/g, '-').slice(-100)}`;
      if (!(await files.exists(file))) await files.download(src, file);
    }
    await call('font.load', family, file);
    native.fontsChanged();
  },
  createOffscreen: (width, height) => new RecordedCanvas(width, height),
  createImage: createPicture,
  paintPng: async (width, height, scale, paint) => {
    const ctx = new RecordedContext(width, height);
    paint(ctx);
    const { data, texts } = ctx.finish();
    return new Uint8Array(await call('canvas.png', data, texts, width, height, scale));
  },
  paintPixels: async (width, height, paint) => {
    const ctx = new RecordedContext(width, height);
    paint(ctx);
    const { data, texts } = ctx.finish();
    const pixels = new Uint8Array(await call('canvas.pixels', data, texts, width, height, 1));
    ctx.pictures = []; // kept until here
    return pixels;
  },
  createAudioContext: createNativeAudioContext,
  createOfflineAudioContext: createNativeOfflineContext,
  setAppearance: (mode) => native.setProp(native.root, 'appearance', mode),
  exit: () => native.setProp(native.root, 'exit', true),
  backWanted: (on) => native.backWanted?.(on),
});

globalThis.__lupineEvent = (node, name, payload) => {
  const fn = handlers.get(node)?.[name];
  const from = work ? (work.events++, native.now()) : 0;
  try {
    if (fn) fn(payload);
  } finally {
    // the UI is up to date before control goes back to the platform
    flush();
    if (work) spend(from);
  }
};

const host: Host<number> = {
  createNode: (type) => native.createNode(type),
  setProp: (node, name, value) => native.setProp(node, name, value),
  setStyle: (node, name, value) => native.setStyle(node, name, value),
  setEvent: (node, name, handler) => {
    let map = handlers.get(node);
    if (!map) handlers.set(node, (map = {}));
    if (!map[name]) native.listen(node, name);
    map[name] = handler;
  },
  insert: (parent, child, before) => native.insert(parent, child, before === null ? 0 : before),
  remove: (_parent, child) => native.remove(child),
  draw: (node, width, height, paint) => {
    // a runtime in JavaScript (mini programs) paints with the canvas of its platform
    if (native.paint) return native.paint(node, width, height, paint);
    const ctx = new RecordedContext(width, height);
    paint(ctx);
    const { data, texts } = ctx.finish();
    native.draw(node, data, texts);
    // the host may paint them again
    if (ctx.pictures.length) pictures.set(node, ctx.pictures);
    else pictures.delete(node);
  },
  command: (node, name, value) => native.command(node, name, value),
  measure: (node) => {
    const [x, y, width, height, pageX, pageY] = native.measure(node).split(',').map(Number);
    return { x, y, width, height, pageX, pageY };
  },
  release: (node) => {
    handlers.delete(node);
    pictures.delete(node);
  },
};

if (work) {
  const { insert, remove, setProp, setStyle, draw } = host;
  const parents = new Map<number, number>();
  const kids = new Map<number, Set<number>>();
  const move = (node: number, parent?: number) => {
    kids.get(parents.get(node)!)?.delete(node);
    if (parent === undefined) return void parents.delete(node);
    parents.set(node, parent);
    if (!kids.has(parent)) kids.set(parent, new Set());
    kids.get(parent)!.add(node);
  };
  const below = (node: number): number => {
    let n = 0;
    kids.get(node)?.forEach((k) => (n += 1 + below(k)));
    return n;
  };
  host.insert = (parent, child, before) => (move(child, parent), insert(parent, child, before));
  host.remove = (parent, child) => (move(child), remove(parent, child));
  host.setProp = (...a) => (work.props++, setProp(...a));
  host.setStyle = (...a) => (work.styles++, setStyle(...a));
  host.draw = (...a) => (work.draws++, draw!(...a));
  // nodes: what hangs on the window now; handlers: nodes with events that weren't let go
  put('__lupineWork', () => ({
    ...work,
    nodes: below(native.root),
    handlers: handlers.size,
    pictures: pictures.size,
    waiting: timers.size,
    loops: frames.size,
  }));
}

/** Start the app: the only call in the entry file of a native app. */
export const runApp = (App: () => Child) => {
  watchAppState();
  if (native.test) keepAwake(true); // a locked phone would end the test
  createRenderer(host).render({ type: App, props: {} }, native.root);
  flush();
  // the first page is there: the splash screen goes (unless the app keeps it: splash.keep)
  setTimeout(() => !splash.kept() && splash.done());
};
