---
title: 概览
---

# lupine.native

用同一份 TSX 写 iOS、Android、macOS、Windows 和网页应用。状态是 [signal](../essentials/signals)；界面是每个平台自己的控件（UIKit、AppKit、Android 视图，Windows 上是 Direct2D 和 DirectWrite，网页上是 DOM）。没有 WebView，也没有虚拟 DOM。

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

模板 `fullstack-note`（`npx create-lupine`）在五个平台上的样子，都由同一个 `app/src` 构建：

<table>
  <tr><th>macOS</th><th>Windows</th><th>网页</th></tr>
  <tr>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-note-macos-1-home.png" width="100%" alt="macOS"></td>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-note-windows-17-notes.png" width="100%" alt="Windows"></td>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-note-web-1.png" width="100%" alt="网页"></td>
  </tr>
</table>
<table>
  <tr><th colspan="2">iOS</th><th colspan="2">Android</th></tr>
  <tr>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-note-ios-1-home.png" width="200" alt="iOS"></td>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-note-ios-22-home-dark.png" width="200" alt="iOS 深色"></td>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-note-android-4-chinese.png" width="200" alt="Android 中文"></td>
    <td><img src="/lupine.js/assets/doc/templates/fullstack-note-android-8-components.png" width="200" alt="Android 组件"></td>
  </tr>
</table>

## 特点

- **没有虚拟 DOM**：组件函数只运行一次，把 signal 和控件的属性连接起来。更新就是把新值写到那一个控件上。
- **没有专用编译器**：普通的 TSX，用 esbuild 打包。signal 以函数的形式传入：写 `{count}` 或 `{() => count() * 2}`，不写 `{count()}`。
- **引擎是程序的一部分**：Hermes 从源码编译并链接进程序，应用本身是字节码。发布版大小为 4 到 6 MB。各平台都可以换成 QuickJS-ng（`--engine=quickjs`）。
- **同步**：JavaScript 在 UI 线程运行；一次事件、它引起的改动和一次布局是同一步完成的，输入框和手势不会“慢一拍”。
- **处处一致**：组件、样式、手势、画布和音频在五个平台上的行为相同；不同之处见 [各平台](platforms)。

## 组成

```text
app/src (TSX) --esbuild--> app.js / app.hbc (+ assets)
  lupine.native.components   主题、多语言文本、路由、Screen、表单、弹层、列表、图表、游戏
  lupine.native.plugins      admob、alipay、apple-signin、google-signin、onnx、pdf、purchases、wechat
  lupine.native.core         基础组件、平台接口、lupine-native 命令
    shells/ios               UIKit
    shells/android           Android 视图（Kotlin）
    shells/macos             AppKit
    shells/windows           一个窗口，用 Direct2D 和 DirectWrite 绘制
    shells/web               DOM；服务器渲染的页面（SSR）
  lupine.core                signal、渲染器、主题、文本和语言（lupine.web 也用它）
```

- iOS、macOS、Android 和 Windows 运行同一份字节码；布局在这些平台上是 flexbox（Yoga），在网页上是 CSS。
- 应用代码里没有 DOM：`document`、`window`、`lupine.web` 和 `lupine.web.components` 在原生打包时会报错。只有网页入口文件可以使用 DOM。
- signal 以及 lupine.core 的其他内容都从 `lupine.native.core` 导入，和网页上的完全相同。
- 原生组件也能用在 [lupine.web](../lupine.web/overview) 的页面里，见 [网页与 SSR](web-target)。

## 例子

都在仓库的 `apps/` 里，全部可以在 iOS、Android、macOS、Windows 和网页上运行：

| | |
| --- | --- |
| `lupine-template-*` | `npx create-lupine` 的六个模板：`fullstack-note`（标签栏、侧边菜单、登录、存在服务器上的笔记）、`fullstack-starter`、`responsive-starter`、`doc-starter`（把 lupine.press 网站做成应用）、`cv-starter`、`cms-starter`（把 lupine.cms 网站做成应用）。见 [模板](../guide/templates) |
| `native-demo` | 全部功能，启动后在菜单中选择：基础、`lupine.native.components` 的全部组件、每个平台接口、three.js、服务器上的笔记和白板、插件（`--variant=plugins`）。只测试其中一部分：`test <平台> --app=native-demo --define=SUITE=components`（`basics`、`components`、`gallery`（默认）、`three`、`notes`、`board`、`plugins`） |
| `native-bench` | 在每个平台上测量引擎、框架和绘制，见它的 README |

下一步：[快速上手](started)。
