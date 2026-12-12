---
title: 网页与 SSR
---

# 网页与 SSR

## 构建

应用的网页版通常就是 lupine.api 的网站（`npm run dev`）：页面 import 应用，在服务器上渲染，在浏览器里启动，见下面的「应用作为网站的页面」。

<img src="/lupine.js/assets/doc/templates/responsive-starter-web-1.png" width="560" alt="浏览器里的 responsive-starter 模板">

浏览器里的 `responsive-starter` 模板：窗口较宽时，标签栏变成侧边菜单，和桌面上一样。

`lupine-native web` 生成一个不需要服务器的静态页面，用于只有文件的网站和测量：

```bash
npx lupine-native web --app=apps/my-app --release
```

`<nativeOut>/<package.json 的 name>/web` 里是 `index.html`（它自己生成，带应用的标题；有 `lupineNative.icon` 时还有图标和 manifest）、`app.js` 和 `assets`，放到任何静态服务器或直接作为文件打开都可以。`--watch` 在开发时自动重新打包。

- 布局是 CSS flexbox，组件是真实的 DOM 元素；文字可以选择，输入框是原生的。
- `runApp(App, element)` 把应用放进页面的一部分；返回的函数移除它。

## SSR

```tsx dom
import { renderToString } from 'lupine.native.core/web/server';
import { App } from './app';

const { html, css } = await renderToString(App);
const page = `<!doctype html><style>${css}</style><body>${html}<script src="/app.js"></script></body>`;
```

`renderToString` 会等待异步组件，组件在创建时取到的数据会在页面里。effect 和 `onMount` 不运行。（lupine.web 的站点里由页面渲染应用，见下面。）浏览器里 `runApp` 再渲染一次并绑定事件（没有 hydration），所以前后要看起来一样：

- **宽度用 css。** 样式值 `media({ base: 'column', mobileAbove: 'row' })` 用网页的断点（lupine.core 的 `MediaQueryMaxWidth`：`mobileAbove` 是宽于 767px，和 `isWide()` 一样，还有 `tabletAbove`、`desktopAbove`）。在 native 平台和浏览器里它跟着窗口变；在服务器的页面里是 css 规则（`@media`），任何脚本运行之前就显示正确的值。`isWide()` 和 `windowInfo()` 在服务器上只能猜（手机的宽度）。lupine.native.components 的 `NavBar`、`Pages side`、`Columns` 就是这样做的。
- **数据，两种方式。** 大部分应用在 `onMount` 里取：服务器的页面里没有，浏览器再补上。想要更好的第一页，就在渲染时取（异步组件），服务器会等它：

```tsx dom
import { fetchData, Text } from 'lupine.native.core';

const Note = async (p: { id: string }) => {
  const data = await fetchData<{ note: { text: string } }>(`/api/notes/${p.id}`);
  return <Text>{data?.note.text ?? 'No such note'}</Text>;
};
```

  服务器渲染页面时，`fetchData` 直接调用应用的 API（不走网络，带着这次请求的 cookie）；浏览器里是对同一个服务器的 `fetch`；其他地方传完整的地址。
- **模块的变量里不能有用户的数据。** 服务器用同一份代码渲染所有请求，模块和它们的 signal 是所有请求共用的。属于一次请求的东西在 `serverRequest()` 里：地址（`url`）、cookie、浏览器的语言，以及放这次请求的值的 `data`。lupine.native.components 的路由器、主题和语言都从这里读。
- **副作用**（计时器、订阅、DOM、storage）只放在 `onMount` 或 effect 里。

## 放进 lupine.web 的站点

lupine.web 和 lupine.native 用同一个渲染器（`lupine.core/render` 的），所以原生组件就是页面里普通的组件，里面也可以放 html 元素。两个 import 把基本元素（View、Text……）带进页面：`lupine.native.core/web` 给浏览器，`lupine.native.core/web/server` 给服务器渲染的页面（一个 bundle 里两个都有）。少了哪个，控制台会说。

```tsx web
import 'lupine.native.core/web';
import 'lupine.native.core/web/server';
import { Text, View } from 'lupine.native.core';
import { Chart } from './chart'; // 用 lupine.native.core 写的组件

export const SalesPage = () => (
  <section>
    <h2>销售</h2>
    <View style={{ height: 300 }}>
      <Chart />
      <Text>
        按月，<a href='/sales/2026'>2026</a>
      </Text>
    </View>
  </section>
);
```

