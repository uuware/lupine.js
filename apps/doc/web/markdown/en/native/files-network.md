---
title: Files, storage, network
---

# Files, storage, network

## Small values

```ts
import { keptSecret, secureStorage, storage } from 'lupine.native.core';

storage.set('lang', 'en'); // synchronous, survives a restart
storage.get('lang'); // string | null

await secureStorage.set('token', '...'); // Keychain, Keystore, Windows data protection
await secureStorage.get('token');
await secureStorage.remove('token');

// the token of a session: whether there is one is known at once, its text comes from secureStorage
const session = keptSecret('session');
if (session.has()) headers.Authorization = `Bearer ${await session.get()}`;
await session.set(token); // null: signed out
```

`keptSecret` moves a text that an older version of the app kept in `storage` under the same key.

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

### Packs

A pack (`.lcp`) is many named entries in one file, compressed and not plain to whoever opens the app. `lupine-cms app-pack` makes them (the pages of a site in an app); the app imports the file and reads one entry at a time. Native only.

```ts
import { packs } from 'lupine.native.core';
import pages from './pages.lcp'; // asset:/...

packs.key(webEnv('CMS_PACK_KEY', '')); // packs made with a key: before the first read ('' none)
const boot = packs.read(pages, 'boot'); // its text, null when there is no such entry
const { name, entries } = await packs.check(`${files.documents}/new.lcp`); // every entry checked, on another thread
const sha = await packs.sha256(`${files.documents}/new.lcp`); // of any file
const n = await packs.extract(pages, 'm/', `${files.cache}/pictures`); // entries m/… as files there (one of that size stays)
packs.forget(`${files.documents}/new.lcp`); // before the file is replaced or deleted
```

- An entry is read when it is needed; only the index is read before. A broken entry throws.
- A pack made with a key (`lupine-cms app-pack build` with `CMS_PACK_KEY`) is encrypted with ChaCha20: it is read only after `packs.key` with the same key, otherwise `read` throws. With a key set, a pack made without one is not read either: an app reads only packs made with its own key (or, without a key, only packs made without one). The app gets the key from its env file through `lupineNative.env` (see [Configuration](config)); lupine.cms's `setCmsPack` calls `packs.key` itself. The key is in the app: it keeps the pages from whoever opens the file, not from whoever takes the app apart.

## Pick, share, save

```ts
import { clipboard, files, openURL, pickFiles, pickImages, print, saveImage, share } from 'lupine.native.core';

const [photo] = await pickImages({ camera: true }); // paths; empty if cancelled
const songs = await pickFiles({ types: 'audio/*', multiple: true });
await saveImage(photo); // photo library; the Pictures folder on desktops
const result = await share({ text: 'Hello', url: 'https://example.com', file: photo }); // 'shared' | 'dismissed' | 'unknown'
await clipboard.set('text');
await print(`${files.documents}/report.pdf`);
await openURL('mailto:a@example.com'); // true; false: an address that is never opened (javascript:, file:)
```

`share` answers `'shared'` when an app was chosen or it was copied (no system tells whether that app has sent it), `'dismissed'` when the dialog was closed with nothing chosen, and `'unknown'` where the system doesn't tell: desktops, HarmonyOS, mini programs and the share dialogs of some Android makers. Take only `'dismissed'` for a no.

## Network

`fetch`, `Headers`, `FormData`, `AbortController`, `URL`, `WebSocket`, `TextEncoder`, `crypto` (`getRandomValues`, `randomUUID`) and timers are globals on all platforms.

- `fetch` follows redirects as a browser does (`redirect: 'manual'` and `'error'` too). What the app sent for one site, `Authorization` and `Cookie`, never goes on to another one, and an `https` address never leads to `http`. Headers with a name of your own (`X-Token`) do go on: use `Authorization` for a session.
- An answer of more than 256 MB is an error (`maxBytes`: another limit, `0` none). `files.download` writes the file as it comes, without a limit.
- `crypto` gives the random numbers of the system; where there are none it throws. `Math.random` is not for codes, tokens or keys.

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
- Release builds for Android refuse plain `http://` and `ws://`; debug builds allow them. Hosts that have no `https` are named in `httpHosts` of the [configuration](config), for iOS and macOS too.
