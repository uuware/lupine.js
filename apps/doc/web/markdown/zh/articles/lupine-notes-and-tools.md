---
title: Lupine 笔记与工具
description: 日记、记账、待办、习惯和专注计时，在浏览器里运行，数据存在你自己的云存储里。
---

# Lupine 笔记与工具

日记、财务和习惯都是个人数据，却常常分散在好几个不同应用的服务器上。Lupine 笔记与工具把它们放进同一个网页应用，而且它没有自己的服务器：数据留在浏览器里，或者从浏览器直接存到你选择的云存储。它是用 lupine.js 开发的开源示例应用。

<img src="/lupine.js/assets/notes-cover.png" width="240" alt="Lupine 笔记与工具">

- 在线演示：[uuware.github.io/lupine-notes-and-tools](https://uuware.github.io/lupine-notes-and-tools/)
- 源代码：[github.com/uuware/lupine-notes-and-tools](https://github.com/uuware/lupine-notes-and-tools)

## 笔记和记账

<img src="/lupine.js/assets/notes-diary.png" width="240" alt="日记"> <img src="/lupine.js/assets/notes-finance.png" width="240" alt="记账">

- **日记**：每天的记录和灵感。
- **记账**：收入和支出。

## 工具

<img src="/lupine.js/assets/notes-tools.png" width="240" alt="工具">

- **待办**：带标题、多行描述的列表，可标记完成或未完成。
- **习惯打卡**：类似 GitHub 贡献图的日历，显示当前连续天数。
- **专注计时**：带动画（沙漏、蜡烛、焚香）的计时器。它用浏览器的 Wake Lock API 保持屏幕常亮，可以暂停和重置。
- **倒数日**：距离某个日期还有或已过多少天，可以是一次性的，也可以每月或每年重复。

<img src="/lupine.js/assets/notes-study.png" width="240" alt="专注计时"> <img src="/lupine.js/assets/notes-stydy2.png" width="240" alt="专注计时，另一种主题">

## 你的数据，你的存储

<img src="/lupine.js/assets/notes-cloud.png" width="240" alt="云存储设置">

应用直接从浏览器访问存储，中间没有我们的服务器。

| 存储 | |
| --- | --- |
| 浏览器 | 默认：数据只在这台设备上 |
| GitHub 仓库 | 使用 token，数据是你私有仓库里的一个文件，带有历史记录 |
| Dropbox、Google Drive | 通过 OAuth 登录，数据在你的各个设备之间同步 |

只要你的存储还在，数据就属于你，不受应用本身的影响。

## 做成五平台应用

Lupine 笔记与工具是一个网页应用。如果想要一个在 iOS、Android、macOS、Windows 和网页上都能运行的笔记、记账和工具应用，可以从 create-lupine 的 `responsive-starter` 模板开始（保存在设备上的笔记、记账、工具、带主题和多语言的设置），需要登录并把笔记保存在服务器上则用 `fullstack-note`：

<img src="/lupine.js/assets/doc/templates/responsive-starter-ios-3-notes.png" width="200" alt="responsive-starter，iOS：笔记"> <img src="/lupine.js/assets/doc/templates/responsive-starter-android-8-finance.png" width="200" alt="responsive-starter，Android：记账"> <img src="/lupine.js/assets/doc/templates/responsive-starter-ios-14-drawer.png" width="200" alt="responsive-starter，iOS：侧边菜单">

见 [模板](../guide/templates)。
