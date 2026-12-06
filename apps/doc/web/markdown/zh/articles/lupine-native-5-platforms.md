---
title: Lupine.js Native 五端实现详解
description: "一次彻底的重构：用同一份 TypeScript + Signals 代码直接驱动 iOS、Android、macOS、Windows 原生控件与 SSR 网页，无 WebView、无虚拟 DOM，原生发布包仅 4–6 MB。"
---

# Lupine.js 的 Native 5 端实现：一套代码覆盖 iOS、Android、macOS、Windows 和 Web

在 Lupine.js 第一次发布时（[*Lupine.js - The Lightweight Frontend & Efficient Backend Framework*](https://dev.to/uuware/lupinejs-the-lightweight-frontend-efficient-backend-framework-21ok)），它的核心目标是：用不到 7 KB 的前端和极简的 Node.js 后端，开箱即用地提供服务端渲染（SSR）和内置 CSS-in-JS，摆脱现代重型元框架的臃肿。

在这之后，我们对整个框架做了一次非常彻底的重构。如今的 **Lupine.js 1.x** 将“极小体积、零黑盒魔法、完全掌控”的设计哲学从浏览器延伸到了全平台。

借助全新的 **`lupine.native`**，同一份 TypeScript / TSX 代码库可以直接覆盖 **5 个端设备**：
- **iOS**（UIKit 原生控件）
- **Android**（Android 原生视图 / Kotlin + JNI）
- **macOS**（AppKit 原生控件）
- **Windows**（单窗口 Win32 + Direct2D & DirectWrite 自绘与原生输入控件）
- **Web**（标准 DOM，支持静态页面与 `lupine.web` + `lupine.api` 完整 SSR）

**没有 WebView，没有虚拟 DOM，也没有专用编译器。** 同一份 TSX 和 Signals 直接驱动各个平台的真实控件，内置链接 JavaScript 引擎后的原生发布包只有 **4 到 6 MB**。

<img src="/lupine.js/assets/doc/templates/fullstack-note-macos-1-home.png" width="640" alt="macOS fullstack-note">

| Windows (`responsive-starter`) | Web (`doc-starter`) |
| :---: | :---: |
| <img src="/lupine.js/assets/doc/templates/responsive-starter-windows-8-finance.png" width="360" alt="Windows"> | <img src="/lupine.js/assets/doc/templates/doc-starter-web-1.png" width="360" alt="Web"> |

| iOS (`fullstack-note`) | iOS (`cv-starter`) | Android (`fullstack-note`) | Android 深色 (`responsive-starter`) |
| :---: | :---: | :---: | :---: |
| <img src="/lupine.js/assets/doc/templates/fullstack-note-ios-1-home.png" width="180" alt="iOS Home"> | <img src="/lupine.js/assets/doc/templates/cv-starter-ios-3-chinese.png" width="180" alt="iOS CV"> | <img src="/lupine.js/assets/doc/templates/fullstack-note-android-8-components.png" width="180" alt="Android Components"> | <img src="/lupine.js/assets/doc/templates/responsive-starter-android-11-dark.png" width="180" alt="Android Dark"> |

---

## 为什么选择“第三条路”？

目前常见的“一次编写，到处运行”方案主要分为两类：

1. **网页套壳（WebView / Electron / Tauri）**：Web 代码复用度高，但需要携带浏览器内核或受限于系统 WebView 的差异与内存开销，难以拥有真正原生的交互和轻量体量。
2. **虚拟 DOM + 异步原生桥接**：虽然能渲染原生视图，但每次状态变化都要在 JS 里做虚拟 DOM Diff，再把变更指令跨线程序列化发给原生 UI 线程，在快速输入、列表滚动或高频手势时容易出现“慢一拍”的问题。

**`lupine.native` 走了第三条路：**

1. **细粒度 Signals，没有虚拟 DOM**：组件函数**只运行一次**。JSX 中的响应式表达式（如 `{count}` 或 `{() => ...}`）直接与对应原生控件或 DOM 节点的单个属性绑定，更新状态时只修改那一个控件的属性。
2. **JS 同步运行在 UI 线程**：一次点击或输入事件、它触发的所有 Signal 更新、以及一次 **Yoga** Flexbox 布局计算都在同一步内同步完成，输入框和手势跟手，不会比线程桥接慢半拍。
3. **没有专用编译器**：使用标准的 TSX 语法和 **esbuild** 打包。想让某个位置响应状态变化，只需要传入函数（`{count}` 或 `{() => count() * 2}`），语义清晰、无任何编译期黑魔法。

---

## 代码长什么样？

下面这个包含响应式输入和按钮状态的应用，无需修改任何业务代码，就可以同时跑在 iOS、Android、macOS、Windows 和 Web 五个平台上：

```tsx
import { createSignal, Platform, Text, TextInput, View } from 'lupine.native.core';
import { Button } from 'lupine.native.components';
import { runApp } from 'lupine.native.core/native'; // 网页端为 'lupine.native.core/web'

export const App = () => {
  const [name, setName] = createSignal('');
  return (
    <View style={{ flex: 1, padding: 24, gap: 12, justifyContent: 'center' }}>
      <Text style={{ fontSize: 24, fontWeight: '700' }}>
        {() => `你好 ${name() || Platform.OS}`}
      </Text>
      <TextInput value={name} onChangeText={setName} placeholder='你的名字' />
      <Button
        title='清空'
        kind='primary'
        disabled={() => !name()}
        onPress={() => setName('')}
      />
    </View>
  );
};

runApp(App);
```

在键盘输入过程中，`App` 组件函数**不会重新执行**；只有 `Text` 对应的原生控件文本（`UILabel` / `TextView` / `NSTextField` / DirectWrite 文本 / DOM 节点）以及 `Button` 的禁用状态会被直接更新。

---

## 重构后的核心架构拆解

为了让同一套核心能力无缝覆盖 Web 和四个原生平台，我们在这次重构中把整个框架重新分层：

```text
app/src (TSX) ──esbuild──▶ app.js / app.hbc (+ 资源文件)
  ├── lupine.native.components   主题、多语言、路由、Screen、表单、弹层、列表、图表、游戏组件
  ├── lupine.native.plugins      微信、支付宝、Apple/Google 登录、RevenueCat 内购、AdMob、PDF、ONNX
  └── lupine.native.core         基础原语、平台能力、Yoga 布局、`lupine-native` CLI
        ├── shells/ios           Objective-C++ ──▶ UIKit (iOS 15.1+)
        ├── shells/android       Kotlin + JNI  ──▶ Android Views (API 24+)
        ├── shells/macos         Objective-C++ ──▶ AppKit (macOS 11+)
        ├── shells/windows       C++ Win32     ──▶ Direct2D & DirectWrite + OpenGL 3.3 (Windows 10+)
        └── shells/web           TypeScript    ──▶ DOM + SSR (`renderToString`)
  └── lupine.core                Signals、区域渲染器、主题、多语言、图标（与 lupine.web 共用）
```

### 1. Web 与 Native 共用同一套渲染核心（`lupine.core`）
我们把响应式系统（`createSignal`、`createMemo`、`createEffect`）以及基于 Region 的节点/列表增量更新器抽离成零依赖、不假设 DOM 存在的 **`lupine.core`**。

无论是面向网站的 **`lupine.web`**，还是面向五端应用的 **`lupine.native.core`**，底层都跑在同一套渲染器上。每个平台只需要实现一个极简的 `Host<N>` 接口（创建节点、设置属性、绑定事件、插入/移除节点）。

### 2. JS 引擎直接静态链接进程序：Hermes（默认）与 QuickJS-ng
发布应用时不需要在 `.exe` 旁边附带一堆 `.dll` 或外部框架。**`lupine.native` 会从源码编译 JS 引擎并直接静态链接进可执行文件**：

- **Hermes（默认）**：构建时将 JS 编译为 Hermes 字节码（`.hbc`）。
  - 在 **iOS、Android 和 macOS** 上，C++ 层通过 **JSI**（`engine_jsi.cpp`）直接与 Hermes 通信。
  - 在 **Windows** 上，从源码编译的 Hermes 同样走 JSI，整个 `.exe` 在 macOS 或 Linux 上用 `llvm-mingw` 直接交叉编译。使用 `--hermes=prebuilt` 时，应用通过 **Node-API C ABI**（`engine_napi.cpp`）调用微软预编译的 `hermes.dll`——纯 C 接口，所以这种 `.exe` 同样可以在 macOS 或 Linux 上交叉编译！
- **QuickJS-ng（`--engine=quickjs`）**：支持 iOS、Android、macOS 和 Windows，发布包体积再缩小约六分之一到三分之一，垃圾回收停顿更短。

### 3. 五端外壳（Shell）的实现方式
- **iOS（`shells/ios`）与 macOS（`shells/macos`）**：Objective-C++ 外壳直接驱动 `UIKit`（`UIView`、`UILabel`、`UIGestureRecognizer`、`CALayer` 动画）和 `AppKit`（`NSView`、桌面窗口管理、菜单和外部进程调用）。
- **Android（`shells/android`）**：Kotlin 原生视图（`Views.kt`、`Input.kt`、`GLView.kt`、`Camera.kt` 等）配合轻量 C++ JNI 层（`android_host.cpp`）。
- **Windows（`shells/windows`）**：一个原生 Win32 窗口用 **Direct2D 和 DirectWrite** 绘制整棵 Yoga 视图树，无需安装任何外部运行时即可生成单文件 `.exe`；仅聚焦中的输入框、`<Video>` 和 `<WebView>` 使用系统原生控件，`<GL>` 使用 OpenGL 3.3。同时内置了纯软件光栅化回退（`LUPINE_RENDERER=software`），让你可以在 Mac / Linux 上直接通过 **Wine** 运行和测试 `.exe`。
- **Web（`shells/web`）**：渲染为标准 DOM 元素和 CSS Flexbox 布局。更重要的是，五端应用可以直接作为 **`lupine.web` + `lupine.api` 全栈站点的一部分，享受完整的 SSR**：
  - 服务端 `renderToString` 会等待异步组件（`fetchData()`）完成数据拉取，并根据 `media({ base: 'column', mobileAbove: 'row' })` 直接输出带 `@media` 断点的首屏 HTML 与 CSS。
  - 结合 `PageRouter` 的 `{ keep: true }` 模式，用户在网站文章页与应用页面之间来回切换时，应用实例会被保留，输入内容、滚动位置和打开的页面状态都不会丢失。

### 4. 一份 C++ 模块覆盖四个原生平台
遇到高耗时计算、音视频编解码或需要复用已有 C/C++ 库时，只需编写一份 `native/module.cpp` 并通过 `lupineRegisterModules` 注册，即可在 JS 中用 `native.call('calc.sum', buffer)` 在独立工作线程中异步执行，或用 `native.callSync` 在 UI 线程同步返回结果，一套 C++ 代码同时服务 iOS、Android、macOS 和 Windows。

---

## 不止基础控件：完整的能力栈

`lupine.native` 为 5 个平台提供了高度一致的内置能力：

- **图形与 3D**：`<Canvas>`（2D 绘图）、`<Svg>`、`<Icon>`、以及 `<GL>`（完整的 **WebGL 2** 支持，**three.js** 可原样直接运行）。
- **多媒体与硬件接口**：基于 `miniaudio` 的低延迟 Web Audio 混音与麦克风录音、`<Camera>` 与条码识别、`<Video>`、通知、定位、生物识别（Face ID / Touch ID / Windows Hello）、触感反馈、剪贴板、系统分享、打印和 WebSocket。
- **跨平台组件库（`lupine.native.components`）**：统一主题（`col()`、`deriveTheme`）与多语言（`tr()`、`addTexts`），提供 `Pages` + 响应式 `NavBar`（手机端为底部标签栏，桌面/宽屏自动变为侧边导航栏）、`Screen`、`OverlayHost`（弹窗、ActionSheet、Toast）、表单、选择器、`DataTable`、`Markdown`、`QRCode`/`Barcode`、图表及 2D 游戏辅助模块。组件的分类，以及一个组件怎样跑在每个平台上，见上一篇：[Signals、样式与跨平台组件](cross-platform-app)。
- **按需编译的第三方 SDK 插件（`lupine.native.plugins`）**：只需在 `package.json` 的 `lupineNative.plugins` 中声明需要的插件，未启用的插件不会编入包内。已支持 **微信（登录/支付/分享/客服）**、**支付宝**、**Sign in with Apple**、**Google 登录**、**RevenueCat 内购订阅**、**AdMob 广告**、**PDF 渲染**，以及基于 **ONNX Runtime** 的端侧 AI 推理（Apple 上调用 Core ML，Android 上调用 NNAPI，Web 上运行于 Worker）。

---

## 实测数据：包体积与性能表现

以下数据均来自仓库内可复现的基准测试 [`apps/native-bench`](https://github.com/uuware/lupine.js/tree/main/apps/native-bench)（测试设备包括 2020 款 Intel Core i7 MacBook Pro、Parallels Windows 11 虚拟机、iPhone XR、华为 nova 7 和 REDMI Note 15 Pro）：

### 小型应用 Release 发布包体积
| 平台 | Hermes 源码编译（默认） | Hermes 预编译库 | QuickJS-ng |
| --- | ---: | ---: | ---: |
| **iOS** (simulator) | **3.9 MB** | 9.0 MB | **2.9 MB** |
| **Android** arm64 (APK) | **5.4 MB** | 6.5 MB | **4.6 MB** |
| **macOS** | **4.9 MB** | 14.4 MB | **3.3 MB** |
| **Windows** x64 (`.exe`) | **4.8 MB** | 9.6 MB（含 `hermes.dll`） | **3.7 MB** |

在 **Web 端**：
- `lupine.web` 最小页面（Signals、TSX、渲染）：**7.1 KB**（gzip 压缩后，未压缩 `16.6 KB`）
- `lupine.native` 应用打包为网页：**14.2 KB**（gzip 压缩后，未压缩 `36.1 KB`）；带主题 `Button` 为 **18.4 KB**

### 引擎 GC 与 UI 帧率
- **40 万对象存活时的最长 GC 单步停顿**：
  - Windows：`7.1 ms`（Hermes 源码）/ `1.5 ms`（QuickJS-ng）
  - macOS：`3.2 ms`（Hermes 源码）/ `0.4 ms`（QuickJS-ng）
- **1000 行（每行 3 个视图）修改其中 100 行**：
  - iPhone XR `15.6 ms`、REDMI Note 15 Pro `6.9 ms`、macOS `5.1 ms`、Windows `2.2 ms`、Web `0.7 ms`
- **真实绘制帧率**：在列表滚动、透明度渐变、位移、Canvas 2D 和 OpenGL 场景中均能跑满设备刷新率上限（iPhone XR / 华为 nova 7 / Web 为 **60 fps**，REDMI Note 15 Pro 为 **120 fps**）。

---

## 一台 Mac（或 Docker）搞定 5 端构建与自动化测试

你不需要准备五台电脑来构建和测试五个平台：

```bash
npx create-lupine@latest my-app     # 选择 5 个模板之一
cd my-app
npm install
npx lupine-native doctor            # 自动诊断缺少哪些环境（Xcode、Android SDK、CMake、Wine...）
```

一条命令运行任意端：

```bash
npm run dev                         # Web 站点 + SSR + Node.js 后端 (http://localhost:11080)
npm run run-mac                     # 原生 macOS 应用
npm run run-exe                     # 在 Mac 上用 llvm-mingw 交叉编译 .exe 并通过 Wine 直接运行
npm run native -- ios --app=my-app --run
npm run native -- android --app=my-app --run
```

如果本地不想安装 Android SDK 或 Windows 编译工具链，也可以直接用 Docker 构建：

```bash
npx lupine-native docker android --app=my-app
npx lupine-native docker windows --app=my-app
```

此外，所有模板都自带基于真实原生控件的自动化集成测试（`npx lupine-native test <平台>`）：通过 `testID` 直接点击按钮、输入文本、校验结果并自动截图，甚至支持从 Mac 直接调度 Parallels 中的 Windows 11 虚拟机完成真机渲染测试（`--vm="Windows 11"`）。

### 开箱即用的 5 个模板（`npx create-lupine@latest`）
所有模板均同时支持 iOS、Android、macOS、Windows 与 Web（含服务端）：
- **`fullstack-note`**：标签栏 + 侧边栏、账号登录与服务端同步笔记
- **`fullstack-starter`**：完整账号体系、数据库 API、管理后台与 5 端应用
- **`responsive-starter`**：自适应导航应用，内置本地笔记、记账、工具与深浅色主题切换
- **`doc-starter`**：将 Markdown 文档站（`lupine.press`）同时打包为网站与 5 端原生应用
- **`cv-starter`**：支持多语言的 Markdown 个人简历网站与 5 端应用

---

## 已经在真实产品中得到验证

这套架构并不是纸上谈兵。我们用 Lupine.js 和 `lupine.native` 开发并维护着自己的真实商业与个人产品——包括一套完整的音乐学习应用（含配套官网与管理后台）、macOS / Windows 桌面视频工具，以及约 **40 款游戏与效率工具**，分别以同一套代码运行在 iOS、Android、macOS、Windows 和 Web 上（多数已上架 Google Play，部分已上架 App Store）。

---

## 立即体验

如果你正在寻找一个不用 WebView、不用虚拟 DOM，仅靠一套 TypeScript 代码就能同时覆盖 **SSR 网站、Node.js 后端以及 4–6 MB 原生多端应用** 的框架，欢迎试用 Lupine.js：

- **GitHub 仓库**：[https://github.com/uuware/lupine.js](https://github.com/uuware/lupine.js)
- **文档**：[简介](../guide/introduction)、[快速开始](../guide/quick-start)、[模板](../guide/templates)

欢迎在 GitHub 上给 **Lupine.js** 点个 Star，并用 `npx create-lupine@latest` 创建你的第一个 5 端原生应用！
