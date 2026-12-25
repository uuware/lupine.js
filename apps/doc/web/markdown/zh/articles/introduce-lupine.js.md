---
title: lupine.js 介绍
description: "7 KB 的网页框架，自带服务器端渲染；一个带管理后台的 Node.js 服务器；文档引擎、编辑器、200 多个组件；还有 iOS、Android、鸿蒙、macOS、Windows 原生应用和小程序：一套 TypeScript 代码，一种写法。带你看看盒子里都有什么。"
---

# Lupine.js：网站、服务器和应用，一套 TypeScript 代码

![Lupine.js：网站、服务器和应用，一套 TypeScript 代码](/lupine.js/assets/doc/intro/cover-zh.png)

数一数一个普通产品背后有几套代码：网站，多半是 Next.js；接口，Express 或者 NestJS；管理后台，常常又是一个单独的 React 项目；手机应用用 React Native 或 Flutter；桌面应用用 Electron；文档站再换一个工具。在国内往往还要加一套微信小程序。六七个项目、六七条构建流程、六七份要不停升级的依赖，说的却是同一个产品。

**Lupine.js** 就是从“不想这样做”开始的。它是一组小巧的 TypeScript 包，共用一个思路——*signal 加 TSX，没有虚拟 DOM*——并且把它用在所有地方：

- 网页在服务器上渲染，第一个页面压缩后只有 **7.1 KB**；
- 一个 **Node.js 服务器**，同时托管多个网站，数据库、WebSocket 和**管理后台**都是自带的；
- iOS、Android、鸿蒙、macOS 和 Windows 的**原生应用**：用的是平台自己的控件，不是 WebView，发布包只有 **4 到 6 MB**；
- 同一份应用代码还能做成**微信和抖音小程序**；
- 文档站，富文本、图片和 PDF 编辑器，以及 **200 多个组件**。

它也不是演示项目。我们自己的产品都用它开发：一个带网站和管理后台的音乐应用，还有四十个左右的游戏和工具，每个都有 iOS、Android、macOS、Windows 和网页版本。

![一眼看懂 Lupine.js](/lupine.js/assets/doc/intro/glance-zh.png)

