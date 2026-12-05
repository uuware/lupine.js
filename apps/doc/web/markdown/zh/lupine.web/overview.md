---
title: 概览
---

# lupine.web

一个 lupine.web 网站由两部分组成：绑定路由的入口文件，以及带几个占位符的 `index.html`。lupine.api 的服务器把每个页面渲染进这份 HTML（SSR）；浏览器加载打包后的脚本，再渲染一次页面并绑定事件。

```tsx
// web/src/index.tsx
import { baseThemes, bindRouter, bindTheme, createSignal, PageRouter, setDefaultPageTitle, setTitle } from 'lupine.web';

const Home = () => {
  const [count, setCount] = createSignal(0);
  return (
    <main>
      <h1>首页</h1>
      <button onClick={() => setCount(count() + 1)}>{() => `点击了 ${count()} 次`}</button>
      <a href='/about'>关于</a>
    </main>
  );
};

const About = () => {
  setTitle('关于');
  return <h1>关于</h1>;
};

bindTheme('light', baseThemes);
setDefaultPageTitle('我的网站');

const pageRouter = new PageRouter();
pageRouter.use('/', Home);
pageRouter.use('/about', About);
bindRouter(pageRouter);
```

组件只运行一次。JSX 里的 `{() => ...}` 等函数就是 signal 变化时更新的地方，见 [Signal](../essentials/signals) 和 [组件与渲染](../essentials/rendering)。点击 `/about` 的链接会在当前页面里打开新页面，不会重新加载文档。

## index.html

```html
<!DOCTYPE html>
<html data-theme="<!--META-THEME-->">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title><!--META-TITLE--></title>
    <!--META-ENV-START-->
    <!--META-ENV-END-->
    <script defer src="{SUBDIR}/index.js?t={hash}"></script>
  </head>
  <body>
    <div class="lupine-root"></div>
  </body>
</html>
```

| 占位符 | 替换为 | |
| --- | --- | --- |
| `<!--META-THEME-->` | 主题名（Cookie `theme`，没有时用 `bindTheme` 的默认主题） | 可选 |
| `<!--META-TITLE-->` | 页面标题 | 必需 |
| `<!--META-ENV-START-->` `<!--META-ENV-END-->` | meta 标签、主题和全局样式、`<script id="web-env">`、`<script id="web-setting">` | 必需，放在标题之后 |
| `<div class="lupine-root">` | 页面渲染到这里 | 必需，放在 meta 标记之后 |
| `{SUBDIR}` | 入口所在目录（`lupine.json` 的 `outdir`），`/` 时为空 | 构建时 |
| `{hash}` | 每次构建都不同，让浏览器加载新的脚本 | 构建时 |

缺少标记或顺序不对时，服务器会拒绝这个模板。`{SUBDIR}` 和 `{hash}` 由 `lupine-build` 在复制文件时替换。

## lupine.json

应用在 `lupine.json` 中列出网页入口。每个入口是一个独立的包，有自己的 `index.html`，放在 `outdir` 下：

```json
{
  "name": "my-site",
  "webEntryPoints": [
    { "index": "web/src/index.tsx", "html": "web/src/index.html", "outdir": "/" },
    { "index": "web/src/admin/index.tsx", "html": "web/src/admin/index.html", "outdir": "/admin" }
  ]
}
```

服务器用最近目录的入口渲染一个地址：`/admin/users` 用 `/admin` 的包，其余用 `/` 的包。见 [项目结构](../guide/project) 和 [开发与构建](../guide/dev-build)。

## 页面如何启动

1. 在服务器上，lupine.api 在沙箱中加载一次 `index.js`。`bindRouter` 登记路由；对每个不是 API 路由、也不是静态文件的地址，服务器运行这个路由，把结果写进 `index.html`（[服务器端渲染](ssr)）。
2. 在浏览器中，`bindRouter` 等到 `load` 事件，读取 `#web-env` 和 `#web-setting`，按当前地址运行路由，然后**替换** `.lupine-root` 里的内容。这里不做比较，也没有 hydration，所以页面在两边必须渲染得一样。
3. 之后，站内链接、`initializePage(url)` 以及浏览器的后退/前进按钮都会重新运行路由并替换页面（[路由](routing)）。

没有调用 `bindRouter` 的入口只在浏览器中生成，服务器原样发送 `index.html`。`apps/hello-world` 就是这样，用 `mountInnerComponent` 挂载：

```tsx
import { createSignal, isFrontEnd, mountInnerComponent } from 'lupine.web';

const Hello = () => {
  const [count, setCount] = createSignal(0);
  return <button onClick={() => setCount(count() + 1)}>count: {count}</button>;
};

if (isFrontEnd()) mountInnerComponent('.lupine-root', <Hello />);
```

## 一个 import 就够

`lupine.web` 重新导出了 `lupine.core`，所以 signal（`createSignal`、`createEffect`、`onMount` ...）、`For` / `Show`、`setTitle` / `setMeta`、`t` 和各种小工具都和路由来自同一个 import。原生应用从 `lupine.native.core` 导入同样的名字。

## 在页面中使用 lupine.native.components

lupine.web 和 lupine.native 用同一个渲染器，所以 [lupine.native.components](../native-components/overview) 的组件（按钮、表单、弹层、列表、图表）可以放在页面里，与 HTML 元素混用。两个 import 把基础组件（`View`、`Text` ...）带进页面：`lupine.native.core/web` 用于浏览器，`lupine.native.core/web/server` 用于服务器渲染的页面。

```tsx
import 'lupine.native.core/web';
import 'lupine.native.core/web/server';
import { Button, Toast } from 'lupine.native.components';

export const SavePage = () => (
  <section>
    <h1>设置</h1>
    <Button title='保存' kind='primary' onPress={() => Toast.success('已保存')} />
  </section>
);
```

create-lupine 的模板更进一步：网站的页面就是一个完整的 lupine.native 应用，和在 iOS、Android、macOS、Windows 上运行的是同一份代码。

```tsx
// 模板的 web/src/index.tsx
import { bindRouter, PageRouter, setDefaultPageTitle } from 'lupine.web';
import { AppPage } from '../../app/src/index.web';
import 'lupine.native.core/web/server';

setDefaultPageTitle('Lupine Responsive Starter');

const pageRouter = new PageRouter();
pageRouter.use('*', AppPage, { keep: true });
bindRouter(pageRouter);
```

服务器把当前地址对应的页面连同应用一起渲染出来，搜索引擎能看到文字。`keep: true` 让应用只创建一次；地址变化时，应用用自己的路由跟随地址，输入的内容和滚动位置都保留。网站自己的页面放在 `pageRouter` 中应用之前（[路由](routing)、[网页与 SSR](../native/web-target)）。

<img src="/lupine.js/assets/doc/templates/fullstack-starter-web-1.png" width="560" alt="浏览器中的 fullstack-starter 模板">

## lupine.api

服务器是 [lupine.api](../lupine.api/overview)：它提供静态文件、应用的 API 路由和渲染好的页面，一个进程可以服务多个应用和域名。页面从同一服务器的 API 获取数据，在服务器上不经过网络请求（[服务器端渲染](ssr)）。

另见：[路由](routing)、[服务器端渲染](ssr)、[模板](../guide/templates)。
