---
title: HTTP 接口
---

# HTTP 接口

网站的页面通过 `/api/cms/...` 调用服务器。你自己的应用、脚本或别的网站也可以调用这些地址。本页列出它们：每个地址接收什么、返回什么、谁可以调用。

下面的地址都以 `https://example.com/api/cms` 开头。写成 `/data/list` 的路径，完整地址是 `https://example.com/api/cms/data/list`。

## 返回格式

返回的都是 JSON（文件、CSV、XML 和少数几个页面除外，下面会注明）：

```json
{ "status": "ok", "code": "ok", "message": "OK.", "items": [], "total": 0 }
```

```json
{ "status": "error", "code": "sign_in", "message": "Sign in first." }
```

- `status` 是 `ok` 或 `error`。成功时其它字段和它在同一层（`items`、`user`、`token` 等）。
- 出错时有一个 `code`，给代码判断用；`message` 是给人看的英文说明。HTTP 状态码表示错误的种类：

| HTTP | 含义 | code（举例） |
| --- | --- | --- |
| 400 | 发来的内容不对 | `invalid`、`bad_filter`、`bad_sort`、`empty`、`too_big` |
| 401 | 需要先登录 | `sign_in`、`wrong_login`、`two_step`、`wrong_code`、`wrong_token` |
| 403 | 不允许 | `forbidden`、`disabled`、`no_signup`、`forbidden_origin` |
| 404 | 不存在（或没有开启） | `not_found`、`no_collection`、`no_record`、`no_flow`、`no_members` |
| 409 | 别人先改了，或已被占用 | `conflict`、`invalid`（邮箱已有账号）、`email_not_shown` |
| 429 | 太频繁 | `too_many` |
| 500 | 服务器出错 | `server_error` |

- `500` `mail_failed`：请求里的邮件没发出去，什么都没有保存。返回 `ok` 但带 `warnings: [{ code: 'mail_failed', message }]`：已经保存，但邮件没发出去。
- 值不对时会带上 `errors`，按字段列出：`{ "email": { "error": "email" }, "password": { "error": "too_short", "params": { "min": 8 } } }`。表单会把它们显示在对应的字段下面。
- 不存在的地址返回 `404` `not_found`。

`POST` 发送 JSON 请求体（`Content-Type: application/json`）。不是 JSON 的请求体当作 `{}`。返回不缓存（`Cache-Control: no-store`），只有 `/route` 和 `/menu` 的公开页面缓存 10 秒。

### 大小

一个请求最多 5 MB（lupine.api 的 Web 服务器；`setMaxRequestSize` 可以改）。更大的请求在到达 CMS 之前就被拒绝，返回 `403`。上传最多 4.8 MB。

### 来自别的网站的调用

带着别的网站的 `Origin` 请求头、又可能带着访客 cookie 的 `POST` 会被拒绝：`403` `forbidden_origin`。下面这些可以：

- 应用自己的域名（`DOMAINS:<app>`、`CORS_HOSTS:<app>`；子域名要写成 `*.example.com`）；
- 自带钥匙（`Authorization: Bearer <会员 token>`）且不带 cookie 的请求（别的网站的 `fetch` 默认不带 cookie，除非写了 `credentials: 'include'`）：浏览器没有自动附加任何东西，所以没有可伪造的。那个页面要读到答复，还需要应用的 CORS（`.env` 里的 `CORS_HOSTS:<app>`）；
- 服务器、脚本和原生应用，它们不发 `Origin`。

来自别的网站页面的会员 cookie 一律不认；这样的页面用 `/member/login` 登录，自己保存 token。

## 调用者是谁

服务器用下面几种方式认出调用者：

| 谁 | 怎么认出 |
| --- | --- |
| 访客 | 什么都不带；只能做规则给 `public` 的事 |
| 浏览器里的会员 | Cookie `cms_member`（登录时设置；脚本读不到） |
| 应用或脚本里的会员 | 请求头 `Authorization: Bearer <token>`；每次登录的返回里都有 token |
| 编辑者 | 后台（`/admin`）的登录：devadmin、`.env` 的 `ADMIN_USER`，或角色为 `admin` 的会员（`memberAdmins`） |

