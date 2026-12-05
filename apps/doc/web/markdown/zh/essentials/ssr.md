---
title: SSR (服务端渲染)
---

# SSR (服务端渲染)

服务端渲染是 `lupine.api` 和 `lupine.web` 自带的：任何不对应静态文件的 URL 都由服务器运行你的前端代码，返回完整的 HTML。

## 流程

1. 请求没有匹配的 API 和静态文件，`StaticServer` 调用 `serverSideRenderPage`。
2. 服务器在隔离的上下文里运行页面路由，等待异步组件完成，得到 HTML。
3. HTML 里一并注入：当前主题和组件样式（没有样式闪烁）、标题和 meta、`WEB.` 开头的环境变量、`WebConfig` 的配置。
4. 浏览器加载脚本后，用同样的路由再渲染一遍，**替换** `.lupine-root` 的内容并绑定事件。没有 hydration 的比对步骤。

## Signal 在服务器上

- signal 只读当前值，不订阅；写入可见，但不会再更新已输出的 HTML。
- `createMemo` 每次读都计算；`createEffect`、`onMount` **不运行**。
- 所以服务器上要出现的数据，用异步组件获取；只在浏览器里需要的数据（`localStorage`、窗口大小、登录后的内容）放 `onMount`。
- 模块顶层的变量和 signal 由**所有用户共用**，不要放某个用户的数据。

```tsx
import { createSignal, onMount, PageProps, setMeta, setTitle } from 'lupine.web';

export const ProductPage = async (props: PageProps) => {
  const [visits, setVisits] = createSignal(0);
  // 先调用 onMount，再 await
  onMount(() => {
    const n = Number(localStorage.getItem('visits') || 0) + 1;
    localStorage.setItem('visits', String(n));
    setVisits(n);
  });
  // 服务器和浏览器都会运行
  const { json } = await props.renderPageFunctions.fetchData(`/api/products/${props.urlParameters['id']}`);
  setTitle(json.name);
  setMeta('og:title', json.name);
  setMeta('og:image', json.image);
  return (
    <div>
      <h1>{json.name}</h1>
      <p>{() => (visits() ? `你看过 ${visits()} 次` : '')}</p>
    </div>
  );
};
```

## fetchData

`props.renderPageFunctions.fetchData(url, body?)` 两边都能用，返回 `{ json }`（不是 JSON 时为 `{ text }`）。服务器上框架已经提供：它在进程内调用自己的 API，并带上当前请求的 cookie。浏览器里的实现由应用绑定：

```ts
import { bindRenderPageFunctions, webEnv } from 'lupine.web';

const baseUrl = (url?: string) => webEnv('API_BASE_URL', '') + (url || '/');
const fetchData = async (url: string, body?: string | object) => {
  const res = await fetch(baseUrl(url), body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) });
  const text = await res.text();
  try {
    return { json: JSON.parse(text) };
  } catch {
    return { text };
  }
};
bindRenderPageFunctions({ fetchData, baseUrl }); // index.tsx
```

自己用 `fetch` 时，服务器上需要完整地址。

组件里拿不到 props 时用 `getRenderPageProps()`：

```tsx
import { getRenderPageProps, isFrontEnd } from 'lupine.web';

const Where = () => {
  const { url, query } = getRenderPageProps();
  return <p>{`${url} ${query['page'] || ''} ${isFrontEnd() ? 'browser' : 'server'}`}</p>;
};
```

## 环境变量

`.env` 里以 `WEB.` 开头的变量会到前端，其他的留在服务器：

```ini
WEB.API_BASE_URL=https://api.example.com
WEB.SITE_NAME=My App
SECRET_KEY=...
```

```ts
import { webEnv } from 'lupine.web';

const base = webEnv('API_BASE_URL', '');
const debug = webEnv('DEBUG', false); // 类型由默认值决定
```

## WebConfig：不用重新发布就能改的配置

服务器把配置写进首个页面的 `<script id="web-setting">`，前端读取；没有 SSR 的壳子里则从绑定的 API 获取，所以是异步的。

```tsx
import { bindWebConfigApi, WebConfig } from 'lupine.web';

bindWebConfigApi('/api/admin/web-config'); // index.tsx

const PosterList = async () => {
  const rows = await WebConfig.get('poster_max_rows', 10);
  return <p>{rows}</p>;
};
```
