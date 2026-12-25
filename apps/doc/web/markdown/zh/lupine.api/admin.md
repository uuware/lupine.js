---
title: 管理后台
---

# 管理后台

lupine.api 带有一个给开发者用的管理后台：在浏览器的 `/admin` 里管理数据库、日志、文件、设置、发布和服务器。fullstack-starter 模板和 `apps/native-demo` 都有它；它由两部分组成，加到应用里即可。

<img src="/lupine.js/assets/doc/admin/dashboard.png" width="100%" alt="管理后台：Dashboard">

## 添加

API：把 `lupine.api` 的路由器挂在 `/api/admin` 下。

```ts
import { AdminApi, ApiRouter } from 'lupine.api';

const api = new ApiRouter();
api.use('/admin', new AdminApi().getRouter()); // api 挂在 /api 下：/api/admin/...
```

页面：在 `lupine.json` 里单独作为一个入口，只用于浏览器。

```json
{
  "index": "web/src/admin/index.tsx",
  "html": "web/src/admin/index.html",
  "outdir": "/admin",
  "env": "web"
}
```

```tsx
// web/src/admin/index.tsx
import { adminFrameHelper, baseUrl, devAdminPageRouter, fetchData } from 'lupine.api/admin';
import { bindRenderPageFunctions, bindRouter, PageProps, PageRouter, Redirect } from 'lupine.web';

const checkDevAdmin = async (props: PageProps) => {
  adminFrameHelper.setIsDevAdmin(false);
  if (typeof document === 'undefined') return <div></div>; // 不在服务器上渲染
  const data = await props.renderPageFunctions.fetchData('/api/admin/auth');
  if (data?.json?.devLogin) {
    adminFrameHelper.setIsDevAdmin(true);
    return null;
  }
  return props.url === '/admin/login' ? null : Redirect({ url: '/admin/login' });
};

bindRenderPageFunctions({ fetchData, baseUrl });
const pageRouter = new PageRouter();
devAdminPageRouter.setFilter(checkDevAdmin);
pageRouter.use('/admin', devAdminPageRouter);
bindRouter(pageRouter);
```

`devAdminPageRouter` 包含 `/admin/login` 和后台本身。页面跟随入口所在的目录（地址的第一段）；`adminFrameHelper.setBase('/tools')` 可以改成别的目录。

## 谁可以登录

| | 用什么登录 | 看到什么 |
| --- | --- | --- |
| 开发者 | `DEV_ADMIN_USER` / `DEV_ADMIN_PASS`（`scrypt2$` 哈希），需要 `DEV_CRYPTO_KEY` | 所有页面 |
| 应用的管理员 | 应用的钩子认可的账号（fullstack-starter：`ADMIN_USER` / `ADMIN_PASS`） | 没有 `devAdmin: true` 的菜单：应用自己加的页面 |

- 开发者的会话是 cookie `_token_dev`（httpOnly、SameSite=strict，https 下加 Secure），有效期 `DEV_ADMIN_SESSION_EXPIRE_DAYS`（90）天；`DEV_ADMIN_SESSION_INVALID_BEFORE`（毫秒时间）让在此之前开始的会话失效。退出登录后，服务器也会让这个会话失效；**Account › Sign out the other devices** 让其他会话全部失效。
- 后台的每个 API（`/api/admin/db`、`/files`、`/logs` ……）都检查开发者的会话。应用的管理员只能访问应用自己的 API。
- 登录失败会让这个地址被锁定一段时间（[登录保护](security)）；登录、登录失败以及在后台做的修改都记录在 `<app>_data/admin-audit.log`（5 个文件，每个 5 MB）。登录失败单独写在 `admin-audit-failed.log`，一分钟内重复的合并成一行并带次数，所以别人刷不掉其他记录。
- 应用通过钩子让自己的管理员进来：服务器端用 `adminApiHelper.setAppAdminHookCheckLogin`、`setAppAdminHookSetCookie`、`setAppAdminHookLogout`、`setAppAdminHookEndOthers`（让其他设备退出）；页面里用 `adminFrameHelper.setAppAdminHookCheckLogin(authResponse => ...)`。参见 fullstack-starter 的 `api/src/service/user-api.ts` 和 `web/src/admin`。

## 页面

