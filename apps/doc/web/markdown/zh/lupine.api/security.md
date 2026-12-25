---
title: 安全
---

# 安全

lupine.api 替你做了什么，全栈模板又加了什么，以及 `.env` 里相关的键。

## 密钥和保存机密的文件

| 键 | 谁使用 | |
| --- | --- | --- |
| `CRYPTO_KEY` | 模板、设置 | 加密用户的会话（换了新密钥，所有人都会退出登录）和后台保存的内容（[见下](#后台保存的内容是加密的)） |
| `CRYPTO_KEY_OLD` | 设置 | 更换 `CRYPTO_KEY` 之前的密钥（多个用逗号分隔），这样用它保存的设置仍能读取 |
| `ADMIN_USER`、`ADMIN_PASS` | fullstack-starter | 应用的管理员；`ADMIN_PASS` 是 `scrypt2$...` 哈希 |
| `DEV_ADMIN_USER`、`DEV_ADMIN_PASS` | 管理后台 | 开发者；`DEV_ADMIN_PASS` 是 `scrypt2$...` 哈希 |
| `DEV_CRYPTO_KEY` | 管理后台 | 加密后台的会话；没有它谁都登录不了后台 |
| `DEV_TOKEN` | lupine-build、`/debug` | [概览](overview) |
| `DEV_ENABLE_SHELL`、`DEV_ENABLE_FILES` | 管理后台 | 默认关闭（[管理后台](admin)） |
| `RELEASE_TOKEN` | `lupine-build --deploy` | 发布到某台服务器的密钥，放在发送的那台电脑上（[部署](deploy)） |

生成随机密钥：

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

为 `ADMIN_PASS` / `DEV_ADMIN_PASS` 生成密码哈希（`.env` 的注释里也有这条命令）：

```bash
node -e 'const pwd="YOUR PASSWORD",c=require("crypto"),s=c.randomBytes(16).toString("hex"),k=c.scryptSync(pwd,Buffer.from(s,"hex"),32,{N:16384,r:8,p:1,maxmem:64*1024*1024}).toString("hex");console.log(`scrypt2$${s}$${c.createHash("sha256").update(k).digest("hex")}`)'
```

- create-lupine 会填入随机密钥，以及没人知道的随机密码的哈希：登录前请先用自己的密码生成哈希。
- 只有以 `WEB.` 开头的键会到前端，其余的都留在服务器上。
- 保存机密的文件只有所有者可读（权限 0600）：新项目的 `.env`（create-lupine），`lupine-build --release` 复制的 env 文件和 SSL 私钥，发布更新写入的 env 文件及其备份，管理后台的备份和审计日志。
- `.env` 在 `.gitignore` 里；`.env.development` 和 `.env.production` 导入它并且会提交到仓库，所以它们不能保存机密。

## 密码

```ts
import { CryptoUtils } from 'lupine.api';

const stored = await CryptoUtils.hashPasswordAsync(password); // "scrypt$<salt>$<hash>"
const valid = await CryptoUtils.verifyPasswordAsync(password, stored); // 常数时间比较
```

- 带随机盐的 scrypt（N=16384，r=8，p=1）。`...Async` 函数不阻塞 worker，请在请求里使用它们。
- `CryptoUtils.timingSafeEqual(a, b)` 用常数时间比较机密（验证码、令牌）。
- `hashPasswordLayeredAsync` / `verifyPasswordLayeredAsync` 生成和检查 `.env` 里的 `scrypt2$` 哈希。检查返回 `{ valid, keyHex }`；管理员的会话里保存 `keyHex`，而保存的哈希不会泄露它。
- 哈希之前先拒绝过长的密码（模板：最多 256 个字符）。

## 模板里的会话

两个全栈模板都把会话放在服务器加密的令牌里，数据库里什么都不存：

```ts
import { CryptoUtils, getSessionExpireDays, isHttpsRequest, isSessionExpired, ServerRequest } from 'lupine.api';

const key = () => process.env['CRYPTO_KEY'] || '';
const days = () => getSessionExpireDays('SESSION_EXPIRE_DAYS', 90);

export const startSession = (req: ServerRequest, user: { id: number; name: string }) => {
  const token = CryptoUtils.encrypt(JSON.stringify({ i: user.id, u: user.name, t: Date.now() }), key());
  req.locals.setCookie('_token', token, { expireDays: days(), path: '/', httpOnly: true, secure: isHttpsRequest(req), sameSite: 'lax' });
  return token;
};

export const sessionOf = (req: ServerRequest) => {
  const token = req.locals.cookies().get('_token', '');
  if (!token || !key()) return null;
  try {
    const s = JSON.parse(CryptoUtils.decrypt(token, key()));
    return isSessionExpired(s.t, days()) ? null : s;
  } catch {
    return null; // 不是我们的，或者被改过
  }
};
```

- `CryptoUtils.encrypt` 是 AES-256-CBC 加 HMAC-SHA256：没有密钥就无法读取或修改令牌。
- 令牌里有登录时间，所以旧的或被复制的令牌会和 cookie 一样过期：`SESSION_EXPIRE_DAYS`（fullstack-note）或 `ADMIN_SESSION_EXPIRE_DAYS`（fullstack-starter）天后，默认 90 天。
- fullstack-note 还在令牌里放了已保存密码哈希的哈希：改了密码，之前的所有会话都会失效。
- 退出登录后，服务器也会让这个会话失效：加密的 cookie 被记为已结束（`revokeSession`），直到它本来的过期时间，所以被复制走的 cookie 也没用了。后台的 **Account › Sign out the other devices** 让当前登录者的其他会话全部失效；更改两步验证时也会这样做。自己写的 cookie 会话可以用 `revokeSession(kind, session, until)`、`revokeSessionsBefore(kind, who)` 和 `isSessionRevoked(kind, session, who, started)`。
- fullstack-starter、cms-starter：`ADMIN_SESSION_INVALID_BEFORE`（毫秒时间）让 `ADMIN_USER` 在此之前开始的会话失效；`DEV_ADMIN_SESSION_INVALID_BEFORE` 对管理后台做同样的事。
- cookie `_token` 是 httpOnly、SameSite=lax；https 下加 Secure，在发送 `X-Forwarded-Proto` 的代理后面也一样。
- 原生应用没有 cookie 存储：它们从登录的响应里拿到令牌，再以 `Cookie: _token=...` 发回。API 只在请求没有 `Origin` 时把令牌放进响应；浏览器的 POST 总会带 `Origin`，所以页面的脚本永远看不到它。

### 模板里的账号

- fullstack-note：用户名 3 到 50 个字符，密码 6 到 256 个字符。用户名不存在和密码错误的应答完全相同，耗时也一样。连续失败五次后，这个用户名锁定 15 分钟（记录在表 `$__login_failure` 里，所有 worker 和重启后都有效）。
- fullstack-starter：通过邮件发送的验证码（用于登录或设置新密码）30 分钟内有效，最多试五次，每分钟只能申请一次（同一地址每小时 10 次）。应答不会透露某个邮箱是否有账号。密码错误超过五次，账号锁定 15 分钟；这时仍可以用验证码登录。谁都可以拿任意邮箱注册，所以用验证码激活账号时会清除注册时的密码，除非验证码和同一个密码一起提交。设置新密码需要旧密码。邮件用 `SEND_EMAIL_USER` / `SEND_EMAIL_PASS`（Gmail 的应用专用密码）发送。

## 登录保护

`loginGuard` 按客户端地址统计密码错误次数，在所有 worker 之间共享（由主进程保存）：

```ts
import { ApiHelper, CryptoUtils, loginGuard } from 'lupine.api';

api.post('/login', async (req, res) => {
  const { name, password } = readLogin(req);
  if (!(await loginGuard.begin(req, name))) return loginGuard.sendLocked(req, res); // 已锁定：429
  const user = await findUser(name);
  if (!user || !(await CryptoUtils.verifyPasswordAsync(password, user.password))) {
    return ApiHelper.sendJson(req, res, { status: 'error', message: '用户名或密码错误。' }, 401);
  }
  loginGuard.clear(req, name);
  startSession(req, user);
  return ApiHelper.sendJson(req, res, { status: 'ok' });
});
```

- `begin` 在检查密码之前先把这次尝试记上（同时发来很多次，也不会比一次一次来得多），密码正确后用 `clear` 清除；既不算对也不算错时用 `undo` 退回这一次。
- 失败 `LOGIN_MAX_FAILURES`（5）次、且每次距上一次不到 `LOGIN_LOCK_MINUTES`（10）分钟，这个地址就被锁定 `LOGIN_LOCK_MINUTES` 分钟。登录成功只清除同一个用户名的记录（把用户名传给 `begin`、`clear` 和 `undo`）：普通管理员登录自己的账号，不会清掉猜别人密码的次数。
- 只锁这个地址：其他人照样可以登录；没有按用户名锁定（否则谁都能把管理员锁在外面）。这个地址已有的会话继续有效。
- IPv6 地址按它的 /64 网段计算。
- 管理后台、发布接口和 fullstack-starter 的 `ADMIN_USER` 登录都用它。

### 其他次数限制

`sharedLimit` 统计"多久最多几次"（验证码、邮件、上传），所有 worker 一起算：

```ts
import { sharedLimit } from 'lupine.api';

if (await sharedLimit.over(`code:${phone}`, 5, 3600)) return tooMany(); // 一小时内的第 6 次
const first = await sharedLimit.once(`ticket:${id}`, 600); // 只有一个调用者得到 true
```

`wait` 返回还要等几秒，`undo` 退回一次，最后一个参数可以按数量计（字节）。多台服务器（pod）各自计数；设 `SHARED_LIMITS=db` 就在数据库里一起计数。

同一地址在每个 worker 里最多同时处理 40 个请求（`MAX_REQUESTS_PER_IP`，0 表示不限），超过返回 503。

### 在 nginx 后面

在反向代理后面，所有连接都来自代理，于是所有客户端都是同一个地址，一次锁定就会把所有人锁在外面。`getClientIp(req)` 改从代理设置的请求头里取地址，但只在连接来自受信任的代理时这样做：

| 键 | 默认值 | |
| --- | --- | --- |
| `CLIENT_IP_HEADER` | `x-real-ip` | 代理设置的请求头；`x-forwarded-for`（取最后一个地址）；`none`：只用连接的地址 |
| `TRUSTED_PROXY_IPS` | 回环地址和私有网络 | 代理的地址，逗号分隔（不支持 `10.0.0.0/8` 这样的网段：写了不是地址的内容，就不信任任何代理） |
| `TRUSTED_PROXY_HOPS` | `1` | 用 `x-forwarded-for` 时：有几层代理往里加地址。客户端 → CDN → 负载均衡 → ingress → 服务器是 `3`（从右数第三个是客户端的地址）。请求头里的地址不够多时，用连接的地址 |

CDN 用自己的请求头传客户端地址时：Akamai 设 `CLIENT_IP_HEADER=true-client-ip`，Cloudflare 设 `cf-connecting-ip`。

nginx 必须覆盖这个头：`proxy_set_header X-Real-IP $remote_addr;`（[部署](deploy)）。在私有网络里、前面没有代理的服务器：设 `CLIENT_IP_HEADER=none`，否则那里的客户端可以自己伪造地址。有代理、但网络里还有别人的机器时：设 `TRUSTED_PROXY_IPS`（新项目默认是 `127.0.0.1`；代理在容器外面时填网关地址，例如 `172.17.0.1`）。启动日志会写明客户端地址从哪里取；如果是没有写明的私有地址告诉它的，会提醒一次。`X-Forwarded-Proto` 也只从受信任的代理读取。

请在测试服务器上试验锁定：输错五次密码会把你自己的地址锁定 `LOGIN_LOCK_MINUTES` 分钟。

## 两步验证

输入密码之后，再输入手机上验证器 App（Google Authenticator、Microsoft Authenticator、1Password……）里的验证码：别人即使知道了密码，没有手机也登录不了。每个管理员在后台 **Account › Two-step sign-in** 里给自己开启：扫二维码，输一次验证码，保存好 10 个备用码（每个可以在没有手机时登录一次；服务器只保存它们的哈希）。

- devadmin 的保存在 app 的存储里，用 `DEV_CRYPTO_KEY` 加密。部署在多个 pod 上时，各 pod 的存储不共享：改为把密钥写进 `.env`，`DEV_ADMIN_TOTP=<base32 的密钥>`（就是页面上显示的那个）。
- 手机丢了：用一个备用码登录；或者在服务器的 `.env` 里写 `DEV_ADMIN_TOTP=off`（并重启）关掉。
- 登录后台的 lupine.cms 会员（`admin` 角色）的两步验证保存在 CMS 里；开启后，他们在网站上用密码登录时也要输验证码。
- 换一部手机、或者关闭，都需要当前这部手机上的验证码。
- 只有密码正确之后才会要验证码；输错验证码算作一次登录失败（登录保护会计数）。每个验证码只能用一次。

自己的登录：密码正确后调用 `secondStep(store, user, code)`，store 用你自己的（`get`、`set`；用 `sealTwoStep` / `openTwoStep` 加密），再用 `adminApiHelper.setTwoStepStore(store)` 让页面能开启它。

## 后台保存的内容是加密的

`config.json` 里的值（Web Settings、API Settings、访问令牌的哈希）、备份的设置和云盘的令牌（`.lupine-state`），以及 lupine.cms 里发布目标和 webhook 的密钥，都用 `CRYPTO_KEY` 加密（没有设置时用 `DEV_CRYPTO_KEY`）。只拿到这些文件或数据库的副本，没有 `.env` 就看不到内容；同时拿到 `.env` 的人可以读取，所以 `.env` 要和备份分开存放。

- 旧版本保存的明文会照常读取，并自动加密。旧版本的 lupine.api 读不了加密后的值。
- 更换 `CRYPTO_KEY` 时，把旧的放进 `CRYPTO_KEY_OLD`。否则这些设置读不出来：日志会列出是哪些，它们仍留在文件里。
- 网站搬到另一台服务器时，`CRYPTO_KEY` 要一起带过去。
- 自己的值可以用 `sealValue(value)` 和 `openValue(text)`。

## 来自其他网站的 POST

浏览器向其他网站发请求时也会带上 cookie。模板在 `/api` 路由器的 filter 里拒绝 `Origin` 既不是本站也不在 `DOMAINS:` 里的 POST：

```ts
import { ApiHelper, isOwnOrigin } from 'lupine.api';

api.setFilter(async (req, res) => {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS' || isOwnOrigin(req, { corsHosts: true })) return false;
  return ApiHelper.sendJson(req, res, { status: 'error', message: 'Forbidden: invalid request origin.' }, 403);
});
```

`isOwnOrigin(req)`：`Origin` 就是请求的主机，或者是 `DOMAINS:<app>` 里的一个，或者没有 `Origin`（原生应用、程序）。子域名算另一个网站：在 `DOMAINS:` 里写出它，或写 `*.example.com`。加上 `corsHosts` 时也接受 `CORS_HOSTS:<app>` 里的主机。

### 子域名是别人的

`DOMAINS:` 里写 `shop.example.com` 时，`任意.shop.example.com` 也会打开这个应用。如果你的子域名给了别人（用户页面、别的程序），设 `STRICT_HOSTS=true`：只有写明的主机才会打开应用（`*.example.com` 表示下面所有的），https 下登录的 cookie 改名为 `__Host-…`，子域名设置不了。所有人需要重新登录一次。

管理后台（`/api/admin/*`）只接受自己页面发来的修改，也不给其他网站发 CORS 响应头。

所以：写数据的接口用 POST，并在服务器上检查会话。

## 服务器做的事

- 每个响应都带安全响应头和 CORS（[路由](routes)）；WebSocket 只接受本站、`DOMAINS:` 或没有 `Origin` 的请求（[实时通信](realtime)）。
- 每个请求有大小、数量和时间的限制（[服务器](app)）。
- 静态文件只从 `<app>_web` 里面取，链接也一样。
- 处理函数出错时，应答里不带错误细节。
- 后台页面只运行本站的脚本（`AdminFrame` 设置的 `Content-Security-Policy`）：混进页面的 html 里带的脚本不会执行。你的后台页面要加载别处的脚本时，在创建框架之前调用 `adminFrameHelper.setScriptSources(['https://cdn.example.com'])`；`false` 表示不设规则。

给处理函数用的辅助函数：

| | |
| --- | --- |
| `resolveSafePath(root, path)` | 用户给的路径，限定在 `root` 里面，否则返回 `null` |
| `isSafeFilename(name)` | 没有 `..`，没有 `/`、`\`、控制字符或保留字符 |
| `isSafeSqlIdentifier(name)` | 表名或列名 |
| `await validateTargetUrl(url)` | 服务器替用户请求某个 URL 之前：`{ valid, error }`，不允许私有或回环地址 |
| `await fetchPublic(url, { method, headers, body, timeout, maxBytes })` | 直接发出请求：只能到公网，按连接实际使用的地址检查；不跟随重定向，默认最多 1 MB、10 秒 |
| `looksLikeFile('png', data)` | 内容的开头是不是这种文件；`parseFormData(req, body, { checkContent: true })` 会拒绝和浏览器所说类型不符的文件 |
| `sanitizeSvgContent(svg)` | 上传的 SVG，提供之前先清理；要放进页面时加 `{ inline: true }` |

另见：[管理后台](admin)、[部署](deploy)。
