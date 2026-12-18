---
title: "lupine.cms：在浏览器里做页面，网站和 App 一起有了"
description: "一个 CMS，它的页面不是 HTML 模板，而是由 lupine native 渲染的文档：网页由服务器渲染，iOS、Android、macOS、Windows 应用里是真正的原生界面。页面、数据、权限和服务器上的流程都在可视化设计器里做；发布不用编译，也不用重新上架。"
---

# lupine.cms：在浏览器里做页面，网站和 App 一起有了

![lupine.cms：在浏览器里做页面，网站和 App 一起有了](/lupine.js/assets/doc/cms-articles/cms-cover-zh.png)

一家咖啡店想要一个网站，让人看菜单；再要一个 App，让熟客提前点单、看咖啡好了没有。小工作室每个月都会接到这样的需求，做法几乎总是两个项目：

- **网站**用 WordPress 或者某个无头 CMS。编辑很满意，文字和图片自己就能改。
- **App** 是一个 React Native 或 Flutter 项目。换一张横幅、改一下价目表、订单表单多加一个字段，都是给开发提的需求，要重新打包，还要等应用商店审核。

低代码平台说能解决这个问题，可大多数只是把网页套个壳当成“App”，数据锁在它们的云上，而且一碰到它们没预想到的逻辑就做不下去了。

**lupine.cms** 走的是另一条路。它的页面不是 HTML 模板，而是由 **lupine native** 渲染的文档。lupine native 就是给 iOS、Android、macOS 和 Windows 画原生界面的那套引擎。所以在设计器里做好的一个页面同时是：

- **网站**：先由服务器渲染（搜索引擎看得到文字），到了浏览器里再“活”起来；
- **App**：同一个页面，在 iOS、Android、macOS、Windows 和小程序里是原生控件，不是 WebView。

编辑点一下「发布」，网站和每一台装了 App 的手机看到的就都是新页面。不用编译，也不用等审核。

## 一个页面，所有屏幕

![CMS Starter 的同一个页面：网页、macOS、Android](/lupine.js/assets/doc/cms-articles/cms-same-page-zh.png)

这是模板 **CMS Starter** 的文章页，没有为它写过一行代码。左边是网页，中间是 macOS 应用，右边是 Android 应用。文字、卡片、菜单和配色都来自服务器数据库里的同一份文档。

这是怎么做到的？一个页面是一棵**块**（标题、卡片、记录列表、表单……）的树，每个块带着各种语言的文字、每种屏幕宽度的样式，以及按钮要做的事。lupine native 知道怎么画每一种块，既能画成 HTML，也能画成平台自己的控件：

![lupine.cms 的工作方式：设计器、服务器数据库里的网站、网页和 App](/lupine.js/assets/doc/cms-articles/cms-how-zh.png)

- **网页**：服务器把页面渲染成 HTML，打开快、能被搜索引擎收录，然后浏览器让它动起来。
- **App** 是一个很小的外壳，从应用商店装一次就行。页面从服务器取，看过的页面留在手机上，没网的时候也能打开。
- **发布**改的是服务器上的文档。下次打开页面，不管是网页还是 App，看到的都是新的。

网站变了，商店里的 App 不用变。新页面、新表单、新流程，一发布所有手机都有了。

## 设计器

![设计器：左边是块，中间是页面，右边是设置](/lupine.js/assets/doc/cms/zh/designer.png)

设计器在浏览器里打开，就在网站的后台里。编辑想要的它都有：

- **50 个左右的块**：文字、图片、卡片、标签页、菜单、记录列表、表单、图表、日历、看板、排班表、评论、通知……还有 **26 种现成的卡片**，商品、文章、人物、价格都有。
- **按宽度设置样式**：手机、平板、桌面可以各有各的边距、列数和字号。预览可以在几种宽度之间切换，也可以切换浅色和深色主题。
- **事件**：按钮可以跳到一个页面、提交表单、在服务器上运行流程、加入购物车、打开链接。
- **多语言**：每段文字在网站的每种语言里各有一个值；`/en/...` 就是英文页面。
- **草稿和版本**：页面发布之前都是草稿，可以定时发布，每次保存都留着。两个版本可以对比，旧版本可以一键找回。

![按屏幕宽度设置样式](/lupine.js/assets/doc/cms/zh/designer-style.png)

## 数据：集合、权限，还有为它们生成的页面

网站不只是页面。咖啡店有商品、订单和桌号；论坛有问题、回答和投票。在 lupine.cms 里这些叫**集合**：像数据库里的表，有字段、有校验，还有**规则**，规定谁可以列出、查看、新建、修改和删除它的记录。

![集合的字段](/lupine.js/assets/doc/cms/zh/data-fields.png)

规则可以很简单（“谁都能看商品，只有店员能改”），也可以很精确：

```json
{ "roles": ["login"], "filter": { "created_by": "$USER" } }
```

