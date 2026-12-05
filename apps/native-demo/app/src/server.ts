import { Platform, storage, webEnv } from 'lupine.native.core';

// The server of this app (apps/native-demo/api): the notes, the whiteboard, what the checks of the gallery talk to.
// In the browser the page comes from that server, so it is the same address. A native app needs the address of the
// server: WEB.API_BASE_URL of the env file (lupine-native --env, .env.development by default), otherwise on this computer
// `npm run dev` and the domain of .env (DOMAINS:native-demo), from the Android emulator 10.0.2.2 (also in
// DOMAINS:native-demo). It can be changed on the page of the notes, for example to the address of the computer in the
// network for a phone.
const port = webEnv('API_PORT', 11080);
const fallback =
  Platform.OS === 'web' ? '' : webEnv('API_BASE_URL', '') || `http://${Platform.OS === 'android' ? '10.0.2.2' : 'native-demo.app.localhost'}:${port}`;

/** 'http://host:port', '' in the browser (this page's server) */
export const serverAddress = (): string => storage.get('notes-server') ?? fallback;
export const setServerAddress = (value: string) => storage.set('notes-server', value.trim().replace(/\/$/, '') || null);

/** the address of a WebSocket of the server: socketAddress('/api/board/ws/main') */
export const socketAddress = (path: string) => {
  const base = serverAddress();
  if (base) return base.replace(/^http/, 'ws') + path;
  const location = (globalThis as any).location;
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${path}`;
};
