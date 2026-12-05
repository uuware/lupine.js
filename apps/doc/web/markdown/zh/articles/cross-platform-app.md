---
title: '一套代码，五个平台：原生的 Lupine.js'
published: true
description: 用同一份 TSX 写 iOS、Android、macOS、Windows 和网页应用。
tags: cross-platform, mobile, desktop
---

# 一套代码，五个平台：原生的 Lupine.js

“一次编写，到处运行”通常有两种做法：把网页装进外壳，或者带上一整套虚拟 DOM 的运行时。`lupine.native` 走第三条路：**同一份 TSX 和 signal，直接驱动每个平台的原生控件**。没有 WebView 外壳，没有虚拟 DOM，没有专用编译器。

## 看起来是这样

```tsx
import { createSignal, Platform, Text, TextInput, View } from 'lupine.native.core';
import { Button } from 'lupine.native.components';

export const App = () => {
  const [name, setName] = createSignal('');
  return (
    <View style={{ flex: 1, padding: 24, gap: 12, justifyContent: 'center' }}>
      <Text style={{ fontSize: 24, fontWeight: '700' }}>{() => `Hello ${name() || Platform.OS}`}</Text>
      <TextInput value={name} onChangeText={setName} placeholder='你的名字' />
      <Button title='清空' kind='primary' disabled={() => !name()} onPress={() => setName('')} />
    </View>
  );
};
```

组件函数只运行一次。输入文字时，只有标题的文字和按钮的透明度被改写——直接写到 `UILabel`、`TextView` 或 DOM 元素上。

## 怎么做到的

- JavaScript 在 [Hermes](https://hermesengine.dev) 里运行，布局由 [Yoga](https://yogalayout.dev) 计算。这是仅有的两个外来部件。
- JS 在 UI 线程执行：一次事件里的全部改动合并成一次布局，没有跨线程的延迟。
- 每个平台有一个小的“宿主”，负责创建和更新控件；Windows 自己绘制。
- 网页端是同一套组件的 DOM 实现，还支持 SSR。

## 不止是按钮

手势和弹簧动画、Canvas 2D、WebGL 2（three.js 原样运行）、低延迟的 Web Audio、文件、WebSocket、相机和扫码、通知、定位、生物识别、内购、广告、第三方登录……以及主题、多语言、表单、图表、表格等 [组件](../native-components/overview)。

## 试一试

```bash
npx lupine-native macos --run
npx lupine-native ios --run
npx lupine-native android --run
npx lupine-native web
```

从 [原生：开始](../native/started) 读起。
