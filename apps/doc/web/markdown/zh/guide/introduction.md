---
title: 简介
---

# lupine.js 是什么？

lupine.js 用一份 TypeScript 代码写网站、Node.js 后端，以及 iOS、Android、macOS 和 Windows 上的原生应用。组件用 TSX 写，状态是 [signal](../essentials/signals)。

用 `lupine.web` 写的网页：

```tsx
import { createSignal } from 'lupine.web';

export const Counter = () => {
  const [count, setCount] = createSignal(0);
  return (
    <div>
      <p>count: {count}</p>
      <button onClick={() => setCount(count() + 1)}>加一</button>
    </div>
  );
};
```

用 `lupine.native.core` 写的原生应用，做的是同一件事：

```tsx
import { Button, createSignal, Text, View } from 'lupine.native.core';

export const Counter = () => {
  const [count, setCount] = createSignal(0);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <Text style={{ fontSize: 24 }}>{() => `count: ${count()}`}</Text>
      <Button title='加一' onPress={() => setCount(count() + 1)} />
    </View>
  );
};
```

组件函数只运行一次。`count` 只和显示它的那一处文字连在一起，点一下只改那处文字，别的都不动。

## 为什么这样设计

- **没有虚拟 DOM。** 没有要比较的树。signal 知道哪些地方读过它（一段文字、一个属性、列表的一行），新值直接写到那里。
- **没有自己的编译器。** 普通的 TSX，由 esbuild 打包。所以要写 `{count}`（一个函数，会跟着变），而不是 `{count()}`（一个值，只读一次）。
- **用各平台自己的控件。** 原生应用在 iOS 上用 UIKit，macOS 上用 AppKit，Android 上用 Android 的 View，Windows 上用 Direct2D 自己绘制。没有 web view。JavaScript 引擎（Hermes 或 QuickJS）直接链接进程序。
- **体积小。** 带 signal、渲染和 CSS-in-JS 的最小网页压缩后 7.1 KB。原生应用的发布包连同 JavaScript 引擎，在每个平台上都是 4 到 6 MB。
- **内置服务器端渲染（SSR）。** `lupine.api` 在服务器上渲染 `lupine.web` 的页面，搜索引擎和首屏拿到的就是完整的 HTML，之后由浏览器接手。
- **一台 Mac 出五个平台。** iOS、Android、macOS、Windows（交叉编译，用 Wine 运行）和网页。Android 和 Windows 也可以在 Docker 里或直接在 Windows 上构建。

## 各个包

```text
lupine.core                      signal、渲染器、主题、多语言、图标
├─ lupine.web                    DOM、路由、CSS-in-JS、SSR
│  ├─ lupine.web.components      网页用的编辑器
│  ├─ lupine.api                 后端：SSR、数据库、管理后台
│  └─ lupine.press               Markdown 文档站点
└─ lupine.native.core            View、Text …、平台功能、lupine-native 命令、外壳
   ├─ lupine.native.components   五个平台通用的组件（网页里也能用）
   ├─ lupine.native.plugins      支付、登录、广告、PDF、ONNX
   └─ lupine.cms                 在设计器里做的网站，网页和应用通用（配合 lupine.api）
```

| 包 | 是什么 |
| --- | --- |
| `lupine.core` | 大家共用的部分：signal、渲染器（`Show`、`For`）、主题（`defaultThemes`、`deriveTheme`）、多语言（`t`、`addTexts`）、图标（`lupine.core/icons`）、页面 meta 和一些小工具。`lupine.web` 和 `lupine.native.core` 会转出它的全部内容，应用从这两个包导入即可 |
| `lupine.web` | 网页前端：在 DOM 上运行的 TSX、`PageRouter`、CSS-in-JS（`css` 属性）、以 CSS 变量实现的主题，以及和 `lupine.api` 配合的 SSR |
| `lupine.web.components` | 只用于网页的部分：富文本、图片和 PDF 编辑器，PDF 阅读器，canvas 和拖动工具 |
| `lupine.native.core` | 原生应用：基础组件（`View`、`Text`、`TextInput`、`Image`、`ScrollView`、`List`、`Canvas`、`GL` …）、平台功能（存储、文件、网络、音频、相机、通知 …）、`lupine-native` 命令，以及 iOS、Android、macOS、Windows 和网页的外壳 |
| `lupine.native.components` | 五个平台通用的组件：主题、多语言、路由、`Screen`、表单、选择器、浮层（`ActionSheet`、`MessageBox`、`Toast`）、列表、图表、媒体、游戏。在 `lupine.web` 页面里也能用 |
| `lupine.native.plugins` | 可选插件：AdMob、支付宝、Apple 和 Google 登录、ONNX、PDF、应用内购买、微信 |
| `lupine.api` | Node.js 后端：一个服务器跑多个应用和域名、API 路由、静态文件、SSR、数据库、会话、管理后台、实时房间，还有 `lupine-build` |
| `lupine.press` | 用 Markdown 做文档站点，可以是网页，也可以是应用（本站就是） |
| `lupine.cms` | CMS：页面在 `lupine.api` 后台的可视化设计器里做，由 lupine.native 在网页（SSR）和应用里渲染；数据（集合、表单）、流程、整个网站的导出和导入 |
| `create-lupine` | `npx create-lupine`：从模板新建项目 |

## 什么情况用哪个包

| 你在写 | 从这里导入 |
| --- | --- |
| 网站的页面或组件 | `lupine.web`；`lupine.native.components` 的组件也能用；编辑器来自 `lupine.web.components` |
| 应用的界面（iOS、Android、macOS、Windows、网页） | `lupine.native.core` 和 `lupine.native.components`。这部分代码里不能有 `document`、`window` 或 `lupine.web` |
| 网站的 API | `lupine.api` |
| 文档站点 | `lupine.press` |
| 页面、数据和流程都在设计器里做的网站 | `lupine.cms` |

signal 在哪里都一样：网页从 `lupine.web` 导入，应用从 `lupine.native.core` 导入。不需要自己把 `lupine.core` 加到应用里。

`create-lupine` 的每个模板都把它们组合在一起：`app/` 里是应用（lupine.native），`web/` 里是网站的页面（lupine.web，显示应用的网页版），`api/` 里是 API（lupine.api）。见[模板](templates)。

## 接下来

- [快速上手](quick-start)：几分钟内跑起一个项目
- [Signal](../essentials/signals) 和[组件与渲染](../essentials/rendering)
- [lupine.web](../lupine.web/overview)、[原生应用](../native/overview)、[后端](../lupine.api/overview)
