/// <reference path="./native-globals.d.ts" />
// lupine-native dev: the newest build of the app replaces the one that runs (hot reload). The dev server of the app
// (lupine.api, on its HTTP_PORT) has it and says when there is a new one. Only in such builds: lupine-native puts this
// before the app and defines the constants.
import './native';

declare const LUPINE_DEV_SERVER: string; // http://<computer>:<port>, more than one with commas
declare const LUPINE_DEV_KEY: string; // which build (the platform)
declare const LUPINE_DEV_SECRET: string; // the dev server gives the build only with it (made from DEV_TOKEN)
declare const LUPINE_DEV_VERSION: string; // the one that runs

const native = globalThis.__lupine;
const servers = LUPINE_DEV_SERVER.split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
let server = servers[0]; // the one that answered
const key = encodeURIComponent(LUPINE_DEV_KEY);
let socket: WebSocket | null = null;
let loading = '';
let leaving = false;
let failures = 0;
let reason = '';

const load = async (version: string, file: string) => {
  if (!version || version === LUPINE_DEV_VERSION || version === loading || leaving) return;
  loading = version;
  try {
    const started = Date.now();
    const reply = await fetch(`${server}/debug/native?key=${key}&version=${encodeURIComponent(version)}`, { headers: { 'X-Dev-Secret': LUPINE_DEV_SECRET } });
    if (!reply.ok) throw new Error(`HTTP ${reply.status}`);
    const code = await reply.arrayBuffer();
    leaving = true;
    socket?.close();
    console.log(`lupine-native dev: version ${version}, ${(code.byteLength / 1024).toFixed(0)} KB in ${Date.now() - started} ms`);
    // after this call: the views and the engine go, the new code starts
    native.reload!(code, file || 'app.hbc');
  } catch (e) {
    console.warn(`lupine-native dev: version ${version} could not be loaded: ${(e as Error).message || e}`);
  } finally {
    loading = '';
  }
};

const retry = () => {
  socket = null;
  if (leaving) return;
  // iOS: the first time, until the permission for the local network is given
  if (failures++ === 0) console.warn(`lupine-native dev: no connection to ${servers.join(' or ')}${reason ? ` (${reason})` : ''}: is the dev server of the app running? (lupine-native dev tells the address)`);
  setTimeout(connect, Math.min(5000, 1000 * failures));
};

// every address of the computer at once (an iPhone: its local network, its USB cable): the first that answers stays
const connect = () => {
  if (leaving) return;
  const tries: WebSocket[] = [];
  let trying = true;
  let left = servers.length;
  const stop = (keep?: WebSocket) => {
    trying = false;
    clearTimeout(timer);
    for (const ws of tries) {
      if (ws === keep) continue;
      ws.onclose = ws.onmessage = null;
      try {
        ws.close();
      } catch {}
    }
  };
  // an address that does not answer at all (another network) takes a minute to fail
  const timer = setTimeout(() => {
    if (!trying) return;
    stop();
    retry();
  }, 8000);
  for (const url of servers) {
    const ws = new WebSocket(`${url.replace(/^http/, 'ws')}/debug/client`);
    tries.push(ws);
    ws.onopen = () => {
      if (!trying || leaving) return;
      stop(ws);
      socket = ws;
      if (failures || url !== server) console.log(`lupine-native dev: connected to ${url}`);
      server = url;
      failures = 0;
      ws.send(JSON.stringify({ message: 'native-version', key: LUPINE_DEV_KEY }));
    };
    ws.onmessage = (e: { data: unknown }) => {
      if (typeof e.data !== 'string') return;
      let m: { message?: string; key?: string; version?: string; file?: string; text?: string };
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      if (m.key !== LUPINE_DEV_KEY) return;
      if (m.message === 'native') void load(m.version || '', m.file || '');
      // an error of the build (esbuild, hermesc), on the screen until the next build; '': it builds again
      else if (m.message === 'native-error') native.showError!(m.text || '');
    };
    ws.onerror = (e: { message?: string }) => void (reason = e.message || '');
    ws.onclose = () => {
      if (trying ? --left === 0 : socket === ws) {
        stop();
        retry();
      }
    };
  }
};

if (native.reload) connect();
