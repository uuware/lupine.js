---
title: Lupine 笔记与工具
description: 笔记、日记、记账和小工具放在一个应用里，支持 iOS、Android、macOS、Windows 和网页，数据留在设备上或存进你自己的云存储。从 Capacitor 和 Electron 换成了 lupine.native。
---

# Lupine 笔记与工具

笔记、日记、财务和习惯都是个人数据，却常常分散在好几个不同应用的服务器上。Lupine 笔记与工具把它们放进同一个应用，而且它没有自己的服务器：数据留在设备上，或者直接存进你自己的 GitHub 仓库、Dropbox 或 Google Drive。它可以在 iOS、Android、macOS、Windows 和网页上运行，是用 lupine.js 开发的开源示例应用。

<img src="/lupine.js/assets/doc/notes/macos-9-diary-list.png" width="640" alt="macOS 上的 Lupine 笔记：日记">

- 在线演示（网页版）：[uuware.github.io/lupine-notes-and-tools](https://uuware.github.io/lupine-notes-and-tools/)
- 源代码：[github.com/uuware/lupine-notes-and-tools](https://github.com/uuware/lupine-notes-and-tools)

## 从套壳网页应用到原生

第一个版本是网页应用：手机上跑在 Capacitor 里，桌面上跑在 Electron 里，两者都是在 WebView 里显示页面。现在的版本用 `lupine.native` 重写：同一份 TSX 直接驱动各平台的控件，网页版也由同一份代码构建。

- **体积小。** 连同 JavaScript 引擎，应用在 iOS 上是 4.6 MB，在 macOS 上是 5.7 MB，不再自带浏览器。
- **用系统自己的能力。** 文件存在应用的文档目录里，云存储的令牌存在系统的钥匙串里（Keychain、Android Keystore、Windows 数据保护），分享和专注计时的“保持屏幕常亮”都调用系统功能。
- **数据不丢。** 更新后第一次启动时，应用会在 Android、iOS 和网页上接管第一个版本的数据和设置；第一个版本的备份文件也能读取。

signal、样式和组件怎样在每个平台上工作，见 [Signals、样式与跨平台组件](cross-platform-app)；原生端的深入介绍，见 [Lupine.js Native 五端实现详解](lupine-native-5-platforms)。

## 笔记、日记和记账

<img src="/lupine.js/assets/doc/notes/ios-4-notes-detail.png" width="200" alt="iOS 上的一条笔记"> <img src="/lupine.js/assets/doc/notes/ios-34-diary-again.png" width="200" alt="iOS 上的日记，深色主题"> <img src="/lupine.js/assets/doc/notes/android-16-finance-list.png" width="196" alt="Android 上的记账">

- **笔记**：标题、正文和颜色标记；可以手动排序，用系统的分享面板分享，也可以搜索。
- **日记**：一个标出有日记日期的日历，可以看本月、本年或全部。
- **记账**：每条记录可以有多笔金额和备注，显示每天的合计和当前列表的合计。

列表向左滑动即可删除，每个部分都有自己的搜索，并记住最近的搜索。

## 小工具

<img src="/lupine.js/assets/doc/notes/ios-26-tools-focus.png" width="200" alt="iOS 上的专注计时"> <img src="/lupine.js/assets/doc/notes/android-24-tools-habit.png" width="196" alt="Android 上的习惯打卡"> <img src="/lupine.js/assets/doc/notes/ios-25-tools-days.png" width="200" alt="iOS 上的纪念日">

- **专注计时**：沙漏、蜡烛或一炷香陪你计时；计时期间屏幕保持常亮。
- **习惯打卡**：在日历上每天打一次卡，显示连续天数。
- **纪念日**：距离某个日期还有多少天或已经过去多少天，可以是一次性的，也可以每月或每年重复。
- **待办**：标题加多行说明，完成或未完成。

## 你的数据，你的存储

<img src="/lupine.js/assets/doc/notes/android-29-mine-cloud.png" width="196" alt="Android 上的云同步设置"> <img src="/lupine.js/assets/doc/notes/ios-31-mine-settings-chinese.png" width="200" alt="中文设置页，深色主题">

应用直接和存储通信，中间没有我们的服务器。

| 存储位置 | |
| --- | --- |
| 本机 | 默认：存在应用文档目录里的文件；在浏览器里则是浏览器自己的存储 |
| GitHub 仓库 | 一个只授权单个仓库的细粒度令牌：数据就是仓库里的文件，带完整历史 |
| Dropbox | 你自己的 Dropbox 应用的 key 和一个 refresh token |
| Google Drive | client id、secret、refresh token 和一个文件夹 |

“我的 > 云同步”用来选择存储位置、测试设置，并可以把数据复制到新位置。“我的 > 备份”把所有数据写进一个 JSON 文件，也能读回来。只要你的存储还在，数据就是你的，不管这个应用将来怎样。设置里可以换主题（浅色、深色等）和语言（英文、中文）。

## 它是怎么做的

| | |
| --- | --- |
| `app/` | 应用本身：`src/app.tsx` 是框架和路由，`src/data` 是数据，`src/pages/<部分>` 是笔记、日记、记账、工具和“我的”各页面 |
| `web/` | 网站的页面，由服务器渲染：应用的网页版，以及给 GitHub Pages 用的副本 |
| 没有 `api/` | 没有自己的服务器；lupine-build 的默认服务器提供网页版 |

- **数据就是 signal。** 每个列表（笔记、日记、记账、工具）都是一个 signal，页面显示它，并跟着它变化。保存时稍等片刻，再把列表和改动的条目写成文件，同一个文件的写入按顺序进行。
- **四个存储位置，同一个接口。** 本机、GitHub、Dropbox 和 Google Drive 都只需要按路径读、写、删除文件；换存储位置不影响其他代码。
- **在每个平台上测试。** 测试会在每个部分里新建、编辑、滑动、搜索和删除，切换主题和语言，再重启应用确认数据还在：iOS、Android 和 macOS 上各 322 项检查。本页的截图也是测试拍下的。

整个应用大约 4,700 行 TypeScript，包括测试。

<img src="/lupine.js/assets/doc/notes/windows-23-tools-list.png" width="320" alt="Windows 上的 Lupine 笔记：小工具"> <img src="/lupine.js/assets/doc/notes/web-1-notes.png" width="320" alt="浏览器里的 Lupine 笔记">

## 试一试

```bash
git clone https://github.com/uuware/lupine-notes-and-tools.git
cd lupine-notes-and-tools
npm install
cp .env-sample .env     # 然后填好其中的 key
npm run dev             # 网页版，http://localhost:11080
npm run run-mac         # 或 run-ios、run-android、run-exe
```

如果想做一个自己的、带笔记和设置的应用，create-lupine 的 `responsive-starter` 模板是更小的起点：见[模板](../guide/templates)。
