---
title: 会员
---

# 会员

会员是访客的账号：他们在网站（和应用）里注册、登录，页面和记录可以只给他们看，或只给某些角色看。会员不是编辑者：编辑者登录的是后台。

<img src="/lupine.js/assets/doc/cms/zh/members.png" width="100%" alt="网站 › 会员">

**网站 › 会员** 列出所有会员：邮箱、名字、角色、注册时间和最近登录。**编辑** 修改名字、角色或密码（改了密码，他在别处的登录都会退出）；**停用** 让账号不能用，但不删除；**删除** 会先确认（他保存的记录会留下）。

**新会员** 手动建一个：

<img src="/lupine.js/assets/doc/cms/zh/members-new.png" width="100%" alt="新会员">

## 开启会员

会员是服务器上的一个选项。没开启时，页面上会说明，**新会员** 也不能点。开发者在 `api/src/service/api.ts` 里开启：

```ts
new CmsApi({ langs: ['zh', 'en'], members: true, seedBundle: siteFile });
// 或者带选项
new CmsApi({ members: { signup: false, roles: ['member'], days: 30 } });
```

| | |
| --- | --- |
| `signup` | 访客可以自己注册（默认 `true`）；`false`：只有编辑者能添加会员 |
| `roles` | 新会员的角色（默认 `['member']`） |
| `days` | 登录在最后一次使用后保持这么多天（默认 30） |

CMS Starter 已经开启了会员。

## 在页面上注册和登录

设置了 **或者：会员账号** 的 **表单** 区块就是账号表单：**登录**、**注册**、**修改密码**、**账号资料**（名字）或 **删除账号**。它的字段会自动出现；用 **提交按钮** 提交。按钮的动作 **会员退出登录** 用来退出。

在网站上，会员的登录保存在 cookie 里；应用则保存它的 token。

## 删除账号

App Store 要求：有账号的 App 必须让用户在 App 里删除自己的账号。账号表单 **删除账号** 就是做这个的：会员输入密码后提交，随即退出登录，账号被删除。没有密码的账号（用 Apple、Google 或微信登录的）在登录 10 分钟以内可以直接删除，超过了会先让他重新登录一次。

删除一个会员（会员自己删，或者编辑在"会员"里删）时：

- 删掉他的登录、通知和评论（别人对他评论的回复会保留，变成独立的评论）；
- 他在集合里的记录：默认保留，但去掉会员（**创建者** 变成空：订单、预约）；集合的 **会员删除账号时** 选了 **一起删除** 的，记录一起删掉（个人资料、笔记）；
- 付款记录保留，去掉会员。

记录的变更历史保留。App 自己的表：先调用 `lupine.cms/api` 的 `onMemberDeleted(fn)`，参数是 `{ id, user, email }`。

```ts
import { onMemberDeleted } from 'lupine.cms/api';

onMemberDeleted(async ({ user }) => {
  await db.execute('DELETE FROM my_points WHERE member = ?', [user]);
});
```

## 用 Apple、Google、微信或手机号登录

除了邮箱加密码，会员也可以用别的账号登录。第一次登录会新建会员；Apple 或 Google 确认过的邮箱，如果已经有会员在用，并且那个会员也证明过邮箱是自己的（通过发到邮箱的验证码重设过密码，或者账号本来就是用 Apple、Google 以这个邮箱建的），就登录到那个会员。只用邮箱加密码注册的账号不算，因为谁都可以拿任意邮箱注册；遇到这种情况会提示先通过邮件重设密码。（不能发邮件的网站会把账号交给 Apple 或 Google 确认的邮箱主人，原来注册的人的密码和登录全部失效。）一个会员可以绑定几种登录方式。

在 `.env` 里设置网站要用的方式（`KEY:<app>` 优先于 `KEY`，用于服务器上的某一个 app）：

| 键 | 用途 |
| --- | --- |
| `MEMBER_APPLE_CLIENT_IDS` | Apple：App 的 bundle id、网页的 services id（逗号隔开） |
| `MEMBER_GOOGLE_CLIENT_IDS` | Google：客户端 id（网页、iOS、Android） |
| `MEMBER_WECHAT_APP_ID`、`MEMBER_WECHAT_APP_SECRET` | App 里的微信登录（开放平台） |
| `MEMBER_WEAPP_APP_ID`、`MEMBER_WEAPP_APP_SECRET` | 微信小程序 |
| `MEMBER_DOUYIN_APP_ID`、`MEMBER_DOUYIN_APP_SECRET` | 抖音小程序 |
| `MEMBER_PHONE_COUNTRY` | 手机号没写国家代码时用的代码（`86`）；不设置时会员要输入 `+86 …` |
| `MEMBER_SMS_PER_HOUR` | 整个网站每小时最多发多少条短信验证码（300） |

