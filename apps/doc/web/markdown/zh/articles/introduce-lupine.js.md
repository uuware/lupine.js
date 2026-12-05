---
title: lupine.js 介绍
description: 用一套 TypeScript 代码写网站、Node.js 后端和原生应用。
---

# lupine.js 介绍

lupine.js 用一套 TypeScript 代码写网站、Node.js 后端，以及 iOS、Android、macOS 和 Windows 原生应用。状态用 signal 管理，没有虚拟 DOM；应用使用各平台的原生控件，不是 WebView；也没有专用编译器，TSX 由 esbuild 打包。

![lupine.js](/lupine.js/assets/og-image.png)

## 一个网页

```tsx
import { createSignal, CssProps } from 'lupine.web';

export const Counter = () => {
  const [count, setCount] = createSignal(0);
  const css: CssProps = {
    padding: '24px',
    button: { padding: '8px 16px', '&:hover': { opacity: 0.8 } },
  };
  return (
    <div css={css}>
      <h1>你好</h1>
      <button onClick={() => setCount(count() + 1)}>次数：{count}</button>
    </div>
  );
};
```

组件函数只运行一次。`{count}` 把 signal 和显示它的那一个文本节点连起来；点击时只把新数字写到那里，其他部分不会重新渲染。`css` 对象变成这个元素专属 class 的样式，支持嵌套（`button`、`&:hover`）和媒体查询。

## 一个应用

```tsx
import { createSignal, Text, View } from 'lupine.native.core';
import { Button } from 'lupine.native.components';

export const App = () => {
  const [count, setCount] = createSignal(0);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <Text style={{ fontSize: 24 }}>{() => `次数：${count()}`}</Text>
      <Button title='加一' kind='primary' onPress={() => setCount(count() + 1)} />
    </View>
  );
};
```

同样的 signal，同样的 TSX。`View` 在 iOS 上是 `UIView`，在 Android 上是 Android 视图，在 macOS 上是 `NSView`，在 Windows 上是自绘的方框，在网页上是 `div`。

## 包

| 包 | |
| --- | --- |
| `lupine.core` | signal、渲染、主题、多语言、图标：网页和应用共用 |
| `lupine.web` | 网页前端：TSX、页面路由、CSS-in-JS、与 lupine.api 配合的服务器端渲染（SSR） |
| `lupine.web.components` | 网页编辑器：富文本、图片、PDF |
| `lupine.native.core` | 原生基础组件、平台接口（文件、网络、音频、相机……）、`lupine-native` 命令 |
| `lupine.native.components` | 五个平台通用的组件，也能用在网页里：表单、选择器、弹层、列表、图表、媒体、游戏 |
| `lupine.native.plugins` | 广告、内购、Apple 和 Google 登录、支付、ONNX、PDF |
| `lupine.api` | 后端：一个服务器跑多个应用和域名、路由、静态文件、页面渲染、数据库、会话、管理后台、WebSocket 房间、构建 |
| `lupine.press` | 用 Markdown 做文档站，可以是网站也可以是应用（本站） |
| `create-lupine` | `npx create-lupine my-app`：从模板创建新项目 |

## 目标

- **小**：最小的网页压缩后 6.5 KB，包含 signal、渲染和 CSS-in-JS。原生发布包连同 JavaScript 引擎（Hermes）是 4 到 6 MB。
- **依赖少**：应用里只有 Hermes 和 Yoga（flexbox 布局），构建用 esbuild，服务器端只有少数几个库。
- **内置服务器端渲染**：lupine.api 渲染第一个页面，带上样式、主题和 meta 标签，之后由浏览器接管。
- **一台 Mac 打包五个平台**：iOS、Android、macOS、Windows（交叉编译）和网页。
- **经过实际使用**：我们自己的应用都用它开发，包括一个带网站和管理后台的音乐应用，以及大约四十个游戏和工具，每个都有 iOS、Android、macOS、Windows 和网页版本。

## 开始

```bash
npx create-lupine@latest my-app
cd my-app
npm install
npm run dev                                   # 网站，http://localhost:11080
npm run native -- macos --app=my-app --run    # 应用：还有 ios、android、windows、web
```

| 模板 | |
| --- | --- |
| `doc-starter` | 用 Markdown 写的文档：侧边栏、多语言、主题 |
| `cv-starter` | 用 Markdown 写的多语言简历 |
| `responsive-starter-tabs`、`responsive-starter-sidemenu` | 带标签栏或侧边菜单的应用：保存在设备上的笔记、记账、工具、设置 |
| `fullstack-note` | 带登录、笔记保存在服务器上的应用 |
| `fullstack-starter` | 带账号、API 和数据库、管理后台的应用 |

每个模板都是一个五平台应用，外加一个带服务器的网站。

<img src="/lupine.js/assets/doc/templates/fullstack-note-macos-1-home.png" width="100%" alt="fullstack-note，macOS">

<img src="/lupine.js/assets/doc/templates/fullstack-note-ios-1-home.png" width="200" alt="fullstack-note，iOS"> <img src="/lupine.js/assets/doc/templates/responsive-starter-android-8-finance.png" width="200" alt="responsive-starter，Android"> <img src="/lupine.js/assets/doc/templates/cv-starter-ios-3-chinese.png" width="200" alt="cv-starter，iOS">

## 继续阅读

- [快速开始](../guide/quick-start) 和 [模板](../guide/templates)
- [Signal](../essentials/signals)：一切的基础
- [lupine.web](../lupine.web/overview)、[原生应用](../native/overview)、[lupine.api](../lupine.api/overview)
- 源代码：[github.com/uuware/lupine.js](https://github.com/uuware/lupine.js)
