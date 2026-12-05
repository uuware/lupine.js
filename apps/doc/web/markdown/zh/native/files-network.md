---
title: 文件、存储、网络
---

# 文件、存储、网络

## 小的值

```ts
import { secureStorage, storage } from 'lupine.native.core';

storage.set('lang', 'en'); // 同步，重启后还在
storage.get('lang'); // string | null

await secureStorage.set('token', '...'); // Keychain, Keystore, Windows 数据保护
await secureStorage.get('token');
await secureStorage.remove('token');
```

网页上的 `storage` 是 `localStorage`，lupine.core 的 `AppKeys`（`theme`、`lang`）同时存在 cookie 里，名字和 lupine.web 用的一样：服务器按它们渲染页面（[SSR](web-target)）。服务器渲染页面时，`storage` 里只有这些 cookie。`secureStorage` 只是 `localStorage`。

以前在 WebView 外壳里运行的网页应用（例如 Capacitor）可以接管原来保存的数据：`readWebStorage('https://localhost')`（Android）或 `readWebStorage('capacitor://localhost')`（iOS）返回应用自己的 WebView 存储中该地址的 `localStorage`，从来没有过时返回 `{}`。

```ts
import { Platform, readWebStorage, storage } from 'lupine.native.core';

const migrate = async () => {
  if (storage.get('migrated')) return;
  const old = await readWebStorage(Platform.OS === 'ios' ? 'capacitor://localhost' : 'https://localhost');
  for (const key in old) storage.set(key, old[key]);
  storage.set('migrated', '1');
};
```

## 文件

```ts
import { files } from 'lupine.native.core';

const dir = `${files.documents}/notes`; // files.cache：系统可能清理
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
if (await files.exists(`${dir}/c.txt`)) await files.remove(dir); // 连同里面的内容
await files.download('https://example.com/a.pdf', `${files.cache}/a.pdf`);
```

- 打包进应用的文件用导入得到的地址（`asset:/...`）读取，只读。
- `readBase64` / `writeBase64`；`Image`、`Video`、`loadImage` 直接接受路径。
- 网页上文件存在 IndexedDB 里。

## 选择、分享、保存

```ts
import { clipboard, files, openURL, pickFiles, pickImages, print, saveImage, share } from 'lupine.native.core';

const [photo] = await pickImages({ camera: true }); // 路径；取消时是空数组
const songs = await pickFiles({ types: 'audio/*', multiple: true });
await saveImage(photo); // 相册，桌面上是“图片”文件夹
await share({ text: 'Hello', url: 'https://example.com', file: photo });
await clipboard.set('text');
await print(`${files.documents}/report.pdf`);
await openURL('mailto:a@example.com');
```

## 网络

`fetch`、`Headers`、`FormData`、`AbortController`、`URL`、`WebSocket`、`TextEncoder`、定时器在所有平台都是全局的。

```tsx
import { createSignal, networkState, onCleanup, Text } from 'lupine.native.core';

const Live = () => {
  const [message, setMessage] = createSignal('');
  const socket = new WebSocket('wss://example.com/live');
  socket.binaryType = 'arraybuffer';
  socket.onmessage = (e) => setMessage(String(e.data));
  onCleanup(() => socket.close());
  return <Text>{() => (networkState().online ? message() : '离线')}</Text>;
};

const load = async () => {
  const abort = new AbortController();
  setTimeout(() => abort.abort(), 10000);
  const res = await fetch('https://example.com/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ a: 1 }), signal: abort.signal });
  return res.ok ? res.json() : null;
};
```

- 没有 `Blob`、`FileReader`、`XMLHttpRequest`；二进制用 `arrayBuffer()`。
- 自己的服务器用的 close code：1000–1011 或 4000–4999，其他的在 iOS 和 macOS 上收到的是 1005。服务器端：lupine.api 的 `ApiRouter.ws()` 和 `WsRooms`，见 [实时通信](../lupine.api/realtime)。
- `networkState()` 是 signal：`{ online, kind: 'wifi' | 'cellular' | 'ethernet' | 'none' | 'unknown' }`。
- Android 的发布版不允许明文 `http://` 和 `ws://`，调试版允许。