- 服务器和页面一起渲染它们，前面放它们要的 css（基础样式和 `media()` 的规则）；浏览器把页面再渲染一次，和 lupine.web 的每个页面一样。
- 基本元素的 `ref` 是它的 handle（`measure()`、`focus()`、`scrollTo()`），html 元素的是元素本身。
- 文字直接放在 `View` 里只在 web 上可以，原生平台要放在 `<Text>` 里。
- 没有网站、整个应用：`lupine.native.core/web` 的 `runApp(App, element)`，`lupine-native web` 就是这样。

## 应用作为网站的页面

lupine.api 的网站（`npm run dev`）可以把应用作为页面：`app/src/index.web.tsx` 的 `AppPage` 是路由的一个页面，带 `keep: true`。lupine.web 只创建它一次，之后一直保留。地址变化时（应用里换页、浏览器的后退按钮），应用不会重新渲染，由 `followAddress()`（lupine.native.components 的 `router.followUrl()`）切换到地址对应的页面（真正的路径 `/me`；`lupine-native web` 的静态页面地址不变）。输入的内容、滚动的位置、打开的页面都保持原样。

```tsx web
// app/src/index.web.tsx
import { onCleanup, serverRequest, View } from 'lupine.native.core';
import { router } from 'lupine.native.components';
import { App } from './app';

export const followAddress = () => router.followUrl();

// 应用作为网站的页面；在浏览器里跟着地址走
export const AppPage = () => {
  if (!serverRequest()) onCleanup(followAddress());
  return (
    <View style={{ height: '100%' }}>
      <App />
    </View>
  );
};
```

```tsx web
// apps/my-app 的 web/src/index.tsx（lupine.json 里 "nativeApp": "app"）：页面和应用是一个 bundle
import { bindRouter, PageRouter } from 'lupine.web';
import { AppPage } from '../../app/src/index.web';
import 'lupine.native.core/web/server';

const pageRouter = new PageRouter();
pageRouter.use('*', AppPage, { keep: true });
bindRouter(pageRouter);
```

不加 `keep` 的话，浏览器每次后退、前进，lupine.web 都会重新创建应用：输入的内容和滚动的位置都没了，应用还要重新加载数据。

`keep` 只对 web 有意义：iOS、Android、macOS、Windows 上没有 PageRouter，`runApp` 只创建一次应用。网站自己的页面和 filter（例如登录检查）放在同一个路由里、应用之前；显示它们的时候应用被隐藏，浏览器历史里属于它们的位置也归它们。lupine.web 的链接（网站页面里的 `<a href='/'>`）或后退按钮让应用重新显示时，lupine.web 会通知它（`window` 上的事件 `lupine-kept`），`router.followUrl()` 打开这个地址的页面：

```tsx web
const pageRouter = new PageRouter();
pageRouter.use('/note/:id', NotePage); // 网站自己的页面，服务器渲染；<a href='/'> 回到应用
pageRouter.use('*', AppPage, { keep: true });
```

自己跟地址走的应用（hash、自己的路由）也要听 `lupine-kept`，像 `apps/native-demo` 的 `#part` 那样。

服务器上，应用按这次请求渲染（见上面的 SSR）：

| | 来自 |
| --- | --- |
| 页面（一个 tab，和上面的页面） | 地址；应用不认识的地址：`notFound`，状态码 404 |
| 主题 | cookie `theme`（lupine.core 的 `AppKeys.theme`）；`system` 按浏览器写的 cookie `color-scheme`；都没有就是浅色 |
| 语言 | cookie `lang`（`AppKeys.lang`），没有就用浏览器要的（`Accept-Language`），再没有就是 `setLanguages` 的第一个 |
| 标题、meta 标签 | lupine.native.core 的 `setTitle('...')`、`setMeta('og:title', '...')`（或路由的 `title`）；在浏览器里改 `document.title` 和 meta 标签；macOS、Windows 上 `setTitle` 改窗口的标题 |
| 状态码 | lupine.native.core 的 `setStatus(404)`；路由在 `notFound` 时会自动设置 |

