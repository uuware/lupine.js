---
title: 开发者
---

# 开发者

编辑者要做的事设计器都能做。网站还需要更多时，用代码来加：自己的区块、按钮调用的函数、页面的数据、流程的步骤、记录的钩子。它们在设计器里和内置的放在一起。

## 组成部分

| 导入 | 用在哪里 | |
| --- | --- | --- |
| `lupine.cms` | 网站、应用 | `CmsApp`（每个路径都是一个页面）、`CmsView`（在自己的界面里显示一个页面）、`setCmsServer`、`defineBlock`、`defineFunction`、`cmsStaticBase` |
| `lupine.cms/api` | 服务器 | `CmsApi`（`/api/cms` 下的路由）、`defineData`、`defineAction`、`onRecord` |
| `lupine.cms/designer` | 后台 | `addCmsAdmin()`（后台菜单里的 网站）、`cmsDesignPage()`（设计器） |
| `lupine.cms/canvas` | 网站的一个页面 | `startCanvas()`：正在编辑的页面，和访客看到的一样 |
| `lupine.cms/templates` | 服务器 | `starterBundle()`（示例网站）、页面模板 |

## 设置

CMS Starter 已经全部设置好了；在别的应用里：

```ts
// 服务器（api/）
import { CmsApi } from 'lupine.cms/api';
import { starterBundle } from 'lupine.cms/templates';

// langs：默认语言放第一个；seedBundle：新网站（空数据库）一开始的内容
router.use('/cms', new CmsApi({ langs: ['en', 'zh'], members: true, seedBundle: starterBundle, mail: (m) => sendMail(m) }).getRouter());
```

```tsx
// 网站和应用（同一个组件）；原生应用需要服务器的地址
import { CmsApp, setCmsServer } from 'lupine.cms';

if (Platform.OS !== 'web') setCmsServer('https://example.com');
export const App = () => <CmsApp />;
```

```tsx
// 后台（web/src/admin），以及 /cms-canvas 下设计器的画布
import { addCmsAdmin, cmsDesignPage } from 'lupine.cms/designer';
addCmsAdmin();
pageRouter.use('/admin/cms', cmsDesignPage());

import { startCanvas } from 'lupine.cms/canvas';
startCanvas();
```

CMS Starter 的原生应用从构建时 env 文件的 `WEB.API_BASE_URL`（或 `<app>.WEB.API_BASE_URL`）取服务器的地址：应用商店的版本用 `--env=.env.mobile`。

## 区块和函数

```tsx
// 一个区块（在应用和画布里都要导入）
defineBlock({
  type: 'Price',
  label: L('shop.price', 'Price'),
  category: 'app',
  fields: [{ name: 'cents', type: 'number', label: 'Cents' }],
  render: (b) => <Text testID={b.testID} style={b.style}>{() => `$${(Number(b.get('cents')) / 100).toFixed(2)}`}</Text>,
});

// 按钮可以调用的函数（动作"调用应用的函数"）
defineFunction('cart.add', (args, ctx) => cart.add(String(args.id)));
```

## 数据、流程步骤、钩子

```ts
// 页面可以取的数据（数据源"应用的函数"）；ctx：req、lang、params、user（null：没登录），
// editor（设计器里的编辑者：给他看页面给目标访客显示的内容）
defineData('news.latest', async (args, ctx) => latestNews(5));
defineData('shop.stats', async (args, ctx) => (ctx.editor || ctx.user?.roles?.includes('staff') ? statsOfToday() : null));

// 流程可以用的一个步骤
defineAction({ type: 'sms.send', label: 'Send an SMS', group: 'message', mode: 'save', options: [{ name: 'to', type: 'text', label: 'To' }], run: (o) => sms(o.to) });

// 和后台写的步骤一样的工具：cmsOf(ctx, step).records、.db、.config……
defineAction({ type: 'stock.low', label: '库存不足', group: 'data', run: async (o, ctx, step) => (await cmsOf(ctx, step).records.count('product', { stock: { _lt: 5 } })) > 0 });

// 集合的记录写入前后（由表单、设计器或接口写入）
onRecord('order', { before: (e) => { e.data.total = totalOf(e.data); } });
```

## 表达式

绑定的值、条件和流程步骤的值都是表达式（写在文字里的 `{{ }}`）：名字（`item.title`、`input.email`、`steps.save.id`）、`+ - * / %`、比较、`&& || ! ??`、`a ? b : c`、列表 `[1, 2]`，以及下面这些函数（只有这些）：

| | |
| --- | --- |
| 文字 | `len upper lower trim concat join split slice replace contains startsWith endsWith string` |
| 数字 | `number round floor ceil abs min max sum fixed money` |
| 日期 | `date(v, 'YYYY/MM/DD HH:mm')`、`now()`、`today()`、`addDays(day, n)`、`days(a, b)`、`monthStart(day)`、`monthEnd(day)`（日期：`2026-12-15`；月份：`2026-12`） |
| 列表 | `first last pluck where without append unique keys range`：没有重复的值写成 `len(unique(input.rows, 'code')) == len(input.rows)` |
| 其他 | `if default empty boolean code(n)`（随机码） |

用代码写的流程里，条件（检查或 `if` 的 `cond`、步骤的 `when`）要写成 `{ $expr: 'input.n > 1' }` 或 `'{{ input.n > 1 }}'`。普通文字永远是真，所以保存流程时会被拒绝。

页面里可用的名字：`params`（地址参数）、`state`（页面的值）、`user`（会员）、`lang`、`path`、按名字使用的数据源、列表里的 `item`。流程里有 `input`、`steps`、`vars`、`user`、`env`。

## 多语言

设计器、区块、流程步骤和访客看到的内容（字段的错误、表单的回答、账号表单）有英文和中文。代码里每段文字有一个 key 和它的英文；一种语言是一个文件，列出 key 和对应的文字，缺少的 key 显示英文：

```ts
T('pages.deleteId', 'Delete {id}?', { id })                 // 设计器
cmsText('site.noSuchPage', 'There is no such page.', lang)  // 访客看到的
label: L('blocks.gap', 'Gap')                              // 区块或流程步骤的标签
```

加一种语言：复制 lupine.cms 的 `src/i18n/zh-site.ts`（访客看到的）和 `src/i18n/zh-designer.ts`（设计器），翻译里面的文字（每个 key 旁边都有它的英文），然后添加：

```ts
import { addCmsTexts } from 'lupine.cms';
addCmsTexts('ja', jaSite);       // 在应用里（也在后台页面里）
addCmsTexts('ja', jaDesigner);   // 在后台页面和画布里
addCmsAdmin({ lang: 'ja' });     // 日文的设计器
```

## 导出的网站

[导出为静态网站](static) 的页面放在托管上的某个文件夹里。应用要带着这个文件夹来解析地址：

```tsx
import { router } from 'lupine.native.components';
import { cmsStaticBase } from 'lupine.cms';

// 有服务器的网站上是 ''；导出的文件里是 '/my-project'
export const followAddress = () => router.followUrl({ base: cmsStaticBase() || '' });
```

CMS Starter 把它写在 `app/src/index.web.tsx` 里。