服务器会核对 App 发来的凭证：Apple 和 Google 的 token 用它们公布的公钥验签（不需要装别的包），微信和抖音的 code 用 secret 去换。同一个微信开放平台下的 App 和小程序共用一个会员（unionid）。

**在页面上**，按钮的动作选 **用 Apple、Google、微信……登录**。在小程序里直接就能用。在 App 里，它会向 App 要凭证，凭证由 [lupine.native.plugins](../native/plugins) 的插件拿到：

```ts
import { setMemberProof } from 'lupine.cms';
import { AppleSignIn } from 'lupine.native.plugins/apple-signin';
import { GoogleSignIn } from 'lupine.native.plugins/google-signin';
import { Wechat } from 'lupine.native.plugins/wechat';

setMemberProof(async (provider, { nonce }) => {
  if (provider === 'apple') return AppleSignIn.signIn({ nonce }); // { token, nonce, name … }
  if (provider === 'google') return { token: await GoogleSignIn.signIn({ webClientId: '…', iosClientId: '…', nonce }), nonce };
  if (provider === 'wechat') return { code: (await Wechat.login(nonce)).code, state: nonce };
  return null;
});
```

`nonce` 是网站为这一次登录发的随机值（`POST /api/cms/member/nonce`，10 分钟有效）：令牌里带着它，被别人截到的令牌不能再用。`GoogleSignIn.signInWithBrowser`（没有 Google 服务的 Android）用法相同，也要带上这个 `nonce`。所有 App 都会发送它以后，设 `MEMBER_NONCE=required` 就拒绝不带的登录。

页面里的 `site.logins` 是网站开通了的方式（`apple`、`google`、`wechat`、`weapp`、`douyin`、`phone`；`/api/cms/member/me` 也会返回）：按钮的 **显示条件** 写 `contains(site.logins, 'apple')`。App Store 上的 App 如果有 Google 或微信登录，也必须提供 Apple 登录。

**手机号**：和忘记密码一样，用两个账号表单。**手机号登录：获取验证码** 发短信验证码；**手机号登录：输入验证码** 登录。短信服务由项目自己接（阿里云、腾讯云、Twilio……）：

```ts
import { defineSmsSender } from 'lupine.cms/api';

defineSmsSender(async (to, text, { code, lang }) => {
  await mySmsService.send(to, text); // 或者用它的模板和 code
});
```

一个手机号一分钟最多收一次验证码，一小时最多 5 次，同一地址一小时最多 20 次；验证码 10 分钟内有效，同一地址最多试 5 次，全部地址合计 20 次。验证码还有效时再次请求，发的是同一个码，所以别人没法让它作废。

没有邮箱的会员（手机号、微信）收不到邮件；页面里 `user.phone` 是他的手机号。他可以设一个密码（**修改密码** 时不用填旧密码），但只有有邮箱时才能用邮箱加密码登录。

## 角色

角色就是一些词：`member`、`staff`、`vip`。一个会员可以有几个角色（编辑 › 角色，用逗号隔开）。角色用在三个地方：

- 页面的 **谁能看**（设计器的页面面板）：需要登录，或某些角色。其他人看到网站的 `403` 页面（用这个 id 建一个页面：比如一段文字和一个登录表单）；
- 集合的 **权限**（[数据](data#权限-谁能做什么)）：`login`（已登录）、角色，以及"创建者 等于 `$USER`"这样的条件（自己的记录）；
- 流程的 **谁能运行**（[流程](flows)）。

在文字和条件里，会员是 `user`：`{{user.name}}`，**显示条件** 写 `user`（已登录）、`!user`（未登录）。

## 会员管理网站

有 `admin` 角色的会员（修改 › 角色：`member, admin`）用邮箱和密码在 `/admin` 登录，和 `.env` 的 `ADMIN_USER` 一样管理网站：**管理** 下面的页面、页面、数据、流程和会员。服务器的工具、**步骤** 和恢复默认模板只有 devadmin 能用。别的角色：`new CmsApi({ memberAdmins: ['admin', 'editor'] })`；`memberAdmins: false`：不用会员管理员。

能登录后台的会员可以在后台开启 **两步验证**（**Account › Two-step sign-in**，见 [安全](../lupine.api/security#两步验证)）：之后他们不管用哪种方式登录网站（密码、Apple、Google、手机号），都会被要求输入验证器 App 里的验证码；通过邮件重设密码时也一样。