- token 在最后一次使用后 30 天内有效（`members: { days }`）。退出登录（`/member/logout`）让它失效。改密码会让这个会员的其它登录失效。
- 会员有角色（`member`、`vip` 等）。集合和流程的规则规定哪些角色能做什么（[数据](data#权限-谁能做什么)、[流程](flows)）。`public` 是所有人，`login` 是任何已登录的会员。
- 角色在 `memberAdmins` 里的会员同时也是编辑者，用 Cookie 或 token 都可以。
- agent 和发布用的密钥（**Access › Tokens** 的令牌）不是会员的 token：`/data/...` 不认它。

### 频率限制

| 什么 | 最多 |
| --- | --- |
| 注册、其它方式登录（`/member/external`、`/member/phone`）、访客和会员新建记录、运行流程（save）、上报推送设备 | 同一地址每分钟 20 次，合在一起算 |
| 密码或验证码错误（登录、第二步、重设密码、改密码、删除账号） | 同一地址对同一账号 8 次，同一账号总共 60 次，同一地址 30 次，15 分钟内。最近 30 天内这个账号登录成功过的地址不受 60 次限制，所以别人锁不住账号的主人 |
| 一个验证码（重设密码、短信） | 同一地址错 5 次，全部地址合计 20 次，同一账号每天 100 次 |
| 会员修改、删除、检查（`/data/update`、`/data/delete`、`/data/check`） | 同一地址每分钟 60 次，合在一起算 |
| 导出 CSV | 同一人每分钟 5 次，同时只能导一个 |
| 流程发给访客所填地址的邮件 | 同一地址每小时 5 封，整个网站每小时 300 封（`CMS_MAIL_PER_HOUR`） |
| 重设密码的验证码 | 同一邮箱 3 次，同一地址 10 次，15 分钟内 |
| 短信验证码 | 同一手机号每分钟 1 次、每小时 5 次，同一地址每小时 20 次，整个网站每小时 300 次（`MEMBER_SMS_PER_HOUR`） |
| 评论 | 同一会员每分钟 10 条 |
| 上传 | 同一地址每分钟 30 次；同一会员或地址每天 200 MB（`CMS_UPLOAD_MB_PER_DAY`） |
| 按密钥读取（`byKey`）但不存在的记录 | 同一地址 15 分钟内 60 次，之后一律当作不存在 |
| 正在等待的 live 请求 | 同一地址 60 个 |
| 页面和页面数据（`/route`、`/page-data`） | 同一地址每分钟 300 次，合在一起算，每个进程各自计数；可用 `.env` 的 `CMS_PAGES_PER_MINUTE` 改，`0` 表示不限。前面有 CDN 时，要让服务器知道访客的真实地址（`CLIENT_IP_HEADER`、`TRUSTED_PROXY_HOPS`），否则同一个 CDN 节点来的访客会算成一个 |
| 应用查询新内容包 | 同一地址每分钟 120 次 |
| Webhook | 同一地址每分钟 120 次 |
| 集合自己的 `limit` | 同一会员 `{ max, minutes }` 条记录 |

超过限制返回 `429` `too_many`。按分钟的限制只把地址记在内存里，最多两分钟后就忘掉。更长时间的限制由服务器的所有进程一起计数（[安全](../lupine.api/security)）。编辑者运行流程不计数；角色为 `admin` 的会员不受集合 `limit` 的限制。

### 是不是真人

在花钱或者会灌满网站的操作之前，用某个服务检查一次：注册账号、短信或邮件验证码、没登录的访客提交表单或运行流程。应用定义之后才会检查：

```ts
import { defineHumanCheck, turnstile } from 'lupine.cms/api';

defineHumanCheck(turnstile(process.env.TURNSTILE_SECRET!)); // 或自己写 (token, { ip, action }) => boolean
```

页面负责给出 token：`window.cmsHuman = async (action) => token`（`action` 是 `register`、`phone`、`forgot`、`form`），写在网站的 head 或显示验证控件的代码模块里；它会放在请求头 `X-Human` 里。没有有效的 token：`403` `not_human`。原生 App 没有这样的页面，把它们要用的操作去掉（`{ actions: ['form'] }`）。

### 蜜罐字段

网站的表单里有一个隐藏字段 `_hp`。它被填了（机器人），返回 `ok`，但什么都不做。你的代码不要发 `_hp`。检查它的有 `/member/register`、`/member/forgot`、`/member/phone-code`、`/data/create` 和 `/flow/run`。

## 会员

网站没有开启会员（`CmsApi({ members })`）时，这里的地址都返回 `404` `no_members`。除了 `/member/me`，都是 `POST`。

每次登录都返回 `{ user, token }`，并设置 Cookie。`user` 是 `{ id: 'm12', name, roles, email?, phone? }`。应用保存 `token`。

| 地址 | 接收 | 返回 | 谁 |
| --- | --- | --- | --- |
| `GET /member/me` | | `{ user, signup, reset, logins }`；没登录时 `user` 是 `null` | 任何人 |
| `/member/register` | `{ email, password, password2?, name? }` | `{ user, token }` | 任何人，开放注册时 |
| `/member/login` | `{ email, password, code? }` | `{ user, token }` | 任何人 |
| `/member/two-step` | `{ step, code }` | `{ user, token }` | 拿到 `step` 的人 |
| `/member/logout` | | `{}` | 任何人（让发来的 token 或 Cookie 失效） |
| `/member/password` | `{ old, password, password2? }` | `{ user }` | 会员 |
| `/member/profile` | `{ name }` | `{ user }` | 会员 |
| `/member/forgot` | `{ email, lang? }` | `{ email }` | 任何人 |
| `/member/reset` | `{ email, code, password, password2?, second? }` | `{ user, token }` | 有验证码的人 |
| `/member/delete` | `{ password }` | `{}` | 会员 |
| `/member/external` | `{ provider, token, nonce?, name? }` 或 `{ provider, code }` | `{ user, token, created }` | 任何人 |
| `/member/phone-code` | `{ phone, lang? }` | `{ phone }` | 任何人 |
| `/member/phone` | `{ phone, code }` | `{ user, token, created }` | 有验证码的人 |

- **me**：`signup` 表示访客能不能注册，`reset` 表示网站能不能发邮件（重设密码的验证码），`logins` 是其它登录方式（`apple`、`google`、`wechat`、`weapp`、`douyin`、`phone`）。
- **register**：密码 8 到 200 个字符，名字最多 60 个字符。邮箱已有账号：`409` `invalid`，带 `errors.email`。不开放注册：`403` `no_signup`。
- **login**：邮箱或密码错误：`401` `wrong_login`。账号已停用：`403` `disabled`。
- **两步登录**：在后台开启了两步登录的会员，不管用哪种方式登录，都还要输入验证器应用的验证码。第一次请求返回 `401` `two_step`。`/member/login` 之后带上 `code` 再发一次同样的请求，`/member/reset` 之后带上 `second`。`/member/external` 和 `/member/phone` 的返回里有 `step`，5 分钟内有效：把 `{ step, code }` 发到 `/member/two-step`（超时：`401` `too_late`）。验证码错误：`401` `wrong_code`。
- **password**：没有密码的账号（用 Apple、手机号等登录的）不用 `old` 就能设置密码。`old` 不对：`400` `invalid`。
- **forgot**：6 位验证码通过邮件发出，15 分钟内有效，最多试 5 次。不管这个邮箱有没有账号，返回都一样。邮件发出后才返回；没发出去：`500` `mail_failed`（对所有邮箱都一样）。网站不能发邮件：`404` `no_mail`。
- **reset**：设置新密码，让这个会员所有的登录和设备推送失效，再开始这一次登录。验证码错误或过期：`400` `invalid`，带 `errors.code`。
- **delete**：删除账号和会员的数据（[会员](members#删除账号)）。没有密码的账号要求 10 分钟内登录过；否则 `403` `sign_in_again`。
- **external**：`provider` 是 `apple`、`google`（id token，以及应用交给 Apple 或 Google 的 nonce：为别的登录生成的 token 会被拒绝），或 `wechat`、`weapp`、`douyin`（应用或小程序的 code）。第一次登录会新建会员（`created: true`）。没有配置：`404` `no_login`；token 无效：`401` `wrong_token`；连不上对方的服务：`502` `provider_down`。邮箱属于一个还没证明邮箱是自己的会员（只用密码注册过）：`409` `email_not_shown`，直到他通过邮件重设密码。网站不能发邮件时，账号归 Apple 或 Google 确认的邮箱主人：原来注册的人的密码和登录全部失效。
- **phone-code**、**phone**：手机号要带国家代码（`+8613800000000`），或者网站设置了 `MEMBER_PHONE_COUNTRY`。验证码 6 位，10 分钟内有效，最多试 5 次。网站没有短信发送器：`404` `no_sms`。

## 页面

| 地址 | 接收 | 返回 | 谁 |
| --- | --- | --- | --- |
| `GET /route` | `?path=/en/news/12` 或 `?id=home`；`lang`、`draft=1` | `{ route, site }` | 任何人；`draft=1`：编辑者 |
| `POST /page-data` | `{ plan, path, lang, params }` | `{ data, missing, user, live?, collections?, menus?, panels? }` | 任何人 |
| `GET /site` | | `{ site }` | 任何人 |
| `GET /menu` | `?id=main&path=/en/news&lang=en` | `{ menu, panels }` | 任何人 |
| `GET /files` | | `{ names }`（网站根目录下的文本文件） | 任何人 |

- **route** 和网站一样，按地址找到页面。`route` 里有 `status`（`200`、`404` 或 `403`）、`lang`、`path`、`params`（路径和查询参数里的）、`page`、`frame`、`globals`（全局块）、`data`（页面的数据源，按调用者的权限读取）、`user`、`menus`、`collections`（调用者在页面表单里可以填写的字段）、`live`。页面不存在，或者调用者不能看，HTTP 仍然是 200：`route.status` 是 `404` 或 `403`，`route.page` 是网站的 `404` 或 `403` 页面。
- **page-data**：页面在包里的应用，只来要页面的数据。`plan` 是这个页面需要什么（数据源、表单、菜单）的 id，做包或发布包时由网站保存；应用不发送自己的数据源或表达式。按调用者的权限运行。`409 page_outdated`：网站不认识这个 id，或者页面的表单已经不能提供流程或集合现在需要的值；应用会提示加载新页面。某个数据源需要的记录不存在时，`missing` 为 true。
- **menu**：调用者看到的菜单。`path` 标出当前项。菜单不存在：`404` `no_menu`。

## 集合

集合的记录。每个集合的规则决定谁能列出、读取、新建、修改、删除和导出，能操作哪些记录（比如"创建者是 `$USER`"这样的条件），以及哪些字段（[数据](data#权限-谁能做什么)）。不允许时：没登录返回 `401` `sign_in`，否则 `403` `forbidden`。集合 `c` 不存在：`404` `no_collection`。

`c` 可以放在查询参数里，也可以放在请求体里。

| 地址 | 接收 | 返回 |
| --- | --- | --- |
| `GET /data/list` | `?c=news&filter={…}&sort=-id&limit=20&offset=0&fields=title,author&expand=author` | `{ items, total, limit, offset }` |
| `GET /data/get` | `?c=news&id=12&expand=author` | `{ item }` |
| `POST /data/create` | `{ c, data }` | `{ item }` |
| `POST /data/update` | `{ c, id, data, base? }` | `{ item }` |
| `POST /data/check` | `{ c, id?, data }` | `{ errors }`: 写入会有什么问题；不会保存 |
| `POST /data/delete` | `{ c, id }` | `{ done }` |
| `GET /data/csv` | `?c=news&filter={…}` | CSV 文件 |

**list**：

- `filter` 是 JSON（在地址里要编码）：`{ "top": true }`（等于）、`{ "price": { "_gte": 10 } }`、`{ "_or": [ … ] }`、`{ "_not": { … } }`。运算符：`_eq`、`_neq`、`_lt`、`_lte`、`_gt`、`_gte`、`_in`、`_nin`（列表，最多 200 个）、`_null`（`true` 或 `false`）、`_contains`、`_starts`、`_ends`、`_has`（标签字段里有这个值）。特殊值 `$USER`（调用者的 id）、`$NOW`、`$TODAY`。最多 60 个条件，嵌套 8 层。只能用调用者能读的字段。
- `sort`：字段用逗号分隔，`-` 表示从大到小（`-created_at,title`）。默认：集合自己的排序，没有就是 `-id`。
- `limit`：默认 20，最多 200。`total` 是所有符合条件的记录数。
- `fields`：只要这些字段（以及 `id`）。`expand`：引用字段返回 `{ id, title }`，而不是 id。
- 一条记录有 `id`、它的字段，以及 `created_at`、`updated_at`、`created_by`、`updated_by`（规则只给部分字段时除外）。
- 条件不对：`400` `bad_filter`；排序不对：`400` `bad_sort`。

**get**：记录不存在，或者规则不给调用者：`404` `no_record`。

**create** 和 **update**：

- `data` 按字段名放值。值不对：`400` `invalid`，带 `errors`。调用者不能写的字段、或不存在的字段，也会被拒绝（错误是 `unknown`）；`id`、`created_at` 等系统字段会被忽略。写成调用者不能新建或修改的记录：`403` `forbidden`。
- 数字字段可以用 `{ "_inc": 1 }`：加一（计数、库存）。
- `base`（update）：打开记录时它的 `updated_at`。之后有人保存过：`409` `conflict`，带 `base`、`at`、`by`。
- 调用者的记录会被计数：超过集合的 `limit` 返回 `429` `too_many`。

**delete**：`{ done: true }`。不存在，或不是自己的：`404` `no_record`。

**csv**：按 `export` 规则导出记录（会员：自己的记录、允许的字段），最多 10 万行，作为下载（`text/csv`）。

## 上传

`POST /upload?c=<集合>&f=<字段>` 把图片或文件放进图片或文件字段。请求体是表单（`multipart/form-data`，部分名为 `file`），或者直接是文件内容，加上 `&name=photo.jpg`。返回：`{ url, name, size }`；再用 `/data/create` 或 `/data/update` 把 `url` 存进字段。

- 谁：规则允许新建或修改这个字段的人，或者能运行"提交到这个集合的表单流程"的人。
- 什么文件：字段的 `accept`，否则是图片（`.jpg .jpeg .png .gif .webp .avif`）或常见文件（`.pdf .zip .docx .xlsx .txt .csv .mp3 .mp4` 等）。永远不收 `.svg`。类型不对：`400` `bad_type`。
- 多大：字段的 `maxSize`（图片默认 5 MB，文件 10 MB），但不超过 4.8 MB。太大：`400` `too_big`；空的：`400` `empty`。
- 没有这个字段：`400` `no_field`。

`GET /media/<name>` 把上传的文件返回给知道地址的人：文件名里有 20 个猜不到的随机字母，而且不会变，浏览器会缓存它。媒体放在存储桶或 CDN 上时（`MEDIA_PUBLIC_URL`），返回 `301` 跳转过去。文件不存在：`404` `no_file`。

### 私有文件

图片或文件字段勾选 **私有**（`private: true`）：只有能看这个字段的人才能拿到文件。记录里的地址带签名，一两个小时后失效（`/api/cms/file/…?e=…&s=…`）；失去权限的人拿不到新地址。保存时原样发回拿到的地址：不是编辑者的，只接受签名仍有效的地址，或记录里原来的那个。之前上传的文件仍是公开的。文件放在数据目录的 `cms-private` 里，或存储桶的 `private/` 下面，桶的这一部分不能公开。

一天后还没有任何记录使用的上传文件，每天夜里会列在日志里；设 `CMS_UPLOAD_CLEAN=1` 就删除。

## 流程

`POST /flow/run` 按名字运行流程：`{ flow, input, mode }`。

- `input` 是一个对象：表单会发的内容。
- `mode` 是 `save`（默认：所有步骤）或 `check`（只做检查，什么都不写）。
- 返回：`{ output }`，流程的回答（**回答** 步骤），或 `null`。
- 谁：只有 **手动** 和 **表单提交** 的流程，按它的 **谁能运行**（`public`、`login`、角色）。没有设置角色的流程只给编辑者。不允许：`401` `sign_in` 或 `403` `forbidden`。流程不存在：`404` `no_flow`。
- 检查没通过：`400` `invalid`，带按字段的 `errors`。**拒绝** 步骤返回它自己的状态码和 code。步骤的其它错误：`500` `The flow failed.`（编辑者可以在 **运行记录** 里看到是哪一步）。

## Webhook

`POST /hook/<name>` 给别的服务调用（支付、别的网站、机器人）：

- 先看应用代码里有没有这个名字的 hook（`defineCmsWebhook(name, handler)`，`lupine.cms/revenuecat` 也是）：有就由它回答。它自己检查调用（密钥、签名）。
- 否则运行这个名字的、以 **外部调用** 开始的流程，以服务器身份运行。它的钥匙放在查询参数（`?key=…`）或请求头 `X-Cms-Key` 里；流程保存后会显示带钥匙的地址。流程不存在和钥匙不对，都返回 `404` `no_flow`。
- 流程的 input 是请求体：JSON 对象（列表变成 `{ items }`）、表单（`a=1&b=2`），或 `{ text }`。流程还能看到 `trigger.query`（不含 `key`）、`trigger.headers`（`content-type`、`user-agent`、`x-…` 和签名相关的请求头；不会有 Cookie 和 `Authorization`）以及 `trigger.body`（原样的请求体，最多 256 KB）。
- 回答是文本时，以 `text/plain` 发送（有的服务要求回 `success`）；其它的以 `{ status: 'ok', output }` 发送。

## 评论

用于开启了 **评论** 的集合。能读取记录的人就能看它的评论；等待审核或被隐藏的评论，只有作者和审核者能看。

| 地址 | 接收 | 返回 | 谁 |
| --- | --- | --- | --- |
| `GET /comments` | `?c=post&id=12&limit=30&before=<评论 id>` | `{ items, more, total, rating, may }` | 能读取这条记录的人 |
| `POST /comment` | `{ c, id, body, rating?, parent?, lang? }` | `{ item }` | 有集合评论角色的会员（默认 `login`） |
| `POST /comment/edit` | `{ c, comment, body }` | `{ item }` | 作者 |
| `POST /comment/delete` | `{ c, comment }` | `{ done }` | 作者、审核者 |
| `POST /comment/status` | `{ c, comment, status: 'shown' \| 'hidden' }` | `{ done }` | 审核者（默认 `admin`） |

- `items` 从新到旧，每条带着它的 `replies`（从旧到新）。`more`：还有更早的（用 `before` 取）。`rating` 是 `{ avg, n }` 或 `null`。`may` 表示调用者能做什么：`{ comment, moderate, rating }`。
- `parent` 表示回复（只有一层）。`rating` 是 1 到 5，只在集合开启评分时可用，回复不能评分。正文最多 4000 个字符。
- 错误：`404` `no_comments`（这个集合没有评论）、`no_record`、`no_comment`。

## 通知

会员的通知（来自流程和评论）。

| 地址 | 接收 | 返回 | 谁 |
| --- | --- | --- | --- |
| `GET /notices` | `?limit=30&before=<id>&lang=zh` | `{ items, unread }` | 会员（否则 `401` `sign_in`） |
| `POST /notices/read` | `{ ids? }` | `{ done }` | 会员 |

- `items`：`{ id, kind, title, body, link, read, created_at }`，从新到旧；按语言保存的文字按 `lang` 返回。`limit` 最多 100；`limit=0`：只要 `unread`。
- `ids` 把这些标为已读；不带就是全部。

## 实时

`GET /live` 一直等到有变化（长轮询）：

```
/live?names=task,comment:task,$notice&since={"task":3,"comment:task":0,"$notice":7}&client=<id>
```

- `names`（最多 20 个）：集合（`task`）、集合的评论（`comment:task`）、调用者的通知（`$notice`），或页面在 `route.live` 里拿到的某条记录的签名名字。调用者不能跟踪的名字（既不能列出也不能读取的集合）会被忽略；一个都不剩时立刻返回 `403` `nothing_to_follow`。
- `since` 是调用者手上的数字。`since` 里没有的名字会立刻返回：第一次调用就是用来拿这些数字的。
- 返回：某个数字变大时立刻返回 `{ changes: { task: 4, … } }`，或者 25 秒后返回（`wait` 毫秒可以缩短）。然后重新加载数据，再用新数字接着问。
- `client`（8 到 40 个字母和数字）：每个页面或应用一个 id。同一个 id 的新请求会结束正在等待的旧请求。

## 推送设备

| 地址 | 接收 | 返回 | 谁 |
| --- | --- | --- | --- |
| `POST /push/device` | `{ platform, token, app?, lang? }` | `{ member, platforms }` | 任何人 |
| `POST /push/device/remove` | `{ token }` | `{ done }` | 任何人 |

- `platform` 是 `ios`、`android` 或 `harmony`；`token` 是平台给的设备 token（16 到 255 个字符）。否则 `400` `bad_device`。
- 当前登录的会员（token 或 Cookie）是设备的主人：`member` 是 `m12`，访客是 `null`。每次登录、退出后再报一次。
- `platforms` 是服务器能发送的平台（配置了密钥的）。`lang` 是通知用的语言。
- `remove`：应用里关掉推送时调用。

服务器怎么发送：[推送到应用](apps#推送到应用)。

## 付款

| 地址 | 接收 | 返回 |
| --- | --- | --- |
| `GET /pay/status` | `?t=<付款 token>` | `{ status, back }` |
| `GET /pay/qr` | `?t=<付款 token>` | 带二维码的 HTML 页面（微信 Native 支付） |
| `POST /pay/notify/<provider>` | 支付方自己的回调 | 支付方要求的回答（文本） |
| `GET /pay/mock` | `?t=<付款 token>` | 测试页面（支付、失败、取消） |
| `POST /pay/mock` | `{ t, result: 'paid' \| 'failed' \| 'cancelled' }` | `{ status, back }` |

- 付款从流程开始（步骤 `payment.create`）；页面打开它给出的地址。token `t` 就在那个地址里：有它的人可以查询付款的状态。
- **status**：`pending`、`paid`、`failed` 或 `cancelled`；`back`（付完回到的路径）只在已付款时有。token 不认识：`404` `no_payment`。
- **notify** 给支付方调用（Stripe、支付宝、微信支付、你自己的）：签名由支付方的代码检查，金额和币种必须和这笔付款一致（`400` `bad_amount`）。不是支付方的调用：`400` `bad_notify`；不认识的支付方：`404` `no_provider`。
- **mock** 只在开发环境（`NODE_ENV=development`）、网站没有配置支付方时存在。不会真的付钱。

更多：[付款](apps#付款)。

## 应用页面包

给不发新版应用也能加载新页面的应用用（[页面放进应用](code#页面放进应用)）：

| 地址 | 接收 | 返回 |
| --- | --- | --- |
| `GET /app/update` | `?app=<名字>&have=<版本>&device=<id>`；`preview=<预览码>`、`cannot=<版本>` | `{ app, latest, min, preview? }` |
| `GET /app/pack/<app>/<version>` | | 文件（带 `Range` 可以接着断点下载） |

`latest` 是 `{ version, size, sha256, made, url }`，还没发布过时是 `null`。`min`：页面包比它旧的应用必须先加载最新的。

## 搜索引擎

`GET /sitemap.xml`、`GET /rss.xml`、`GET /robots.txt`（用 `lupine.cms/api` 的 `cmsSeoRoutes` 或 `cmsRootRoutes`，网站根目录下也有）。网站没有订阅时 `rss.xml` 返回 `404`。更多：[搜索引擎和订阅](apps#搜索引擎和订阅)。

## AI agent

`/mcp` 是给 AI agent 用的 MCP 服务器，有它自己的密钥：[AI agent（MCP）](agents)。

## 设计器用的地址

`/admin/...`（页面、集合、不受规则限制的 `/admin/data/...` 记录、流程、会员、媒体、包）是给设计器和后台用的，需要编辑者登录；`/release/...` 是给从别的网站发布用的，需要访问密钥。本页不介绍它们。

## 例子

登录，并保存 token：

```bash
curl -s https://example.com/api/cms/member/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"ann@example.com","password":"a long password"}'
# {"status":"ok","code":"ok","message":"OK.","user":{"id":"m12","name":"Ann","roles":["member"],"email":"ann@example.com"},"token":"..."}

TOKEN=$(curl -s https://example.com/api/cms/member/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"ann@example.com","password":"a long password"}' | jq -r .token)
```

带条件列出记录（这个会员没完成的任务，从新到旧）：

```bash
curl -s -G https://example.com/api/cms/data/list \
  -H "Authorization: Bearer $TOKEN" \
  --data-urlencode 'c=task' \
  --data-urlencode 'filter={"created_by":"$USER","status":{"_neq":"done"}}' \
  --data-urlencode 'sort=-created_at' \
  --data-urlencode 'limit=20'
# {"status":"ok",...,"items":[{"id":7,"title":"...","status":"open",...}],"total":1,"limit":20,"offset":0}
```

运行流程（联系表单；可以先用 `check` 只看错误、不保存）：

```bash
curl -s https://example.com/api/cms/flow/run \
  -H 'Content-Type: application/json' \
  -d '{"flow":"contact","mode":"save","input":{"name":"Ann","email":"ann@example.com","text":"Hello"}}'
# {"status":"ok",...,"output":{"id":31,...}}
# 或 {"status":"error","code":"invalid","message":"Some values are not valid.","errors":{"email":{"error":"email"}}}
```

上报应用的推送设备（token 对应的会员是它的主人）：

```bash
curl -s https://example.com/api/cms/push/device \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"platform":"android","token":"<设备的 FCM token>","lang":"zh"}'
# {"status":"ok",...,"member":"m12","platforms":["ios","android"]}
```
