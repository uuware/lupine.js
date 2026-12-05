---
title: 概览
---

# lupine.native

用同一份 TSX 写 iOS、Android、macOS、Windows 和网页应用。状态是 [signal](../essentials/signals)，界面是每个平台的原生控件。

```tsx
import { createSignal, insets, Text, TextInput, View } from 'lupine.native.core';
import { Button } from 'lupine.native.components';

export const App = () => {
  const [name, setName] = createSignal('');
  const [greetings, setGreetings] = createSignal<string[]>([]);
  return (
    <View style={{ flex: 1, padding: 16, gap: 12, paddingTop: () => insets().top + 16 }}>
      <TextInput value={name} onChangeText={setName} placeholder='名字' />
      <Button title='问好' kind='primary' disabled={() => !name()} onPress={() => setGreetings([...greetings(), name()])} />
      <Text style={{ fontSize: 16 }}>{() => `${greetings().length}: ${greetings().join(', ')}`}</Text>
    </View>
  );
};
```

## 特点

- **没有虚拟 DOM**：组件函数运行一次，建立“signal → 控件属性”的连接。更新就是把新值写到那一个控件上。
- **没有专用编译器**：普通的 TSX，用 esbuild 打包。所以写 `{count}`，不写 `{count()}`。
- **小**：外来部件只有 Hermes（JavaScript 引擎）和 Yoga（flexbox 布局）。
- **同步**：JS 在 UI 线程运行，一次事件里的所有改动合并成一次布局，输入框和手势不会“慢一拍”。
- **同样的行为**：组件、样式、手势、画布、音频在五个平台上一致，平台差异写在 [各平台的限制](platforms)。

## 组成

```text
TSX --esbuild--> app.js (+ assets)
  lupine.native.components   主题、多语言、路由、弹层、表单、图表、游戏
  lupine.core                signal
  lupine.native.core         渲染器、标准组件、平台接口
    shells/ios         UIKit
    shells/macos       AppKit
    shells/android     Android widgets
    shells/windows     一个窗口，自己绘制
    shells/web      DOM, SSR
```

- iOS、macOS、Android、Windows 运行同一种 Hermes 字节码，引擎静态链接在程序里。
- 应用代码没有 DOM：`document`、`window`、`lupine.web`、`lupine.web.components` 在原生打包时会报错。只有网页入口文件可以用 DOM。
- signal 从 `lupine.native.core` 导入，和网页上的相同。

## 例子

仓库的 `apps` 里，starter 和 demo 都能在 iOS、Android、macOS、Windows 和网页上运行：

| | |
| --- | --- |
| `lupine-template-fullstack-note` | 标签栏、侧边菜单、页面、主题、多语言、登录和存在服务器上的笔记：create-lupine 的模板（`fullstack-note`） |
| `native-demo` | 全部功能，启动后用菜单选择：基础、`lupine.native.components` 的全部组件、每个平台接口、three.js、插件（`--variant=plugins`）。只测某一部分：`test <平台> --app=apps/native-demo --define=SUITE=components`（basics、components、gallery（默认）、three、plugins） |
| `native-bench` | 在各平台测量引擎、框架和绘制，见它的 README |
