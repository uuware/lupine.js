---
title: 开发者
---

# 开发者

编辑者要做的事设计器都能做。网站还需要更多时，用代码来加：自己的区块、按钮调用的函数、页面的数据、流程的步骤、记录的钩子。它们在设计器里和内置的放在一起。

## 谁写代码

网站的管理员（`.env` 里的 `ADMIN_USER`、带管理员角色的会员）用 CMS 提供的功能做页面、数据、菜单和流程。代码，也就是在访客浏览器里或服务器上运行的东西，归 devadmin：

| | |
| --- | --- |
| 代码模块（带脚本的 HTML：广告、地图、组件） | 管理员在页面上放 **代码模块** 区块，选一个模块、填参数；HTML 只由 devadmin 写（[见下文](#代码模块)） |
| 网站 head 里的代码 | 网站 › 设置 |
| 根目录的 `.html` 文件 | `.txt`、`.xml`、`.json` 文件返回时不会执行任何脚本 |
| 在后台写的步骤 | 后台菜单里的 **步骤** |
| 导入（网站文件、包） | 由其他人导入时，保留原有的代码 |

这些规则只是一种谨慎，而不是一道墙：devadmin 本来就能改服务器的代码，管理员也仍然能改网站显示的一切内容。只把管理员权限交给你信得过的人。

## 组成部分

| 导入 | 用在哪里 | |
| --- | --- | --- |
| `lupine.cms` | 网站、应用 | `CmsApp`（每个路径都是一个页面）、`CmsView`（在自己的界面里显示一个页面）、`setCmsServer`、`setCmsPack`、`defineBlock`、`defineFunction`、`cmsStaticBase` |
| `lupine.cms/api` | 服务器 | `CmsApi`（`/api/cms` 下的路由）、`cmsRootRoutes`（网站根目录的路由）、`definePlugin`、`defineData`、`defineAction`、`onRecord` |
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

// 应用的根路由，放在 /api 和静态文件之前：插件的路由、根目录文件（app-ads.txt …）、/sitemap.xml、/rss.xml、/robots.txt
import { cmsRootRoutes } from 'lupine.cms/api';
cmsRootRoutes(rootRouter);
rootRouter.use('/api', api.getRouter());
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

## 页面放进应用

原生应用可以把页面放在自己里面（一个包）。页面马上显示，只向服务器要服务器才有的东西：页面的数据、表单的字段、来自记录的菜单，一次请求（`POST /api/cms/page-data`，按访客的权限）。什么都不需要的页面，一次请求都不发。只给部分人看的页面（有访问限制）和比应用新的页面，照旧从服务器取。

```tsx
import { CmsApp, setCmsPack, setCmsServer } from 'lupine.cms';
import pages from './pages.lcp';

if (Platform.OS !== 'web') {
  setCmsServer('https://shop.example.com');
  setCmsPack(pages);
}
```

```jsonc
// 应用的 package.json：哪些页面，来自哪个网站
"lupineCms": { "pack": { "name": "shop", "site": "https://shop.example.com", "out": "src/pages.lcp", "include": ["/", "/p/*"], "exclude": ["/promo/*"], "langs": ["en"] } }
```

```bash
# 网站上已发布的内容，写进应用导入的文件（在构建应用之前）
npx lupine-cms app-pack build --app=apps/shop/app --env=.env
npx lupine-cms app-pack info apps/shop/app/src/pages.lcp
```

- 包里有：所有人都能看的页面（或 `include` 里的、去掉 `exclude` 里的），以及它们显示的东西：frame、全局块、卡片、菜单和菜单打开的块、`langs` 里各语言的副本、404 和 403 页面。从不包含数据。
- 这些页面显示的图片（媒体文件，`/api/cms/media/…`）也放进包：每张最多 1 MB，总共最多 10 MB，小的优先。应用对每个版本的包只解出一次，写到缓存目录，Image 显示本地文件，离线也能看。记录里的图片（数据）照旧从网站取。`"media": false` 不放图片。
- 网站的密钥，和 lupine-build 部署用的一样：网站「访问令牌」页面的一个令牌，或者 `<DEV_ADMIN_USER>:<密码>`。放在 `--env` 文件（git 忽略的 `.env`）或环境变量的 `RELEASE_TOKEN` 里，或者用 `--token-file=<文件>`；不要写在命令行上。它只走 https://（或者发到本机）。每构建一次，版本加 1。
- 文件是压缩的，打开应用的人不能直接看到内容。没有密钥时，有 lupine.cms 的人都能读它；谁能拿到哪些数据，本来就由服务器按集合的规则决定。
- 网站的 `.env` 里有 `CMS_PACK_KEY`（一段很长的随机文本）时，包用 ChaCha20 加密：只有这个密钥能读。网站用它检查发布上来的包，不接收没有用它做的包。应用从构建时的 env 文件拿到它：在应用的 package.json 里写 `"lupineNative": { "env": ["CMS_PACK_KEY"] }`（`setCmsPack` 会用它）。密钥在应用里，所以它能挡住复制文件的人，挡不住把应用拆开的人。
- 没有 `CMS_PACK_KEY`（或者为空）时包不加密。应用只读用它构建时的密钥做的包：构建时没有密钥，就只读没有密钥的包。所以包发布以后不要再换密钥：换了以后，已经装好的应用读不了新的包（会提示用户更新应用，见下文）。
- 网页从不用它：网页的页面由服务器渲染。

- 页面向服务器要什么（数据源和表单），在做包时由网站按 id 保存，应用只发送 id。所以访客不能让服务器计算自己写的表达式，旧应用里的页面也照常工作。页面没法继续用时（表单不提供流程或集合现在需要的值，或者网站不认识这个页面），应用会提示"这个页面有新版本"并加载它：更新的包，或者从服务器取这个页面。新页面里有应用没有的区块时，提示更新 App。

### 不发新版应用也能更新页面

```bash
# 发布到网站：包比它旧的应用会下载它
npx lupine-cms app-pack release --app=apps/shop/app --to=https://shop.example.com --env=.env
# 把发布的最新包拿回应用（为商店构建之前）
npx lupine-cms app-pack pull --app=apps/shop/app --from=https://shop.example.com
# 网站上的版本；把 3 的页面作为新版本再发布一次，同时撤回 4
npx lupine-cms app-pack list --app=apps/shop/app --env=.env
npx lupine-cms app-pack rollback --app=apps/shop/app --to-version=3 --withdraw=4 --env=.env
```

`release` 还可以加 `--note="…"`（改了什么，给编辑看）、`--must`（应用立刻加载）和 `--preview`（只给测试的人，见下文）。

- 应用在第一个页面显示 5 秒后问一次；离上次一小时以上、又回到前台时再问（`GET /api/cms/app/update`）。包按 256 KB 分段下载：中断了从断开处接着下，重启应用也一样。下载完要检查：网站给的 SHA-256、每一项内容、应用名和版本。最后从底部弹出选项，让用户选：现在加载，还是下次启动时用。
- 包是完整的（SHA-256 对），但应用读不了（用别的 `CMS_PACK_KEY` 做的、没有应用的密钥、或者应用没有它的密钥，或者是更新的 lupine.cms 做的）：应用提示用户服务器上的内容已经升级、需要更新应用才能使用（每次运行一次）。文件会留着：不再下载，以后用这个密钥构建的应用直接用它。
- `setCmsPack(pages, { update: 'next-launch' })`：不问，下次启动时用。`update: false`：不更新。默认是 `'ask'`。
- 新包先试用。如果应用用它启动两次，两次都没能把页面显示满 10 秒，就退回前一个包，这个版本以后也不再用。
- 小程序用平台自己的更新。网页不需要包。

### 网站 › 应用页面包

在线改好并发布页面以后，直接在设计器里生成新包，不用命令行：

- **生成并发布**：先列出包里有什么（页面、图片、语言、密钥）和最新包之后改过的页面，再填备注、选「立即使用」，作为正式版或预览版发布。包在服务器上按应用的设置生成（`lupine-cms app-pack build` 会把应用 package.json 里的设置传上来；**设置** 可以改，**+ 应用** 在第一个包之前先加一个应用）。
- **版本列表**：每个版本什么时候生成、什么时候发布、谁发布的、怎么来的（这里、命令行、文件、回滚），备注，在用的设备，读不了它的设备（用别的密钥构建的），最近 30 天的下载数，还有按天的下载图。**详情** 里有它的页面、和前一个版本比改了什么，可以下载文件。
- **回滚**：应用只接受更新的版本，所以把旧版本的页面作为一个新版本再发布；出问题的版本可以同时撤回。
- **撤回**（还没拿到它的应用会拿前一个）、**删除**（文件删掉，记录留着）、**最旧允许版本**（更旧的应用不问，立刻加载最新的）。
- **保留的文件**：最新 10 个正式版的文件（设置里可以改）；预览版和删除了的不算。设备还在用的版本也保留。更旧的不能再回滚。
- **换了密钥**：`CMS_PACK_KEY` 和最新包的不一样时，设计器会提示并先确认（用旧密钥构建的应用读不了新包，会提示用户更新应用）。

**预览版。** 作为预览版发布的包只给输入了预览码的应用（6 到 20 位字母和数字，设置 › 预览码）。在应用的设置页上放 **预览新内容** 块（`PackPreview`）：一个开关和预览码。预览码对了，应用也会去拿预览版，最新的预览版马上提示加载。开关关掉、预览码不对或改了、预览版被撤回，应用都会回到正式版。**转为正式版** 把预览版变成正式版（同一个文件：已经有它的应用继续用）。下载预览版的文件也要预览码。输错预览码有次数限制：每台设备、每个地址每小时 10 次。代码里用 `setPackPreview(code)` 和 `packPreview()`（`lupine.cms`）。

**谁可以改包。** 能编辑网站的人都能看到 应用页面包。生成、发布、回滚、撤回、删除和改设置，只有 `devadmin` 和 devadmin 允许的编辑可以。用户来自应用（它的钩子），这里没有用户列表：网站记下打开过 应用页面包 的编辑，devadmin 在 **谁可以发布…** 里勾选。每次改动都记进审计日志（`cms.app-pack.*`）。命令行用网站的密钥（`RELEASE_TOKEN`）。

## 代码模块

页面需要的外部代码（广告、地图、别的网站的组件）做成 **代码模块**：devadmin 写它的 HTML，并声明它要什么参数（网站 › **代码模块**）；做页面的人放一个 **代码模块** 区块，选一个模块，填参数。别人都不写 HTML，参数的值也不会变成代码。

```html
<!-- 参数：slot（plain，必填，[0-9]{6,12}）、title（text）、link（link） -->
<h3><a href="{{ link }}">{{ title }}</a></h3>
<ins class="ads" data-slot="{{ slot }}"></ins>
<script>
  const { props, set } = lupineModule();   // 脚本这样取参数
  showAd(document.currentScript.previousElementSibling, props.slot);
</script>
```

- `{{ 名字 }}` 只能写在文字里，或带引号的属性里。值会被转义；在 `href`、`src` 里它必须是一个地址（`https://…`、`/path`、`mailto:`、`tel:`），写在地址后面的部分时，它只是地址的一段。
- 脚本、样式、事件属性（`onclick`）、注释、没有引号的属性，以及 `<script>` 自己的属性里，不能写 `{{ }}`：这样的模块存不进去，也不会显示。脚本用 `lupineModule().props` 取值（要在异步代码之前调用）。
- 页面显示时，每个值都会按参数再检查一遍，来自数据的值（`{{ product.sku }}`）也一样：类型、格式、长度。不对的值换成默认值；缺了必填的值，模块什么都不显示。
- **版本。** 每次保存都是一个新版本，旧版本不会改变。页面固定用它做的时候的版本；有新版本时区块会提示。某个版本出了问题，devadmin 可以让另一个版本代替它，或者停用它，对所有页面立刻生效。
- 在表单里，模块可以给出一个值（验证码、手写签名）：页面选好字段，脚本调用 `set(value)`。服务器像检查别的值一样检查它。
- App 不显示 HTML：App 里显示什么，放进区块的 **App 里改为显示**。

表单的检查、跟着别的字段变的字段、总价，都不需要模块：见 [表单](data#表单)。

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
// 页面可以取的数据（数据源"应用的函数"）。任何人都可以用任意参数调用它（不只是页面给的参数）：
// 不公开的内容要检查 ctx.user，也要检查 args。ctx：req、lang、params、user（null：没登录），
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

## 插件

某个网站需要、页面和流程又做不到的事，写一次代码、一次加进来：`definePlugin` 带来数据、流程步骤、钩子、它要写的集合和自己的路由。很多网站都需要的放进 lupine.cms；只有你的网站需要的留在你的应用里，做成插件。

```ts
import { definePlugin } from 'lupine.cms/api';

export const gameHub = definePlugin({
  name: 'game-hub',
  version: '1.0.0',
  description: '游戏的分享结果',
  // 第一次用时没有同名集合就建一个（已有的保持不变）
  collections: [{ name: 'game_sharing', titleField: 'title', fields: [{ name: 'title', type: 'text' }] }],
  // 第一次用之前执行一次：自己的表
  setup: async () => createTables(),
  data: { 'game.sharing': async (args, ctx) => sharingOf(String(ctx.params.id)) },
  actions: [{ type: 'game.token', label: '新令牌', group: 'other', mode: 'save', options: [], run: () => newToken() }],
  records: { game: { before: (e) => void (e.data.slug ||= slugOf(e.data.name)) } },
  // 放在网站根目录（cmsRootRoutes）：应用已经在调用的接口
  routes: (r) => {
    // 游戏从自己的网站调用（每次调用都有签名）
    r.post('/api/sharing/publish', { crossSite: true }, publish);
    r.get('/api/sharing/:id', readOne);
  },
});
```

在服务器建路由之前 import 这个文件。插件的路由在应用的 `/api` 之前，所以插件可以接管老应用调用的 `/api` 下的地址；返回 `false` 的路由交给下一个处理。每个路由都会等插件准备好（集合和 `setup`）。**网站设置**里列出插件和它们带来的东西。

## 表达式

绑定的值、条件和流程步骤的值都是表达式（写在文字里的 `{{ }}`）：名字（`item.title`、`input.email`、`steps.save.id`）、`+ - * / %`、比较、`&& || ! ??`、`a ? b : c`、列表 `[1, 2]`，以及下面这些函数（只有这些）：

| | |
| --- | --- |
| 文字 | `len upper lower trim concat join split slice replace contains startsWith endsWith string` |
| 数字 | `number round floor ceil abs min max sum fixed money` |
| 日期 | `date(v, 'YYYY/MM/DD HH:mm')`、`now()`、`today()`、`addDays(day, n)`、`days(a, b)`、`monthStart(day)`、`monthEnd(day)`（日期：`2026-12-15`；月份：`2026-12`） |
| 列表 | `first last pluck where without append unique keys range`：没有重复的值写成 `len(unique(input.rows, 'code')) == len(input.rows)` |
| 其他 | `if default empty boolean code(n)`（随机码） |

表达式不会执行代码：只有这些名字、运算符和函数，没有 JavaScript。`map`、`filter`、`find`、`sumOf`、`countOf` 对每一项算一个表达式，写成引号里的文字：`sumOf(cart, 'price * qty')`。数据永远不是表达式：会员写进记录里的 `{{ }}` 原样显示；过滤条件里只有写在页面或步骤里的运算符才算数。一个表达式最多 20 万步（5000 行的列表没有问题），一个页面的数据合起来最多 100 万步；超过时值为空，服务器日志会写出是哪个表达式。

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
