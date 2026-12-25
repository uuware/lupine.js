---
title: 文件、存储、网络
---

# 文件、存储、网络

## 小的值

```ts
import { keptSecret, secureStorage, storage } from 'lupine.native.core';

storage.set('lang', 'en'); // 同步，重启后还在
storage.get('lang'); // string | null

await secureStorage.set('token', '...'); // Keychain, Keystore, Windows 数据保护
await secureStorage.get('token');
await secureStorage.remove('token');

// 会话的 token：有没有登录马上就知道，内容从 secureStorage 读
const session = keptSecret('session');
if (session.has()) headers.Authorization = `Bearer ${await session.get()}`;
await session.set(token); // null：已退出
```

旧版本的应用在 `storage` 里用同一个键存的内容，`keptSecret` 会自动搬过去。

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

### 包

包（`.lcp`）把很多有名字的条目放在一个文件里，压缩过，打开应用的人也不能直接看到内容。`lupine-cms app-pack` 生成它（网站的页面打进应用）；应用导入这个文件，每次读一个条目。只在原生应用里有。

```ts
import { packs } from 'lupine.native.core';
import pages from './pages.lcp'; // asset:/...

packs.key(webEnv('CMS_PACK_KEY', '')); // 用密钥做的包：第一次读之前设置（'' 表示没有）
const boot = packs.read(pages, 'boot'); // 条目的文本，没有这个条目时为 null
const { name, entries } = await packs.check(`${files.documents}/new.lcp`); // 在另一个线程里检查每个条目
const sha = await packs.sha256(`${files.documents}/new.lcp`); // 任何文件都可以
const n = await packs.extract(pages, 'm/', `${files.cache}/pictures`); // 把 m/… 条目存成那里的文件（大小相同的文件保留）
packs.forget(`${files.documents}/new.lcp`); // 替换或删除文件之前
```

- 用到一个条目时才读它，之前只读索引。条目坏了会抛出错误。
- 用密钥做的包（`lupine-cms app-pack build` 时有 `CMS_PACK_KEY`）用 ChaCha20 加密：先用同一个密钥调用 `packs.key` 才能读，否则 `read` 抛出错误。设置了密钥以后，没有密钥的包也不读：应用只读用自己的密钥做的包（没有密钥的应用只读没有密钥的包）。应用通过 `lupineNative.env` 从 env 文件拿到密钥（见 [配置](config)）；lupine.cms 的 `setCmsPack` 会自己调用 `packs.key`。密钥在应用里：它让打开文件的人看不到页面，但挡不住把应用拆开的人。

## 选择、分享、保存

```ts
import { clipboard, files, openURL, pickFiles, pickImages, print, saveImage, share } from 'lupine.native.core';

const [photo] = await pickImages({ camera: true }); // 路径；取消时是空数组
const songs = await pickFiles({ types: 'audio/*', multiple: true });
await saveImage(photo); // 相册，桌面上是“图片”文件夹
const result = await share({ text: 'Hello', url: 'https://example.com', file: photo }); // 'shared' | 'dismissed' | 'unknown'
await clipboard.set('text');
await print(`${files.documents}/report.pdf`);
await openURL('mailto:a@example.com'); // true；false：不允许打开的地址（javascript:、file:）
```

`share` 的结果：`'shared'` 是选了某个应用或者复制了（那个应用最后有没有发出去，哪个系统都不告诉）；`'dismissed'` 是什么都没选就关了；`'unknown'` 是系统不说：桌面、鸿蒙、小程序，以及某些安卓厂商自己的分享面板。只有 `'dismissed'` 才能当作没有分享。

## 网络

`fetch`、`Headers`、`FormData`、`AbortController`、`URL`、`WebSocket`、`TextEncoder`、`crypto`（`getRandomValues`、`randomUUID`）、定时器在所有平台都是全局的。

- `fetch` 像浏览器一样跟随跳转（也支持 `redirect: 'manual'` 和 `'error'`）。应用发给一个网站的 `Authorization` 和 `Cookie` 不会带到另一个网站，`https` 地址也不会跳到 `http`。自己起名的请求头（`X-Token`）会带过去：会话请用 `Authorization`。
- 超过 256 MB 的应答会报错（`maxBytes` 改上限，`0` 不限）。`files.download` 边收边写文件，没有上限。
- `crypto` 给出系统的随机数；取不到时抛出错误。验证码、token、密钥不要用 `Math.random`。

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
- Android 的发布版不允许明文 `http://` 和 `ws://`，调试版允许。没有 `https` 的域名写在[配置](config)的 `httpHosts` 里，对 iOS 和 macOS 也有效。
