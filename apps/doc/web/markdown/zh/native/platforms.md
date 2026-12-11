---
title: 各平台
---

# 各平台

模板 `responsive-starter` 在各个平台上：同一份代码，用的是各系统自己的控件和字体。

<table>
  <tr><th>macOS</th><th>Windows</th></tr>
  <tr>
    <td><img src="/lupine.js/assets/doc/templates/responsive-starter-macos-3-notes.png" width="100%" alt="macOS"></td>
    <td><img src="/lupine.js/assets/doc/templates/responsive-starter-windows-8-finance.png" width="100%" alt="Windows"></td>
  </tr>
</table>
<table>
  <tr><th>iOS</th><th>Android</th><th>Android 深色</th></tr>
  <tr>
    <td><img src="/lupine.js/assets/doc/templates/responsive-starter-ios-3-notes.png" width="220" alt="iOS"></td>
    <td><img src="/lupine.js/assets/doc/templates/responsive-starter-android-8-finance.png" width="220" alt="Android"></td>
    <td><img src="/lupine.js/assets/doc/templates/responsive-starter-android-11-dark.png" width="220" alt="Android 深色"></td>
  </tr>
</table>

网页版见 [网页与 SSR](web-target)，微信和抖音见 [小程序和小游戏](mini-programs)。

| | iOS | Android | macOS | Windows | 网页 |
| --- | --- | --- | --- | --- | --- |
| 最低版本 | 15.1 | 7.0 (24) | 11 | 10 | 现代浏览器 |
| 界面 | UIKit | Android widgets | AppKit | 自绘，输入框是系统控件 | DOM |
| JS 引擎 | Hermes | Hermes | Hermes | Hermes | 浏览器 |
| WebGL 2 | 有 | 有 | 有 | 有（OpenGL 3.3） | 有 |
| 相机、拍照、录像 | 有 | 有 | 有 | 有 | 有（需 HTTPS） |
| 扫码 | 有 | 有 | 有 | 没有 | 看浏览器 |
| 定位 | 有 | 有 | 有 | 有 | 有 |
| 运动传感器 | 有 | 有 | 没有 | 没有 | 手机浏览器 |
| 生物识别 | 有 | 有 | 有 | Windows Hello | 没有 |
| 通知 | 有 | 有 | 有 | 运行时 | 运行时 |
| 触感 | 有 | 有 | 忽略 | 忽略 | 震动（部分） |
| 亮度、音量 | 有 | 有 | 没有 | 没有 | 没有 |
| 文件选择、分享、打印 | 有 | 有 | 有 | 有（分享：复制或显示文件） | 有（分享：在电脑上文件会被下载） |
| `desktop`、`startProcess` | | | 有 | 有 | |
| SSR | | | | | 有 |
| WebView | 有 | 有 | 有 | 需 WebView2 | `iframe` |

## 所有平台

- 没有 DOM、`Blob`、`XMLHttpRequest`；npm 包要不依赖它们才能用。
- 样式只有 [文档列出的](style)：没有 `borderStyle: dashed`；3D 旋转（`rotateX`、`rotateY`）的透视是固定的。
- 阴影、渐变、圆角在每个平台上都有，细节（模糊的衰减）略有不同。
- 字体渲染是平台自己的，文字宽度会有细微差别，不要依赖固定的换行位置。
- 系统控件（`Button`、`Switch`、`Slider`）的外观随平台不同；要完全一致时用 `lupine.native.components`。

## Windows

一个窗口自己绘制整棵视图树，只有获得焦点的输入框、WebView 和视频是系统窗口。因此自绘的按钮、开关等目前没有 UI Automation（读屏软件）。发布包不需要运行库。

## Android

返回键见 [导航](navigation)。通知时间不精确；明文 HTTP 只在调试版允许。

## 网页

声音要在用户操作之后才能播放；剪贴板、相机、定位需要 HTTPS；`secureStorage` 是 `localStorage`。