这一条让记账本里的每条记录只属于写它的会员。规则在哪里都生效：页面上、App 里、API 里、导出时、统计图表里。

**数据 › 生成页面…** 一步就做出一个集合的页面：给访客的列表页和详情页，后台里的管理页，以及保存、发布、删除记录的流程。生成之后它们就是普通页面，像别的页面一样在设计器里改。

## 流程：服务器上的逻辑

提交一个表单、写入一条记录、到了夜里某个时间、另一个服务发来请求，都可以启动一个**流程**。流程是一串在服务器上运行的步骤，带着服务器的权限：校验、记录、邮件、请求别的服务器、条件、循环、给会员发通知、支付。

![后台的流程](/lupine.js/assets/doc/cms/zh/flows.png)

下面就是 CMS Starter 的整个联系表单：三个校验、一条记录、一个回答。

```ts
{
  name: 'contact', trigger: { type: 'form' }, access: { roles: ['public'] }, collection: 'message',
  steps: [
    { id: 'need', type: 'check.required', opts: { fields: ['name', 'email', 'text'] } },
    { id: 'mail_ok', type: 'check.email', opts: { value: '{{input.email}}', field: 'email' } },
    { id: 'short', type: 'check.length', opts: { value: '{{input.text}}', field: 'text', max: 2000 } },
    { id: 'save', type: 'record.create', opts: { collection: 'message', data: { name: '{{input.name}}', email: '{{input.email}}', text: '{{input.text}}' } } },
    { id: 'answer', type: 'respond', opts: { value: '{{steps.save}}' } },
  ],
}
```

在后台里，它是一列带表单的步骤，可以用任意输入试运行，还能看到以前每次运行的记录。校验出错时，错误会回到表单里对应的字段上，用页面的语言显示。更大的例子（优惠码、支付、实时订单状态）在这个系列的第三篇：[不写后端的业务逻辑](https://uuware.github.io/lupine.js/zh/articles/lupine-cms-logic)。

## 会员、邮件和通知

打开会员功能后，访客可以注册、登录（网页和 App 都行）。页面、菜单项和记录可以只给访客、只给会员，或者只给某些角色。忘了密码就发一个验证码到邮箱。流程可以给会员留一条**通知**（“你的咖啡好了”），块 *NoticeBell* 会显示有几条没读。

## 给开发者：该写代码的地方就写代码

lupine.cms 并没有停在“零代码”。设计器做不到的事用 TypeScript 写，写好的东西会和自带的一起出现在设计器里：

```tsx
// 自己的块，出现在设计器的块列表里
defineBlock({
  type: 'Price',
  label: '价格',
  category: 'app',
  fields: [{ name: 'cents', type: 'number', label: '分' }],
  render: (b) => <Text style={b.style}>{() => `¥${(Number(b.get('cents')) / 100).toFixed(2)}`}</Text>,
});

// 流程可以用的一个步骤
defineAction({ type: 'sms.send', label: '发短信', options: [{ name: 'to', type: 'text', label: '手机号' }], run: (o) => sms(o.to) });
```

开发者还能用到这些：

- **包和发布**：测试站上做好的东西放进一个包（`shop-1.2.0.cms.json`），再发布到正式站。正式站会先对比，记录都保留。
- **测试**：`cmsTestSite(bundle)` 把一个网站装进内存数据库，`node --test` 就能以访客、会员或店员的身份运行它的流程、打开它的页面。
- **AI 智能体**：网站自带 MCP 接口，Claude Code、Cursor 这些智能体可以像编辑一样读写页面、集合和流程，改的都是草稿。
- **导出静态网站**：选中的页面导出成普通文件，放到 GitHub Pages 上。

## 能用来做什么

我们用 lupine.cms 做了八个应用，样子都像大家天天在用的那些：能点单、用优惠码、在线付款的咖啡店，问答论坛，预约，记账本，团队任务，发票，读书，还有一个卡片画廊。每一个都是一个网站，由 460 到 1200 行数据（页面、集合、规则和流程）组成，没有页面代码，都能在网页、iOS、Android、macOS 和 Windows 上跑。下一篇就讲它们：[用 lupine.cms 做的八个应用](https://uuware.github.io/lupine.js/zh/articles/lupine-cms-apps)。

## 动手试试

```bash
npm create lupine@latest my-site
# 选 "CMS Starter"
cd my-site
npm install
npm run dev
```

打开网站，再打开 `/admin`：菜单里的「网站」下面有页面、数据、流程、会员和导出 / 导入。同一个网站做成 App：`npm run native -- macos --app=<应用目录> --run`（`ios`、`android`、`windows` 也一样）。

- 文档：[lupine.cms](https://uuware.github.io/lupine.js/zh/cms/overview)
- 源码：[github.com/uuware/lupine.js](https://github.com/uuware/lupine.js)
