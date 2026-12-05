---
title: Files, storage, network
---

# Files, storage, network

## Small values

```ts
import { secureStorage, storage } from 'lupine.native.core';

storage.set('lang', 'en'); // synchronous, survives a restart
storage.get('lang'); // string | null

await secureStorage.set('token', '...'); // Keychain, Keystore, Windows data protection
await secureStorage.get('token');
await secureStorage.remove('token');
```

On the web, `storage` is `localStorage`, and `AppKeys` of lupine.core (`theme`, `lang`) are cookies, too, with the names that lupine.web uses: the server renders the page with them ([SSR](web-target)). While the server renders a page, `storage` has only those cookies. `secureStorage` is only `localStorage`.

An app that was a web app in a WebView shell before (Capacitor, for example) can take over what that kept: `readWebStorage('https://localhost')` (Android) or `readWebStorage('capacitor://localhost')` (iOS) gives the `localStorage` of that address in the app's own WebView storage, `{}` if there has never been one.

```ts
import { Platform, readWebStorage, storage } from 'lupine.native.core';

const migrate = async () => {
  if (storage.get('migrated')) return;
  const old = await readWebStorage(Platform.OS === 'ios' ? 'capacitor://localhost' : 'https://localhost');
  for (const key in old) storage.set(key, old[key]);
  storage.set('migrated', '1');
};
```

## Files

```ts
import { files } from 'lupine.native.core';

const dir = `${files.documents}/notes`; // files.cache: the system may remove it
await files.mkdir(dir);
await files.write(`${dir}/a.txt`, 'Hello');
await files.append(`${dir}/a.txt`, ' world');
const text = await files.readText(`${dir}/a.txt`);
const bytes = await files.read(`${dir}/a.txt`); // Uint8Array
for (const name of await files.list(dir)) {
  const info = await files.stat(`${dir}/${name}`);
  console.log(name, info?.size, info?.modified);
}
await files.copy(`${dir}/a.txt`, `${dir}/b.txt`);
await files.move(`${dir}/b.txt`, `${dir}/c.txt`);
if (await files.exists(`${dir}/c.txt`)) await files.remove(dir); // with everything in it
await files.download('https://example.com/a.pdf', `${files.cache}/a.pdf`);
```

- Files in the app are read by the address that the import gives (`asset:/...`); they can't be written.
- `readBase64`, `writeBase64`; `Image`, `Video` and `loadImage` take paths.
- On the web, files are kept in IndexedDB.

## Pick, share, save

```ts
import { clipboard, files, openURL, pickFiles, pickImages, print, saveImage, share } from 'lupine.native.core';

const [photo] = await pickImages({ camera: true }); // paths; empty if cancelled
const songs = await pickFiles({ types: 'audio/*', multiple: true });
await saveImage(photo); // photo library; the Pictures folder on desktops
await share({ text: 'Hello', url: 'https://example.com', file: photo });
await clipboard.set('text');
await print(`${files.documents}/report.pdf`);
await openURL('mailto:a@example.com');
```

## Network

`fetch`, `Headers`, `FormData`, `AbortController`, `URL`, `WebSocket`, `TextEncoder` and timers are globals on all platforms.

```tsx
import { createSignal, networkState, onCleanup, Text } from 'lupine.native.core';

const Live = () => {
  const [message, setMessage] = createSignal('');
  const socket = new WebSocket('wss://example.com/live');
  socket.binaryType = 'arraybuffer';
  socket.onmessage = (e) => setMessage(String(e.data));
  onCleanup(() => socket.close());
  return <Text>{() => (networkState().online ? message() : 'offline')}</Text>;
};

const load = async () => {
  const abort = new AbortController();
  setTimeout(() => abort.abort(), 10000);
  const res = await fetch('https://example.com/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ a: 1 }), signal: abort.signal });
  return res.ok ? res.json() : null;
};
```

- There are no `Blob`, `FileReader`, `XMLHttpRequest`; for binary data use `arrayBuffer()`.
- Close codes of your own server: 1000–1011 or 4000–4999. On iOS and macOS the others arrive as 1005. The server side: `ApiRouter.ws()` and `WsRooms` of lupine.api, see [Realtime](../lupine.api/realtime).
- `networkState()` is a signal: `{ online, kind: 'wifi' | 'cellular' | 'ethernet' | 'none' | 'unknown' }`.
- Release builds for Android refuse plain `http://` and `ws://`; debug builds allow them.
