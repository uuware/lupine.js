import { Child, nativeHost } from 'lupine.native.core';
import { AppKeys, flush } from 'lupine.core';
import { createRenderer } from 'lupine.core/render';
import { createDomHost, setNativeHosts } from 'lupine.core/html';
import { addWebEnv, handleBack, installServices, services, setWindowInfo } from 'lupine.native.core/services';
import { watchAppState } from 'lupine.native.core';
import { call, callSync, emit, on } from './services';
import { addBaseCss, domHost } from './dom-host';

// WEB.* of the env file in the page of a site (the server of lupine.api writes them): webEnv() of lupine.native.core
const webEnvText = typeof document === 'object' ? document.getElementById('web-env')?.textContent : undefined;
if (webEnvText) {
  try {
    addWebEnv(JSON.parse(webEnvText));
  } catch (e) {
    console.warn('web-env:', e);
  }
}

export { addFunction } from './services';
export { addWorker } from './add-worker';
export { addView } from './dom-host';
export { webTest } from './testing';
export type { ModuleView } from './dom-host';

// AppKeys (theme, lang) are cookies, too, with the names of lupine.web: the server renders the page as the user chose
const cookieKeys: string[] = Object.values(AppKeys);
const readCookie = (key: string) => {
  const found = document.cookie.split('; ').find((part) => part.startsWith(`${key}=`));
  return found ? decodeURIComponent(found.slice(key.length + 1)) : null;
};
const writeCookie = (key: string, value: string | null) => {
  document.cookie = `${key}=${value === null ? '' : encodeURIComponent(value)}; path=/; max-age=${value === null ? 0 : 400 * 24 * 3600}; SameSite=Lax`;
};

const watchWindow = () => {
  const dark = window.matchMedia('(prefers-color-scheme: dark)');
  const update = () => {
    const css = getComputedStyle(document.documentElement);
    const inset = (side: string) => parseFloat(css.getPropertyValue(`--ln-inset-${side}`)) || 0;
    // a page that keeps the app narrower than the window (:root{--ln-max-width:1399px} with .lupine-root{max-width:…})
    // says so: the app lays itself out for that width
    const max = parseFloat(css.getPropertyValue('--ln-max-width')) || Infinity;
    setWindowInfo({
      width: Math.min(window.innerWidth, max),
      height: window.innerHeight,
      insets: { top: inset('top'), right: inset('right'), bottom: inset('bottom'), left: inset('left') },
      dark: dark.matches,
    });
    // for the server, which renders the theme 'system' by it
    try {
      if (readCookie(AppKeys.colorScheme) !== (dark.matches ? 'dark' : 'light')) writeCookie(AppKeys.colorScheme, dark.matches ? 'dark' : 'light');
    } catch {}
  };
  window.addEventListener('resize', update);
  dark.addEventListener('change', update);
  update();
};

// what the primitives need in a page: their base css, the size of the window (media(), useWindow)
let started = false;
const start = () => {
  if (started) return;
  started = true;
  addBaseCss();
  watchWindow();
};

// The primitives in html (a page of lupine.web, html elements in an app): the host of lupine.core/html makes them with
// this one. The first one starts what they need.
if (typeof document === 'object') {
  const native = nativeHost(domHost);
  const createNode = native.createNode;
  native.createNode = (type, parent, props) => {
    start();
    native.createNode = createNode;
    return createNode(type, parent, props);
  };
  setNativeHosts({ dom: native });
}

installServices({
  // drawing, fonts, audio: with the parts of the api that need them (src/web-parts.web.ts)
  ...services(),
  language: typeof navigator === 'object' ? navigator.language : 'en',
  // storage can be blocked
  getItem: (key) => {
    try {
      return (cookieKeys.includes(key) && readCookie(key)) || localStorage.getItem(`lupine.${key}`);
    } catch {
      return null;
    }
  },
  setItem: (key, value) => {
    try {
      if (cookieKeys.includes(key)) writeCookie(key, value);
      if (value === null) localStorage.removeItem(`lupine.${key}`);
      else localStorage.setItem(`lupine.${key}`, value);
    } catch {}
  },
  setAppearance: (mode) => {
    if (typeof document === 'object') document.documentElement.style.colorScheme = mode;
  },
  exit: () => {},
  documents: '/files/documents',
  cache: '/files/cache',
  call,
  callSync,
  on,
});
if (typeof document === 'object') document.addEventListener('visibilitychange', () => emit('appState', document.hidden ? 'background' : 'active'));
const told = ['ArrowUp', 'ArrowDown', 'Enter', 'Tab', 'Escape', 'PageUp', 'PageDown'];
if (typeof document === 'object')
  document.addEventListener('keydown', (e) => {
    // what is typed into a field belongs to the field; keys that move or leave (arrows up and down, Enter, Tab,
    // Escape, pages) are told also, marked f: a list under a search field, Shift+Enter in a chat
    if (e.isComposing) return;
    const field = /^(INPUT|TEXTAREA)$/.test((e.target as Element).tagName) && !e.ctrlKey && !e.metaKey;
    if (field && !told.includes(e.key)) return;
    emit('key', `${e.key},${e.ctrlKey ? 'c' : ''}${e.metaKey ? 'm' : ''}${e.altKey ? 'a' : ''}${e.shiftKey ? 's' : ''}${field ? 'f' : ''}`);
    // Escape is back, as on the desktops (a dialog or a sheet closes)
    if (e.key === 'Escape') handleBack('key');
  });
watchAppState();

/**
 * Start the app in a browser. Whatever is in the container (the SSR result) is replaced; there is no hydration,
 * as in lupine.web.
 */
export const runApp = (App: () => Child, container: HTMLElement = document.body) => {
  start();
  const root = document.createElement('div');
  root.className = 'ln-root';
  // the host of html; the primitives are made by the native host of the web (above)
  const stop = createRenderer(createDomHost()).render({ type: App, props: {} }, root);
  container.replaceChildren(root);
  flush();
  return () => {
    stop();
    root.remove();
  };
};