这篇文章带你把整个盒子翻一遍。原生部分是怎么实现的（引擎、各平台的外壳、实测数据），在 [Lupine.js Native 五端实现详解](https://uuware.github.io/lupine.js/zh/articles/lupine-native-5-platforms) 里有详细介绍，这里只简单带过。

## 一个思路，用在所有地方：组件只运行一次

下面是一个完整的功能：一个 API 接口，加上显示它数据的页面。

```ts
// api/src/products.ts — 在服务器上；这个 router 挂在 /api 下
import { apiCache, ApiHelper, ApiRouter } from 'lupine.api';

export const router = new ApiRouter();
router.get('/products/:id', async (req, res) => {
  const id = req.locals.urlParameters.get('id', '');
  const product = await apiCache.getDb().selectOneRow('products', undefined, { id });
  return ApiHelper.sendJson(req, res, product || {}, product ? 200 : 404);
});
```

```tsx
// web/src/pages/product.tsx — 先在服务器上渲染，到了浏览器里再“活”起来
import { createSignal, PageProps, setTitle, CssProps } from 'lupine.web';

export const ProductPage = async (props: PageProps) => {
  const { json } = await props.renderPageFunctions.fetchData(`/api/products/${props.urlParameters['id']}`);
  setTitle(json.name);
  const [qty, setQty] = createSignal(1);

  const css: CssProps = {
    padding: '24px',
    '.price': { fontSize: '28px', fontWeight: 700 },
    '@media (max-width: 600px)': { padding: '12px' },
  };
  return (
    <article css={css}>
      <h1>{json.name}</h1>
      <div class='price'>{() => `¥${(json.price * qty()).toFixed(2)}`}</div>
      <button onClick={() => setQty(qty() + 1)}>再来一件</button>
    </article>
  );
};
```

有几点值得注意：

- **组件函数只运行一次。** `qty` 只和显示价格的那一个文本节点绑在一起，点一下按钮只更新这个节点，别的都不动。没有 diff，组件也不会重新渲染。
- **服务器会等数据。** 在服务器上，`fetchData` 直接在同一个进程里调用 API，不走网络请求，所以浏览器收到的 HTML 里已经有商品、标题和样式了。搜索引擎和慢手机拿到的都是完整的页面。
- **样式就写在标记旁边。** `css` 对象支持嵌套、媒体查询和 `&:hover`，在服务器上就变成一个 class。不需要 CSS 库，也不会先闪一下没样式的页面。细节见 [lupine.web 的 CSS-in-JS](https://uuware.github.io/lupine.js/zh/articles/css-in-js-lupine.js)。
- **没有自己的编译器。** TSX 由 esbuild 打包。响应式是显式的：哪里要跟着 signal 变，就在哪里写一个函数。

用过 SolidJS 的话会觉得很眼熟。区别在于它周围的东西：服务器、应用，以及下面要讲的一切。Lupine 的服务器端渲染和 Next.js、Angular 比起来怎么样，可以看 [SSR：React、Angular 与 lupine.js](https://uuware.github.io/lupine.js/zh/articles/ssr-comparison)。

## 服务器：一个 Node.js 进程，跑多个网站

`lupine.api` 是后端，但它不只是一个路由：

- **一个服务器跑多个应用。** 每个请求按域名分给对应的应用，每个应用有自己的 API、文件、数据目录和数据库。一台小小的 VPS 就能同时跑产品官网、博客和应用的接口。
- **每个域名各自的 HTTPS**，证书更新后不用重启就能生效。
- **每个 CPU 核心一个 worker**，主进程会把挂掉的 worker 重新拉起来。
- **数据库**：默认 SQLite，也可以用 MySQL、MariaDB、SQL Server 和 Oracle，每个应用在 `.env` 里自己选。
- **跨所有 worker 的 WebSocket 房间**：`WsRooms.publish()` 能发到房间里的每个人，不管他的连接在哪个 worker 上。
- **会话、登录校验、限流和安全响应头**，一开始就有。

然后是**管理后台**，每个应用的 `/admin` 下面都有：

![lupine.api 的管理后台：仪表盘、数据表、SQL、发布](/lupine.js/assets/doc/intro/admin-zh.png)

在浏览器里就能查看数据表、执行 SQL、备份和恢复、看日志、看服务器状态、管理访问令牌，还能**发布新版本**：你电脑上的后台把新的构建传到服务器，服务器上的 worker 不用重启就会加载它。你自己写的管理页面也挂在同一个菜单里。对小团队来说，这能省掉相当多的工具。

## 应用：原生控件，还是同样的 TSX

从浏览器换到手机，代码看起来还是一样的：signal、TSX、同样的组件。底下，`<View>` 在 iOS 上是 `UIView`，在 Android 上是 Android 视图，在 macOS 上是 `NSView`，在 Windows 上是用 Direct2D 画出来的方框，在网页上是 `div`。JavaScript 引擎（Hermes 或 QuickJS）直接编进应用里，所以发布包只有 **4 到 6 MB**，不需要另外安装任何东西。

![模板在 macOS、Windows、网页、iOS 和 Android 上](/lupine.js/assets/doc/intro/apps-zh.png)

最近新增的两个目标平台，对国内开发者特别值得一提：

- **纯血鸿蒙（HarmonyOS NEXT）。** 华为最新的手机已经不能装 Android 应用了，这样的设备已经超过 1 亿台。Lupine 用同一份代码就能打出原生鸿蒙应用（[详细经过](https://uuware.github.io/lupine.js/zh/articles/harmonyos-next)）。
- **小程序。** 同一个应用可以做成微信小程序、抖音小程序，或者微信小游戏（[详细经过](https://uuware.github.io/lupine.js/zh/articles/mini-programs)）。

原生部分的细节（为什么没有桥、五个平台的外壳、真机上的包大小和帧率），都在 [Lupine.js Native 五端实现详解](https://uuware.github.io/lupine.js/zh/articles/lupine-native-5-platforms) 里。

## 200 多个组件，每个平台都能用

做应用时，大部分时间都花在组件上，而 `lupine.native.components` 的组件很多：表单和校验、日期时间选择器、底部弹层、对话框和提示、数据表格、看板、甘特图、日历、图表、聊天气泡、签名板、二维码……每个组件只用 TSX 写一次，在各个平台上用原生控件画出来。每个都有浅色和深色主题，都在 iOS、Android、macOS、Windows 和网页上测试过。

![200 多个组件中的一部分](/lupine.js/assets/doc/intro/components-zh.png)

它们在网页里也能用，所以同一个日期选择器既能放在网站上，也能放在应用里。所有组件都可以在 [演示页面](https://uuware.github.io/lupine.js/demo) 里直接在浏览器中试；[组件图鉴](https://uuware.github.io/lupine.js/zh/articles/components-tour) 把它们和对应的代码一起列了出来。

## 编辑器和文档，也都有

有些事只有浏览器做得好，`lupine.web.components` 把其中最重的几样包了下来：

- **HEditor**，富文本编辑器；
- **IEditor**，图片编辑器，能裁剪、旋转、画图和加文字；
- **PEditor**，在网页里阅读和批注 PDF。

![lupine.web.components 的图片编辑器和 PDF 编辑器](/lupine.js/assets/doc/intro/editors-zh.png)

每一个都可以单独作为完整的应用使用：[Lupine Image Editor](https://uuware.github.io/lupine-image-editor/) 和 [Lupine PDF Editor](https://uuware.github.io/lupine-pdf-editor/)。

**lupine.press** 把一个装满 Markdown 的文件夹变成文档站：首页、侧边栏、目录、多语言、浅色和深色主题。因为它本身就是 Lupine 写的，同一份 Markdown 还能打包成手机和电脑上的应用。[lupine.js 的文档](https://uuware.github.io/lupine.js/) 就是用它做的。

## 用起来是什么感觉

几件让日常开发很舒服的事：

- **保存文件，浏览器就刷新。** `npm run dev` 会重新构建网站和服务器，然后刷新页面。
- **真机热重载。** 用 QuickJS 时，`lupine-native dev` 在你保存后 **0.6 到 0.9 秒**就能让真实的 iPhone 或 Android 手机上的应用更新（[时间都花在哪了](https://uuware.github.io/lupine.js/zh/articles/hot-reload)）。
- **测试驱动真正的应用。** `lupine-native test` 在每个平台上点击、输入、检查原生控件，并且截图。这篇文章里几乎所有应用截图，都是这些测试拍的。
- **一台 Mac 打包五个平台。** iOS、Android、macOS、Windows（交叉编译，用 Wine 或虚拟机运行）和网页。Android 和 Windows 也可以在 Docker 里构建。
- **一个参数保护你的代码。** `--aot` 把整个应用编译成机器码，而不是带着可读的 JavaScript 发布（[能保护什么，代价是什么](https://uuware.github.io/lupine.js/zh/articles/js-machine-code)）。

## 从一个已经能跑的应用开始

`create-lupine` 给你一个在所有平台上都已经能运行的项目，连服务器一起：

```bash
npx create-lupine@latest my-app
cd my-app
npm install
npm run dev        # 网站和它的服务器：http://localhost:11080
npm run run-mac    # 应用；还有 run-ios、run-android、run-exe
```

![create-lupine 的模板](/lupine.js/assets/doc/intro/templates-zh.png)

- **fullstack-starter**：账号、带数据库的 API、管理后台，以及应用；
- **fullstack-note**：笔记保存在服务器上，带登录、标签栏和侧边菜单；
- **responsive-starter**：带标签栏或侧边菜单的应用，笔记保存在设备上，还有记账和小工具；
- **doc-starter**：用 Markdown 写文档，可以是网站、GitHub Pages，也可以是应用；
- **cv-starter**：多语言简历，网站和应用都有。

每个模板也是一个 GitHub 仓库，页面都已经上线，安装之前就能先点进去看看。[Lupine Notes and Tools](https://uuware.github.io/lupine-notes-and-tools/) 是一个更大的例子：笔记、日记、记账和小工具，数据保存在设备上或你自己的云存储里。

## 适合你吗？

Lupine.js 是个小项目，团队也小，没有 React 那样的生态，也没有那么多现成的问答。如果你离不开某个 React 库，或者团队很大、大家都已经熟悉 Next.js，这些都要考虑。

下面这些情况，它会很合适：

- 你是一个人或者一个小团队，网站、API **和**应用都要做，维护不了六套技术栈；
- 你在意体积：7 KB 的网页，5 MB 的应用；
- 你希望所有源代码都是能读懂、能单步调试的 TypeScript，没有编译器魔法，也没有藏起来的运行时；
- 你想覆盖鸿蒙、微信、抖音这些国内平台，又不想再写一套代码。

## 试一试

- **GitHub**：[github.com/uuware/lupine.js](https://github.com/uuware/lupine.js)。点个 star，下次想用的时候能找到这个项目。
- **文档**：[uuware.github.io/lupine.js](https://uuware.github.io/lupine.js/)，可以从 [快速开始](https://uuware.github.io/lupine.js/zh/guide/quick-start) 看起。
- **第一个应用**：`npx create-lupine@latest my-app`。

如果你用它做了什么，或者有什么让你不爽的地方，欢迎提 issue，每一条我们都会看。
