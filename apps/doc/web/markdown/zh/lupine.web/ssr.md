---
title: 服务器端渲染
---

# 服务器端渲染（SSR）

对于每个不是 API 路由、也不是静态文件的地址，lupine.api 的服务器运行页面的路由，返回完整的 HTML：内容、标题和 meta 标签、样式和主题。搜索引擎和首次绘制不必等脚本就能拿到页面。

```tsx
import { createSignal, onMount, PageProps, setMeta, setTitle } from 'lupine.web';

export const ProductPage = async (props: PageProps) => {
  const [visits, setVisits] = createSignal(0);
  // 只在浏览器中运行；要写在第一个 await 之前
  onMount(() => {
    const n = Number(localStorage.getItem('visits') || 0) + 1;
    localStorage.setItem('visits', String(n));
    setVisits(n);
  });

  // 服务器和浏览器都会运行：服务器会等待，所以数据会出现在 HTML 里
  const { json } = await props.renderPageFunctions.fetchData(`/api/products/${props.urlParameters['id']}`);
  setTitle(json.name);
  setMeta('og:title', json.name);

  return (
    <article>
      <h1>{json.name}</h1>
      <p>{json.summary}</p>
      <p>{() => (visits() ? `你已经看过 ${visits()} 次` : '')}</p>
    </article>
  );
};
```

## 过程

1. lupine.api 在沙箱中加载一次入口的包（`index.js`），找到 `bindRouter` 绑定的路由。没有 `bindRouter` 的入口原样发送，在浏览器中生成。
2. 收到请求时，用地址运行路由，等待异步的页面和组件，生成 HTML。
3. 把主题、标题、meta 标签、CSS（所有主题、全局样式、`css` 属性）、公开的环境变量（`#web-env`）和网页设置（`#web-setting`）写进 `index.html`，页面写进 `.lupine-root`。
4. 浏览器加载脚本，按同一个地址运行路由，然后**替换** `.lupine-root` 里的内容，这次带上事件和 signal。不做比较，也没有 hydration。

所以页面在两边必须渲染得一样。不一样的部分（窗口大小、`localStorage`）会在浏览器替换时闪一下。

## 代码在哪里运行

| 代码 | 服务器 | 浏览器 |
| --- | --- | --- |
| 组件函数体、异步组件中的 `await` | 是 | 是 |
| signal | 读一次，不跟踪变化 | 跟踪变化 |
| `createMemo` | 每次读取都重新计算 | 缓存 |
| `createEffect`、`onMount` | 否 | 是 |
| 事件处理函数（`onClick` ...） | 否 | 是 |
| `bindDomLoadedEvent(fn)` | 否 | `load` 之后、渲染第一个页面之前运行一次 |
| 模块顶层的代码 | 服务器加载包时运行一次 | 一次 |

- 在浏览器中 `isFrontEnd()` 为 true。
- 服务器用同一份已加载的包渲染所有请求：模块顶层的变量和 signal 由**所有用户**共享。用户自己的数据放在组件里，或放在下面的请求上下文中。
- `onMount` 和 `createEffect` 必须在异步组件的第一个 `await` 之前调用。

## 数据

`props.renderPageFunctions.fetchData(url, body?)` 在两边都能用，返回 `{ json }`（不是 JSON 时返回 `{ text }`）。在服务器上，它在进程内直接调用同一个应用的 API，不发网络请求，并带上本次请求的 Cookie。带 body 时是 POST。

在浏览器中，应用在入口文件里绑定自己的 `fetchData`：

```ts
import { bindRenderPageFunctions, JsonObject } from 'lupine.web';

const baseUrl = (url?: string) => url || '';
const fetchData = async (url: string, body?: string | JsonObject) => {
  const response = await fetch(baseUrl(url), {
    method: body ? 'POST' : 'GET',
    credentials: 'include',
    body: body ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });
  const text = await response.text();
  try {
    return { json: JSON.parse(text) };
  } catch {
    return { text };
  }
};

bindRenderPageFunctions({ fetchData, baseUrl });
```

fullstack 模板的 `web/src/services/fetch-data.ts` 有一个完整版本（原始响应、响应头、文件）。在服务器上直接用 `fetch` 需要完整地址，`fetchData` 不需要。

