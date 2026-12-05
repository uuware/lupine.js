---
title: '一套代码，五个平台'
description: 用同一份 TSX 写 iOS、Android、macOS、Windows 和网页应用。
---

# 一套代码，五个平台：原生的 lupine.js

“一次编写，到处运行”通常有两种做法：把网页装进外壳，或者用一个带虚拟 DOM 的运行时去驱动原生视图。`lupine.native` 走第三条路：**同一份 TSX 和 signal 直接驱动每个平台的原生控件**。没有 WebView，没有虚拟 DOM，没有专用编译器。

## 看起来是这样

```tsx
import { createSignal, Platform, Text, TextInput, View } from 'lupine.native.core';
import { Button } from 'lupine.native.components';

export const App = () => {
  const [name, setName] = createSignal('');
  return (
    <View style={{ flex: 1, padding: 24, gap: 12, justifyContent: 'center' }}>
      <Text style={{ fontSize: 24, fontWeight: '700' }}>{() => `你好 ${name() || Platform.OS}`}</Text>
      <TextInput value={name} onChangeText={setName} placeholder='你的名字' />
      <Button title='清空' kind='primary' disabled={() => !name()} onPress={() => setName('')} />
    </View>
  );
};
```

组件函数只运行一次。输入时，只有标题的文字和按钮的状态会被写入，直接写到 `UILabel`、Android 的 `TextView` 或 DOM 元素上。

<img src="/lupine.js/assets/doc/templates/fullstack-note-macos-1-home.png" width="100%" alt="fullstack-note，macOS">

<img src="/lupine.js/assets/doc/templates/fullstack-note-windows-17-notes.png" width="49%" alt="fullstack-note，Windows"> <img src="/lupine.js/assets/doc/templates/fullstack-note-web-1.png" width="49%" alt="fullstack-note，网页">

<img src="/lupine.js/assets/doc/templates/fullstack-note-ios-1-home.png" width="200" alt="fullstack-note，iOS"> <img src="/lupine.js/assets/doc/templates/fullstack-note-ios-22-home-dark.png" width="200" alt="fullstack-note，iOS 深色"> <img src="/lupine.js/assets/doc/templates/fullstack-note-android-4-chinese.png" width="200" alt="fullstack-note，Android 中文"> <img src="/lupine.js/assets/doc/templates/fullstack-note-android-8-components.png" width="200" alt="fullstack-note，Android 组件">

同一个应用（模板 `fullstack-note`）在 macOS、Windows、网页、iOS 和 Android 上。

## 工作原理

- JavaScript 运行在 [Hermes](https://hermesengine.dev) 里，布局由 [Yoga](https://yogalayout.dev) 完成。外来部件只有这两个；引擎直接链接进程序，所以发布包是 4 到 6 MB。
- JS 在 UI 线程运行：一次事件里的所有改动合并成一次布局，不会有从别的线程迟到的更新。
- 每个平台有一个小小的外壳负责创建和更新控件：iOS 用 UIKit，macOS 用 AppKit，Android 用 Android 控件，Windows 上则是一个自己绘制所有控件的窗口。
- 在网页上，同样的组件是 DOM 元素，服务器可以渲染第一个页面。

## 不止按钮

手势和弹簧动画、Canvas 2D、WebGL 2（three.js 原样可用）、低延迟音频、文件、WebSocket、相机和条码、通知、定位、生物识别；内购、广告和登录的插件；以及五个平台通用的 [组件](../native-components/overview)：主题、多语言、表单、选择器、弹层、图表、表格、游戏。

## 试一试

```bash
npx create-lupine@latest my-app               # 选择一个模板
cd my-app
npm install
npm run native -- macos   --app=my-app --run
npm run native -- ios     --app=my-app --run
npm run native -- android --app=my-app --run
npm run native -- windows --app=my-app --run
npm run dev                                   # 网站
```

`npx lupine-native doctor` 会告诉你缺少哪些工具（Xcode、Android Studio……）。从 [原生应用：开始](../native/started) 读起。
