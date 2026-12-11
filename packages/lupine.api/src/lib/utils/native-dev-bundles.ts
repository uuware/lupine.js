// lupine-native dev: the newest build of a native app for each key (its platform), which phones and desktops of the
// developer load when it changes (hot reload). Only in debug mode; on globalThis, as the server and the api of the app
// both use it. See process-dev-requests.ts (/debug/native) and debug-service.ts (the message 'native-version').
// gzip: the same, smaller on the way (phones over Wi-Fi); fetch on every platform unpacks it
export type NativeDevBundle = { version: string; file: string; data: Buffer; gzip?: Buffer };

type Store = { bundles: Map<string, NativeDevBundle>; parts: Map<string, { version: string; file: string; list: Buffer[] }> };

export const nativeDevStore = (): Store => {
  const g = globalThis as any;
  return g.__lupine_native_dev || (g.__lupine_native_dev = { bundles: new Map(), parts: new Map() });
};

/** what tells a phone about the newest build */
export const nativeDevMessage = (key: string) => {
  const b = nativeDevStore().bundles.get(key);
  return JSON.stringify({ message: 'native', key, version: b ? b.version : '', file: b ? b.file : '' });
};