| 分组 | 页面 | |
| --- | --- | --- |
| Console | Dashboard | 运行时间、内存、数据库、磁盘、应用、最近的操作 |
| Contents | Virtual Albums、Public Assets | 上传的图片和公开文件。网站的页面、菜单、数据和流程：[lupine.cms](https://github.com/uuware/lupine.js/tree/main/packages/lupine.cms) 在菜单里加一个自己的分组（网站） |
| DB | Table List | 打开一张表：筛选、添加、修改、删除行；导入导出 CSV / JSON。密码、令牌、哈希之类的列会被遮盖 |
| | Create Tables | 执行 `<app>_data/resources/install.<DB_TYPE>.sql` |
| | Run SQL | 任意 SQL；写操作会先确认，并记入审计日志 |
| | Backups | 把所有表保存为 gzip 压缩的 JSON，或复制 SQLite 文件；恢复选中的表；整站备份（马上或每天定时，存到 S3、WebDAV、Dropbox、Google Drive、OneDrive，或发到邮箱，见[数据库](database)） |
| Access | Release | 把打包结果发到另一台服务器，刷新它的缓存、重新加载证书、重启、查看它的日志 |
| | Tokens | 发布用的访问令牌；只在创建时显示一次；可以设置过期 |
| Server Info | Status | CPU、内存、事件循环、请求 |
| | Server | 应用、证书、env 文件里设置项的名字（不显示值） |
| | Logs | 查看和下载日志文件 |
| | Audit Log | 谁做了什么 |
| | Files | 应用的网页、数据和日志目录 |
| | Settings、Web Settings、API Settings | 应用的 `config.json`（[数据库](database)） |
| | Shell | 页面里的终端；需要 `DEV_ENABLE_SHELL=true` |
| | Maintenance | 维护模式；删除过期的令牌和旧的审计记录 |
| | Cloud Storage | 存储桶、网盘和邮箱，以及它们的凭证（加密保存）：添加、连接、测试，看谁在用（[数据库](database)） |
| | Jobs | [定时任务](jobs)：下次和上次运行、立即运行、暂停、改时间 |
| Test、Help | Test Themes、Test CSS、Components、About | |

地址里记着当前打开的页面（`#group/item`），刷新后还是这个页面。在手机上菜单是一个抽屉。

<table><tr><td><img src="/lupine.js/assets/doc/admin/table.png" alt="Table List：打开一张表"></td><td><img src="/lupine.js/assets/doc/admin/release.png" alt="Release：发布"></td></tr>
<tr><td><img src="/lupine.js/assets/doc/admin/logs.png" alt="Logs：日志"></td><td><img src="/lupine.js/assets/doc/admin/sql.png" alt="Run SQL：执行 SQL"></td></tr></table>

### 清空表和恢复

清空或删除所有表，需要有最近 30 分钟内的备份，并输入确认的词。恢复时输入 `REPLACE` 后，在一个事务里替换选中各表的数据行。

### 维护模式

打开时，应用的页面和 API 返回 503 和你写的提示。静态文件、后台和它的 API、已登录的管理员以及你允许的地址照常通过；管理员在网站和后台的右下角会看到一个提示（提示文字、谁打开的、从什么时候、到什么时候）。在代理后面时，请允许客户端的地址，而不是代理的地址。

有数据库时它存在数据库里，网站的每台服务器（pod）十秒内都能看到。整站备份可以在做文件的时候自动打开它（[数据库 › 整站备份](database)）；这时服务器停掉它也会自己结束，而且备份不会关掉管理员自己打开的维护模式。

## Shell 和文件

| 键 | |
| --- | --- |
| `DEV_ENABLE_SHELL=true` | Shell 页面和发布页的“Run cmd” |
| `DEV_ENABLE_FILES=true` | Files 还会显示打包出的服务器和项目目录，包括 `.env` 和密钥文件（修改它们时会再次确认） |

两者默认都关闭。打开任何一个，能登录后台的人就能在服务器上运行代码。

### TEMPORARY_DEV_ADMIN

用于 `.env` 只能通过后台修改的服务器：把 lupine.api 的 `src/admin-api/admin-api-helper.ts` 开头的 `TEMPORARY_DEV_ADMIN` 设为 `true`，不管 `.env` 怎么写都会打开上面两项，并在 Files 里加上整台机器的根目录。它是代码里的常量，不是 `.env` 的键：用 `true` 打包、部署、做完事情，再用 `false` 打包并重新部署。绝不要以 `true` 提交。

## 自己的页面

```tsx
import { createSignal } from 'lupine.web';
import { adminFrameHelper, adminUi } from 'lupine.api/admin';

const { AdminPage, Card, Button } = adminUi;

const HelloPage = () => {
  const [count, setCount] = createSignal(0);
  return (
    <AdminPage>
      <Card title='你好' actions={<Button icon='plus' onClick={() => setCount(count() + 1)}>加一</Button>}>
        <p>{count}</p>
      </Card>
    </AdminPage>
  );
};

adminFrameHelper.insertMenuItem(
  [{ id: 'shop', text: '商店', url: '', items: [{ id: 'hello', text: '你好', url: '', js: () => adminFrameHelper.addPanel('你好', <HelloPage />) }] }],
  'contents' // 插在这个分组之前；不写则放在最后
);
```

- `insertSubMenuItem(items, groupId, beforeId?)` 向某个分组添加菜单项。
- 没有 `devAdmin: true` 的菜单，应用的管理员也能看到。
- `adminUi` 里还有 `Table`、`Field`、`KeyValues`、`Pager`、`SearchBox`、`SelectBox`、`Notice`、`Meter`；`LogViewer` 用来显示日志。
- `setChineseAdminTopMenu()` 把菜单切换成中文；`setConsoleTitle(title)` 设置仪表盘的标题。
- 后台的样式都在 `.adm` 下面，类名以 `adm-` 开头，所以不会影响应用自己的页面。

另见：[安全](security)、[部署](deploy)。
