---
title: 用 lupine.js 做的网站
---

# 用 lupine.js 做的网站

下面这些网站都在线运行，全部在一台小虚拟服务器上：每个都是同一个 lupine.api 服务器里的一个应用，有自己的域名（`DOMAINS`）、自己的数据库和数据目录。

| 网站 | 是什么 | 用什么做的 |
| --- | --- | --- |
| [uuware.com](https://uuware.com) | lupine.js 和它的游戏的主页：页面、文章、游戏列表和每个游戏的页面 | lupine.cms（页面和集合在设计器里做，加一个代码插件） |
| [food.4it.dev/s](https://food.4it.dev/s/) | 商家在上面开自己网店的平台 | lupine.web、lupine.api |
| [coffee.4it.dev](https://coffee.4it.dev) | 一家咖啡店：菜单、购物车、订单 | lupine.web、lupine.api |
| [novel.4it.dev](https://novel.4it.dev)、[essay.4it.dev](https://essay.4it.dev) | 免费书籍的阅读站：书架、章节、封面 | lupine.web、lupine.api |
| [4it.dev](https://4it.dev) | 这些网站的测试应用 | lupine.web |
| [本文档](https://uuware.github.io/lupine.js/) | 由 markdown 生成的页面，放在 GitHub Pages 上 | lupine.press |

`create-lupine` 的模板（[模板](templates)）就是从同样的代码开始的：CMS 网站、做成小程序和 App 的商店、带账号的全栈应用、游戏、简历、文档网站。
