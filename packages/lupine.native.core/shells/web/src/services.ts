// What the web shell offers for the api of lupine.native.core: events, and platform functions by name. The functions
// of each part of the api are in the page only with that part: api.ts, device.ts, audio.ts ... (src/web-parts.web.ts).
import { read } from './files';

const listeners = new Map<string, Set<(p?: any) => void>>();
export const emit = (event: string, payload?: any) => listeners.get(event)?.forEach((fn) => fn(payload));
export const on = (event: string, fn: (p?: any) => void) => {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event)!.add(fn);
  return () => void listeners.get(event)!.delete(fn);
};

const functions: { [name: string]: (...a: any[]) => any } = {};

/** For apps: replace or add a function, for example a wasm build of a native module. */
export const addFunction = (name: string, fn: (...args: any[]) => any) => void (functions[name] = fn);
/** The functions of a part of the api (they come with it, see withWeb): those of the app stay. */
export const addDefaults = (more: { [name: string]: (...args: any[]) => any }) => {
  for (const name in more) functions[name] ||= more[name];
};

export const call = async (name: string, ...args: any[]) => {
  if (!functions[name]) throw new Error(`${name} is not available on the web`);
  return functions[name](...args);
};
export const callSync = (name: string, ...args: any[]) => {
  if (name === 'launchArgs') return location.search.slice(1).split('&').join('\n');
  if (!functions[name]) throw new Error(`${name} is not available on the web`);
  return functions[name](...args);
};

// The cache of the browser would also show to others what was loaded with a session.
const fetched = new Map<string, Promise<string>>();
/** An address of what is loaded with headers ("Name: value" lines). */
export const fetchUrl = (src: string, headers: string): Promise<string> => {
  const key = `${src}\n${headers}`;
  let url = fetched.get(key);
  if (!url) {
    const lines = headers.split('\n').map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trim()]);
    url = fetch(src, { headers: lines as [string, string][], cache: 'no-store' }).then(async (r) => {
      if (!r.ok) throw new Error(`status ${r.status}`);
      return URL.createObjectURL(await r.blob());
    });
    url.catch(() => fetched.delete(key));
    fetched.set(key, url);
    if (fetched.size > 100) {
      const [first, old] = fetched.entries().next().value!;
      fetched.delete(first);
      old.then(URL.revokeObjectURL, () => {});
    }
  }
  return url;
};

/** An <img> or <video> address for a path of `files`. */
export const toUrl = async (src: string) => (src.startsWith('/files/') ? URL.createObjectURL(new Blob([await read(src)])) : src);
