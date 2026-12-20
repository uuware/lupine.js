---
title: 概览
---

# lupine.cms

`lupine.cms` 是 lupine.js 的 CMS。编辑者在浏览器里的可视化设计器中做网站的页面：放区块、填写每种语言的文字、给每种屏幕宽度设置样式、决定按钮做什么。页面不用写代码。

设计器做出来的东西由 lupine native 渲染，所以一个页面同时是：

- **网站**：服务器先渲染页面（搜索引擎能看到文字），然后在浏览器里运行；
- **应用**：iOS、Android、macOS、Windows 和小程序显示同样的页面，用的是同样的区块。看过的页面会保存下来，离线时也能打开。

<img src="/lupine.js/assets/doc/cms/zh/site-home.png" width="100%" alt="CMS Starter 的首页">

## 一个网站有什么

| | |
| --- | --- |
| [页面](pages) | 有地址的页面（`/about`）、框架（页面外面的部分：头部、菜单、底部）和全局块（各页共用的部分）。草稿和已发布的版本、历史版本、定时发布、`/en/...` 下的其他语言 |
| [设计器](designer) | 拖进页面的区块、它们的内容、按屏幕宽度的样式、事件（打开页面、提交表单、运行流程……） |
| [数据](data) | 集合（类似数据表：文章、产品、留言）和它的字段、谁能查看和修改的权限、记录，以及为它生成的页面（列表、详情页、表单） |
| [流程](flows) | 在服务器上运行的步骤：表单提交时、记录写入前后、定时，或别的服务调用时。检查、记录、邮件、请求别的服务器、条件和循环 |
| [会员](members) | 访客的账号：注册、登录，只给他们或某些角色看的页面和记录 |
| [网站设置、媒体、导出](site) | 网站的名字、语言和颜色，媒体库，把整个网站存成一个文件 |
| [导出为静态网站](static) | 把选中的页面导出为静态文件，放到 GitHub Pages 等没有服务器的地方 |

自己的区块、函数、数据和流程步骤用代码写，在设计器里和内置的放在一起：见 [开发者](code)。

## 从 CMS Starter 开始

最快的方式是用模板 **CMS Starter**：一个带示例页面的网站（首页、关于、博客、文档、后台、新闻、应用页、联系我们、优惠活动），文章（一个集合，带列表和每篇文章的页面），一个联系表单（它的流程检查留言并保存下来），还有几个页面、数据和流程一起用的例子：

- **示例**（`/examples`）：一个页面，串起这些例子。上面的数字来自流程 `site-stats`：它是页面的数据来源，页面打开时在服务器上运行。
- **活动和报名**（`/events`、`/events/:id`；集合 `event`、`signup`）：流程 `signup` 检查还有没有名额、每个邮箱只能报一次，按顺序给一个号码（E2-001），再保存报名；`signup-count` 在每次报名写入之后更新活动的 `taken`；`close-events` 每天夜里关闭已经结束的活动。
- **常见问题**（`/faq`、`/faq/:cat`；集合 `faq`）：分类是页面里固定的值（静态数据来源），分类页用地址里的 `params.cat` 筛选集合。

<img src="/lupine.js/assets/doc/cms/zh/site-examples.png" width="100%" alt="CMS Starter 的示例页面">

<img src="/lupine.js/assets/doc/cms/zh/site-event.png" width="100%" alt="一个活动和它的报名表单">

```bash
npm create lupine@latest my-site
# 选择 "CMS Starter"
cd my-site
npm install
npm run dev
```

1. 在 `.env` 里设置 `ADMIN_USER` / `ADMIN_PASS`（网站的编辑者）和 `DEV_ADMIN_USER` / `DEV_ADMIN_PASS`（开发者）。密码要写哈希：上方的注释里有生成哈希的命令。
2. 打开网站：表在第一次请求时建立，示例网站也会导入。
3. 打开 `/admin` 并登录。菜单 **网站** 里有 页面、数据、流程、会员 和 导出 / 导入。

把同一个网站做成应用：`npm run native -- macos --app=<应用> --run`（还有 `ios`、`android`、`windows`）。见 [模板](../guide/templates#cms-starter)。

## 后台

<img src="/lupine.js/assets/doc/cms/zh/admin.png" width="100%" alt="后台：菜单里的网站，页面列表">

后台就是 lupine.api 的后台。编辑者（`ADMIN_USER`）看到 **网站**；开发者（`DEV_ADMIN_USER`）还能看到服务器的工具（数据库、日志、设置）。

| 网站 › | |
| --- | --- |
| 页面 | 页面、框架和全局块；**设计** 在设计器里打开一个（单独的窗口） |
| 数据 | 集合和它们的记录 |
| 流程 | 服务器上的流程、试运行、运行记录 |
| 会员 | 访客的账号 |
| 导出 / 导入 | 把网站存成一个文件，或把文件导入网站 |

设计器和后台跟随后台的浅色和深色主题，语言跟随浏览器（英文和中文）。

## 接下来

- 做一个页面：[页面](pages)，然后 [设计器](designer)。
- 在页面上显示集合的记录：[数据](data)。
- 表单提交时做点什么：[流程](flows)。
- 从自己的应用或脚本调用 CMS：[HTTP 接口](http-api)。
- 把项目的文档放到 GitHub Pages：[导出为静态网站](static)。