在 web 上，`storage` 把 `AppKeys` 存在 cookie 里，名字和 lupine.web 用的一样，所以服务器知道。浏览器把页面和里面的应用再渲染一次。所有模板和 `apps/native-demo`（带 `/note/:id`）都用 `keep`。

## 文件夹里的静态页（GitHub Pages）

没有服务器的页面（`lupine-native web`，或 lupine-build 的一个有自己 `index.html` 的 webEntryPoint）用 `paths: true` 也能跟随地址。`base` 是它所在的文件夹：应用里的路径不带它（地址栏里 `/me` 是 `/my-project/me`）。

```tsx web
// web/src/my-project/index.tsx：https://<user>.github.io/my-project/ 的页面
import { router } from 'lupine.native.components';
import { runApp } from 'lupine.native.core/web';
import { App } from '../../../app/src/app';

router.followUrl({ paths: true, base: '/my-project' });
runApp(App, document.querySelector<HTMLElement>('.lupine-root') || document.body);
```

GitHub Pages 用 `404.html` 回答它没有的地址；模板里的 404.html 把它转给页面：`/my-project/?redirect=/my-project/me`，`followUrl` 打开那一页。`npx create-lupine` 的模板都有这样的页面（`web/src/github-pj-name`，`npm run build`，`npm run cp-docs`）。

## 只能在网页上用的组件（编辑器）

只给网页用的应用，可以用直接操作 DOM 的组件，比如 lupine.web.components 的编辑器（`IEditor`、`PEditor`、`HEditor`）。它们外面的页面（标题栏、菜单、设置）和其他平台一样，用 lupine.native.components 来做。[lupine-image-editor](https://github.com/uuware/lupine-image-editor) 和 [lupine-pdf-editor](https://github.com/uuware/lupine-pdf-editor) 就是这样做的。

```tsx web
/** @jsxImportSource lupine.web */
// app/src/pages/editor.tsx：唯一有 html 元素的文件，所以用 lupine.web 的 JSX
import { createEffect, onMount } from 'lupine.core';
import { webThemeVars } from 'lupine.web';
import { theme } from 'lupine.native.components';
import { IEditor } from 'lupine.web.components';

export const EditorView = () => {
  let box: HTMLElement | undefined;
  let container!: HTMLElement;
  // 应用主题的颜色，变成编辑器读取的 CSS 变量
  const colors = () => {
    const vars = webThemeVars(theme());
    if (box) for (const [name, value] of Object.entries(vars)) box.style.setProperty(name, String(value));
  };
  createEffect(colors);
  onMount(() => {
    colors();
    IEditor.getEditor(container);
  });
  return (
    <div style={{ width: '100%', height: '100%', position: 'relative', isolation: 'isolate' }} ref={(el: HTMLElement) => (box = el)}>
      <div style={{ width: '100%', height: '100%' }} ref={(el: HTMLElement) => (container = el)}></div>
    </div>
  );
};
```

- **一个文件用另一种 JSX。** 应用用的是 lupine.native.core 的 JSX（`app/tsconfig.json` 的 `jsxImportSource`）。文件开头写 `/** @jsxImportSource lupine.web */`，这一个文件就用 lupine.web 的 JSX，可以写 html 元素和 `css`。其他文件不用改，编辑器在里面就是普通组件：`<View style={{ flex: 1 }}><EditorView /></View>`。`app/tsconfig.json` 的 `lib` 要加上 `"dom"`。
- **`isolation: 'isolate'`。** 这类组件常常用 `position: absolute` 加 `z-index` 在自己上面放东西（比如 `IEditor` 的缩放条）。外面没有自己的层叠上下文的话，这些东西会盖在抽屉菜单和滑入的页面上面（`SideMenu`、`Pages`）。
- **主题的颜色。** lupine.web 的组件读 CSS 变量（`--primary-bg-color`、`--primary-color`……）。lupine.native.components 的应用没有这些变量，颜色在 `theme()` 里。lupine.web 的 `webThemeVars(theme)` 用主题生成这些变量；主题变了（菜单里切换浅色/深色、`setThemePref`），effect 会重新设置。
- 这样的应用只能在网页上用：iOS、Android、macOS、Windows 没有 DOM。