使用 lupine.native.core 的页面也可以改用它的 `fetchData(url, body?)`：在服务器上进程内调用 API，在浏览器中向同一服务器发 `fetch`，返回 JSON（失败时为 `undefined`）。

拿不到 props 的地方，用 `getRenderPageProps()` 取得正在渲染的页面的 `url`、`query`、`urlParameters` 和 `renderPageFunctions`。

## Cookie 与请求

| 函数 | |
| --- | --- |
| `getEitherCookie(name)` | 读取 Cookie：服务器上读请求的，浏览器中读 `document.cookie` |
| `getServerCookie(name)` | 读取请求的 Cookie（服务器） |
| `getCookie(name)` `setCookie(name, value, days?)` `clearCookie(name)` | 浏览器 |
| `getRequestContext()` | 本次请求的数据：`pageTitle`、`metaData`、`themeName`、`statusCode`，以及存放自己数据的 `devData` |

服务器按请求分别保存请求上下文（AsyncLocalStorage），同时渲染很多请求也不会串。浏览器中只有一个，每个页面重新创建。

```tsx
import { getEitherCookie, getRequestContext, isFrontEnd } from 'lupine.web';

const Greeting = () => {
  const name = getEitherCookie('name');
  return <p>{name ? `欢迎回来，${name}` : '欢迎'}</p>;
};

const Gone = () => {
  if (!isFrontEnd()) getRequestContext().statusCode = 410;
  return <h1>这个页面已删除</h1>;
};
```

## 标题和 meta 标签

渲染时调用的 `setTitle(text)` 和 `setMeta(name, content)` 会写进服务器发送的 HTML：`<title>`，以及 `<!--META-ENV-START-->` 处的 `<meta>` 标签。值会被转义。`setDefaultPageTitle(text)` 是没有设置标题的页面使用的标题。见 [路由](routing)。

## 首个 HTML 中的主题和语言

主题保存在 Cookie（`theme`）里，所以服务器知道它：把主题名写进 `<html data-theme="<!--META-THEME-->">`，把所有主题的 CSS 变量写进一个 `<style>`。页面在任何脚本运行之前就有正确的颜色，之后切换主题只是换一个 `data-theme`。

```ts
import { baseThemes, bindTheme, updateTheme } from 'lupine.web';

bindTheme('light', baseThemes); // 入口文件
updateTheme('dark'); // 浏览器中：设置属性和 Cookie
```

`t()`（lupine.core）的语言也是这样：在服务器上取 Cookie `lang`，没有时取浏览器的 `Accept-Language`；浏览器中 `setLang(code)` 写入 Cookie。页面到达时就是用户的语言。见 [主题](../essentials/themes) 和 [多语言](../essentials/languages)。

## 环境变量与设置

| | 来源 | 读取 |
| --- | --- | --- |
| 公开的环境变量 | `.env` 中以 `WEB.` 开头的变量（只给某个应用用 `<app>.WEB.`）；其他变量留在服务器上 | `webEnv(name, default)` |
| 网页设置 | 服务器上应用设置中名字以 `WEB.` 开头的项，服务器运行时可以修改 | `await WebConfig.get(name, default)` |

```ini
WEB.API_BASE_URL=https://api.example.com
WEB.SITE_NAME=我的网站
DB_PASSWORD=...
```

```tsx
import { webEnv, WebConfig } from 'lupine.web';

const Footer = async () => {
  const site = webEnv('SITE_NAME', '我的网站');
  const rows = await WebConfig.get('pageLimit', 10); // 默认值的类型决定返回类型：number
  return <footer>{`${site}，每页 ${rows} 条`}</footer>;
};
```

两者都在首个页面的 HTML 中（`#web-env`、`#web-setting`），所以在服务器和浏览器中用法相同。不做 SSR 的页面从 API 获取设置：`bindWebConfigApi('/api/admin/web-config')`。

## 只在浏览器中渲染的页面

- 没有 `bindRouter` 的入口（`apps/hello-world`）从不在服务器上渲染。
- 页面可以在服务器上返回一个空节点，在浏览器中再渲染：`if (typeof document === 'undefined') return <div></div>;`。管理页面就是这样做的。
- 只有一部分需要时，先渲染占位内容，在 `onMount` 中填充。

另见：[路由](routing)、[lupine.api](../lupine.api/overview)、[原生应用的网页与 SSR](../native/web-target)。
